/**
 * Turns the penguin (a signed distance field, the same shape as in penguin.html) into the mesh the
 * game draws: client/public/assets/minigames/penguins/penguin.bin. Run: node server/tools/penguin-render/bake.js
 *
 * File: uint32 vertices, uint32 indices, then 16 bytes per vertex: int16 x y z (1/16384 m),
 * uint8 part, uint8 ao, int8 normal x y z, uint8 weight (0..255 of bone B), uint8 bone A, uint8 bone B, 2 spare;
 * then uint16 indices. Bones: 0 torso, 1 head, 2/3 left/right flipper, 4/5 left/right foot, 6 the scarf's end.
 * Torso, head and scarf are in the torso's space, a flipper and a foot in their own.
 */
const fs = require("fs");
const path = require("path");
const len = Math.hypot;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const ell = (x, y, z, a, b, c) => { const k0 = len(x / a, y / b, z / c); const k1 = len(x / (a * a), y / (b * b), z / (c * c)); return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1; };
const cap = (x, y, z, ax, ay, az, bx, by, bz, r1, r2) => {
  const [px, py, pz, dx, dy, dz] = [x - ax, y - ay, z - az, bx - ax, by - ay, bz - az];
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return len(px - dx * h, py - dy * h, pz - dz * h) - (r1 + (r2 - r1) * h);
};
const rot = (a, u, v) => [Math.cos(a) * u + Math.sin(a) * v, -Math.sin(a) * u + Math.cos(a) * v];
const headOf = (x, y, z) => { const [b, c] = rot(-0.02, y - 0.945, z); return [x, b, c]; };

const torso = (x, y, z) => {
  let d = ell(x, y - 0.42, z + 0.01, 0.262, 0.4, 0.245);
  d = smin(d, ell(x, y - 0.62, z - 0.012, 0.222, 0.33, 0.205), 0.14);
  d = smin(d, ell(x, y - 0.86, z, 0.118, 0.17, 0.118), 0.12);
  const [hx, hy, hz] = headOf(x, y, z);
  d = smin(d, ell(hx, hy - 0.1, hz - 0.022, 0.098, 0.098, 0.125), 0.07);
  d = smin(d, cap(x, y, z, 0, 0.13, -0.2, 0, 0.02, -0.33, 0.07, 0.018), 0.09);
  return smin(d, ell(Math.abs(x) - 0.12, y - 0.12, z - 0.03, 0.105, 0.11, 0.13), 0.08);
};
const beak = (x, y, z) => { const h = headOf(x, y, z); return smin(cap(...h, 0, 0.095, 0.1, 0, 0.082, 0.225, 0.031, 0.018), cap(...h, 0, 0.082, 0.225, 0, 0.058, 0.285, 0.017, 0.006), 0.02); };
const eyes = (x, y, z) => { const h = headOf(x, y, z); return len(Math.abs(h[0]) - 0.084, h[1] - 0.122, h[2] - 0.078) - 0.0175; };
const flipper = (x, y, z) => {
  const zz = z + 0.03 * smooth(0, -0.45, y);
  return smin(ell(x - 0.012, y + 0.21, zz, 0.034, 0.255, 0.078 + 0.02 * smooth(-0.35, 0, y)), ell(x + 0.01, y + 0.02, zz, 0.05, 0.08, 0.08), 0.05);
};
const foot = (x, y, z) => {
  let t = ell(x, y - 0.012, z + 0.02, 0.058, 0.034, 0.08);
  t = smin(t, cap(x, y, z, 0, 0.02, -0.03, 0, 0.1, -0.05, 0.04, 0.045), 0.03); // the shin, up into the feathers
  for (const j of [-1, 0, 1]) t = smin(t, cap(x, y, z, j * 0.022, 0.006, 0.01, j * 0.055, -0.006, 0.125 - Math.abs(j) * 0.02, 0.026, 0.017), 0.025);
  return t;
};
const claws = (x, y, z) => Math.min(...[-1, 0, 1].map((j) => { const [a, b, c] = [j * 0.055, -0.006, 0.125 - Math.abs(j) * 0.02]; return cap(x, y, z, a, b + 0.004, c + 0.008, a, b - 0.012, c + 0.04, 0.01, 0.003); }));
const ring = (x, y, z) => { const [b, c] = rot(-0.16, y - 0.842, z - 0.004); const rr = len(x, c); return Math.min(len(rr - 0.146, (b + 0.026) * 0.85) - 0.048, len(rr - 0.132, (b - 0.03) * 0.85) - 0.041) * 0.9; };
const tail = (x, y, z) => {
  const yy = y - 0.81;
  const zz = z - 0.195 - 0.045 * smooth(0, -0.2, yy);
  const b = [Math.abs(x) - 0.04, Math.abs(yy + 0.115) - 0.115, Math.abs(zz) - 0.008];
  return (len(...b.map((v) => Math.max(v, 0))) + Math.min(Math.max(...b), 0) - 0.013) * 0.9;
};
const everything = (x, y, z) => Math.min(torso(x, y, z), ring(x, y, z), tail(x, y, z));

const grad = (f, p, e = 0.0015) => { const g = [0, 1, 2].map((i) => { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; return f(...a) - f(...b); }); const l = len(...g) || 1; return g.map((v) => v / l); };
const aoAt = (f, p, n) => { let a = 0, s = 1; for (let i = 1; i < 6; i++) { const h = 0.024 * i; a += Math.max(0, h - f(p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h)) * s; s *= 0.75; } return clamp(1 - 3 * a, 0, 1); };

/** Naive surface nets: one vertex per cell the surface crosses, then pulled exactly onto the surface. */
function mesh(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1);
  const at = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const v = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) v[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const id = new Int32Array(v.length).fill(-1);
  const pos = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const c = (m) => v[at(i + (m & 1), j + ((m >> 1) & 1), k + (m >> 2))];
    const sum = [0, 0, 0]; let cnt = 0;
    for (let m = 0; m < 8; m++) for (const ax of [0, 1, 2]) {
      const o = m | (1 << ax); if (o === m) continue;
      const [a, b] = [c(m), c(o)]; if (a < 0 === b < 0) continue;
      const q = [m & 1, (m >> 1) & 1, m >> 2]; q[ax] = a / (a - b); q.forEach((x, y) => (sum[y] += x)); cnt++;
    }
    if (!cnt) continue;
    let p = [i, j, k].map((x, y) => lo[y] + (x + sum[y] / cnt) * h);
    for (let r = 0; r < 3; r++) { const d = f(...p), g = grad(f, p); p = p.map((x, y) => x - g[y] * clamp(d, -h * 0.5, h * 0.5)); }
    id[at(i, j, k)] = pos.length; pos.push(p);
  }
  const tri = [];
  const step = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) for (const ax of [0, 1, 2]) {
    const a = v[at(i, j, k)] < 0, b = v[at(i + step[ax][0], j + step[ax][1], k + step[ax][2])] < 0;
    if (a === b) continue;
    const [u, w] = [step[(ax + 1) % 3], step[(ax + 2) % 3]];
    const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => id[at(i - u[0] * s - w[0] * t, j - u[1] * s - w[1] * t, k - u[2] * s - w[2] * t)]);
    if (q.includes(-1)) throw new Error("hole");
    tri.push(...(a ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]]));
  }
  return { pos, tri };
}

const verts = [];
const index = [];
function add(name, f, lo, hi, h, part, bones, { ao = f, mirror } = {}) {
  const m = mesh(f, lo, hi, h);
  for (const side of mirror ? [0, 1] : [0]) {
    const base = verts.length;
    const sx = side || !mirror ? 1 : -1;
    m.pos.forEach((p) => {
      const n = grad(f, p);
      const [a, b, w] = bones(p, side);
      verts.push([p[0] * sx, p[1], p[2], part, aoAt(ao, p, n), n[0] * sx, n[1], n[2], w, a, b]);
    });
    for (let i = 0; i < m.tri.length; i += 3) index.push(...(sx > 0 ? [0, 1, 2] : [0, 2, 1]).map((o) => base + m.tri[i + o]));
  }
  console.log(name, m.pos.length, "vertices", mirror ? "x2" : "");
}
const neck = (y) => smooth(0.8, 0.98, y);
add("torso", torso, [-0.33, -0.05, -0.42], [0.33, 1.22, 0.33], 0.02, 1, (p) => [0, 1, neck(p[1])], { ao: everything });
add("beak", beak, [-0.06, 0.94, 0.04], [0.06, 1.1, 0.34], 0.0065, 2, () => [0, 1, 1]);
add("eyes", eyes, [-0.12, 1.03, 0.03], [0.12, 1.11, 0.12], 0.006, 3, () => [0, 1, 1]);
add("flipper", flipper, [-0.09, -0.5, -0.15], [0.09, 0.12, 0.14], 0.0125, 4, (p, s) => [2 + s, 2 + s, 0], { mirror: true });
add("foot", foot, [-0.12, -0.05, -0.13], [0.12, 0.17, 0.17], 0.0105, 5, (p, s) => [4 + s, 4 + s, 0], { mirror: true });
add("claws", claws, [-0.08, -0.04, 0.09], [0.08, 0.02, 0.18], 0.0045, 6, (p, s) => [4 + s, 4 + s, 0], { mirror: true });
add("scarf", ring, [-0.22, 0.74, -0.22], [0.22, 0.96, 0.22], 0.013, 7, (p) => [0, 1, neck(p[1]) * 0.6], { ao: everything });
add("scarf end", tail, [-0.08, 0.54, 0.1], [0.08, 0.85, 0.28], 0.0095, 7, (p) => [0, 6, smooth(0.82, 0.74, p[1])], { ao: everything });

if (verts.length > 65535) throw new Error("too many vertices for uint16");
const out = Buffer.alloc(8 + verts.length * 16 + index.length * 2);
out.writeUInt32LE(verts.length, 0);
out.writeUInt32LE(index.length, 4);
verts.forEach((v, i) => {
  const o = 8 + i * 16;
  for (let k = 0; k < 3; k++) out.writeInt16LE(Math.round(v[k] * 16384), o + k * 2);
  out.writeUInt8(v[3], o + 6);
  out.writeUInt8(Math.round(v[4] * 255), o + 7);
  for (let k = 0; k < 3; k++) out.writeInt8(Math.round(v[5 + k] * 127), o + 8 + k);
  out.writeUInt8(Math.round(v[8] * 255), o + 11);
  out.writeUInt8(v[9], o + 12);
  out.writeUInt8(v[10], o + 13);
});
index.forEach((v, i) => out.writeUInt16LE(v, 8 + verts.length * 16 + i * 2));
const file = path.join(__dirname, "../../../client/public/assets/minigames/penguins/penguin.bin");
fs.writeFileSync(file, out);
console.log(verts.length, "vertices,", index.length / 3, "triangles,", Math.round(out.length / 1024), "KB");
