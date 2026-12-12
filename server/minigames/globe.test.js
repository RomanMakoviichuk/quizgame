/**
 * «Глобус» — run: node --test minigames/globe.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const globe = require("./globe");
const mapUkraine = require("./mapUkraine");
const minigames = require("./index");
const { isDefenceCategory } = require("./categories");

const players = (n, wrong = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 }));

const countryAt = (lat, lon) => {
  const out = [];
  for (const [id, polys] of globe.loadWorld()) if (globe.contains(polys, lat, lon)) out.push(id);
  return out;
};

test("the world map: Crimea is Ukraine; known capitals are in their countries", () => {
  assert.deepEqual(countryAt(44.95, 34.1), ["804"], "Сімферополь");
  assert.deepEqual(countryAt(44.6, 33.52), ["804"], "Севастополь");
  assert.deepEqual(countryAt(50.45, 30.52), ["804"], "Київ");
  assert.deepEqual(countryAt(48.86, 2.35), ["250"], "Париж");
  assert.deepEqual(countryAt(35.68, 139.69), ["392"], "Токіо");
  assert.deepEqual(countryAt(-15.79, -47.88), ["076"], "Бразиліа");
  assert.deepEqual(countryAt(30.0, -30.0), [], "Атлантика");
});

test("the real catalogue: 50+ countries, every one with a shape and its centre inside", () => {
  const catalog = globe.loadCatalog();
  assert.ok(catalog.length >= 50, `countries: ${catalog.length}`);
  assert.equal(globe.catalogProblem(catalog), null);
  assert.ok(!catalog.some((c) => c.id === "643"), "no Russia");
  for (const c of catalog) {
    const km = globe.distanceToShapeKm(c.polygons, c.lat, c.lon);
    assert.ok(km < 150, `${c.name}: centre ${c.lat},${c.lon} is ${Math.round(km)} km outside`);
  }
});

test("distance to a country and points", () => {
  const fr = globe.loadCatalog().find((c) => c.id === "250");
  assert.equal(globe.distanceToShapeKm(fr.polygons, 48.86, 2.35), 0);
  const london = globe.distanceToShapeKm(fr.polygons, 51.5, -0.12);
  assert.ok(london > 100 && london < 250, `Лондон-Франція ${london}`);
  const kyiv = globe.distanceToShapeKm(fr.polygons, 50.45, 30.52);
  assert.ok(kyiv > 1200 && kyiv < 1700, `Київ-Франція ${kyiv}`);
  assert.equal(globe.pointsFor(0), 1000);
  assert.equal(globe.pointsFor(globe.CONFIG.ZERO_KM), 0);
  assert.ok(globe.pointsFor(500) > globe.pointsFor(1000));
});

test("category: the Ukraine map only in «Захист України», the globe everywhere else", () => {
  assert.ok(isDefenceCategory("Захист України"));
  assert.ok(isDefenceCategory("  захист  україни 11 клас"));
  assert.ok(!isDefenceCategory("Загальні знання"));
  const ids = (name) => minigames.selectForRound(1, [], Math.random, { categoryName: name }).map((d) => d.ID);
  assert.ok(ids("Захист України").includes("map") && !ids("Захист України").includes("globe"));
  assert.ok(ids("Географія").includes("globe") && !ids("Географія").includes("map"));
  const any = ids(undefined);
  assert.ok(any.includes("map") && any.includes("globe"));
  assert.equal(mapUkraine.FOR_CATEGORY("Історія"), false);
});

function harness(n = 4) {
  const mg = globe.buildContest({ players: players(n), correctIndex: 2, roundIndex: 3 });
  globe.onStart(mg);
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
  globe.onSync(mg, clock, ctx);
  const runTo = (t) => {
    while (timer && timer.at <= t) {
      const tm = timer;
      timer = null;
      clock = tm.at;
      tm.fn();
    }
    clock = t;
  };
  const r = () => mg.globe.rounds[mg.globe.index];
  const toLive = () => runTo(r().startAt);
  const pin = (id, lat, lon, index = mg.globe.index) => globe.onClientEvent(mg, id, "globe:pin", { index, lat, lon }, ctx);
  const next = () => runTo(clock + globe.CONFIG.RESULT_MS + 10);
  return { mg, ctx, all, toPlayer, runTo, r, toLive, pin, next, resolved: () => resolved };
}

test("a round: the name goes out, the place only at the result; inside = 1000", () => {
  const h = harness(3);
  h.runTo(globe.CONFIG.INTRO_MS);
  const round = h.all.find(([ev]) => ev === "globe:round")[1];
  assert.equal(typeof round.country, "string");
  assert.equal(JSON.stringify(round).includes(h.r().country.id), false);
  h.pin("P1", 0, 0);
  assert.equal(Object.keys(h.r().pins).length, 0); // too early
  h.toLive();
  const { lat, lon } = h.r().country;
  h.pin("P1", lat, lon);
  h.pin("P1", 0, 0); // locked
  h.pin("P2", "x", 5); // garbage
  h.pin("P2", 95, 5); // off the globe
  assert.equal(h.r().pins.P2, undefined);
  h.pin("P2", lat > 0 ? lat - 60 : lat + 60, lon);
  assert.equal(h.r().pins.P1.points, 1000);
  assert.equal(h.r().pins.P1.km, 0);
  h.pin("P3", lat, lon + 400); // wraps round the globe
  assert.equal(h.r().pins.P3.lon, Math.round(((((lon + 400 + 180) % 360) + 360) % 360 - 180) * 100) / 100);
  const res = h.all.filter(([ev]) => ev === "globe:result").at(-1)[1];
  assert.equal(res.truth.id, h.r().country.id);
  const byId = Object.fromEntries(res.players.map((p) => [p.id, p]));
  assert.equal(byId.P1.inside, true);
  assert.equal(byId.P1.rank, 1);
});

test("3 rounds: the lowest total loses, the best wins; a phone gets its pin back", () => {
  const h = harness(3);
  h.runTo(globe.CONFIG.INTRO_MS);
  for (let k = 0; k < globe.CONFIG.ROUNDS; k++) {
    h.toLive();
    const { lat, lon } = h.r().country;
    h.pin("P1", lat, lon);
    h.pin("P2", lat > 0 ? lat - 25 : lat + 25, lon);
    if (k === 0) {
      h.toPlayer.length = 0;
      globe.onClientEvent(h.mg, "P1", "globe:hello", {}, h.ctx);
      assert.deepEqual(h.toPlayer.map(([, ev]) => ev), ["globe:go", "globe:round", "globe:progress", "globe:ack"]);
    }
    h.runTo(h.r().endAt);
    h.next();
  }
  assert.equal(h.resolved(), 1);
  assert.deepEqual(globe.resolveLosers(h.mg), ["P3"]);
  assert.equal(globe.resolveWinner(h.mg), "P1");
  const res = globe.buildResults(h.mg);
  assert.equal(res.globe.hits.P1, 3);
  assert.equal(res.globe.rounds.length, 3);
});
