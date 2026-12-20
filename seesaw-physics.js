/*
 * Small, dependency-free physics model for the seesaw game.
 *
 * The board has one rotational degree of freedom around a fixed pivot.  The
 * characters are circles with mass but no spin.  A fixed-step sequential
 * impulse solver handles velocity constraints; a separate position pass
 * removes overlap without turning placement overlap into launch energy.
 *
 * Works as a plain browser script (window.SeesawPhysics) and in Node
 * (require('./seesaw-physics.js')).
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SeesawPhysics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PIXELS_PER_METER = 100;
  const DEFAULT_CONFIG = Object.freeze({
    pivotX: 500,
    pivotY: 430,
    halfLength: 300,
    halfThickness: 14,
    plankMass: 2,
    tiltLimit: (20 * Math.PI) / 180,
    floorY: 575,
    leftX: 28,
    rightX: 972,
    gravity: 1200,
    fixedDt: 1 / 240,
    solverIterations: 24,
    positionIterations: 4,
    bodyBoardRestitution: 0.95,
    floorRestitution: 0.16,
    wallRestitution: 0.2,
    bodyRestitution: 0.28,
    stopRestitution: 0.8,
    stopHoldSlop: (0.6 * Math.PI) / 180,
    boardFriction: 0.8,
    floorFriction: 0.7,
    bodyFriction: 0.25,
    linearDamping: 0.07,
    angularDamping: 0.04,
    maxSpeed: 2800,
    maxAngularSpeed: 20,
    restThreshold: 18,
    contactSlop: 0.6,
    quietSpeed: 20,
    quietOmega: 0.18,
  });

  const DEFAULT_STARS = Object.freeze([3, 10, 16]);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const cross = (ax, ay, bx, by) => ax * by - ay * bx;

  function makeBody(spec) {
    const r = Math.max(1, Number(spec.radius));
    const m = Math.max(0.001, Number(spec.mass));
    return {
      id: spec.id,
      x: Number(spec.x),
      y: Number(spec.y),
      vx: 0,
      vy: 0,
      radius: r,
      mass: m,
      invMass: 1 / m,
      invI: 0,
      isBoard: false,
    };
  }

  function createWorld(options) {
    const cfg = Object.assign({}, DEFAULT_CONFIG, options || {});
    if (!Array.isArray(cfg.bodies) || cfg.bodies.length === 0) {
      throw new Error('SeesawPhysics.createWorld needs a non-empty bodies array');
    }
    const bodies = cfg.bodies.map(makeBody);
    if (new Set(bodies.map((b) => b.id)).size !== bodies.length) {
      throw new Error('SeesawPhysics body ids must be unique');
    }
    const board = {
      angle: 0,
      omega: 0,
      invMass: 0,
      invI: 1 / ((cfg.plankMass * cfg.halfLength * cfg.halfLength) / 3),
      isBoard: true,
    };
    const staticBody = { invMass: 0, invI: 0, isStatic: true };
    const initialBottom = new Map();
    const minBottom = new Map();
    for (const b of bodies) {
      const bottom = b.y + b.radius;
      initialBottom.set(b.id, bottom);
      minBottom.set(b.id, bottom);
    }

    const state = { cfg, board, bodies, initialBottom, minBottom, time: 0 };

    function pointOf(obj, rx, ry) {
      if (obj.isBoard) {
        // Only the board rotates.  Its centre is the fixed pivot.
        return { x: -obj.omega * ry, y: obj.omega * rx };
      }
      if (obj.isStatic) return { x: 0, y: 0 };
      return { x: obj.vx, y: obj.vy };
    }

    function applyImpulse(contact, jx, jy) {
      const { a, b, rax, ray, rbx, rby } = contact;
      if (a.invMass) {
        a.vx += jx * a.invMass;
        a.vy += jy * a.invMass;
      }
      if (a.isBoard) a.omega += cross(rax, ray, jx, jy) * a.invI;
      if (b.invMass) {
        b.vx -= jx * b.invMass;
        b.vy -= jy * b.invMass;
      }
      if (b.isBoard) b.omega -= cross(rbx, rby, jx, jy) * b.invI;
    }

    function inverseMass(a, b, rax, ray, rbx, rby, dx, dy) {
      const ca = cross(rax, ray, dx, dy);
      const cb = cross(rbx, rby, dx, dy);
      return a.invMass + b.invMass + (a.invI || 0) * ca * ca + (b.invI || 0) * cb * cb;
    }

    function relativeVelocity(contact, dx, dy) {
      const va = pointOf(contact.a, contact.rax, contact.ray);
      const vb = pointOf(contact.b, contact.rbx, contact.rby);
      return (va.x - vb.x) * dx + (va.y - vb.y) * dy;
    }

    function contact(a, b, n, pointX, pointY, restitution, friction) {
      const rax = a.isBoard ? pointX - cfg.pivotX : a.isStatic ? 0 : pointX - a.x;
      const ray = a.isBoard ? pointY - cfg.pivotY : a.isStatic ? 0 : pointY - a.y;
      const rbx = b.isBoard ? pointX - cfg.pivotX : b.isStatic ? 0 : pointX - b.x;
      const rby = b.isBoard ? pointY - cfg.pivotY : b.isStatic ? 0 : pointY - b.y;
      const kn = inverseMass(a, b, rax, ray, rbx, rby, n.x, n.y);
      const tx = -n.y;
      const ty = n.x;
      const kt = inverseMass(a, b, rax, ray, rbx, rby, tx, ty);
      return {
        a, b, rax, ray, rbx, rby,
        nx: n.x, ny: n.y, tx, ty, kn, kt,
        restitution, friction, accN: 0, accT: 0, targetVn: 0,
      };
    }

    function boardSurfacePoint(qx, qy, nx, ny) {
      return { x: qx + nx * cfg.halfThickness, y: qy + ny * cfg.halfThickness };
    }

    function bodyBoardContacts(b, out) {
      const c = Math.cos(board.angle);
      const s = Math.sin(board.angle);
      // Closest point on the board's central segment.
      const dx = b.x - cfg.pivotX;
      const dy = b.y - cfg.pivotY;
      const along = clamp(dx * c + dy * s, -cfg.halfLength, cfg.halfLength);
      const qx = cfg.pivotX + c * along;
      const qy = cfg.pivotY + s * along;
      let nx = b.x - qx;
      let ny = b.y - qy;
      let dist = Math.hypot(nx, ny);
      if (dist < 1e-9) {
        // The centre is exactly on the plank's centreline.  Pick the side the
        // character is visually on, or the top side as a deterministic default.
        if (b.y < cfg.pivotY) { nx = 0; ny = -1; } else { nx = 0; ny = 1; }
        dist = 0;
      } else {
        nx /= dist;
        ny /= dist;
      }
      const gap = dist - (b.radius + cfg.halfThickness);
      // Keep a tiny skin around resting contacts.  Position correction leaves
      // bodies exactly on the surface; without this skin they would be
      // considered separated on the next step and gravity would accumulate.
      if (gap < cfg.contactSlop) {
        const p = boardSurfacePoint(qx, qy, nx, ny);
        out.push(contact(b, board, { x: nx, y: ny }, p.x, p.y,
          cfg.bodyBoardRestitution, cfg.boardFriction));
      }
    }

    function bodyBodyContacts(a, b, out) {
      let nx = a.x - b.x;
      let ny = a.y - b.y;
      let dist = Math.hypot(nx, ny);
      if (dist >= a.radius + b.radius + cfg.contactSlop) return;
      if (dist < 1e-9) { nx = 0; ny = -1; dist = 0; }
      else { nx /= dist; ny /= dist; }
      const px = a.x - nx * a.radius;
      const py = a.y - ny * a.radius;
      out.push(contact(a, b, { x: nx, y: ny }, px, py,
        cfg.bodyRestitution, cfg.bodyFriction));
    }

    function staticContacts(b, out) {
      if (b.y + b.radius > cfg.floorY - cfg.contactSlop) {
        out.push(contact(b, staticBody, { x: 0, y: -1 },
          b.x, b.y + b.radius, cfg.floorRestitution, cfg.floorFriction));
      }
      if (b.x - b.radius < cfg.leftX + cfg.contactSlop) {
        out.push(contact(b, staticBody, { x: 1, y: 0 },
          b.x - b.radius, b.y, cfg.wallRestitution, cfg.floorFriction));
      }
      if (b.x + b.radius > cfg.rightX - cfg.contactSlop) {
        out.push(contact(b, staticBody, { x: -1, y: 0 },
          b.x + b.radius, b.y, cfg.wallRestitution, cfg.floorFriction));
      }
    }

    function buildVelocityContacts() {
      const contacts = [];
      for (const b of bodies) {
        bodyBoardContacts(b, contacts);
        staticContacts(b, contacts);
      }
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          bodyBodyContacts(bodies[i], bodies[j], contacts);
        }
      }
      return contacts;
    }

    function solveVelocities(contacts, dt) {
      for (const c of contacts) {
        const vn = relativeVelocity(c, c.nx, c.ny);
        c.targetVn = vn < -cfg.restThreshold ? -c.restitution * vn : 0;
      }
      for (let it = 0; it < cfg.solverIterations; it++) {
        for (const c of contacts) {
          let vn = relativeVelocity(c, c.nx, c.ny);
          let lambda = -(vn - c.targetVn) / c.kn;
          const nextN = Math.max(0, c.accN + lambda);
          lambda = nextN - c.accN;
          c.accN = nextN;
          if (lambda !== 0) applyImpulse(c, c.nx * lambda, c.ny * lambda);

          const vt = relativeVelocity(c, c.tx, c.ty);
          let jt = -vt / c.kt;
          const maxT = c.friction * c.accN;
          const nextT = clamp(c.accT + jt, -maxT, maxT);
          jt = nextT - c.accT;
          c.accT = nextT;
          if (jt !== 0) applyImpulse(c, c.tx * jt, c.ty * jt);
        }
        // Once the board is resting against a stop, characters pushing it
        // farther must not make it jitter against the limiter every step.
        // A fresh hit is handled by correctBoardLimit after integration.
        if (board.angle >= cfg.tiltLimit - cfg.stopHoldSlop && board.omega > 0) {
          board.omega = 0;
        } else if (board.angle <= -cfg.tiltLimit + cfg.stopHoldSlop && board.omega < 0) {
          board.omega = 0;
        }
      }
    }

    function applyPositionImpulse(a, b, rax, ray, rbx, rby, nx, ny, lambda) {
      const jx = nx * lambda;
      const jy = ny * lambda;
      if (a.invMass) { a.x += jx * a.invMass; a.y += jy * a.invMass; }
      if (a.isBoard) a.angle += cross(rax, ray, jx, jy) * a.invI;
      if (b.invMass) { b.x -= jx * b.invMass; b.y -= jy * b.invMass; }
      if (b.isBoard) b.angle -= cross(rbx, rby, jx, jy) * b.invI;
    }

    function pushApart(penetration, a, b, nx, ny, pointX, pointY) {
      if (penetration <= 0.01) return;
      const rax = a.isBoard ? pointX - cfg.pivotX : a.isStatic ? 0 : pointX - a.x;
      const ray = a.isBoard ? pointY - cfg.pivotY : a.isStatic ? 0 : pointY - a.y;
      const rbx = b.isBoard ? pointX - cfg.pivotX : b.isStatic ? 0 : pointX - b.x;
      const rby = b.isBoard ? pointY - cfg.pivotY : b.isStatic ? 0 : pointY - b.y;
      const k = inverseMass(a, b, rax, ray, rbx, rby, nx, ny);
      if (k <= 1e-12) return;
      const lambda = (0.72 * (penetration - 0.04)) / k;
      if (lambda > 0) applyPositionImpulse(a, b, rax, ray, rbx, rby, nx, ny, lambda);
    }

    function correctBoardLimit() {
      let hit = 0;
      if (board.angle > cfg.tiltLimit) {
        hit = board.angle - cfg.tiltLimit;
        board.angle = cfg.tiltLimit;
        if (board.omega > 0) board.omega = board.omega > 6 ? -cfg.stopRestitution * board.omega : 0;
      } else if (board.angle < -cfg.tiltLimit) {
        hit = board.angle + cfg.tiltLimit;
        board.angle = -cfg.tiltLimit;
        if (board.omega < 0) board.omega = board.omega < -6 ? -cfg.stopRestitution * board.omega : 0;
      }
      return hit;
    }

    function correctPositions() {
      for (let it = 0; it < cfg.positionIterations; it++) {
        correctBoardLimit();
        for (const b of bodies) {
          // A cheap hard boundary for the character's centre.  Board and
          // character contacts get the smoother, mass-aware correction below.
          b.x = clamp(b.x, cfg.leftX + b.radius, cfg.rightX - b.radius);
          if (b.y + b.radius > cfg.floorY) b.y = cfg.floorY - b.radius;
        }

        for (const b of bodies) {
          const c = Math.cos(board.angle);
          const s = Math.sin(board.angle);
          const dx = b.x - cfg.pivotX;
          const dy = b.y - cfg.pivotY;
          const along = clamp(dx * c + dy * s, -cfg.halfLength, cfg.halfLength);
          const qx = cfg.pivotX + c * along;
          const qy = cfg.pivotY + s * along;
          let nx = b.x - qx;
          let ny = b.y - qy;
          let dist = Math.hypot(nx, ny);
          if (dist < 1e-9) {
            if (b.y < cfg.pivotY) { nx = 0; ny = -1; } else { nx = 0; ny = 1; }
          } else { nx /= dist; ny /= dist; }
          const penetration = b.radius + cfg.halfThickness - dist;
          const p = boardSurfacePoint(qx, qy, nx, ny);
          pushApart(penetration, b, board, nx, ny, p.x, p.y);
        }

        for (let i = 0; i < bodies.length; i++) {
          for (let j = i + 1; j < bodies.length; j++) {
            const a = bodies[i];
            const b = bodies[j];
            let nx = a.x - b.x;
            let ny = a.y - b.y;
            let dist = Math.hypot(nx, ny);
            if (dist >= a.radius + b.radius) continue;
            if (dist < 1e-9) { nx = 0; ny = -1; dist = 0; }
            else { nx /= dist; ny /= dist; }
            const px = a.x - nx * a.radius;
            const py = a.y - ny * a.radius;
            pushApart(a.radius + b.radius - dist, a, b, nx, ny, px, py);
          }
        }
        correctBoardLimit();
      }
      for (const b of bodies) {
        b.x = clamp(b.x, cfg.leftX + b.radius, cfg.rightX - b.radius);
        if (b.y + b.radius > cfg.floorY) b.y = cfg.floorY - b.radius;
      }
    }

    function recordPeaksAndLimit() {
      for (const b of bodies) {
        const bottom = b.y + b.radius;
        if (bottom < minBottom.get(b.id)) minBottom.set(b.id, bottom);
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > cfg.maxSpeed) {
          const k = cfg.maxSpeed / speed;
          b.vx *= k;
          b.vy *= k;
        }
      }
      if (Math.abs(board.omega) > cfg.maxAngularSpeed) {
        board.omega = Math.sign(board.omega) * cfg.maxAngularSpeed;
      }
    }

    function step(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return [];
      state.time += dt;
      const impacts = [];

      for (const b of bodies) b.vy += cfg.gravity * dt;

      const contacts = buildVelocityContacts();
      const incoming = new Map();
      for (const c of contacts) {
        const vn = relativeVelocity(c, c.nx, c.ny);
        if (vn < -60) {
          const ids = [c.a.id, c.b.id, c.a.isBoard ? 'board' : '', c.b.isBoard ? 'board' : '']
            .filter(Boolean).sort().join('|');
          const prev = incoming.get(ids);
          if (!prev || vn < prev.speed) {
            incoming.set(ids, {
              a: c.a.isBoard ? 'board' : c.a.isStatic ? 'world' : c.a.id,
              b: c.b.isBoard ? 'board' : c.b.isStatic ? 'world' : c.b.id,
              speed: -vn,
            });
          }
        }
      }
      solveVelocities(contacts, dt);
      for (const hit of incoming.values()) impacts.push(hit);

      for (const b of bodies) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }
      const prevAngle = board.angle;
      board.angle += board.omega * dt;
      const corrected = Math.abs(board.angle) - cfg.tiltLimit;
      correctBoardLimit();
      if (corrected > 0.000001) {
        impacts.push({
          a: 'board', b: 'stop',
          speed: Math.abs((board.angle - prevAngle) / dt),
        });
      }

      const airK = Math.exp(-cfg.linearDamping * dt);
      for (const b of bodies) { b.vx *= airK; b.vy *= airK; }
      board.omega *= Math.exp(-cfg.angularDamping * dt);

      correctPositions();
      recordPeaksAndLimit();
      return impacts;
    }

    function riseOf(id) {
      if (!minBottom.has(id)) return 0;
      return Math.max(0, initialBottom.get(id) - minBottom.get(id));
    }

    function heightMeters(id) {
      return riseOf(id) / PIXELS_PER_METER;
    }

    function bottomOf(id) {
      const b = bodies.find((body) => body.id === id);
      return b ? b.y + b.radius : NaN;
    }

    function isQuiet() {
      for (const b of bodies) {
        if (Math.hypot(b.vx, b.vy) > cfg.quietSpeed) return false;
      }
      return Math.abs(board.omega) < cfg.quietOmega;
    }

    return {
      cfg, board, bodies, step,
      riseOf, heightMeters, bottomOf, isQuiet,
      get time() { return state.time; },
      get peaks() {
        const out = {};
        for (const b of bodies) out[b.id] = minBottom.get(b.id);
        return out;
      },
    };
  }

  function starsForHeight(heightMeters, thresholds) {
    const t = Array.isArray(thresholds) && thresholds.length === 3
      ? thresholds : DEFAULT_STARS;
    if (!Number.isFinite(heightMeters)) return 0;
    if (heightMeters >= t[2]) return 3;
    if (heightMeters >= t[1]) return 2;
    if (heightMeters >= t[0]) return 1;
    return 0;
  }

  return {
    DEFAULT_CONFIG,
    DEFAULT_STARS,
    PIXELS_PER_METER,
    createWorld,
    starsForHeight,
  };
});
