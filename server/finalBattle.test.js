/**
 * Final race rules (pure). The timer/socket wiring is covered in phases.test.js.
 */
const test = require("node:test");
const assert = require("node:assert/strict");

const fb = require("./finalBattle");
const { pickFinalDeck } = require("./questions");
const { FINAL } = require("./config");

const mkPlayers = (specs) =>
  specs.map((s, i) => ({
    id: s.id || `p${i + 1}`,
    name: s.name || `P${i + 1}`,
    score: s.score ?? 0,
    isGhost: !!s.isGhost,
    characterSlot: i + 1,
  }));

/** A race where every participant starts on `pos` (bypasses the rating). */
function raceAt(positions, extra = {}) {
  const race = fb.createRace(mkPlayers(positions.map(() => ({}))));
  race.participants.forEach((p, i) => (p.pos = positions[i]));
  Object.assign(race, extra);
  return race;
}

const pos = (race, id) => race.participants.find((p) => p.id === id).pos;
test("duel: two racers left, or exactly two at the door; one title card per pair; never in a final of two", () => {
  const left = raceAt([20, 21, 22]);
  const [a, b, c] = left.participants.map((p) => p.id);
  assert.equal(fb.publicState(left).duel, null);
  let r = step(left, []);
  assert.deepEqual([left.duel, r.duelStart], [null, false]);
  left.participants[2].status = "consumed";
  r = step(left, []);
  assert.deepEqual([fb.publicState(left).duel, r.duelStart], [[a, b], true]);
  r = step(left, []);
  assert.deepEqual([left.duel, r.duelStart], [[a, b], false]);

  const door = raceAt([29, 29, 20]);
  const ids = door.participants.map((p) => p.id);
  r = step(door, [[ids[0], 0], [ids[1], 0]]);
  assert.deepEqual([door.duel, r.duelStart], [ids.slice(0, 2), true]);
  r = step(door, [[ids[0], 0]]);
  assert.deepEqual([r.ending, door.duel, !!r.duelStart], [fb.ENDING.ESCAPED, null, false]);

  const two = raceAt([20, 20]);
  assert.equal(step(two, []).duelStart, false);
});

const status = (race, id) => race.participants.find((p) => p.id === id).status;

/** One question: answers = [[id, index], ...] in arrival order; correct index 0. */
function step(race, answers) {
  fb.beginStep(race, 0);
  for (const [id, idx] of answers) fb.submitAnswer(race, id, idx);
  return fb.resolveStep(race);
}

// ------------------------------------------------------------- start cells

test("startPosition: relative to the leader — the leader in the middle, 0 nearest the darkness", () => {
  assert.equal(FINAL.START_MAX, FINAL.EXIT / 2);
  for (const [score, best, cell] of [[0, 100, 6], [100, 100, 15], [50, 100, 11], [25, 100, 8], [180, 180, 15], [0, 0, 6]]) {
    assert.equal(fb.startPosition(score, best), cell, `score ${score} of ${best}`);
  }
});

test("startPosition: always within START_MIN..START_MAX (the middle), also for junk input", () => {
  for (let s = -50; s <= 300; s++) {
    const c = fb.startPosition(s, 200);
    assert.ok(c >= FINAL.START_MIN && c <= FINAL.START_MAX, `score ${s} -> ${c}`);
  }
  assert.equal(fb.startPosition(undefined, 50), 6);
  assert.equal(fb.startPosition("abc", 50), 6);
  assert.equal(fb.startPosition(80, "junk"), 6);
});

test("createRace: everyone races, ghosts included, start from the rating vs the leader", () => {
  const race = fb.createRace(mkPlayers([{ score: 90 }, { score: 20, isGhost: true }]));
  assert.equal(race.participants.length, 2);
  assert.deepEqual(race.participants.map((p) => p.status), ["racing", "racing"]);
  assert.equal(race.participants[0].pos, 15); // the leader: the middle
  assert.equal(race.participants[1].pos, 8); // 20/90 of the way: 6 + 2
  assert.equal(race.participants[1].wasGhost, true);
});

// ---------------------------------------------------------------- movement

test("correct answers move 4 / 3 / 2 by arrival, every later correct one +1", () => {
  assert.deepEqual(FINAL.MOVES, [4, 3, 2]);
  assert.equal(FINAL.MOVE_OTHER_CORRECT, 1);
  const race = raceAt([10, 10, 10, 10, 10, 10, 10]);
  const r = step(race, ["p1", "p2", "p3", "p4", "p5", "p6", "p7"].map((id) => [id, 0]));
  assert.deepEqual(
    race.participants.map((p) => p.pos),
    [14, 13, 12, 11, 11, 11, 11] // 4-3-2-1-1-1-1
  );
  assert.deepEqual(r.movers.map((m) => m.rank), [1, 2, 3, 4, 5, 6, 7]);
});

test("wrong or missing answers still don't move, even among late correct ones", () => {
  const race = raceAt([10, 10, 10, 10, 10]);
  step(race, [["p1", 0], ["p2", 0], ["p3", 1], ["p4", 0], ["p5", 0]]); // p3 wrong
  assert.deepEqual(race.participants.map((p) => p.pos), [14, 13, 10, 12, 11]);
});

test("a wrong answer does not take a podium slot", () => {
  const race = raceAt([10, 10, 10]);
  step(race, [["p1", 2], ["p2", 0], ["p3", 0]]);
  assert.equal(pos(race, "p1"), 10);
  assert.equal(pos(race, "p2"), 14);
  assert.equal(pos(race, "p3"), 13);
});

test("a lone correct answer gets the full first-place move; nobody correct -> nobody moves", () => {
  const race = raceAt([10, 10]);
  step(race, [["p1", 1], ["p2", 0]]);
  assert.deepEqual([pos(race, "p1"), pos(race, "p2")], [10, 14]);
  step(race, [["p1", 1], ["p2", 3]]);
  assert.deepEqual([pos(race, "p1"), pos(race, "p2")], [10, 14]);
});

test("no answer -> no movement", () => {
  const race = raceAt([10, 10]);
  step(race, [["p2", 0]]);
  assert.equal(pos(race, "p1"), 10);
});

test("a repeated answer is ignored (no double move, can't change the answer)", () => {
  const race = raceAt([10, 10]);
  fb.beginStep(race, 0);
  assert.equal(fb.submitAnswer(race, "p1", 2).accepted, true);
  assert.equal(fb.submitAnswer(race, "p1", 0).accepted, false);
  assert.equal(fb.submitAnswer(race, "p1", 0).accepted, false);
  fb.submitAnswer(race, "p2", 0);
  fb.resolveStep(race);
  assert.equal(pos(race, "p1"), 10); // first answer (wrong) stands
  assert.equal(pos(race, "p2"), 14);
});

test("invalid indices and unknown players are rejected; answers only while open", () => {
  const race = raceAt([10]);
  assert.equal(fb.submitAnswer(race, "p1", 0).accepted, false); // not open yet
  fb.beginStep(race, 0);
  assert.equal(fb.submitAnswer(race, "p1", 7).accepted, false);
  assert.equal(fb.submitAnswer(race, "p1", "x").accepted, false);
  assert.equal(fb.submitAnswer(race, "ghost-of-nobody", 0).accepted, false);
  fb.resolveStep(race);
  assert.equal(fb.resolveStep(race), null); // a step resolves once
});

test("a ghost moves exactly like a living player", () => {
  const race = fb.createRace(mkPlayers([{ score: 0, isGhost: true }, { score: 0 }]));
  step(race, [["p1", 0], ["p2", 0]]);
  assert.equal(pos(race, "p1"), 10);
  assert.equal(pos(race, "p2"), 9);
});

// -------------------------------------------------------------- exit / win

test("position never exceeds the exit", () => {
  const race = raceAt([29, 10]);
  const r = step(race, [["p1", 0]]);
  assert.equal(pos(race, "p1"), FINAL.EXIT);
  assert.equal(r.movers[0].to, 30);
});

test("the exit is locked: reaching it is not a win, one more correct answer there is", () => {
  const race = raceAt([28, 10]);
  const r = step(race, [["p1", 0]]);
  assert.equal(r.winnerId, null);
  assert.equal(pos(race, "p1"), FINAL.EXIT);
  const r2 = step(race, [["p1", 0]]);
  assert.equal(r2.winnerId, "p1");
  assert.equal(r2.ending, fb.ENDING.ESCAPED);
  assert.equal(status(race, "p1"), "escaped");
  assert.equal(fb.beginStep(race, 0), false);
  assert.equal(fb.resolveStep(race), null);
  assert.equal(race.participants.filter((p) => p.status === "escaped").length, 1);
});

test("at the door a wrong or missing answer costs DOOR_SLAM cells", () => {
  const race = raceAt([30, 30, 10]);
  const r = step(race, [["p1", 1], ["p3", 0]]);
  assert.equal(r.winnerId, null);
  assert.deepEqual([pos(race, "p1"), pos(race, "p2")], [30 - FINAL.DOOR_SLAM, 30 - FINAL.DOOR_SLAM]);
  assert.deepEqual(r.knocks.map((k) => [k.id, k.kind]), [["p1", "door"], ["p2", "door"]]);
});

test("two players at the door: the earlier server answer wins, not one who only just arrives", () => {
  const race = raceAt([30, 30, 29]);
  const r = step(race, [["p3", 0], ["p2", 0], ["p1", 0]]);
  assert.equal(r.winnerId, "p2");
  assert.equal(status(race, "p1"), "racing");
});

test("second wind: a correct answer next to the darkness moves SECOND_WIND more", () => {
  const near = FINAL.DARKNESS_START + FINAL.SECOND_WIND_GAP;
  const race = raceAt([near, near + 1]);
  const r = step(race, [["p1", 0], ["p2", 0]]);
  assert.equal(pos(race, "p1"), near + 4 + FINAL.SECOND_WIND);
  assert.equal(pos(race, "p2"), near + 1 + 3);
  assert.deepEqual(r.movers.map((m) => !!m.wind), [true, false]);
});

test("simultaneous answers are ordered by the server's acceptance seq, never ties", () => {
  const race = raceAt([10, 10, 10]);
  fb.beginStep(race, 0);
  ["p3", "p1", "p2"].forEach((id) => fb.submitAnswer(race, id, 0));
  const seqs = [...race.answers.values()].map((a) => a.seq);
  assert.deepEqual(seqs, [1, 2, 3]);
  const r = fb.resolveStep(race);
  assert.deepEqual(r.movers.map((m) => m.id), ["p3", "p1", "p2"]);
});

// -------------------------------------------------------------- darkness

test("darkness schedule: slow start up to 3 players, an early bite with 4+; past the exit by step 13", () => {
  const steps = [1, 2, 3, 4, 5, 6, 7, 8, 11, 12];
  for (const n of [1, 2, 3, 4, 8]) {
    assert.deepEqual(
      steps.map((s) => fb.darknessAt(s, n)),
      n <= 3 ? [2, 2, 4, 6, 8, 10, 13, 16, 25, 28] : [2, 5, 8, 11, 13, 15, 17, 20, 29, 32]
    );
    assert.ok(fb.darknessAt(13, n) >= FINAL.EXIT);
  }
});

test("darkness consumes racers on or behind it — not after a single bad step", () => {
  const race = raceAt([6, 20]);
  step(race, []); // step 1 — grace
  step(race, []); // step 2 — grace
  assert.equal(status(race, "p1"), "racing");
  const r = step(race, []); // 2 players: darkness -> 4
  assert.equal(status(race, "p1"), "racing");
  const r2 = step(race, []); // darkness -> 6 == p1
  assert.deepEqual(r.consumed, []);
  assert.deepEqual(r2.consumed, ["p1"]);
  assert.equal(status(race, "p1"), "consumed");
  assert.equal(race.participants[0].consumedAtStep, 4);
});

test("consumed players don't move and aren't waited for, but their correct answers pull the leader back", () => {
  const race = raceAt([6, 6, 6, 20, 25, 30]);
  for (const p of race.participants.slice(0, 3)) p.status = "consumed";
  fb.beginStep(race, 0);
  for (const id of ["p1", "p2", "p3"]) assert.equal(fb.submitAnswer(race, id, 0).accepted, true);
  assert.equal(fb.allAnswered(race), false);
  for (const id of ["p4", "p5", "p6"]) fb.submitAnswer(race, id, 1);
  assert.equal(fb.allAnswered(race), true);
  const r = fb.resolveStep(race);
  assert.deepEqual(r.grabbers, ["p1", "p2", "p3"]);
  assert.deepEqual(r.movers, []);
  assert.equal(pos(race, "p1"), 6);
  // p6 was thrown off the door to 27: now the leader, pulled GRAB_MAX back, not 3
  assert.equal(pos(race, "p6"), 30 - FINAL.DOOR_SLAM - FINAL.GRAB_MAX);
  assert.equal(pos(race, "p5"), 25);
});

test("a mistake at the door leaves one more try before the darkness", () => {
  const race = raceAt([30, 12], { step: 9, darkness: 25 });
  step(race, [["p1", 1]]);
  assert.equal(pos(race, "p1"), 30 - FINAL.DOOR_SLAM);
  assert.equal(status(race, "p1"), "racing");
});

test("the darkness stops behind the leading racer until MERCY_STEPS, a hand never drags into it", () => {
  const race = raceAt([6, 9, 7], { step: 7, darkness: 7 });
  race.participants[0].status = "consumed";
  const r = step(race, [["p1", 0]]); // one cell to pull at most, then the darkness (+3) stops at 7
  assert.equal(pos(race, "p2"), 8);
  assert.deepEqual(r.consumed, ["p3"]);
  assert.equal(status(race, "p2"), "racing");
  const r2 = step(race, [["p1", 0]]); // already at the edge: nothing left to pull
  assert.deepEqual(r2.knocks, []);
  assert.equal(r2.ending, null);
  race.step = FINAL.MERCY_STEPS;
  assert.equal(step(race, []).ending, fb.ENDING.ALL_CONSUMED);
});

test("the door cell is lit: neither a grab nor the darkness reaches it", () => {
  const race = raceAt([6, 28, 10], { step: FINAL.MERCY_STEPS, darkness: 28 });
  race.participants[0].status = "consumed";
  const r = step(race, [["p1", 0], ["p2", 0]]);
  assert.equal(pos(race, "p2"), 30);
  assert.equal(status(race, "p2"), "racing");
  assert.equal(r.knocks.some((k) => k.id === "p2"), false);
  assert.equal(status(race, "p3"), "consumed");
  assert.equal(r.darkness.to, 29);
});

test("everyone consumed -> 'all consumed' ending, and it always terminates", () => {
  for (const n of [1, 2, 4, 8]) {
    const race = fb.createRace(mkPlayers(Array.from({ length: n }, () => ({ score: 99 }))));
    let r;
    let steps = 0;
    do {
      r = step(race, []); // nobody ever answers
      steps++;
    } while (!r.ending && steps < 100);
    assert.equal(r.ending, fb.ENDING.ALL_CONSUMED, `n=${n}`);
    assert.ok(steps <= FINAL.MERCY_STEPS + 5, `n=${n} took ${steps} steps`);
    assert.equal(race.winnerId, null);
  }
});

test("a lone participant still has to make it to the exit", () => {
  const race = fb.createRace(mkPlayers([{ score: 0 }]));
  let r;
  do r = step(race, [["p1", 0]]);
  while (!r.ending);
  assert.equal(r.ending, fb.ENDING.ESCAPED);
  assert.equal(r.winnerId, "p1");
});

test("a disconnected player is not waited for and is eventually consumed", () => {
  const race = raceAt([10, 10]);
  fb.markDisconnected(race, "p2");
  fb.beginStep(race, 0);
  fb.submitAnswer(race, "p1", 0);
  assert.equal(fb.allAnswered(race), true);
  assert.equal(fb.submitAnswer(race, "p2", 0).accepted, false);
});

test("standings: winner first, then by cell, consumed last (latest first)", () => {
  const race = raceAt([5, 12, 27, 6], { playerCount: 2 });
  for (let i = 0; i < 4; i++) step(race, []); // darkness -> 6: p1 (5) and p4 (6) consumed at step 4
  step(race, [["p3", 0]]);
  const s = fb.standings(race).map((x) => x.id);
  assert.equal(s[0], "p3");
  assert.equal(s[1], "p2");
  assert.deepEqual(s.slice(2).sort(), ["p1", "p4"]);
});

// ------------------------------------------------------------------ deck

test("pickFinalDeck: unplayed questions first, never empty while the category has any", () => {
  const qs = Array.from({ length: 12 }, (_, i) => ({
    id: `q${i}`,
    text: `q${i}?`,
    answers: [
      { id: "a", text: "a", isCorrect: true },
      { id: "b", text: "b", isCorrect: false },
      { id: "c", text: "c", isCorrect: false },
      { id: "d", text: "d", isCorrect: false },
    ],
  }));
  const used = qs.slice(0, 9).map((q) => q.id);
  const deck = pickFinalDeck(qs, used, 20);
  assert.equal(deck.length, 20);
  assert.deepEqual(deck.slice(0, 3).map((q) => q.id).sort(), ["q10", "q11", "q9"]);
  for (const q of deck) {
    assert.equal(q.options.length, 4);
    assert.equal(q.options[q.correctIndex], "a");
  }
  assert.deepEqual(pickFinalDeck([], [], 5), []);
});
