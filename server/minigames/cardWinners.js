/**
 * Who draws a trap card for the final after a minigame (pure function).
 *
 * How many places are paid depends on how many people played the minigame:
 * 8 players — places 1-3, 4-7 — places 1-2, fewer than 4 — place 1 only.
 *
 * Places are the ones the result screens show: equal results share a place, so
 * everybody on a paid place gets a card. Nobody is paid for zero points or for
 * losing the minigame. Minigames without points have their own order:
 *   rps       the last one standing, then whoever was knocked out latest
 *   hotBomb   the survivors, by accepted words
 *   tugOfWar  the winning team, by pulls
 *   siege     the winning team, by damage done
 *   rat       only the lone rat (a team result has no places)
 */
const paidPlaces = (players) => (players >= 8 ? 3 : players >= 4 ? 2 : 1);

/** Compares two keys (arrays, bigger is better) like tuples. */
function better(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** { playerId: key } of everybody who has a place at all. */
function placeKeys(mg, results) {
  const keys = {};
  const lost = new Set(mg.minigameLoserIds || []);
  const scores = results.minigameScores || {};

  if (mg.minigameId === "rat") {
    if (mg.pendingWinnerId) keys[mg.pendingWinnerId] = [1];
    return keys;
  }
  if (mg.minigameId === "rps") {
    if (!mg.pendingWinnerId) return keys;
    for (const id of mg.contestantIds) {
      const out = (results.rounds || []).findIndex((r) => r.eliminated.includes(id));
      keys[id] = [id === mg.pendingWinnerId ? 1 : 0, out < 0 ? Infinity : out];
    }
    return keys;
  }
  if (mg.minigameId === "hotBomb") {
    if (lost.size) for (const id of mg.contestantIds) if (!lost.has(id)) keys[id] = [scores[id] || 0];
    return keys;
  }
  const errSum = results.perfectSecond?.errSum || results.tapeMeasure?.errSum; // breaks ties on points
  const stats = mg.minigameId === "mathRush" ? mg.mr : null;
  for (const id of mg.contestantIds) {
    if (lost.has(id) || !(scores[id] > 0)) continue;
    keys[id] = [scores[id], errSum ? -errSum[id] : 0, stats ? -stats[id].wrong : 0, stats ? -(stats[id].lastAt || 0) : 0];
  }
  return keys;
}

/** The ids that draw a card, best first. `results` is the minigame's results payload. */
function cardWinners(mg, results = {}) {
  if (!mg?.contestantIds || mg.contestantIds.length < 2) return [];
  const keys = placeKeys(mg, results);
  const ids = Object.keys(keys);
  const place = (id) => 1 + ids.filter((x) => better(keys[x], keys[id])).length;
  return ids.filter((id) => place(id) <= paidPlaces(mg.contestantIds.length)).sort((a, b) => place(a) - place(b));
}

module.exports = { cardWinners, paidPlaces };
