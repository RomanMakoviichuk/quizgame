/**
 * «Карта України» — run: node --test minigames/mapUkraine.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const map = require("./mapUkraine");

const players = (n, wrong = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 })); // correctIndex 2

// ---------------------------------------------------------------- map + catalogue

test("the real catalogue: enough cities, all inside the map", () => {
  const catalog = map.loadCatalog();
  assert.ok(catalog.length >= map.CONFIG.ROUNDS, `cities: ${catalog.length}`);
  assert.equal(map.catalogProblem(catalog), null);
  for (const c of catalog) {
    assert.ok(c.x > 0 && c.x < map.PROJECTION.WIDTH && c.y > 0 && c.y < map.PROJECTION.HEIGHT, `${c.name} ${c.x},${c.y}`);
  }
  const names = catalog.map((c) => c.name);
  for (const n of ["Київ", "Харків", "Полтава", "Сімферополь", "Севастополь"]) assert.ok(names.includes(n), n);
});

test("the projection: known places land where the map draws them, and back", () => {
  // checked against the oblast shapes of ukraine-map.json
  const kyiv = map.toMap(50.4501, 30.5234);
  assert.ok(Math.abs(kyiv.x - 465.3) < 1 && Math.abs(kyiv.y - 172.6) < 1, JSON.stringify(kyiv));
  const simf = map.toMap(44.9521, 34.1024);
  assert.ok(Math.abs(simf.x - 663.4) < 1 && Math.abs(simf.y - 623.6) < 1, JSON.stringify(simf));
  const back = map.fromMap(kyiv.x, kyiv.y);
  assert.ok(Math.abs(back.lat - 50.4501) < 1e-6 && Math.abs(back.lon - 30.5234) < 1e-6);
});

test("distance and points", () => {
  const kyiv = { lat: 50.4501, lon: 30.5234 };
  const kharkiv = { lat: 49.9935, lon: 36.2304 };
  const km = map.distanceKm(kyiv, kharkiv);
  assert.ok(km > 400 && km < 420, `Київ-Харків ${km}`);
  assert.equal(map.pointsFor(0), 1000);
  assert.equal(map.pointsFor(map.CONFIG.FULL_KM), 1000);
  assert.equal(map.pointsFor(map.CONFIG.ZERO_KM), 0);
  assert.equal(map.pointsFor(5000), 0);
  assert.equal(map.pointsFor(NaN), 0);
  assert.ok(map.pointsFor(50) > map.pointsFor(100));
  assert.equal(map.pointsFor(50) % 10, 0);
});

test("bad, duplicate and foreign cities are skipped", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "map-"));
  const file = path.join(dir, "c.json");
  fs.writeFileSync(
    file,
    JSON.stringify({
      items: [
        { name: "Київ", lat: 50.45, lon: 30.52 },
        { name: "київ", lat: 50.45, lon: 30.52 }, // duplicate
        { name: "Варшава", lat: 52.23, lon: 21.01 }, // outside the map
        { name: "Без координат" },
        { name: "Полтава", lat: 49.59, lon: 34.55, skip: true },
      ],
    })
  );
  assert.deepEqual(map.loadCatalog(file).map((c) => c.name), ["Київ"]);
  assert.match(map.catalogProblem(map.loadCatalog(file)), /міст/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("trigger: 2+ players and someone wrong", () => {
  assert.equal(map.buildContest({ players: players(1), correctIndex: 2, roundIndex: 1 }), null);
  assert.equal(map.buildContest({ players: players(3, 0), correctIndex: 2, roundIndex: 1 }), null);
  const c = map.buildContest({ players: players(3, 1), correctIndex: 2, roundIndex: 1 });
  assert.equal(c.minigameId, "map");
  assert.deepEqual(c.contestantIds, ["P1", "P2", "P3"]);
});

// ---------------------------------------------------------------- harness

function harness(n = 4) {
  const mg = map.buildContest({ players: players(n), correctIndex: 2, roundIndex: 3 });
  map.onStart(mg);
  let clock = 0;
  let timer = null;
  const all = [];
  const toPlayer = [];
  let resolved = 0;
  const present = mg.contestantIds.map((id) => ({ id }));
  const ctx = {
    now: () => clock,
    players: () => present,
    emitAll: (ev, d) => all.push([ev, d]),
    emitDisplay: () => {},
    emitPlayer: (id, ev, d) => toPlayer.push([id, ev, d]),
    setTimer: (fn, ms) => {
      timer = { at: clock + ms, fn };
    },
    scheduleResolve: () => {},
    resolveNow: () => {
      resolved += 1;
    },
  };
  map.onSync(mg, clock, ctx);
  const runTo = (t) => {
    while (timer && timer.at <= t) {
      const tm = timer;
      timer = null;
      clock = tm.at;
      tm.fn();
    }
    clock = t;
  };
  const r = () => mg.map.rounds[mg.map.index];
  const toLive = () => runTo(r().startAt);
  const pin = (id, x, y, index = mg.map.index) => map.onClientEvent(mg, id, "map:pin", { index, x, y }, ctx);
  const next = () => runTo(clock + map.CONFIG.RESULT_MS + 10);
  return { mg, ctx, all, toPlayer, runTo, r, toLive, pin, next, resolved: () => resolved, clock: () => clock };
}

test("a round: the name goes out, the place only at the result", () => {
  const h = harness(3);
  h.runTo(map.CONFIG.INTRO_MS);
  const round = h.all.find(([ev]) => ev === "map:round")[1];
  assert.equal(round.index, 0);
  assert.equal(typeof round.city, "string");
  assert.equal(round.x, undefined);
  assert.equal(JSON.stringify(round).includes(String(h.r().city.x)), false);
  // too early: refused
  h.pin("P1", 100, 100);
  assert.equal(Object.keys(h.r().pins).length, 0);
  h.toLive();
  const { x, y } = h.r().city;
  h.pin("P1", x, y);
  h.pin("P1", 0, 0); // second pin ignored
  h.pin("P2", x + 30, y);
  assert.equal(h.r().pins.P1.points, 1000);
  assert.ok(h.r().pins.P2.points < 1000 && h.r().pins.P2.points > 0);
  assert.equal(h.r().status, "live");
  h.pin("P3", 999, 1); // everybody pinned -> result now
  const res = h.all.filter(([ev]) => ev === "map:result").at(-1)[1];
  assert.deepEqual(res.truth, { x, y });
  const byId = Object.fromEntries(res.players.map((p) => [p.id, p]));
  assert.equal(byId.P1.rank, 1);
  assert.equal(byId.P1.km, 0);
  assert.equal(byId.P2.rank, 2);
  assert.equal(byId.P3.rank, 3);
  assert.equal(res.totals.P1, 1000);
  assert.ok(h.toPlayer.some(([id, ev]) => id === "P1" && ev === "map:ack"));
});

test("pins outside the map are clamped, garbage is refused, a late pin is refused", () => {
  const h = harness(3);
  h.runTo(map.CONFIG.INTRO_MS);
  h.toLive();
  h.pin("P1", "abc", 5);
  h.pin("P2", -50, 9999);
  assert.equal(h.r().pins.P1, undefined);
  assert.deepEqual([h.r().pins.P2.x, h.r().pins.P2.y], [0, map.PROJECTION.HEIGHT]);
  h.pin("P9", 10, 10); // not playing
  assert.equal(h.r().pins.P9, undefined);
  h.runTo(h.r().endAt);
  h.pin("P3", 100, 100);
  assert.equal(h.mg.map.rounds[0].pins.P3, undefined);
});

test("3 rounds, then the lowest total loses a life, the best wins", () => {
  const h = harness(4);
  h.runTo(map.CONFIG.INTRO_MS);
  for (let k = 0; k < map.CONFIG.ROUNDS; k++) {
    h.toLive();
    const { x, y } = h.r().city;
    h.pin("P1", x, y); // perfect
    h.pin("P2", x + 20, y);
    h.pin("P3", x + 60, y);
    // P4 never pins
    h.runTo(h.r().endAt);
    h.next();
  }
  assert.equal(h.resolved(), 1);
  assert.equal(h.mg.map.rounds.length, 3);
  assert.deepEqual(map.resolveLosers(h.mg).sort(), ["P2", "P3", "P4"]);
  assert.equal(map.resolveWinner(h.mg), "P1");
  const res = map.buildResults(h.mg);
  assert.equal(res.minigameScores.P1, 3000);
  assert.equal(res.map.avgKm.P1, 0);
  assert.equal(res.map.avgKm.P4, null);
  assert.deepEqual(res.map.ranked.slice(0, 2), ["P1", "P2"]);
});

test("losers: ties on the border all go down; everybody equal -> nobody", () => {
  assert.deepEqual(map.decideLosers(["A", "B", "C"], { A: 500, B: 500, C: 900 }).loserIds.sort(), ["A", "B"]);
  assert.deepEqual(map.decideLosers(["A", "B", "C"], { A: 500, B: 500, C: 500 }).loserIds, []);
  assert.deepEqual(map.decideLosers(["A", "B"], { A: 500, B: 600 }).loserIds, ["A"]);
  // no tie sharing: the farther one goes
  assert.deepEqual(map.decideLosers(["A", "B", "C"], { A: 500, B: 500, C: 900 }, { kmSum: { A: 100, B: 300 }, shareLast: false }).loserIds, ["B"]);
});

test("a phone that reopens gets the round and its own pin back", () => {
  const h = harness(3);
  h.runTo(map.CONFIG.INTRO_MS);
  h.toLive();
  h.pin("P1", 400, 300);
  h.toPlayer.length = 0;
  map.onClientEvent(h.mg, "P1", "map:hello", {}, h.ctx);
  const evs = h.toPlayer.filter(([id]) => id === "P1").map(([, ev]) => ev);
  assert.deepEqual(evs, ["map:go", "map:round", "map:progress", "map:ack"]);
  const sent = [];
  map.onDisplayHello(h.mg, (ev, d) => sent.push([ev, d]), h.ctx);
  assert.deepEqual(sent.map(([ev]) => ev), ["map:go", "map:round", "map:progress"]);
});
