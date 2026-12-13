/**
 * «Пастка кольору» (id: colorTrap) — a Stroop-test race in 3 rounds, each with
 * a nastier rule. Everybody plays on the phone at their own pace, the TV shows
 * the race, the combos and the paint bombs.
 *
 * The card: a colour's NAME (the word) written in some colour (the ink), from
 * round 3 on a coloured background too. The rule of the card says what to tap:
 *   round 1 «Колір букв» — always the ink;
 *   round 2 «Перемикач» — the ink or the word, the rule changes from card to card;
 *   round 3 «Хаос»      — the ink, the word or the background, and the buttons
 *                         change places on every card.
 * Trap: a word written in its own colour (ЧЕРВОНИЙ in red) — tap nothing! Who
 * keeps their hands off for TRAP_MS gets the points; a tap costs more than a
 * plain mistake.
 *
 * Points: BASE × combo (×1, from 3 right in a row ×2, from 6 ×3, from 10 ×4).
 * A mistake: −MISS_POINTS, the combo is gone and the phone freezes for a moment.
 * Every 5 right in a row give a paint bomb (MAX_BOMBS at most): thrown, it
 * splashes the phone of the leader (the second best, if you lead yourself) with
 * paint for SPLASH_MS — the buttons still work, they are just hard to see.
 *
 * Losers: as in globe.js — the fewest points lose a life (1 of 2–3 players, 3
 * of 4+), ties at the border share it. One clear leader gets the bonus.
 *
 * Server-authoritative: the shared card deck of each round, the answers, the
 * points, the clock. The client never learns which card is a trap.
 */
const crypto = require("crypto");

const ID = "colorTrap";

const COLORS = ["red", "blue", "green", "yellow", "purple"];
const NAMES = { red: "ЧЕРВОНИЙ", blue: "СИНІЙ", green: "ЗЕЛЕНИЙ", yellow: "ЖОВТИЙ", purple: "ФІОЛЕТОВИЙ" };
const MODES = ["ink", "switch", "chaos"]; // the rule of rounds 1, 2, 3

const CONFIG = {
  ROUNDS: 3,
  INTRO_MS: Number(process.env.COLOR_TRAP_INTRO_MS) || 14000,
  ANNOUNCE_MS: Number(process.env.COLOR_TRAP_ANNOUNCE_MS) || 6000,
  PLAY_MS: Number(process.env.COLOR_TRAP_PLAY_MS) || 25000,
  RESULT_MS: Number(process.env.COLOR_TRAP_RESULT_MS) || 6000,
  DECK_SIZE: 90,
  TRAP_SHARE: 0.18,
  TRAP_MS: 1500, // hands off a trap this long -> it counts as right
  BASE: 100,
  MISS_POINTS: 100,
  TRAP_POINTS: 150, // tapping a trap
  FREEZE_MS: 900,
  TRAP_FREEZE_MS: 1400,
  BOMB_EVERY: 5,
  MAX_BOMBS: 2,
  SPLASH_MS: 3000,
  SPLASH_MAX_MS: 5000, // several bombs on one phone never cover it longer than this
  TIE_SHARE_LAST: true,
};
const ROUND_MS = () => CONFIG.ANNOUNCE_MS + CONFIG.PLAY_MS + CONFIG.RESULT_MS;
const TOTAL_DURATION_MS = CONFIG.INTRO_MS + CONFIG.ROUNDS * ROUND_MS() + 15000;

const multFor = (streak) => (streak >= 10 ? 4 : streak >= 6 ? 3 : streak >= 3 ? 2 : 1);
const losersFor = (n) => (n >= 4 ? 3 : n >= 2 ? 1 : 0);

const rand = (n) => crypto.randomInt(0, n);
const pick = (list) => list[rand(list.length)];
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- cards

/** One card of a round's mode. `trap` forces (true) or forbids (false) a trap. */
function makeCard(mode, { trap = rand(1000) < CONFIG.TRAP_SHARE * 1000 } = {}) {
  const rule = mode === "ink" ? "ink" : mode === "switch" ? pick(["ink", "word"]) : pick(["ink", "word", "bg"]);
  const word = pick(COLORS);
  const ink = trap ? word : pick(COLORS.filter((c) => c !== word));
  let bg = null;
  if (mode === "chaos") bg = pick(COLORS.filter((c) => c !== ink && c !== word));
  const answer = trap ? null : rule === "ink" ? ink : rule === "word" ? word : bg;
  const buttons = mode === "chaos" ? shuffle(COLORS) : [...COLORS];
  return { rule, word, ink, bg, trap: !!trap, answer, buttons };
}

/** A round's deck: no trap among the first two cards, never two traps in a row. */
function makeDeck(mode, size = CONFIG.DECK_SIZE) {
  const deck = [];
  for (let i = 0; i < size; i++) {
    const noTrap = i < 2 || deck[i - 1]?.trap;
    deck.push(makeCard(mode, noTrap ? { trap: false } : undefined));
  }
  return deck;
}

/** Right? For a trap card a tap is always wrong (and `hold` right). */
const isRight = (card, color) => !card.trap && color === card.answer;

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex }) {
  if (players.length < 2) return null;
  const anyWrong = players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex));
  if (!anyWrong) return null;
  return { minigameId: ID, mode: "rounds_race", roundIndex, contestantIds: players.map((p) => p.id) };
}

const blank = () => ({ cursor: 0, shownAt: 0, streak: 0, best: 0, bombs: 0, frozenUntil: 0, splashUntil: 0, pts: 0, hits: 0, misses: 0, traps: 0, thrown: 0 });

function onStart(mg) {
  mg.ct = {
    rounds: MODES.slice(0, CONFIG.ROUNDS).map((mode) => ({ mode, deck: makeDeck(mode), status: "pending", announceAt: 0, startAt: 0, endAt: 0, stats: {} })),
    index: -1,
    phase: "intro",
    introEndsAt: 0,
    totals: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    misses: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    best: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    seq: 0,
    outcome: null,
  };
  // the player's state lives across the rounds (the bombs and the splash carry over), the counters per round
  mg.ct.players = Object.fromEntries(mg.contestantIds.map((id) => [id, blank()]));
}

// what the clients may see -------------------------------------------------

const goPayload = (mg, now) => ({
  rounds: mg.ct.rounds.length,
  modes: mg.ct.rounds.map((r) => r.mode),
  introEndsAt: mg.ct.introEndsAt,
  serverNow: now,
  playMs: CONFIG.PLAY_MS,
  trapMs: CONFIG.TRAP_MS,
  base: CONFIG.BASE,
  miss: CONFIG.MISS_POINTS,
  trapPenalty: CONFIG.TRAP_POINTS,
  bombEvery: CONFIG.BOMB_EVERY,
  splashMs: CONFIG.SPLASH_MS,
  losers: losersFor(mg.contestantIds.length),
});

const publicRound = (mg, i) => {
  const r = mg.ct.rounds[i];
  return { index: i, total: mg.ct.rounds.length, mode: r.mode, announceAt: r.announceAt, startAt: r.startAt, endAt: r.endAt, status: r.status };
};

function cardFor(mg, id, now, prev) {
  const t = mg.ct;
  const st = t.players[id];
  const r = t.rounds[t.index];
  const c = r ? r.deck[st.cursor % r.deck.length] : null;
  return {
    round: t.index,
    seq: st.cursor,
    card: c && r.status === "live" ? { rule: c.rule, word: NAMES[c.word], ink: c.ink, bg: c.bg, buttons: c.buttons } : null,
    total: t.totals[id],
    roundPts: st.pts,
    streak: st.streak,
    mult: multFor(st.streak),
    bombs: st.bombs,
    frozenUntil: st.frozenUntil,
    splashUntil: st.splashUntil,
    serverNow: now,
    ...(prev ? { prev } : {}),
  };
}

function boardPayload(mg, now) {
  const t = mg.ct;
  return {
    round: t.index,
    serverNow: now,
    players: Object.fromEntries(
      mg.contestantIds.map((id) => {
        const st = t.players[id];
        return [id, { total: t.totals[id], roundPts: st.pts, streak: st.streak, mult: multFor(st.streak), bombs: st.bombs, splashUntil: st.splashUntil, frozenUntil: st.frozenUntil }];
      })
    ),
  };
}

function roundResult(mg, i) {
  const r = mg.ct.rounds[i];
  const ids = mg.contestantIds;
  const ranked = [...ids].sort((a, b) => (r.stats[b]?.pts || 0) - (r.stats[a]?.pts || 0) || (r.stats[a]?.misses || 0) - (r.stats[b]?.misses || 0) || (a < b ? -1 : 1));
  return {
    index: i,
    total: mg.ct.rounds.length,
    mode: r.mode,
    players: ranked.map((id, k) => ({ id, rank: k + 1, ...(r.stats[id] || { pts: 0, hits: 0, misses: 0, traps: 0, best: 0, thrown: 0 }) })),
    totals: { ...mg.ct.totals },
  };
}

// timeline -----------------------------------------------------------------

function onSync(mg, nowTs, ctx) {
  mg.ct.introEndsAt = nowTs + CONFIG.INTRO_MS;
  ctx.emitAll("ct:go", goPayload(mg, nowTs));
  ctx.setTimer(() => startRound(mg, 0, ctx), CONFIG.INTRO_MS);
}

function startRound(mg, i, ctx) {
  const t = mg.ct;
  if (i >= t.rounds.length) return finishGame(mg, ctx);
  const now = ctx.now();
  const r = t.rounds[i];
  t.index = i;
  t.phase = "announce";
  r.status = "announce";
  r.announceAt = now;
  r.startAt = now + CONFIG.ANNOUNCE_MS;
  r.endAt = r.startAt + CONFIG.PLAY_MS;
  for (const id of mg.contestantIds) {
    const st = t.players[id];
    Object.assign(st, { cursor: 0, shownAt: 0, streak: 0, pts: 0, hits: 0, misses: 0, traps: 0, best: 0, thrown: 0, frozenUntil: 0 });
  }
  ctx.emitAll("ct:round", { ...publicRound(mg, i), serverNow: now });
  ctx.emitAll("ct:board", boardPayload(mg, now));
  ctx.setTimer(() => goLive(mg, i, ctx), CONFIG.ANNOUNCE_MS);
}

function goLive(mg, i, ctx) {
  const t = mg.ct;
  const r = t.rounds[i];
  if (t.index !== i || r.status !== "announce") return;
  const now = ctx.now();
  t.phase = "live";
  r.status = "live";
  ctx.emitAll("ct:round", { ...publicRound(mg, i), serverNow: now });
  for (const id of mg.contestantIds) {
    t.players[id].shownAt = now;
    ctx.emitPlayer(id, "ct:card", cardFor(mg, id, now));
  }
  ctx.setTimer(() => closeRound(mg, i, ctx), Math.max(0, r.endAt - now));
}

function closeRound(mg, i, ctx) {
  const t = mg.ct;
  const r = t.rounds[i];
  if (!r || (r.status !== "live" && r.status !== "announce")) return;
  r.status = "done";
  t.phase = "result";
  for (const id of mg.contestantIds) {
    const st = t.players[id];
    r.stats[id] = { pts: st.pts, hits: st.hits, misses: st.misses, traps: st.traps, best: st.best, thrown: st.thrown };
    t.misses[id] += st.misses;
    t.best[id] = Math.max(t.best[id], st.best);
  }
  const now = ctx.now();
  ctx.emitAll("ct:result", { ...roundResult(mg, i), serverNow: now, nextAt: now + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

function finishGame(mg, ctx) {
  mg.ct.phase = "done";
  ctx.resolveNow();
}

// events -------------------------------------------------------------------

function sendState(mg, send, playerId, now) {
  const t = mg.ct;
  send("ct:go", goPayload(mg, now));
  const i = t.index;
  if (i < 0) return;
  const r = t.rounds[i];
  send("ct:round", { ...publicRound(mg, i), serverNow: now });
  send("ct:board", boardPayload(mg, now));
  if (playerId && t.players[playerId] && r.status === "live") send("ct:card", cardFor(mg, playerId, now));
  if (r.status === "done") send("ct:result", { ...roundResult(mg, i), serverNow: now });
}

/** Score one move of a player on the current card: `color` = a tap, null = hands off (hold). */
function answer(mg, playerId, color, now) {
  const t = mg.ct;
  const st = t.players[playerId];
  const r = t.rounds[t.index];
  const card = r.deck[st.cursor % r.deck.length];
  let prev;
  if (color == null) {
    if (!card.trap) return null; // holding a plain card just waits
    const delta = CONFIG.BASE * multFor(st.streak);
    st.streak += 1;
    st.hits += 1;
    st.pts += delta;
    t.totals[playerId] += delta;
    prev = { kind: "trapPass", ok: true, delta, word: card.word };
  } else if (isRight(card, color)) {
    const delta = CONFIG.BASE * multFor(st.streak);
    st.streak += 1;
    st.hits += 1;
    st.pts += delta;
    t.totals[playerId] += delta;
    prev = { kind: "hit", ok: true, delta };
  } else {
    const delta = -(card.trap ? CONFIG.TRAP_POINTS : CONFIG.MISS_POINTS);
    st.streak = 0;
    if (card.trap) st.traps += 1;
    else st.misses += 1;
    st.pts += delta;
    t.totals[playerId] += delta;
    st.frozenUntil = now + (card.trap ? CONFIG.TRAP_FREEZE_MS : CONFIG.FREEZE_MS);
    // the phone explains the mistake: which rule the card had and what was right (or that it was a trap)
    prev = { kind: card.trap ? "trap" : "miss", ok: false, delta, answer: card.trap ? null : card.answer, rule: card.rule, word: card.word, tapped: color };
  }
  st.best = Math.max(st.best, st.streak);
  if (prev.ok && st.streak % CONFIG.BOMB_EVERY === 0 && st.bombs < CONFIG.MAX_BOMBS) {
    st.bombs += 1;
    prev.bomb = true;
  }
  st.cursor += 1;
  st.shownAt = now;
  return prev;
}

/** Whom a bomb from `fromId` hits: the leader by total, or the second best when `fromId` leads. */
function bombTarget(mg, fromId) {
  const t = mg.ct;
  const others = mg.contestantIds.filter((id) => id !== fromId);
  if (!others.length) return null;
  others.sort((a, b) => t.totals[b] - t.totals[a] || t.players[a].splashUntil - t.players[b].splashUntil || (a < b ? -1 : 1));
  return others[0];
}

function onClientEvent(mg, playerId, name, data, ctx) {
  const t = mg.ct;
  if (!t) return;
  const now = ctx.now();
  if (name === "ct:hello") {
    sendState(mg, (ev, d) => ctx.emitPlayer(playerId, ev, d), playerId, now);
    return;
  }
  const st = t.players[playerId];
  const r = t.rounds[t.index];
  if (!st || !r || r.status !== "live" || now < r.startAt || now >= r.endAt) return;

  if (name === "ct:bomb") {
    if (st.bombs < 1) return;
    const to = bombTarget(mg, playerId);
    if (!to) return;
    st.bombs -= 1;
    st.thrown += 1;
    const target = t.players[to];
    target.splashUntil = Math.min(now + CONFIG.SPLASH_MAX_MS, Math.max(now, target.splashUntil) + CONFIG.SPLASH_MS);
    ctx.emitAll("ct:boom", { from: playerId, to, until: target.splashUntil, serverNow: now, seq: ++t.seq });
    ctx.emitPlayer(to, "ct:card", cardFor(mg, to, now));
    ctx.emitPlayer(playerId, "ct:card", cardFor(mg, playerId, now));
    ctx.emitAll("ct:board", boardPayload(mg, now));
    return;
  }

  if (name !== "ct:tap" && name !== "ct:hold") return;
  if (Number(data?.round) !== t.index || Number(data?.seq) !== st.cursor) return; // stale / double
  if (now < st.frozenUntil) return;
  let color = null;
  if (name === "ct:tap") {
    color = String(data?.color ?? "");
    if (!COLORS.includes(color)) return;
  } else if (now - st.shownAt < CONFIG.TRAP_MS - 250) {
    return; // too early: the hands-off time is counted on the server
  }
  const prev = answer(mg, playerId, color, now);
  if (!prev) return;
  ctx.emitPlayer(playerId, "ct:card", cardFor(mg, playerId, now, prev));
  ctx.emitAll("ct:board", boardPayload(mg, now));
}

function onDisplayHello(mg, send, ctx) {
  if (!mg.ct || !mg.ct.introEndsAt) return;
  sendState(mg, send, null, ctx.now());
}

// ---------------------------------------------------------------- final

function decideLosers(ids, totals, { misses = {}, shareLast = CONFIG.TIE_SHARE_LAST } = {}) {
  const k = losersFor(ids.length);
  if (!k) return { loserIds: [], tie: false };
  const scores = ids.map((id) => totals[id] || 0);
  if (Math.min(...scores) === Math.max(...scores)) return { loserIds: [], tie: false, allEqual: true };
  const order = [...ids].sort((a, b) => (totals[a] || 0) - (totals[b] || 0) || (misses[b] || 0) - (misses[a] || 0) || (a < b ? -1 : 1));
  const border = totals[order[k - 1]] || 0;
  if (!shareLast) return { loserIds: order.slice(0, k), tie: false };
  const loserIds = order.filter((id) => (totals[id] || 0) <= border);
  return { loserIds, tie: loserIds.length > k };
}

function outcomeOf(mg) {
  const t = mg.ct;
  if (t.outcome) return t.outcome;
  const ids = mg.contestantIds;
  const { loserIds, tie, allEqual } = decideLosers(ids, t.totals, { misses: t.misses });
  const ranked = [...ids].sort((a, b) => t.totals[b] - t.totals[a] || t.misses[a] - t.misses[b] || (a < b ? -1 : 1));
  const best = Math.max(...ids.map((id) => t.totals[id]));
  const top = ids.filter((id) => t.totals[id] === best);
  t.outcome = { loserIds, tie: !!tie, allEqual: !!allEqual, ranked, winnerId: best > 0 && top.length === 1 ? top[0] : null, topIds: best > 0 ? top : [] };
  return t.outcome;
}

const resolveLosers = (mg) => [...outcomeOf(mg).loserIds];
const resolveWinner = (mg) => outcomeOf(mg).winnerId;

function buildResults(mg) {
  const t = mg.ct;
  const o = outcomeOf(mg);
  return {
    minigameScores: { ...t.totals },
    colorTrap: {
      totals: { ...t.totals },
      misses: { ...t.misses },
      best: { ...t.best }, // the longest combo
      ranked: [...o.ranked],
      topIds: [...o.topIds],
      tie: o.tie,
      allEqual: o.allEqual,
      plannedLosers: losersFor(mg.contestantIds.length),
      played: t.rounds.filter((r) => r.status === "done").length,
    },
  };
}

module.exports = {
  ID,
  CONFIG,
  COLORS,
  NAMES,
  MODES,
  TOTAL_DURATION_MS,
  HELLO: "ct:hello",
  multFor,
  losersFor,
  makeCard,
  makeDeck,
  isRight,
  bombTarget,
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
