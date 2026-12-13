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

test("drawCard covers every kind; giveCard respects the hand limit", () => {
  const seen = new Set();
  for (let i = 0; i < tr.KINDS.length; i++) seen.add(tr.drawCard(() => (i + 0.5) / tr.KINDS.length));
  assert.deepEqual([...seen].sort(), [...tr.KINDS].sort());
  assert.equal(tr.drawCard(() => 0.999999), tr.KINDS[tr.KINDS.length - 1]);
  const hand = [];
  assert.equal(tr.giveCard(hand, "ice"), true);
  assert.equal(tr.giveCard(hand, "ink"), true);
  assert.equal(tr.giveCard(hand, "ward"), true);
  assert.equal(T.HAND_MAX, 3);
  assert.equal(hand.length, T.HAND_MAX);
  assert.equal(tr.giveCard(hand, "trip"), false);
  assert.equal(tr.giveCard([], "nonsense"), false);
});

test("who may play: an attack card and somebody to aim at", () => {
  const { r, hands, ids } = race([10, 10, 10], { 0: ["ice"], 1: ["ward"], 2: [] });
  assert.deepEqual(tr.openPick(r, hands), [ids[0]]);
  r.participants[1].status = "consumed";
  r.participants[2].status = "consumed";
  // nobody left to aim at: ice is useless, but a «Підніжка» on yourself is not
  assert.deepEqual(tr.openPick(r, hands), []);
  hands.get(ids[0]).push("trip");
  assert.deepEqual(tr.openPick(r, hands), [ids[0]]);
});

test("playing: one card each, no self, max 3 per target, all different, shields", () => {
  const { r, hands, ids } = race([10, 10, 10, 10, 10], {
    0: ["ice", "ink"],
    1: ["ice", "flip"],
    2: ["letters"],
    3: ["trap"],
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
  assert.equal(tr.playCard(r, hands, d, { kind: "trap", targetId: e, guess: 2 }).reason, "full");
  assert.equal(tr.playCard(r, hands, d, { kind: "trap", targetId: b, guess: 9 }).reason, "bad-guess");
  assert.equal(tr.playCard(r, hands, d, { kind: "trap", targetId: b, guess: 2 }).ok, true);
  assert.equal(tr.pickDone(r), false);
  assert.equal(tr.passPick(r, e), true);
  assert.equal(tr.pickDone(r), true);

  const plays = tr.closePick(r);
  assert.equal(plays.length, 4);
  assert.ok(plays.every((p) => !("guess" in p)), "the trap's guess stays secret");

  // e was hit by 3 cards -> shielded on the next question
  fb.beginStep(r, 0);
  const res = fb.resolveStep(r, tr.stepEffects(r));
  const after = tr.afterStep(r, hands, res);
  assert.deepEqual(after.shields, [e]);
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
  const { r, ids } = race([10, 10, 10, 10]);
  const [a, b, c] = ids;
  answer(r, [a, b, c]);
  const res = fb.resolveStep(r, { ice: [a, b, c] });
  assert.deepEqual(
    res.movers.map((m) => [m.id, m.to - m.from, !!m.iced]),
    [[a, 2, true], [b, 2, true], [c, 1, true]]
  );
});

test("«Підніжка»: fires only for the first correct answer, +4 to self or -3 to the target", () => {
  {
    const { r, ids } = race([10, 12, 10]);
    const [a, b] = ids;
    answer(r, [a, b]);
    const res = fb.resolveStep(r, { trips: [{ by: a, targetId: b }] });
    assert.deepEqual(res.trips, [{ by: a, targetId: b, fired: true }]);
    // b moved +3 to 15, then the trip: 12
    assert.deepEqual(res.knocks, [{ id: b, from: 15, to: 12, kind: "trip", by: a }]);
    assert.equal(r.participants[1].pos, 12);
  }
  {
    const { r, ids } = race([10, 10]);
    const [a, b] = ids;
    answer(r, [a, b]);
    const res = fb.resolveStep(r, { trips: [{ by: a, targetId: null }] });
    assert.equal(res.movers[0].to - res.movers[0].from, 4 + T.TRIP_SELF);
    assert.equal(res.movers[0].tripBonus, T.TRIP_SELF);
  }
  {
    // not first: nothing happens, and the card goes back to the hand
    const { r, hands, ids } = race([10, 10, 10], { 1: ["trip"] });
    const [a, b, c] = ids;
    tr.openPick(r, hands);
    tr.playCard(r, hands, b, { kind: "trip", targetId: c });
    tr.closePick(r);
    answer(r, [a, b]);
    const res = fb.resolveStep(r, tr.stepEffects(r));
    assert.deepEqual(res.trips, [{ by: b, targetId: c, fired: false }]);
    assert.deepEqual(res.knocks, []);
    assert.deepEqual(tr.afterStep(r, hands, res).returned, [{ id: b, kind: "trip" }]);
    assert.deepEqual(hands.get(b), ["trip"]);
  }
});

test("«Підніжка» on the leader stops them on the exit line", () => {
  const { r, ids } = race([28, 10]);
  const [leader, b] = ids;
  answer(r, [b, leader]); // b first (+4), the leader +3 -> 30 (exit), then -3
  const res = fb.resolveStep(r, { trips: [{ by: b, targetId: leader }] });
  assert.equal(res.winnerId, null);
  assert.equal(r.participants[0].pos, 27);
  assert.equal(r.participants[0].status, "racing");
});

test("«Пастка»: the guessed distance sends the target 2 back, also when standing still", () => {
  {
    const { r, ids } = race([10, 10]);
    const [a, b] = ids;
    answer(r, [b, a]); // a moves +3
    const res = fb.resolveStep(r, { traps: [{ by: b, targetId: a, guess: 3 }] });
    assert.deepEqual(res.traps, [{ by: b, targetId: a, guess: 3, actual: 3, fired: true }]);
    assert.equal(r.participants[0].pos, 11);
  }
  {
    const { r, ids } = race([10, 10]);
    const [a, b] = ids;
    answer(r, [b], [a]); // a wrong: stays
    const res = fb.resolveStep(r, { traps: [{ by: b, targetId: a, guess: 0 }] });
    assert.equal(res.traps[0].fired, true);
    assert.equal(r.participants[0].pos, 8);
  }
  {
    const { r, ids } = race([10, 10]);
    const [a, b] = ids;
    answer(r, [a]); // a +4, guessed 2
    const res = fb.resolveStep(r, { traps: [{ by: b, targetId: a, guess: 2 }] });
    assert.equal(res.traps[0].fired, false);
    assert.equal(r.participants[0].pos, 14);
  }
});

test("a card can push a racer into the darkness", () => {
  const { r, ids } = race([5, 12]);
  const [a, b] = ids;
  r.step = 2; // the darkness reaches 4 on the next question
  answer(r, [b], [a]);
  const res = fb.resolveStep(r, { traps: [{ by: b, targetId: a, guess: 0 }] });
  assert.equal(r.darkness, 4);
  assert.deepEqual(res.knocks, [{ id: a, from: 5, to: 3, kind: "trap", by: b }]);
  assert.deepEqual(res.consumed, [a]);
});

test("the lowest rating gets the catch-up card", () => {
  const { r, ids } = race([10, 10, 10]);
  r.participants[0].score = 50;
  r.participants[1].score = 3;
  r.participants[2].score = 7;
  assert.equal(tr.catchUpPlayer(r), ids[1]);
  const solo = race([10]);
  assert.equal(tr.catchUpPlayer(solo.r), null);
});
