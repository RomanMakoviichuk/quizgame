/**
 * «Намалюй фігуру» — run: node --test minigames/drawShape.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const draw = require("./drawShape");

const S = Object.fromEntries(draw.SHAPES.map((s) => [s.id, s.lines]));
const players = (n, wrong = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 }));
/** A shape drawn by a hand: dense points, a slow wobble, placed anywhere on the canvas (0..1000). */
function hand(lines, { wob = 0.012, x = 150, y = 200, size = 600, sx = 1 } = {}) {
  return lines.map((l) => {
    const out = [];
    let ph = 1;
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1];
      const [bx, by] = l[i];
      const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.01));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        ph += 0.15;
        out.push([x + size * sx * (ax + (bx - ax) * t + wob * Math.sin(ph)), y + size * (ay + (by - ay) * t + wob * Math.cos(ph * 0.7))]);
      }
    }
    const [lx, ly] = l[l.length - 1];
    out.push([x + size * sx * lx, y + size * ly]);
    return out;
  });
}
const pct = (id, strokes) => draw.scoreDrawing(S[id], strokes.map((s) => s.map(([x, y]) => [x / 1000, y / 1000])));

test("shapes: 5 simple, 8 trickier, 6 hard (the treble clef, ∞ and the 3D ones among them)", () => {
  assert.deepEqual([0, 1, 2].map((t) => draw.SHAPES.filter((s) => s.tier === t).length), [5, 8, 6]);
  for (const id of ["clef", "infinity", "spiral", "crescent", "lightning", "cylinder", "cone", "oval"]) assert.ok(S[id], id);
  for (const s of draw.SHAPES) for (const l of s.lines) for (const [x, y] of l) assert.ok(x >= -1e-9 && x <= 1 + 1e-9 && y >= -1e-9 && y <= 1 + 1e-9, s.id);
});

test("per cent: the same shape anywhere and any size is 100, a neat drawing high, a wrong shape low, scribbles 0", () => {
  for (const s of draw.SHAPES) {
    assert.equal(pct(s.id, hand(s.lines, { wob: 0, x: 400, y: 50, size: 300 })), 100, `${s.id} exact`);
    const neat = pct(s.id, hand(s.lines));
    assert.ok(neat >= 60, `${s.id} neat ${neat}`);
    assert.ok(neat > pct(s.id, hand(s.lines, { wob: 0.05, sx: 1.3 })), `${s.id}: neater is better`);
  }
  assert.ok(pct("square", hand(S.circle)) < 50, "a circle is not a square");
  assert.ok(pct("star", hand(S.circle)) < 40, "a circle is not a star");
  assert.ok(pct("cube", hand(S.square)) < 55, "a square is not a cube");
  // three random lines for a pyramid (a real drawing from a phone): low, not 50–60%
  const conv = ([x, y]) => [(x - 45) / 0.835, (y - 355) / 0.84];
  const random3 = [
    [[398, 548], [365, 595], [340, 670], [300, 760], [265, 900], [215, 1025], [175, 1118]],
    [[398, 638], [510, 790], [620, 990], [660, 1080], [695, 1170]],
    [[408, 668], [415, 720], [460, 930], [520, 1075], [560, 1185]],
  ].map((l) => l.map(conv));
  assert.ok(pct("pyramid", random3) <= 25, `random lines for a pyramid ${pct("pyramid", random3)}`);
  assert.ok(pct("pyramid", hand(S.triangle)) <= 30, "a triangle is not a pyramid");
  const scribble = [Array.from({ length: 300 }, (_, k) => [(k * 379) % 1000, (k * 613) % 1000])];
  assert.equal(pct("star", scribble), 0);
  assert.equal(pct("circle", []), 0);
  assert.equal(pct("circle", [[[500, 500]]]), 0);
});

test("strokes from a phone are checked and trimmed", () => {
  assert.equal(draw.cleanStrokes("x"), null);
  assert.deepEqual(draw.cleanStrokes([[[10.4, 20.6], ["a", 1], [-5, 2000]], "bad", []]), [[[10, 21], [0, 1000]]]);
  const big = Array.from({ length: 100 }, () => Array.from({ length: 100 }, () => [1, 1]));
  const c = draw.cleanStrokes(big);
  assert.ok(c.length <= draw.CONFIG.MAX_STROKES && c.flat().length <= draw.CONFIG.MAX_POINTS);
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
  return { mg, ctx, sent, advance };
}

test("3 rounds: nobody is shown the shape before the result, scoring, early close, losers and the winner", () => {
  assert.equal(draw.buildContest({ players: players(3, 0), correctIndex: 2 }), null);
  const contest = draw.buildContest({ players: players(4, 1), correctIndex: 2, roundIndex: 1 });
  const ids = contest.contestantIds;
  const h = harness(ids);
  draw.onStart(h.mg);
  assert.deepEqual(h.mg.draw.rounds.map((r) => r.shape.tier), [0, 1, 2]);
  draw.onSync(h.mg, 1_000_000, h.ctx);
  const quality = { P1: 0.005, P2: 0.02, P3: 0.05 }; // P4 draws nothing
  for (let i = 0; i < 3; i++) {
    h.advance(i === 0 ? draw.CONFIG.INTRO_MS : draw.CONFIG.RESULT_MS);
    const r = h.mg.draw.rounds[i];
    assert.equal(r.status, "ready");
    assert.equal(h.sent.filter((m) => m.ev === "draw:sample").length, 0, "the shape goes to nobody, not even the TV");
    const roundMsg = h.sent.filter((m) => m.ev === "draw:round" && m.d.index === i).pop();
    assert.ok(!("lines" in roundMsg.d.shape), "only the name");
    // too early: during the 3-2-1 nothing counts
    draw.onClientEvent(h.mg, "P1", "draw:submit", { index: i, strokes: hand(r.shape.lines) }, h.ctx);
    assert.equal(Object.keys(r.drawings).length, 0);
    h.advance(draw.CONFIG.READY_MS);
    assert.equal(r.status, "draw");
    for (const [id, wob] of Object.entries(quality)) draw.onClientEvent(h.mg, id, "draw:submit", { index: i, strokes: hand(r.shape.lines, { wob }) }, h.ctx);
    draw.onClientEvent(h.mg, "P1", "draw:submit", { index: i, strokes: [] }, h.ctx); // a second drawing is ignored
    assert.ok(r.drawings.P1.pct > r.drawings.P2.pct && r.drawings.P2.pct > r.drawings.P3.pct, JSON.stringify(Object.values(r.drawings).map((d) => d.pct)));
    assert.equal(r.drawings.P1.points, r.drawings.P1.pct * 10);
    h.advance(r.drawMs + draw.CONFIG.GRACE_MS);
    assert.equal(r.status, "done");
    const res = h.sent.find((m) => m.ev === "draw:result" && m.d.index === i).d;
    assert.equal(res.players[0].id, "P1");
    assert.ok(res.shape.lines.length > 0);
    assert.equal(res.players.find((p) => p.id === "P4").pct, 0);
  }
  h.advance(draw.CONFIG.RESULT_MS);
  assert.equal(h.mg.resolved, true);
  assert.deepEqual(draw.resolveLosers(h.mg).sort(), ["P2", "P3", "P4"]);
  assert.equal(draw.resolveWinner(h.mg), "P1");
  const out = draw.buildResults(h.mg);
  assert.equal(out.draw.played, 3);
  assert.ok(out.draw.avgPct.P1 > 80);
});

test("the round closes as soon as everybody has drawn; hello resends the state", () => {
  const h = harness(["A", "B"]);
  draw.onStart(h.mg);
  draw.onSync(h.mg, 1_000_000, h.ctx);
  h.advance(draw.CONFIG.INTRO_MS + draw.CONFIG.READY_MS);
  const r = h.mg.draw.rounds[0];
  draw.onClientEvent(h.mg, "A", "draw:submit", { index: 0, strokes: hand(r.shape.lines) }, h.ctx);
  const got = [];
  draw.onClientEvent(h.mg, "A", "draw:hello", {}, { ...h.ctx, emitPlayer: (to, ev) => got.push(ev) });
  assert.deepEqual(got, ["draw:go", "draw:round", "draw:progress", "draw:ack"]);
  assert.equal(r.status, "draw");
  draw.onClientEvent(h.mg, "B", "draw:submit", { index: 0, strokes: hand(r.shape.lines, { wob: 0.03 }) }, h.ctx);
  assert.equal(r.status, "done");
});

test("a shape that is right both ways round counts the mirrored drawing; the others do not", () => {
  const flip = (lines) => lines.map((l) => l.map(([x, y]) => [1 - x, y]));
  const mir = (id, strokes) => draw.scoreDrawing(S[id], strokes.map((s) => s.map(([x, y]) => [x / 1000, y / 1000])), { mirror: true });
  for (const id of ["spiral", "clef", "cube", "lightning"]) {
    const s = draw.SHAPES.find((x) => x.id === id);
    assert.equal(s.mirror, true, id);
    const right = mir(id, hand(S[id]));
    const mirrored = mir(id, hand(flip(S[id])));
    assert.ok(Math.abs(right - mirrored) <= 3, `${id}: ${right} vs mirrored ${mirrored}`);
    assert.ok(pct(id, hand(flip(S[id]))) < right - 15, `${id}: without mirror the mirror image scores lower`);
  }
  assert.ok(mir("clef", hand(S.spiral)) < 25, "a spiral is not a treble clef");
  assert.ok(mir("infinity", hand(S.circle)) < 20, "a circle is not ∞");
  // quick enough on the server: a long hand drawing of a long shape
  const t = Date.now();
  mir("clef", hand(S.clef, { wob: 0.02 }));
  assert.ok(Date.now() - t < 600, `clef took ${Date.now() - t}ms`);
});
