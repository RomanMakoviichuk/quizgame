const test = require("node:test");
const assert = require("node:assert/strict");
const siege = require("./siege");
const { PHYS, CONFIG, W } = siege;

const players = (n, wrong = 1) => Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 }));
const idsOf = (n) => players(n).map((p) => p.id);
const worldFor = (blue = ["a"], red = ["b"], rnd = 0.2) => siege.makeWorld({ blue, red }, () => rnd);
/** The shot of `id` that lands closest to (x, y) with this wind. */
function aimAt(w, id, x, y, wind = 0) {
  let best = null;
  for (let angle = 30; angle <= 80; angle += 2) {
    for (let power = 0.2; power <= 1; power += 0.01) {
      const [ex, ey] = siege.trace(w, w.cannons[id], angle, power, wind).at(-1);
      const miss = Math.hypot(ex - x, ey - y);
      if (!best || miss < best.miss) best = { angle, power, miss };
    }
  }
  return { id, angle: best.angle, power: best.power };
}

// ---------------------------------------------------------------- contest

test("somebody wrong -> everybody in the pool plays, 2 to 8, odd counts too", () => {
  for (let n = 2; n <= 8; n++) {
    assert.deepEqual(siege.buildContest({ players: players(n), correctIndex: 2, roundIndex: 1 }).contestantIds, idsOf(n));
  }
  assert.equal(siege.buildContest({ players: players(4, 0), correctIndex: 2, roundIndex: 1 }), null, "nobody wrong");
  assert.equal(siege.buildContest({ players: players(1), correctIndex: 2, roundIndex: 1 }), null, "alone");
});

test("teams cover everybody once and differ by one at most", () => {
  for (let n = 2; n <= 8; n++) {
    for (let k = 0; k < 20; k++) {
      const { blue, red } = siege.makeTeams(idsOf(n));
      assert.deepEqual([...blue, ...red].sort(), idsOf(n));
      assert.ok(Math.abs(blue.length - red.length) <= 1 && blue.length <= 4 && red.length <= 4);
    }
  }
});

// ---------------------------------------------------------------- the world

test("the two castles are mirror images", () => {
  const w = worldFor(["a", "c"], ["b", "d"], 0.7);
  for (let x = 0; x < W / 2; x++) {
    assert.equal(w.dirt[x], w.dirt[W - 1 - x]);
    assert.equal(w.stone[x], w.stone[W - 1 - x]);
  }
  assert.ok(Math.abs(w.crowns.blue.y - w.crowns.red.y) < 1e-6);
  assert.equal(w.cannons.a.x + w.cannons.b.x, W);
  assert.ok(Math.abs(w.cannons.a.y - w.cannons.b.y) < 1e-6);
});

test("an explosion takes ground and stone away, never adds, never digs through the bottom", () => {
  const w = worldFor();
  const before = { d: [...w.dirt], s: [...w.stone] };
  for (let k = 0; k < 30; k++) siege.carve(w, 80, siege.topAt(w, 80), 20);
  for (let x = 0; x < W; x++) {
    assert.ok(w.dirt[x] <= before.d[x] && w.stone[x] <= before.s[x] && w.stone[x] >= 0);
    assert.ok(w.dirt[x] >= PHYS.BEDROCK - 1e-9);
    if (x < 59 || x > 101) assert.equal(w.dirt[x], before.d[x], `column ${x} is out of reach`);
  }
  assert.ok(w.stone[80] < 1, "the wall is gone there");
});

test("the wall under a cannon and the tower under a crown: they go down with it", () => {
  const w = worldFor();
  const cannon = w.cannons.a.y;
  siege.carve(w, w.cannons.a.x, cannon, 14);
  siege.settle(w);
  assert.ok(w.cannons.a.y < cannon - 5);
  const crown = w.crowns.blue.y;
  siege.carve(w, w.crowns.blue.x, 80, 14); // deep inside the tower
  assert.ok(siege.settle(w).blue > 5);
  assert.ok(w.crowns.blue.y < crown - 5);
});

test("the wall in the middle: no flat shot gets past it, no explosion takes it down", () => {
  for (const rnd of [0, 0.5, 1]) {
    const w = worldFor(["a", "c", "e", "g"], ["b"], rnd);
    for (const id of ["a", "c", "e", "g"]) {
      for (let angle = 0; angle <= 18; angle++) {
        for (let power = 0; power <= 1; power += 0.05) assert.ok(siege.trace(w, w.cannons[id], angle, power, 0).at(-1)[0] < W / 2 + 6, `${id} ${angle}° ${power}`);
      }
      const shot = aimAt(w, id, w.crowns.red.x, w.crowns.red.y);
      assert.ok(Math.hypot(siege.trace(w, w.cannons[id], shot.angle, shot.power, 0).at(-1)[0] - w.crowns.red.x) < 10, "a high shot still reaches the crown");
    }
    const top = siege.topAt(w, W / 2);
    for (let k = 0; k < 30; k++) siege.carve(w, W / 2, 80, 20);
    assert.equal(siege.topAt(w, W / 2), top);
  }
});

// ---------------------------------------------------------------- the flight

test("mirror shots fly the same; the wind carries the ball its way", () => {
  const w = worldFor();
  const end = (id, wind) => siege.trace(w, w.cannons[id], 50, 0.6, wind).at(-1)[0];
  assert.ok(Math.abs(end("a", 0) + end("b", 0) - W) < 1e-6);
  assert.ok(end("a", 8) > end("a", 0) + 10);
  assert.ok(end("a", -8) < end("a", 0) - 10);
});

test("the dotted line shows only the first fifth of the flight", () => {
  const w = worldFor();
  const pts = siege.trace(w, w.cannons.a, 55, 0.7, 3);
  const dots = siege.dotsFor(w, w.cannons.a, 55, 0.7, 3);
  const [x, y] = pts[Math.floor(pts.length * CONFIG.DOTS_PART)];
  assert.ok(dots.length >= 8);
  assert.ok(dots.at(-2) <= x + 0.1 && dots.at(-1) <= y + 0.1);
});

test("a cannon buried in a crater: aiming works, the shot blows up on the spot", () => {
  const w = worldFor();
  w.stone = w.stone.map((v, x) => (Math.abs(x - w.cannons.a.x) > 4 ? v + 60 : v)); // the muzzle is inside a wall
  assert.ok(siege.dotsFor(w, w.cannons.a, 0, 0.5, 0).length >= 2);
  assert.ok(siege.simulate(w, [{ id: "a", angle: 0, power: 0.5 }], 0).byPlayer.a.own > 0);
});

test("a ball in the enemy tower hurts the crown and is counted for the shooter's team", () => {
  const w = worldFor();
  const hp = w.crowns.red.hp;
  const v = siege.simulate(w, [aimAt(w, "a", w.crowns.red.x, w.crowns.red.y)], 0);
  assert.ok(w.crowns.red.hp < hp);
  assert.equal(w.crowns.blue.hp, hp);
  assert.ok(v.byPlayer.a.dealt > 0 && v.byPlayer.a.crown > 0 && v.byPlayer.a.own === 0);
  assert.ok(Math.abs(v.taken.red - v.byPlayer.a.dealt) < 1e-6);
  const boom = v.events.at(-1);
  assert.equal(boom.crowns.red.hp, Math.ceil(w.crowns.red.hp));
  assert.equal(boom.patch.d.length, boom.patch.s.length);
});

test("your own castle can be hit: it counts for the enemy", () => {
  const w = worldFor();
  const v = siege.simulate(w, [{ id: "a", angle: 90, power: 0.2 }], -10); // straight up, the wind brings it back
  assert.ok(v.byPlayer.a.own > 0);
  assert.equal(v.byPlayer.a.dealt, 0);
  assert.ok(v.taken.blue > 0 && v.taken.red === 0);
});

test("mirror shots of two enemies meet in the air and blow each other up", () => {
  const w = worldFor();
  const v = siege.simulate(w, [{ id: "a", angle: 50, power: 0.6 }, { id: "b", angle: 50, power: 0.6 }], 0);
  assert.equal(v.events[0].kind, "air");
  assert.ok(Math.abs(v.events[0].x - W / 2) < PHYS.COLLIDE);
  assert.ok(v.shells.every((s) => s.end === v.events[0].t));
});

test("the special balls: the cluster splits, the drill explodes deeper, the bomb waits", () => {
  const shoot = (type) => {
    const w = worldFor();
    const shot = aimAt(w, "a", 240, siege.topAt(w, 240));
    return siege.simulate(w, [{ ...shot, type }], 0);
  };
  const normal = shoot("normal").events.at(-1);
  const cluster = shoot("cluster");
  assert.equal(cluster.events[0].kind, "split");
  assert.equal(cluster.shells.filter((s) => s.type === "frag").length, 4);
  assert.equal(cluster.events.filter((e) => e.kind === "frag").length, 4);
  const drill = shoot("drill").events;
  assert.equal(drill[0].kind, "dig");
  assert.ok(drill.at(-1).y < normal.y - 8);
  const delay = shoot("delay").events.at(-1);
  assert.ok(delay.t >= normal.t + PHYS.DELAY_S * 1000 - 60);
  assert.ok(delay.r > normal.r);
});

test("random volleys: finite, in order, and the game always lands", () => {
  const kinds = ["normal", "cluster", "drill", "delay"];
  for (let k = 0; k < 60; k++) {
    const w = siege.makeWorld({ blue: ["a", "c", "e", "g"], red: ["b", "d", "f", "h"] });
    for (let turn = 0; turn < 3; turn++) {
      const shots = "abcdefgh".split("").map((id) => ({ id, angle: Math.random() * 90, power: Math.random(), type: kinds[Math.floor(Math.random() * 4)] }));
      const v = siege.simulate(w, shots, Math.random() * 20 - 10);
      assert.ok(v.ms <= PHYS.MAX_FLIGHT_S * 1000 + 20);
      assert.ok(v.events.every((e, i) => !i || e.t >= v.events[i - 1].t));
      assert.ok(v.shells.every((s) => s.path.length >= 4 && s.path.every(Number.isFinite)));
      assert.ok([...w.dirt, ...w.stone].every((h) => Number.isFinite(h) && h >= 0));
      if (w.crowns.blue.hp <= 0 || w.crowns.red.hp <= 0) break;
    }
  }
});

test("who wins: a destroyed crown, else more damage, equal = draw", () => {
  const c = (blue, red) => ({ blue: { hp: blue }, red: { hp: red } });
  assert.deepEqual(siege.decide(c(0, 5), { blue: 1, red: 90 }), { winner: "red", reason: "crown" });
  assert.deepEqual(siege.decide(c(9, 5), { blue: 10, red: 20 }), { winner: "blue", reason: "damage" });
  assert.equal(siege.decide(c(9, 5), { blue: 10.2, red: 9.8 }).winner, "draw");
  assert.equal(siege.decide(c(0, 0), { blue: 30, red: 20 }).winner, "red");
});

// ---------------------------------------------------------------- a whole game

function harness(n) {
  const ids = idsOf(n);
  const mg = { contestantIds: ids };
  siege.onStart(mg);
  const h = { mg, s: mg.siege, clock: 0, pending: null, all: [], tv: [], resolved: 0, here: ids.map((id) => ({ id })) };
  h.ctx = {
    now: () => h.clock,
    players: () => h.here,
    emitAll: (ev, d) => h.all.push([ev, JSON.parse(JSON.stringify(d))]),
    emitDisplay: (ev, d) => h.tv.push([ev, JSON.parse(JSON.stringify(d))]),
    emitPlayer: () => {},
    setTimer: (fn, ms) => (h.pending = { at: h.clock + ms, fn }),
    resolveNow: () => (h.resolved += 1),
  };
  h.next = () => {
    const p = h.pending;
    h.pending = null;
    h.clock = Math.max(h.clock, p.at);
    p.fn();
  };
  h.ev = (id, name, data) => siege.onClientEvent(mg, id, name, data, h.ctx);
  h.fire = (id, extra) => h.ev(id, "siege:fire", { turn: h.s.turn, angle: 60, power: 0.5, ...extra });
  siege.onSync(mg, 0, h.ctx);
  return h;
}

test("a game without a single shot: MAX_TURNS turns, a draw, nobody loses, within the hard stop", () => {
  const h = harness(4);
  while (!h.resolved) h.next();
  assert.equal(h.s.turn, CONFIG.MAX_TURNS);
  assert.deepEqual(siege.resolveLosers(h.mg), []);
  assert.equal(siege.buildResults(h.mg).siege.winner, "draw");
  assert.ok(h.clock < siege.TOTAL_DURATION_MS);
});

test("bots play it to the end: the losing team loses a life each, the damage adds up", () => {
  for (const n of [2, 3, 5, 8]) {
    const h = harness(n);
    while (!h.resolved) {
      if (h.s.phase === "aim" && !Object.keys(h.s.shots).length) {
        h.clock = h.s.aimStart + 100;
        for (const id of h.mg.contestantIds) h.fire(id, siege.botShot(h.mg, id, 0.05));
        assert.equal(Object.keys(h.s.shots).length, n);
      }
      h.next();
    }
    const r = siege.buildResults(h.mg).siege;
    const losers = siege.resolveLosers(h.mg);
    assert.deepEqual(losers, r.winner === "draw" ? [] : h.s.teams[r.winner === "blue" ? "red" : "blue"]);
    const sum = Object.values(h.s.stats).reduce((a, d) => a + d.dealt + d.own, 0);
    assert.ok(Math.abs(sum - h.s.taken.blue - h.s.taken.red) < 1e-6);
  }
});

test("the wind changes every turn and never reaches the phones, nor do the paths and dots", () => {
  const h = harness(4);
  const winds = [];
  while (!h.resolved) {
    if (h.s.phase === "aim" && !Object.keys(h.s.shots).length) {
      winds.push(h.s.wind);
      h.clock = h.s.aimStart + 100;
      h.ev("P1", "siege:aim", { angle: 50, power: 0.4 });
      h.fire("P1");
    }
    h.next();
  }
  assert.ok(winds.length > 1 && winds.every((w, i) => Math.abs(w) <= CONFIG.WIND_MAX && (!i || w !== winds[i - 1])));
  const phoneHello = [];
  siege.onHello(h.mg, (ev, d) => phoneHello.push([ev, d]), h.ctx, "P1");
  const phones = JSON.stringify([...h.all, ...phoneHello]);
  for (const secret of ['"wind"', '"path"', '"dots"', '"events"']) assert.ok(!phones.includes(secret), secret);
  assert.ok(h.tv.some(([ev]) => ev === "siege:wind") && h.tv.some(([ev, d]) => ev === "siege:aim" && d.dots.length));
});

test("one shot per turn, only in its time, only sane numbers; all in = the volley starts early", () => {
  const h = harness(2);
  h.fire("P1");
  assert.deepEqual(h.s.shots, {}, "the game has not started");
  h.next(); // turn 1
  h.fire("P1");
  assert.deepEqual(h.s.shots, {}, "the barrels are not loaded yet");
  h.clock = h.s.aimStart + 1000;
  for (const bad of [{ angle: 91 }, { angle: -1 }, { angle: "60" }, { angle: NaN }, { power: 1.1 }, { power: 0.01 }, { power: null }, { turn: 2 }]) h.fire("P1", bad);
  h.fire("stranger");
  assert.deepEqual(h.s.shots, {});
  h.fire("P1", { angle: 40 });
  h.fire("P1", { angle: 70 });
  assert.equal(h.s.shots.P1.angle, 40);
  assert.equal(h.pending.at, h.s.aimEnd + CONFIG.GRACE_MS, "still waiting for the other one");
  h.fire("P2");
  assert.equal(h.pending.at, h.clock + CONFIG.ALL_IN_MS);
  h.next();
  assert.equal(h.s.phase, "fly");
});

test("a dropped phone is not waited for", () => {
  const h = harness(2);
  h.next();
  h.here = [{ id: "P1" }, { id: "P2", disconnected: true }];
  h.clock = h.s.aimStart + 100;
  h.fire("P1");
  assert.equal(h.pending.at, h.clock + CONFIG.ALL_IN_MS);
});

test("every turn one special ball per team, the same kind, by turns; the smaller team fires double", () => {
  const h = harness(7);
  const small = h.s.teams.blue.length < h.s.teams.red.length ? "blue" : "red";
  const had = new Set();
  while (!h.resolved) {
    if (h.s.phase === "aim") {
      const got = Object.entries(h.s.specials);
      assert.deepEqual(got.map(([id]) => h.s.teamOf[id]).sort(), ["blue", "red"]);
      assert.equal(got[0][1], got[1][1]);
      got.forEach(([id]) => had.add(id));
      assert.equal(h.s.doubles.length, 1);
      assert.equal(h.s.teamOf[h.s.doubles[0]], small);
      h.clock = h.s.aimStart + 1;
      for (const id of h.mg.contestantIds) h.fire(id, { angle: 88, power: 0.06 }); // harmless: keeps the game going
    }
    h.next();
    if (h.s.phase === "fly") assert.equal(h.s.volley.shells.filter((s) => s.born === 0).length, 8);
  }
  if (h.s.turn >= 4) assert.equal(had.size, 7, "everybody had one");
});

test("a TV that reloads in the middle of a volley gets the castle as it was before it, and the volley", () => {
  const h = harness(2);
  h.next();
  h.clock = h.s.aimStart + 100;
  const before = JSON.stringify(h.s.world.stone);
  h.fire("P1", siege.botShot(h.mg, "P1", 0));
  h.fire("P2", siege.botShot(h.mg, "P2", 0));
  h.next();
  const got = {};
  siege.onHello(h.mg, (ev, d) => (got[ev] = d), h.ctx, null);
  assert.deepEqual(got["siege:world"].stone, JSON.parse(before).map((v) => Math.round(v * 10) / 10));
  assert.deepEqual(got["siege:volley"].events, h.s.volley.events);
  assert.equal(got["siege:wind"].wind, h.s.wind);
});

test("the whole team left: the others win at once", () => {
  const h = harness(3);
  h.next();
  const small = h.s.teams.blue.length === 1 ? "blue" : "red";
  const big = small === "blue" ? "red" : "blue";
  h.here = h.here.filter((p) => p.id !== h.s.teams[big][0]);
  siege.onPlayerLeft(h.mg, h.s.teams[big][0], h.ctx);
  assert.equal(h.resolved, 0, "one of two is still there");
  siege.onPlayerLeft(h.mg, h.s.teams[small][0], h.ctx);
  assert.equal(h.resolved, 1);
  assert.deepEqual(siege.buildResults(h.mg).siege.winner, big);
});
