/**
 * «Пінгвіни на крижині» (id: penguins) — one-button sumo on a rocking ice floe,
 * server-authoritative physics.
 *
 * Trigger: at least one player got the quiz question wrong; everyone in the pool
 * plays (2-8).
 *
 * Every penguin turns on the spot, an arrow over it shows where it looks. While
 * the player holds the button it stops turning and runs that way; on ice it keeps
 * sliding after the button is released. Ocean waves rock the floe: everybody
 * slides downhill, and in a collision the one standing higher pushes harder
 * (HIGH_BONUS). Now and then a big wave comes (announced on the TV). The floe
 * melts from the edges, faster and faster, so the round always ends. Over the
 * edge = out; the last one on the ice wins.
 *
 * Lives (as in the other everybody-plays games): 4+ players -> the 3 who fell
 * first lose a life; 2-3 players -> the first one.
 *
 * Phones only send `peng:hold { down }`. The TV gets the positions BROADCAST
 * times a second (`peng:state`, display only) and draws them a moment later.
 */
const crypto = require("crypto");

const ID = "penguins";
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 8;

const CONFIG = {
  PREP_MS: Number(process.env.PENG_PREP_MS) || 14000, // title + rules, the last 3 s: 3-2-1 over the floe
  TICK_MS: 40,
  END_MS: 2600, // the winner's dance before the table
};

// the floe is a disc in its own plane: x right, y towards the viewer, units
const PHYS = {
  DT: 1 / 50,
  R0: 100, // the floe's radius at the start
  BODY: 8.5, // a penguin's radius
  TURN: 2.5, // rad/s while the button is up
  RUN: 105, // acceleration while it is down
  DRAG: 1.45,
  SLOPE: 40, // acceleration down a slope of 1
  GRIP: 7, // standing still, a penguin holds on up to this much
  BOUNCE: 1.15, // over 1: a hit throws them apart a bit harder than it came
  MIN_KICK: 22, // even a slow touch pushes
  HIGH_BONUS: 0.55, // the higher one gives this much more and takes this much less (on a slope of 1)
  VIEW_LAG_S: 0.13, // the TV shows the arrow this late: the press counts for the angle the player saw
  CREDIT_S: 3, // "X pushed Y off" if the last touch was this recent
};
const WAVE = {
  FROM: 0.35, // how steep at the start and at the end (1 = SLOPE)
  TO: 0.85,
  GROW_S: 50,
  BIG_EVERY_S: 13,
  BIG_S: 3.4,
  BIG: 0.75,
  WARN_S: 1.6,
};
const MELT = { HOLD_S: 8, TO_R: 42, TO_S: 60, END_S: 85 }; // full size -> 42 at 60 s -> nothing at 85 s

// server hard stop: the floe is gone by then
const TOTAL_DURATION_MS = CONFIG.PREP_MS + MELT.END_S * 1000 + CONFIG.END_MS + 8000;

const losersFor = (n) => (n >= 4 ? 3 : n >= 2 ? 1 : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand01 = () => crypto.randomInt(0, 1_000_000) / 1_000_000;
const TAU = Math.PI * 2;

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- the floe (pure functions of time)

const radiusAt = (t) => {
  if (t <= MELT.HOLD_S) return PHYS.R0;
  if (t <= MELT.TO_S) return PHYS.R0 - ((PHYS.R0 - MELT.TO_R) * (t - MELT.HOLD_S)) / (MELT.TO_S - MELT.HOLD_S);
  return Math.max(0, MELT.TO_R * (1 - (t - MELT.TO_S) / (MELT.END_S - MELT.TO_S)));
};

const makeSea = () => ({ p: [rand01() * TAU, rand01() * TAU, rand01() * TAU], big: Array.from({ length: 8 }, () => rand01() * TAU) });

/** The k-th big wave: starts at (k + 1) * BIG_EVERY_S. */
const bigAt = (t) => {
  const k = Math.floor(t / WAVE.BIG_EVERY_S) - 1;
  const into = t - (k + 1) * WAVE.BIG_EVERY_S;
  return k >= 0 && into < WAVE.BIG_S ? { k, f: Math.sin((into / WAVE.BIG_S) * Math.PI) } : null;
};

/** The slope: points DOWNHILL, its length is the steepness (about 1 at most, a big wave a bit more). */
function tiltAt(sea, t) {
  const a = WAVE.FROM + (WAVE.TO - WAVE.FROM) * clamp(t / WAVE.GROW_S, 0, 1);
  let x = a * (0.75 * Math.sin(t * 1.05 + sea.p[0]) + 0.25 * Math.sin(t * 2.3 + sea.p[2]));
  let y = a * Math.sin(t * 0.83 + sea.p[1]);
  const big = bigAt(t);
  if (big) {
    const dir = sea.big[big.k % sea.big.length];
    x += WAVE.BIG * big.f * Math.cos(dir);
    y += WAVE.BIG * big.f * Math.sin(dir);
  }
  return { x, y };
}

// ---------------------------------------------------------------- physics

/** One fixed step. Changes the penguins in `s`; returns the ids that went over the edge, the first to fall first. */
function step(s, dt = PHYS.DT) {
  s.t += dt;
  const tilt = tiltAt(s.sea, s.t);
  const r = radiusAt(s.t);
  const on = Object.values(s.birds).filter((b) => !b.out);
  for (const b of on) {
    let ax = tilt.x * PHYS.SLOPE;
    let ay = tilt.y * PHYS.SLOPE;
    if (b.down) {
      ax += Math.cos(b.a) * PHYS.RUN;
      ay += Math.sin(b.a) * PHYS.RUN;
    } else {
      b.a = (b.a + PHYS.TURN * dt) % TAU;
      const pull = Math.hypot(ax, ay);
      if (pull < PHYS.GRIP && Math.hypot(b.vx, b.vy) < 4) ax = ay = 0;
    }
    const drag = Math.exp(-PHYS.DRAG * dt);
    b.vx = (b.vx + ax * dt) * drag;
    b.vy = (b.vy + ay * dt) * drag;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) collide(s, on[i], on[j], tilt);
  const fell = on.filter((b) => Math.hypot(b.x, b.y) > r).sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
  return fell.map((b) => b.id);
}

function collide(s, a, b, tilt) {
  let nx = b.x - a.x;
  let ny = b.y - a.y;
  let d = Math.hypot(nx, ny);
  if (d >= PHYS.BODY * 2) return;
  if (d < 1e-6) [nx, ny, d] = [1, 0, 1];
  nx /= d;
  ny /= d;
  const gap = (PHYS.BODY * 2 - d) / 2;
  a.x -= nx * gap;
  a.y -= ny * gap;
  b.x += nx * gap;
  b.y += ny * gap;
  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (closing <= 0) return;
  // the normal goes from a to b: downhill along it = a stands higher
  const high = clamp(tilt.x * nx + tilt.y * ny, -1, 1) * PHYS.HIGH_BONUS;
  const push = Math.max(((1 + PHYS.BOUNCE) * closing) / 2, PHYS.MIN_KICK);
  a.vx -= nx * push * (1 - high);
  a.vy -= ny * push * (1 - high);
  b.vx += nx * push * (1 + high);
  b.vy += ny * push * (1 + high);
  a.by = { id: b.id, t: s.t };
  b.by = { id: a.id, t: s.t };
  if (closing > 12) s.hits.push([(a.x + b.x) / 2, (a.y + b.y) / 2, Math.min(1, closing / 90)]);
}

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex }) {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) return null;
  if (!players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex))) return null;
  return { minigameId: ID, mode: "last_standing", roundIndex, contestantIds: players.map((p) => p.id) };
}

function onStart(mg) {
  const order = shuffle(mg.contestantIds);
  const birds = {};
  order.forEach((id, k) => {
    const at = (k / order.length) * TAU + Math.PI / 2;
    birds[id] = { id, k, x: Math.cos(at) * 58, y: Math.sin(at) * 58, vx: 0, vy: 0, a: rand01() * TAU, down: false, out: false, by: null, pushed: 0 };
  });
  mg.peng = {
    phase: "prep", // prep | live | won | done
    order, // the index of a penguin everywhere: its colour, its place in peng:state
    birds,
    sea: makeSea(),
    t: 0, // seconds of play simulated so far
    startAt: 0,
    fallen: [], // { id, at, by, left } — the first to fall first
    hits: [],
    warned: -1,
    seq: 0,
    winnerId: null,
  };
}

const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

const goPayload = (mg, now) => ({
  serverNow: now,
  startAt: mg.peng.startAt,
  order: mg.peng.order,
  r0: PHYS.R0,
  body: PHYS.BODY,
  losers: losersFor(mg.contestantIds.length),
  fallen: mg.peng.fallen,
  winnerId: mg.peng.winnerId,
});

function statePayload(s, now) {
  const tilt = tiltAt(s.sea, s.t);
  return {
    q: ++s.seq,
    now,
    t: r3(s.t),
    r: r1(radiusAt(s.t)),
    tilt: [r3(tilt.x), r3(tilt.y)],
    // x, y, angle, 0 standing | 1 running | 2 out
    p: s.order.map((id) => {
      const b = s.birds[id];
      return [r2(b.x), r2(b.y), r3(b.a), b.out ? 2 : b.down ? 1 : 0];
    }),
    hits: s.hits.splice(0).map((h) => [r1(h[0]), r1(h[1]), r3(h[2])]),
  };
}

function onSync(mg, nowTs, ctx) {
  const s = mg.peng;
  s.startAt = nowTs + CONFIG.PREP_MS;
  ctx.emitAll("peng:go", goPayload(mg, nowTs));
  ctx.emitDisplay("peng:state", statePayload(s, nowTs));
  ctx.setTimer(() => {
    s.phase = "live";
    tick(mg, ctx);
  }, CONFIG.PREP_MS);
}

function tick(mg, ctx) {
  const s = mg.peng;
  if (s.phase !== "live") return;
  const now = ctx.now();
  for (const p of ctx.players()) if (p.disconnected && s.birds[p.id]) s.birds[p.id].down = false; // nobody holds the button any more
  // after a hiccup catch up a little at a time, never in one jump
  let steps = Math.min(8, Math.floor(((now - s.startAt) / 1000 - s.t) / PHYS.DT));
  while (steps-- > 0 && s.phase === "live") {
    for (const id of step(s)) drop(mg, id, ctx);
    if (aliveOf(s).length <= 1) win(mg, ctx);
  }
  const next = Math.floor((s.t + WAVE.WARN_S) / WAVE.BIG_EVERY_S) - 1;
  if (s.phase === "live" && next > s.warned) {
    s.warned = next;
    ctx.emitDisplay("peng:wave", { dir: r3(s.sea.big[next % s.sea.big.length]), ms: WAVE.WARN_S * 1000 });
  }
  ctx.emitDisplay("peng:state", statePayload(s, now));
  if (s.phase === "live") ctx.setTimer(() => tick(mg, ctx), CONFIG.TICK_MS);
}

const aliveOf = (s) => s.order.filter((id) => !s.birds[id].out);

function drop(mg, id, ctx, left = false) {
  const s = mg.peng;
  const b = s.birds[id];
  if (!b || b.out || aliveOf(s).length <= 1) return; // the last one has won already
  b.out = true;
  b.down = false;
  const by = !left && b.by && s.t - b.by.t <= PHYS.CREDIT_S ? b.by.id : null;
  if (by) s.birds[by].pushed += 1;
  const fall = { id, at: r1(s.t), by, left, place: aliveOf(s).length + 1, x: r1(b.x), y: r1(b.y) };
  s.fallen.push(fall);
  ctx.emitAll("peng:out", { ...fall, alive: aliveOf(s).length });
}

function win(mg, ctx) {
  const s = mg.peng;
  s.phase = "won";
  s.winnerId = aliveOf(s)[0] || null;
  if (s.winnerId) s.birds[s.winnerId].down = false;
  ctx.emitAll("peng:won", { winnerId: s.winnerId });
  ctx.setTimer(() => {
    s.phase = "done";
    ctx.resolveNow();
  }, CONFIG.END_MS);
}

function onClientEvent(mg, playerId, name, data, ctx) {
  const s = mg.peng;
  const b = s?.birds[playerId];
  if (name !== "peng:hold" || !b || b.out || typeof data?.down !== "boolean" || b.down === data.down) return;
  if (s.phase !== "live" && data.down) return;
  b.down = data.down;
  if (b.down) b.a -= PHYS.TURN * PHYS.VIEW_LAG_S;
}

/** Left for good: out, wherever it stood. */
function onPlayerLeft(mg, playerId, ctx) {
  const s = mg.peng;
  if (!s || !s.birds[playerId] || (s.phase !== "live" && s.phase !== "prep")) return;
  drop(mg, playerId, ctx, true);
  if (aliveOf(s).length <= 1) win(mg, ctx);
}

/** A phone / the TV (re)opened the minigame. playerId is null for the TV. */
function onHello(mg, send, ctx, playerId) {
  const s = mg.peng;
  if (!s?.startAt) return;
  if (s.birds[playerId]) s.birds[playerId].down = false; // a reloaded phone holds nothing
  send("peng:go", goPayload(mg, ctx.now()));
  if (playerId == null) send("peng:state", statePayload(s, ctx.now()));
}

// ---------------------------------------------------------------- results

/** Best first: still on the ice, then the last to fall. */
const rankedOf = (s) => [...aliveOf(s), ...s.fallen.map((f) => f.id).reverse()];

function resolveLosers(mg) {
  const ranked = rankedOf(mg.peng);
  const n = losersFor(ranked.length);
  return n ? ranked.slice(-n) : [];
}
const resolveWinner = (mg) => (aliveOf(mg.peng).length === 1 ? aliveOf(mg.peng)[0] : null);

function buildResults(mg) {
  const s = mg.peng;
  const ranked = rankedOf(s);
  return {
    minigameScores: Object.fromEntries(ranked.map((id, k) => [id, ranked.length - k])),
    penguins: {
      order: s.order,
      ranked,
      winnerId: resolveWinner(mg),
      seconds: Object.fromEntries(ranked.map((id) => [id, s.fallen.find((f) => f.id === id)?.at ?? r1(s.t)])),
      pushed: Object.fromEntries(ranked.map((id) => [id, s.birds[id].pushed])),
    },
  };
}

// ---------------------------------------------------------------- bots

/**
 * Should a test bot hold the button right now? `mood` is its own little memory.
 * It runs back when it is near the edge, otherwise at whoever is closest, when
 * the arrow points about the right way.
 */
function botHold(mg, id, mood) {
  const s = mg.peng;
  const me = s?.birds[id];
  if (!me || me.out || s.phase !== "live") return false;
  const r = radiusAt(s.t);
  const out = Math.hypot(me.x, me.y) / r;
  const speedOut = (me.x * me.vx + me.y * me.vy) / (Math.hypot(me.x, me.y) || 1);
  if (me.down) {
    const facingOut = Math.cos(me.a) * me.x + Math.sin(me.a) * me.y > 0;
    return s.t < mood.until && !(facingOut && (out > 0.62 || speedOut > 45));
  }
  let tx = -me.x;
  let ty = -me.y;
  const safe = out < 0.55;
  if (safe) {
    const prey = aliveOf(s).filter((x) => x !== id).map((x) => s.birds[x]).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    if (!prey) return false;
    tx = prey.x - me.x;
    ty = prey.y - me.y;
  }
  const off = Math.abs(((Math.atan2(ty, tx) - me.a + Math.PI * 5) % TAU) - Math.PI);
  if (off > (safe ? 0.3 : 0.6)) return false;
  mood.until = s.t + (safe ? 0.45 + rand01() * 0.5 : 0.5);
  return true;
}

module.exports = {
  ID,
  CONFIG,
  PHYS,
  WAVE,
  MELT,
  TOTAL_DURATION_MS,
  losersFor,
  radiusAt,
  tiltAt,
  bigAt,
  step,
  buildContest,
  onStart,
  onSync,
  onClientEvent,
  onPlayerLeft,
  onHello,
  resolveLosers,
  resolveWinner,
  buildResults,
  botHold,
};
