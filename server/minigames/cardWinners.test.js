const test = require("node:test");
const assert = require("node:assert/strict");
const { cardWinners, paidPlaces } = require("./cardWinners");

const ids = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const scored = (points, extra = {}) => ({
  mg: { minigameId: "blur", contestantIds: ids(points.length), minigameLoserIds: [], ...extra },
  results: { minigameScores: Object.fromEntries(points.map((p, i) => [`p${i + 1}`, p])) },
});
const run = ({ mg, results }) => cardWinners(mg, results);

test("paid places: 8 players — 3, 4-7 — 2, fewer — 1", () => {
  assert.deepEqual([1, 2, 3, 4, 7, 8, 9].map(paidPlaces), [1, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual(run(scored([1, 8, 3, 7, 5, 6, 2, 4])), ["p2", "p4", "p6"]);
  assert.deepEqual(run(scored([1, 4, 2, 3])), ["p2", "p4"]);
  assert.deepEqual(run(scored([1, 4, 2])), ["p2"]);
});

test("a shared place pays everybody on it; zero points and losers get nothing", () => {
  assert.deepEqual(run(scored([5, 5, 3, 1])), ["p1", "p2"]);
  assert.deepEqual(run(scored([5, 3, 3, 1])), ["p1", "p2", "p3"]);
  assert.deepEqual(run(scored([5, 0, 0, 0])), ["p1"]);
  assert.deepEqual(run(scored([5, 3, 3, 3], { minigameLoserIds: ["p2", "p3", "p4"] })), ["p1"]);
  assert.deepEqual(run(scored([9])), []);
});

test("ties on points: the summed error, then Math Rush's mistakes", () => {
  const a = scored([5, 5, 1], { minigameId: "perfectSecond" });
  a.results.perfectSecond = { errSum: { p1: 300, p2: 100, p3: 5 } };
  assert.deepEqual(run(a), ["p2"]);
  const b = scored([5, 5, 1], { minigameId: "mathRush", mr: { p1: { wrong: 0, lastAt: 9 }, p2: { wrong: 1, lastAt: 1 }, p3: { wrong: 0, lastAt: 1 } } });
  assert.deepEqual(run(b), ["p1"]);
});

test("rps: the winner, then whoever fell last", () => {
  const mg = { minigameId: "rps", contestantIds: ids(4), pendingWinnerId: "p3", minigameLoserIds: ["p1"] };
  const rounds = [{ eliminated: ["p2", "p4"] }, { eliminated: [] }, { eliminated: ["p1"] }];
  assert.deepEqual(cardWinners(mg, { rounds }), ["p3", "p1"]);
});

test("hot bomb: survivors by words; tug of war: the winning team by pulls; rat: only the lone rat", () => {
  const hb = { minigameId: "hotBomb", contestantIds: ids(4), minigameLoserIds: ["p1"] };
  assert.deepEqual(cardWinners(hb, { minigameScores: { p1: 9, p2: 2, p3: 4 } }), ["p3", "p2"]);
  assert.deepEqual(cardWinners({ ...hb, minigameLoserIds: [] }, { minigameScores: {} }), []);
  const tow = { minigameId: "tugOfWar", contestantIds: ids(4), minigameLoserIds: ["p1", "p2"] };
  assert.deepEqual(cardWinners(tow, { minigameScores: { p1: 90, p2: 80, p3: 20, p4: 30 } }), ["p4", "p3"]);
  assert.deepEqual(cardWinners({ minigameId: "rat", contestantIds: ids(4), pendingWinnerId: "p2" }, {}), ["p2"]);
  assert.deepEqual(cardWinners({ minigameId: "rat", contestantIds: ids(4), pendingWinnerId: null }, {}), []);
});
