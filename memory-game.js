/*
 * Dependency-free rules for the memory matching game.
 *
 * This module owns the deck, the two-card turn and the win condition. It has
 * no DOM access and no timers: the page waits for a mismatch to be visible,
 * then calls resolveMismatch(). Works in a browser (window.MemoryGame) and in
 * Node (require('./memory-game.js')).
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MemoryGame = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DIFFICULTIES = Object.freeze({
    easy: Object.freeze({ id: 'easy', label: 'ง่าย', pairs: 12 }),
    medium: Object.freeze({ id: 'medium', label: 'กลาง', pairs: 24 }),
    hard: Object.freeze({ id: 'hard', label: 'ยาก', pairs: 32 }),
  });

  function shuffle(items, rng = Math.random) {
    if (!Array.isArray(items)) throw new TypeError('items must be an array');
    if (typeof rng !== 'function') throw new TypeError('rng must be a function');
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.min(i, Math.max(0, Math.floor(rng() * (i + 1))));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function createDeck(cards, pairCount, rng = Math.random) {
    if (!Number.isInteger(pairCount) || pairCount < 1) {
      throw new RangeError('pairCount must be a positive integer');
    }
    if (!Array.isArray(cards) || cards.length === 0) {
      throw new RangeError('at least one card face is required');
    }
    if (typeof rng !== 'function') throw new TypeError('rng must be a function');

    const faceIds = cards.map((card) => card && card.id);
    if (faceIds.some((id) => typeof id !== 'string' || id.trim() === '')) {
      throw new TypeError('every card face needs a non-empty id');
    }
    if (new Set(faceIds).size !== faceIds.length) {
      throw new RangeError('card face ids must be unique');
    }

    // The original twelve faces always come first. If a difficulty needs more
    // pairs, fill the gap with a random sample of distinct extra faces.
    const baseIds = cards.filter((card) => card.group === 'base').map((card) => card.id);
    const extraIds = cards.filter((card) => card.group !== 'base').map((card) => card.id);
    const chosenBase = baseIds.slice(0, pairCount);
    const extraNeeded = pairCount - chosenBase.length;
    if (extraNeeded > extraIds.length) {
      throw new RangeError('not enough extra card faces for this difficulty');
    }
    const chosenExtra = extraNeeded > 0 ? shuffle(extraIds, rng).slice(0, extraNeeded) : [];
    const selectedIds = [...chosenBase, ...chosenExtra];
    const deck = selectedIds.flatMap((faceId) => [faceId, faceId]);
    return shuffle(deck, rng);
  }

  function createGame(difficultyId = 'easy', cards, rng = Math.random) {
    if (!Object.prototype.hasOwnProperty.call(DIFFICULTIES, difficultyId)) {
      throw new RangeError(`unknown difficulty: ${difficultyId}`);
    }
    const difficulty = DIFFICULTIES[difficultyId];

    function deal() {
      return {
        difficulty: difficultyId,
        totalPairs: difficulty.pairs,
        cards: createDeck(cards, difficulty.pairs, rng).map((faceId) => ({
          faceId,
          state: 'down',
        })),
        selected: [],
        moves: 0,
        matchedPairs: 0,
        locked: false,
        won: false,
      };
    }

    let state = deal();

    function flip(index) {
      if (state.won) return { ok: false, reason: 'finished' };
      if (state.locked) return { ok: false, reason: 'locked' };
      if (!Number.isInteger(index) || index < 0 || index >= state.cards.length) {
        return { ok: false, reason: 'invalid-index' };
      }

      const card = state.cards[index];
      if (card.state !== 'down') return { ok: false, reason: 'unavailable' };

      card.state = 'up';
      state.selected.push(index);

      if (state.selected.length === 1) {
        return { ok: true, event: 'first', index };
      }

      const [firstIndex, secondIndex] = state.selected;
      const first = state.cards[firstIndex];
      const second = state.cards[secondIndex];
      state.moves += 1;

      if (first.faceId === second.faceId) {
        first.state = 'matched';
        second.state = 'matched';
        state.selected = [];
        state.matchedPairs += 1;
        state.won = state.matchedPairs === state.totalPairs;
        return {
          ok: true,
          event: 'match',
          indices: [firstIndex, secondIndex],
          faceId: first.faceId,
          won: state.won,
        };
      }

      state.locked = true;
      return {
        ok: true,
        event: 'mismatch',
        indices: [firstIndex, secondIndex],
      };
    }

    function resolveMismatch() {
      if (!state.locked) return { ok: false, reason: 'not-locked' };
      const indices = state.selected.slice();
      for (const index of indices) {
        if (state.cards[index].state === 'up') state.cards[index].state = 'down';
      }
      state.selected = [];
      state.locked = false;
      return { ok: true, event: 'flip-back', indices };
    }

    function reset() {
      state = deal();
      return state;
    }

    return {
      get state() { return state; },
      flip,
      resolveMismatch,
      reset,
    };
  }

  return { DIFFICULTIES, shuffle, createDeck, createGame };
});
