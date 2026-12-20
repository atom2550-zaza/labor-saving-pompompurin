'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../seesaw-physics.js');

const POMPOM = { id: 'pompom', radius: 46, mass: 0.2 };
const PUDDING = { id: 'pudding', radius: 42, mass: 16 };

function makeWorld(options = {}) {
  const {
    px = 250, py = 370, qx = 730, qy = 130,
    radius = PUDDING.radius, mass = PUDDING.mass,
    ...overrides
  } = options;
  return P.createWorld({
    ...overrides,
    bodies: [
      { ...POMPOM, x: px, y: py },
      { ...PUDDING, radius, mass, x: qx, y: qy },
    ],
  });
}

function run(world, seconds, stopAfterQuiet = false) {
  const dt = world.cfg.fixedDt;
  let peak = 0;
  let quietFor = 0;
  let quietAt = null;
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    world.step(dt);
    peak = Math.max(peak, world.heightMeters('pompom'));
    if (stopAfterQuiet) {
      quietFor = world.isQuiet() ? quietFor + dt : 0;
      if (quietFor >= 0.45) {
        quietAt = (i + 1) * dt;
        break;
      }
    }
  }
  return { peak, quietAt };
}

test('three-star thresholds use inclusive lower bounds', () => {
  assert.equal(P.starsForHeight(0, P.DEFAULT_STARS), 0);
  assert.equal(P.starsForHeight(2.999, P.DEFAULT_STARS), 0);
  assert.equal(P.starsForHeight(3, P.DEFAULT_STARS), 1);
  assert.equal(P.starsForHeight(9.999, P.DEFAULT_STARS), 1);
  assert.equal(P.starsForHeight(10, P.DEFAULT_STARS), 2);
  assert.equal(P.starsForHeight(15.999, P.DEFAULT_STARS), 2);
  assert.equal(P.starsForHeight(16, P.DEFAULT_STARS), 3);
  assert.equal(P.starsForHeight(120, P.DEFAULT_STARS), 3);
  assert.equal(P.starsForHeight(Number.NaN, P.DEFAULT_STARS), 0);
});

test('the same setup produces the same trajectory', () => {
  const a = makeWorld();
  const b = makeWorld();
  for (let i = 0; i < 700; i++) {
    a.step(a.cfg.fixedDt);
    b.step(b.cfg.fixedDt);
  }
  for (let i = 0; i < a.bodies.length; i++) {
    assert.equal(a.bodies[i].x, b.bodies[i].x);
    assert.equal(a.bodies[i].y, b.bodies[i].y);
    assert.equal(a.bodies[i].vx, b.bodies[i].vx);
    assert.equal(a.bodies[i].vy, b.bodies[i].vy);
  }
  assert.equal(a.board.angle, b.board.angle);
  assert.equal(a.heightMeters('pompom'), b.heightMeters('pompom'));
});

test('a heavy pudding on the right lifts the left side and launches pompom', () => {
  const world = makeWorld();
  const result = run(world, 2.5);
  assert.ok(world.board.angle > 0.2, 'board should tilt clockwise on the heavy side');
  assert.ok(result.peak > 8, `expected a dramatic launch, got ${result.peak.toFixed(2)}m`);
});

test('all three pudding sizes produce clearly different launch heights', () => {
  const heights = [
    run(makeWorld({ radius: 30, mass: 4 }), 3.5).peak,
    run(makeWorld({ radius: 42, mass: 16 }), 3.5).peak,
    run(makeWorld({ radius: 54, mass: 48 }), 3.5).peak,
  ];
  assert.ok(heights[0] > 3, `small should still jump: ${heights[0]}`);
  assert.ok(heights[1] > heights[0] + 1, `medium (${heights[1]}) should beat small (${heights[0]})`);
  assert.ok(heights[2] > heights[1] + 0.25, `large (${heights[2]}) should beat medium (${heights[1]})`);
});

test('a well-placed large pudding can legitimately earn three stars', () => {
  const world = makeWorld({
    px: 250, py: 370, qx: 680, qy: 122, radius: 54, mass: 48,
  });
  const result = run(world, 6);
  assert.ok(result.peak >= P.DEFAULT_STARS[2],
    `reference three-star setup only reached ${result.peak.toFixed(2)}m`);
  assert.equal(P.starsForHeight(result.peak, P.DEFAULT_STARS), 3);
});

test('scores are relative to the release pose, not to the floor', () => {
  const world = makeWorld({ gravity: 0, qy: 130, py: 120 });
  world.step(world.cfg.fixedDt);
  assert.equal(world.heightMeters('pompom'), 0);
  assert.ok(Number.isFinite(world.riseOf('pompom')));
});

test('releasing overlapping bodies does not create an explosive launch', () => {
  const world = makeWorld({
    gravity: 0, px: 300, py: 360, qx: 330, qy: 370,
    radius: 54, mass: 48,
  });
  let maxSpeed = 0;
  for (let i = 0; i < 300; i++) {
    world.step(world.cfg.fixedDt);
    for (const b of world.bodies) maxSpeed = Math.max(maxSpeed, Math.hypot(b.vx, b.vy));
  }
  assert.ok(maxSpeed < 120, `overlap correction should not fling bodies at ${maxSpeed}`);
  assert.ok(world.riseOf('pompom') < 180, 'overlap correction should not manufacture a jump score');
});

test('hard limits, boundaries, and speed caps keep the simulation finite', () => {
  const world = makeWorld({
    px: 220, py: 370, qx: 810, qy: 70, radius: 54, mass: 48,
  });
  const { cfg } = world;
  let peak = 0;
  for (let i = 0; i < Math.round(15 / cfg.fixedDt); i++) {
    world.step(cfg.fixedDt);
    assert.ok(Number.isFinite(world.board.angle));
    assert.ok(Number.isFinite(world.board.omega));
    assert.ok(Math.abs(world.board.angle) <= cfg.tiltLimit + 1e-6);
    assert.ok(Math.abs(world.board.omega) <= cfg.maxAngularSpeed + 1e-6);
    for (const b of world.bodies) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y));
      assert.ok(b.x >= cfg.leftX + b.radius - 1e-5);
      assert.ok(b.x <= cfg.rightX - b.radius + 1e-5);
      assert.ok(b.y + b.radius <= cfg.floorY + 1e-4);
      assert.ok(Math.hypot(b.vx, b.vy) <= cfg.maxSpeed + 1e-5);
    }
    peak = Math.max(peak, world.heightMeters('pompom'));
  }
  assert.ok(peak > 3 && peak < 100, `peak ${peak}m should be exaggerated but bounded`);
});

test('a normal attempt settles and produces a finite score', () => {
  const world = makeWorld();
  const result = run(world, 10, true);
  assert.ok(result.quietAt !== null, 'attempt should settle within ten seconds');
  assert.ok(result.quietAt < 9.5, `settling at ${result.quietAt}s is too slow`);
  assert.ok(result.peak > 5);
  assert.ok(world.isQuiet());
});

test('a same-side launch ends without a fake high score', () => {
  const world = makeWorld({ qx: 320, qy: 120 });
  const result = run(world, 6);
  assert.ok(Number.isFinite(result.peak));
  assert.ok(result.peak < 5, `same-side setup unexpectedly scored ${result.peak.toFixed(2)}m`);
});
