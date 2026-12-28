'use strict';

// Deterministic server-side 2D simulation. Coordinates and coefficients are
// intentionally aligned with the current Android canvas implementation.
const TABLE = Object.freeze({ x: 66, y: 56, w: 1148, h: 608 });
const BALL_RADIUS = 17;
const POCKET_RADIUS = 30;
const POCKET_CAPTURE_RADIUS = POCKET_RADIUS - 2;
const POCKETS = Object.freeze([
  { x: TABLE.x, y: TABLE.y }, { x: TABLE.x + TABLE.w / 2, y: TABLE.y },
  { x: TABLE.x + TABLE.w, y: TABLE.y }, { x: TABLE.x, y: TABLE.y + TABLE.h },
  { x: TABLE.x + TABLE.w / 2, y: TABLE.y + TABLE.h },
  { x: TABLE.x + TABLE.w, y: TABLE.y + TABLE.h }
]);
const FIXED_DT = 1 / 120;
const MAX_SHOT_STEPS = 12000;
const RAIL_RESTITUTION = 0.94;
const BALL_RESTITUTION = 0.965;
const CLOTH_DECELERATION = 112;
const RAIL_GRIP = 0.992;
const STOP_SPEED = 0.65;

function finite(value) { return typeof value === 'number' && Number.isFinite(value); }
function validateBallState(balls) {
  if (!Array.isArray(balls) || balls.length < 1 || balls.length > 16) return false;
  const seen = new Set();
  for (const b of balls) {
    if (!b || !Number.isInteger(b.n) || b.n < 0 || b.n > 15 || seen.has(b.n)) return false;
    seen.add(b.n);
    if (![b.x, b.y, b.vx, b.vy].every(finite)) return false;
    if (Math.abs(b.x) > 1430 || Math.abs(b.y) > 870 || Math.abs(b.vx) > 2000 || Math.abs(b.vy) > 2000) return false;
    for (const key of ['sideSpin', 'followSpin']) if (b[key] !== undefined && (!finite(b[key]) || Math.abs(b[key]) > 1)) return false;
    for (const key of ['qw', 'qx', 'qy', 'qz']) if (b[key] !== undefined && (!finite(b[key]) || Math.abs(b[key]) > 1.001)) return false;
  }
  return seen.has(0);
}

function rollQuaternion(b, dx, dy) {
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-5) return;
  const half = distance / (2 * BALL_RADIUS), sn = Math.sin(half), cs = Math.cos(half);
  const ax = -dy / distance, ay = dx / distance;
  const qw = b.qw ?? 1, qx = b.qx || 0, qy = b.qy || 0, qz = b.qz || 0;
  const nw = cs * qw - sn * (ax * qx + ay * qy);
  const nx = cs * qx + sn * ax * qw + sn * ay * qz;
  const ny = cs * qy + sn * ay * qw - sn * ax * qz;
  const nz = cs * qz + sn * (ax * qy - ay * qx);
  const norm = Math.hypot(nw, nx, ny, nz) || 1;
  b.qw = nw / norm; b.qx = nx / norm; b.qy = ny / norm; b.qz = nz / norm;
}

function stepPhysics(input, dt = FIXED_DT, options = {}) {
  if (!validateBallState(input)) throw new TypeError('Estado de bolas inválido.');
  if (!finite(dt) || dt <= 0 || dt > 0.05) throw new RangeError('Passo de simulação inválido.');
  const balls = input.map(b => ({ ...b, qw: finite(b.qw) ? b.qw : 1, qx: finite(b.qx) ? b.qx : 0, qy: finite(b.qy) ? b.qy : 0, qz: finite(b.qz) ? b.qz : 0, sideSpin: Number(b.sideSpin) || 0, followSpin: Number(b.followSpin) || 0 }));
  const events = [];
  let ballInHand = !!options.ballInHand;
  let firstHit = null;

  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b.n === 0 && ballInHand) continue;
    const side = Number(b.sideSpin) || 0;
    const speed0 = Math.hypot(b.vx, b.vy);
    if (speed0 > 0.01) {
      const follow = Number(b.followSpin) || 0;
      const ux = b.vx / speed0, uy = b.vy / speed0;
      if (Math.abs(side) > 0.005) {
        const curve = side * speed0 * 0.16 * dt;
        b.vx += -uy * curve;
        b.vy += ux * curve;
        b.sideSpin = side * Math.exp(-1.05 * dt);
      }
      const speed = Math.hypot(b.vx, b.vy);
      const next = Math.max(0, speed - CLOTH_DECELERATION * (1 - follow * 0.30) * dt);
      const scale = speed > 0 ? next / speed : 0;
      b.vx *= scale; b.vy *= scale;
      b.followSpin = follow * Math.exp(-0.72 * dt);
      const dx = b.vx * dt, dy = b.vy * dt;
      b.x += dx; b.y += dy;
      b.angle = (Number(b.angle) || 0) + Math.hypot(dx, dy) / BALL_RADIUS;
      rollQuaternion(b, dx, dy);
    } else { b.vx = 0; b.vy = 0; }

    let pocketed = false;
    for (const p of POCKETS) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < POCKET_CAPTURE_RADIUS) {
        events.push({ type: 'pocket', ball: b.n, pocket: { x: p.x, y: p.y } });
        if (b.n === 0) {
          b.x = -100; b.y = -100; b.vx = 0; b.vy = 0;
          b.sideSpin = 0; b.followSpin = 0; b.qw = 1; b.qx = 0; b.qy = 0; b.qz = 0; ballInHand = true;
        } else {
          balls.splice(i, 1); i--;
        }
        pocketed = true; break;
      }
    }
    if (pocketed) continue;

    if (b.x < TABLE.x + BALL_RADIUS) {
      b.x = TABLE.x + BALL_RADIUS;
      b.vx = Math.abs(b.vx) * RAIL_RESTITUTION;
      b.vy += side * 0.035 * Math.abs(b.vx); b.vy *= RAIL_GRIP; b.sideSpin *= 0.72;
      events.push({ type: 'rail', ball: b.n, side: 'left' });
    }
    if (b.x > TABLE.x + TABLE.w - BALL_RADIUS) {
      b.x = TABLE.x + TABLE.w - BALL_RADIUS;
      b.vx = -Math.abs(b.vx) * RAIL_RESTITUTION;
      b.vy -= side * 0.035 * Math.abs(b.vx); b.vy *= RAIL_GRIP; b.sideSpin *= 0.72;
      events.push({ type: 'rail', ball: b.n, side: 'right' });
    }
    if (b.y < TABLE.y + BALL_RADIUS) {
      b.y = TABLE.y + BALL_RADIUS;
      b.vy = Math.abs(b.vy) * RAIL_RESTITUTION;
      b.vx -= side * 0.035 * Math.abs(b.vy); b.vx *= RAIL_GRIP; b.sideSpin *= 0.72;
      events.push({ type: 'rail', ball: b.n, side: 'top' });
    }
    if (b.y > TABLE.y + TABLE.h - BALL_RADIUS) {
      b.y = TABLE.y + TABLE.h - BALL_RADIUS;
      b.vy = -Math.abs(b.vy) * RAIL_RESTITUTION;
      b.vx += side * 0.035 * Math.abs(b.vy); b.vx *= RAIL_GRIP; b.sideSpin *= 0.72;
      events.push({ type: 'rail', ball: b.n, side: 'bottom' });
    }
  }

  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
      if (distance >= 2 * BALL_RADIUS || distance < 1e-8) continue;
      const nx = dx / distance, ny = dy / distance, tx = -ny, ty = nx;
      const overlap = 2 * BALL_RADIUS - distance;
      a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5;
      b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5;
      const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (relative < 0) {
        if (a.n === 0 || b.n === 0) {
          if (firstHit === null) firstHit = a.n === 0 ? b.n : a.n;
        }
        const impulse = -(1 + BALL_RESTITUTION) * relative * 0.5;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        const tangent = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty;
        const english = ((Number(a.sideSpin) || 0) - (Number(b.sideSpin) || 0)) * Math.min(1, Math.abs(relative) / 650) * 34;
        const friction = Math.max(-Math.abs(impulse) * 0.22, Math.min(Math.abs(impulse) * 0.22, -tangent * 0.10 + english));
        a.vx -= friction * tx; a.vy -= friction * ty;
        b.vx += friction * tx; b.vy += friction * ty;
        const spinTransfer = Math.max(-0.22, Math.min(0.22, friction * 0.0025));
        a.sideSpin = Math.max(-1, Math.min(1, (Number(a.sideSpin) || 0) - spinTransfer));
        b.sideSpin = Math.max(-1, Math.min(1, (Number(b.sideSpin) || 0) + spinTransfer));
        a.sideSpin *= 0.72;
        b.sideSpin *= 0.72;
        events.push({ type: 'collision', a: a.n, b: b.n });
      }
    }
  }

  const moving = balls.some(b => Math.hypot(b.vx, b.vy) > STOP_SPEED);
  return { balls, events, moving, ballInHand, firstHit };
}

function simulateShot(input, shot, options = {}) {
  if (!validateBallState(input)) throw new TypeError('Estado inicial inválido.');
  if (!shot || ![shot.x, shot.y, shot.power].every(finite) || shot.power < 0 || shot.power > 1 ||
      Math.abs(shot.x) > 1280 || Math.abs(shot.y) > 720) throw new TypeError('Tacada inválida.');
  const balls = input.map(b => ({ ...b }));
  const cue = balls.find(b => b.n === 0);
  if (!cue || cue.x < 0 || cue.y < 0) throw new TypeError('Bola branca indisponível.');
  const dx = cue.x - shot.x, dy = cue.y - shot.y, distance = Math.hypot(dx, dy);
  if (distance < 8) throw new TypeError('Direção da tacada inválida.');
  const power = 1850 * shot.power, ux = dx / distance, uy = dy / distance;
  const spinX = Math.max(-1, Math.min(1, finite(shot.spinX) ? shot.spinX : 0));
  const spinY = Math.max(-1, Math.min(1, finite(shot.spinY) ? shot.spinY : 0));
  cue.vx = ux * power - uy * spinX * power * 0.10;
  cue.vy = uy * power + ux * spinX * power * 0.10;
  cue.sideSpin = spinX; cue.followSpin = spinY;

  const events = [];
  const frames = options.captureFrames ? [] : null;
  const frameInterval = frames ? Math.max(1, Math.ceil(MAX_SHOT_STEPS / 360)) : Infinity;
  let firstHit = null, ballInHand = !!options.ballInHand, steps = 0;
  for (; steps < MAX_SHOT_STEPS; steps++) {
    const result = stepPhysics(balls, FIXED_DT, { ballInHand });
    balls.splice(0, balls.length, ...result.balls);
    ballInHand = result.ballInHand;
    if (firstHit === null && result.firstHit !== null) firstHit = result.firstHit;
    events.push(...result.events);
    if (frames && (steps % frameInterval === 0 || !result.moving)) frames.push(balls.map(b => ({...b})));
    if (!result.moving) break;
  }
  return { balls, events, firstHit, ballInHand, steps: steps + 1, settled: steps < MAX_SHOT_STEPS, ...(frames ? { frames } : {}) };
}

module.exports = { TABLE, BALL_RADIUS, POCKETS, FIXED_DT, MAX_SHOT_STEPS, validateBallState, stepPhysics, simulateShot };
