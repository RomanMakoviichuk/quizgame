/**
 * «Пастка кольору» — run: node --test minigames/colorTrap.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const ct = require("./colorTrap");

const players = (n, wrong = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 }));

test("cards: the rule of each round, traps, unique answers", () => {
  for (const mode of ct.MODES) {
    const deck = ct.makeDeck(mode, 400);
    assert.equal(deck[0].trap || deck[1].trap, false, "no trap at the start");
    for (let i = 0; i < deck.length; i++) {
      const c = deck[i];
      if (i) assert.ok(!(c.trap && deck[i - 1].trap), "never two traps in a row");
      if (mode === "ink") assert.equal(c.rule, "ink");
      if (mode === "switch") assert.ok(["ink", "word"].includes(c.rule));
      if (mode === "chaos") {
        assert.ok(["ink", "word", "bg"].includes(c.rule));
        assert.ok(c.bg && c.bg !== c.ink && c.bg !== c.word);
      } else assert.equal(c.bg, null);
      assert.deepEqual([...c.buttons].sort(), [...ct.COLORS].sort());
      if (c.trap) {
        assert.equal(c.word, c.ink);
        assert.equal(c.answer, null);
        for (const col of ct.COLORS) assert.equal(ct.isRight(c, col), false, "any tap on a trap is wrong");
      } else {
        assert.notEqual(c.word, c.ink);
        assert.equal(ct.COLORS.filter((col) => ct.isRight(c, col)).length, 1);
      }
    }
    const traps = deck.filter((c) => c.trap).length;
    assert.ok(traps > 20 && traps < 120, `${mode}: ${traps} traps of 400`);
  }
  const shuffled = ct.makeDeck("chaos", 50).some((c) => c.buttons.join() !== ct.COLORS.join());
  assert.ok(shuffled, "chaos shuffles the buttons");
});

test("combo multiplier", () => {
  assert.deepEqual([0, 2, 3, 5, 6, 9, 10, 30].map(ct.multFor), [1, 1, 2, 2, 3, 3, 4, 4]);
});

test("trigger: 2+ players and somebody wrong; everybody plays", () => {
  assert.equal(ct.buildContest({ players: players(3, 0), correctIndex: 2, roundIndex: 1 }), null);
  assert.equal(ct.buildContest({ players: players(1, 1), correctIndex: 2, roundIndex: 1 }), null);
  const c = ct.buildContest({ players: players(4, 1), correctIndex: 2, roundIndex: 1 });
  assert.deepEqual(c.contestantIds, ["P1", "P2", "P3", "P4"]);
});

function harness(ids) {
  let now = 1_000_000;
  let timer = null;
  const sent = [];
  const mg = { contestantIds: ids };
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
  const lastCard = (id) => [...sent].reverse().find((m) => m.to === id && m.ev === "ct:card").d;
  const deckCard = (id) => mg.ct.rounds[mg.ct.index].deck[mg.ct.players[id].cursor];
  return { mg, ctx, sent, advance, lastCard, deckCard, at: () => now };
}

test("a round: hits, misses with a freeze, a trap held and a trap tapped, combo and the bomb", () => {
  const h = harness(["A", "B", "C"]);
  ct.onStart(h.mg);
  ct.onSync(h.mg, h.at(), h.ctx);
  h.advance(ct.CONFIG.INTRO_MS + ct.CONFIG.ANNOUNCE_MS + 1);
  assert.equal(h.mg.ct.rounds[0].status, "live");
  const card0 = h.lastCard("A");
  assert.ok(card0.card && card0.card.word && !("answer" in card0.card) && !("trap" in card0.card), "the client never sees the answer");

  const tap = (id, color) => ct.onClientEvent(h.mg, id, "ct:tap", { round: h.mg.ct.index, seq: h.mg.ct.players[id].cursor, color }, h.ctx);
  const playRight = (id) => {
    const c = h.deckCard(id);
    if (c.trap) {
      h.advance(ct.CONFIG.TRAP_MS);
      ct.onClientEvent(h.mg, id, "ct:hold", { round: h.mg.ct.index, seq: h.mg.ct.players[id].cursor }, h.ctx);
    } else tap(id, c.answer);
  };

  // 5 right in a row: 100+100+100 then ×2 twice = 700, and a bomb
  for (let k = 0; k < 5; k++) playRight("A");
  assert.equal(h.mg.ct.totals.A, 700);
  assert.equal(h.mg.ct.players.A.bombs, 1);
  assert.equal(h.lastCard("A").prev.bomb, true);

  // a miss on a plain card: −100, the combo gone, frozen
  while (h.deckCard("B").trap) playRight("B");
  const before = h.mg.ct.totals.B;
  const c = h.deckCard("B");
  tap("B", ct.COLORS.find((x) => x !== c.answer));
  assert.equal(h.mg.ct.totals.B, before - ct.CONFIG.MISS_POINTS);
  assert.equal(h.mg.ct.players.B.streak, 0);
  const seqAfter = h.mg.ct.players.B.cursor;
  tap("B", h.deckCard("B").answer || "red"); // frozen: ignored
  assert.equal(h.mg.ct.players.B.cursor, seqAfter);
  h.advance(ct.CONFIG.FREEZE_MS);

  // a trap: a hold that comes too early is ignored, a tap costs TRAP_POINTS
  const deck = h.mg.ct.rounds[0].deck;
  const trapAt = deck.findIndex((x, i) => i >= h.mg.ct.players.C.cursor && x.trap);
  while (h.mg.ct.players.C.cursor < trapAt) playRight("C");
  ct.onClientEvent(h.mg, "C", "ct:hold", { round: 0, seq: trapAt }, h.ctx);
  assert.equal(h.mg.ct.players.C.cursor, trapAt, "too early");
  const cBefore = h.mg.ct.totals.C;
  tap("C", deck[trapAt].word);
  assert.equal(h.mg.ct.totals.C, cBefore - ct.CONFIG.TRAP_POINTS);
  assert.equal(h.mg.ct.players.C.traps, 1);

  // a hold on a plain card just waits
  h.advance(ct.CONFIG.TRAP_FREEZE_MS + 10);
  while (h.deckCard("C").trap) playRight("C");
  const curC = h.mg.ct.players.C.cursor;
  h.advance(ct.CONFIG.TRAP_MS + 10);
  ct.onClientEvent(h.mg, "C", "ct:hold", { round: 0, seq: curC }, h.ctx);
  assert.equal(h.mg.ct.players.C.cursor, curC);

  // the bomb: A leads, so it hits the second best; A keeps no bomb
  const target = ct.bombTarget(h.mg, "A");
  assert.notEqual(target, "A");
  ct.onClientEvent(h.mg, "A", "ct:bomb", {}, h.ctx);
  assert.equal(h.mg.ct.players.A.bombs, 0);
  assert.equal(h.mg.ct.players[target].splashUntil, h.at() + ct.CONFIG.SPLASH_MS);
  assert.ok(h.sent.some((m) => m.ev === "ct:boom" && m.d.from === "A" && m.d.to === target));
  ct.onClientEvent(h.mg, "A", "ct:bomb", {}, h.ctx); // no bomb left
  assert.equal(h.sent.filter((m) => m.ev === "ct:boom").length, 1);
  // B bombs the leader among the others
  const lead = ["A", "C"].sort((x, y) => h.mg.ct.totals[y] - h.mg.ct.totals[x])[0];
  if (h.mg.ct.totals.A !== h.mg.ct.totals.C) assert.equal(ct.bombTarget(h.mg, "B"), lead);

  // stale seq is ignored
  const curA = h.mg.ct.players.A.cursor;
  ct.onClientEvent(h.mg, "A", "ct:tap", { round: 0, seq: curA - 1, color: "red" }, h.ctx);
  assert.equal(h.mg.ct.players.A.cursor, curA);
});

test("3 rounds to the end: results, losers, the winner, the hello resend", () => {
  const h = harness(["A", "B", "C", "D"]);
  ct.onStart(h.mg);
  ct.onSync(h.mg, h.at(), h.ctx);
  const skill = { A: 12, B: 8, C: 4, D: 1 };
  for (let r = 0; r < 3; r++) {
    h.advance(r === 0 ? ct.CONFIG.INTRO_MS + ct.CONFIG.ANNOUNCE_MS + 1 : ct.CONFIG.RESULT_MS + ct.CONFIG.ANNOUNCE_MS + 1);
    assert.equal(h.mg.ct.index, r);
    assert.equal(h.mg.ct.rounds[r].status, "live");
    for (const [id, n] of Object.entries(skill)) {
      for (let k = 0; k < n; k++) {
        const c = h.deckCard(id);
        if (c.trap) {
          h.advance(ct.CONFIG.TRAP_MS);
          ct.onClientEvent(h.mg, id, "ct:hold", { round: r, seq: h.mg.ct.players[id].cursor }, h.ctx);
        } else ct.onClientEvent(h.mg, id, "ct:tap", { round: r, seq: h.mg.ct.players[id].cursor, color: c.answer }, h.ctx);
      }
    }
    if (r === 1) {
      const sent = [];
      ct.onClientEvent(h.mg, "D", "ct:hello", {}, { ...h.ctx, emitPlayer: (to, ev, d) => sent.push(ev) });
      assert.deepEqual(sent, ["ct:go", "ct:round", "ct:board", "ct:card"]);
    }
    h.advance(ct.CONFIG.PLAY_MS);
    assert.equal(h.mg.ct.rounds[r].status, "done");
    assert.ok(h.sent.some((m) => m.ev === "ct:result" && m.d.index === r));
  }
  h.advance(ct.CONFIG.RESULT_MS + 1);
  assert.equal(h.mg.resolved, true);
  assert.deepEqual(ct.resolveLosers(h.mg).sort(), ["B", "C", "D"]);
  assert.equal(ct.resolveWinner(h.mg), "A");
  const res = ct.buildResults(h.mg);
  assert.equal(res.colorTrap.played, 3);
  assert.deepEqual(res.colorTrap.ranked, ["A", "B", "C", "D"]);
  assert.ok(res.colorTrap.best.A >= 12);
});

test("losers: ties at the border share the loss; all equal -> nobody", () => {
  assert.deepEqual(ct.decideLosers(["A", "B", "C"], { A: 5, B: 1, C: 1 }).loserIds.sort(), ["B", "C"]);
  assert.equal(ct.decideLosers(["A", "B"], { A: 3, B: 3 }).allEqual, true);
});
