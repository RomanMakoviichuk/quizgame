/**
 * «Translate or Die» — run: node --test minigames/translate.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const tr = require("./translate");

const players = (n, wrong = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 }));

test("words: every level is filled, every entry has its own 3 traps", () => {
  const words = tr.loadWords();
  for (const { id } of tr.LEVELS) {
    assert.ok(words[id].length >= 30, `${id}: ${words[id].length} words`);
    const seen = new Set();
    for (const w of words[id]) {
      assert.ok(!seen.has(w.en), `${id}: ${w.en} twice`);
      seen.add(w.en);
      assert.equal(w.traps.length, 3, w.en);
      assert.ok(!w.traps.includes(w.uk), w.en);
    }
  }
});

test("cards: 4 different options, the answer among them, shuffled", () => {
  const words = tr.loadWords();
  let moved = false;
  for (const w of words.medium) {
    const c = tr.makeCard(w, words.medium, "medium");
    assert.equal(c.options.length, 4);
    assert.equal(new Set(c.options).size, 4);
    assert.equal(c.options[c.answer], w.uk);
    if (c.answer !== 0) moved = true;
  }
  assert.ok(moved, "the right answer is not always first");
  // a word without traps borrows the others' translations
  const bare = tr.makeCard({ en: "x", uk: "ікс", traps: [] }, words.easy, "easy");
  assert.equal(new Set(bare.options).size, 4);
  assert.equal(bare.options[bare.answer], "ікс");
});

test("levels: 3 rounds, every one harder; a deck keeps to its level", () => {
  assert.equal(tr.ROUNDS, 3);
  assert.deepEqual(tr.CONFIG.ROUND_LEVELS, ["easy", "medium", "hard"]);
  const ramp = tr.makeDeck(tr.LEVELS[0], { ramp: true, record: false });
  assert.equal(ramp.length, tr.CONFIG.DECK_SIZE);
  assert.ok(ramp.slice(0, tr.CONFIG.RAMP_AFTER).every((c) => c.level === "easy"));
  assert.ok(ramp.slice(tr.CONFIG.RAMP_AFTER).every((c) => c.level === "medium"));
  const flat = tr.makeDeck(tr.LEVELS[2], { record: false });
  assert.ok(flat.every((c) => c.level === "hard"));
});

test("points: +1, +2 from the streak on", () => {
  assert.deepEqual([0, 1, 4, 5, 6, 20].map(tr.pointsFor), [1, 1, 1, 2, 2, 2]);
});

test("trigger: 2+ players and somebody wrong; everybody plays; the difficulty goes along", () => {
  assert.equal(tr.buildContest({ players: players(3, 0), correctIndex: 2, roundIndex: 1 }), null);
  assert.equal(tr.buildContest({ players: players(1, 1), correctIndex: 2, roundIndex: 1 }), null);
  const c = tr.buildContest({ players: players(3, 1), correctIndex: 2, roundIndex: 5, difficulty: "mixed" });
  assert.deepEqual(c.contestantIds, ["P1", "P2", "P3"]);
  assert.equal(c.difficulty, "mixed");
});

function harness(ids, extra = {}) {
  let now = 1_000_000;
  let timer = null;
  const sent = [];
  const mg = { contestantIds: ids, roundIndex: 1, difficulty: "easy", ...extra };
  const ctx = {
    now: () => now,
    players: () => ids.map((id) => ({ id })),
    emitAll: (ev, d) => sent.push({ to: "all", ev, d }),
    emitDisplay: () => {},
    emitPlayer: (to, ev, d) => sent.push({ to, ev, d }),
    setTimer: (fn, ms) => (timer = { fn, at: now + ms }),
    resolveNow: () => (mg.resolved = true),
  };
  const advance = (ms) => {
    const end = now + ms;
    while (timer && timer.at <= end) {
      const t = timer;
      timer = null;
      now = t.at;
      t.fn();
    }
    now = end;
  };
  const lastCard = (id) => [...sent].reverse().find((m) => m.to === id && m.ev === "tr:card").d;
  const deckCard = (id) => mg.tr.deck[mg.tr.players[id].cursor % mg.tr.deck.length];
  const right = (id) => tr.onClientEvent(mg, id, "tr:pick", { seq: mg.tr.players[id].cursor, option: deckCard(id).answer }, ctx);
  const wrong = (id) => tr.onClientEvent(mg, id, "tr:pick", { seq: mg.tr.players[id].cursor, option: (deckCard(id).answer + 1) % 4 }, ctx);
  return { mg, ctx, sent, advance, lastCard, deckCard, right, wrong, at: () => now };
}

test("a sprint: the phone never sees the answer; +1/−1, the streak bonus, skip, stale taps", () => {
  const h = harness(["A", "B", "C"]);
  tr.onStart(h.mg, h.ctx);
  tr.onSync(h.mg, h.at(), h.ctx);
  const go = h.sent.find((m) => m.ev === "tr:go").d;
  assert.equal(go.level, "easy");
  tr.onClientEvent(h.mg, "A", "tr:pick", { seq: 0, option: 0 }, h.ctx);
  assert.equal(h.mg.tr.players.A.cursor, 0, "nothing counts before the start");
  h.advance(tr.CONFIG.INTRO_MS + tr.CONFIG.COUNTDOWN_MS);
  assert.equal(h.mg.tr.phase, "live");
  const first = h.lastCard("A");
  assert.ok(first.card.en && first.card.options.length === 4);
  assert.equal("answer" in first.card, false, "no answer in the card");

  for (let i = 0; i < 7; i++) h.right("A"); // 5×1 + 2×2
  assert.equal(h.mg.tr.players.A.pts, 9);
  assert.equal(h.lastCard("A").worth, 2);
  h.wrong("A");
  assert.equal(h.mg.tr.players.A.pts, 8);
  assert.equal(h.mg.tr.players.A.streak, 0);
  const miss = h.lastCard("A").prev;
  assert.equal(miss.kind, "wrong");
  assert.ok(typeof miss.right === "string", "after a miss the phone is told the right translation");

  // a stale or a double tap does nothing
  const seq = h.mg.tr.players.B.cursor;
  h.right("B");
  tr.onClientEvent(h.mg, "B", "tr:pick", { seq, option: 0 }, h.ctx);
  assert.equal(h.mg.tr.players.B.cursor, 1);

  // skip: 0 points, the streak stays, the next word waits SKIP_MS
  h.right("B");
  tr.onClientEvent(h.mg, "B", "tr:skip", { seq: 2 }, h.ctx);
  assert.deepEqual([h.mg.tr.players.B.pts, h.mg.tr.players.B.streak, h.mg.tr.players.B.skipped], [2, 2, 1]);
  h.right("B");
  assert.equal(h.mg.tr.players.B.cursor, 3, "paused after a skip");
  h.advance(tr.CONFIG.SKIP_MS);
  h.right("B");
  assert.equal(h.mg.tr.players.B.cursor, 4);

  // garbage
  tr.onClientEvent(h.mg, "C", "tr:pick", { seq: 0, option: 7 }, h.ctx);
  tr.onClientEvent(h.mg, "C", "tr:pick", { seq: 0, option: "x" }, h.ctx);
  assert.equal(h.mg.tr.players.C.cursor, 0);

  const board = [...h.sent].reverse().find((m) => m.ev === "tr:board").d;
  assert.equal(board.players.A.pts, 8);
  assert.equal(board.last.id, "B");

  // round 1 ends: a break with the round's points, nothing counts
  h.advance(tr.CONFIG.PLAY_MS);
  assert.equal(h.mg.tr.phase, "break");
  const brk = [...h.sent].reverse().find((m) => m.ev === "tr:go").d;
  assert.deepEqual([brk.round, brk.rounds, brk.roundPts.A, brk.roundPts.C], [0, 3, 8, 0]);
  h.wrong("C");
  assert.equal(h.mg.tr.players.C.cursor, 0, "nothing counts after the time");

  // round 2: medium words, a fresh deck, the streak from 0, the points go on
  h.advance(tr.CONFIG.BREAK_MS);
  assert.equal(h.mg.tr.phase, "countdown");
  assert.equal([...h.sent].reverse().find((m) => m.ev === "tr:go").d.level, "medium");
  h.advance(tr.CONFIG.NEXT_COUNTDOWN_MS);
  assert.equal(h.mg.tr.phase, "live");
  assert.equal(h.lastCard("A").card.level, "medium");
  assert.deepEqual([h.mg.tr.players.A.cursor, h.mg.tr.players.A.streak, h.mg.tr.players.A.pts], [0, 0, 8]);
  h.right("A");
  assert.equal(h.mg.tr.players.A.pts, 9);
  h.advance(tr.CONFIG.PLAY_MS + tr.CONFIG.BREAK_MS + tr.CONFIG.NEXT_COUNTDOWN_MS);

  // round 3: hard
  assert.equal(h.mg.tr.phase, "live");
  assert.equal(h.lastCard("B").card.level, "hard");
  h.wrong("A");
  h.advance(tr.CONFIG.PLAY_MS);
  assert.equal(h.mg.tr.phase, "done");
  h.advance(tr.CONFIG.END_MS);
  assert.equal(h.mg.resolved, true);

  assert.deepEqual(tr.resolveLosers(h.mg), ["C"]);
  assert.equal(tr.resolveWinner(h.mg), "A");
  const res = tr.buildResults(h.mg);
  assert.deepEqual(res.minigameScores, { A: 8, B: 3, C: 0 });
  assert.deepEqual(res.translate.rounds.map((r) => [r.level, r.pts.A]), [["easy", 8], ["medium", 1], ["hard", -1]]);
  assert.deepEqual(res.translate.ranked, ["A", "B", "C"]);
  assert.equal(res.translate.best.A, 7);
});

test("losers: a tie at the border shares it, more mistakes lose a tie first without sharing; all equal = nobody", () => {
  assert.deepEqual(tr.decideLosers(["A", "B", "C"], { A: 5, B: 1, C: 1 }).loserIds.sort(), ["B", "C"]);
  assert.deepEqual(tr.decideLosers(["A", "B", "C"], { A: 5, B: 1, C: 1 }, { wrong: { B: 3, C: 1 }, shareLast: false }).loserIds, ["B"]);
  assert.equal(tr.decideLosers(["A", "B"], { A: 2, B: 2 }).allEqual, true);
  assert.equal(tr.decideLosers(["A", "B", "C", "D", "E"], { A: 9, B: 1, C: 2, D: 3, E: 4 }).loserIds.length, 3);
});

test("a phone (or the TV) that comes back gets the state again", () => {
  const h = harness(["A", "B"]);
  tr.onStart(h.mg, h.ctx);
  tr.onSync(h.mg, h.at(), h.ctx);
  h.advance(tr.CONFIG.INTRO_MS + tr.CONFIG.COUNTDOWN_MS + 2000);
  h.sent.length = 0;
  tr.onClientEvent(h.mg, "B", "tr:hello", {}, h.ctx);
  assert.deepEqual(h.sent.map((m) => m.ev), ["tr:go", "tr:board", "tr:card"]);
  const toTv = [];
  tr.onDisplayHello(h.mg, (ev) => toTv.push(ev), h.ctx);
  assert.deepEqual(toTv, ["tr:go", "tr:board"]);
});
