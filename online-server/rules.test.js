'use strict';
const assert = require('node:assert/strict');
const { resolveShot } = require('./rules');

function shot(mode, firstHit, events, pocketed = []) {
  const ballsBefore = [{ n: 0 }, { n: 1 }, { n: 2 }, { n: 9 }];
  const simulation = {
    balls: ballsBefore.filter(b => !pocketed.includes(b.n)),
    events: [...events, ...pocketed.map(ball => ({ type: 'pocket', ball }))],
    firstHit,
    ballInHand: false
  };
  return resolveShot({ mode, ballsBefore, simulation, shooterSeat: 0 });
}
const cueHit = { type: 'collision', a: 0, b: 1 };
assert.equal(shot('9ball', 1, [cueHit, { type: 'rail', ball: 1, side: 'top' }]).foul, false);
assert.equal(shot('9ball', 1, [cueHit]).foul, true);
assert.equal(shot('9ball', 1, [{ type: 'rail', ball: 2, side: 'top' }, cueHit]).foul, true);
assert.equal(shot('9ball', 1, [cueHit], [1]).foul, false);
assert.equal(shot('8ball', 1, [cueHit, { type: 'rail', ball: 1, side: 'left' }]).foul, false);
const prematureEight = shot('8ball', 1, [cueHit], [8]);
assert.equal(prematureEight.foul, true);
assert.equal(prematureEight.winnerSeat, 1);
console.log('Regras online: contato inicial, tabela/encaçapamento após contato e derrota na 8 prematura validados.');
