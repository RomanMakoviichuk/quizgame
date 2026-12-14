/**
 * «Розмита картинка» (id: blur) — 3 rounds of "what is in the blurred photo?",
 * speed scoring.
 *
 * Trigger: at least one player got the quiz question wrong; every living
 * player plays (same as «Вгадай мелодію»: the bottom of the table loses lives).
 *
 * Catalogue: server/data/blurPictures.json — one entry per picture in
 * client/public/assets/minigames/blur-picture/images: the file, the right
 * answer, 5 believable wrong answers and the photo credit. An entry whose file
 * is missing, or that has fewer than 3 wrong answers, is skipped. Fewer than ROUNDS
 * usable pictures -> the game doesn't start (logged).
 *
 * Fairness / anti-cheat:
 *   - the pictures, the options of each round (same order for everybody) and
 *     the right answer are decided on the server once, in onStart;
 *   - the picture is shown by the TV only, from /blur/<random token>: the URL
 *     says nothing about it (the images folder itself isn't served at all);
 *   - phones get the options without the answer; the answer is revealed only
 *     when the round is closed;
 *   - one answer per player per round, accepted only between startAt and
 *     endAt on the server clock.
 *
 * Round: ANNOUNCE (3-2-1) -> PLAY (20 s: the TV shows the photo, very blurred,
 * the blur steps down every PLAY_MS / steps for everybody at the same time;
 * phones answer) -> RESULT (sharp photo, the answer, who got it, points).
 * Everybody answered -> results early. The TV can't load a picture -> the
 * round is replayed with a spare picture; no spare left -> the round is void.
 *
 * Points for a right answer: from MAX_POINTS (answered at once) down to
 * MIN_POINTS (answered in the last moment), linear in the time the server
 * received it, rounded to 10. Wrong / no answer = 0.
 * Lives after the last round: 4+ players -> the 3 lowest totals; 2-3 -> the lowest.
 * Everybody equal -> nobody. Ties on the border all go down together
 * (TIE_SHARE_LAST). The single best total gets the usual minigame bonus.
 *
 * Sound: the TV plays everything (see SOUNDS in BlurPictureMinigame.jsx);
 * the server only says when things happen.
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const usage = require("../content/usage");

const ID = "blur";
const IMAGE_DIR = path.join(__dirname, "..", "..", "client", "public", "assets", "minigames", "blur-picture", "images");
const IMAGE_URL_PREFIX = "/assets/minigames/blur-picture/images"; // blocked in server.js
const CATALOG_FILE = path.join(__dirname, "..", "data", "blurPictures.json");
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

const CONFIG = {
  ROUNDS: 3,
  OPTIONS: 6, // 2 x 3 buttons on a phone; fewer if a picture has fewer wrong answers (min 4)
  SPARE_PICTURES: 2, // replacements for a picture the TV can't load
  INTRO_MS: Number(process.env.BLUR_INTRO_MS) || 10000, // title + rules (+ the TV loads the pictures)
  READY_TIMEOUT_MS: 6000, // max extra wait for the TV to load the pictures
  ANNOUNCE_MS: Number(process.env.BLUR_ANNOUNCE_MS) || 3000,
  PLAY_MS: Number(process.env.BLUR_PLAY_MS) || 20000,
  RESULT_MS: Number(process.env.BLUR_RESULT_MS) || 5000,
  // blur in px (on a 1920-wide TV): the picture clears smoothly through these values
  // (evenly spread), reaching 0 = sharp when SHARP_LEFT_MS of the round are left
  BLUR_STEPS: [48, 36, 26, 18, 12, 7],
  SHARP_LEFT_MS: 5000,
  MAX_POINTS: 1000,
  MIN_POINTS: 100,
  SHOW_ON_PHONES: false, // true -> phones get the picture too (smaller screen, same blur)
  TIE_SHARE_LAST: true, // ties on the losing border all lose a life (may be more than 3)
};
const MIN_OPTIONS = 4;
const ROUND_MS = () => CONFIG.ANNOUNCE_MS + CONFIG.PLAY_MS + CONFIG.RESULT_MS;
const TOTAL_DURATION_MS =
  CONFIG.INTRO_MS + CONFIG.READY_TIMEOUT_MS + (CONFIG.ROUNDS + CONFIG.SPARE_PICTURES) * ROUND_MS() + 15000;

/** Points for a right answer received `ms` after the round started. */
function pointsAt(ms, playMs = CONFIG.PLAY_MS) {
  const f = Math.min(1, Math.max(0, ms / playMs));
  const p = CONFIG.MAX_POINTS - (CONFIG.MAX_POINTS - CONFIG.MIN_POINTS) * f;
  return Math.max(CONFIG.MIN_POINTS, Math.round(p / 10) * 10);
}
/**
 * Blur (px) `ms` after the round started — the TV computes the same thing: a smooth
 * slide through BLUR_STEPS down to 0, sharp for the last SHARP_LEFT_MS of the round.
 */
function blurAt(ms, steps = CONFIG.BLUR_STEPS, playMs = CONFIG.PLAY_MS, sharpLeftMs = CONFIG.SHARP_LEFT_MS) {
  if (ms <= 0) return steps[0];
  const clearMs = Math.max(1, playMs - sharpLeftMs);
  if (ms >= clearMs) return 0;
  const pts = [...steps, 0];
  const x = (ms / clearMs) * (pts.length - 1);
  const i = Math.floor(x);
  return pts[i] + (pts[i + 1] - pts[i]) * (x - i);
}
/** How many players lose a life for `n` players. */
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

/** Every usable picture: [{ id, file, path, answer, wrong[], credit }]. */
function loadCatalog(dir = IMAGE_DIR, catalogFile = CATALOG_FILE) {
  let items = [];
  try {
    items = JSON.parse(fs.readFileSync(catalogFile, "utf8")).items || [];
  } catch (e) {
    console.error(`[blur] cannot read ${catalogFile}: ${e.message}`);
  }
  let files = new Set();
  try {
    files = new Set(fs.readdirSync(dir).filter((f) => IMAGE_EXT.test(f)));
  } catch (e) {
    console.error(`[blur] cannot read ${dir}: ${e.message}`);
  }
  const seen = new Set();
  return items
    .map((it) => {
      if (!it || it.skip) return null;
      const file = clean(it.file);
      const answer = clean(it.answer);
      if (!file || !answer || !files.has(file) || seen.has(file)) return null;
      seen.add(file);
      // wrong answers: distinct, not the answer itself
      const used = new Set([key(answer)]);
      const wrong = [];
      for (const w of Array.isArray(it.wrong) ? it.wrong : []) {
        const k = key(w);
        if (!k || used.has(k)) continue;
        used.add(k);
        wrong.push(clean(w));
      }
      if (wrong.length < MIN_OPTIONS - 1) return null;
      const c = it.credit || {};
      return {
        id: crypto.createHash("sha1").update(file).digest("hex").slice(0, 12),
        file,
        path: path.join(dir, file),
        answer,
        wrong,
        credit: { author: clean(c.author), license: clean(c.license) },
      };
    })
    .filter(Boolean);
}

/** Is there enough to play? -> null or a message for the organiser. */
function catalogProblem(catalog) {
  if (catalog.length < CONFIG.ROUNDS) return `потрібно щонайменше ${CONFIG.ROUNDS} картинок(и), знайдено ${catalog.length}`;
  return null;
}

/** The answer + up to OPTIONS-1 of its own wrong answers, shuffled. */
function makeOptions(pic) {
  const options = shuffle([pic.answer, ...shuffle(pic.wrong).slice(0, CONFIG.OPTIONS - 1)]);
  return { options, correctIndex: options.indexOf(pic.answer) };
}

// ---------------------------------------------------------------- opaque image URLs

const imageTokens = new Map(); // token -> { path, expires }
const TOKEN_TTL_MS = 30 * 60 * 1000;
function imageUrlFor(pic) {
  const token = crypto.randomBytes(12).toString("hex");
  imageTokens.set(token, { path: pic.path, expires: Date.now() + TOKEN_TTL_MS });
  for (const [t, v] of imageTokens) if (v.expires < Date.now()) imageTokens.delete(t);
  return `/blur/${token}`;
}

/** Express handler for GET /blur/:token — sends the picture without revealing its name. */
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
    console.error(`[blur] «Розмита картинка» не запускається: ${problem} (${IMAGE_DIR})`);
    return null;
  }
  return {
    minigameId: ID,
    mode: "rounds_speed",
    roundIndex,
    contestantIds: players.map((p) => p.id),
  };
}

function roundFor(pic) {
  return { pic, ...makeOptions(pic), url: imageUrlFor(pic), status: "pending", answers: {}, announceAt: 0, startAt: 0, endAt: 0, ranking: [] };
}

function onStart(mg) {
  const catalog = loadCatalog();
  // pictures not shown before first (content/usage.js); spares are recorded only if they are shown
  const rounds = usage.draw("blur", catalog, CONFIG.ROUNDS, { idOf: (p) => p.file });
  const spares = usage.draw("blur", catalog.filter((p) => !rounds.includes(p)), CONFIG.SPARE_PICTURES, { idOf: (p) => p.file, record: false });
  mg.blur = {
    catalog,
    rounds: rounds.slice(0, CONFIG.ROUNDS).map(roundFor),
    spares: [...spares],
    index: -1,
    phase: "intro", // intro | announce | live | result | done
    introEndsAt: 0,
    displayReady: false,
    totals: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    correct: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    fastMs: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])), // summed reaction time of right answers
    seq: 0,
    outcome: null,
  };
}

// what the clients may see -------------------------------------------------

const goPayload = (mg, now) => ({
  rounds: mg.blur.rounds.length,
  introEndsAt: mg.blur.introEndsAt,
  serverNow: now,
  maxPoints: CONFIG.MAX_POINTS,
  minPoints: CONFIG.MIN_POINTS,
  playMs: CONFIG.PLAY_MS,
  losers: losersFor(mg.contestantIds.length),
});

const publicRound = (mg, i) => {
  const r = mg.blur.rounds[i];
  return {
    index: i,
    total: mg.blur.rounds.length,
    announceAt: r.announceAt,
    startAt: r.startAt,
    endAt: r.endAt,
    options: [...r.options], // no answer
    status: r.status,
  };
};
const showPayload = (mg, i, now) => {
  const r = mg.blur.rounds[i];
  return { index: i, url: r.url, startAt: r.startAt, endAt: r.endAt, steps: [...CONFIG.BLUR_STEPS], sharpLeftMs: CONFIG.SHARP_LEFT_MS, serverNow: now };
};
const progressPayload = (mg, i) => ({ index: i, answered: Object.keys(mg.blur.rounds[i]?.answers || {}).length, total: mg.contestantIds.length });

function roundResult(mg, i) {
  const r = mg.blur.rounds[i];
  const isVoid = r.status === "void";
  return {
    index: i,
    total: mg.blur.rounds.length,
    void: isVoid,
    correctIndex: isVoid ? null : r.correctIndex,
    answer: r.pic.answer,
    url: isVoid ? null : r.url,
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
    totals: { ...mg.blur.totals },
  };
}

// timeline -----------------------------------------------------------------

function onSync(mg, nowTs, ctx) {
  const t = mg.blur;
  t.introEndsAt = nowTs + CONFIG.INTRO_MS;
  ctx.emitAll("blur:go", goPayload(mg, nowTs));
  // the TV loads every picture now (the spares only if needed later)
  ctx.emitDisplay?.("blur:preload", { urls: t.rounds.map((r) => r.url) });
  ctx.setTimer(() => afterIntro(mg, ctx), CONFIG.INTRO_MS);
}

function afterIntro(mg, ctx) {
  const t = mg.blur;
  if (t.phase !== "intro") return;
  if (t.displayReady || ctx.now() >= t.introEndsAt + CONFIG.READY_TIMEOUT_MS) return startRound(mg, 0, ctx);
  ctx.setTimer(() => afterIntro(mg, ctx), 500); // wait a little for the pictures, never forever
}

function emitShow(mg, i, ctx) {
  const payload = showPayload(mg, i, ctx.now());
  if (CONFIG.SHOW_ON_PHONES) ctx.emitAll("blur:show", payload);
  else ctx.emitDisplay?.("blur:show", payload);
}

function startRound(mg, i, ctx) {
  const t = mg.blur;
  if (i >= t.rounds.length) return finishGame(mg, ctx);
  const now = ctx.now();
  const r = t.rounds[i];
  t.index = i;
  t.phase = "announce";
  r.status = "announce";
  r.announceAt = now;
  r.startAt = now + CONFIG.ANNOUNCE_MS;
  r.endAt = r.startAt + CONFIG.PLAY_MS;
  ctx.emitAll("blur:round", { ...publicRound(mg, i), serverNow: now });
  emitShow(mg, i, ctx);
  ctx.emitAll("blur:progress", progressPayload(mg, i));
  ctx.setTimer(() => {
    if (t.index !== i || r.status !== "announce") return;
    t.phase = "live";
    r.status = "live";
    ctx.setTimer(() => closeRound(mg, i, ctx), Math.max(0, r.endAt - ctx.now()));
  }, CONFIG.ANNOUNCE_MS);
}

/** Close the round: rank the right answers, add their points (once). */
function closeRound(mg, i, ctx) {
  const t = mg.blur;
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
  ctx.emitAll("blur:result", { ...roundResult(mg, i), serverNow: ctx.now(), nextAt: ctx.now() + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

function finishGame(mg, ctx) {
  mg.blur.phase = "done";
  ctx.resolveNow();
}

// events -------------------------------------------------------------------

function onClientEvent(mg, playerId, name, data, ctx) {
  const t = mg.blur;
  if (!t) return;
  const now = ctx.now();
  if (name === "blur:hello") {
    // a phone (re)opened the page: the game clock, the current round, its own answer
    ctx.emitPlayer(playerId, "blur:go", goPayload(mg, now));
    const i = t.index;
    if (i >= 0) {
      const r = t.rounds[i];
      ctx.emitPlayer(playerId, "blur:round", { ...publicRound(mg, i), serverNow: now });
      if (CONFIG.SHOW_ON_PHONES && (r.status === "announce" || r.status === "live")) ctx.emitPlayer(playerId, "blur:show", showPayload(mg, i, now));
      const a = r.answers[playerId];
      if (a) ctx.emitPlayer(playerId, "blur:ack", { index: i, choice: a.choice });
      if (r.status === "done" || r.status === "void") ctx.emitPlayer(playerId, "blur:result", { ...roundResult(mg, i), serverNow: now });
    }
    return;
  }
  if (name !== "blur:answer") return;
  const i = t.index;
  const r = t.rounds[i];
  if (!r || r.status !== "live" || now < r.startAt || now >= r.endAt) return; // not open / too late
  if (Number(data?.index) !== i) return; // an answer for another round
  if (r.answers[playerId]) return; // one answer, locked
  if (!mg.contestantIds.includes(playerId)) return;
  const choice = Number(data?.choice);
  if (!Number.isInteger(choice) || choice < 0 || choice >= r.options.length) return;
  r.answers[playerId] = { choice, at: now, seq: ++t.seq, points: pointsAt(now - r.startAt) };
  ctx.emitPlayer(playerId, "blur:ack", { index: i, choice });
  ctx.emitAll("blur:progress", progressPayload(mg, i));
  // everybody still here has answered -> results now
  const present = new Set(ctx.players().map((p) => p.id));
  const waiting = mg.contestantIds.filter((id) => present.has(id) && !r.answers[id]);
  if (waiting.length === 0) closeRound(mg, i, ctx);
}

/** A TV that reloaded mid-minigame: the clock, the pictures to load, the round now. */
function onDisplayHello(mg, send, ctx) {
  const t = mg.blur;
  if (!t || !t.introEndsAt) return;
  const now = ctx.now();
  send("blur:go", goPayload(mg, now));
  send("blur:preload", { urls: t.rounds.map((r) => r.url) });
  const i = t.index;
  if (i < 0) return;
  const r = t.rounds[i];
  send("blur:round", { ...publicRound(mg, i), serverNow: now });
  if (r.status === "announce" || r.status === "live") send("blur:show", showPayload(mg, i, now));
  send("blur:progress", progressPayload(mg, i));
  if (r.status === "done" || r.status === "void") send("blur:result", { ...roundResult(mg, i), serverNow: now });
}

/** The TV: "blur:ready" (pictures loaded) or "blur:imageFail" { index } (can't show this round). */
function onDisplayEvent(mg, name, data, ctx) {
  const t = mg.blur;
  if (!t) return;
  if (name === "blur:ready") {
    t.displayReady = true;
    return;
  }
  if (name !== "blur:imageFail") return;
  const i = Number(data?.index);
  const r = t.rounds[i];
  if (i !== t.index || !r || (r.status !== "announce" && r.status !== "live")) return;
  // nobody is punished for a broken picture: replay the round with a spare one, or void it
  const spare = t.spares.shift();
  if (spare) {
    usage.mark("blur", [spare.file], t.catalog.map((p) => p.file));
    r.status = "replaced";
    t.rounds[i] = roundFor(spare);
    ctx.emitAll("blur:retry", { index: i, message: "Картинка не завантажилась — буде інша!", serverNow: ctx.now() });
    ctx.emitDisplay?.("blur:preload", { urls: [t.rounds[i].url] });
    ctx.setTimer(() => startRound(mg, i, ctx), 1500);
    return;
  }
  r.status = "void";
  r.answers = {};
  r.ranking = [];
  t.phase = "result";
  ctx.emitAll("blur:result", { ...roundResult(mg, i), serverNow: ctx.now(), nextAt: ctx.now() + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

// ---------------------------------------------------------------- final

/** Pure: who loses a life for these totals (see the header). */
function decideLosers(ids, totals, { correct = {}, fastMs = {}, shareLast = CONFIG.TIE_SHARE_LAST } = {}) {
  const k = losersFor(ids.length);
  if (!k) return { loserIds: [], tie: false };
  const scores = ids.map((id) => totals[id] || 0);
  if (Math.min(...scores) === Math.max(...scores)) return { loserIds: [], tie: false, allEqual: true };
  // weakest first: fewer points, then fewer right answers, then slower right answers, then id
  const order = [...ids].sort(
    (a, b) => (totals[a] || 0) - (totals[b] || 0) || (correct[a] || 0) - (correct[b] || 0) || (fastMs[b] || 0) - (fastMs[a] || 0) || (a < b ? -1 : 1)
  );
  const border = totals[order[k - 1]] || 0;
  if (!shareLast) return { loserIds: order.slice(0, k), tie: false };
  const loserIds = order.filter((id) => (totals[id] || 0) <= border);
  return { loserIds, tie: loserIds.length > k };
}

function outcomeOf(mg) {
  const t = mg.blur;
  if (t.outcome) return t.outcome;
  const ids = mg.contestantIds;
  const { loserIds, tie, allEqual } = decideLosers(ids, t.totals, { correct: t.correct, fastMs: t.fastMs });
  const ranked = [...ids].sort((a, b) => t.totals[b] - t.totals[a] || t.correct[b] - t.correct[a] || t.fastMs[a] - t.fastMs[b] || (a < b ? -1 : 1));
  const best = Math.max(...ids.map((id) => t.totals[id]));
  const top = ids.filter((id) => t.totals[id] === best);
  t.outcome = {
    loserIds,
    tie: !!tie,
    allEqual: !!allEqual,
    ranked,
    winnerId: best > 0 && top.length === 1 ? top[0] : null,
    topIds: best > 0 ? top : [],
  };
  return t.outcome;
}

function resolveLosers(mg) {
  return [...outcomeOf(mg).loserIds];
}

function resolveWinner(mg) {
  return outcomeOf(mg).winnerId;
}

function buildResults(mg) {
  const t = mg.blur;
  const o = outcomeOf(mg);
  return {
    minigameScores: { ...t.totals },
    blur: {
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
  pointsAt,
  blurAt,
  losersFor,
  loadCatalog,
  catalogProblem,
  makeOptions,
  serveImage,
  decideLosers,
  buildContest,
  onStart,
  onSync,
  onClientEvent,
  HELLO: "blur:hello",
  onDisplayHello,
  onDisplayEvent,
  resolveLosers,
  resolveWinner,
  buildResults,
  ROUND_MS,
};
