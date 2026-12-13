/**
 * «Повтори ритм» — run: node --test minigames/rhythm.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const rh = require("./rhythm");

const players = (n, wrong = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 }));
/** A player's taps: the rhythm with a fixed, repeatable wobble of up to `sd` ms, measured from the first tap. */
function play(hits, sd = 0, { tempo = 1, late = 0 } = {}) {
  const taps = hits.map((h, k) => late + h * tempo + sd * Math.sin(k * 2.3 + 1));
  const first = Math.min(...taps);
  return taps.map((t) => t - first).sort((a, b) => a - b);
}

test("rhythms: 3 tiers, harder each time (faster, more hits, two bars at the end)", () => {
  assert.deepEqual(rh.PATTERNS.map((p) => p.tier), [0, 1, 2]);
  assert.ok(rh.PATTERNS[0].bpm < rh.PATTERNS[1].bpm && rh.PATTERNS[1].bpm < rh.PATTERNS[2].bpm);
  for (const p of rh.PATTERNS)
    for (const s of p.list) {
      assert.equal(s[0], 0);
      for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1], `${p.tier}: ${s}`);
    }
  const most = rh.PATTERNS.map((p) => Math.max(...p.list.map((s) => s.length)));
  const least = rh.PATTERNS.map((p) => Math.min(...p.list.map((s) => s.length)));
  assert.ok(most[0] < least[1] && most[1] < least[2], `${most} ${least}`);
  assert.ok(rh.PATTERNS[2].list.every((s) => s[s.length - 1] >= 16), "round 3 is two bars");
});

test("per cent: exact 100, a steady hand high, sloppy lower, the wrong tempo or plain drumming low", () => {
  for (const p of rh.PATTERNS)
    for (const s of p.list) {
      const { hits, beatMs, lengthMs } = rh.rhythmOf(p.tier, s);
      assert.equal(rh.scoreTaps(hits, play(hits)).pct, 100);
      assert.equal(rh.scoreTaps(hits, play(hits, 0, { late: 900 })).pct, 100, "when you start does not matter");
      const steady = rh.scoreTaps(hits, play(hits, 20)).pct;
      const sloppy = rh.scoreTaps(hits, play(hits, 60)).pct;
      assert.ok(steady >= 90, `${s}: steady ${steady}`);
      assert.ok(sloppy < steady, `${s}: sloppy ${sloppy} < ${steady}`);
      const drum16 = Array.from({ length: Math.round(lengthMs / (beatMs / 4)) }, (_, k) => (k * beatMs) / 4);
      assert.ok(rh.scoreTaps(hits, drum16).pct <= 25, `${s}: drumming every sixteenth`);
      const evenly = hits.map((_, k) => (k * hits[hits.length - 1]) / (hits.length - 1));
      assert.ok(rh.scoreTaps(hits, evenly).pct <= 55, `${s}: the right count, evenly spaced`);
    }
  const r3 = rh.rhythmOf(2, rh.PATTERNS[2].list[0]);
  assert.ok(rh.scoreTaps(r3.hits, play(r3.hits, 0, { tempo: 1.1 })).pct <= 50, "10% too slow on round 3");
  assert.equal(rh.scoreTaps(r3.hits, []).pct, 0);
  assert.equal(rh.scoreTaps(r3.hits, [0]).pct > 0, true, "one tap gets the first hit");
  const half = r3.hits.slice(0, Math.ceil(r3.hits.length / 2));
  assert.ok(rh.scoreTaps(r3.hits, half).pct <= 55, "stopping halfway");
  const doubled = [...r3.hits, ...r3.hits.map((h) => h + 8)].sort((a, b) => a - b);
  assert.ok(rh.scoreTaps(r3.hits, doubled).pct <= 10, "every hit twice");
});

test("taps from a phone are checked, sorted and measured from the first", () => {
  assert.equal(rh.cleanTaps("x"), null);
  assert.deepEqual(rh.cleanTaps([500, "a", 100.4, -5, 99999, 300]), [0, 200, 400]);
  assert.equal(rh.cleanTaps(Array.from({ length: 500 }, (_, k) => k * 10)).length, rh.CONFIG.MAX_TAPS);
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
    emitDisplay: (ev, d) => sent.push({ to: "tv", ev, d }),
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
  const advanceTo = (at) => advance(at - now);
  return { mg, ctx, sent, advance, advanceTo, get now() { return now; } };
}

test("3 rounds: listen (count-in, twice), 3-2-1, play, scoring, losers and the winner", () => {
  assert.equal(rh.buildContest({ players: players(3, 0), correctIndex: 2 }), null);
  const contest = rh.buildContest({ players: players(4, 1), correctIndex: 2, roundIndex: 1 });
  assert.equal(contest.minigameId, "rhythm");
  const ids = contest.contestantIds;
  const h = harness(ids);
  rh.onStart(h.mg);
  assert.deepEqual(h.mg.rhythm.rounds.map((r) => r.tier), [0, 1, 2]);
  rh.onSync(h.mg, 1_000_000, h.ctx);
  const wobble = { P1: 5, P2: 50, P3: 85 }; // P4 plays nothing
  for (let i = 0; i < 3; i++) {
    h.advance(i === 0 ? rh.CONFIG.INTRO_MS : rh.CONFIG.RESULT_MS);
    const r = h.mg.rhythm.rounds[i];
    assert.equal(r.status, "listen");
    const msg = h.sent.filter((m) => m.ev === "rhythm:round" && m.d.index === i).pop().d;
    assert.deepEqual(msg.hits, r.hits);
    assert.equal(msg.passes.length, 2);
    assert.equal(msg.passes[0], msg.countInAt + rh.CONFIG.COUNT_IN * r.beatMs);
    assert.ok(msg.passes[1] >= msg.passes[0] + r.lengthMs);
    assert.ok(msg.startAt > msg.passes[1] + r.lengthMs, "the drum opens after the second play");
    // while listening, taps do not count
    rh.onClientEvent(h.mg, "P1", "rhythm:submit", { index: i, taps: play(r.hits) }, h.ctx);
    assert.equal(Object.keys(r.plays).length, 0);
    h.advanceTo(r.startAt - rh.CONFIG.READY_MS);
    assert.equal(r.status, "ready");
    h.advanceTo(r.startAt);
    assert.equal(r.status, "play");
    for (const [id, sd] of Object.entries(wobble)) rh.onClientEvent(h.mg, id, "rhythm:submit", { index: i, taps: play(r.hits, sd) }, h.ctx);
    rh.onClientEvent(h.mg, "P1", "rhythm:submit", { index: i, taps: [] }, h.ctx); // a second go is ignored
    assert.ok(r.plays.P1.pct > r.plays.P2.pct && r.plays.P2.pct > r.plays.P3.pct, JSON.stringify(Object.values(r.plays).map((d) => d.pct)));
    assert.equal(r.plays.P1.points, r.plays.P1.pct * 10);
    assert.ok(h.sent.some((m) => m.to === "P1" && m.ev === "rhythm:ack" && m.d.index === i));
    h.advanceTo(r.endAt + rh.CONFIG.GRACE_MS);
    assert.equal(r.status, "done");
    const res = h.sent.find((m) => m.ev === "rhythm:result" && m.d.index === i).d;
    assert.equal(res.players[0].id, "P1");
    assert.equal(res.players[0].offsets.length, r.hits.length);
    assert.equal(res.players.find((p) => p.id === "P4").pct, 0);
  }
  h.advance(rh.CONFIG.RESULT_MS);
  assert.equal(h.mg.resolved, true);
  assert.deepEqual(rh.resolveLosers(h.mg).sort(), ["P2", "P3", "P4"]);
  assert.equal(rh.resolveWinner(h.mg), "P1");
  const out = rh.buildResults(h.mg);
  assert.equal(out.rhythm.played, 3);
  assert.ok(out.rhythm.avgPct.P1 >= 95);
  assert.ok(h.now - 1_000_000 < rh.TOTAL_DURATION_MS, "fits in the minigame's time limit");
});

test("the round closes as soon as everybody has played; hello resends the state", () => {
  const ids = ["A", "B"];
  const h = harness(ids);
  rh.onStart(h.mg);
  rh.onSync(h.mg, 1_000_000, h.ctx);
  h.advance(rh.CONFIG.INTRO_MS);
  const r = h.mg.rhythm.rounds[0];
  h.advanceTo(r.startAt);
  rh.onClientEvent(h.mg, "A", "rhythm:submit", { index: 0, taps: play(r.hits) }, h.ctx);
  assert.equal(r.status, "play");
  rh.onClientEvent(h.mg, "B", "rhythm:submit", { index: 0, taps: play(r.hits, 40) }, h.ctx);
  assert.equal(r.status, "done");
  h.sent.length = 0;
  rh.onClientEvent(h.mg, "A", "rhythm:hello", {}, h.ctx);
  const evs = h.sent.filter((m) => m.to === "A").map((m) => m.ev);
  assert.deepEqual(evs, ["rhythm:go", "rhythm:round", "rhythm:progress", "rhythm:ack", "rhythm:result"]);
  const tv = [];
  rh.onDisplayHello(h.mg, (ev) => tv.push(ev), h.ctx);
  assert.ok(tv.includes("rhythm:result"));
});

test("losers: 1 of 2-3, 3 of 4+; a tie at the border shares the loss; all equal loses nobody", () => {
  assert.deepEqual([2, 3, 4, 8].map(rh.losersFor), [1, 1, 3, 3]);
  assert.deepEqual(rh.decideLosers(["a", "b", "c"], { a: 900, b: 500, c: 500 }), { loserIds: ["b", "c"], tie: true });
  assert.deepEqual(rh.decideLosers(["a", "b"], { a: 100, b: 100 }), { loserIds: [], tie: false, allEqual: true });
});
