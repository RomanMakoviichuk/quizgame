/**
 * «Повтори ритм» (id: rhythm) — 3 rounds. The TV plays a snare-drum rhythm
 * (a count-in of 4 clicks, the rhythm, a short pause, the rhythm again), then
 * everybody taps it back on the snare drum on their phone. Rounds get harder:
 * 1 — a simple bar of quarters and eighths, 2 — a syncopated bar with a few
 * sixteenths, 3 — two fast bars full of sixteenths and off-beats.
 *
 * The phone measures its taps from its own first tap (so network lag and when
 * you start do not matter, only the rhythm itself and its tempo) and sends them
 * once; the server lines them up with the rhythm's hits and scores them:
 *   - every hit takes the nearest free tap within ZERO ms: within PERFECT ms it
 *     counts in full, then less and less down to 0 at ZERO (ZERO shrinks for
 *     fast rhythms, so two neighbouring hits never share a tap);
 *   - every tap left over (an extra hit) takes EXTRA_PENALTY of a hit away;
 *   - the alignment is tried a few ms around the first tap (a first tap a bit
 *     early or late does not ruin the rest);
 *   per cent = 100 · (sum − extra penalties) / hits, points = per cent × 10.
 * Losers, ties and the bonus: as in drawShape.js / globe.js.
 *
 * Server-authoritative timing: the rhythm (hit times in ms) is public, it is
 * what the TV plays; the phones send their taps, the server scores.
 */
const crypto = require("crypto");

const ID = "rhythm";

const CONFIG = {
  ROUNDS: 3,
  INTRO_MS: Number(process.env.RHYTHM_INTRO_MS) || 12000,
  LEAD_MS: 1200, // the round's title on the TV before the count-in starts
  COUNT_IN: 4, // clicks before the rhythm (one bar of quarters)
  PAUSE_BEATS: 3, // between the two plays
  TAIL_MS: 900, // after the second play, before the phones' 3-2-1
  READY_MS: Number(process.env.RHYTHM_READY_MS) || 3000,
  PLAY_EXTRA_MS: Number(process.env.RHYTHM_PLAY_EXTRA_MS) || 7000, // the rhythm's length + this to start and finish
  GRACE_MS: 1500,
  RESULT_MS: Number(process.env.RHYTHM_RESULT_MS) || 9000,
  PERFECT_MS: 30,
  ZERO_MAX_MS: 150,
  ZERO_MIN_MS: 70,
  CURVE: 1.6, // the credit between PERFECT and ZERO falls off faster than a straight line
  EXTRA_PENALTY: 1, // an extra tap costs as much as a hit, so drumming steadily through the bar does not pay
  SHIFTS_MS: [-80, -60, -40, -20, 0, 20, 40, 60, 80],
  MAX_TAPS: 80,
  MAX_SPAN_MS: 30000,
  TIE_SHARE_LAST: true,
};

/**
 * Rhythms in sixteenth notes from the first hit (0 = the downbeat of bar 1;
 * 16 sixteenths a bar). Tier 0: one bar, quarters and eighths. Tier 1: one bar,
 * off-beats and a few sixteenths. Tier 2: two bars, sixteenth runs, syncopation.
 */
const PATTERNS = [
  {
    tier: 0,
    bpm: 92,
    list: [
      [0, 4, 8, 10, 12],
      [0, 4, 6, 8, 12],
      [0, 2, 4, 8, 12],
      [0, 4, 8, 12, 14],
      [0, 2, 4, 6, 8, 12],
      [0, 4, 6, 8, 10, 12],
    ],
  },
  {
    tier: 1,
    bpm: 104,
    list: [
      [0, 3, 6, 8, 10, 12, 13, 14],
      [0, 2, 3, 6, 8, 11, 12, 14],
      [0, 4, 6, 7, 10, 12, 14, 15],
      [0, 3, 4, 6, 8, 9, 12, 14],
      [0, 2, 6, 8, 9, 10, 12, 15],
      [0, 3, 6, 9, 12, 13, 14],
    ],
  },
  {
    tier: 2,
    bpm: 112,
    list: [
      [0, 3, 6, 7, 8, 10, 13, 16, 18, 19, 20, 22, 24, 27, 28, 29, 30],
      [0, 2, 3, 5, 8, 11, 12, 14, 15, 16, 19, 22, 24, 25, 26, 28, 31],
      [0, 1, 2, 4, 7, 8, 10, 12, 13, 16, 19, 20, 22, 23, 26, 28, 29, 30],
      [0, 3, 5, 6, 8, 9, 11, 14, 16, 17, 18, 20, 23, 24, 26, 27, 30],
      [0, 2, 4, 5, 7, 10, 12, 15, 16, 18, 19, 21, 24, 26, 27, 28, 29, 31],
    ],
  },
];

const pick = (list) => list[crypto.randomInt(0, list.length)];
const sixteenthMs = (bpm) => 60000 / bpm / 4;

/** A rhythm as hit times in ms from the first hit. */
function rhythmOf(tier, steps = null) {
  const set = PATTERNS[tier];
  const s = steps || pick(set.list);
  const step = sixteenthMs(set.bpm);
  const hits = s.map((k) => Math.round(k * step));
  const bars = Math.max(1, Math.ceil((s[s.length - 1] + 1) / 16));
  return { tier, bpm: set.bpm, steps: s, hits, beatMs: Math.round(step * 4), lengthMs: Math.round(bars * 16 * step) };
}

/** The window in which a tap still counts for a hit: shorter for fast rhythms. */
function zeroFor(hits) {
  let gap = Infinity;
  for (let i = 1; i < hits.length; i++) gap = Math.min(gap, hits[i] - hits[i - 1]);
  if (!Number.isFinite(gap)) gap = 400;
  return Math.max(CONFIG.ZERO_MIN_MS, Math.min(CONFIG.ZERO_MAX_MS, Math.round(gap * 0.5 + 30)));
}

function scoreAt(hits, taps, zero) {
  const used = new Array(taps.length).fill(false);
  const offsets = [];
  let sum = 0;
  for (const h of hits) {
    let best = -1;
    let bestD = Infinity;
    for (let j = 0; j < taps.length; j++) {
      if (used[j]) continue;
      const d = Math.abs(taps[j] - h);
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    if (best >= 0 && bestD < zero) {
      used[best] = true;
      sum += bestD <= CONFIG.PERFECT_MS ? 1 : (1 - (bestD - CONFIG.PERFECT_MS) / (zero - CONFIG.PERFECT_MS)) ** CONFIG.CURVE;
      offsets.push(Math.round(taps[best] - h));
    } else offsets.push(null);
  }
  const extra = used.filter((u) => !u).length;
  const value = Math.max(0, sum - CONFIG.EXTRA_PENALTY * extra) / hits.length;
  return { value, offsets, extra };
}

/**
 * Score taps (ms from the first tap) against a rhythm (ms from its first hit).
 * Returns { pct, hit, extra, offsets } — offsets per hit in ms (null = missed).
 */
function scoreTaps(hits, taps) {
  if (!hits.length || !taps?.length) return { pct: 0, hit: 0, extra: taps?.length || 0, offsets: hits.map(() => null), shift: 0 };
  const zero = zeroFor(hits);
  let best = null;
  for (const shift of CONFIG.SHIFTS_MS) {
    const s = scoreAt(hits, taps.map((t) => t + shift), zero);
    if (!best || s.value > best.value + 1e-9 || (Math.abs(s.value - best.value) <= 1e-9 && Math.abs(shift) < Math.abs(best.shift))) best = { ...s, shift };
  }
  return {
    pct: Math.round(100 * best.value),
    hit: best.offsets.filter((o) => o != null).length,
    extra: best.extra,
    offsets: best.offsets,
    shift: best.shift,
  };
}

/** Taps from a phone: numbers, sorted, from 0 (the first tap), at most MAX_TAPS within MAX_SPAN_MS. */
function cleanTaps(raw) {
  if (!Array.isArray(raw)) return null;
  const nums = raw
    .slice(0, CONFIG.MAX_TAPS * 2)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= CONFIG.MAX_SPAN_MS)
    .sort((a, b) => a - b);
  if (!nums.length) return [];
  const first = nums[0];
  return nums.slice(0, CONFIG.MAX_TAPS).map((n) => Math.round(n - first));
}

const losersFor = (n) => (n >= 4 ? 3 : n >= 2 ? 1 : 0);

/** How long one round's listening lasts: lead, count-in, the rhythm, a pause, the rhythm again, a tail. */
const listenMsOf = (r) => CONFIG.LEAD_MS + CONFIG.COUNT_IN * r.beatMs + r.lengthMs + CONFIG.PAUSE_BEATS * r.beatMs + r.lengthMs + CONFIG.TAIL_MS;
const playMsOf = (r) => r.lengthMs + CONFIG.PLAY_EXTRA_MS;

const TOTAL_DURATION_MS = (() => {
  let ms = CONFIG.INTRO_MS + 15000;
  for (const p of PATTERNS) {
    let worst = 0;
    for (const s of p.list) {
      const r = rhythmOf(p.tier, s);
      worst = Math.max(worst, listenMsOf(r) + CONFIG.READY_MS + playMsOf(r));
    }
    ms += worst + CONFIG.GRACE_MS + CONFIG.RESULT_MS;
  }
  return ms;
})();

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex }) {
  if (players.length < 2) return null;
  const anyWrong = players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex));
  if (!anyWrong) return null;
  return { minigameId: ID, mode: "rounds_rhythm", roundIndex, contestantIds: players.map((p) => p.id) };
}

function onStart(mg) {
  mg.rhythm = {
    rounds: Array.from({ length: CONFIG.ROUNDS }, (_, i) => ({
      ...rhythmOf(Math.min(i, PATTERNS.length - 1)),
      status: "pending",
      plays: {},
      listenAt: 0,
      passes: [],
      startAt: 0,
      endAt: 0,
    })),
    index: -1,
    introEndsAt: 0,
    totals: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    pctSum: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    seq: 0,
    outcome: null,
  };
}

const goPayload = (mg, now) => ({
  rounds: mg.rhythm.rounds.length,
  introEndsAt: mg.rhythm.introEndsAt,
  serverNow: now,
  readyMs: CONFIG.READY_MS,
  countIn: CONFIG.COUNT_IN,
  losers: losersFor(mg.contestantIds.length),
});
const publicRound = (mg, i) => {
  const r = mg.rhythm.rounds[i];
  return {
    index: i,
    total: mg.rhythm.rounds.length,
    tier: r.tier,
    bpm: r.bpm,
    beatMs: r.beatMs,
    hits: r.hits,
    lengthMs: r.lengthMs,
    countIn: CONFIG.COUNT_IN,
    listenAt: r.listenAt,
    countInAt: r.countInAt,
    passes: r.passes, // server times when the rhythm's first hit sounds, one per play
    startAt: r.startAt,
    endAt: r.endAt,
    status: r.status,
  };
};
const progressPayload = (mg, i) => ({ index: i, done: Object.keys(mg.rhythm.rounds[i]?.plays || {}).length, total: mg.contestantIds.length });

function roundResult(mg, i) {
  const r = mg.rhythm.rounds[i];
  const ranked = [...mg.contestantIds].sort((a, b) => (r.plays[b]?.pct ?? -1) - (r.plays[a]?.pct ?? -1) || (r.plays[a]?.seq ?? 1e9) - (r.plays[b]?.seq ?? 1e9));
  return {
    index: i,
    total: mg.rhythm.rounds.length,
    tier: r.tier,
    bpm: r.bpm,
    hits: r.hits,
    lengthMs: r.lengthMs,
    players: ranked.map((id, k) => {
      const d = r.plays[id];
      return d
        ? { id, rank: k + 1, pct: d.pct, points: d.points, taps: d.taps, shift: d.shift, offsets: d.offsets, hit: d.hit, extra: d.extra }
        : { id, rank: null, pct: 0, points: 0, taps: [], shift: 0, offsets: r.hits.map(() => null), hit: 0, extra: 0 };
    }),
    totals: { ...mg.rhythm.totals },
  };
}

// timeline -----------------------------------------------------------------

function onSync(mg, nowTs, ctx) {
  mg.rhythm.introEndsAt = nowTs + CONFIG.INTRO_MS;
  ctx.emitAll("rhythm:go", goPayload(mg, nowTs));
  ctx.setTimer(() => startRound(mg, 0, ctx), CONFIG.INTRO_MS);
}

function startRound(mg, i, ctx) {
  const t = mg.rhythm;
  if (i >= t.rounds.length) return ctx.resolveNow();
  const now = ctx.now();
  const r = t.rounds[i];
  t.index = i;
  r.status = "listen";
  r.listenAt = now;
  r.countInAt = now + CONFIG.LEAD_MS;
  const first = r.countInAt + CONFIG.COUNT_IN * r.beatMs;
  r.passes = [first, first + r.lengthMs + CONFIG.PAUSE_BEATS * r.beatMs];
  r.startAt = now + listenMsOf(r) + CONFIG.READY_MS; // the phones' drum opens
  r.endAt = r.startAt + playMsOf(r);
  ctx.emitAll("rhythm:round", { ...publicRound(mg, i), serverNow: now });
  ctx.emitAll("rhythm:progress", progressPayload(mg, i));
  ctx.setTimer(() => {
    if (t.index !== i || r.status !== "listen") return;
    r.status = "ready";
    ctx.emitAll("rhythm:round", { ...publicRound(mg, i), serverNow: ctx.now() });
    ctx.setTimer(() => {
      if (t.index !== i || r.status !== "ready") return;
      r.status = "play";
      ctx.emitAll("rhythm:round", { ...publicRound(mg, i), serverNow: ctx.now() });
      ctx.setTimer(() => closeRound(mg, i, ctx), Math.max(0, r.endAt + CONFIG.GRACE_MS - ctx.now()));
    }, Math.max(0, r.startAt - ctx.now()));
  }, listenMsOf(r));
}

function closeRound(mg, i, ctx) {
  const t = mg.rhythm;
  const r = t.rounds[i];
  if (!r || r.status === "done" || r.status === "pending") return;
  r.status = "done";
  for (const [id, d] of Object.entries(r.plays)) {
    t.totals[id] += d.points;
    t.pctSum[id] += d.pct;
  }
  const now = ctx.now();
  ctx.emitAll("rhythm:result", { ...roundResult(mg, i), serverNow: now, nextAt: now + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

// events -------------------------------------------------------------------

function sendState(mg, send, playerId, now) {
  const t = mg.rhythm;
  send("rhythm:go", goPayload(mg, now));
  const i = t.index;
  if (i < 0) return;
  const r = t.rounds[i];
  send("rhythm:round", { ...publicRound(mg, i), serverNow: now });
  send("rhythm:progress", progressPayload(mg, i));
  if (playerId && r.plays[playerId]) send("rhythm:ack", { index: i });
  if (r.status === "done") send("rhythm:result", { ...roundResult(mg, i), serverNow: now });
}

function onClientEvent(mg, playerId, name, data, ctx) {
  const t = mg.rhythm;
  if (!t) return;
  const now = ctx.now();
  if (name === "rhythm:hello") {
    sendState(mg, (ev, d) => ctx.emitPlayer(playerId, ev, d), playerId, now);
    return;
  }
  if (name !== "rhythm:submit") return;
  const i = t.index;
  const r = t.rounds[i];
  if (!r || r.status !== "play" || now < r.startAt || now > r.endAt + CONFIG.GRACE_MS) return;
  if (Number(data?.index) !== i || r.plays[playerId] || !mg.contestantIds.includes(playerId)) return;
  const taps = cleanTaps(data?.taps);
  if (!taps) return;
  const s = scoreTaps(r.hits, taps);
  r.plays[playerId] = { taps, pct: s.pct, points: s.pct * 10, shift: s.shift, offsets: s.offsets, hit: s.hit, extra: s.extra, at: now, seq: ++t.seq };
  ctx.emitPlayer(playerId, "rhythm:ack", { index: i, pct: s.pct });
  ctx.emitAll("rhythm:progress", progressPayload(mg, i));
  const present = new Set(ctx.players().filter((p) => !p.disconnected).map((p) => p.id));
  if (mg.contestantIds.every((id) => r.plays[id] || !present.has(id))) closeRound(mg, i, ctx);
}

function onDisplayHello(mg, send, ctx) {
  if (!mg.rhythm || !mg.rhythm.introEndsAt) return;
  sendState(mg, send, null, ctx.now());
}

// ---------------------------------------------------------------- final

function decideLosers(ids, totals, { shareLast = CONFIG.TIE_SHARE_LAST } = {}) {
  const k = losersFor(ids.length);
  if (!k) return { loserIds: [], tie: false };
  const scores = ids.map((id) => totals[id] || 0);
  if (Math.min(...scores) === Math.max(...scores)) return { loserIds: [], tie: false, allEqual: true };
  const order = [...ids].sort((a, b) => (totals[a] || 0) - (totals[b] || 0) || (a < b ? -1 : 1));
  const border = totals[order[k - 1]] || 0;
  if (!shareLast) return { loserIds: order.slice(0, k), tie: false };
  const loserIds = order.filter((id) => (totals[id] || 0) <= border);
  return { loserIds, tie: loserIds.length > k };
}

function outcomeOf(mg) {
  const t = mg.rhythm;
  if (t.outcome) return t.outcome;
  const ids = mg.contestantIds;
  const { loserIds, tie, allEqual } = decideLosers(ids, t.totals);
  const ranked = [...ids].sort((a, b) => t.totals[b] - t.totals[a] || (a < b ? -1 : 1));
  const best = Math.max(...ids.map((id) => t.totals[id]));
  const top = ids.filter((id) => t.totals[id] === best);
  t.outcome = { loserIds, tie: !!tie, allEqual: !!allEqual, ranked, winnerId: best > 0 && top.length === 1 ? top[0] : null, topIds: best > 0 ? top : [] };
  return t.outcome;
}

const resolveLosers = (mg) => [...outcomeOf(mg).loserIds];
const resolveWinner = (mg) => outcomeOf(mg).winnerId;

function buildResults(mg) {
  const t = mg.rhythm;
  const o = outcomeOf(mg);
  const played = t.rounds.filter((r) => r.status === "done");
  return {
    minigameScores: { ...t.totals },
    rhythm: {
      totals: { ...t.totals },
      avgPct: Object.fromEntries(mg.contestantIds.map((id) => [id, played.length ? Math.round(t.pctSum[id] / played.length) : 0])),
      ranked: [...o.ranked],
      topIds: [...o.topIds],
      tie: o.tie,
      allEqual: o.allEqual,
      plannedLosers: losersFor(mg.contestantIds.length),
      bpms: t.rounds.map((r) => r.bpm),
      played: played.length,
    },
  };
}

module.exports = {
  ID,
  CONFIG,
  PATTERNS,
  TOTAL_DURATION_MS,
  HELLO: "rhythm:hello",
  rhythmOf,
  zeroFor,
  scoreTaps,
  cleanTaps,
  losersFor,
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
