/**
 * «Карта України» (id: map) — 3 rounds of "where is this city?", distance
 * scoring.
 *
 * Trigger: at least one player got the quiz question wrong; every living
 * player plays (like «Розмита картинка»: the bottom of the table loses lives).
 * Only in the «Захист України» category (FOR_CATEGORY); other categories get
 * «Глобус» (globe.js) instead.
 *
 * Catalogue: server/data/mapCities.json — big cities with latitude/longitude.
 * The map itself (oblasts of Ukraine with Crimea, MapSVG, CC BY 4.0) is
 * client/public/assets/minigames/ukraine-map/ukraine-map.json, drawn in the
 * Mercator projection; PROJECTION below turns lat/lon into its coordinates
 * (fitted on the oblast borders, a few px / ~5 km off at most).
 *
 * Round: ANNOUNCE (3-2-1, the city's name is already shown) -> PLAY (15 s:
 * everybody taps the map on the phone and locks the pin) -> RESULT (the TV
 * shows the real place, every pin, the distances and the points).
 * Everybody locked -> results early.
 *
 * Fairness: the cities are drawn on the server in onStart; the clients get only
 * the name, the place is revealed when the round is closed. One pin per player
 * per round, accepted only between startAt and endAt on the server clock.
 *
 * Points per round from the distance: MAX_POINTS within FULL_KM, falling
 * linearly to 0 at ZERO_KM, rounded to 10. No pin = 0.
 * Lives after the rounds: 4+ players -> the 3 lowest totals; 2-3 -> the lowest.
 * Everybody equal -> nobody. Ties on the border all go down together
 * (TIE_SHARE_LAST). The single best total gets the usual minigame bonus.
 *
 * Sound: the TV plays everything (see SOUNDS in MapUkraineMinigame.jsx).
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const usage = require("../content/usage");
const { isDefenceCategory } = require("./categories");

const ID = "map";
const CATALOG_FILE = path.join(__dirname, "..", "data", "mapCities.json");

const CONFIG = {
  ROUNDS: 3,
  INTRO_MS: Number(process.env.MAP_INTRO_MS) || 10000,
  ANNOUNCE_MS: Number(process.env.MAP_ANNOUNCE_MS) || 3000,
  PLAY_MS: Number(process.env.MAP_PLAY_MS) || 15000,
  RESULT_MS: Number(process.env.MAP_RESULT_MS) || 7000,
  MAX_POINTS: 1000,
  FULL_KM: 15, // this close or closer -> MAX_POINTS
  ZERO_KM: 450, // this far or farther -> 0
  TIE_SHARE_LAST: true,
};
const ROUND_MS = () => CONFIG.ANNOUNCE_MS + CONFIG.PLAY_MS + CONFIG.RESULT_MS;
const TOTAL_DURATION_MS = CONFIG.INTRO_MS + CONFIG.ROUNDS * ROUND_MS() + 15000;

/** Plays only in the «Захист України» category (elsewhere: «Глобус»). */
const FOR_CATEGORY = (name) => isDefenceCategory(name);

// ---------------------------------------------------------------- the map

/** The map's coordinates (viewBox 0 0 1000 670): x = AX*lon + BX, y = AY*mercator(lat) + BY. */
const PROJECTION = { AX: 55.374, BX: -1224.939, AY: -55.132, BY: 3404.0, WIDTH: 1000, HEIGHT: 670 };
const RAD = Math.PI / 180;
const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
const unmercator = (m) => (2 * Math.atan(Math.exp(m * RAD))) / RAD - 90;

function toMap(lat, lon) {
  return { x: PROJECTION.AX * lon + PROJECTION.BX, y: PROJECTION.AY * mercator(lat) + PROJECTION.BY };
}
function fromMap(x, y) {
  return { lat: unmercator((y - PROJECTION.BY) / PROJECTION.AY), lon: (x - PROJECTION.BX) / PROJECTION.AX };
}
/** Great-circle distance in km. */
function distanceKm(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
function pointsFor(km) {
  if (!Number.isFinite(km)) return 0;
  if (km <= CONFIG.FULL_KM) return CONFIG.MAX_POINTS;
  if (km >= CONFIG.ZERO_KM) return 0;
  const f = (km - CONFIG.FULL_KM) / (CONFIG.ZERO_KM - CONFIG.FULL_KM);
  return Math.round((CONFIG.MAX_POINTS * (1 - f)) / 10) * 10;
}
const losersFor = (n) => (n >= 4 ? 3 : n >= 2 ? 1 : 0);

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- catalogue

const clean = (s) => String(s ?? "").trim();
const inUkraine = (lat, lon) => lat > 44 && lat < 52.5 && lon > 22 && lon < 40.3;

/** Every usable city: [{ name, lat, lon, x, y }]. */
function loadCatalog(catalogFile = CATALOG_FILE) {
  let items = [];
  try {
    items = JSON.parse(fs.readFileSync(catalogFile, "utf8")).items || [];
  } catch (e) {
    console.error(`[map] cannot read ${catalogFile}: ${e.message}`);
  }
  const seen = new Set();
  return items
    .map((it) => {
      if (!it || it.skip) return null;
      const name = clean(it.name);
      const lat = Number(it.lat);
      const lon = Number(it.lon);
      const k = name.toLocaleLowerCase("uk");
      if (!name || seen.has(k) || !inUkraine(lat, lon)) return null;
      seen.add(k);
      const { x, y } = toMap(lat, lon);
      return { name, lat, lon, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    })
    .filter(Boolean);
}

function catalogProblem(catalog) {
  if (catalog.length < CONFIG.ROUNDS) return `потрібно щонайменше ${CONFIG.ROUNDS} міст, знайдено ${catalog.length}`;
  return null;
}

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex }) {
  if (players.length < 2) return null;
  const anyWrong = players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex));
  if (!anyWrong) return null;
  const problem = catalogProblem(loadCatalog());
  if (problem) {
    console.error(`[map] «Карта України» не запускається: ${problem}`);
    return null;
  }
  return { minigameId: ID, mode: "rounds_distance", roundIndex, contestantIds: players.map((p) => p.id) };
}

function onStart(mg) {
  const catalog = loadCatalog();
  // cities not played before first (content/usage.js)
  const cities = usage.draw("map", shuffle(catalog), CONFIG.ROUNDS, { idOf: (c) => c.name });
  mg.map = {
    rounds: cities.slice(0, CONFIG.ROUNDS).map((city) => ({ city, status: "pending", pins: {}, announceAt: 0, startAt: 0, endAt: 0 })),
    index: -1,
    phase: "intro", // intro | announce | live | result | done
    introEndsAt: 0,
    totals: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    kmSum: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])), // for ties: smaller is better
    pinned: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    seq: 0,
    outcome: null,
  };
}

// what the clients may see -------------------------------------------------

const goPayload = (mg, now) => ({
  rounds: mg.map.rounds.length,
  introEndsAt: mg.map.introEndsAt,
  serverNow: now,
  maxPoints: CONFIG.MAX_POINTS,
  fullKm: CONFIG.FULL_KM,
  zeroKm: CONFIG.ZERO_KM,
  playMs: CONFIG.PLAY_MS,
  losers: losersFor(mg.contestantIds.length),
});

const publicRound = (mg, i) => {
  const r = mg.map.rounds[i];
  return { index: i, total: mg.map.rounds.length, announceAt: r.announceAt, startAt: r.startAt, endAt: r.endAt, city: r.city.name, status: r.status };
};
const progressPayload = (mg, i) => ({ index: i, answered: Object.keys(mg.map.rounds[i]?.pins || {}).length, total: mg.contestantIds.length });

function roundResult(mg, i) {
  const r = mg.map.rounds[i];
  const ranked = Object.entries(r.pins)
    .sort(([, a], [, b]) => a.km - b.km || a.at - b.at || a.seq - b.seq)
    .map(([id]) => id);
  return {
    index: i,
    total: mg.map.rounds.length,
    city: r.city.name,
    truth: { x: r.city.x, y: r.city.y },
    players: mg.contestantIds.map((id) => {
      const p = r.pins[id];
      return p
        ? { id, x: p.x, y: p.y, km: Math.round(p.km), points: p.points, rank: ranked.indexOf(id) + 1 }
        : { id, x: null, y: null, km: null, points: 0, rank: null };
    }),
    totals: { ...mg.map.totals },
  };
}

// timeline -----------------------------------------------------------------

function onSync(mg, nowTs, ctx) {
  mg.map.introEndsAt = nowTs + CONFIG.INTRO_MS;
  ctx.emitAll("map:go", goPayload(mg, nowTs));
  ctx.setTimer(() => startRound(mg, 0, ctx), CONFIG.INTRO_MS);
}

function startRound(mg, i, ctx) {
  const t = mg.map;
  if (i >= t.rounds.length) return finishGame(mg, ctx);
  const now = ctx.now();
  const r = t.rounds[i];
  t.index = i;
  t.phase = "announce";
  r.status = "announce";
  r.announceAt = now;
  r.startAt = now + CONFIG.ANNOUNCE_MS;
  r.endAt = r.startAt + CONFIG.PLAY_MS;
  ctx.emitAll("map:round", { ...publicRound(mg, i), serverNow: now });
  ctx.emitAll("map:progress", progressPayload(mg, i));
  ctx.setTimer(() => {
    if (t.index !== i || r.status !== "announce") return;
    t.phase = "live";
    r.status = "live";
    ctx.setTimer(() => closeRound(mg, i, ctx), Math.max(0, r.endAt - ctx.now()));
  }, CONFIG.ANNOUNCE_MS);
}

/** Close the round: add every pin's points (once) and reveal the place. */
function closeRound(mg, i, ctx) {
  const t = mg.map;
  const r = t.rounds[i];
  if (!r || (r.status !== "live" && r.status !== "announce")) return;
  r.status = "done";
  t.phase = "result";
  for (const [id, p] of Object.entries(r.pins)) {
    t.totals[id] += p.points;
    t.kmSum[id] += p.km;
    t.pinned[id] += 1;
  }
  // no pin counts as "as far as it gets" for the tie-break
  for (const id of mg.contestantIds) if (!r.pins[id]) t.kmSum[id] += CONFIG.ZERO_KM * 2;
  ctx.emitAll("map:result", { ...roundResult(mg, i), serverNow: ctx.now(), nextAt: ctx.now() + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

function finishGame(mg, ctx) {
  mg.map.phase = "done";
  ctx.resolveNow();
}

// events -------------------------------------------------------------------

function sendState(mg, send, playerId, now) {
  const t = mg.map;
  send("map:go", goPayload(mg, now));
  const i = t.index;
  if (i < 0) return;
  const r = t.rounds[i];
  send("map:round", { ...publicRound(mg, i), serverNow: now });
  send("map:progress", progressPayload(mg, i));
  const p = playerId && r.pins[playerId];
  if (p) send("map:ack", { index: i, x: p.x, y: p.y });
  if (r.status === "done") send("map:result", { ...roundResult(mg, i), serverNow: now });
}

function onClientEvent(mg, playerId, name, data, ctx) {
  const t = mg.map;
  if (!t) return;
  const now = ctx.now();
  if (name === "map:hello") {
    sendState(mg, (ev, d) => ctx.emitPlayer(playerId, ev, d), playerId, now);
    return;
  }
  if (name !== "map:pin") return;
  const i = t.index;
  const r = t.rounds[i];
  if (!r || r.status !== "live" || now < r.startAt || now >= r.endAt) return;
  if (Number(data?.index) !== i) return;
  if (r.pins[playerId]) return; // one pin, locked
  if (!mg.contestantIds.includes(playerId)) return;
  const x = Number(data?.x);
  const y = Number(data?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const px = Math.round(Math.min(PROJECTION.WIDTH, Math.max(0, x)) * 10) / 10;
  const py = Math.round(Math.min(PROJECTION.HEIGHT, Math.max(0, y)) * 10) / 10;
  const km = distanceKm(fromMap(px, py), { lat: r.city.lat, lon: r.city.lon });
  r.pins[playerId] = { x: px, y: py, km, points: pointsFor(km), at: now, seq: ++t.seq };
  ctx.emitPlayer(playerId, "map:ack", { index: i, x: px, y: py });
  ctx.emitAll("map:progress", progressPayload(mg, i));
  const present = new Set(ctx.players().map((p) => p.id));
  const waiting = mg.contestantIds.filter((id) => present.has(id) && !r.pins[id]);
  if (waiting.length === 0) closeRound(mg, i, ctx);
}

/** A TV that reloaded mid-minigame: the clock and the round now. */
function onDisplayHello(mg, send, ctx) {
  if (!mg.map || !mg.map.introEndsAt) return;
  sendState(mg, send, null, ctx.now());
}

// ---------------------------------------------------------------- final

/** Pure: who loses a life for these totals (see the header). */
function decideLosers(ids, totals, { kmSum = {}, shareLast = CONFIG.TIE_SHARE_LAST } = {}) {
  const k = losersFor(ids.length);
  if (!k) return { loserIds: [], tie: false };
  const scores = ids.map((id) => totals[id] || 0);
  if (Math.min(...scores) === Math.max(...scores)) return { loserIds: [], tie: false, allEqual: true };
  // weakest first: fewer points, then farther in total, then id
  const order = [...ids].sort((a, b) => (totals[a] || 0) - (totals[b] || 0) || (kmSum[b] || 0) - (kmSum[a] || 0) || (a < b ? -1 : 1));
  const border = totals[order[k - 1]] || 0;
  if (!shareLast) return { loserIds: order.slice(0, k), tie: false };
  const loserIds = order.filter((id) => (totals[id] || 0) <= border);
  return { loserIds, tie: loserIds.length > k };
}

function outcomeOf(mg) {
  const t = mg.map;
  if (t.outcome) return t.outcome;
  const ids = mg.contestantIds;
  const { loserIds, tie, allEqual } = decideLosers(ids, t.totals, { kmSum: t.kmSum });
  const ranked = [...ids].sort((a, b) => t.totals[b] - t.totals[a] || t.kmSum[a] - t.kmSum[b] || (a < b ? -1 : 1));
  const best = Math.max(...ids.map((id) => t.totals[id]));
  const top = ids.filter((id) => t.totals[id] === best);
  t.outcome = { loserIds, tie: !!tie, allEqual: !!allEqual, ranked, winnerId: best > 0 && top.length === 1 ? top[0] : null, topIds: best > 0 ? top : [] };
  return t.outcome;
}

const resolveLosers = (mg) => [...outcomeOf(mg).loserIds];
const resolveWinner = (mg) => outcomeOf(mg).winnerId;

function buildResults(mg) {
  const t = mg.map;
  const o = outcomeOf(mg);
  const played = t.rounds.filter((r) => r.status === "done").length || 1;
  return {
    minigameScores: { ...t.totals },
    map: {
      totals: { ...t.totals },
      // average distance of the pins a player placed (null: no pin at all)
      avgKm: Object.fromEntries(
        mg.contestantIds.map((id) => {
          const pins = t.rounds.map((r) => r.pins[id]).filter(Boolean);
          return [id, pins.length ? Math.round(pins.reduce((s, p) => s + p.km, 0) / pins.length) : null];
        })
      ),
      ranked: [...o.ranked],
      topIds: [...o.topIds],
      tie: o.tie,
      allEqual: o.allEqual,
      plannedLosers: losersFor(mg.contestantIds.length),
      rounds: t.rounds.map((r) => ({ city: r.city.name, played: r.status === "done" })),
      played,
    },
  };
}

module.exports = {
  ID,
  CONFIG,
  FOR_CATEGORY,
  PROJECTION,
  TOTAL_DURATION_MS,
  ROUND_MS,
  toMap,
  fromMap,
  distanceKm,
  pointsFor,
  losersFor,
  loadCatalog,
  catalogProblem,
  decideLosers,
  buildContest,
  onStart,
  onSync,
  onClientEvent,
  HELLO: "map:hello",
  onDisplayHello,
  resolveLosers,
  resolveWinner,
  buildResults,
};
