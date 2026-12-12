/**
 * «Глобус» (id: globe) — 3 rounds of "where is this country?", the same flow as
 * «Карта України» (mapUkraine.js) but on a globe and with countries.
 *
 * Which of the two maps plays depends on the quiz's category (see FOR_CATEGORY
 * and minigames/index.js): «Захист України» -> «Карта України», every other
 * category -> «Глобус».
 *
 * Catalogue: server/data/globeCountries.json — { id (ISO 3166 numeric), name }.
 * The shapes come from client/public/assets/minigames/globe/world.json (Natural
 * Earth 1:110m, public domain, via world-atlas, ISC; Crimea is drawn as part of
 * Ukraine). A country whose shape is missing there is skipped.
 *
 * Round: ANNOUNCE (3-2-1, the country's name is shown) -> PLAY (20 s: everybody
 * turns the globe on the phone, taps a point and locks it) -> RESULT (the TV
 * turns to the country, lights it up and shows every pin and distance).
 *
 * Points: a pin inside the country = MAX_POINTS. Outside: the distance to the
 * country's border; MAX_POINTS within FULL_KM, falling linearly to 0 at ZERO_KM,
 * rounded to 10. No pin = 0. Losers, ties and the bonus: as in mapUkraine.js.
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const usage = require("../content/usage");
const { isDefenceCategory } = require("./categories");

const ID = "globe";
const CATALOG_FILE = path.join(__dirname, "..", "data", "globeCountries.json");
const WORLD_FILE = path.join(__dirname, "..", "..", "client", "public", "assets", "minigames", "globe", "world.json");

const CONFIG = {
  ROUNDS: 3,
  INTRO_MS: Number(process.env.GLOBE_INTRO_MS) || 10000,
  ANNOUNCE_MS: Number(process.env.GLOBE_ANNOUNCE_MS) || 3000,
  PLAY_MS: Number(process.env.GLOBE_PLAY_MS) || 20000,
  RESULT_MS: Number(process.env.GLOBE_RESULT_MS) || 7000,
  MAX_POINTS: 1000,
  FULL_KM: 50, // inside, or this close to the border -> MAX_POINTS
  ZERO_KM: 2500, // this far or farther -> 0
  TIE_SHARE_LAST: true,
};
const ROUND_MS = () => CONFIG.ANNOUNCE_MS + CONFIG.PLAY_MS + CONFIG.RESULT_MS;
const TOTAL_DURATION_MS = CONFIG.INTRO_MS + CONFIG.ROUNDS * ROUND_MS() + 15000;

/** Plays in every category except «Захист України» (there: «Карта України»). */
const FOR_CATEGORY = (name) => !isDefenceCategory(name);

// ---------------------------------------------------------------- geometry

const RAD = Math.PI / 180;
const KM_PER_DEG = 111.195;
const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** Great-circle distance in km. */
function distanceKm(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function inRing(lon, lat, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** polygons: [[outer, ...holes]] in [lon, lat]. */
function contains(polygons, lat, lon) {
  return polygons.some((p) => inRing(lon, lat, p[0]) && !p.slice(1).some((h) => inRing(lon, lat, h)));
}

/** km from the point to the nearest border segment (local flat approximation, fine for a game). */
function distanceToShapeKm(polygons, lat, lon) {
  return contains(polygons, lat, lon) ? 0 : edgeKm(polygons, lat, lon);
}
/** km from the point to the nearest border segment, inside or out. */
function edgeKm(polygons, lat, lon) {
  const k = Math.cos(lat * RAD);
  const xy = ([x, y]) => [wrapLon(x - lon) * k * KM_PER_DEG, (y - lat) * KM_PER_DEG];
  let best = Infinity;
  for (const p of polygons)
    for (const ring of p)
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = xy(ring[i - 1]);
        const [bx, by] = xy(ring[i]);
        const dx = bx - ax;
        const dy = by - ay;
        const len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < best) {
          best = d;
          // the flat approximation drifts far away: measure the nearest vertex on the sphere instead
          if (d > 1500) best = Math.min(d, distanceKm({ lat, lon }, { lat: ring[i][1], lon: ring[i][0] }));
        }
      }
  return best;
}

/** Centre of the biggest part of a country (for the TV camera and the bots). */
function centerOf(polygons) {
  let bestArea = -1;
  let center = null;
  let part = null;
  for (const p of polygons) {
    const ring = p[0];
    let a = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      a += f;
      cx += (ring[j][0] + ring[i][0]) * f;
      cy += (ring[j][1] + ring[i][1]) * f;
    }
    if (Math.abs(a) > bestArea && a !== 0) {
      bestArea = Math.abs(a);
      center = { lat: cy / (3 * a), lon: cx / (3 * a) };
      part = p;
    }
  }
  if (!center || contains([part], center.lat, center.lon)) return center;
  // a bent country (Norway, Croatia, Vietnam…): its centroid lies outside it, so take the point deepest inside instead
  const ring = part[0];
  const lons = ring.map((q) => q[0]);
  const lats = ring.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const N = 40;
  let best = null;
  let depth = -1;
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const lat = y0 + ((y1 - y0) * i) / N;
      const lon = x0 + ((x1 - x0) * j) / N;
      if (!contains([part], lat, lon)) continue;
      const d = edgeKm([part], lat, lon);
      if (d > depth) {
        depth = d;
        best = { lat, lon };
      }
    }
  return best || center;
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

let worldCache = null;
function loadWorld(worldFile = WORLD_FILE) {
  if (worldCache && worldCache.file === worldFile) return worldCache.byId;
  const byId = new Map();
  try {
    for (const c of JSON.parse(fs.readFileSync(worldFile, "utf8")).countries || []) byId.set(String(c.id), c.p || []);
  } catch (e) {
    console.error(`[globe] cannot read ${worldFile}: ${e.message}`);
  }
  worldCache = { file: worldFile, byId };
  return byId;
}

/** Every usable country: [{ id, name, lat, lon, polygons }]. */
function loadCatalog(catalogFile = CATALOG_FILE, worldFile = WORLD_FILE) {
  let items = [];
  try {
    items = JSON.parse(fs.readFileSync(catalogFile, "utf8")).items || [];
  } catch (e) {
    console.error(`[globe] cannot read ${catalogFile}: ${e.message}`);
  }
  const world = loadWorld(worldFile);
  const seen = new Set();
  return items
    .map((it) => {
      if (!it || it.skip) return null;
      const id = String(it.id ?? "").trim();
      const name = String(it.name ?? "").trim();
      const polygons = world.get(id);
      if (!id || !name || seen.has(id) || !polygons?.length) return null;
      seen.add(id);
      const c = it.center && Number.isFinite(+it.center.lat) && Number.isFinite(+it.center.lon) ? { lat: +it.center.lat, lon: +it.center.lon } : centerOf(polygons);
      if (!c) return null;
      return { id, name, lat: Math.round(c.lat * 100) / 100, lon: Math.round(c.lon * 100) / 100, polygons };
    })
    .filter(Boolean);
}

function catalogProblem(catalog) {
  if (catalog.length < CONFIG.ROUNDS) return `потрібно щонайменше ${CONFIG.ROUNDS} країни, знайдено ${catalog.length}`;
  return null;
}

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex }) {
  if (players.length < 2) return null;
  const anyWrong = players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex));
  if (!anyWrong) return null;
  const problem = catalogProblem(loadCatalog());
  if (problem) {
    console.error(`[globe] «Глобус» не запускається: ${problem}`);
    return null;
  }
  return { minigameId: ID, mode: "rounds_distance", roundIndex, contestantIds: players.map((p) => p.id) };
}

function onStart(mg) {
  const catalog = loadCatalog();
  const countries = usage.draw("globe", shuffle(catalog), CONFIG.ROUNDS, { idOf: (c) => c.id });
  mg.globe = {
    rounds: countries.slice(0, CONFIG.ROUNDS).map((country) => ({ country, status: "pending", pins: {}, announceAt: 0, startAt: 0, endAt: 0 })),
    index: -1,
    phase: "intro",
    introEndsAt: 0,
    totals: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    kmSum: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    hits: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    seq: 0,
    outcome: null,
  };
}

// what the clients may see -------------------------------------------------

const goPayload = (mg, now) => ({
  rounds: mg.globe.rounds.length,
  introEndsAt: mg.globe.introEndsAt,
  serverNow: now,
  maxPoints: CONFIG.MAX_POINTS,
  fullKm: CONFIG.FULL_KM,
  zeroKm: CONFIG.ZERO_KM,
  playMs: CONFIG.PLAY_MS,
  losers: losersFor(mg.contestantIds.length),
});

const publicRound = (mg, i) => {
  const r = mg.globe.rounds[i];
  return { index: i, total: mg.globe.rounds.length, announceAt: r.announceAt, startAt: r.startAt, endAt: r.endAt, country: r.country.name, status: r.status };
};
const progressPayload = (mg, i) => ({ index: i, answered: Object.keys(mg.globe.rounds[i]?.pins || {}).length, total: mg.contestantIds.length });

function roundResult(mg, i) {
  const r = mg.globe.rounds[i];
  const ranked = Object.entries(r.pins)
    .sort(([, a], [, b]) => a.km - b.km || a.at - b.at || a.seq - b.seq)
    .map(([id]) => id);
  return {
    index: i,
    total: mg.globe.rounds.length,
    country: r.country.name,
    truth: { id: r.country.id, lat: r.country.lat, lon: r.country.lon },
    players: mg.contestantIds.map((id) => {
      const p = r.pins[id];
      return p
        ? { id, lat: p.lat, lon: p.lon, km: Math.round(p.km), inside: p.km === 0, points: p.points, rank: ranked.indexOf(id) + 1 }
        : { id, lat: null, lon: null, km: null, inside: false, points: 0, rank: null };
    }),
    totals: { ...mg.globe.totals },
  };
}

// timeline -----------------------------------------------------------------

function onSync(mg, nowTs, ctx) {
  mg.globe.introEndsAt = nowTs + CONFIG.INTRO_MS;
  ctx.emitAll("globe:go", goPayload(mg, nowTs));
  ctx.setTimer(() => startRound(mg, 0, ctx), CONFIG.INTRO_MS);
}

function startRound(mg, i, ctx) {
  const t = mg.globe;
  if (i >= t.rounds.length) return finishGame(mg, ctx);
  const now = ctx.now();
  const r = t.rounds[i];
  t.index = i;
  t.phase = "announce";
  r.status = "announce";
  r.announceAt = now;
  r.startAt = now + CONFIG.ANNOUNCE_MS;
  r.endAt = r.startAt + CONFIG.PLAY_MS;
  ctx.emitAll("globe:round", { ...publicRound(mg, i), serverNow: now });
  ctx.emitAll("globe:progress", progressPayload(mg, i));
  ctx.setTimer(() => {
    if (t.index !== i || r.status !== "announce") return;
    t.phase = "live";
    r.status = "live";
    ctx.setTimer(() => closeRound(mg, i, ctx), Math.max(0, r.endAt - ctx.now()));
  }, CONFIG.ANNOUNCE_MS);
}

function closeRound(mg, i, ctx) {
  const t = mg.globe;
  const r = t.rounds[i];
  if (!r || (r.status !== "live" && r.status !== "announce")) return;
  r.status = "done";
  t.phase = "result";
  for (const [id, p] of Object.entries(r.pins)) {
    t.totals[id] += p.points;
    t.kmSum[id] += p.km;
    if (p.km === 0) t.hits[id] += 1;
  }
  for (const id of mg.contestantIds) if (!r.pins[id]) t.kmSum[id] += CONFIG.ZERO_KM * 2;
  ctx.emitAll("globe:result", { ...roundResult(mg, i), serverNow: ctx.now(), nextAt: ctx.now() + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

function finishGame(mg, ctx) {
  mg.globe.phase = "done";
  ctx.resolveNow();
}

// events -------------------------------------------------------------------

function sendState(mg, send, playerId, now) {
  const t = mg.globe;
  send("globe:go", goPayload(mg, now));
  const i = t.index;
  if (i < 0) return;
  const r = t.rounds[i];
  send("globe:round", { ...publicRound(mg, i), serverNow: now });
  send("globe:progress", progressPayload(mg, i));
  const p = playerId && r.pins[playerId];
  if (p) send("globe:ack", { index: i, lat: p.lat, lon: p.lon });
  if (r.status === "done") send("globe:result", { ...roundResult(mg, i), serverNow: now });
}

function onClientEvent(mg, playerId, name, data, ctx) {
  const t = mg.globe;
  if (!t) return;
  const now = ctx.now();
  if (name === "globe:hello") {
    sendState(mg, (ev, d) => ctx.emitPlayer(playerId, ev, d), playerId, now);
    return;
  }
  if (name !== "globe:pin") return;
  const i = t.index;
  const r = t.rounds[i];
  if (!r || r.status !== "live" || now < r.startAt || now >= r.endAt) return;
  if (Number(data?.index) !== i) return;
  if (r.pins[playerId]) return;
  if (!mg.contestantIds.includes(playerId)) return;
  const lat = Number(data?.lat);
  const lon = Number(data?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90) return;
  const plat = Math.round(lat * 100) / 100;
  const plon = Math.round(wrapLon(lon) * 100) / 100;
  const km = distanceToShapeKm(r.country.polygons, plat, plon);
  r.pins[playerId] = { lat: plat, lon: plon, km, points: pointsFor(km), at: now, seq: ++t.seq };
  ctx.emitPlayer(playerId, "globe:ack", { index: i, lat: plat, lon: plon });
  ctx.emitAll("globe:progress", progressPayload(mg, i));
  const present = new Set(ctx.players().map((p) => p.id));
  const waiting = mg.contestantIds.filter((id) => present.has(id) && !r.pins[id]);
  if (waiting.length === 0) closeRound(mg, i, ctx);
}

function onDisplayHello(mg, send, ctx) {
  if (!mg.globe || !mg.globe.introEndsAt) return;
  sendState(mg, send, null, ctx.now());
}

// ---------------------------------------------------------------- final

function decideLosers(ids, totals, { kmSum = {}, shareLast = CONFIG.TIE_SHARE_LAST } = {}) {
  const k = losersFor(ids.length);
  if (!k) return { loserIds: [], tie: false };
  const scores = ids.map((id) => totals[id] || 0);
  if (Math.min(...scores) === Math.max(...scores)) return { loserIds: [], tie: false, allEqual: true };
  const order = [...ids].sort((a, b) => (totals[a] || 0) - (totals[b] || 0) || (kmSum[b] || 0) - (kmSum[a] || 0) || (a < b ? -1 : 1));
  const border = totals[order[k - 1]] || 0;
  if (!shareLast) return { loserIds: order.slice(0, k), tie: false };
  const loserIds = order.filter((id) => (totals[id] || 0) <= border);
  return { loserIds, tie: loserIds.length > k };
}

function outcomeOf(mg) {
  const t = mg.globe;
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
  const t = mg.globe;
  const o = outcomeOf(mg);
  return {
    minigameScores: { ...t.totals },
    globe: {
      totals: { ...t.totals },
      hits: { ...t.hits }, // how many countries a player hit right inside
      ranked: [...o.ranked],
      topIds: [...o.topIds],
      tie: o.tie,
      allEqual: o.allEqual,
      plannedLosers: losersFor(mg.contestantIds.length),
      rounds: t.rounds.map((r) => ({ country: r.country.name, played: r.status === "done" })),
      played: t.rounds.filter((r) => r.status === "done").length,
    },
  };
}

module.exports = {
  ID,
  CONFIG,
  FOR_CATEGORY,
  TOTAL_DURATION_MS,
  ROUND_MS,
  distanceKm,
  contains,
  distanceToShapeKm,
  centerOf,
  pointsFor,
  losersFor,
  loadWorld,
  loadCatalog,
  catalogProblem,
  decideLosers,
  buildContest,
  onStart,
  onSync,
  onClientEvent,
  HELLO: "globe:hello",
  onDisplayHello,
  resolveLosers,
  resolveWinner,
  buildResults,
};
