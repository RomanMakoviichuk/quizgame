/**
 * The 3D penguin of «Пінгвіни на крижині»: a small skinned mesh drawn with plain WebGL,
 * every frame anew, so any angle and any moment of a step is there and nothing jumps.
 * The mesh is baked by server/tools/penguin-render/bake.js.
 *
 *   preparePenguin()                      start loading (safe to call many times)
 *   renderPenguins(poses, u)              draws up to 8 into its own canvas -> true if it could
 *   blitPenguin(ctx, i, u)                puts the i-th of them with its feet at (0, 0)
 *   createMotion() / moveMotion(m, …)     turns "runs / stands, this fast" into a living pose
 *
 * Pose (all optional but a): a — where it looks (0 right, PI/2 to the viewer), run 0..1, phase — of the
 * step, breath — seconds, color, flap 0..1 (the winner), balance 0..1 (flippers out), leanX / leanZ —
 * extra lean on the screen, squash, head — turn of the head, scarf — swing, tumble — rolls head over heels.
 */
const UNITS = 25.8; // game units in a model metre: a penguin is about 27 units tall on the screen
const CELL = { W: 46, H: 44, FOOT: 11 }; // game units per penguin, FOOT of them are under its feet
const COLS = 4;
const EL = Math.asin(0.56); // the camera of penguinScene.js

const VERT = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec2 aPart; attribute vec3 aBone;
uniform vec4 uM[21]; uniform vec4 uView; uniform vec2 uCam;
varying vec3 vP; varying vec3 vN; varying vec3 vPart;
vec3 bone(float b, vec4 v){ int i=int(b+.5)*3; return vec3(dot(uM[i],v),dot(uM[i+1],v),dot(uM[i+2],v)); }
void main(){
  // aBone: weight of the second bone, the first, the second
  vec4 p=vec4(aPos/16384.,1.),n=vec4(aNor,0.); float w=aBone.x/255.;
  vec3 q=mix(bone(aBone.y,p),bone(aBone.z,p),w);
  vN=mix(bone(aBone.y,n),bone(aBone.z,n),w);
  vP=p.xyz; vPart=vec3(aPart.x,aPart.y/255.,aBone.y<2.5?-1.:1.);
  float up=uCam.y*q.y-uCam.x*q.z, depth=uCam.x*q.y+uCam.y*q.z;
  gl_Position=vec4(uView.xy+vec2(q.x,up)*uView.zw,-depth*.3,1.);
}`;
const FRAG = `
precision highp float;
varying vec3 vP; varying vec3 vN; varying vec3 vPart; // part, ambient shade, side of a flipper
uniform vec3 uColor; uniform vec2 uCam; uniform float uPx;
float h1(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
// a detail finer than a pixel would only sparkle: it fades into its average
float det(vec3 p,float freq){return mix(ns(p),.5,smoothstep(.35,1.,freq*uPx));}
void main(){
 float id=floor(vPart.x+.5),ao=vPart.y; vec3 q=vP,n=normalize(vN),col; float gl=.12,sp=18.;
 vec3 h=vec3(q.x,q.y-.945,q.z);
 if(id<1.5){
  float an=atan(abs(q.x),q.z),fe=det(q*vec3(95,26,95),95.),fb=ns(q*vec3(38,60,38));
  vec3 back=mix(vec3(.035,.045,.062),vec3(.15,.175,.215),fe*.65+.2*smoothstep(.2,.8,fb));
  vec3 belly=vec3(.93,.92,.885)-.07*fe;
  float edge=1.42+.10*sin(q.y*7.)-.25*smoothstep(.62,.8,q.y)+(fe-.5)*.16;
  float w=smoothstep(edge+.06,edge-.06,an);
  belly=mix(belly,vec3(.97,.83,.42),smoothstep(.55,.80,q.y)*.62);
  col=mix(back,belly,w);
  col=mix(col,vec3(.018,.022,.032),smoothstep(.09,.02,abs(an-edge-.05))*.8*smoothstep(.15,.3,q.y));
  col=mix(col,vec3(.022,.026,.036)+.035*fe,smoothstep(.855,.90,q.y+.05*smoothstep(1.2,.3,an)));
  vec3 ep=vec3(abs(h.x)-.088,h.y-.045,h.z+.012); ep.yz=vec2(.9394*ep.y-.3429*ep.z,.3429*ep.y+.9394*ep.z);
  float ear=smoothstep(1.15,.7,length(ep/vec3(.075,.082,.042))+(fe-.5)*.25);
  col=mix(col,mix(vec3(1.,.50,.06),vec3(1.,.80,.30),smoothstep(.03,-.07,ep.y)),ear);
  n=normalize(n+(vec3(fe,fb,fe)-.5)*.16); gl=mix(.30,.06,w); sp=14.;
 }else if(id<2.5){ col=vec3(.03,.03,.04); float st=smoothstep(.010,.0,abs(h.y-.074+(h.z-.12)*.12));
  col=mix(col,vec3(.93,.42,.30),st*smoothstep(.10,.13,h.z)*smoothstep(.27,.22,h.z)); gl=.6;sp=50.;
 }else if(id<3.5){ col=vec3(.05,.022,.012);gl=2.6;sp=70.;
 }else if(id<4.5){ float fe=det(q*vec3(80,40,120),120.);
  float inner=smoothstep(.004,-.012,q.x*vPart.z-.012)*smoothstep(.076,.056,abs(q.z+.015));
  col=mix(vec3(.04,.05,.068)+.11*fe,vec3(.86,.86,.84)-.08*fe,inner); gl=.25;sp=16.;
 }else if(id<5.5){ col=vec3(.075,.07,.075)+.07*det(q*110.,110.);gl=.35;sp=22.;
 }else if(id<6.5){ col=vec3(.03);gl=.7;sp=40.;
 }else{ float an=atan(q.x,q.z),k=1.-smoothstep(.25,.8,52.*uPx);
  float rib=q.y<.745&&q.z>.1?sin(q.x*170.)*sin(q.y*170.):sin(an*46.+q.y*90.);
  col=vec3(.76+.16*rib*k)*(.9+.2*ns(q*60.)); n=normalize(n+vec3(0,rib*.16*k,0)); gl=.03; }
 vec3 V=vec3(0.,uCam.x,uCam.y);
 vec3 L=normalize(vec3(0.,.80,.62));
 float d=dot(n,L),k=max(d,0.)*mix(.45,1.,ao),wrap=max(0.,(d+.4)/1.4);
 vec3 amb=mix(vec3(.62,.76,.90),vec3(.66,.80,1.),n.y*.5+.5);
 vec3 c=col*(amb*.62*ao+vec3(1.02,.98,.92)*(k*.80+wrap*.10*ao));
 float rim=pow(1.-max(dot(n,V),0.),3.);
 c+=vec3(.55,.78,1.)*rim*(max(dot(n,normalize(vec3(.85,.45,-.45))),0.)+max(dot(n,normalize(vec3(-.85,.45,-.45))),0.))*.55*ao;
 c+=vec3(gl*pow(max(dot(reflect(-L,n),V),0.),sp)*mix(.4,1.,ao));
 c=c/(1.+c*.12); c=pow(clamp(c,0.,1.),vec3(1./1.9));
 if(id>6.5)c*=uColor;
 gl_FragColor=vec4(c,1.);
}`;

// ---------------------------------------------------------------- 3 x 4 matrices, row by row

const mul = (a, b) => {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  }
  return o;
};
const chain = (...m) => m.reduce(mul);
const move = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
const grow = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0];
const pitch = (t) => [1, 0, 0, 0, 0, Math.cos(t), -Math.sin(t), 0, 0, Math.sin(t), Math.cos(t), 0]; // + = leans forward (to +z)
const roll = (t) => [Math.cos(t), Math.sin(t), 0, 0, -Math.sin(t), Math.cos(t), 0, 0, 0, 0, 1, 0]; // + = leans to +x
const turnTo = (t) => [Math.cos(t), 0, Math.sin(t), 0, 0, 1, 0, 0, -Math.sin(t), 0, Math.cos(t), 0]; // + = looks to +x

function skeleton(p) {
  const { run = 0, phase = 0, breath = 0, flap = 0, balance = 0, leanX = 0, leanZ = 0, squash = 0, head = 0, scarf = 0, tumble = 0, shuffle = 0 } = p;
  const w = Math.sin(phase);
  const step = Math.max(run, shuffle * 0.35);
  const air = 1 + 0.012 * Math.sin(breath * 1.9) * (1 - run);
  const world = chain(
    move(0, 0.5, 0), roll(tumble), move(0, -0.5, 0),
    roll(leanX), pitch(leanZ),
    turnTo(Math.PI / 2 - p.a),
    grow(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5)
  );
  const body = chain(world, move(w * 0.03 * step, 0.02 + Math.abs(Math.cos(phase)) * 0.018 * step, 0), pitch(0.03 + 0.24 * run), roll(w * 0.13 * step), grow(air, 1, air));
  // the head stays level while the body leans and waddles, and looks where the turn goes
  const hd = chain(body, move(0, 0.9, 0), turnTo(head), roll(-w * 0.09 * step), pitch(-0.17 * run + 0.02 * Math.sin(breath * 1.3)), move(0, -0.9, 0));
  const wing = (side) => {
    const beat = run * 0.16 * Math.sin(phase * 2 + side) + flap * (0.5 + 0.55 * Math.sin(breath * 17));
    const out = 0.17 + run * 0.72 + balance * (0.75 + 0.12 * Math.sin(breath * 9 + side * 2)) * (1 - run) + beat + squash * 1.2;
    return chain(body, move(side * 0.205, 0.8, -0.01), roll(-side * Math.min(out, 2.1)), pitch(run * 0.45));
  };
  const leg = (side) => {
    const lift = Math.max(0, -w * side) * step;
    return chain(world, move(side * 0.115, 0.028 + lift * 0.06, 0.06 + Math.cos(phase) * side * 0.075 * run), turnTo(side * 0.2), pitch(lift * 0.5));
  };
  const end = chain(body, move(0, 0.8, 0.19), pitch(-scarf), roll(-w * 0.12 * step), move(0, -0.8, -0.19));
  return [body, hd, wing(-1), wing(1), leg(-1), leg(1), end].flat();
}

// ---------------------------------------------------------------- WebGL

let state = "idle"; // idle | loading | ready | failed
let data = null; // the mesh file
let R = null; // { canvas, gl, … }

export function preparePenguin() {
  if (state !== "idle") return;
  state = "loading";
  fetch("/assets/minigames/penguins/penguin.bin")
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
    .then((buf) => {
      data = buf;
      R = build();
      state = R ? "ready" : "failed";
    })
    .catch(() => {
      state = "failed";
    });
}
export const penguinFailed = () => state === "failed";

function build() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn("penguin3d:", gl.getShaderInfoLog(s));
      return null;
    }
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const [vertices, indices] = new Uint32Array(data, 0, 2);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(data, 8, vertices * 16), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data, 8 + vertices * 16, indices), gl.STATIC_DRAW);
  [["aPos", 3, gl.SHORT, false, 0], ["aPart", 2, gl.UNSIGNED_BYTE, false, 6], ["aNor", 3, gl.BYTE, true, 8], ["aBone", 3, gl.UNSIGNED_BYTE, false, 11]].forEach(([name, size, type, norm, at]) => {
    const loc = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, norm, 16, at);
  });
  gl.enable(gl.DEPTH_TEST);
  const u = Object.fromEntries(["uM", "uView", "uCam", "uPx", "uColor"].map((n) => [n, gl.getUniformLocation(program, n)]));
  gl.uniform2f(u.uCam, Math.sin(EL), Math.cos(EL));
  return { canvas, gl, u, indices, cw: 0, ch: 0 };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** u — canvas pixels per game unit. */
export function renderPenguins(poses, u) {
  if (state !== "ready") return false;
  if (R.gl.isContextLost()) {
    R = build(); // the graphics card was reset
    if (!R) {
      state = "failed";
      return false;
    }
  }
  const { gl, canvas } = R;
  const cw = Math.ceil(CELL.W * u);
  const ch = Math.ceil(CELL.H * u);
  // only grows: phones and the final table draw small ones by turns
  const w = Math.max(canvas.width, cw * Math.min(COLS, poses.length));
  const h = Math.max(canvas.height, ch * Math.ceil(poses.length / COLS));
  if (w !== canvas.width || h !== canvas.height) {
    canvas.width = w;
    canvas.height = h;
  }
  R.cw = cw;
  R.ch = ch;
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const m = u * UNITS; // pixels per model metre
  gl.uniform1f(R.u.uPx, 1 / m);
  poses.forEach((p, i) => {
    const x = (i % COLS) * cw + cw / 2;
    const y = Math.floor(i / COLS) * ch + ch - CELL.FOOT * u;
    gl.uniform4f(R.u.uView, (x / canvas.width) * 2 - 1, 1 - (y / canvas.height) * 2, (m / canvas.width) * 2, (m / canvas.height) * 2);
    gl.uniform4fv(R.u.uM, skeleton(p));
    gl.uniform3fv(R.u.uColor, rgb(p.color));
    gl.drawElements(gl.TRIANGLES, R.indices, gl.UNSIGNED_SHORT, 0);
  });
  return true;
}

/** The i-th penguin of the last renderPenguins, its feet at (0, 0) of ctx; `scale` on top of the rendered size. */
export function blitPenguin(ctx, i, u, scale = 1) {
  const { canvas, cw, ch } = R;
  ctx.drawImage(canvas, (i % COLS) * cw, Math.floor(i / COLS) * ch, cw, ch, (-cw / 2) * scale, (CELL.FOOT * u - ch) * scale, cw * scale, ch * scale);
}

// ---------------------------------------------------------------- motion

const ease = (from, to, dt, tau) => from + (to - from) * (1 - Math.exp(-dt / tau));

export const createMotion = (seed = 0) => ({ run: 0, phase: seed * 1.7, breath: seed * 2.3, balance: 0, shuffle: 0, head: 0, leanX: 0, leanZ: 0, squash: 0, squashV: 0, scarf: 0, scarfV: 0, flap: 0 });

/**
 * One frame of life. running, speed (units/s), turning (rad/s), tilt [x, y] of the ice, dt in seconds.
 * Everything eases, so starting, stopping and a hit are movements, not switches.
 */
export function moveMotion(m, { running = false, speed = 0, turning = 0, tilt = [0, 0], happy = false }, dt) {
  m.run = ease(m.run, running ? 1 : 0, dt, running ? 0.07 : 0.13);
  m.shuffle = ease(m.shuffle, !running && Math.abs(turning) > 0.4 ? 1 : 0, dt, 0.12);
  // sliding without running: flippers out to keep the balance
  m.balance = ease(m.balance, running ? 0 : Math.min(1, Math.max(0, speed - 10) / 40), dt, 0.14);
  m.phase += dt * (m.run * (11 + Math.min(9, speed * 0.1)) + (1 - m.run) * m.shuffle * 8.5 + (happy ? 9 : 0));
  m.breath += dt;
  m.flap = ease(m.flap, happy ? 1 : 0, dt, 0.2);
  m.head = ease(m.head, running ? 0 : Math.max(-0.45, Math.min(0.45, -turning * 0.14)), dt, 0.18);
  // it leans uphill, against the slope
  m.leanX = ease(m.leanX, -tilt[0] * 0.13, dt, 0.18);
  m.leanZ = ease(m.leanZ, -tilt[1] * 0.13, dt, 0.18);
  // two springs: the body after a hit, the end of the scarf behind the movement
  m.squashV += (-260 * m.squash - 17 * m.squashV) * dt;
  m.squash = Math.max(-0.12, Math.min(0.2, m.squash + m.squashV * dt));
  const want = m.run * (0.35 + 0.18 * Math.sin(m.phase * 2)) + m.balance * 0.15;
  m.scarfV += (90 * (want - m.scarf) - 9 * m.scarfV) * dt;
  m.scarf = Math.max(-0.1, Math.min(1.1, m.scarf + m.scarfV * dt));
  return m;
}
