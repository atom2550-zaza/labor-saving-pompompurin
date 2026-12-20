'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const MemoryGame = require('../memory-game.js');
const MemoryCards = require('../memory-cards.js');

function seededRng(seed = 20261220) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function makeGame(difficulty = 'easy', seed = 20261220) {
  return MemoryGame.createGame(difficulty, MemoryCards.cards, seededRng(seed));
}

function findPair(game) {
  const seen = new Map();
  for (let i = 0; i < game.state.cards.length; i += 1) {
    const { faceId, state } = game.state.cards[i];
    if (state !== 'down') continue;
    if (seen.has(faceId)) return [seen.get(faceId), i];
    seen.set(faceId, i);
  }
  return null;
}

function findMismatch(game) {
  const first = game.state.cards.findIndex((card) => card.state === 'down');
  const second = game.state.cards.findIndex(
    (card, index) => index !== first && card.state === 'down'
      && card.faceId !== game.state.cards[first].faceId,
  );
  return [first, second];
}

test('the three difficulties contain 12, 24 and 32 pairs', () => {
  assert.equal(MemoryGame.DIFFICULTIES.easy.pairs, 12);
  assert.equal(MemoryGame.DIFFICULTIES.medium.pairs, 24);
  assert.equal(MemoryGame.DIFFICULTIES.hard.pairs, 32);
  assert.equal(MemoryGame.DIFFICULTIES.easy.label, 'ง่าย');
  assert.equal(MemoryGame.DIFFICULTIES.medium.label, 'กลาง');
  assert.equal(MemoryGame.DIFFICULTIES.hard.label, 'ยาก');
});

test('the catalog has twelve base faces and sixty-six extra pair pictures', () => {
  assert.equal(MemoryCards.cards.length, 78);
  assert.equal(MemoryCards.cards.filter((card) => card.group === 'base').length, 12);
  assert.equal(MemoryCards.cards.filter((card) => card.group === 'extra').length, 66);
  assert.equal(new Set(MemoryCards.cards.map((card) => card.id)).size, 78);
  assert.equal(new Set(MemoryCards.cards.map((card) => card.name)).size, 78);
  for (const card of MemoryCards.cards) {
    assert.equal(typeof card.name, 'string');
    assert.ok(card.name.trim().length > 0);
    assert.equal(typeof card.image, 'string');
    assert.ok(card.image.trim().length > 0);
    assert.ok(card.group === 'base' || card.group === 'extra');
    assert.equal(fs.existsSync(path.join(__dirname, '..', card.image)), true, `${card.image} should exist`);
    assert.equal(typeof card.placeholder.palette.background, 'string');
    assert.ok(card.placeholder.pattern >= 0 && card.placeholder.pattern < 4);
  }
});

test('decks use all original faces first then fill the gap with extras', () => {
  const baseIds = MemoryCards.cards.filter((card) => card.group === 'base').map((card) => card.id);
  const extraIds = MemoryCards.cards.filter((card) => card.group === 'extra').map((card) => card.id);
  for (const difficulty of Object.values(MemoryGame.DIFFICULTIES)) {
    const deck = MemoryGame.createDeck(MemoryCards.cards, difficulty.pairs, seededRng());
    assert.equal(deck.length, difficulty.pairs * 2);
    const counts = new Map();
    for (const faceId of deck) counts.set(faceId, (counts.get(faceId) || 0) + 1);
    assert.equal(counts.size, difficulty.pairs);
    assert.ok([...counts.values()].every((count) => count === 2));
    assert.ok(baseIds.every((id) => counts.get(id) === 2), 'every original face should be present');
    const selectedExtras = [...counts.keys()].filter((id) => extraIds.includes(id));
    assert.equal(selectedExtras.length, difficulty.pairs - baseIds.length);
    assert.ok(selectedExtras.every((id) => extraIds.includes(id)));
  }
});

test('extra faces are chosen randomly but repeat with the same seed', () => {
  const cards = MemoryCards.cards;
  const extraIds = new Set(cards.filter((card) => card.group === 'extra').map((card) => card.id));
  const extrasOf = (deck) => [...new Set(deck)].filter((id) => extraIds.has(id)).sort();

  const firstMedium = extrasOf(MemoryGame.createDeck(cards, 24, seededRng(123)));
  const sameMedium = extrasOf(MemoryGame.createDeck(cards, 24, seededRng(123)));
  const otherMedium = extrasOf(MemoryGame.createDeck(cards, 24, seededRng(124)));
  assert.deepEqual(firstMedium, sameMedium);
  assert.notDeepEqual(firstMedium, otherMedium);
  assert.equal(firstMedium.length, 12);

  const firstHard = extrasOf(MemoryGame.createDeck(cards, 32, seededRng(123)));
  const otherHard = extrasOf(MemoryGame.createDeck(cards, 32, seededRng(124)));
  assert.notDeepEqual(firstHard, otherHard);
  assert.equal(firstHard.length, 20);
});

test('shuffling uses an injected random source and leaves its input alone', () => {
  const input = MemoryCards.cards.slice(0, 12).map((card) => card.id);
  const before = input.slice();
  const first = MemoryGame.shuffle(input, seededRng(7));
  const second = MemoryGame.shuffle(input, seededRng(7));
  const different = MemoryGame.shuffle(input, seededRng(8));
  assert.deepEqual(input, before);
  assert.deepEqual(first, second);
  assert.notDeepEqual(first, different);
  assert.deepEqual(first.slice().sort(), before.slice().sort());
});

test('a single flip and tapping the same face again do not use a move', () => {
  const game = makeGame();
  const first = game.flip(0);
  assert.deepEqual(first, { ok: true, event: 'first', index: 0 });
  assert.equal(game.state.moves, 0);
  assert.equal(game.state.cards[0].state, 'up');

  assert.deepEqual(game.flip(0), { ok: false, reason: 'unavailable' });
  assert.equal(game.state.moves, 0);
  assert.deepEqual(game.state.selected, [0]);
});

test('a matching pair stays face up and starts the next turn immediately', () => {
  const game = makeGame('easy', 42);
  const [a, b] = findPair(game);
  assert.equal(game.flip(a).event, 'first');
  const outcome = game.flip(b);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.event, 'match');
  assert.equal(game.state.moves, 1);
  assert.equal(game.state.matchedPairs, 1);
  assert.equal(game.state.locked, false);
  assert.deepEqual(game.state.selected, []);
  assert.equal(game.state.cards[a].state, 'matched');
  assert.equal(game.state.cards[b].state, 'matched');

  assert.deepEqual(game.flip(a), { ok: false, reason: 'unavailable' });
  assert.equal(game.state.moves, 1);

  const next = game.flip(findMismatch(game)[0]);
  assert.equal(next.ok, true);
  assert.equal(next.event, 'first');
});

test('a mismatch locks the board until both faces are turned down', () => {
  const game = makeGame('easy', 42);
  const [a, b] = findMismatch(game);
  const third = game.state.cards.findIndex(
    (card, index) => index !== a && index !== b && card.state === 'down',
  );

  assert.equal(game.flip(a).event, 'first');
  const outcome = game.flip(b);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.event, 'mismatch');
  assert.deepEqual(outcome.indices, [a, b]);
  assert.equal(game.state.moves, 1);
  assert.equal(game.state.matchedPairs, 0);
  assert.equal(game.state.locked, true);
  assert.equal(game.state.cards[a].state, 'up');
  assert.equal(game.state.cards[b].state, 'up');

  assert.deepEqual(game.flip(third), { ok: false, reason: 'locked' });
  assert.equal(game.state.moves, 1);
  assert.equal(game.state.cards[third].state, 'down');

  const flippedBack = game.resolveMismatch();
  assert.equal(flippedBack.ok, true);
  assert.equal(flippedBack.event, 'flip-back');
  assert.equal(game.state.locked, false);
  assert.deepEqual(game.state.selected, []);
  assert.equal(game.state.cards[a].state, 'down');
  assert.equal(game.state.cards[b].state, 'down');
  assert.deepEqual(game.resolveMismatch(), { ok: false, reason: 'not-locked' });

  assert.equal(game.flip(third).ok, true);
  assert.equal(game.state.moves, 1);
});

test('the game is won only after the final pair, then accepts no more flips', () => {
  for (const difficulty of Object.values(MemoryGame.DIFFICULTIES)) {
    const game = makeGame(difficulty.id, 99);
    for (let pair = 0; pair < game.state.totalPairs; pair += 1) {
      const indices = findPair(game);
      assert.ok(indices, `pair ${pair + 1} should still be on the board`);
      assert.equal(game.flip(indices[0]).ok, true);
      const outcome = game.flip(indices[1]);
      assert.equal(outcome.ok, true);
      assert.equal(outcome.event, 'match');
      assert.equal(game.state.won, pair === game.state.totalPairs - 1);
      if (pair < game.state.totalPairs - 1) assert.equal(outcome.won, false);
    }

    assert.equal(game.state.matchedPairs, difficulty.pairs);
    assert.equal(game.state.moves, difficulty.pairs);
    assert.equal(game.state.won, true);
    assert.equal(game.state.locked, false);
    assert.equal(game.state.cards.every((card) => card.state === 'matched'), true);
    assert.deepEqual(game.flip(0), { ok: false, reason: 'finished' });
    assert.equal(game.state.moves, difficulty.pairs);
  }
});

test('resetting starts a clean round without changing difficulty', () => {
  const game = makeGame('medium', 5);
  const [a, b] = findMismatch(game);
  game.flip(a);
  game.flip(b);
  assert.equal(game.state.locked, true);
  assert.equal(game.state.moves, 1);

  const fresh = game.reset();
  assert.equal(fresh, game.state);
  assert.equal(fresh.difficulty, 'medium');
  assert.equal(fresh.totalPairs, 24);
  assert.equal(fresh.cards.length, 48);
  assert.equal(fresh.moves, 0);
  assert.equal(fresh.matchedPairs, 0);
  assert.equal(fresh.locked, false);
  assert.equal(fresh.won, false);
  assert.deepEqual(fresh.selected, []);
  assert.equal(fresh.cards.every((card) => card.state === 'down'), true);
  assert.equal(game.flip(a).event, 'first');
});

test('invalid difficulty, empty catalogs, invalid pair counts and duplicate ids are rejected', () => {
  assert.throws(() => MemoryGame.createGame('impossible', MemoryCards.cards, seededRng()), /unknown difficulty/);
  assert.throws(() => MemoryGame.createDeck([], 12, seededRng()), /at least one/);
  assert.throws(() => MemoryGame.createDeck(MemoryCards.cards, 0, seededRng()), /positive integer/);
  const duplicate = [{ id: 'same' }, { id: 'same' }];
  assert.throws(() => MemoryGame.createDeck(duplicate, 2, seededRng()), /unique/);
  const tooFewExtras = MemoryCards.cards.filter(
    (card) => card.group === 'base' || card.id === 'pair-01',
  );
  assert.throws(() => MemoryGame.createDeck(tooFewExtras, 32, seededRng()), /not enough extra/);
});
