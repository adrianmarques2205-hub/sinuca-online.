'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveShot } = require('../rules');

const balls = nums => nums.map(n => ({ n }));
const simulation = (remaining, firstHit, pocketed = [], extras = {}) => ({
  balls: balls(remaining),
  events: pocketed.map(ball => ({ type: 'pocket', ball })),
  firstHit, ballInHand: false, ...extras
});

test('8-ball assigns groups to the player who legally pockets first', () => {
  const result = resolveShot({
    mode: '8ball', ballsBefore: balls([0, 1, 2, 9, 10, 8]),
    simulation: simulation([0, 2, 9, 10, 8], 1, [1]), group: null, shooterSeat: 0
  });
  assert.equal(result.foul, false);
  assert.equal(result.group, 'solid');
  assert.equal(result.turn, 0);
});

test('8-ball rejects first contact with the wrong group', () => {
  const result = resolveShot({
    mode: '8ball', ballsBefore: balls([0, 1, 9, 8]),
    simulation: simulation([0, 1, 9, 8], 9), group: 'solid', shooterSeat: 0
  });
  assert.equal(result.foul, true);
  assert.equal(result.turn, 1);
  assert.equal(result.ballInHand, true);
});

test('8-ball wins only after own group is cleared before the 8', () => {
  const win = resolveShot({
    mode: '8ball', ballsBefore: balls([0, 8]),
    simulation: simulation([0], 8, [8]), group: 'solid', shooterSeat: 0
  });
  const loss = resolveShot({
    mode: '8ball', ballsBefore: balls([0, 1, 8]),
    simulation: simulation([0, 1], 1, [8]), group: 'solid', shooterSeat: 0
  });
  assert.equal(win.winnerSeat, 0);
  assert.equal(loss.winnerSeat, 1);
});

test('9-ball requires first contact with the lowest numbered ball', () => {
  const result = resolveShot({
    mode: '9ball', ballsBefore: balls([0, 2, 3, 9]),
    simulation: simulation([0, 2, 3, 9], 3), shooterSeat: 0
  });
  assert.equal(result.foul, true);
  assert.equal(result.turn, 1);
});

test('9-ball awards the rack only when the 9 is pocketed legally', () => {
  const legal = resolveShot({
    mode: '9ball', ballsBefore: balls([0, 1, 9]),
    simulation: simulation([0, 1], 1, [9]), shooterSeat: 1
  });
  const foul = resolveShot({
    mode: '9ball', ballsBefore: balls([0, 1, 9]),
    simulation: simulation([0, 1], 1, [9], { ballInHand: true }), shooterSeat: 1
  });
  assert.equal(legal.winnerSeat, 1);
  assert.equal(foul.winnerSeat, null);
  assert.equal(foul.foul, true);
  assert.equal(foul.turn, 0);
});
