/**
 * Trap cards of the final: the rules (finalTraps.js) and what reaches the track
 * (finalBattle.resolveStep with effects).
 */
const test = require("node:test");
const assert = require("node:assert/strict");

const { FINAL } = require("./config");
const fb = require("./finalBattle");
const tr = require("./finalTraps");

const T = FINAL.TRAPS;

/** A race with fixed cells (darkness far behind), hands as given. */
function race(cells, handsByIdx = {}) {
  const players = cells.map((_, i) => ({ id: `p${i}`, name: `P${i}`, score: 10 * (i + 1) }));
  const r = fb.createRace(players);
  r.participants.forEach((p, i) => (p.pos = p.start = cells[i]));
  const hands = new Map(players.map((p, i) => [p.id, [...(handsByIdx[i] || [])]]));
  return { r, hands, ids: players.map((p) => p.id) };
}

/** Open a question with correctIndex 0 and answer it: `order` answers right in this order. */
function answer(r, order, wrong = []) {
  fb.beginStep(r, 0);
  for (const id of order) fb.submitAnswer(r, id, 0);
  for (const id of wrong) fb.submitAnswer(r, id, 1);
}

test("drawCard covers every kind; the hand has no limit", () => {
  const seen = new Set();
  for (let i = 0; i < tr.KINDS.length; i++) seen.add(tr.drawCard(() => (i + 0.5) / tr.KINDS.length));
  assert.deepEqual([...seen].sort(), [...tr.KINDS].sort());
  assert.equal(tr.drawCard(() => 0.999999), tr.KINDS[tr.KINDS.length - 1]);
  const hand = [];
  for (let i = 0; i < 12; i++) assert.equal(tr.giveCard(hand, "ice"), true);
  assert.equal(hand.length, 12);
  assert.equal(tr.giveCard([], "nonsense"), false);
});

test("who may play: an attack card and somebody to aim at", () => {
  const { r, hands, ids } = race([10, 10, 10], { 0: ["ice"], 1: ["ward"], 2: [] });
  assert.deepEqual(tr.openPick(r, hands), [ids[0]]);
  r.participants[1].status = "consumed";
  r.participants[2].status = "consumed";
  assert.deepEqual(tr.openPick(r, hands), []); // nobody left to aim at
  // the only rival is at the door: a card that moves racers can't be played, a phone curse can
  Object.assign(r.participants[1], { status: "racing", pos: r.exit });
  assert.deepEqual(tr.openPick(r, hands), []);
  hands.get(ids[0]).push("ink");
  assert.deepEqual(tr.openPick(r, hands), [ids[0]]);
});

test("playing: one card each, no self, any number on a target but all different, shields", () => {
  const { r, hands, ids } = race([10, 10, 10, 10, 10], {
    0: ["ice", "ink"],
    1: ["ice", "flip"],
    2: ["letters"],
    3: ["steal"],
    4: ["flip"],
  });
  const [a, b, c, d, e] = ids;
  tr.openPick(r, hands);
  assert.equal(tr.playCard(r, hands, a, { kind: "ice", targetId: a }).reason, "self");
  assert.equal(tr.playCard(r, hands, a, { kind: "trip", targetId: b }).reason, "no-card");
  assert.equal(tr.playCard(r, hands, a, { kind: "ice", targetId: e }).ok, true);
  assert.deepEqual(hands.get(a), ["ink"]); // the card left the hand
  assert.equal(tr.playCard(r, hands, a, { kind: "ink", targetId: e }).reason, "already");
  assert.equal(tr.playCard(r, hands, b, { kind: "ice", targetId: e }).reason, "same-kind");
  assert.equal(tr.playCard(r, hands, b, { kind: "flip", targetId: e }).ok, true);
  assert.equal(tr.playCard(r, hands, c, { kind: "letters", targetId: e }).ok, true);
  assert.equal(tr.playCard(r, hands, d, { kind: "steal" }).reason, "no-target");
  assert.equal(tr.playCard(r, hands, d, { kind: "steal", targetId: e }).ok, true); // a fourth on e
  assert.equal(tr.pickDone(r), false);
  assert.equal(tr.passPick(r, e), true);
  assert.equal(tr.pickDone(r), true);

  const plays = tr.closePick(r);
  assert.equal(plays.length, 4);

  // e was hit by 4 cards -> shielded on the next question
  fb.beginStep(r, 0);
  fb.resolveStep(r, tr.stepEffects(r));
  assert.deepEqual(tr.afterStep(r), [e]);
  tr.openPick(r, hands);
  assert.equal(tr.playCard(r, hands, a, { kind: "ink", targetId: e }).reason, "shielded");
  assert.equal(tr.playCard(r, hands, a, { kind: "ink", targetId: c }).ok, true);
});

test("phone curses go to the target; «Оберіг» cancels one card", () => {
  const { r, hands, ids } = race([10, 10, 10], { 0: ["ink"], 1: ["flip"], 2: ["ward"] });
  const [a, b, c] = ids;
  tr.openPick(r, hands);
  tr.playCard(r, hands, a, { kind: "ink", targetId: c });
  tr.playCard(r, hands, b, { kind: "flip", targetId: c });
  const plays = tr.closePick(r);
  assert.equal(tr.useWard(r, hands, c).reason, "choose"); // two cards on c: say which
  assert.equal(tr.useWard(r, hands, a, plays[0].id).reason, "no-ward");
  const w = tr.useWard(r, hands, c, plays[1].id);
  assert.equal(w.ok, true);
  assert.equal(w.play.warded, true);
  assert.deepEqual(hands.get(c), []);
  assert.equal(tr.useWard(r, hands, c, plays[0].id).reason, "no-ward");
  assert.deepEqual(tr.stepEffects(r).curses, { [c]: ["ink"] });
});

test("«Лід» halves the move, rounded up: 4->2, 3->2, 2->1", () => {
  const { r, ids } = race([10, 10, 10]);
  answer(r, ids);
  const res = fb.resolveStep(r, { ice: ids });
  assert.deepEqual(res.movers.map((m) => [m.to - m.from, !!m.iced]), [[2, true], [2, true], [1, true]]);
});

test("«Підніжка»: a right answer keeps the target in place, a wrong or missing one costs TRIP", () => {
  const { r, ids } = race([10, 12, 10, 10]);
  const [a, b, c, d] = ids;
  answer(r, [b, a], [c]);
  const res = fb.resolveStep(r, { ice: [b], trips: [b, c, d].map((targetId) => ({ by: a, targetId })) });
  assert.deepEqual(res.movers.map((m) => [m.id, m.to - m.from, !!m.tripped]), [[b, 0, true], [a, 3, false]]);
  assert.deepEqual(res.knocks.map((k) => [k.id, k.from - k.to, k.kind]), [[c, T.TRIP, "trip"], [d, T.TRIP, "trip"]]);
});

test("«Крадіжка»: STEAL cells from the target to the thief; never more than the target has", () => {
  const { r, ids } = race([10, 12, 0]);
  const [a, b, c] = ids;
  answer(r, [], [a, b, c]);
  const res = fb.resolveStep(r, { steals: [{ by: a, targetId: b }, { by: b, targetId: c }] });
  assert.deepEqual(res.gains, [{ id: a, cells: T.STEAL, from: b }, { id: b, cells: 0, from: c }]);
  assert.deepEqual(r.participants.slice(0, 2).map((p) => p.pos), [10 + T.STEAL, 12 - T.STEAL]);
});

test("a stolen cell can bring the thief to the door, but does not open it", () => {
  const { r, ids } = race([29, 12]);
  const [a, b] = ids;
  answer(r, [], [a, b]);
  const res = fb.resolveStep(r, { steals: [{ by: a, targetId: b }] });
  assert.equal(r.participants[0].pos, r.exit);
  assert.equal(res.winnerId, null);
});

test("at the door only the phone curses work", () => {
  const race = { step: 5, exit: 30, participants: [{ id: "a", status: "racing", pos: 9 }, { id: "b", status: "racing", pos: 30 }] };
  for (const k of ["trip", "steal", "ice"]) assert.equal(tr.targetProblem(race, "a", "b", k), "at-door", k);
  for (const k of tr.PHONE_CURSES) assert.equal(tr.targetProblem(race, "a", "b", k), null, k);
});

test("a card can push a racer into the darkness", () => {
  const { r, ids } = race([5, 12]);
  const [a, b] = ids;
  r.step = 2; // the darkness reaches 4 on the next question
  answer(r, [b], [a]);
  const res = fb.resolveStep(r, { trips: [{ by: b, targetId: a }] });
  assert.equal(r.darkness, 4);
  assert.deepEqual(res.knocks, [{ id: a, from: 5, to: 3, kind: "trip", by: b }]);
  assert.deepEqual(res.consumed, [a]);
});

test("the final starts: every empty hand draws one card, the others keep theirs", () => {
  const { r, hands, ids } = race([10, 10, 10], { 1: ["ice", "ice"] });
  assert.deepEqual(tr.dealToEmptyHands(r, hands, () => 0), [ids[0], ids[2]]);
  assert.deepEqual([...hands.values()], [["trip"], ["ice", "ice"], ["trip"]]);
  const solo = race([10]);
  assert.deepEqual(tr.dealToEmptyHands(solo.r, solo.hands), []);
});
