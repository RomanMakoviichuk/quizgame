const test = require("node:test");
const assert = require("node:assert/strict");
const peng = require("./penguins");
const { PHYS, CONFIG, MELT, WAVE } = peng;

const players = (n, wrong = 1) => Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 }));
const idsOf = (n) => players(n).map((p) => p.id);

/** A game at time t with nobody moving; birds: { id: { x, y, … } }, the others stand far out of the way. */
function scene(birds, t = 0) {
  const mg = { contestantIds: Object.keys(birds) };
  peng.onStart(mg);
  const s = mg.peng;
  s.t = t;
  for (const [id, b] of Object.entries(birds)) Object.assign(s.birds[id], { x: 0, y: 0, vx: 0, vy: 0, a: 0 }, b);
  return s;
}
/** A moment when the slope is at least `m` steep, or as flat as `m`. */
function momentWhen(s, ok) {
  for (let t = 0; t < 60; t += 0.02) if (ok(peng.tiltAt(s.sea, t))) return t;
  throw new Error("no such moment");
}

test("somebody wrong -> everybody in the pool plays, 2 to 8", () => {
  for (let n = 2; n <= 8; n++) assert.deepEqual(peng.buildContest({ players: players(n), correctIndex: 2, roundIndex: 1 }).contestantIds, idsOf(n));
  assert.equal(peng.buildContest({ players: players(4, 0), correctIndex: 2, roundIndex: 1 }), null);
  assert.equal(peng.buildContest({ players: players(1), correctIndex: 2, roundIndex: 1 }), null);
});

test("everybody starts on the ice, as far from the edge as the others, nobody touching", () => {
  for (let n = 2; n <= 8; n++) {
    const b = Object.values(scene(Object.fromEntries(idsOf(n).map((id) => [id, null]))).birds);
    const mg = { contestantIds: idsOf(n) };
    peng.onStart(mg);
    const list = Object.values(mg.peng.birds);
    assert.equal(b.length, n);
    for (const p of list) assert.ok(Math.abs(Math.hypot(p.x, p.y) - 58) < 1e-9);
    for (const p of list) for (const q of list) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > PHYS.BODY * 2);
  }
});

test("the button up: turns on the spot; down: keeps the direction and runs there", () => {
  const s = scene({ a: { x: -40, a: 0.5 }, b: { x: 40, y: 40 } });
  peng.step(s);
  assert.ok(Math.abs(s.birds.a.a - 0.5 - PHYS.TURN * PHYS.DT) < 1e-9);
  const from = { ...s.birds.a };
  s.birds.a.down = true;
  for (let i = 0; i < 25; i++) peng.step(s);
  const a = s.birds.a;
  assert.equal(a.a, from.a);
  assert.ok((a.x - from.x) * Math.cos(from.a) + (a.y - from.y) * Math.sin(from.a) > 6, "moved where the arrow points");
});

test("running beats the steepest slope, but uphill is slower than downhill", () => {
  let max = 0;
  for (let k = 0; k < 20; k++) {
    const s = scene({ a: null, b: null });
    for (let t = 0; t < MELT.END_S; t += 0.1) max = Math.max(max, Math.hypot(...Object.values(peng.tiltAt(s.sea, t))));
  }
  assert.ok(max * PHYS.SLOPE < PHYS.RUN, `slope ${max}`);
  const run = (dir) => {
    const s = scene({ a: { x: 0, down: true }, b: { x: 0, y: 95 } });
    s.t = momentWhen(s, (v) => v.x > 0.3);
    s.birds.a.a = dir;
    for (let i = 0; i < 15; i++) peng.step(s);
    return Math.abs(s.birds.a.x);
  };
  let faster = 0;
  for (let k = 0; k < 10; k++) faster += run(0) > run(Math.PI) ? 1 : 0;
  assert.equal(faster, 10);
});

test("a hit pushes: the one who stands higher gives more and gets less", () => {
  const s = scene({ a: { x: -8, vx: 40 }, b: { x: 8, vx: -40 } });
  s.t = momentWhen(s, (v) => v.x > 0.3 && Math.abs(v.y) < 0.2); // downhill to the right: a is higher
  peng.step(s);
  const { a, b } = s.birds;
  assert.ok(a.vx < 0 || b.vx > 0, "they bounced");
  assert.ok(b.vx + 40 > 40 - a.vx, `the lower one got the bigger push: ${b.vx} / ${a.vx}`);
  assert.equal(a.by.id, "b");
  assert.equal(s.hits.length, 1);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= PHYS.BODY * 2 - 1, "no longer inside each other");
});

test("the floe only shrinks and is gone before the hard stop; big waves are announced in time", () => {
  let r = Infinity;
  for (let t = 0; t <= MELT.END_S; t += 0.5) {
    assert.ok(peng.radiusAt(t) <= r);
    r = peng.radiusAt(t);
  }
  assert.equal(r, 0);
  assert.equal(peng.bigAt(WAVE.BIG_EVERY_S - 0.1), null);
  assert.equal(peng.bigAt(WAVE.BIG_EVERY_S + 1).k, 0);
});

// ---------------------------------------------------------------- a whole game

function harness(n) {
  const ids = idsOf(n);
  const mg = { contestantIds: ids };
  peng.onStart(mg);
  const h = { mg, s: mg.peng, clock: 0, pending: null, all: [], tv: [], resolved: 0, here: ids.map((id) => ({ id })) };
  h.ctx = {
    now: () => h.clock,
    players: () => h.here,
    emitAll: (ev, d) => h.all.push([ev, d]),
    emitDisplay: (ev, d) => h.tv.push([ev, d]),
    emitPlayer: () => {},
    setTimer: (fn, ms) => (h.pending = { at: h.clock + ms, fn }),
    resolveNow: () => (h.resolved += 1),
  };
  h.next = () => {
    const p = h.pending;
    h.pending = null;
    h.clock = p.at;
    p.fn();
  };
  h.hold = (id, down) => peng.onClientEvent(mg, id, "peng:hold", { down }, h.ctx);
  peng.onSync(mg, 0, h.ctx);
  return h;
}

test("bots play it to the end: one winner, places in the order of falling, the first ones lose a life", () => {
  for (const n of [2, 3, 4, 8]) {
    for (let k = 0; k < 6; k++) {
      const h = harness(n);
      const mood = Object.fromEntries(h.mg.contestantIds.map((id) => [id, { until: 0 }]));
      while (!h.resolved) {
        h.next();
        for (const id of h.mg.contestantIds) h.hold(id, peng.botHold(h.mg, id, mood[id]));
      }
      assert.ok(h.clock < peng.TOTAL_DURATION_MS);
      const r = peng.buildResults(h.mg).penguins;
      assert.equal(new Set(r.ranked).size, n);
      assert.equal(r.winnerId, r.ranked[0]);
      assert.equal(peng.resolveWinner(h.mg), r.ranked[0]);
      assert.equal(h.s.fallen.length, n - 1);
      h.s.fallen.forEach((f, i) => assert.equal(f.place, n - i));
      const losers = peng.resolveLosers(h.mg);
      assert.deepEqual([...losers].sort(), h.s.fallen.slice(0, n >= 4 ? 3 : 1).map((f) => f.id).sort());
      assert.ok(!losers.includes(r.winnerId));
      assert.ok(peng.buildResults(h.mg).minigameScores[r.winnerId] === n);
    }
  }
});

test("nobody touches the button: the ice still melts and the game ends", () => {
  const h = harness(5);
  while (!h.resolved) h.next();
  assert.ok(h.s.t <= MELT.END_S + 0.1);
  assert.equal(h.s.fallen.length, 4);
});

test("the phones get no positions and no wave warnings, only who fell and who won", () => {
  const h = harness(4);
  while (!h.resolved) h.next();
  assert.deepEqual([...new Set(h.all.map(([ev]) => ev))].sort(), ["peng:go", "peng:out", "peng:won"]);
  assert.ok(h.tv.some(([ev]) => ev === "peng:state") && h.tv.some(([ev]) => ev === "peng:wave"));
  const hello = [];
  peng.onHello(h.mg, (ev) => hello.push(ev), h.ctx, "P1");
  assert.deepEqual(hello, ["peng:go"]);
});

test("the button: only while the game runs, only true / false, not after a fall", () => {
  const h = harness(3);
  h.hold("P1", true);
  assert.equal(h.s.birds.P1.down, false, "before the start");
  h.next();
  for (const bad of ["yes", 1, null, undefined]) h.hold("P1", bad);
  h.hold("stranger", true);
  assert.equal(h.s.birds.P1.down, false);
  h.hold("P1", true);
  assert.equal(h.s.birds.P1.down, true);
  h.s.birds.P1.x = 500;
  h.next();
  assert.ok(h.s.birds.P1.out);
  h.hold("P1", true);
  assert.equal(h.s.birds.P1.down, false);
});

test("the press counts for the angle the player saw on the TV", () => {
  const h = harness(2);
  h.next();
  const a = h.s.birds.P1.a;
  h.hold("P1", true);
  assert.ok(Math.abs(a - h.s.birds.P1.a - PHYS.TURN * PHYS.VIEW_LAG_S) < 1e-9);
});

test("a phone that drops lets the button go; after a server hiccup there is no jump", () => {
  const h = harness(3);
  h.next();
  h.hold("P1", true);
  h.here = h.here.map((p) => ({ ...p, disconnected: p.id === "P1" }));
  h.next();
  assert.equal(h.s.birds.P1.down, false);
  const t = h.s.t;
  h.clock += 5000;
  h.next();
  assert.ok(h.s.t - t <= 8 * PHYS.DT + 1e-9);
});

test("peng:state is stamped with simulated time, so uneven ticks don't make the movement uneven", () => {
  const h = harness(2);
  h.next();
  h.s.birds.P1.x = h.s.birds.P1.y = 0;
  h.s.birds.P2.x = 80;
  h.s.birds.P2.y = 0;
  h.s.birds.P1.a = Math.PI;
  h.hold("P1", true);
  h.tv.length = 0;
  for (const late of [3, 21, 0, 14, 7, 19]) {
    h.clock += late;
    h.next();
  }
  const states = h.tv.filter(([ev]) => ev === "peng:state").map(([, d]) => d);
  const k = h.s.order.indexOf("P1");
  const speeds = states.slice(1).map((d, i) => Math.abs(d.p[k][0] - states[i].p[k][0]) / (d.t - states[i].t));
  for (let i = 1; i < speeds.length; i++) assert.ok(speeds[i] > speeds[i - 1], `it only speeds up: ${speeds}`);
});

test("a player who left is out; one left alone wins", () => {
  const h = harness(3);
  h.next();
  peng.onPlayerLeft(h.mg, "P2", h.ctx);
  assert.equal(h.s.phase, "live");
  assert.ok(h.s.birds.P2.out);
  peng.onPlayerLeft(h.mg, "P3", h.ctx);
  assert.equal(h.s.winnerId, "P1");
  h.next();
  assert.equal(h.resolved, 1);
});

test("the winner is safe even if the ice melts under them", () => {
  const h = harness(2);
  h.next();
  h.s.birds.P1.x = 400;
  h.s.birds.P2.x = 300; // both over the edge in the same step: the farther one fell first
  h.next();
  assert.equal(h.s.winnerId, "P2");
  assert.deepEqual(peng.resolveLosers(h.mg), ["P1"]);
  assert.equal(CONFIG.END_MS > 0, true);
});
