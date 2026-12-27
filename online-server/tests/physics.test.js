'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { TABLE, BALL_RADIUS, FIXED_DT, validateBallState, stepPhysics, simulateShot } = require('../physics');

const cue = (overrides = {}) => ({ n: 0, x: 400, y: 350, vx: 0, vy: 0, sideSpin: 0, followSpin: 0, ...overrides });
const objectBall = (n, overrides = {}) => ({ n, x: 600, y: 350, vx: 0, vy: 0, sideSpin: 0, followSpin: 0, ...overrides });

test('validates unique numbered balls and requires the cue ball', () => {
  assert.equal(validateBallState([cue(), objectBall(1)]), true);
  assert.equal(validateBallState([cue(), objectBall(1), objectBall(1)]), false);
  assert.equal(validateBallState([objectBall(1)]), false);
  assert.equal(validateBallState([cue({ x: NaN })]), false);
});

test('applies cloth deceleration without changing a stationary ball', () => {
  const result = stepPhysics([cue({ vx: 300, vy: 0 }), objectBall(1)]);
  assert.ok(result.balls[0].vx < 300);
  assert.equal(result.balls[1].vx, 0);
  assert.equal(result.moving, true);
});

test('resolves a head-on ball collision and records first contact', () => {
  const state = [cue({ x: 400, vx: 500 }), objectBall(1, { x: 433 })];
  const result = stepPhysics(state);
  assert.equal(result.firstHit, 1);
  assert.ok(result.events.some(e => e.type === 'collision' && e.a === 0 && e.b === 1));
  assert.ok(result.balls[1].vx > 0);
});

test('reflects a ball from the left cushion', () => {
  const result = stepPhysics([cue({ x: TABLE.x + BALL_RADIUS + 0.2, vx: -250 }), objectBall(1)]);
  assert.equal(result.balls[0].x, TABLE.x + BALL_RADIUS);
  assert.ok(result.balls[0].vx > 0);
  assert.ok(result.events.some(e => e.type === 'rail' && e.side === 'left'));
});

test('removes an object ball captured by a pocket', () => {
  const result = stepPhysics([cue(), objectBall(1, { x: TABLE.x + 1, y: TABLE.y + 1 })]);
  assert.equal(result.balls.length, 1);
  assert.ok(result.events.some(e => e.type === 'pocket' && e.ball === 1));
});

test('cue-ball pocket creates ball-in-hand instead of deleting the cue ball', () => {
  const result = stepPhysics([cue({ x: TABLE.x + 1, y: TABLE.y + 1 }), objectBall(1)]);
  assert.equal(result.balls.length, 2);
  assert.equal(result.ballInHand, true);
  assert.equal(result.balls[0].x, -100);
});

test('simulates a complete shot deterministically and rejects invalid aim', () => {
  const initial = [cue(), objectBall(1)];
  const shot = { x: 100, y: 350, power: 0.2, spinX: 0, spinY: 0 };
  const a = simulateShot(initial, shot), b = simulateShot(initial, shot);
  assert.deepEqual(a, b);
  assert.equal(a.settled, true);
  assert.throws(() => simulateShot(initial, { ...shot, x: 399 }), /Direção/);
});

test('captures bounded deterministic playback frames when requested', () => {
  const initial = [cue(), objectBall(1)];
  const shot = { x: 100, y: 350, power: 0.2, spinX: 0, spinY: 0 };
  const a = simulateShot(initial, shot, { captureFrames: true });
  const b = simulateShot(initial, shot, { captureFrames: true });
  assert.ok(Array.isArray(a.frames));
  assert.ok(a.frames.length > 0 && a.frames.length <= 360);
  assert.deepEqual(a.frames, b.frames);
  assert.deepEqual(a.frames[a.frames.length - 1], a.balls);
});
