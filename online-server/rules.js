'use strict';

function opposite(group) { return group === 'solid' ? 'stripe' : 'solid'; }
function groupForBall(number) { return number >= 1 && number <= 7 ? 'solid' : number >= 9 && number <= 15 ? 'stripe' : null; }

function resolveShot({ mode = '8ball', ballsBefore, simulation, group = null, shooterSeat = 0 }) {
  if (!Array.isArray(ballsBefore) || !simulation || !Array.isArray(simulation.balls) || !Array.isArray(simulation.events)) {
    throw new TypeError('Dados da tacada incompletos.');
  }
  if (shooterSeat !== 0 && shooterSeat !== 1) throw new RangeError('Assento do jogador inválido.');
  const isNineBall = mode === '9ball';
  const pocketed = simulation.events.filter(e => e.type === 'pocket' && Number.isInteger(e.ball) && e.ball > 0).map(e => e.ball);
  const scratch = !!simulation.ballInHand;
  const firstHit = simulation.firstHit;
  const remainingBefore = ballsBefore.filter(b => b.n > 0);
  const remainingAfter = simulation.balls.filter(b => b.n > 0);
  const lowest = remainingBefore.length ? Math.min(...remainingBefore.map(b => b.n)) : null;
  const cueContactIndex = simulation.events.findIndex(e => e.type === 'collision' && (e.a === 0 || e.b === 0));
  const railOrPocketAfterContact = cueContactIndex >= 0 && simulation.events.slice(cueContactIndex + 1)
    .some(e => e.type === 'rail' || (e.type === 'pocket' && e.ball !== 0));
  let foul = scratch || firstHit == null || !railOrPocketAfterContact;
  let nextGroup = group;
  let winnerSeat = null;
  const respot = isNineBall && pocketed.includes(9) && (scratch || firstHit !== lowest) ? [9] : [];

  if (isNineBall) {
    if (firstHit !== lowest) foul = true;
    if (!foul && pocketed.includes(9)) winnerSeat = shooterSeat;
  } else {
    const shooterGroup = group == null ? null : (shooterSeat === 0 ? group : opposite(group));
    const ownBefore = shooterGroup == null ? [] : remainingBefore.filter(b => groupForBall(b.n) === shooterGroup);
    if (firstHit === 8) {
      if (shooterGroup == null || ownBefore.length > 0) foul = true;
    } else if (firstHit != null && shooterGroup != null && groupForBall(firstHit) !== shooterGroup) {
      foul = true;
    }
    if (!foul && group == null) {
      const firstAssigned = pocketed.find(n => groupForBall(n));
      if (firstAssigned != null) {
        const pottedGroup = groupForBall(firstAssigned);
        nextGroup = shooterSeat === 0 ? pottedGroup : opposite(pottedGroup);
      }
    }
    if (pocketed.includes(8)) {
      const effectiveGroup = group == null ? (nextGroup == null ? null : (shooterSeat === 0 ? nextGroup : opposite(nextGroup))) : shooterGroup;
      const ownBeforeEight = effectiveGroup == null ? [] : remainingBefore.filter(b => groupForBall(b.n) === effectiveGroup);
      const ownRemaining = effectiveGroup == null ? [] : remainingAfter.filter(b => groupForBall(b.n) === effectiveGroup);
      const legalEight = !foul && effectiveGroup !== null && ownBeforeEight.length === 0 && ownRemaining.length === 0;
      if (!legalEight) foul = true;
      winnerSeat = legalEight ? shooterSeat : 1 - shooterSeat;
    }
  }

  if (winnerSeat != null) return {
    foul, scratch, firstHit, pocketed, respot, group: nextGroup,
    turn: shooterSeat, ballInHand: foul || scratch, winnerSeat
  };

  const ownGroup = nextGroup == null ? null : (shooterSeat === 0 ? nextGroup : opposite(nextGroup));
  const keptTurn = !foul && (isNineBall
    ? pocketed.length > 0
    : (ownGroup == null ? pocketed.some(n => groupForBall(n) != null) : pocketed.some(n => groupForBall(n) === ownGroup)));
  return {
    foul, scratch, firstHit, pocketed, respot, group: nextGroup,
    turn: foul || !keptTurn ? 1 - shooterSeat : shooterSeat,
    ballInHand: foul || scratch, winnerSeat: null
  };
}

module.exports = { resolveShot, groupForBall };
