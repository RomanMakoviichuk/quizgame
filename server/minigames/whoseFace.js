/**
 * «Чия це пика?» (id: faces) — 5 rounds of "who is this famous person?",
 * 4 options, speed scoring. Built like «Розмита картинка» (blurPicture.js).
 *
 * Trigger: at least one player got the quiz question wrong; every living
 * player plays (the bottom of the table loses lives, as in «Розмита картинка»).
 *
 * Catalogue: server/data/whoseFace.json — one entry per famous person: the name
 * (the answer), the group (actors, musicians, scientists…), sex and birth year.
 * The photo and its credit are filled in by server/tools/fetchFaces.js (it takes
 * the main photo of the person's Wikipedia article, only with a free licence).
 * A person whose photo file is missing is not shown — but their name can still
 * be a wrong option for somebody else.
 *
 * Wrong options: 3 people of the same group and sex, close in age (Ukrainians
 * next to Ukrainians), a bit of randomness on top; an entry's own `wrong: [...]`
 * wins. So Einstein gets Tesla / Edison / Freud, not Rihanna.
 *
 * Fairness / anti-cheat (same as «Розмита картинка»):
 *   - the photos, the options (same order for everybody) and the answer are
 *     decided on the server once, in onStart;
 *   - the photo is shown by the TV only, from /faces/<random token>: the URL says
 *     nothing about it (the images folder itself isn't served at all);
 *   - phones get the options without the answer; the answer comes only when the
 *     round is closed; one answer per player, accepted between startAt and endAt.
 *
 * Round: ANNOUNCE (3-2-1) -> PLAY (15 s: the portrait hides under tiles that
 * fall away one by one; the whole face is open for the last SHARP_LEFT_MS) ->
 * RESULT (the face, the name, who got it, points). Everybody answered -> results
 * early. The TV can't load a photo -> the round is replayed with a spare one.
 *
 * Points for a right answer: MAX_POINTS at once down to MIN_POINTS at the end,
 * linear, rounded to 10. Wrong / no answer = 0.
 * Lives after the last round: 4+ players -> the 3 lowest totals; 2-3 -> the lowest.
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const usage = require("../content/usage");

const ID = "faces";
const IMAGE_DIR = path.join(__dirname, "..", "..", "client", "public", "assets", "minigames", "whose-face", "images");
const IMAGE_URL_PREFIX = "/assets/minigames/whose-face/images"; // blocked in server.js
const CATALOG_FILE = path.join(__dirname, "..", "data", "whoseFace.json");
// where loadCatalog() looks by default (the tests point it at a temp folder)
const PATHS = { dir: IMAGE_DIR, catalog: CATALOG_FILE };
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

const CONFIG = {
  ROUNDS: Number(process.env.FACES_ROUNDS) || 5,
  OPTIONS: 4, // 4 buttons on a phone
  SPARE_PICTURES: 2, // replacements for a photo the TV can't load
  INTRO_MS: Number(process.env.FACES_INTRO_MS) || 10000, // title + rules (+ the TV loads the photos)
  READY_TIMEOUT_MS: 6000,
  ANNOUNCE_MS: Number(process.env.FACES_ANNOUNCE_MS) || 3000,
  PLAY_MS: Number(process.env.FACES_PLAY_MS) || 15000,
  RESULT_MS: Number(process.env.FACES_RESULT_MS) || 5000,
  // the portrait is hidden under COLS x ROWS tiles; OPEN_AT_START are off at once,
  // the rest fall away evenly, the last one SHARP_LEFT_MS before the end.
  // REVEAL "photo" shows the whole face at once (a pure "who is it" race).
  REVEAL: process.env.FACES_REVEAL || "tiles",
  COLS: 5,
  ROWS: 6,
  OPEN_AT_START: 3,
  SHARP_LEFT_MS: 4000,
  MAX_POINTS: 1000,
  MIN_POINTS: 100,
  SHOW_ON_PHONES: false, // true -> phones get the photo too
  TIE_SHARE_LAST: true,
};
const ROUND_MS = () => CONFIG.ANNOUNCE_MS + CONFIG.PLAY_MS + CONFIG.RESULT_MS;
const TOTAL_DURATION_MS =
  CONFIG.INTRO_MS + CONFIG.READY_TIMEOUT_MS + (CONFIG.ROUNDS + CONFIG.SPARE_PICTURES) * ROUND_MS() + 15000;

/** Points for a right answer received `ms` after the round started. */
function pointsAt(ms, playMs = CONFIG.PLAY_MS) {
  const f = Math.min(1, Math.max(0, ms / playMs));
  const p = CONFIG.MAX_POINTS - (CONFIG.MAX_POINTS - CONFIG.MIN_POINTS) * f;
  return Math.max(CONFIG.MIN_POINTS, Math.round(p / 10) * 10);
}
/** How many tiles are off `ms` after the round started (the TV computes the same). */
function tilesOpenAt(ms, { cols = CONFIG.COLS, rows = CONFIG.ROWS, openAtStart = CONFIG.OPEN_AT_START, playMs = CONFIG.PLAY_MS, sharpLeftMs = CONFIG.SHARP_LEFT_MS } = {}) {
  const n = cols * rows;
  if (ms <= 0) return openAtStart;
  const clearMs = Math.max(1, playMs - sharpLeftMs);
  if (ms >= clearMs) return n;
  return Math.min(n, openAtStart + Math.floor((ms / clearMs) * (n - openAtStart)));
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
const key = (s) => clean(s).toLocaleLowerCase("uk").replace(/[^\p{L}\p{N}]+/gu, "");

function readItems(catalogFile = PATHS.catalog) {
  try {
    return JSON.parse(fs.readFileSync(catalogFile, "utf8")).items || [];
  } catch (e) {
    console.error(`[faces] cannot read ${catalogFile}: ${e.message}`);
    return [];
  }
}

/**
 * Every person with a photo: [{ id, file, path, answer, group, sex, born, ua, wrong[], credit, focus, zoom }].
 * `pool` (everybody with a name, photo or not) is where wrong options come from.
 */
function loadCatalog(dir = PATHS.dir, catalogFile = PATHS.catalog) {
  const items = readItems(catalogFile);
  let files = new Set();
  try {
    files = new Set(fs.readdirSync(dir).filter((f) => IMAGE_EXT.test(f)));
  } catch (e) {
    if (e.code !== "ENOENT") console.error(`[faces] cannot read ${dir}: ${e.message}`);
  }
  const seenFile = new Set();
  const seenName = new Set();
  const pool = [];
  for (const it of items) {
    const name = clean(it?.name);
    if (!name || seenName.has(key(name))) continue;
    seenName.add(key(name));
    pool.push({ name, group: clean(it.group), sex: clean(it.sex), born: Number(it.born) || 0, ua: !!it.ua });
  }
  const pics = items
    .map((it) => {
      if (!it || it.skip) return null;
      const file = clean(it.file);
      const answer = clean(it.name);
      if (!file || !answer || !files.has(file) || seenFile.has(file)) return null;
      seenFile.add(file);
      const used = new Set([key(answer)]);
      const wrong = [];
      for (const w of Array.isArray(it.wrong) ? it.wrong : []) {
        const k = key(w);
        if (!k || used.has(k)) continue;
        used.add(k);
        wrong.push(clean(w));
      }
      const c = it.credit || {};
      return {
        id: clean(it.id) || crypto.createHash("sha1").update(file).digest("hex").slice(0, 12),
        file,
        path: path.join(dir, file),
        answer,
        group: clean(it.group),
        sex: clean(it.sex),
        born: Number(it.born) || 0,
        ua: !!it.ua,
        wrong,
        zoom: Math.min(3, Math.max(1, Number(it.zoom) || 1)), // a closer crop around `focus` (small face, a name tag in the photo)
        focus: /^\d{1,3}% \d{1,3}%$/.test(clean(it.focus)) ? clean(it.focus) : null,
        credit: { author: clean(c.author), license: clean(c.license) },
      };
    })
    .filter(Boolean);
  // a person needs CONFIG.OPTIONS - 1 believable wrong options
  const usable = pics.filter((p) => wrongFor(p, pool).length >= CONFIG.OPTIONS - 1);
  usable.pool = pool;
  return usable;
}

/**
 * Wrong options for a person, best first: their own `wrong` list, then people of
 * the same group and sex — closest in age, Ukrainians next to Ukrainians — with a
 * little randomness so the same face doesn't always get the same three names.
 */
function wrongFor(pic, pool, rand = Math.random) {
  const out = [...pic.wrong];
  const used = new Set([key(pic.answer), ...out.map(key)]);
  const scored = pool
    .filter((p) => p.group === pic.group && p.sex === pic.sex && !used.has(key(p.name)))
    .map((p) => ({
      name: p.name,
      score: (pic.born && p.born ? Math.abs(pic.born - p.born) / 25 : 1) + (p.ua === pic.ua ? 0 : 0.8) + rand() * 1.2,
    }))
    .sort((a, b) => a.score - b.score);
  for (const s of scored) {
    if (used.has(key(s.name))) continue;
    used.add(key(s.name));
    out.push(s.name);
  }
  return out;
}

function catalogProblem(catalog) {
  if (catalog.length < CONFIG.ROUNDS) {
    return `потрібно щонайменше ${CONFIG.ROUNDS} фото, знайдено ${catalog.length} (запусти: cd server && node tools/fetchFaces.js)`;
  }
  return null;
}

/** The answer + OPTIONS-1 believable wrong names, shuffled. */
function makeOptions(pic, pool = []) {
  const wrong = wrongFor(pic, pool).slice(0, CONFIG.OPTIONS - 1);
  const options = shuffle([pic.answer, ...wrong]);
  return { options, correctIndex: options.indexOf(pic.answer) };
}

// ---------------------------------------------------------------- opaque image URLs

const imageTokens = new Map(); // token -> { path, expires }
const TOKEN_TTL_MS = 30 * 60 * 1000;
function imageUrlFor(pic) {
  const token = crypto.randomBytes(12).toString("hex");
  imageTokens.set(token, { path: pic.path, expires: Date.now() + TOKEN_TTL_MS });
  for (const [t, v] of imageTokens) if (v.expires < Date.now()) imageTokens.delete(t);
  return `/faces/${token}`;
}

/** Express handler for GET /faces/:token — sends the photo without revealing whose it is. */
function serveImage(req, res) {
  const entry = imageTokens.get(String(req.params.token || ""));
  if (!entry || entry.expires < Date.now()) return res.sendStatus(404);
  const ext = (entry.path.match(/\.(\w+)$/) || [])[1]?.toLowerCase();
  res.set("Cache-Control", "no-store");
  res.type(MIME[ext] || "application/octet-stream");
  res.sendFile(entry.path, { dotfiles: "allow" }, (err) => {
    if (err && !res.headersSent) res.sendStatus(404);
  });
}

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex }) {
  if (players.length < 2) return null;
  const anyWrong = players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex));
  if (!anyWrong) return null;
  const problem = catalogProblem(loadCatalog());
  if (problem) {
    console.error(`[faces] «Чия це пика?» не запускається: ${problem}`);
    return null;
  }
  return { minigameId: ID, mode: "rounds_speed", roundIndex, contestantIds: players.map((p) => p.id) };
}

function roundFor(pic, pool) {
  return {
    pic,
    ...makeOptions(pic, pool),
    url: imageUrlFor(pic),
    seed: crypto.randomInt(1, 2 ** 31 - 1), // the order the tiles fall in (the TV draws it)
    status: "pending",
    answers: {},
    announceAt: 0,
    startAt: 0,
    endAt: 0,
    ranking: [],
  };
}

/** Rounds: different groups where possible (not three actors in a row). */
function pickVaried(list, n) {
  const out = [];
  const groups = new Set();
  for (const p of list) if (out.length < n && !groups.has(p.group)) (out.push(p), groups.add(p.group));
  for (const p of list) if (out.length < n && !out.includes(p)) out.push(p);
  return out;
}

function onStart(mg) {
  const catalog = loadCatalog();
  const pool = catalog.pool || [];
  // people not shown before first (content/usage.js), enough of them to find a different group for every round; spares are recorded only if they are shown
  const fresh = usage.draw("faces", catalog, CONFIG.ROUNDS * 12, { idOf: (p) => p.file, record: false });
  const rounds = pickVaried(fresh, CONFIG.ROUNDS);
  usage.mark("faces", rounds.map((p) => p.file), catalog.map((p) => p.file));
  const spares = usage.draw("faces", catalog.filter((p) => !rounds.includes(p)), CONFIG.SPARE_PICTURES, { idOf: (p) => p.file, record: false });
  mg.faces = {
    catalog,
    pool,
    rounds: rounds.map((p) => roundFor(p, pool)),
    spares: [...spares],
    index: -1,
    phase: "intro", // intro | announce | live | result | done
    introEndsAt: 0,
    displayReady: false,
    totals: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    correct: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    fastMs: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    seq: 0,
    outcome: null,
  };
}

// what the clients may see -------------------------------------------------

const goPayload = (mg, now) => ({
  rounds: mg.faces.rounds.length,
  introEndsAt: mg.faces.introEndsAt,
  serverNow: now,
  maxPoints: CONFIG.MAX_POINTS,
  minPoints: CONFIG.MIN_POINTS,
  playMs: CONFIG.PLAY_MS,
  options: CONFIG.OPTIONS,
  losers: losersFor(mg.contestantIds.length),
});

const publicRound = (mg, i) => {
  const r = mg.faces.rounds[i];
  return { index: i, total: mg.faces.rounds.length, announceAt: r.announceAt, startAt: r.startAt, endAt: r.endAt, options: [...r.options], status: r.status };
};
const showPayload = (mg, i, now) => {
  const r = mg.faces.rounds[i];
  return {
    index: i,
    url: r.url,
    startAt: r.startAt,
    endAt: r.endAt,
    focus: r.pic.focus,
    zoom: r.pic.zoom,
    reveal: { mode: CONFIG.REVEAL, cols: CONFIG.COLS, rows: CONFIG.ROWS, openAtStart: CONFIG.OPEN_AT_START, sharpLeftMs: CONFIG.SHARP_LEFT_MS, seed: r.seed },
    serverNow: now,
  };
};
const progressPayload = (mg, i) => ({ index: i, answered: Object.keys(mg.faces.rounds[i]?.answers || {}).length, total: mg.contestantIds.length });

function roundResult(mg, i) {
  const r = mg.faces.rounds[i];
  const isVoid = r.status === "void";
  return {
    index: i,
    total: mg.faces.rounds.length,
    void: isVoid,
    correctIndex: isVoid ? null : r.correctIndex,
    answer: r.pic.answer,
    url: isVoid ? null : r.url,
    focus: r.pic.focus,
    zoom: r.pic.zoom,
    credit: { ...r.pic.credit },
    players: mg.contestantIds.map((id) => {
      const a = r.answers[id];
      const rank = r.ranking.indexOf(id);
      return {
        id,
        choice: a ? a.choice : null,
        correct: !!a && a.choice === r.correctIndex,
        rank: rank >= 0 ? rank + 1 : null,
        points: rank >= 0 ? a.points : 0,
        ms: a ? a.at - r.startAt : null,
      };
    }),
    totals: { ...mg.faces.totals },
  };
}

// timeline -----------------------------------------------------------------

function onSync(mg, nowTs, ctx) {
  const t = mg.faces;
  t.introEndsAt = nowTs + CONFIG.INTRO_MS;
  ctx.emitAll("faces:go", goPayload(mg, nowTs));
  ctx.emitDisplay?.("faces:preload", { urls: t.rounds.map((r) => r.url) });
  ctx.setTimer(() => afterIntro(mg, ctx), CONFIG.INTRO_MS);
}

function afterIntro(mg, ctx) {
  const t = mg.faces;
  if (t.phase !== "intro") return;
  if (t.displayReady || ctx.now() >= t.introEndsAt + CONFIG.READY_TIMEOUT_MS) return startRound(mg, 0, ctx);
  ctx.setTimer(() => afterIntro(mg, ctx), 500);
}

function emitShow(mg, i, ctx) {
  const payload = showPayload(mg, i, ctx.now());
  if (CONFIG.SHOW_ON_PHONES) ctx.emitAll("faces:show", payload);
  else ctx.emitDisplay?.("faces:show", payload);
}

function startRound(mg, i, ctx) {
  const t = mg.faces;
  if (i >= t.rounds.length) return finishGame(mg, ctx);
  const now = ctx.now();
  const r = t.rounds[i];
  t.index = i;
  t.phase = "announce";
  r.status = "announce";
  r.announceAt = now;
  r.startAt = now + CONFIG.ANNOUNCE_MS;
  r.endAt = r.startAt + CONFIG.PLAY_MS;
  ctx.emitAll("faces:round", { ...publicRound(mg, i), serverNow: now });
  emitShow(mg, i, ctx);
  ctx.emitAll("faces:progress", progressPayload(mg, i));
  ctx.setTimer(() => {
    if (t.index !== i || r.status !== "announce") return;
    t.phase = "live";
    r.status = "live";
    ctx.setTimer(() => closeRound(mg, i, ctx), Math.max(0, r.endAt - ctx.now()));
  }, CONFIG.ANNOUNCE_MS);
}

function closeRound(mg, i, ctx) {
  const t = mg.faces;
  const r = t.rounds[i];
  if (!r || (r.status !== "live" && r.status !== "announce")) return;
  r.status = "done";
  t.phase = "result";
  r.ranking = Object.entries(r.answers)
    .filter(([, a]) => a.choice === r.correctIndex)
    .sort(([, a], [, b]) => a.at - b.at || a.seq - b.seq)
    .map(([id]) => id);
  for (const id of r.ranking) {
    const a = r.answers[id];
    t.totals[id] += a.points;
    t.correct[id] += 1;
    t.fastMs[id] += a.at - r.startAt;
  }
  ctx.emitAll("faces:result", { ...roundResult(mg, i), serverNow: ctx.now(), nextAt: ctx.now() + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

function finishGame(mg, ctx) {
  mg.faces.phase = "done";
  ctx.resolveNow();
}

// events -------------------------------------------------------------------

function onClientEvent(mg, playerId, name, data, ctx) {
  const t = mg.faces;
  if (!t) return;
  const now = ctx.now();
  if (name === "faces:hello") {
    ctx.emitPlayer(playerId, "faces:go", goPayload(mg, now));
    const i = t.index;
    if (i >= 0) {
      const r = t.rounds[i];
      ctx.emitPlayer(playerId, "faces:round", { ...publicRound(mg, i), serverNow: now });
      if (CONFIG.SHOW_ON_PHONES && (r.status === "announce" || r.status === "live")) ctx.emitPlayer(playerId, "faces:show", showPayload(mg, i, now));
      const a = r.answers[playerId];
      if (a) ctx.emitPlayer(playerId, "faces:ack", { index: i, choice: a.choice });
      if (r.status === "done" || r.status === "void") ctx.emitPlayer(playerId, "faces:result", { ...roundResult(mg, i), serverNow: now });
    }
    return;
  }
  if (name !== "faces:answer") return;
  const i = t.index;
  const r = t.rounds[i];
  if (!r || r.status !== "live" || now < r.startAt || now >= r.endAt) return;
  if (Number(data?.index) !== i) return;
  if (r.answers[playerId]) return;
  if (!mg.contestantIds.includes(playerId)) return;
  const choice = Number(data?.choice);
  if (!Number.isInteger(choice) || choice < 0 || choice >= r.options.length) return;
  r.answers[playerId] = { choice, at: now, seq: ++t.seq, points: pointsAt(now - r.startAt) };
  ctx.emitPlayer(playerId, "faces:ack", { index: i, choice });
  ctx.emitAll("faces:progress", progressPayload(mg, i));
  const present = new Set(ctx.players().map((p) => p.id));
  const waiting = mg.contestantIds.filter((id) => present.has(id) && !r.answers[id]);
  if (waiting.length === 0) closeRound(mg, i, ctx);
}

function onDisplayHello(mg, send, ctx) {
  const t = mg.faces;
  if (!t || !t.introEndsAt) return;
  const now = ctx.now();
  send("faces:go", goPayload(mg, now));
  send("faces:preload", { urls: t.rounds.map((r) => r.url) });
  const i = t.index;
  if (i < 0) return;
  const r = t.rounds[i];
  send("faces:round", { ...publicRound(mg, i), serverNow: now });
  if (r.status === "announce" || r.status === "live") send("faces:show", showPayload(mg, i, now));
  send("faces:progress", progressPayload(mg, i));
  if (r.status === "done" || r.status === "void") send("faces:result", { ...roundResult(mg, i), serverNow: now });
}

/** The TV: "faces:ready" (photos loaded) or "faces:imageFail" { index }. */
function onDisplayEvent(mg, name, data, ctx) {
  const t = mg.faces;
  if (!t) return;
  if (name === "faces:ready") {
    t.displayReady = true;
    return;
  }
  if (name !== "faces:imageFail") return;
  const i = Number(data?.index);
  const r = t.rounds[i];
  if (i !== t.index || !r || (r.status !== "announce" && r.status !== "live")) return;
  const spare = t.spares.shift();
  if (spare) {
    usage.mark("faces", [spare.file], t.catalog.map((p) => p.file));
    r.status = "replaced";
    t.rounds[i] = roundFor(spare, t.pool);
    ctx.emitAll("faces:retry", { index: i, message: "Фото не завантажилось — буде інша зірка!", serverNow: ctx.now() });
    ctx.emitDisplay?.("faces:preload", { urls: [t.rounds[i].url] });
    ctx.setTimer(() => startRound(mg, i, ctx), 1500);
    return;
  }
  r.status = "void";
  r.answers = {};
  r.ranking = [];
  t.phase = "result";
  ctx.emitAll("faces:result", { ...roundResult(mg, i), serverNow: ctx.now(), nextAt: ctx.now() + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

// ---------------------------------------------------------------- final

function decideLosers(ids, totals, { correct = {}, fastMs = {}, shareLast = CONFIG.TIE_SHARE_LAST } = {}) {
  const k = losersFor(ids.length);
  if (!k) return { loserIds: [], tie: false };
  const scores = ids.map((id) => totals[id] || 0);
  if (Math.min(...scores) === Math.max(...scores)) return { loserIds: [], tie: false, allEqual: true };
  const order = [...ids].sort(
    (a, b) => (totals[a] || 0) - (totals[b] || 0) || (correct[a] || 0) - (correct[b] || 0) || (fastMs[b] || 0) - (fastMs[a] || 0) || (a < b ? -1 : 1)
  );
  const border = totals[order[k - 1]] || 0;
  if (!shareLast) return { loserIds: order.slice(0, k), tie: false };
  const loserIds = order.filter((id) => (totals[id] || 0) <= border);
  return { loserIds, tie: loserIds.length > k };
}

function outcomeOf(mg) {
  const t = mg.faces;
  if (t.outcome) return t.outcome;
  const ids = mg.contestantIds;
  const { loserIds, tie, allEqual } = decideLosers(ids, t.totals, { correct: t.correct, fastMs: t.fastMs });
  const ranked = [...ids].sort((a, b) => t.totals[b] - t.totals[a] || t.correct[b] - t.correct[a] || t.fastMs[a] - t.fastMs[b] || (a < b ? -1 : 1));
  const best = Math.max(...ids.map((id) => t.totals[id]));
  const top = ids.filter((id) => t.totals[id] === best);
  t.outcome = { loserIds, tie: !!tie, allEqual: !!allEqual, ranked, winnerId: best > 0 && top.length === 1 ? top[0] : null, topIds: best > 0 ? top : [] };
  return t.outcome;
}

const resolveLosers = (mg) => [...outcomeOf(mg).loserIds];
const resolveWinner = (mg) => outcomeOf(mg).winnerId;

function buildResults(mg) {
  const t = mg.faces;
  const o = outcomeOf(mg);
  return {
    minigameScores: { ...t.totals },
    faces: {
      totals: { ...t.totals },
      correct: { ...t.correct },
      ranked: [...o.ranked],
      topIds: [...o.topIds],
      tie: o.tie,
      allEqual: o.allEqual,
      plannedLosers: losersFor(mg.contestantIds.length),
      rounds: t.rounds.map((r) => ({ answer: r.pic.answer, void: r.status === "void", played: r.status === "done" })),
    },
  };
}

module.exports = {
  ID,
  CONFIG,
  TOTAL_DURATION_MS,
  IMAGE_URL_PREFIX,
  IMAGE_DIR,
  CATALOG_FILE,
  PATHS,
  pointsAt,
  tilesOpenAt,
  losersFor,
  loadCatalog,
  wrongFor,
  catalogProblem,
  makeOptions,
  serveImage,
  decideLosers,
  buildContest,
  onStart,
  onSync,
  onClientEvent,
  HELLO: "faces:hello",
  onDisplayHello,
  onDisplayEvent,
  resolveLosers,
  resolveWinner,
  buildResults,
  ROUND_MS,
};
