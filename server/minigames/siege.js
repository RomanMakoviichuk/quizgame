/**
 * «Передряга» (id: siege) — team artillery, server-authoritative physics.
 *
 * Trigger: at least one player got the quiz question wrong; everybody in the
 * pool plays (2-8), shuffled into two teams. An odd count is fine: the smaller
 * team gets a second ball («подвійний заряд») every turn, so both fire equally.
 *
 * Two castles on hills: a wall with one cannon per player and a tower with the
 * crown on top. MAX_TURNS turns: everybody aims during the same AIM_MS (angle +
 * power on the phone, one shot), then all the balls fly at once. The first crown
 * destroyed decides the game; after the last turn the team that did more damage
 * to the other castle wins (it does not matter whose ball did it: hitting your
 * own castle helps the enemy). Equal damage = draw, nobody loses a life.
 *
 * World: W x H units, y goes UP from the bottom. The ground is two heights per
 * column — dirt, and stone standing on it. An explosion cuts a circle out and
 * whatever was above falls down, so the whole state is just those two arrays.
 * A narrow wall in the middle (BARRIER) can't be destroyed: it stops flat direct shots.
 *
 * A volley is computed at once, when aiming closes (simulate()), and sent to the
 * TV as paths + timed events; the TV only plays it back on the server clock (a
 * pause or a reload can't break it). Phones never get the wind, the paths or the
 * dotted preview: those go to the display only.
 *
 * Special ball: every turn one player of each team gets the same kind:
 *   cluster — splits into four at the top of its flight
 *   drill   — digs through ground and walls, explodes deep inside
 *   delay   — bounces, lies for a moment, then a big explosion
 */
const crypto = require("crypto");

const ID = "siege";
const MIN_PLAYERS = 2;
const TEAMS = ["blue", "red"];
const OTHER = { blue: "red", red: "blue" };
const SPECIALS = ["cluster", "drill", "delay"];

const CONFIG = {
  PREP_MS: Number(process.env.SIEGE_PREP_MS) || 16000, // teams + rules
  READY_MS: 2200, // "Хід N", the new wind
  AIM_MS: Number(process.env.SIEGE_AIM_MS) || 10000,
  GRACE_MS: 450, // a shot released at the last moment may arrive a little late
  ALL_IN_MS: 500, // everybody has fired: launch after this
  FUSE_MS: 400, // from "launch" to the balls leaving the barrels
  AFTER_MS: 1100, // the dust settles after the last explosion
  RESULT_MS: 2200,
  MAX_TURNS: Number(process.env.SIEGE_TURNS) || 10,
  POWER_CYCLE_MS: 1700, // the power bar runs 0 -> full, then drops to zero
  MIN_POWER: 0.05,
  DOTS_PART: 0.2, // how much of the flight the dotted line shows
  AIM_EVERY_MS: 90, // per player: live barrel updates are throttled
  WIND_MAX: 10,
};

const W = 400;
const H = 225;
const PHYS = {
  G: 45,
  SPEED_MIN: 40,
  SPEED_MAX: 155,
  DT: 1 / 60,
  SAMPLE: 2, // every 2nd step goes into the path (30 points a second)
  MAX_FLIGHT_S: 12,
  BALL_R: 2.2,
  COLLIDE: 7, // two enemy balls closer than this blow up in the air
  MUZZLE: 9,
  CROWN_R: 6,
  STONE: 0.8, // stone gives way less than dirt
  BEDROCK: 6,
  DRILL_DEPTH: 24,
  DRILL_SPEED: 70,
  DELAY_S: 1.5,
  SPLIT_DVX: [-21, -7, 7, 21],
  DOUBLE_SPREAD: 1.6, // degrees between the two balls of a double shot
};
const BLAST = {
  normal: { r: 13, dmg: 34 },
  cluster: { r: 13, dmg: 34 }, // not split yet (hit something on the way up)
  frag: { r: 8.5, dmg: 17 },
  drill: { r: 16, dmg: 40 },
  delay: { r: 20, dmg: 46 },
  air: { r: 9, dmg: 20 },
};
const WALL_POINTS = 1 / 20; // stone units destroyed -> damage points
const FALL_DMG = 0.6; // crown damage per unit it drops

/** Bigger teams fire more balls, so the crown is tougher. */
const crownHp = (teamSize) => 80 + 55 * teamSize;

const VOLLEY_MAX_MS = CONFIG.FUSE_MS + PHYS.MAX_FLIGHT_S * 1000 + CONFIG.AFTER_MS;
// server hard stop
const TOTAL_DURATION_MS =
  CONFIG.PREP_MS + CONFIG.MAX_TURNS * (CONFIG.READY_MS + CONFIG.AIM_MS + CONFIG.GRACE_MS + VOLLEY_MAX_MS + CONFIG.RESULT_MS) + 8000;

const rand01 = () => crypto.randomInt(0, 1_000_000) / 1_000_000;
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Two teams, sizes differ by one at most; which side gets the extra player is random. */
function makeTeams(ids) {
  const s = shuffle(ids);
  const cut = s.length % 2 && crypto.randomInt(0, 2) ? Math.ceil(s.length / 2) : Math.floor(s.length / 2);
  return { blue: s.slice(0, cut), red: s.slice(cut) };
}

// ---------------------------------------------------------------- the world

const CROWN_X = 22;
const CANNON_X = [50, 74, 98, 122]; // back to front
const BARRIER = { x0: 195, x1: 205, up: 68 }; // `up`: its top above the castle hills
const inBarrier = (x) => x >= BARRIER.x0 && x < BARRIER.x1;
const SLOTS = { 1: [2], 2: [1, 3], 3: [1, 2, 3], 4: [0, 1, 2, 3] };

function makeWorld(teams, rng = rand01) {
  const hill = 52 + rng() * 14;
  const valley = 24 + rng() * 14;
  const middle = 56 + rng() * 26; // the mound under the barrier
  const ease = (t) => (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2;
  const dirt = new Array(W);
  const stone = new Array(W).fill(0);
  for (let x = 0; x < W / 2; x++) {
    let d = hill + (valley - hill) * ease((x - 138) / 22);
    if (x > 160) d = valley + (middle - valley) * ease((x - 160) / 36);
    if (x > 138) d += 1.2 * Math.sin(x * 0.31) + 0.8 * Math.sin(x * 0.83);
    let s = 0;
    if (x >= 12 && x < 32) s = 66 + (x < 15 || x >= 29 ? 5 : 0); // the tower
    else if (x >= 32 && x < 38) s = 30;
    else if (x >= 38 && x < 134) {
      const step = Math.floor((x - 38) / 24);
      s = 36 - step * 4 + ((x - 38) % 24 >= 21 ? 3 : 0); // the wall goes down towards the enemy, a merlon at each step
    }
    if (inBarrier(x)) s = hill + BARRIER.up - d;
    dirt[x] = dirt[W - 1 - x] = d;
    stone[x] = stone[W - 1 - x] = s;
  }
  const world = { dirt, stone, crowns: {}, cannons: {} };
  const hp = crownHp(Math.max(teams.blue.length, teams.red.length));
  for (const team of TEAMS) {
    const mirror = (x) => (team === "blue" ? x : W - x);
    world.crowns[team] = { x: mirror(CROWN_X), y: 0, hp, max: hp };
    teams[team].forEach((id, i) => {
      world.cannons[id] = { team, x: mirror(CANNON_X[(SLOTS[teams[team].length] || SLOTS[4])[i]]), y: 0 };
    });
  }
  settle(world);
  return world;
}

const topAt = (w, x) => {
  const i = Math.floor(x);
  return i < 0 || i >= W ? 0 : w.dirt[i] + w.stone[i];
};
function avgTop(w, x, half) {
  let sum = 0;
  let n = 0;
  for (let i = Math.floor(x) - half; i <= Math.floor(x) + half; i++) {
    if (i < 0 || i >= W) continue;
    sum += w.dirt[i] + w.stone[i];
    n++;
  }
  return n ? sum / n : 0;
}

/** The crowns and the cannons stand on whatever is left under them. Returns how far each crown fell. */
function settle(w) {
  const fell = {};
  for (const team of TEAMS) {
    const c = w.crowns[team];
    const y = avgTop(w, c.x, 4) + PHYS.CROWN_R - 1;
    fell[team] = Math.max(0, c.y - y);
    c.y = y;
  }
  for (const c of Object.values(w.cannons)) c.y = avgTop(w, c.x, 3);
  return fell;
}

/** Cuts a circle out of the columns; returns the patch and the stone lost per side. */
function carve(w, x, y, r) {
  const rs = r * PHYS.STONE;
  const x0 = clamp(Math.floor(x - r), 0, W);
  const x1 = clamp(Math.ceil(x + r), 0, W);
  const lost = { blue: 0, red: 0 };
  const cut = (from, to, half) => Math.max(0, Math.min(to, y + half) - Math.max(from, y - half));
  const half = (rad, dx) => (Math.abs(dx) >= rad ? 0 : Math.sqrt(rad * rad - dx * dx));
  for (let i = x0; i < x1; i++) {
    if (inBarrier(i)) continue;
    const dx = i + 0.5 - x;
    const d = w.dirt[i];
    const s = w.stone[i];
    const hd = half(r, dx);
    const hs = half(rs, dx);
    const cutS = hs ? cut(d, d + s, hs) : 0;
    const cutD = hd ? Math.min(cut(0, d, hd), Math.max(0, d - PHYS.BEDROCK)) : 0;
    w.stone[i] = Math.max(0, s - cutS);
    w.dirt[i] = d - cutD;
    lost[i < W / 2 ? "blue" : "red"] += cutS;
  }
  return { x0, x1, lost };
}

const patchOf = (w, x0, x1) => ({ x0, d: w.dirt.slice(x0, x1).map(r1), s: w.stone.slice(x0, x1).map(r1) });
const crownsOf = (w) =>
  Object.fromEntries(TEAMS.map((t) => [t, { x: w.crowns[t].x, y: r1(w.crowns[t].y), hp: Math.max(0, Math.ceil(w.crowns[t].hp)), max: w.crowns[t].max }]));
const cannonsOf = (w) => Object.fromEntries(Object.entries(w.cannons).map(([id, c]) => [id, { team: c.team, x: c.x, y: r1(c.y) }]));
const worldPayload = (w) => ({ w: W, h: H, barrier: BARRIER, dirt: w.dirt.map(r1), stone: w.stone.map(r1), crowns: crownsOf(w), cannons: cannonsOf(w) });

// ---------------------------------------------------------------- ballistics

/** A ball leaving a cannon. angle: degrees above the horizon, towards the enemy. */
function launch(cannon, angle, power) {
  const a = (clamp(angle, 0, 90) * Math.PI) / 180;
  const dir = cannon.team === "blue" ? 1 : -1;
  const v = PHYS.SPEED_MIN + (PHYS.SPEED_MAX - PHYS.SPEED_MIN) * clamp(power, 0, 1);
  return {
    x: cannon.x + dir * Math.cos(a) * PHYS.MUZZLE,
    y: cannon.y + 4 + Math.sin(a) * PHYS.MUZZLE,
    vx: dir * Math.cos(a) * v,
    vy: Math.sin(a) * v,
  };
}

const step = (b, wind, dt = PHYS.DT) => {
  b.vx += wind * dt;
  b.vy -= PHYS.G * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
};
const isOut = (b) => b.x < -70 || b.x > W + 70 || b.y < -5;

/** One plain ball without touching the world: its points up to the first hit. */
function trace(w, cannon, angle, power, wind) {
  const b = launch(cannon, angle, power);
  const pts = [[b.x, b.y]];
  for (let i = 0; i < PHYS.MAX_FLIGHT_S / PHYS.DT; i++) {
    if (isOut(b) || b.y <= topAt(w, b.x)) break;
    step(b, wind);
    pts.push([b.x, b.y]);
  }
  return pts;
}

/** The dotted line on the TV: the first DOTS_PART of the flight, nothing more. */
function dotsFor(w, cannon, angle, power, wind) {
  const pts = trace(w, cannon, angle, power, wind);
  const n = Math.min(pts.length, Math.max(2, Math.floor(pts.length * CONFIG.DOTS_PART))); // one point only: the muzzle is buried
  const every = Math.max(1, Math.round(n / 9));
  const out = [];
  for (let i = 0; i < n; i += every) out.push(r1(pts[i][0]), r1(pts[i][1]));
  return out;
}

/**
 * The whole volley. shots: [{ id, team, angle, power, type }]. Changes `w`.
 * Returns { shells: [{ n, owner, team, type, born, end, path: [x, y, …] }],
 *           events: [{ t, kind, x, y, r, patch, crowns, cannons, damage… }],
 *           ms, byPlayer: { id: { dealt, own, crown } }, taken: { blue, red } }
 */
function simulate(w, shots, wind) {
  const shells = [];
  const events = [];
  const byPlayer = {};
  const taken = { blue: 0, red: 0 };
  let t = 0;
  let over = false;

  const spawn = (s) => {
    const shell = { n: shells.length, alive: true, contactAt: null, dug: 0, digging: false, resting: false, bornT: t, path: [], ...s };
    shells.push(shell);
    return shell;
  };
  const ms = () => Math.round(t * 1000);
  const mark = (s) => s.path.push(r1(s.x), r1(s.y));
  const kill = (s) => {
    s.alive = false;
    s.endT = t;
    mark(s);
  };

  /** `owners`: whose balls did it (two of them after a collision in the air: each gets half). */
  function explode(kind, x, y, owners) {
    const { r, dmg } = BLAST[kind];
    const { x0, x1, lost } = carve(w, x, y, r);
    const dealt = { blue: lost.blue * WALL_POINTS, red: lost.red * WALL_POINTS };
    const crownHit = { blue: 0, red: 0 };
    for (const team of TEAMS) {
      const c = w.crowns[team];
      const far = Math.max(0, Math.hypot(c.x - x, c.y - y) - PHYS.CROWN_R);
      crownHit[team] = dmg * clamp(1 - far / (r * 1.4), 0, 1);
    }
    const fell = settle(w);
    for (const team of TEAMS) {
      const c = w.crowns[team];
      crownHit[team] = Math.min(Math.max(0, c.hp), crownHit[team] + (fell[team] > 1 ? fell[team] * FALL_DMG : 0));
      c.hp -= crownHit[team];
      if (c.hp < 0.5) c.hp = 0;
      dealt[team] += crownHit[team];
      taken[team] += dealt[team];
      for (const o of owners) {
        const p = (byPlayer[o.owner] ||= { dealt: 0, own: 0, crown: 0 });
        if (o.team === team) p.own += dealt[team] / owners.length;
        else {
          p.dealt += dealt[team] / owners.length;
          p.crown += crownHit[team] / owners.length;
        }
      }
    }
    events.push({
      t: ms(),
      kind,
      x: r1(x),
      y: r1(y),
      r,
      patch: patchOf(w, x0, x1),
      crowns: crownsOf(w),
      cannons: Object.fromEntries(Object.entries(w.cannons).map(([id, c]) => [id, r1(c.y)])),
      hit: { blue: Math.round(dealt.blue), red: Math.round(dealt.red) },
      crownHit: { blue: Math.round(crownHit.blue), red: Math.round(crownHit.red) },
    });
  }
  const boom = (s, kind = s.type) => {
    kill(s);
    explode(kind, s.x, s.y, [s]);
  };

  const touchesCrown = (s) => TEAMS.some((k) => Math.hypot(w.crowns[k].x - s.x, w.crowns[k].y - s.y) < PHYS.CROWN_R + PHYS.BALL_R);

  function split(s) {
    kill(s);
    events.push({ t: ms(), kind: "split", x: r1(s.x), y: r1(s.y), r: 0 });
    for (const dvx of PHYS.SPLIT_DVX) {
      mark(spawn({ owner: s.owner, team: s.team, type: "frag", x: s.x, y: s.y, vx: s.vx + dvx, vy: s.vy + 6 }));
    }
  }

  function bounce(s, px, py) {
    if (s.contactAt == null) s.contactAt = t;
    // a steep step (a wall) turns the ball back, flat ground throws it up
    const slope = (topAt(w, px + 2) - topAt(w, px - 2)) / 4;
    const len = Math.hypot(slope, 1);
    const nx = -slope / len;
    const ny = 1 / len;
    const vn = s.vx * nx + s.vy * ny;
    s.x = px;
    s.y = Math.max(py, topAt(w, px) + 0.1);
    if (vn < 0) {
      s.vx = (s.vx - 1.45 * vn * nx) * 0.7;
      s.vy = (s.vy - 1.45 * vn * ny) * 0.7;
    }
    if (Math.hypot(s.vx, s.vy) < 9) s.resting = true;
  }

  function move(s) {
    const px = s.x;
    const py = s.y;
    if (s.digging) {
      s.x += s.vx * PHYS.DT;
      s.y += s.vy * PHYS.DT;
      if (s.y <= topAt(w, s.x)) s.dug += PHYS.DRILL_SPEED * PHYS.DT;
      else step(s, wind, PHYS.DT / 2); // out of the other side: gravity again
      if (s.dug >= PHYS.DRILL_DEPTH || s.y < PHYS.BEDROCK || touchesCrown(s)) boom(s);
      return;
    }
    if (s.resting) s.y = Math.max(topAt(w, s.x) + 0.1, s.y - 60 * PHYS.DT);
    else step(s, wind);
    if (isOut(s)) return kill(s);
    if (s.type === "delay") {
      if (!s.resting && s.y <= topAt(w, s.x)) bounce(s, px, py);
      if (s.contactAt != null && t - s.contactAt >= PHYS.DELAY_S) boom(s);
      return;
    }
    if (touchesCrown(s)) return boom(s);
    if (s.y <= topAt(w, s.x)) {
      if (s.type !== "drill") return boom(s);
      const v = Math.hypot(s.vx, s.vy) || 1;
      s.digging = true;
      s.vx = (s.vx / v) * PHYS.DRILL_SPEED;
      s.vy = (s.vy / v) * PHYS.DRILL_SPEED;
      events.push({ t: ms(), kind: "dig", x: r1(s.x), y: r1(s.y), r: 0 });
      return;
    }
    if (s.type === "cluster" && s.vy <= 0) split(s);
  }

  for (const shot of shots) {
    const cannon = w.cannons[shot.id];
    if (!cannon) continue;
    const s = spawn({ owner: shot.id, team: cannon.team, type: shot.type || "normal", ...launch(cannon, shot.angle, shot.power) });
    mark(s);
  }

  for (let i = 1; i <= PHYS.MAX_FLIGHT_S / PHYS.DT && !over; i++) {
    t = i * PHYS.DT;
    const flying = shells.filter((s) => s.alive);
    if (!flying.length) break;
    for (const s of flying) {
      move(s);
      if (s.alive && i % PHYS.SAMPLE === 0) mark(s);
    }
    for (const a of flying) {
      for (const b of flying) {
        if (!a.alive || !b.alive || a.team !== "blue" || b.team !== "red" || a.digging || b.digging) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) >= PHYS.COLLIDE) continue;
        kill(a);
        kill(b);
        explode("air", (a.x + b.x) / 2, (a.y + b.y) / 2, [a, b]);
      }
    }
    // the first crown to go ends it: the balls still in the air don't count
    over = TEAMS.some((k) => w.crowns[k].hp <= 0);
  }
  for (const s of shells) if (s.alive) kill(s);
  return {
    shells: shells.map((s) => ({ n: s.n, owner: s.owner, team: s.team, type: s.type, born: Math.round(s.bornT * 1000), end: Math.round(s.endT * 1000), path: s.path })),
    events,
    ms: ms(),
    byPlayer,
    taken,
  };
}

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex }) {
  if (players.length < MIN_PLAYERS || players.length > 8) return null;
  if (!players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex))) return null;
  return { minigameId: ID, mode: "teams", roundIndex, contestantIds: players.map((p) => p.id) };
}

function onStart(mg) {
  const teams = makeTeams(mg.contestantIds);
  mg.siege = {
    phase: "prep", // prep | aim | fly | result | done
    teams,
    teamOf: Object.fromEntries(TEAMS.flatMap((t) => teams[t].map((id) => [id, t]))),
    world: makeWorld(teams),
    bag: [],
    turn: 0,
    wind: 0,
    kind: null, // this turn's special ball
    specials: {}, // playerId -> kind
    doubles: [],
    aimStart: 0,
    aimEnd: 0,
    aims: {}, // playerId -> { angle, power, at } — the live barrel on the TV
    shots: {}, // playerId -> { angle, power }
    volley: null,
    before: null, // the world as it was before the volley (a TV that reloads replays it)
    flyEnd: 0,
    last: null, // the last turn's result for the phones
    taken: { blue: 0, red: 0 },
    stats: Object.fromEntries(mg.contestantIds.map((id) => [id, { dealt: 0, own: 0, crown: 0 }])),
    outcome: null,
  };
}

const scoreOf = (s) => ({ blue: Math.round(s.taken.red), red: Math.round(s.taken.blue) }); // damage done = damage the other castle took

const goPayload = (s, now) => ({
  serverNow: now,
  startAt: s.startAt,
  teams: s.teams,
  turns: CONFIG.MAX_TURNS,
  aimMs: CONFIG.AIM_MS,
  powerCycleMs: CONFIG.POWER_CYCLE_MS,
  minPower: CONFIG.MIN_POWER,
});
// goes to the phones too: no wind here
const turnPayload = (s, now) => ({
  serverNow: now,
  turn: s.turn,
  turns: CONFIG.MAX_TURNS,
  aimStart: s.aimStart,
  aimEnd: s.aimEnd,
  specials: { ...s.specials },
  doubles: [...s.doubles],
  locked: Object.keys(s.shots),
});
const volleyPayload = (s, now) => ({ serverNow: now, turn: s.turn, startAt: s.flyStart, endAt: s.flyEnd, shells: s.volley.shells, events: s.volley.events });

function onSync(mg, nowTs, ctx) {
  const s = mg.siege;
  s.startAt = nowTs + CONFIG.PREP_MS;
  ctx.emitAll("siege:go", goPayload(s, nowTs));
  ctx.emitDisplay("siege:world", worldPayload(s.world));
  ctx.setTimer(() => startTurn(mg, ctx), CONFIG.PREP_MS);
}

function nextWind(prev) {
  let w;
  do w = crypto.randomInt(-CONFIG.WIND_MAX, CONFIG.WIND_MAX + 1);
  while (Math.abs(w - prev) < 2);
  return w;
}

function startTurn(mg, ctx) {
  const s = mg.siege;
  if (s.phase === "done") return;
  const now = ctx.now();
  s.turn += 1;
  s.phase = "aim";
  s.wind = nextWind(s.wind);
  s.shots = {};
  s.aims = {};
  s.volley = null;
  if (!s.bag.length) s.bag = shuffle(SPECIALS);
  s.kind = s.bag.pop();
  s.specials = {};
  s.doubles = [];
  const online = new Set(ctx.players().filter((p) => !p.disconnected).map((p) => p.id));
  const here = Object.fromEntries(TEAMS.map((t) => [t, s.teams[t].filter((id) => online.has(id))]));
  for (const team of TEAMS) {
    const list = here[team];
    if (!list.length) continue;
    s.specials[list[(s.turn - 1) % list.length]] = s.kind;
    const extra = Math.min(list.length, here[OTHER[team]].length - list.length);
    for (let k = 0; k < extra; k++) s.doubles.push(list[(s.turn + k) % list.length]);
  }
  s.aimStart = now + CONFIG.READY_MS;
  s.aimEnd = s.aimStart + CONFIG.AIM_MS;
  ctx.emitDisplay("siege:wind", { turn: s.turn, wind: s.wind });
  ctx.emitAll("siege:turn", turnPayload(s, now));
  ctx.setTimer(() => fireAll(mg, ctx), s.aimEnd + CONFIG.GRACE_MS - now);
}

function shotList(s) {
  const out = [];
  for (const [id, shot] of Object.entries(s.shots)) {
    const type = s.specials[id] || "normal";
    if (!s.doubles.includes(id)) out.push({ id, ...shot, type });
    else {
      out.push({ id, power: shot.power, angle: clamp(shot.angle + PHYS.DOUBLE_SPREAD, 0, 90), type });
      out.push({ id, power: shot.power, angle: clamp(shot.angle - PHYS.DOUBLE_SPREAD, 0, 90), type: "normal" });
    }
  }
  return out;
}

function fireAll(mg, ctx) {
  const s = mg.siege;
  if (s.phase !== "aim") return;
  s.phase = "fly";
  s.before = worldPayload(s.world);
  s.volley = simulate(s.world, shotList(s), s.wind);
  for (const team of TEAMS) s.taken[team] += s.volley.taken[team];
  for (const [id, d] of Object.entries(s.volley.byPlayer)) for (const k of Object.keys(d)) s.stats[id][k] += d[k];
  const now = ctx.now();
  s.flyStart = now + CONFIG.FUSE_MS;
  s.flyEnd = s.flyStart + s.volley.ms + CONFIG.AFTER_MS;
  ctx.emitDisplay("siege:volley", volleyPayload(s, now));
  ctx.emitAll("siege:fly", { turn: s.turn, serverNow: now, endAt: s.flyEnd });
  ctx.setTimer(() => showResult(mg, ctx), s.flyEnd - now);
}

function showResult(mg, ctx) {
  const s = mg.siege;
  if (s.phase !== "fly") return;
  s.phase = "result";
  const shots = {};
  for (const id of mg.contestantIds) {
    const d = s.volley.byPlayer[id];
    shots[id] = { fired: !!s.shots[id], dealt: Math.round(d?.dealt || 0), own: Math.round(d?.own || 0), crown: Math.round(d?.crown || 0) };
  }
  s.last = { turn: s.turn, turns: CONFIG.MAX_TURNS, crowns: crownsOf(s.world), score: scoreOf(s), shots };
  ctx.emitAll("siege:result", s.last);
  const over = s.turn >= CONFIG.MAX_TURNS || TEAMS.some((t) => s.world.crowns[t].hp <= 0);
  ctx.setTimer(() => (over ? finish(mg, ctx) : startTurn(mg, ctx)), CONFIG.RESULT_MS);
}

function finish(mg, ctx) {
  mg.siege.phase = "done";
  ctx.resolveNow();
}

// events -------------------------------------------------------------------

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function onClientEvent(mg, playerId, name, data, ctx) {
  const s = mg.siege;
  if (!s || !s.teamOf[playerId] || s.phase !== "aim" || s.shots[playerId]) return;
  if (name !== "siege:aim" && name !== "siege:fire") return;
  const now = ctx.now();
  const angle = num(data?.angle);
  const power = num(data?.power);
  if (angle == null || angle < 0 || angle > 90 || (power != null && (power < 0 || power > 1))) return;

  if (name === "siege:aim") {
    const prev = s.aims[playerId];
    if (prev && now - prev.at < CONFIG.AIM_EVERY_MS) return;
    s.aims[playerId] = { angle, power, at: now };
    ctx.emitDisplay("siege:aim", aimPayload(s, playerId, angle, power));
    return;
  }
  if (Number(data?.turn) !== s.turn || power == null || power < CONFIG.MIN_POWER) return;
  if (now < s.aimStart || now > s.aimEnd + CONFIG.GRACE_MS) return;
  s.shots[playerId] = { angle, power };
  s.aims[playerId] = { angle, power, at: now };
  ctx.emitDisplay("siege:aim", aimPayload(s, playerId, angle, power));
  ctx.emitAll("siege:locked", { turn: s.turn, ids: Object.keys(s.shots) });
  const waiting = ctx.players().some((p) => s.teamOf[p.id] && !p.disconnected && !s.shots[p.id]);
  if (!waiting) ctx.setTimer(() => fireAll(mg, ctx), CONFIG.ALL_IN_MS);
}

/** The barrel follows the finger; the dotted line comes only with the power (while the button is held). */
function aimPayload(s, id, angle, power) {
  return { id, angle: r1(angle), power, dots: power == null ? null : dotsFor(s.world, s.world.cannons[id], angle, power, s.wind) };
}

/** Somebody left for good: an empty team has lost. */
function onPlayerLeft(mg, playerId, ctx) {
  const s = mg.siege;
  if (!s || s.phase === "done" || !s.teamOf[playerId]) return;
  const here = new Set(ctx.players().map((p) => p.id));
  here.delete(playerId);
  const empty = TEAMS.filter((t) => !s.teams[t].some((id) => here.has(id)));
  if (!empty.length) return;
  s.outcome = { winner: empty.length === 2 ? "draw" : OTHER[empty[0]], reason: "left" };
  finish(mg, ctx);
}

/** A phone / the TV (re)opened the minigame. playerId is null for the TV. */
function onHello(mg, send, ctx, playerId) {
  const s = mg.siege;
  if (!s?.startAt) return;
  const now = ctx.now();
  const tv = playerId == null;
  send("siege:go", goPayload(s, now));
  if (tv) send("siege:world", s.phase === "fly" ? s.before : worldPayload(s.world));
  if (s.last) send("siege:result", s.last);
  if (!s.turn) return;
  if (tv) send("siege:wind", { turn: s.turn, wind: s.wind });
  if (s.phase === "result") return;
  send("siege:turn", turnPayload(s, now));
  if (s.phase === "aim" && tv) for (const [id, a] of Object.entries(s.aims)) send("siege:aim", aimPayload(s, id, a.angle, a.power));
  if (s.phase === "fly") {
    if (tv) send("siege:volley", volleyPayload(s, now));
    send("siege:fly", { turn: s.turn, serverNow: now, endAt: s.flyEnd });
  }
}

// ---------------------------------------------------------------- results

/** A destroyed crown decides; otherwise (or both at the same instant) the damage done. */
function decide(crowns, taken) {
  const dead = TEAMS.filter((t) => crowns[t].hp <= 0);
  if (dead.length === 1) return { winner: OTHER[dead[0]], reason: "crown" };
  const blue = Math.round(taken.red);
  const red = Math.round(taken.blue);
  return { winner: blue === red ? "draw" : blue > red ? "blue" : "red", reason: "damage" };
}
const outcomeOf = (mg) => (mg.siege.outcome ||= decide(mg.siege.world.crowns, mg.siege.taken));

function resolveLosers(mg) {
  const { winner } = outcomeOf(mg);
  return winner === "draw" ? [] : [...mg.siege.teams[OTHER[winner]]];
}

function buildResults(mg) {
  const s = mg.siege;
  const stats = Object.fromEntries(Object.entries(s.stats).map(([id, d]) => [id, { dealt: Math.round(d.dealt), own: Math.round(d.own), crown: Math.round(d.crown) }]));
  return {
    minigameScores: Object.fromEntries(Object.entries(stats).map(([id, d]) => [id, d.dealt])),
    siege: { teams: s.teams, ...outcomeOf(mg), score: scoreOf(s), turn: s.turn, stats, world: worldPayload(s.world) },
  };
}

// ---------------------------------------------------------------- bots

/** A test bot's shot: finds one that lands by the enemy crown, then misses by `error`. */
function botShot(mg, playerId, error = 0.05) {
  const s = mg.siege;
  const cannon = s?.world.cannons[playerId];
  if (!cannon) return null;
  const target = s.world.crowns[OTHER[cannon.team]];
  let best = null;
  for (const base of [38, 50, 62, 72]) {
    const angle = base + rand01() * 8 - 4;
    for (let power = 0.3; power <= 1; power += 0.02) {
      const end = trace(s.world, cannon, angle, power, s.wind).at(-1);
      const miss = Math.hypot(end[0] - target.x, end[1] - target.y);
      if (!best || miss < best.miss) best = { angle, power, miss };
    }
  }
  const noise = () => rand01() + rand01() - 1; // -1..1, mostly near 0
  return { angle: clamp(best.angle + noise() * error * 60, 5, 88), power: clamp(best.power + noise() * error * 1.6, 0.1, 1) };
}

module.exports = {
  ID,
  CONFIG,
  PHYS,
  BARRIER,
  BLAST,
  W,
  H,
  TOTAL_DURATION_MS,
  makeTeams,
  makeWorld,
  carve,
  settle,
  topAt,
  launch,
  trace,
  dotsFor,
  simulate,
  decide,
  crownHp,
  botShot,
  buildContest,
  onStart,
  onSync,
  onClientEvent,
  onPlayerLeft,
  onHello,
  resolveLosers,
  buildResults,
};
