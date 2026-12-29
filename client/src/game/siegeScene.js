/**
 * The battlefield of «Передряга» on the TV (canvas). It only draws: the ground, the
 * balls and the damage come from the server (server/minigames/siege.js).
 *
 *   const scene = createSiegeScene(canvas, { onLaunch, onEvent })
 *   scene.setPeople({ namesById, slotsById })
 *   scene.setWorld(world)            // { w, h, barrier, dirt[], stone[], crowns, cannons }
 *   scene.setWind(wind)
 *   scene.setAim({ id, angle, power, dots })   scene.clearAims()
 *   scene.play(volley, offset)       // replays it on the server clock, also from the middle
 *   scene.destroy()
 *
 * World units: x 0..400, y goes up from the bottom of the screen.
 */
import gameClock from "./gameClock";

const VIEW_H = 190; // this much height always fits the screen (the towers + the crown bars)
const SAMPLE_MS = 1000 / 30;
const FALL_MS = 380;
const TEAM = {
  blue: { main: "#3d8bff", hi: "#a9d0ff", dark: "#1b3f7a", tint: "rgba(50,110,220,0.20)" },
  red: { main: "#ff4646", hi: "#ffb3a8", dark: "#7a1b1b", tint: "rgba(220,50,40,0.20)" },
};
const FONT = '"Playpen Sans", sans-serif';
const rand = (a, b) => a + Math.random() * (b - a);
// how high the fists are in each picture (part of its height): they go on the breech
const FIST = {1: 0.438, 2: 0.551, 3: 0.531, 4: 0.49, 5: 0.487, 6: 0.54, 7: 0.499, 8: 0.529};
const sprites = {};
const sprite = (slot) => {
  const n = slot >= 1 && slot <= 8 ? slot : 1;
  if (!sprites[n]) {
    sprites[n] = new Image();
    sprites[n].src = `/assets/minigames/siege/crew/${n}.webp`;
  }
  return sprites[n];
};

function makeLayer(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Seamless brick / earth tiles, drawn once per size. */
function brickTile(u) {
  const bw = Math.max(8, Math.round(6 * u));
  const bh = Math.max(4, Math.round(3 * u));
  const c = makeLayer(bw * 4, bh * 4);
  const g = c.getContext("2d");
  g.fillStyle = "#2b2627";
  g.fillRect(0, 0, c.width, c.height);
  for (let row = 0; row < 4; row++) {
    for (let k = -1; k < 5; k++) {
      const shade = 104 + ((row * 37 + ((k + 4) % 4) * 53) % 34);
      const x = k * bw + (row % 2 ? bw / 2 : 0);
      g.fillStyle = `rgb(${shade},${shade - 6},${shade - 8})`;
      g.fillRect(x + 1, row * bh + 1, bw - 1.5, bh - 1.5);
      g.fillStyle = "rgba(255,240,220,0.13)";
      g.fillRect(x + 1, row * bh + 1, bw - 1.5, Math.max(1, bh * 0.16));
    }
  }
  return c;
}
function earthTile(u) {
  const c = makeLayer(40 * u, 40 * u);
  const g = c.getContext("2d");
  g.fillStyle = "#4b2c1d";
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 90; i++) {
    const r = rand(0.3, 1.5) * u;
    g.fillStyle = i % 3 ? `rgba(30,14,8,${rand(0.15, 0.4)})` : `rgba(160,110,75,${rand(0.1, 0.3)})`;
    g.beginPath();
    g.ellipse(rand(r, c.width - r), rand(r, c.height - r), r, r * 0.7, 0, 0, 7);
    g.fill();
  }
  return c;
}

export function createSiegeScene(canvas, { onLaunch, onEvent } = {}) {
  const ctx = canvas.getContext("2d");
  const lite = document.documentElement.classList.contains("lite");
  const MAX_PARTS = lite ? 160 : 520;
  let W = 1;
  let H = 1;
  let u = 1; // pixels per world unit
  let ox = 0; // where world x = 0 is
  let sky = null;
  let ground = null; // the terrain layer, redrawn only where it changed
  let bricks = null;
  let earth = null;

  let world = null;
  let people = { namesById: {}, slotsById: {} };
  let wind = 0;
  let windShown = 0;
  let aims = {};
  let volley = null; // { ...payload, offset, next, launched }
  let falling = []; // { x0, d0[], s0[], d1[], s1[], at }
  let parts = [];
  let shake = 0;
  let recoil = {}; // playerId -> 0..1
  let raf = 0;
  let alive = true;
  let last = performance.now();

  const X = (x) => ox + x * u;
  const Y = (y) => H - y * u;
  const col = (arr, i) => arr[Math.max(0, Math.min(arr.length - 1, i))]; // the ground goes on past the edges

  // ---------------------------------------------------------------- layers
  function drawSky() {
    sky = makeLayer(W, H);
    const g = sky.getContext("2d");
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0b0710");
    bg.addColorStop(0.45, "#2a0d18");
    bg.addColorStop(0.78, "#7a2a1c");
    bg.addColorStop(1, "#c0622a");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 130; i++) {
      g.fillStyle = `rgba(255,235,210,${rand(0.15, 0.8)})`;
      g.fillRect(rand(0, W), rand(0, H * 0.5), rand(1, 2.4), rand(1, 2.4));
    }
    const mx = W * 0.5;
    const my = H * 0.36;
    const mr = 15 * u;
    const glow = g.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 4);
    glow.addColorStop(0, "rgba(255,190,130,0.35)");
    glow.addColorStop(1, "rgba(255,150,90,0)");
    g.fillStyle = glow;
    g.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    g.fillStyle = "#f3c795";
    g.beginPath();
    g.arc(mx, my, mr, 0, 7);
    g.fill();
    g.fillStyle = "rgba(160,95,60,0.25)";
    [[-0.35, -0.2, 0.2], [0.3, 0.25, 0.26], [0.1, -0.45, 0.13], [-0.25, 0.45, 0.15]].forEach(([dx, dy, r]) => {
      g.beginPath();
      g.arc(mx + dx * mr, my + dy * mr, r * mr, 0, 7);
      g.fill();
    });
    [["#4a1a1c", 74, 15, 0.013], ["#2f1015", 54, 11, 0.021]].forEach(([c, base, amp, f], k) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, H);
      for (let px = 0; px <= W; px += 6) {
        const x = px / u;
        g.lineTo(px, Y(base + amp * Math.sin(x * f * 2 + k * 2) + amp * 0.5 * Math.sin(x * f * 5.3 + k)));
      }
      g.lineTo(W, H);
      g.fill();
    });
  }

  /** (Re)draws the terrain between two columns. */
  function drawGround(from = -Infinity, to = Infinity) {
    if (!world || !ground) return;
    const g = ground.getContext("2d");
    const first = Math.floor(-ox / u) - 2;
    const end = Math.ceil((W - ox) / u) + 2;
    const a = Math.max(first, from - 3);
    const b = Math.min(end, to + 3);
    if (b <= a) return;
    g.save();
    g.beginPath();
    g.rect(X(a), 0, (b - a) * u, H);
    g.clip();
    g.clearRect(X(a), 0, (b - a) * u, H);
    const line = (top) => {
      for (let i = a - 1; i <= b + 1; i++) g.lineTo(X(i + 0.5), Y(top(i)));
    };
    const dirtAt = (i) => col(world.dirt, i);
    const topAt = (i) => col(world.dirt, i) + col(world.stone, i);
    // earth
    g.beginPath();
    g.moveTo(X(a - 1), H + 5);
    line(dirtAt);
    g.lineTo(X(b + 1), H + 5);
    g.closePath();
    g.fillStyle = earth;
    g.fill();
    const deep = g.createLinearGradient(0, Y(95), 0, H);
    deep.addColorStop(0, "rgba(0,0,0,0)");
    deep.addColorStop(1, "rgba(10,3,3,0.75)");
    g.fillStyle = deep;
    g.fill();
    // stone
    g.save();
    g.beginPath();
    line(topAt);
    for (let i = b + 1; i >= a - 1; i--) g.lineTo(X(i + 0.5), Y(dirtAt(i) - 0.4));
    g.closePath();
    g.clip();
    g.fillStyle = bricks;
    g.fillRect(X(a), 0, (b - a) * u, H);
    ["blue", "red"].forEach((team) => {
      const m = (x, w) => (team === "blue" ? x : 400 - x - w);
      g.fillStyle = TEAM[team].tint;
      g.fillRect(X(team === "blue" ? 0 : 200), 0, 200 * u, H);
      // the tower stands behind the wall: a darker seam, lit windows
      g.fillStyle = "rgba(0,0,0,0.35)";
      g.fillRect(X(m(31, 1.4)), 0, 1.4 * u, H);
      const base = world.dirt0?.[team] ?? 60;
      [16, 32, 48].forEach((up) => {
        g.fillStyle = "#1a0d0a";
        g.fillRect(X(m(19.5, 5)), Y(base + up + 8), 5 * u, 8 * u);
        g.fillStyle = "#ffb74d";
        g.fillRect(X(m(20.4, 3.2)), Y(base + up + 7), 3.2 * u, 6 * u);
        g.fillStyle = "#1a0d0a";
        g.fillRect(X(m(21.7, 0.6)), Y(base + up + 8), 0.6 * u, 8 * u);
      });
    });
    if (world.barrier) {
      // the wall in the middle can't be destroyed: dark steel with bands, not brick
      const { x0, x1 } = world.barrier;
      const steel = g.createLinearGradient(X(x0), 0, X(x1), 0);
      steel.addColorStop(0, "#23262e");
      steel.addColorStop(0.4, "#6d7482");
      steel.addColorStop(1, "#1b1d23");
      g.fillStyle = steel;
      g.fillRect(X(x0 - 1), 0, (x1 - x0 + 2) * u, H);
      const top = col(world.dirt, x0) + col(world.stone, x0);
      for (let y = top - 5; y > 0; y -= 14) {
        g.fillStyle = "#121318";
        g.fillRect(X(x0 - 1), Y(y), (x1 - x0 + 2) * u, 2.6 * u);
        g.fillStyle = "#c9a35a";
        [1.6, 5, 8.4].forEach((k) => g.fillRect(X(x0 + k - 0.5), Y(y - 0.8), u, u));
      }
    }
    g.restore();
    // edges: grass on open ground, a light rim on stone
    g.lineJoin = "round";
    for (let i = a; i < b; i++) {
      const st = col(world.stone, i) > 0.3 || col(world.stone, i - 1) > 0.3;
      g.strokeStyle = st ? "rgba(255,235,210,0.5)" : "#7f9440";
      g.lineWidth = (st ? 0.5 : 1.3) * u;
      g.beginPath();
      g.moveTo(X(i - 0.5), Y(topAt(i - 1)));
      g.lineTo(X(i + 0.5), Y(topAt(i)));
      g.stroke();
    }
    g.restore();
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = lite ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
    W = Math.max(1, Math.round(r.width * dpr));
    H = Math.max(1, Math.round(r.height * dpr));
    canvas.width = W;
    canvas.height = H;
    u = Math.min(W / 400, H / VIEW_H);
    ox = (W - 400 * u) / 2;
    const tmp = ctx;
    bricks = tmp.createPattern(brickTile(u), "repeat");
    earth = tmp.createPattern(earthTile(u), "repeat");
    drawSky();
    ground = makeLayer(W, H);
    drawGround();
  }
  resize();
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(canvas);

  // ---------------------------------------------------------------- effects
  const add = (p) => parts.length < MAX_PARTS && parts.push({ age: 0, ...p });
  function blast(e) {
    const n = lite ? 0.4 : 1;
    add({ k: "flash", x: e.x, y: e.y, r: e.r * 1.5, life: 0.28 });
    add({ k: "ring", x: e.x, y: e.y, r: e.r * 1.9, life: 0.45 });
    for (let i = 0; i < e.r * 2.2 * n; i++) {
      const a = rand(0, 6.28);
      const v = rand(5, 42);
      add({ k: "fire", x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 10, r: rand(2, e.r * 0.45), life: rand(0.35, 0.8) });
    }
    for (let i = 0; i < e.r * 1.3 * n; i++) {
      add({ k: "smoke", x: e.x + rand(-e.r, e.r) * 0.6, y: e.y + rand(-2, 6), vx: rand(-8, 8), vy: rand(6, 24), r: rand(3, e.r * 0.6), life: rand(0.9, 2) });
    }
    if (e.kind === "air") return;
    for (let i = 0; i < e.r * 2 * n; i++) {
      add({ k: "chunk", x: e.x + rand(-e.r, e.r) * 0.6, y: e.y, vx: rand(-55, 55), vy: rand(20, 90), r: rand(0.6, 2), c: Math.random() < 0.5 ? "#8c8380" : "#5b3824", life: rand(0.8, 1.7), spin: rand(-9, 9) });
    }
  }

  function applyEvent(e, quiet) {
    if (e.patch) {
      const { x0, d, s } = e.patch;
      if (quiet) {
        d.forEach((v, i) => (world.dirt[x0 + i] = v));
        s.forEach((v, i) => (world.stone[x0 + i] = v));
        drawGround(x0, x0 + d.length);
      } else {
        falling.push({ x0, d0: world.dirt.slice(x0, x0 + d.length), s0: world.stone.slice(x0, x0 + d.length), d1: d, s1: s, at: gameClock.now() });
      }
      Object.entries(e.crowns).forEach(([team, c]) => Object.assign(world.crowns[team], { hp: c.hp, y: c.y }));
      Object.entries(e.cannons).forEach(([id, y]) => world.cannons[id] && (world.cannons[id].y = y));
    }
    if (quiet) return;
    if (e.kind === "split") for (let i = 0; i < 14; i++) add({ k: "fire", x: e.x, y: e.y, vx: rand(-30, 30), vy: rand(-20, 30), r: rand(1, 3), life: 0.4 });
    else if (e.kind === "dig") for (let i = 0; i < 12; i++) add({ k: "chunk", x: e.x, y: e.y, vx: rand(-35, 35), vy: rand(20, 60), r: rand(0.5, 1.4), c: "#8a6a52", life: 0.8, spin: 5 });
    else {
      blast(e);
      shake = Math.min(1, shake + e.r / 22);
      ["blue", "red"].forEach((team) => {
        if (e.crownHit?.[team] > 0) {
          const c = world.crowns[team];
          add({ k: "text", x: c.x, y: c.y + 22, vy: 9, str: `−${e.crownHit[team]}`, c: "#ffd98a", size: 9, life: 1.8 });
          if (c.hp <= 0) for (let i = 0; i < 40; i++) add({ k: "chunk", x: c.x, y: c.y, vx: rand(-60, 60), vy: rand(30, 110), r: rand(0.8, 2), c: "#ffce4a", life: rand(1, 2.2), spin: rand(-9, 9) });
        } else if (e.hit?.[team] > 0) add({ k: "text", x: e.x, y: e.y + 8, vy: 9, str: `−${e.hit[team]}`, c: TEAM[team].hi, size: 6, life: 1.3 });
      });
    }
    onEvent?.(e);
  }

  // ---------------------------------------------------------------- drawing
  function drawCrown(team, t) {
    const c = world.crowns[team];
    const x = X(c.x);
    // a flag on the tower shows the wind too
    const back = c.x + (team === "blue" ? -8 : 8);
    const i = Math.floor(back);
    const fy = Y(col(world.dirt, i) + col(world.stone, i));
    ctx.strokeStyle = "#2a1a12";
    ctx.lineWidth = 0.8 * u;
    ctx.beginPath();
    ctx.moveTo(X(back), fy);
    ctx.lineTo(X(back), fy - 20 * u);
    ctx.stroke();
    ctx.fillStyle = TEAM[team].main;
    ctx.beginPath();
    const len = (windShown / 10) * 13;
    const droop = 1 - Math.min(1, Math.abs(windShown) / 6);
    const wave = Math.sin(t / 160 + c.x) * (0.6 + Math.abs(windShown) * 0.1);
    const tip = len + (len < 0 ? -2 : 2);
    ctx.moveTo(X(back), fy - 20 * u);
    ctx.quadraticCurveTo(X(back + tip / 2), fy - (19 + wave) * u, X(back + tip), fy - (16 - droop * 8 - wave) * u);
    ctx.quadraticCurveTo(X(back + tip / 2), fy - (13 - droop * 4 + wave) * u, X(back), fy - 12 * u);
    ctx.fill();

    if (c.hp > 0) {
      const y = Y(c.y - 5);
      const s = u * 1.25;
      const hurt = c.hp / c.max;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((1 - hurt) * (team === "blue" ? 0.25 : -0.25));
      ctx.shadowColor = "rgba(255,200,80,0.9)";
      ctx.shadowBlur = lite ? 0 : (7 + 3 * Math.sin(t / 300)) * u * 0.6;
      const gold = ctx.createLinearGradient(0, -10 * s, 0, 0);
      gold.addColorStop(0, "#fff0a8");
      gold.addColorStop(0.5, "#ffc83a");
      gold.addColorStop(1, "#b9770e");
      ctx.fillStyle = gold;
      ctx.beginPath();
      [[-6, 0], [-7, -8], [-3.4, -4.4], [0, -10.5], [3.4, -4.4], [7, -8], [6, 0]].forEach(([a, b], k) => (k ? ctx.lineTo(a * s, b * s) : ctx.moveTo(a * s, b * s)));
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#6b3f06";
      ctx.lineWidth = 0.5 * s;
      ctx.stroke();
      ctx.fillStyle = TEAM[team].main;
      [[0, -3], [-4, -2.4], [4, -2.4]].forEach(([a, b], k) => {
        ctx.beginPath();
        ctx.arc(a * s, b * s, (k ? 0.9 : 1.4) * s, 0, 7);
        ctx.fill();
      });
      if (hurt < 0.7) {
        ctx.strokeStyle = "#4a2503";
        ctx.lineWidth = 0.5 * s;
        ctx.beginPath();
        ctx.moveTo(-2 * s, -6.5 * s);
        ctx.lineTo(-1 * s, -3.6 * s);
        ctx.lineTo(-2.4 * s, -1.4 * s);
        if (hurt < 0.35) {
          ctx.moveTo(5 * s, -6 * s);
          ctx.lineTo(3 * s, -3 * s);
          ctx.lineTo(4 * s, 0);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    // the crown's health
    const bw = 34 * u;
    const bh = 5 * u;
    const by = Y(c.y + 17);
    ctx.fillStyle = "rgba(15,5,5,0.85)";
    ctx.fillRect(x - bw / 2 - u * 0.6, by - u * 0.6, bw + u * 1.2, bh + u * 1.2);
    const f = Math.max(0, c.hp / c.max);
    ctx.fillStyle = f > 0.5 ? "#6fce5a" : f > 0.25 ? "#ffb02e" : "#ff4a3a";
    ctx.fillRect(x - bw / 2, by, bw * f, bh);
    label(c.hp > 0 ? `${c.hp}` : "ЗРУЙНОВАНО", c.x, c.y + 13.2, 4.6, "#fff");
  }

  function label(str, x, y, size, color) {
    ctx.font = `800 ${size * u}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = size * u * 0.22;
    ctx.strokeStyle = "rgba(12,4,4,0.9)";
    ctx.strokeText(str, X(x), Y(y));
    ctx.fillStyle = color;
    ctx.fillText(str, X(x), Y(y));
  }

  function drawCannon(id, c) {
    const dir = c.team === "blue" ? 1 : -1;
    const aim = aims[id];
    const angle = ((aim?.angle ?? 45) * Math.PI) / 180;
    const img = sprite(people.slotsById[id]);
    const kick = (recoil[id] || 0) * 3;
    const sh = (7.2 / (FIST[people.slotsById[id]] || FIST[1])) * u;
    if (img.complete && img.naturalWidth) {
      const sw = (sh * img.naturalWidth) / img.naturalHeight;
      ctx.save();
      ctx.translate(X(c.x), Y(c.y));
      ctx.scale(dir, 1); // the pictures look right
      ctx.drawImage(img, (-1.5 - kick * 0.5) * u - sw, -sh, sw, sh);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(X(c.x), Y(c.y + 4));
    ctx.scale(dir, 1);
    ctx.save();
    ctx.rotate(-angle);
    ctx.translate(-kick * u, 0);
    const metal = ctx.createLinearGradient(0, -2.6 * u, 0, 2.6 * u);
    metal.addColorStop(0, "#8b8f99");
    metal.addColorStop(0.4, "#3c3f48");
    metal.addColorStop(1, "#14151a");
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.moveTo(-3 * u, -2.3 * u);
    ctx.lineTo(9 * u, -1.7 * u);
    ctx.lineTo(9 * u, 1.7 * u);
    ctx.lineTo(-3 * u, 2.3 * u);
    ctx.arc(-3 * u, 0, 2.3 * u, Math.PI / 2, -Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = TEAM[c.team].main;
    ctx.fillRect(7.2 * u, -2.2 * u, 1.9 * u, 4.4 * u);
    ctx.restore();
    ctx.fillStyle = "#5a3418";
    ctx.beginPath();
    ctx.arc(0, 1.2 * u, 2.9 * u, 0, 7);
    ctx.fill();
    ctx.strokeStyle = "#c08a4e";
    ctx.lineWidth = 0.6 * u;
    ctx.stroke();
    ctx.beginPath();
    for (let a = 0; a < 3; a++) {
      ctx.moveTo(Math.cos(a * 1.05) * 2.8 * u, (1.2 + Math.sin(a * 1.05) * 2.8) * u);
      ctx.lineTo(-Math.cos(a * 1.05) * 2.8 * u, (1.2 - Math.sin(a * 1.05) * 2.8) * u);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawDots(team, dots) {
    ctx.fillStyle = TEAM[team].hi;
    for (let i = 0; i < dots.length; i += 2) {
      ctx.globalAlpha = 1 - (i / dots.length) * 0.6;
      ctx.beginPath();
      ctx.arc(X(dots[i]), Y(dots[i + 1]), 0.9 * u, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function shellAt(s, t) {
    const n = s.path.length / 2;
    const f = Math.max(0, (t - s.born) / SAMPLE_MS);
    const i = Math.min(n - 1, Math.floor(f));
    const j = Math.min(n - 1, i + 1);
    const k = Math.min(1, f - i);
    const x = s.path[i * 2] + (s.path[j * 2] - s.path[i * 2]) * k;
    const y = s.path[i * 2 + 1] + (s.path[j * 2 + 1] - s.path[i * 2 + 1]) * k;
    return { x, y, i, dx: s.path[j * 2] - s.path[i * 2], dy: s.path[j * 2 + 1] - s.path[i * 2 + 1] };
  }

  function drawShell(s, t) {
    if (t < s.born || t >= s.end) return;
    const p = shellAt(s, t);
    const c = TEAM[s.team];
    for (let k = 1; k <= 13; k++) {
      const i = p.i - k + 1;
      if (i < 0) break;
      ctx.globalAlpha = (1 - k / 14) * 0.55;
      ctx.fillStyle = k < 4 ? "#ffd98a" : c.main;
      ctx.beginPath();
      ctx.arc(X(s.path[i * 2]), Y(s.path[i * 2 + 1]), (1.7 - k * 0.09) * u, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const x = X(p.x);
    const y = Y(p.y);
    if (p.y > H / u) {
      // above the screen: an arrow at the top edge
      ctx.fillStyle = c.hi;
      ctx.beginPath();
      ctx.moveTo(x, 3 * u);
      ctx.lineTo(x - 3 * u, 8 * u);
      ctx.lineTo(x + 3 * u, 8 * u);
      ctx.fill();
      return;
    }
    const r = (s.type === "frag" ? 1.7 : s.type === "delay" ? 3 : 2.4) * u;
    ctx.save();
    ctx.translate(x, y);
    if (s.type === "drill") {
      ctx.rotate(Math.atan2(-p.dy, p.dx));
      ctx.fillStyle = "#c9ced8";
      ctx.beginPath();
      ctx.moveTo(5 * u, 0);
      ctx.lineTo(-3 * u, -2.6 * u);
      ctx.lineTo(-3 * u, 2.6 * u);
      ctx.fill();
      ctx.strokeStyle = "#5d6470";
      ctx.lineWidth = 0.7 * u;
      const spin = (t / 40) % 2;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const q = (-3 + k * 2.3 + spin) * u;
        const w = 2.4 * u * Math.max(0, 1 - (q / u + 3) / 8);
        ctx.moveTo(q, -w);
        ctx.lineTo(q + 0.8 * u, w);
      }
      ctx.stroke();
    } else {
      const still = s.type === "delay" && Math.abs(p.dx) + Math.abs(p.dy) < 0.3;
      const ball = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
      ball.addColorStop(0, s.type === "cluster" || s.type === "frag" ? "#ffb35c" : "#9aa0ab");
      ball.addColorStop(1, s.type === "cluster" || s.type === "frag" ? "#6b2207" : "#0d0e12");
      ctx.fillStyle = ball;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      ctx.fill();
      ctx.strokeStyle = c.hi;
      ctx.lineWidth = 0.4 * u;
      ctx.stroke();
      if (s.type === "delay") {
        ctx.fillStyle = Math.floor(t / (still ? 90 : 220)) % 2 ? "#ff3b2e" : "#ffe08a";
        ctx.beginPath();
        ctx.arc(r * 0.5, -r * 1.1, (still ? 1.6 : 1) * u, 0, 7);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawParts(dt) {
    const next = [];
    for (const p of parts) {
      p.age += dt;
      if (p.age >= p.life) continue;
      next.push(p);
      const f = p.age / p.life;
      p.x += (p.vx || 0) * dt;
      p.y += (p.vy || 0) * dt;
      if (p.k === "chunk") p.vy -= 130 * dt;
      if (p.k === "smoke") p.vx += windShown * 1.6 * dt;
      const x = X(p.x);
      const y = Y(p.y);
      ctx.globalAlpha = 1 - f;
      if (p.k === "flash") {
        const g = ctx.createRadialGradient(x, y, 0, x, y, p.r * u);
        g.addColorStop(0, "#fffbe0");
        g.addColorStop(0.5, "rgba(255,190,80,0.8)");
        g.addColorStop(1, "rgba(255,90,20,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x - p.r * u, y - p.r * u, p.r * 2 * u, p.r * 2 * u);
      } else if (p.k === "ring") {
        ctx.strokeStyle = "#ffe2b0";
        ctx.lineWidth = (1 - f) * 2 * u;
        ctx.beginPath();
        ctx.arc(x, y, p.r * u * (0.3 + 0.7 * f), 0, 7);
        ctx.stroke();
      } else if (p.k === "text") {
        ctx.globalAlpha = f > 0.6 ? (1 - f) / 0.4 : 1;
        label(p.str, p.x, p.y, p.size, p.c);
      } else if (p.k === "chunk") {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.age * p.spin);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r * u, -p.r * u, p.r * 2 * u, p.r * 1.5 * u);
        ctx.restore();
      } else {
        ctx.fillStyle = p.k === "smoke" ? `rgba(70,56,54,${0.5 * (1 - f)})` : f < 0.4 ? "#ffd76a" : "#ff6a1f";
        ctx.beginPath();
        ctx.arc(x, y, p.r * u * (p.k === "smoke" ? 0.7 + f : 1 - f * 0.7), 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    parts = next;
  }

  /** Streaks across the sky: the stronger the wind, the faster and longer. */
  function drawWind(t) {
    const a = Math.abs(windShown);
    if (a < 0.6 || lite) return;
    ctx.strokeStyle = "rgba(255,235,215,0.22)";
    ctx.lineWidth = 0.5 * u;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const span = 460;
      const speed = windShown * (5 + (i % 4) * 1.6);
      const x = ((((i * 97 + (t / 1000) * speed) % span) + span) % span) - 30;
      const y = 95 + ((i * 53) % 95);
      const len = 6 + a * 2.2;
      ctx.moveTo(X(x), Y(y));
      ctx.quadraticCurveTo(X(x + len / 2), Y(y + 1.6 * Math.sin(t / 500 + i)), X(x + len), Y(y));
    }
    ctx.stroke();
  }

  // ---------------------------------------------------------------- the loop
  function runVolley() {
    const t = gameClock.now() + volley.offset - volley.startAt;
    if (t < 0) return t;
    if (!volley.launched) {
      volley.launched = true;
      aims = Object.fromEntries(Object.entries(aims).map(([id, a]) => [id, { ...a, dots: null }]));
      if (t < 1200) {
        volley.shells.filter((s) => s.born === 0).forEach((s) => {
          recoil[s.owner] = 1;
          for (let i = 0; i < 9; i++) add({ k: i % 2 ? "smoke" : "fire", x: s.path[0], y: s.path[1], vx: rand(-9, 9) + (s.path[2] - s.path[0]) * 9, vy: rand(-6, 14), r: rand(1.4, 3.6), life: rand(0.3, 0.9) });
        });
        onLaunch?.();
      }
    }
    while (volley.next < volley.events.length && volley.events[volley.next].t <= t) {
      const e = volley.events[volley.next++];
      applyEvent(e, t - e.t > 1500); // a TV that came back late: just the result
    }
    return t;
  }

  function settleGround() {
    if (!falling.length) return;
    const now = gameClock.now();
    // the last patch of a column wins; earlier ones finish at once
    falling = falling.filter((f, k) => {
      const p = Math.min(1, (now - f.at) / FALL_MS);
      const e = p * p;
      const later = falling.slice(k + 1);
      f.d1.forEach((d1, i) => {
        const x = f.x0 + i;
        if (later.some((o) => x >= o.x0 && x < o.x0 + o.d1.length)) return;
        world.dirt[x] = f.d0[i] + (d1 - f.d0[i]) * e;
        world.stone[x] = f.s0[i] + (f.s1[i] - f.s0[i]) * e;
      });
      drawGround(f.x0, f.x0 + f.d1.length);
      return p < 1;
    });
  }

  function frame(ts) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const paused = gameClock.isPaused();
    const dt = paused ? 0 : Math.min(0.05, (ts - last) / 1000);
    last = ts;
    const clock = gameClock.now();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(sky, 0, 0);
    if (!world) return;
    const t = volley ? runVolley() : -1;
    settleGround();
    windShown += (wind - windShown) * Math.min(1, dt * 3);
    shake = Math.max(0, shake - dt * 2.2);
    if (shake > 0 && !paused) ctx.translate(rand(-1, 1) * shake * 2 * u, rand(-1, 1) * shake * 2 * u);
    drawWind(clock);
    ctx.drawImage(ground, 0, 0);
    ["blue", "red"].forEach((team) => drawCrown(team, clock));
    Object.keys(recoil).forEach((id) => (recoil[id] = Math.max(0, recoil[id] - dt * 3)));
    Object.entries(world.cannons).forEach(([id, c]) => drawCannon(id, c));
    // the names hang under the lowest cannon in two rows, so neighbours don't cover each other
    ["blue", "red"].forEach((team) => {
      const crew = Object.entries(world.cannons).filter(([, c]) => c.team === team);
      const base = Math.min(...crew.map(([, c]) => c.y));
      crew.forEach(([id, c], k) => label(String(people.namesById[id] || "Гравець").replace("🤖 ", "").slice(0, 12), c.x, base - 6 - (k % 2) * 5.4, 4.6, TEAM[team].hi));
    });
    Object.entries(aims).forEach(([id, a]) => a.dots && world.cannons[id] && drawDots(world.cannons[id].team, a.dots));
    if (volley && t >= 0) volley.shells.forEach((s) => drawShell(s, t));
    drawParts(dt);
  }
  raf = requestAnimationFrame(frame);

  return {
    setPeople(p) {
      people = p;
    },
    setWorld(w) {
      const at = (x) => w.dirt[x];
      world = {
        dirt: [...w.dirt],
        stone: [...w.stone],
        barrier: w.barrier,
        crowns: JSON.parse(JSON.stringify(w.crowns)),
        cannons: JSON.parse(JSON.stringify(w.cannons)),
        dirt0: world?.dirt0 || { blue: at(5), red: at(394) }, // where the windows start
      };
      falling = [];
      volley = null;
      drawGround();
    },
    setWind(v) {
      wind = v;
    },
    setAim(a) {
      aims[a.id] = a;
    },
    /** A new turn: the barrels stay where they were, the dotted lines go. */
    clearAims() {
      aims = Object.fromEntries(Object.entries(aims).map(([id, a]) => [id, { ...a, dots: null }]));
    },
    play(v, offset) {
      if (volley && volley.turn === v.turn) return;
      volley = { ...v, offset, next: 0, launched: false };
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      ro?.disconnect();
    },
  };
}
