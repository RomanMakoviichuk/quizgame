/**
 * The ice floe of «Пінгвіни на крижині» on the TV (canvas). It only draws: the
 * positions, the slope and the melting come from the server
 * (server/minigames/penguins.js), PLAY_LAG_MS behind it so the movement is smooth.
 *
 *   const scene = createPenguinScene(canvas, { onHit })
 *   scene.setCrew({ order, names, r0 })
 *   scene.push(state)          // peng:state
 *   scene.fall(out)            // peng:out — the splash
 *   scene.wave(dir)            // a big wave is coming
 *   scene.crown(id)            // the winner dances
 *   scene.destroy()
 *
 * drawPenguin() is shared with the phone, which shows its own penguin.
 */
import gameClock from "./gameClock";
import { blitPenguin, createMotion, moveMotion, penguinFailed, preparePenguin, renderPenguins } from "./penguin3d";

export const PENGUIN_COLORS = ["#ff4d4d", "#3d9bff", "#ffd23a", "#4fd068", "#c56bff", "#ff8f2b", "#35e0d0", "#ff7ac0"];

const PLAY_LAG_MS = 100; // longer than the gap between two states; with the network about VIEW_LAG_S of the server
const SQUASH = 0.56; // the camera looks down at the ice at an angle
const TILT_VIEW = 0.34; // how much of the slope is seen
const FALL_MS = 700;
const TRACK_MS = 3500;
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, k) => a + (b - a) * k;
const TAU = Math.PI * 2;

// Without WebGL: the same penguin rendered into pictures (see public/assets/minigames/penguins/README.md).
// DIRS turns from "towards the viewer" to "away" (the left half is mirrored), standing and RUN phases
// of a step. The scarf is a separate grey sheet, tinted with the player's colour here.
const SPRITE = { W: 176, H: 200, ROW: 16, DIRS: 25, RUN: 6, FOOT: 0.885, UNIT: 0.172 };
let sheets = null;
let tint = null;
function loadSheets() {
  sheets = ["penguin", "scarf"].map((n) => {
    const img = new Image();
    img.src = `/assets/minigames/penguins/${n}.webp`;
    return img;
  });
  tint = document.createElement("canvas");
  tint.width = SPRITE.W;
  tint.height = SPRITE.H;
}

function drawPicture(ctx, u, { a, run = 0, phase = 0, breath = 0, flap = 0, color, tumble = 0 }) {
  if (!sheets) loadSheets();
  if (!sheets.every((i) => i.complete && i.naturalWidth)) return;
  const { W, H, ROW, DIRS, RUN, FOOT, UNIT } = SPRITE;
  let turn = Math.PI / 2 - a; // 0 = towards the viewer, + = to the right
  turn -= Math.round(turn / TAU) * TAU;
  const mirrored = turn < 0;
  const dir = Math.round((Math.abs(turn) / Math.PI) * (DIRS - 1));
  // a mirrored step starts with the other foot, so turning through the middle doesn't skip
  const step = run > 0.5 || flap > 0.5 ? 1 + ((Math.floor((phase / TAU) * RUN) + (mirrored ? RUN / 2 : 0)) % RUN) : 0;
  const n = step * DIRS + dir;
  const sx = (n % ROW) * W;
  const sy = Math.floor(n / ROW) * H;
  const g = tint.getContext("2d");
  g.globalCompositeOperation = "copy";
  g.drawImage(sheets[1], sx, sy, W, H, 0, 0, W, H);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(sheets[1], sx, sy, W, H, 0, 0, W, H);
  g.globalCompositeOperation = "destination-over";
  g.drawImage(sheets[0], sx, sy, W, H, 0, 0, W, H);
  const k = u * UNIT;
  ctx.save();
  if (tumble) {
    ctx.translate(0, -11 * u);
    ctx.rotate(tumble);
    ctx.translate(0, 11 * u);
  }
  ctx.scale(mirrored ? -k : k, k * (step ? 1 : 1 + Math.sin(breath * 1.9) * 0.008));
  ctx.drawImage(tint, -W / 2, -H * FOOT);
  ctx.restore();
}

/** One penguin in a `pose` (penguin3d.js) with its feet at (0, 0), about 27 units tall, `u` pixels per unit. */
export function drawPenguin(ctx, u, pose) {
  preparePenguin();
  if (penguinFailed()) drawPicture(ctx, u, pose);
  else if (renderPenguins([pose], u)) blitPenguin(ctx, 0, u);
}

export function createPenguinScene(canvas, { onHit } = {}) {
  const ctx = canvas.getContext("2d");
  const lite = document.documentElement.classList.contains("lite");
  let W = 1;
  let H = 1;
  let s = 1; // pixels per unit
  let cx = 0;
  let cy = 0;
  let sky = null;
  let crew = { order: [], names: {}, r0: 100 };
  let states = [];
  let offset = null; // server clock minus ours, without the network delay
  let best = null; // the offset the clocks say; `offset` follows it
  let hits = []; // blows waiting for the moment they are seen
  let lastQ = -1;
  let parts = [];
  const falls = {}; // id -> { x, y, at }
  const berths = {}; // id -> the direction from the floe where it floats
  const motion = {}; // id -> how it moves (penguin3d.js)
  let drawn = false; // renderPenguins worked for this frame
  let big = null; // { dir, at }
  let winner = null;
  let shake = 0;
  let alive = true;
  let raf = 0;
  let last = performance.now();
  let skew = null; // game time minus frame time
  let tracks = []; // scratches on the ice: { x, y, a, at }
  // the uneven edge of the ice: the same all game long
  const EDGE = Array.from({ length: 48 }, (_, i) => 1 + 0.022 * Math.sin(i * 1.7) + 0.016 * Math.sin(i * 3.9 + 1));
  const SNOW = Array.from({ length: 46 }, () => {
    const a = rand(0, TAU);
    const d = Math.sqrt(Math.random()) * 0.94;
    return [Math.cos(a) * d, Math.sin(a) * d, rand(0.4, 2.2)];
  });
  const CRACKS = Array.from({ length: 7 }, (_, i) => ({ a: i * 0.93 + 0.3, from: rand(0.2, 0.5), to: rand(0.75, 0.97), bend: rand(-0.14, 0.14) }));

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = lite ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
    W = canvas.width = Math.max(1, Math.round(r.width * dpr));
    H = canvas.height = Math.max(1, Math.round(r.height * dpr));
    s = Math.min(W / 290, H / 188);
    cx = W / 2;
    cy = H * 0.57;
    sky = document.createElement("canvas");
    sky.width = W;
    sky.height = H;
    const g = sky.getContext("2d");
    const bg = g.createLinearGradient(0, 0, 0, H * 0.4);
    bg.addColorStop(0, "#060a1c");
    bg.addColorStop(1, "#1d3a5c");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(230,240,255,${rand(0.2, 0.9)})`;
      g.fillRect(rand(0, W), rand(0, H * 0.24), rand(1, 2.4), rand(1, 2.4));
    }
    // northern lights
    [["80,255,170", 0.1], ["90,190,255", 0.15], ["190,110,255", 0.07]].forEach(([c, y], k) => {
      for (let x = 0; x < W; x += 5) {
        const top = H * (y + 0.035 * Math.sin((x / W) * 7 + k * 2) + 0.02 * Math.sin((x / W) * 17 + k));
        const len = H * (0.1 + 0.05 * Math.sin((x / W) * 11 + k * 3));
        const l = g.createLinearGradient(0, top - len, 0, top + len * 0.3);
        l.addColorStop(0, `rgba(${c},0)`);
        l.addColorStop(0.8, `rgba(${c},0.17)`);
        l.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = l;
        g.fillRect(x, top - len, 5, len * 1.3);
      }
    });
    // icebergs on the horizon
    const hy = H * 0.27;
    [[0.08, 0.09, 0.1], [0.2, 0.05, 0.05], [0.8, 0.07, 0.08], [0.93, 0.1, 0.12]].forEach(([x, w, h]) => {
      g.fillStyle = "#5c86a8";
      g.beginPath();
      g.moveTo((x - w) * W, hy);
      g.lineTo((x - w * 0.5) * W, hy - h * 0.7 * H);
      g.lineTo((x - w * 0.1) * W, hy - h * 0.55 * H);
      g.lineTo((x + w * 0.2) * W, hy - h * H);
      g.lineTo((x + w) * W, hy);
      g.fill();
      g.fillStyle = "rgba(10,30,60,0.35)";
      g.beginPath();
      g.moveTo((x + w * 0.2) * W, hy - h * H);
      g.lineTo((x + w) * W, hy);
      g.lineTo((x + w * 0.1) * W, hy);
      g.fill();
    });
    const sea = g.createLinearGradient(0, hy, 0, H);
    sea.addColorStop(0, "#20506f");
    sea.addColorStop(0.35, "#10395a");
    sea.addColorStop(1, "#051a33");
    g.fillStyle = sea;
    g.fillRect(0, hy, W, H - hy);
  }
  resize();
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(canvas);

  const add = (p) => parts.length < (lite ? 120 : 380) && parts.push({ age: 0, ...p });
  const bob = (t) => Math.sin(t / 900) * 2.2;

  /** Ice coordinates (h units above the ice) -> the screen. */
  let view = { tilt: [0, 0], bob: 0 };
  const P = (x, y, h = 0) => {
    const up = -(view.tilt[0] * x + view.tilt[1] * y) * TILT_VIEW + h;
    return [cx + x * s, cy + (y * SQUASH - up * 0.83 + view.bob) * s];
  };

  /** Rows of waves, the nearer the bigger. */
  function drawSea(t, from, to) {
    const surge = big ? 1 + 1.6 * Math.max(0, 1 - Math.abs(t - big.at - 2600) / 2600) : 1;
    for (let i = from; i < to; i++) {
      const f = i / 11;
      const y = H * (0.29 + 0.74 * f * f + 0.02 * f);
      const amp = (1 + f * 5.5) * s * 0.5 * surge;
      const len = (26 + f * 90) * s * 0.35;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W + 12; x += 12) {
        ctx.lineTo(x, y + Math.sin(x / len + (t / 900) * (i % 2 ? 1 : -0.8) + i * 1.9) * amp + Math.sin(x / (len * 0.37) + t / 600 + i) * amp * 0.25);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fillStyle = `rgba(${10 + i * 2},${52 - i * 2},${92 - i * 3},${i >= 9 ? 0.6 : 0.42})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(190,230,255,${0.1 + f * 0.13})`;
      ctx.lineWidth = Math.max(1, f * 0.7 * s);
      ctx.stroke();
    }
  }

  function edge(r, drop = 0) {
    ctx.beginPath();
    const at = EDGE.map((k, i) => P(Math.cos((i / EDGE.length) * TAU) * r * k, Math.sin((i / EDGE.length) * TAU) * r * k));
    at.push(at[0], at[1]);
    // round corners: from the middle of one side to the middle of the next
    at.slice(0, -1).forEach(([x, y], i) => {
      const [nx, ny] = at[i + 1];
      if (i) ctx.quadraticCurveTo(x, y + drop, (x + nx) / 2, (y + ny) / 2 + drop);
      else ctx.moveTo((x + nx) / 2, (y + ny) / 2 + drop);
    });
    ctx.closePath();
  }

  function drawFloe(r, t) {
    if (r < 1) return;
    // foam where it meets the water
    ctx.save();
    edge(r * 1.05, 11 * s);
    ctx.strokeStyle = `rgba(220,245,255,${0.35 + 0.15 * Math.sin(t / 500)})`;
    ctx.lineWidth = 3 * s;
    ctx.stroke();
    // the thick side, darker towards the water
    for (let k = 6; k >= 1; k--) {
      edge(r * (1 - k * 0.004), k * 2 * s);
      ctx.fillStyle = `rgb(${126 - k * 13},${188 - k * 14},${222 - k * 11})`;
      ctx.fill();
    }
    edge(r);
    // the lower side is in the shade: the slope reads at a glance
    const m = Math.hypot(...view.tilt) || 0.001;
    const [dx, dy] = [view.tilt[0] / m, view.tilt[1] / m];
    const [hx, hy] = P(-dx * r, -dy * r);
    const [lx, ly] = P(dx * r, dy * r);
    const g = ctx.createLinearGradient(hx, hy, lx, ly);
    const deep = Math.min(1, m);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, "#e4f3fc");
    g.addColorStop(1, `rgb(${Math.round(214 - 110 * deep)},${Math.round(236 - 84 * deep)},${Math.round(250 - 46 * deep)})`);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = "rgba(90,150,190,0.4)";
    ctx.lineWidth = 0.6 * s;
    CRACKS.forEach((c) => {
      ctx.beginPath();
      ctx.moveTo(...P(Math.cos(c.a) * r * c.from, Math.sin(c.a) * r * c.from));
      const mid = (c.from + c.to) / 2;
      ctx.lineTo(...P(Math.cos(c.a + c.bend) * r * mid, Math.sin(c.a + c.bend) * r * mid));
      ctx.lineTo(...P(Math.cos(c.a) * r * c.to, Math.sin(c.a) * r * c.to));
      ctx.stroke();
    });
    // specks of snow, and the scratches the feet leave
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    SNOW.forEach(([sx, sy, sr]) => {
      const [x, y] = P(sx * r, sy * r);
      ctx.beginPath();
      ctx.ellipse(x, y, sr * s, sr * SQUASH * s, 0, 0, TAU);
      ctx.fill();
    });
    ctx.lineCap = "round";
    ctx.lineWidth = 0.8 * s;
    tracks = tracks.filter((k) => t - k.at < TRACK_MS);
    tracks.forEach((k) => {
      ctx.strokeStyle = `rgba(92,150,192,${0.42 * (1 - (t - k.at) / TRACK_MS)})`;
      ctx.beginPath();
      ctx.moveTo(...P(k.x - Math.cos(k.a) * 2.4, k.y - Math.sin(k.a) * 2.4));
      ctx.lineTo(...P(k.x + Math.cos(k.a) * 2.4, k.y + Math.sin(k.a) * 2.4));
      ctx.stroke();
    });
    // the edge that melts next
    edge(r * 0.985);
    ctx.strokeStyle = "rgba(120,200,240,0.7)";
    ctx.lineWidth = 2.4 * s;
    ctx.stroke();
    ctx.restore();
  }

  function label(str, x, y, size, color) {
    ctx.font = `800 ${size * s}px "Playpen Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = size * s * 0.24;
    ctx.strokeStyle = "rgba(4,10,24,0.85)";
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  /** b.i — its number in the last renderPenguins. */
  function putBird(b, scale = 1) {
    if (penguinFailed()) drawPicture(ctx, s * scale, b.pose);
    else if (drawn) blitPenguin(ctx, b.i, s, scale);
  }

  function drawBird(b, t) {
    const [x, y] = P(b.x, b.y);
    const won = winner === b.id;
    const hop = won ? Math.abs(Math.sin(t / 190)) * 9 : 0;
    // the shadow gets smaller and paler under a jump
    ctx.fillStyle = `rgba(20,50,80,${0.3 - hop * 0.014})`;
    ctx.beginPath();
    ctx.ellipse(x, y, (8.6 - hop * 0.25) * s, (4.6 - hop * 0.13) * s, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y - hop * s);
    putBird(b);
    ctx.restore();
    if (won) {
      ctx.font = `${13 * s}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff"; // the emoji takes its opacity from here
      ctx.fillText("👑", x, y - (29 + hop) * s);
    }
  }

  /** The pose of every penguin at this moment; all of them are rendered in one go. */
  function movePenguins(st, t, dt) {
    st.birds.forEach((b, i) => {
      const m = (motion[b.id] = motion[b.id] || createMotion(b.k));
      const won = winner === b.id;
      const f = b.out ? falls[b.id] : null;
      const into = b.out ? (f ? Math.max(0, Math.min(1, (t - f.at) / FALL_MS)) : 1) : 0;
      const flying = b.out && into < 1;
      moveMotion(m, { running: b.run || flying, speed: b.speed, turning: b.out || b.run ? 0 : b.turning, tilt: b.out ? [0, 0] : st.tilt, happy: won }, dt);
      let a = b.a;
      if (won || (b.out && !flying)) a = Math.PI / 2;
      // from the angle it had to the camera the short way round, not at once
      if (won || b.out) {
        m.a = m.a ?? b.a;
        let da = a - m.a;
        da -= Math.round(da / TAU) * TAU;
        m.a += da * (1 - Math.exp(-dt / 0.16));
        a = m.a;
      } else m.a = b.a;
      b.i = i;
      b.into = into;
      b.pose = { ...m, a, color: PENGUIN_COLORS[b.k % 8], tumble: flying ? into * into * 3.6 * (b.x < 0 ? -1 : 1) : 0, balance: b.out && !flying ? 0.45 : m.balance };
      // every step leaves a scratch
      const foot = Math.floor(m.phase / Math.PI);
      if (!b.out && b.speed > 14 && m.foot !== foot && tracks.length < (lite ? 60 : 220)) {
        const side = foot % 2 ? 3 : -3;
        tracks.push({ x: b.x - Math.sin(b.a) * side, y: b.y + Math.cos(b.a) * side, a: b.a, at: t });
      }
      m.foot = foot;
      // snow from under the feet
      if (b.run && b.speed > 18 && !lite && Math.random() < dt * 26) {
        const [x, y] = P(b.x - Math.cos(b.a) * 5, b.y - Math.sin(b.a) * 5);
        add({ x, y, vx: -Math.cos(b.a) * rand(8, 26) * s, vy: (-Math.sin(b.a) * 10 - rand(6, 20)) * s, r: rand(0.4, 1.1) * s, life: rand(0.25, 0.5), c: "#f4fbff" });
      }
    });
    drawn = !penguinFailed() && renderPenguins(st.birds.map((b) => b.pose), s);
  }

  /** Arrows and names go over everybody, so a crowd doesn't hide them. */
  function drawMarks(b) {
    const [x, y] = P(b.x, b.y);
    const color = PENGUIN_COLORS[b.k % 8];
    if (winner !== b.id) {
      // the arrow over the head lies in the plane of the ice, so it points where the penguin will run
      const ax = Math.cos(b.a);
      const ay = Math.sin(b.a) * SQUASH;
      ctx.save();
      ctx.translate(x, y - 34 * s);
      ctx.transform(ax * s, ay * s, -Math.sin(b.a) * s, Math.cos(b.a) * SQUASH * s, 0, 0);
      ctx.beginPath();
      [[-9, -2.6], [3, -2.6], [3, -7], [14, 0], [3, 7], [3, 2.6], [-9, 2.6]].forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "rgba(4,10,24,0.85)";
      ctx.stroke();
      ctx.fillStyle = b.run ? "#ffffff" : color;
      ctx.fill();
      ctx.restore();
    }
    label((crew.names[b.id] || "Гравець").replace("🤖 ", "").slice(0, 12), x, y + 9.5 * s, 6, color);
  }

  /** Where in the water it stays: near the place it fell, but not on top of the others. */
  function berth(b) {
    if (berths[b.id] == null) {
      const from = Math.atan2(b.y, b.x);
      const taken = Object.values(berths);
      const free = (a) => taken.every((x) => Math.cos(x - a) < Math.cos(0.36));
      berths[b.id] = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6].map((k) => from + k * 0.2).find(free) ?? from;
    }
    return berths[b.id];
  }

  /** The ones who fell float beside the ice in a rubber ring. */
  function drawFallen(b, t) {
    const f = falls[b.id];
    const { into } = b;
    const a = berth(b);
    const x0 = f ? f.x : b.x;
    const y0 = f ? f.y : b.y;
    const far = 122 + (b.k % 3) * 7;
    const px = cx + lerp(x0, Math.cos(a) * far, into) * s;
    const rock = Math.sin(t / 600 + b.k);
    const [, edgeY] = P(x0, y0); // it leaves the ice where it stood, slope and all
    const py = lerp(edgeY, Math.min(H - 5 * s, cy + (Math.sin(a) * far * 1.02 * SQUASH + 9) * s), into) + (into < 1 ? -Math.sin(into * Math.PI) * 14 : rock * 1.4) * s;
    ctx.save();
    ctx.translate(px, py);
    if (into < 1) {
      ctx.translate(0, into * into * 9 * s);
      putBird(b, lerp(1, 0.85, into));
      ctx.restore();
      return;
    }
    if (f && !f.splashed) {
      f.splashed = true;
      f.wet = t;
      for (let i = 0; i < 34; i++) add({ x: px, y: py, vx: rand(-60, 60) * s * 0.5, vy: rand(-110, -30) * s * 0.6, r: rand(0.6, 2) * s, life: rand(0.5, 1.1), c: "#d8f3ff" });
    }
    // it goes under and comes up in the ring
    const up = f?.wet ? 1 - Math.exp(-(t - f.wet) / 160) * Math.cos((t - f.wet) / 130) : 1;
    ctx.rotate(rock * 0.05);
    ctx.lineWidth = 0.5 * s;
    ctx.strokeStyle = "rgba(200,235,255,0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 1.2 * s, (11 + rock) * s, (4.4 + rock * 0.4) * s, 0, 0, TAU);
    ctx.stroke();
    drawRing(Math.PI, TAU);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-26 * s, -44 * s, 52 * s, 45.5 * s);
    ctx.clip();
    ctx.translate(0, (9 + (1 - up) * 14) * s);
    putBird(b, 0.78);
    ctx.restore();
    drawRing(0, Math.PI);
    ctx.restore();
  }

  /** The far half is drawn behind the penguin, the near one in front. */
  function drawRing(from, to) {
    ctx.lineCap = "butt";
    ctx.lineWidth = 3.4 * s;
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = k % 2 ? "#ff5a4a" : "#ffffff";
      ctx.beginPath();
      ctx.ellipse(0, 0, 8 * s, 3.2 * s, 0, from + ((to - from) * k) / 4, from + ((to - from) * (k + 1)) / 4 + 0.02);
      ctx.stroke();
    }
    ctx.lineWidth = 0.7 * s;
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.ellipse(0, -0.9 * s, 8 * s, 3.2 * s, 0, from, to);
    ctx.stroke();
  }

  /**
   * The state a moment ago, between the two nearest that came. The timeline is the server's own
   * simulated time (`t`), not when a message was sent: the steps are even there, so nothing jerks.
   */
  function current(clock) {
    if (!states.length) return null;
    const at = clock + offset - PLAY_LAG_MS;
    while (states.length > 2 && states[1].ms <= at) states.shift();
    const [a, b = a] = states;
    // a late message: go on the same way for a moment instead of freezing
    const k = b.ms === a.ms ? 0 : Math.max(0, Math.min(1 + 60 / (b.ms - a.ms), (at - a.ms) / (b.ms - a.ms)));
    const sec = (b.ms - a.ms) / 1000 || 1;
    const newest = states[states.length - 1];
    return {
      r: lerp(a.r, b.r, k),
      tilt: [lerp(a.tilt[0], b.tilt[0], k), lerp(a.tilt[1], b.tilt[1], k)],
      birds: b.p.map((q, i) => {
        const o = a.p[i];
        const out = q[3] === 2;
        let da = q[2] - o[2];
        da -= Math.round(da / TAU) * TAU;
        let ang = o[2] + da * k;
        // a press turns the arrow back to where the player saw it: stop there, never swing past it and back
        const n = newest.p[i];
        if (n[3] === 1 && o[3] === 0) {
          let past = ang - n[2];
          past -= Math.round(past / TAU) * TAU;
          if (past > 0 && past < 0.6) ang = n[2];
        }
        return {
          id: crew.order[i], k: i, a: ang, run: q[3] === 1, out,
          x: out ? q[0] : lerp(o[0], q[0], k),
          y: out ? q[1] : lerp(o[1], q[1], k),
          speed: Math.hypot(q[0] - o[0], q[1] - o[1]) / sec,
          turning: Math.max(-4, Math.min(4, da / sec)),
        };
      }),
    };
  }

  function strike({ h: [x, y, f], p }) {
    const [px, py] = P(x, y, 8);
    for (let i = 0; i < 4 + f * 12; i++) add({ x: px, y: py, vx: rand(-40, 40) * s * (0.4 + f), vy: rand(-50, 10) * s * (0.4 + f), r: rand(0.5, 1.5) * s, life: rand(0.25, 0.6), c: i % 3 ? "#ffffff" : "#ffe08a" });
    shake = Math.max(shake, f);
    // the two that met give way like springs
    p.forEach((q, i) => {
      const m = motion[crew.order[i]];
      if (m && Math.hypot(q[0] - x, q[1] - y) < 13) m.squashV += 1.2 + f * 2.4;
    });
    onHit?.(f);
  }

  function frame(ts) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const paused = gameClock.isPaused();
    const dt = paused ? 0 : Math.min(0.05, (ts - last) / 1000);
    last = ts;
    // the browser's own frame time runs evenly; the game clock is in whole milliseconds and would tremble
    const gap = gameClock.now() - ts;
    skew = skew == null || paused || Math.abs(gap - skew) > 40 ? gap : skew + (gap - skew) * 0.03;
    const t = ts + skew;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(sky, 0, 0);
    drawSea(t, 0, 12);
    const st = current(t);
    if (!st) return;
    shake = Math.max(0, shake - dt * 3);
    if (shake > 0 && !paused) ctx.translate(rand(-1, 1) * shake * s, rand(-1, 1) * shake * s);
    view = { tilt: st.tilt, bob: bob(t) };
    if (hits.length && !paused) {
      const seen = t + offset - PLAY_LAG_MS;
      hits.filter((x) => x.ms <= seen).forEach(strike);
      hits = hits.filter((x) => x.ms > seen);
    }
    movePenguins(st, t, dt);
    const out = st.birds.filter((b) => b.out);
    out.filter((b) => b.y < 0).forEach((b) => drawFallen(b, t));
    drawFloe(st.r, t);
    const on = st.birds.filter((b) => !b.out).sort((a, b) => a.y - b.y);
    on.forEach((b) => drawBird(b, t));
    on.forEach(drawMarks);
    out.filter((b) => b.y >= 0).forEach((b) => drawFallen(b, t));
    parts = parts.filter((p) => {
      p.age += dt;
      if (p.age >= p.life) return false;
      p.vy += 160 * s * 0.6 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      return true;
    });
  }
  raf = requestAnimationFrame(frame);

  return {
    setCrew(c) {
      crew = { ...crew, ...c };
    },
    push(d) {
      if (d.q <= lastQ) return;
      lastQ = d.q;
      // the least delayed message tells the real difference of the clocks; it may drift a little
      d.ms = d.t * 1000;
      const o = d.ms - gameClock.now();
      best = best == null || Math.abs(o - best) > 1500 ? o : Math.max(o, best - 0.2);
      offset = offset == null || Math.abs(best - offset) > 1500 ? best : offset + (best - offset) * 0.06; // glides, never jumps
      states.push(d);
      if (states.length > 40) states.shift();
      (d.hits || []).forEach((h) => hits.push({ ms: d.ms, h, p: d.p }));
    },
    fall(d) {
      falls[d.id] = { x: d.x, y: d.y, at: gameClock.now() + PLAY_LAG_MS };
    },
    wave(dir) {
      big = { dir, at: gameClock.now() };
    },
    crown(id) {
      winner = id;
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      ro?.disconnect();
    },
  };
}
