/**
 * «Translate or Die» (id: translate) — a translation sprint in 3 rounds, each
 * harder than the one before: round 1 easy words, round 2 tricky words and
 * false friends, round 3 phrasal verbs and idioms.
 *
 * Everybody plays at their own pace on the phone: an English word (or a phrasal
 * verb / idiom) and 4 Ukrainian options — the right one and three traps (false
 * friends like magazine ≠ «магазин», look-alikes, near meanings), so a blind
 * tap is a bad bet: 1 in 4 right at +1, 3 in 4 wrong at −1.
 *   right  +1; from STREAK_AT right in a row on, every right answer gives +2
 *   wrong  −1, the streak is gone
 *   skip   0, the streak stays, but the next word comes only after SKIP_MS
 * The TV shows the race: everybody's score, streaks and the last hits/misses.
 *
 * Rounds: ROUND_LEVELS (easy -> medium -> hard), PLAY_MS each. The points add
 * up over the rounds; the streak starts again with every round. Between the
 * rounds the TV and the phones show the round's result for BREAK_MS, then the
 * next level is announced with a 3-2-1.
 *
 * Losers: as in colorTrap — the fewest points lose a life (1 of 2–3 players,
 * 3 of 4+), ties at the border share it, more mistakes lose a tie first.
 *
 * Words: server/data/translateWords.json (read fresh every game; edit freely).
 * Server-authoritative: the deck, the answers, the points and the clock — the
 * phone never learns which option is right before it answers.
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const usage = require("../content/usage");

const ID = "translate";
const WORDS_FILE = path.join(__dirname, "..", "data", "translateWords.json");

const LEVELS = [
  { id: "easy", name: "Легкий", untilRound: 3 },
  { id: "medium", name: "Середній", untilRound: 6 },
  { id: "hard", name: "Важкий", untilRound: Infinity },
];

const CONFIG = {
  INTRO_MS: Number(process.env.TRANSLATE_INTRO_MS) || 12000,
  COUNTDOWN_MS: Number(process.env.TRANSLATE_COUNTDOWN_MS) || 3500,
  PLAY_MS: Number(process.env.TRANSLATE_PLAY_MS) || 30000, // one round, the same 30 s as «Правда / Брехня»
  ROUND_LEVELS: ["easy", "medium", "hard"], // every round harder than the one before
  BREAK_MS: Number(process.env.TRANSLATE_BREAK_MS) || 5000, // the round's result
  NEXT_COUNTDOWN_MS: Number(process.env.TRANSLATE_NEXT_COUNTDOWN_MS) || 4500, // the next level, 3-2-1
  END_MS: Number(process.env.TRANSLATE_END_MS) || 3000, // «Час!» on the TV before the final scene
  RIGHT: 1,
  STREAK_AT: 5, // after this many right in a row every right answer gives STREAK_POINTS
  STREAK_POINTS: 2,
  WRONG: 1,
  SKIP_MS: 1000,
  DECK_SIZE: 40,
  RAMP_AFTER: 10, // «Змішаний»: after this many words the level goes one up
  TIE_SHARE_LAST: true,
};
const ROUNDS = CONFIG.ROUND_LEVELS.length;
const TOTAL_DURATION_MS =
  CONFIG.INTRO_MS + CONFIG.COUNTDOWN_MS + ROUNDS * CONFIG.PLAY_MS + (ROUNDS - 1) * (CONFIG.BREAK_MS + CONFIG.NEXT_COUNTDOWN_MS) + CONFIG.END_MS + 15000;

const losersFor = (n) => (n >= 4 ? 3 : n >= 2 ? 1 : 0);
const pointsFor = (streak) => (streak >= CONFIG.STREAK_AT ? CONFIG.STREAK_POINTS : CONFIG.RIGHT);

const rand = (n) => crypto.randomInt(0, n);
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The game's difficulty sets the level; "mixed" (or none) climbs with the quiz round (1-based). */
const levelFor = (roundIndex, difficulty) =>
  LEVELS.find((l) => l.id === difficulty) || LEVELS.find((l) => (Number(roundIndex) || 1) <= l.untilRound) || LEVELS[LEVELS.length - 1];
const nextLevel = (level) => LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(level) + 1)];

// ---------------------------------------------------------------- words

/** { easy: [{en, uk, traps}], medium: [...], hard: [...] } — broken entries are left out. */
function loadWords(file = WORDS_FILE) {
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    console.error(`[translate] cannot read ${file}: ${e.message}`);
  }
  const out = {};
  for (const { id } of LEVELS) {
    out[id] = (Array.isArray(raw[id]) ? raw[id] : [])
      .filter((w) => w && typeof w.en === "string" && w.en.trim() && typeof w.uk === "string" && w.uk.trim())
      .map((w) => ({
        en: w.en.trim(),
        uk: w.uk.trim(),
        traps: [...new Set((Array.isArray(w.traps) ? w.traps : []).map((t) => String(t).trim()).filter((t) => t && t !== w.uk.trim()))],
      }));
  }
  return out;
}

/** A card: the word and 4 shuffled options; traps first, missing ones filled from other words of the level. */
function makeCard(word, pool, levelId) {
  const opts = word.traps.slice(0, 3);
  for (const other of shuffle(pool)) {
    if (opts.length >= 3) break;
    if (other.uk !== word.uk && !opts.includes(other.uk)) opts.push(other.uk);
  }
  const options = shuffle([word.uk, ...opts]);
  return { en: word.en, options, answer: options.indexOf(word.uk), level: levelId };
}

/** The shared deck: words not played in earlier games first; «Змішаний» moves a level up after RAMP_AFTER. */
function makeDeck(level, { ramp = false, words = loadWords(), size = CONFIG.DECK_SIZE, record = true } = {}) {
  const parts = ramp && nextLevel(level) !== level ? [[level, CONFIG.RAMP_AFTER], [nextLevel(level), size - CONFIG.RAMP_AFTER]] : [[level, size]];
  const deck = [];
  for (const [lvl, n] of parts) {
    let pool = words[lvl.id] || [];
    if (!pool.length) pool = LEVELS.flatMap((l) => words[l.id] || []); // an empty level borrows from the others
    if (!pool.length) continue;
    const picked = usage.draw(`translate:${lvl.id}`, pool, Math.min(n, pool.length), { idOf: (w) => w.en, record });
    for (let i = 0; i < n; i++) deck.push(makeCard(picked[i % picked.length], pool, lvl.id));
  }
  return deck;
}

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex, difficulty }) {
  if (players.length < 2) return null;
  const anyWrong = players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex));
  if (!anyWrong) return null;
  return { minigameId: ID, mode: "sprint", roundIndex, difficulty, contestantIds: players.map((p) => p.id) };
}

const blank = () => ({ cursor: 0, streak: 0, best: 0, pts: 0, roundPts: 0, right: 0, wrong: 0, skipped: 0, pausedUntil: 0 });
const levelById = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];

function onStart(mg) {
  const words = loadWords();
  const rounds = CONFIG.ROUND_LEVELS.map((id) => {
    const level = levelById(id);
    return { level, deck: makeDeck(level, { words }), pts: {} };
  });
  mg.tr = {
    rounds,
    index: 0,
    level: rounds[0].level,
    deck: rounds[0].deck,
    phase: "intro", // intro -> live -> break -> countdown -> live ... -> done
    nextAt: 0,
    introEndsAt: 0,
    startAt: 0,
    endAt: 0,
    seq: 0,
    last: null,
    outcome: null,
    players: Object.fromEntries(mg.contestantIds.map((id) => [id, blank()])),
  };
}

// what the clients may see -------------------------------------------------

const goPayload = (mg, now) => {
  const t = mg.tr;
  return {
    phase: t.phase,
    introEndsAt: t.introEndsAt,
    startAt: t.startAt,
    endAt: t.endAt,
    serverNow: now,
    playMs: CONFIG.PLAY_MS,
    round: t.index,
    rounds: t.rounds.length,
    levels: t.rounds.map((r) => r.level.id),
    level: t.level.id,
    levelName: t.level.name,
    nextAt: t.nextAt,
    roundPts: t.phase === "break" || t.phase === "done" ? { ...t.rounds[t.index].pts } : null,
    streakAt: CONFIG.STREAK_AT,
    streakPoints: CONFIG.STREAK_POINTS,
    skipMs: CONFIG.SKIP_MS,
    losers: losersFor(mg.contestantIds.length),
  };
};

function cardFor(mg, id, now, prev) {
  const t = mg.tr;
  const st = t.players[id];
  const c = t.deck.length ? t.deck[st.cursor % t.deck.length] : null;
  return {
    seq: st.cursor,
    card: c && t.phase === "live" ? { en: c.en, options: c.options, level: c.level } : null,
    pts: st.pts,
    streak: st.streak,
    worth: pointsFor(st.streak),
    pausedUntil: st.pausedUntil,
    serverNow: now,
    ...(prev ? { prev } : {}),
  };
}

function boardPayload(mg, now) {
  const t = mg.tr;
  return {
    serverNow: now,
    last: t.last,
    players: Object.fromEntries(
      mg.contestantIds.map((id) => {
        const st = t.players[id];
        return [id, { pts: st.pts, roundPts: st.roundPts, streak: st.streak, right: st.right, wrong: st.wrong, skipped: st.skipped }];
      })
    ),
  };
}

// timeline -----------------------------------------------------------------

function onSync(mg, nowTs, ctx) {
  const t = mg.tr;
  t.introEndsAt = nowTs + CONFIG.INTRO_MS;
  t.startAt = t.introEndsAt + CONFIG.COUNTDOWN_MS;
  t.endAt = t.startAt + CONFIG.PLAY_MS;
  ctx.emitAll("tr:go", goPayload(mg, nowTs));
  ctx.emitAll("tr:board", boardPayload(mg, nowTs));
  ctx.setTimer(() => goLive(mg, ctx), t.startAt - nowTs);
}

function goLive(mg, ctx) {
  const t = mg.tr;
  if (t.phase !== "intro" && t.phase !== "countdown") return;
  const now = ctx.now();
  t.phase = "live";
  t.endAt = now + CONFIG.PLAY_MS;
  ctx.emitAll("tr:go", goPayload(mg, now));
  for (const id of mg.contestantIds) ctx.emitPlayer(id, "tr:card", cardFor(mg, id, now));
  ctx.setTimer(() => close(mg, ctx), CONFIG.PLAY_MS);
}

function close(mg, ctx) {
  const t = mg.tr;
  if (t.phase !== "live") return;
  const now = ctx.now();
  t.rounds[t.index].pts = Object.fromEntries(mg.contestantIds.map((id) => [id, t.players[id].roundPts]));
  const last = t.index >= t.rounds.length - 1;
  t.phase = last ? "done" : "break";
  t.nextAt = last ? 0 : now + CONFIG.BREAK_MS;
  ctx.emitAll("tr:go", goPayload(mg, now));
  ctx.emitAll("tr:board", boardPayload(mg, now));
  if (last) ctx.setTimer(() => ctx.resolveNow(), CONFIG.END_MS);
  else ctx.setTimer(() => nextRound(mg, ctx), CONFIG.BREAK_MS);
}

/** The next, harder round: a fresh deck, everybody from its first word, the streak from 0. */
function nextRound(mg, ctx) {
  const t = mg.tr;
  if (t.phase !== "break") return;
  const now = ctx.now();
  t.index += 1;
  const r = t.rounds[t.index];
  t.level = r.level;
  t.deck = r.deck;
  for (const id of mg.contestantIds) Object.assign(t.players[id], { cursor: 0, streak: 0, roundPts: 0, pausedUntil: 0 });
  t.phase = "countdown";
  t.nextAt = 0;
  t.startAt = now + CONFIG.NEXT_COUNTDOWN_MS;
  t.endAt = t.startAt + CONFIG.PLAY_MS;
  ctx.emitAll("tr:go", goPayload(mg, now));
  ctx.emitAll("tr:board", boardPayload(mg, now));
  ctx.setTimer(() => goLive(mg, ctx), CONFIG.NEXT_COUNTDOWN_MS);
}

// events -------------------------------------------------------------------

function sendState(mg, send, playerId, now) {
  const t = mg.tr;
  send("tr:go", goPayload(mg, now));
  send("tr:board", boardPayload(mg, now));
  if (playerId && t.players[playerId] && t.phase === "live") send("tr:card", cardFor(mg, playerId, now));
}

/** One move on the player's current card: an option index, or null = skip. */
function answer(mg, playerId, option, now) {
  const t = mg.tr;
  const st = t.players[playerId];
  const card = t.deck[st.cursor % t.deck.length];
  let prev;
  if (option == null) {
    st.skipped += 1;
    st.pausedUntil = now + CONFIG.SKIP_MS;
    prev = { kind: "skip", ok: null, delta: 0, en: card.en, answer: card.answer, right: card.options[card.answer] };
  } else if (option === card.answer) {
    const delta = pointsFor(st.streak);
    st.streak += 1;
    st.right += 1;
    st.pts += delta;
    st.roundPts += delta;
    prev = { kind: "right", ok: true, delta, en: card.en, answer: card.answer, picked: option };
  } else {
    st.streak = 0;
    st.wrong += 1;
    st.pts -= CONFIG.WRONG;
    st.roundPts -= CONFIG.WRONG;
    prev = { kind: "wrong", ok: false, delta: -CONFIG.WRONG, en: card.en, answer: card.answer, picked: option, right: card.options[card.answer] };
  }
  st.best = Math.max(st.best, st.streak);
  st.cursor += 1;
  t.last = { id: playerId, kind: prev.kind, delta: prev.delta, streak: st.streak, seq: ++t.seq };
  return prev;
}

function onClientEvent(mg, playerId, name, data, ctx) {
  const t = mg.tr;
  if (!t) return;
  const now = ctx.now();
  if (name === "tr:hello") {
    sendState(mg, (ev, d) => ctx.emitPlayer(playerId, ev, d), playerId, now);
    return;
  }
  const st = t.players[playerId];
  if (!st || t.phase !== "live" || now >= t.endAt || !t.deck.length) return;
  if (name !== "tr:pick" && name !== "tr:skip") return;
  if (Number(data?.seq) !== st.cursor) return; // stale / double tap
  if (now < st.pausedUntil) return;
  let option = null;
  if (name === "tr:pick") {
    option = Number(data?.option);
    if (!Number.isInteger(option) || option < 0 || option > 3) return;
  }
  const prev = answer(mg, playerId, option, now);
  ctx.emitPlayer(playerId, "tr:card", cardFor(mg, playerId, now, prev));
  ctx.emitAll("tr:board", boardPayload(mg, now));
}

function onDisplayHello(mg, send, ctx) {
  if (!mg.tr || !mg.tr.introEndsAt) return;
  sendState(mg, send, null, ctx.now());
}

// ---------------------------------------------------------------- final

function decideLosers(ids, totals, { wrong = {}, shareLast = CONFIG.TIE_SHARE_LAST } = {}) {
  const k = losersFor(ids.length);
  if (!k) return { loserIds: [], tie: false };
  const scores = ids.map((id) => totals[id] || 0);
  if (Math.min(...scores) === Math.max(...scores)) return { loserIds: [], tie: false, allEqual: true };
  const order = [...ids].sort((a, b) => (totals[a] || 0) - (totals[b] || 0) || (wrong[b] || 0) - (wrong[a] || 0) || (a < b ? -1 : 1));
  const border = totals[order[k - 1]] || 0;
  if (!shareLast) return { loserIds: order.slice(0, k), tie: false };
  const loserIds = order.filter((id) => (totals[id] || 0) <= border);
  return { loserIds, tie: loserIds.length > k };
}

const pick = (mg, key) => Object.fromEntries(mg.contestantIds.map((id) => [id, mg.tr.players[id][key]]));

function outcomeOf(mg) {
  const t = mg.tr;
  if (t.outcome) return t.outcome;
  const ids = mg.contestantIds;
  const totals = pick(mg, "pts");
  const wrong = pick(mg, "wrong");
  const { loserIds, tie, allEqual } = decideLosers(ids, totals, { wrong });
  const ranked = [...ids].sort((a, b) => totals[b] - totals[a] || wrong[a] - wrong[b] || (a < b ? -1 : 1));
  const best = Math.max(...ids.map((id) => totals[id]));
  const top = ids.filter((id) => totals[id] === best);
  t.outcome = { loserIds, tie: !!tie, allEqual: !!allEqual, ranked, winnerId: best > 0 && top.length === 1 ? top[0] : null, topIds: best > 0 ? top : [] };
  return t.outcome;
}

const resolveLosers = (mg) => [...outcomeOf(mg).loserIds];
const resolveWinner = (mg) => outcomeOf(mg).winnerId;

function buildResults(mg) {
  const t = mg.tr;
  const o = outcomeOf(mg);
  const totals = pick(mg, "pts");
  return {
    minigameScores: { ...totals },
    translate: {
      totals,
      right: pick(mg, "right"),
      wrong: pick(mg, "wrong"),
      skipped: pick(mg, "skipped"),
      best: pick(mg, "best"),
      ranked: [...o.ranked],
      topIds: [...o.topIds],
      tie: o.tie,
      allEqual: o.allEqual,
      plannedLosers: losersFor(mg.contestantIds.length),
      level: t.level.id,
      levelName: t.level.name,
      rounds: t.rounds.map((r) => ({ level: r.level.id, pts: { ...r.pts } })),
    },
  };
}

module.exports = {
  ID,
  CONFIG,
  LEVELS,
  TOTAL_DURATION_MS,
  ROUNDS,
  HELLO: "tr:hello",
  levelFor,
  pointsFor,
  losersFor,
  loadWords,
  makeCard,
  makeDeck,
  decideLosers,
  buildContest,
  onStart,
  onSync,
  onClientEvent,
  onDisplayHello,
  resolveLosers,
  resolveWinner,
  buildResults,
};
