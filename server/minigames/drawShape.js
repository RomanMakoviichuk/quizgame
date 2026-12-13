/**
 * «Намалюй фігуру» (id: draw) — 3 rounds of "draw it if you know it". Nobody is
 * shown the shape: the TV and the phones say only its name (a few seconds to get
 * ready), and everybody draws it on the phone with a finger from what they know.
 * The server compares each drawing with the shape and gives a per cent; the TV
 * then shows all the drawings side by side with the real shape over them.
 *
 * Rounds get harder: 1 — a simple shape (коло, трикутник, квадрат, ромб, овал),
 * 2 — a trickier one (зірка, шестикутник, восьмикутник, серце, нескінченність,
 * спіраль, півмісяць, блискавка), 3 — a hard one (куб, паралелепіпед, піраміда,
 * циліндр, конус, скрипічний ключ).
 *
 * The per cent: both the shape and the drawing are centred and scaled by their
 * larger side (so where and how big you draw does not matter), the drawing is
 * tried a little turned and a little stretched (a hand never gets the width
 * exactly) and, for a shape that is just as right the other way round (a spiral,
 * a lightning bolt, a cube seen from the left), mirrored too. It is judged strictly:
 *   precision — how far the drawn lines are from the shape's lines,
 *   coverage  — how far the shape's lines are from the drawn ones (what you missed),
 * both as a mean and as the worst tenth, plus two shares:
 *   missed — the part of the shape with no drawn line within NEAR,
 *   stray  — the part of the drawing with no shape line within NEAR.
 * error = mean + P90_WEIGHT · worst tenth, and the per cent is
 * 100 · e^(−error / TAU) · (1 − missed)^MISSED_POW · (1 − stray)^STRAY_POW,
 * so a few random lines (half the shape missing, the ink off the lines) score
 * about 10%, not 50–60%. Far more ink than the shape has (scribbling it all
 * over) adds to the error.
 * Points: the per cent × 10. Losers, ties and the bonus: as in globe.js.
 *
 * Server-authoritative: the shape's lines go to nobody before the result; the
 * phones send their strokes, the server scores.
 */
const crypto = require("crypto");

const ID = "draw";

const CONFIG = {
  ROUNDS: 3,
  INTRO_MS: Number(process.env.DRAW_INTRO_MS) || 12000,
  READY_MS: Number(process.env.DRAW_READY_MS) || 3000, // the name, 3-2-1, then draw
  DRAW_MS: Number(process.env.DRAW_DRAW_MS) || 15000,
  DRAW_3D_MS: Number(process.env.DRAW_DRAW_3D_MS) || 20000, // round 3 (the hard shapes) gets more time
  GRACE_MS: 1500, // the last drawings still accepted after the end
  RESULT_MS: Number(process.env.DRAW_RESULT_MS) || 11000, // time to look at every drawing on the TV
  // the per cent (calibrated: a neat hand ~85–90%, a shaky one ~70–80%, random lines ~10%, a wrong shape ≤ ~20%)
  TAU: 0.12, // the curve over the distance error: 0.02 -> ~85%, 0.05 -> ~66%
  P90_WEIGHT: 0.3, // how much the worst tenth of the points adds to the mean
  NEAR: 0.07, // a point farther than this from the other's lines counts as missed / stray
  MISSED_POW: 4,
  STRAY_POW: 3,
  TURNS: [-12, -6, 0, 6, 12], // degrees tried
  STRETCH: [0.8, 0.9, 1, 1.1, 1.25], // width ÷ height tried
  EXCESS_FREE: 1.8, // up to this much more ink than the shape's own lines is free (shaky hands)...
  EXCESS_PENALTY: 0.04, // ...each extra shape-length of ink adds this to the error
  MAX_STROKES: 40,
  MAX_POINTS: 4000, // all strokes together
  CANVAS: 1000, // the phones send coordinates 0..CANVAS
  TIE_SHARE_LAST: true,
};
const TOTAL_DURATION_MS =
  CONFIG.INTRO_MS + CONFIG.ROUNDS * (CONFIG.READY_MS + CONFIG.GRACE_MS + CONFIG.RESULT_MS) + 2 * CONFIG.DRAW_MS + CONFIG.DRAW_3D_MS + 15000;

// ---------------------------------------------------------------- shapes
// Lines in a 0..1 box, y down. Every shape is a list of polylines; a closed
// outline repeats its first point at the end.

const close = (pts) => [...pts, pts[0]];
const regular = (n, turnDeg = 0) =>
  close(
    Array.from({ length: n }, (_, k) => {
      const a = ((turnDeg + (360 * k) / n - 90) * Math.PI) / 180;
      return [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)];
    })
  );
const circle = () => close(Array.from({ length: 72 }, (_, k) => [0.5 + 0.5 * Math.cos((k * Math.PI) / 36), 0.5 + 0.5 * Math.sin((k * Math.PI) / 36)]));
const star = () =>
  close(
    Array.from({ length: 10 }, (_, k) => {
      const r = k % 2 ? 0.19 : 0.5;
      const a = ((k * 36 - 90) * Math.PI) / 180;
      return [0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)];
    })
  );
const heart = () =>
  close(
    Array.from({ length: 72 }, (_, k) => {
      const t = (k * Math.PI) / 36;
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [0.5 + x / 34, 0.46 - y / 34];
    })
  );
/** A box in oblique view: front w×h, the depth goes up-right by (dx, dy); only the visible edges. */
function box(w, h, dx, dy) {
  const F = [
    [0, dy],
    [w, dy],
    [w, dy + h],
    [0, dy + h],
  ];
  const B = F.map(([x, y]) => [x + dx, y - dy]);
  return [close(F), [F[0], B[0], B[1], F[1]], [B[1], B[2], F[2]]];
}
function pyramid() {
  const A = [0.5, 0];
  const L = [0, 0.86];
  const R = [0.7, 0.86];
  const RB = [1, 0.66];
  return [[L, R, RB], [L, A, R], [A, RB]];
}
/** An ellipse or a part of it (degrees, 0 = right, 90 = down). */
const ellipse = (cx, cy, rx, ry, from = 0, to = 360, n = 48) =>
  Array.from({ length: n + 1 }, (_, k) => {
    const a = ((from + ((to - from) * k) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
/** ∞: Bernoulli's lemniscate. */
const infinity = () =>
  close(
    Array.from({ length: 96 }, (_, k) => {
      const t = (k * Math.PI) / 48;
      const d = 1 + Math.sin(t) ** 2;
      return [0.5 + (0.5 * Math.cos(t)) / d, 0.5 + (0.5 * Math.sin(t) * Math.cos(t)) / d];
    })
  );
/** Three turns out from the middle. */
const spiral = () =>
  Array.from({ length: 96 }, (_, k) => {
    const t = (k / 95) * 6 * Math.PI;
    const r = (0.5 * t) / (6 * Math.PI);
    return [0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)];
  });
/** ☾: the outer circle's arc and the inner circle's arc between their two crossings. */
function crescent() {
  const R = 0.5;
  const [cx, cy] = [0.5, 0.5];
  const [dx, dy, r] = [0.24, -0.1, 0.42];
  const [ix, iy] = [cx + dx, cy + dy];
  const d = Math.hypot(dx, dy);
  const a = (R * R - r * r + d * d) / (2 * d);
  const h = Math.sqrt(R * R - a * a);
  const [ux, uy] = [dx / d, dy / d];
  const P1 = [cx + a * ux - h * uy, cy + a * uy + h * ux];
  const P2 = [cx + a * ux + h * uy, cy + a * uy - h * ux];
  const arc = (ox, oy, rr, a0, a1, n) => Array.from({ length: n + 1 }, (_, k) => [ox + rr * Math.cos(a0 + ((a1 - a0) * k) / n), oy + rr * Math.sin(a0 + ((a1 - a0) * k) / n)]);
  /** from P to Q round the circle (ox, oy, rr), the way whose middle passes `ok` */
  const between = (ox, oy, rr, P, Q, ok, n) => {
    const a0 = Math.atan2(P[1] - oy, P[0] - ox);
    let a1 = Math.atan2(Q[1] - oy, Q[0] - ox);
    if (a1 < a0) a1 += 2 * Math.PI;
    const m = (a0 + a1) / 2;
    if (!ok(ox + rr * Math.cos(m), oy + rr * Math.sin(m))) a1 -= 2 * Math.PI;
    return arc(ox, oy, rr, a0, a1, n);
  };
  const outer = between(cx, cy, R, P1, P2, (x, y) => Math.hypot(x - ix, y - iy) > r, 60);
  const inner = between(ix, iy, r, P2, P1, (x, y) => Math.hypot(x - cx, y - cy) < R, 40);
  return [[...outer, ...inner.slice(1)]];
}
/** A smooth line through the points (Catmull–Rom), `per` points per piece. */
function smooth(pts, per = 8) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
/** 𝄞 (traced from a printed G clef): from the curl's inner end out round the belly, up across into the tall
 * top loop, over its tip and straight down the stem, through the belly, to the hook and dot at the bottom. */
function trebleClef() {
  const raw = smooth([
    [0.34, 0.669], [0.307, 0.634], [0.3, 0.581], [0.325, 0.525], [0.378, 0.496], [0.44, 0.51], [0.479, 0.569],
    [0.471, 0.647], [0.422, 0.704], [0.352, 0.725], [0.273, 0.708], [0.215, 0.652], [0.198, 0.565], [0.223, 0.48],
    [0.278, 0.403], [0.34, 0.328], [0.388, 0.258], [0.414, 0.177], [0.412, 0.107], [0.39, 0.062], [0.369, 0.055],
    [0.347, 0.075], [0.328, 0.138], [0.319, 0.225], [0.324, 0.325], [0.339, 0.425], [0.359, 0.537], [0.378, 0.65],
    [0.395, 0.762], [0.409, 0.85], [0.403, 0.894], [0.375, 0.922], [0.331, 0.927], [0.297, 0.907], [0.287, 0.875],
    [0.305, 0.85], [0.328, 0.86],
  ], 4);
  const b = bbox([raw]); // into the 0..1 box, centred across
  const s = Math.max(b.w, b.h);
  return [raw.map(([x, y]) => [0.5 + (x - (b.x0 + b.x1) / 2) / s, (y - b.y0) / s])];
}
const lightning = () => close([[0.56, 0], [0.18, 0.56], [0.46, 0.56], [0.34, 1], [0.82, 0.38], [0.54, 0.38], [0.74, 0]]);
// the hidden back half of a base is not drawn (as in a school drawing without the dashes)
const cylinder = () => [ellipse(0.5, 0.14, 0.4, 0.14, 0, 360, 48), [[0.1, 0.14], [0.1, 0.86]], [[0.9, 0.14], [0.9, 0.86]], ellipse(0.5, 0.86, 0.4, 0.14, 0, 180, 24)];
const cone = () => [[[0.1, 0.84], [0.5, 0], [0.9, 0.84]], ellipse(0.5, 0.84, 0.4, 0.16, 0, 180, 24)];

// mirror: just as right drawn the other way round, so the drawing is tried mirrored too
const SHAPES = [
  { id: "circle", name: "Коло", tier: 0, lines: [circle()] },
  { id: "triangle", name: "Трикутник", tier: 0, lines: [regular(3)] },
  { id: "square", name: "Квадрат", tier: 0, lines: [regular(4, 45)] },
  { id: "rhombus", name: "Ромб", tier: 0, lines: [close([[0.5, 0], [0.8, 0.5], [0.5, 1], [0.2, 0.5]])] },
  { id: "oval", name: "Овал", tier: 0, lines: [ellipse(0.5, 0.5, 0.5, 0.32, 0, 360, 72)] },
  { id: "star", name: "Зірка", tier: 1, lines: [star()] },
  { id: "hexagon", name: "Шестикутник", tier: 1, lines: [regular(6, 30)] },
  { id: "octagon", name: "Восьмикутник", tier: 1, lines: [regular(8, 22.5)] },
  { id: "heart", name: "Серце", tier: 1, lines: [heart()] },
  { id: "infinity", name: "Нескінченність", tier: 1, lines: [infinity()] },
  { id: "spiral", name: "Спіраль", tier: 1, lines: [spiral()], mirror: true },
  { id: "crescent", name: "Півмісяць", tier: 1, lines: crescent(), mirror: true },
  { id: "lightning", name: "Блискавка", tier: 1, lines: [lightning()], mirror: true },
  { id: "cube", name: "Куб", tier: 2, lines: box(0.7, 0.7, 0.3, 0.3), mirror: true },
  { id: "cuboid", name: "Паралелепіпед", tier: 2, lines: box(0.8, 0.38, 0.2, 0.24), mirror: true },
  { id: "pyramid", name: "Піраміда", tier: 2, lines: pyramid(), mirror: true },
  { id: "cylinder", name: "Циліндр", tier: 2, lines: cylinder() },
  { id: "cone", name: "Конус", tier: 2, lines: cone() },
  { id: "clef", name: "Скрипічний ключ", tier: 2, lines: trebleClef(), mirror: true },
];

const round4 = (v) => Math.round(v * 10000) / 10000;
const publicLines = (shape) => shape.lines.map((l) => l.map(([x, y]) => [round4(x), round4(y)]));

// ---------------------------------------------------------------- scoring

function bbox(lines) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const l of lines)
    for (const [x, y] of l) {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
/** Centre on (0,0) and scale so the larger side is 1. */
function normalize(lines) {
  const b = bbox(lines);
  const s = Math.max(b.w, b.h) || 1;
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  return lines.map((l) => l.map(([x, y]) => [(x - cx) / s, (y - cy) / s]));
}
function rotate(lines, deg) {
  if (!deg) return lines;
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return lines.map((l) => l.map(([x, y]) => [x * c - y * s, x * s + y * c]));
}
/** Points along the lines every `step` (a single-point line stays a point). */
function resample(lines, step) {
  const out = [];
  for (const l of lines) {
    if (!l.length) continue;
    out.push(l[0]);
    let carry = 0;
    for (let i = 1; i < l.length; i++) {
      const [ax, ay] = l[i - 1];
      const [bx, by] = l[i];
      const len = Math.hypot(bx - ax, by - ay);
      let t = step - carry;
      while (t <= len) {
        out.push([ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len]);
        t += step;
      }
      carry = len - (t - step);
    }
  }
  return out;
}
function segments(lines) {
  const segs = [];
  for (const l of lines) {
    if (l.length === 1) segs.push([l[0], l[0]]);
    for (let i = 1; i < l.length; i++) segs.push([l[i - 1], l[i]]);
  }
  return segs;
}
function distToSegs(px, py, segs) {
  let best = Infinity;
  for (const [[ax, ay], [bx, by]] of segs) {
    const vx = bx - ax;
    const vy = by - ay;
    const l2 = vx * vx + vy * vy;
    let t = l2 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - (ax + t * vx);
    const dy = py - (ay + t * vy);
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
const pathLength = (lines) => segments(lines).reduce((n, [[ax, ay], [bx, by]]) => n + Math.hypot(bx - ax, by - ay), 0);
const mean = (a) => (a.length ? a.reduce((n, v) => n + v, 0) / a.length : Infinity);
const worstTenth = (a) => {
  if (!a.length) return Infinity;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(0.9 * s.length))];
};
const shareFar = (a) => (a.length ? a.filter((d) => d > CONFIG.NEAR).length / a.length : 1);

/**
 * The error of a drawing against a shape (both as polylines), so that
 * percentFor(error) is the per cent (see the top of the file); Infinity for nothing.
 */
function errorOf(shapeLines, drawn, { mirror = false } = {}) {
  const strokes = (drawn || []).filter((l) => Array.isArray(l) && l.length);
  const total = strokes.reduce((n, l) => n + l.length, 0);
  if (total < 2) return Infinity;
  const b = bbox(strokes);
  if (Math.max(b.w, b.h) < 1e-6) return Infinity;
  const T = normalize(shapeLines);
  const tSegs = segments(T);
  const tPts = resample(T, Math.max(0.012, pathLength(T) / 250)); // at most ~250 points, so a long shape is quick too
  // scribbling everything over is not drawing: far more ink than the shape has costs extra
  const ratio = pathLength(normalize(strokes)) / (pathLength(T) || 1);
  const excess = CONFIG.EXCESS_PENALTY * Math.max(0, ratio - CONFIG.EXCESS_FREE);
  // the same lines with evenly spaced points, at most ~400 of them, so a long drawing is quick to score
  const N = normalize(strokes);
  let step = 0.008;
  const even = () => N.map((l) => (l.length > 1 ? [...resample([l], step), l[l.length - 1]] : l));
  let E = total <= 400 ? N : even();
  while (E.reduce((n, l) => n + l.length, 0) > 400) {
    step *= 1.5;
    E = even();
  }
  let best = Infinity;
  // a shape that is right both ways round: the better of the drawing and its mirror image (judged
  // upright and unstretched) is the one tried in every turn and stretch
  let side = E;
  if (mirror) {
    const flipped = E.map((l) => l.map(([x, y]) => [-x, y]));
    const quick = (L) => {
      const D = normalize(L);
      const c = resample(T, 0.03).map(([x, y]) => distToSegs(x, y, segments(D)));
      const p = resample(D, 0.03).map(([x, y]) => distToSegs(x, y, tSegs));
      return mean(c) + mean(p);
    };
    if (quick(flipped) < quick(E)) side = flipped;
  }
  for (const deg of CONFIG.TURNS)
    for (const stretch of CONFIG.STRETCH) {
      const turned = normalize(rotate(side, deg));
      const D = normalize(stretch === 1 ? turned : turned.map((l) => l.map(([x, y]) => [x * stretch, y])));
      const dPts = resample(D, Math.max(0.012, step));
      const precision = dPts.map(([x, y]) => distToSegs(x, y, tSegs));
      const dSegs = segments(D);
      const coverage = tPts.map(([x, y]) => distToSegs(x, y, dSegs));
      const missed = shareFar(coverage);
      const stray = shareFar(precision);
      if (missed >= 1 || stray >= 1) continue;
      const dist =
        (mean(precision) + mean(coverage)) / 2 + (CONFIG.P90_WEIGHT * (worstTenth(precision) + worstTenth(coverage))) / 2;
      // the shares folded into the same error, so that e^(−err / TAU) multiplies by (1 − share)^POW
      const err = dist - CONFIG.TAU * (CONFIG.MISSED_POW * Math.log(1 - missed) + CONFIG.STRAY_POW * Math.log(1 - stray));
      if (err < best) best = err;
    }
  return best + excess;
}
const percentFor = (err) => (Number.isFinite(err) ? Math.max(0, Math.min(100, Math.round(100 * Math.exp(-err / CONFIG.TAU)))) : 0);
const scoreDrawing = (shapeLines, drawn, opts) => percentFor(errorOf(shapeLines, drawn, opts));

/** The strokes a phone sent, checked and trimmed; null when it is not a drawing. */
function cleanStrokes(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  let total = 0;
  for (const s of raw.slice(0, CONFIG.MAX_STROKES)) {
    if (!Array.isArray(s)) continue;
    const pts = [];
    for (const p of s) {
      if (total >= CONFIG.MAX_POINTS) break;
      const x = Number(p?.[0]);
      const y = Number(p?.[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      pts.push([Math.round(Math.max(0, Math.min(CONFIG.CANVAS, x))), Math.round(Math.max(0, Math.min(CONFIG.CANVAS, y)))]);
      total += 1;
    }
    if (pts.length) out.push(pts);
  }
  return out;
}

const losersFor = (n) => (n >= 4 ? 3 : n >= 2 ? 1 : 0);
const pick = (list) => list[crypto.randomInt(0, list.length)];

// ---------------------------------------------------------------- contest

function buildContest({ players, correctIndex, roundIndex }) {
  if (players.length < 2) return null;
  const anyWrong = players.some((p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex));
  if (!anyWrong) return null;
  return { minigameId: ID, mode: "rounds_drawing", roundIndex, contestantIds: players.map((p) => p.id) };
}

function onStart(mg) {
  mg.draw = {
    rounds: Array.from({ length: CONFIG.ROUNDS }, (_, i) => {
      const shape = pick(SHAPES.filter((s) => s.tier === Math.min(i, 2)));
      return { shape, drawMs: shape.tier === 2 ? CONFIG.DRAW_3D_MS : CONFIG.DRAW_MS, status: "pending", drawings: {}, showAt: 0, startAt: 0, endAt: 0 };
    }),
    index: -1,
    introEndsAt: 0,
    totals: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    pctSum: Object.fromEntries(mg.contestantIds.map((id) => [id, 0])),
    seq: 0,
    outcome: null,
  };
}

const goPayload = (mg, now) => ({
  rounds: mg.draw.rounds.length,
  introEndsAt: mg.draw.introEndsAt,
  serverNow: now,
  readyMs: CONFIG.READY_MS,
  drawMs: CONFIG.DRAW_MS,
  losers: losersFor(mg.contestantIds.length),
});
const publicRound = (mg, i) => {
  const r = mg.draw.rounds[i];
  return { index: i, total: mg.draw.rounds.length, shape: { id: r.shape.id, name: r.shape.name, tier: r.shape.tier }, showAt: r.showAt, startAt: r.startAt, endAt: r.endAt, status: r.status };
};
const progressPayload = (mg, i) => ({ index: i, done: Object.keys(mg.draw.rounds[i]?.drawings || {}).length, total: mg.contestantIds.length });

function roundResult(mg, i) {
  const r = mg.draw.rounds[i];
  const ranked = [...mg.contestantIds].sort((a, b) => (r.drawings[b]?.pct ?? -1) - (r.drawings[a]?.pct ?? -1) || (r.drawings[a]?.seq ?? 1e9) - (r.drawings[b]?.seq ?? 1e9));
  return {
    index: i,
    total: mg.draw.rounds.length,
    shape: { id: r.shape.id, name: r.shape.name, tier: r.shape.tier, lines: publicLines(r.shape) },
    players: ranked.map((id, k) => {
      const d = r.drawings[id];
      return d ? { id, rank: k + 1, pct: d.pct, points: d.points, strokes: d.strokes } : { id, rank: null, pct: 0, points: 0, strokes: [] };
    }),
    totals: { ...mg.draw.totals },
  };
}

// timeline -----------------------------------------------------------------

function onSync(mg, nowTs, ctx) {
  mg.draw.introEndsAt = nowTs + CONFIG.INTRO_MS;
  ctx.emitAll("draw:go", goPayload(mg, nowTs));
  ctx.setTimer(() => startRound(mg, 0, ctx), CONFIG.INTRO_MS);
}

function startRound(mg, i, ctx) {
  const t = mg.draw;
  if (i >= t.rounds.length) return finishGame(mg, ctx);
  const now = ctx.now();
  const r = t.rounds[i];
  t.index = i;
  r.status = "ready"; // only the name: nobody sees the shape before the result
  r.showAt = now;
  r.startAt = now + CONFIG.READY_MS;
  r.endAt = r.startAt + r.drawMs;
  ctx.emitAll("draw:round", { ...publicRound(mg, i), serverNow: now });
  ctx.emitAll("draw:progress", progressPayload(mg, i));
  ctx.setTimer(() => {
    if (t.index !== i || r.status !== "ready") return;
    r.status = "draw";
    ctx.emitAll("draw:round", { ...publicRound(mg, i), serverNow: ctx.now() });
    ctx.setTimer(() => closeRound(mg, i, ctx), Math.max(0, r.endAt + CONFIG.GRACE_MS - ctx.now()));
  }, CONFIG.READY_MS);
}

function closeRound(mg, i, ctx) {
  const t = mg.draw;
  const r = t.rounds[i];
  if (!r || (r.status !== "draw" && r.status !== "ready")) return;
  r.status = "done";
  for (const [id, d] of Object.entries(r.drawings)) {
    t.totals[id] += d.points;
    t.pctSum[id] += d.pct;
  }
  const now = ctx.now();
  ctx.emitAll("draw:result", { ...roundResult(mg, i), serverNow: now, nextAt: now + CONFIG.RESULT_MS });
  ctx.setTimer(() => startRound(mg, i + 1, ctx), CONFIG.RESULT_MS);
}

function finishGame(mg, ctx) {
  ctx.resolveNow();
}

// events -------------------------------------------------------------------

function sendState(mg, send, playerId, now, isDisplay) {
  const t = mg.draw;
  send("draw:go", goPayload(mg, now));
  const i = t.index;
  if (i < 0) return;
  const r = t.rounds[i];
  send("draw:round", { ...publicRound(mg, i), serverNow: now });
  send("draw:progress", progressPayload(mg, i));
  if (playerId && r.drawings[playerId]) send("draw:ack", { index: i });
  if (r.status === "done") send("draw:result", { ...roundResult(mg, i), serverNow: now });
}

function onClientEvent(mg, playerId, name, data, ctx) {
  const t = mg.draw;
  if (!t) return;
  const now = ctx.now();
  if (name === "draw:hello") {
    sendState(mg, (ev, d) => ctx.emitPlayer(playerId, ev, d), playerId, now, false);
    return;
  }
  if (name !== "draw:submit") return;
  const i = t.index;
  const r = t.rounds[i];
  if (!r || r.status !== "draw" || now < r.startAt || now > r.endAt + CONFIG.GRACE_MS) return;
  if (Number(data?.index) !== i || r.drawings[playerId] || !mg.contestantIds.includes(playerId)) return;
  const strokes = cleanStrokes(data?.strokes);
  if (!strokes) return;
  const lines = strokes.map((s) => s.map(([x, y]) => [x / CONFIG.CANVAS, y / CONFIG.CANVAS]));
  const pct = scoreDrawing(r.shape.lines, lines, { mirror: !!r.shape.mirror });
  r.drawings[playerId] = { strokes, pct, points: pct * 10, at: now, seq: ++t.seq };
  ctx.emitPlayer(playerId, "draw:ack", { index: i });
  ctx.emitAll("draw:progress", progressPayload(mg, i));
  const present = new Set(ctx.players().filter((p) => !p.disconnected).map((p) => p.id));
  if (mg.contestantIds.every((id) => r.drawings[id] || !present.has(id))) closeRound(mg, i, ctx);
}

function onDisplayHello(mg, send, ctx) {
  if (!mg.draw || !mg.draw.introEndsAt) return;
  sendState(mg, send, null, ctx.now(), true);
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
  const t = mg.draw;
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
  const t = mg.draw;
  const o = outcomeOf(mg);
  const played = t.rounds.filter((r) => r.status === "done");
  return {
    minigameScores: { ...t.totals },
    draw: {
      totals: { ...t.totals },
      avgPct: Object.fromEntries(mg.contestantIds.map((id) => [id, played.length ? Math.round(t.pctSum[id] / played.length) : 0])),
      ranked: [...o.ranked],
      topIds: [...o.topIds],
      tie: o.tie,
      allEqual: o.allEqual,
      plannedLosers: losersFor(mg.contestantIds.length),
      shapes: t.rounds.map((r) => r.shape.name),
      played: played.length,
    },
  };
}

module.exports = {
  ID,
  CONFIG,
  SHAPES,
  TOTAL_DURATION_MS,
  HELLO: "draw:hello",
  publicLines,
  errorOf,
  percentFor,
  scoreDrawing,
  cleanStrokes,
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
