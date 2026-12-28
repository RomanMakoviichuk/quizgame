import { useEffect, useId, useMemo, useRef, useState } from "react";
import "./GlobeMinigame.css";
import gameClock from "../game/gameClock";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory } from "../game/victory";
import { HowTo } from "./mgFancy";
import { MINIGAME_MUSIC } from "../game/loudness";

/**
 * «Глобус» (id: globe) — 3 rounds: a country's name appears, everybody finds it
 * on a globe on the phone. Server-authoritative (server/minigames/globe.js):
 * the countries, the distances and the points are decided on the server; which
 * country it was is revealed only with the result.
 *
 * Plays in every quiz category except «Захист України» (there: «Карта України»).
 *
 * The world: client/public/assets/minigames/globe/world.json — country shapes
 * (Natural Earth 1:110m, public domain; Crimea is Ukraine), by ISO number only,
 * no names. Drawn here in an orthographic projection (the globe), without any
 * library: points behind the globe are pressed onto its edge.
 *
 * Phone: swipe (or the arrows) turns the globe, + / − zoom in for small
 * countries, a tap puts the marker (the country lights up), «Зафіксувати» sends it.
 *
 * Events in:  globe:go { rounds, introEndsAt, serverNow, maxPoints, fullKm, zeroKm, playMs, losers }
 *             globe:round { index, total, announceAt, startAt, endAt, country }
 *             globe:progress { index, answered, total }   globe:ack { index, lat, lon }
 *             globe:result { index, country, truth {id,lat,lon}, players [{id,lat,lon,km,inside,points,rank}], totals, nextAt }
 * Out:        minigameEvent globe:pin { index, lat, lon } | globe:hello
 */

// ---------------------------------------------------------------- sound hooks
// Everything plays on the TV only. Put a file in
// client/public/assets/minigames/globe/ and write its path here; null = silent.
const SOUND_DIR = "/assets/minigames/globe";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`, // loops under the whole minigame (no file yet = silent)
  intro: null,
  countdown: "/assets/sounds/beep.mp3",
  roundStart: null,
  answer: null,
  hurry: null,
  reveal: "/assets/sounds/notification.mp3",
  final: null, // null -> the game's victory sound
};
const VOLUME = { music: MINIGAME_MUSIC, intro: 0.6, countdown: 0.4, roundStart: 0.6, answer: 0.4, hurry: 0.5, reveal: 0.5, final: 0.6 };
void SOUND_DIR;

const WORLD_URL = "/assets/minigames/globe/world.json";
const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const LOSE_SOUNDS = [1, 2, 3, 4].map((n) => `/assets/sounds/lose/${n}.mp3`);
const TICK_MS = 100;
const FINAL_SCENE_MS = 11000;
const START_VIEW = { lon: 15, lat: 30, k: 1 }; // Europe and Africa in front
const ZOOMS = [1, 1.6, 2.6, 4, 6];
const ZOOM_MS = 380; // how long + / − takes to glide to the next step
/** Stop a + / − zoom glide (zoomRef holds { to, raf } while one runs). */
function stopZoomAnim(zoomRef) {
  if (zoomRef.current) cancelAnimationFrame(zoomRef.current.raf);
  zoomRef.current = null;
}
const TAP_PX = 10; // a finger that moved less than this is a tap, more is a swipe
// Countries drawn hatched with a word written across them instead of a colour (never a task).
// The word is printed on the land: anchored at (lat, lon), `size` = its letters' height in degrees of arc,
// it turns, shrinks at the globe's edge and zooms with the country, and never spills onto a neighbour.
const MARSH = { "643": { label: "Болота", lat: 63, lon: 97, size: 9 } };

function sfx(src, volume = 0.6) {
  if (!src) return;
  try {
    const a = new Audio(src);
    a.volume = volume;
    a.play().catch(() => {});
  } catch {
    /* audio unavailable */
  }
}
// a `<key>.mp3` dropped into SOUND_DIR wins over the default (game/mgSounds.js)
const sound = (key) => sfx(pickSound(`${SOUND_DIR}/${key}.mp3`, SOUNDS[key]), VOLUME[key] ?? 0.6);
const kmText = (km) => (km == null ? "—" : km === 0 ? "в країні" : `${km} км`);
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  return b >= 2 && b <= 4 ? few : many;
}

// ---------------------------------------------------------------- the world

let worldCache = null;
let worldPromise = null;
function loadWorld() {
  if (worldCache) return Promise.resolve(worldCache);
  if (!worldPromise) {
    worldPromise = fetch(WORLD_URL)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`world ${r.status}`))))
      .then((d) => {
        const countries = (d.countries || []).map((c) => {
          let minX = 180;
          let maxX = -180;
          let minY = 90;
          let maxY = -90;
          for (const p of c.p) for (const [x, y] of p[0]) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
          return { id: String(c.id), polys: c.p, box: [minX, minY, maxX, maxY] };
        });
        worldCache = { countries, credit: d.credit || "" };
        return worldCache;
      })
      .catch((e) => {
        worldPromise = null;
        throw e;
      });
  }
  return worldPromise;
}
function useWorld() {
  const [world, setWorld] = useState(worldCache);
  useEffect(() => {
    if (world) return undefined;
    let alive = true;
    const tryLoad = (left) =>
      loadWorld()
        .then((w) => alive && setWorld(w))
        .catch(() => alive && left > 0 && setTimeout(() => tryLoad(left - 1), 1500));
    tryLoad(5);
    return () => {
      alive = false;
    };
  }, [world]);
  return world;
}

function inRing(lon, lat, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** The country under a point (or null): only to light it up, the server does the scoring. */
function countryAt(world, lat, lon) {
  if (!world) return null;
  for (const c of world.countries) {
    const [a, b, x, y] = c.box;
    if (lon < a || lon > x || lat < b || lat > y) continue;
    if (c.polys.some((p) => inRing(lon, lat, p[0]) && !p.slice(1).some((h) => inRing(lon, lat, h)))) return c.id;
  }
  return null;
}

// ---------------------------------------------------------------- projection

const RAD = Math.PI / 180;
const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;
const clampLat = (lat) => Math.max(-80, Math.min(80, lat));

/** Orthographic projection centred on view {lon, lat}; r = globe radius, (cx, cy) its centre. */
function projector(view, cx, cy, r) {
  const l0 = view.lon * RAD;
  const p0 = view.lat * RAD;
  const sp0 = Math.sin(p0);
  const cp0 = Math.cos(p0);
  const project = (lon, lat) => {
    const l = lon * RAD - l0;
    const p = lat * RAD;
    const cp = Math.cos(p);
    const sp = Math.sin(p);
    const cl = Math.cos(l);
    const x = cp * Math.sin(l);
    const y = cp0 * sp - sp0 * cp * cl;
    const front = sp0 * sp + cp0 * cp * cl >= 0;
    if (front) return [cx + r * x, cy - r * y, true];
    const n = Math.hypot(x, y) || 1; // behind: pressed onto the edge
    return [cx + (r * x) / n, cy - (r * y) / n, false];
  };
  const invert = (sx, sy) => {
    const x = (sx - cx) / r;
    const y = (cy - sy) / r;
    const rho = Math.hypot(x, y);
    if (rho > 1) return null;
    if (rho < 1e-9) return { lat: view.lat, lon: view.lon };
    const c = Math.asin(rho);
    const sc = Math.sin(c);
    const cc = Math.cos(c);
    const lat = Math.asin(cc * sp0 + (y * sc * cp0) / rho) / RAD;
    const lon = view.lon + Math.atan2(x * sc, rho * cp0 * cc - y * sp0 * sc) / RAD;
    return { lat, lon: wrapLon(lon) };
  };
  return { project, invert };
}

/**
 * Text printed on the globe's surface at (lat, lon): an SVG matrix that maps the text's own units
 * (100 = one radian of arc, x to the east, y to the south) onto the screen, so the word turns and
 * foreshortens with the land under it. null when that spot faces away; `fade` dims it near the edge.
 */
function surfaceFrame(view, lat, lon, cx, cy, r) {
  const l0 = view.lon * RAD;
  const sp0 = Math.sin(view.lat * RAD);
  const cp0 = Math.cos(view.lat * RAD);
  const l = lon * RAD - l0;
  const p = lat * RAD;
  const sp = Math.sin(p);
  const cp = Math.cos(p);
  const sl = Math.sin(l);
  const cl = Math.cos(l);
  const depth = sp0 * sp + cp0 * cp * cl; // 1 = facing us, 0 = on the edge
  if (depth <= 0.08) return null;
  const x = cp * sl;
  const y = cp0 * sp - sp0 * cp * cl;
  // screen direction of one radian of arc to the east (d/dlon / cos(lat)) and to the north (d/dlat)
  const ex = cl;
  const ey = -(sp0 * sl);
  const nx = -sp * sl;
  const ny = -(cp0 * cp + sp0 * sp * cl);
  // text units are 1/100 radian: a tiny font-size inside a big scale draws badly in some browsers
  const k = r / 100;
  const f = (v) => v.toFixed(4);
  return {
    matrix: `matrix(${f(k * ex)} ${f(k * ey)} ${f(-k * nx)} ${f(-k * ny)} ${f(cx + r * x)} ${f(cy - r * y)})`,
    fade: Math.min(1, (depth - 0.08) / 0.22),
  };
}

function ringPath(ring, project) {
  let d = "";
  let anyFront = false;
  for (let i = 0; i < ring.length; i++) {
    const [x, y, front] = project(ring[i][0], ring[i][1]);
    if (front) anyFront = true;
    d += `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return anyFront ? `${d}Z` : "";
}
function countryPath(c, project) {
  let d = "";
  for (const p of c.polys) for (const ring of p) d += ringPath(ring, project);
  return d;
}
const GRATICULE = (() => {
  const lines = [];
  for (let lon = -180; lon < 180; lon += 30) lines.push(Array.from({ length: 33 }, (_, i) => [lon, -80 + i * 5]));
  for (let lat = -60; lat <= 60; lat += 30) lines.push(Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]));
  return lines;
})();
function lineOnFront(pts, project) {
  let d = "";
  let pen = false;
  for (const [lon, lat] of pts) {
    const [x, y, front] = project(lon, lat);
    if (!front) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    pen = true;
  }
  return d;
}

/**
 * The globe. size: the SVG's square side in its own units.
 *   view {lon, lat, k}: the point in front and the zoom.
 *   hotId / targetId: a country lit up (the player's pick / the right one).
 *   pins: [{ key, lat, lon, cls, label, img }]   lines: [{ key, a:{lat,lon}, b:{lat,lon}, cls }]
 *   onTap(lat, lon) / onTurn(update): the phone (update: a setState updater); a swipe turns, a tap picks,
 *   a two-finger pinch zooms.
 */
export function Globe({ world, view, size = 600, hotId = null, targetId = null, pins = [], lines = [], onTap, onTurn, className = "" }) {
  const svgRef = useRef(null);
  const drag = useRef(null);
  const uid = `gl${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const c = size / 2;
  const r = (size / 2 - 6) * (view.k || 1);
  const { project, invert } = projector(view, c, c, r);

  const paths = useMemo(() => {
    if (!world) return [];
    return world.countries.map((ct) => ({ id: ct.id, d: countryPath(ct, project) })).filter((x) => x.d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, view.lon, view.lat, view.k, size]);
  const grat = useMemo(
    () => GRATICULE.map((l) => lineOnFront(l, project)).filter(Boolean),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view.lon, view.lat, view.k, size]
  );

  const toSvg = (e) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y, scale: ctm.a || 1 };
  };
  // The handlers stay on the globe in every phase. They used to come off at a round's result:
  // a finger still down at that moment never sent its "up" here, the half-finished drag stayed
  // and every touch in the next round was ignored (the phone looked frozen).
  // One finger: a swipe turns, a tap picks. Two fingers: a pinch zooms, smoothly.
  const pinchSpan = (pts) => Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
  const handlers = {
    onPointerDown: (e) => {
      if (!onTap && !onTurn) return;
      // a new first finger: nothing else is on the screen, so anything left over is stale
      if (e.isPrimary || !drag.current) drag.current = { fingers: new Map() };
      const g = drag.current;
      const p = toSvg(e);
      if (!p) return;
      g.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      e.currentTarget.setPointerCapture?.(e.pointerId);
      if (g.fingers.size === 1) {
        Object.assign(g, { id: e.pointerId, sx: e.clientX, sy: e.clientY, px: p.x, py: p.y, view, moved: false, scale: p.scale, pinch: null });
      } else if (g.fingers.size === 2 && onTurn) {
        g.moved = true; // two fingers never pick
        g.pinch = { span: pinchSpan([...g.fingers.values()]), k: view.k || 1 };
      }
    },
    onPointerMove: (e) => {
      const g = drag.current;
      if (!g || !g.fingers.has(e.pointerId)) return;
      g.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.pinch) {
        if (g.fingers.size < 2) return;
        const k = Math.min(ZOOMS[ZOOMS.length - 1], Math.max(ZOOMS[0], g.pinch.k * (pinchSpan([...g.fingers.values()]) / g.pinch.span)));
        onTurn((v) => ({ ...v, k }));
        return;
      }
      if (g.id !== e.pointerId) return;
      const dx = e.clientX - g.sx;
      const dy = e.clientY - g.sy;
      if (!g.moved && Math.hypot(dx, dy) < TAP_PX) return;
      g.moved = true;
      if (!onTurn) return;
      // one globe radius of finger travel ~ 60° of turn
      const degPerPx = 60 / (r * g.scale);
      onTurn((v) => ({ ...v, lon: wrapLon(g.view.lon - dx * degPerPx), lat: clampLat(g.view.lat + dy * degPerPx) }));
    },
    onPointerUp: (e) => {
      const g = drag.current;
      if (!g || !g.fingers.has(e.pointerId)) return;
      g.fingers.delete(e.pointerId);
      if (g.fingers.size > 0) return; // a pinch ends when the last finger lifts
      drag.current = null;
      if (g.moved || g.id !== e.pointerId || !onTap) return;
      const at = invert(g.px, g.py);
      if (at) onTap(at.lat, at.lon);
    },
    onPointerCancel: () => {
      drag.current = null;
    },
    onLostPointerCapture: (e) => {
      const g = drag.current;
      if (g?.fingers.has(e.pointerId) && e.pointerId === g.id && g.fingers.size === 1) drag.current = null;
    },
  };

  const front = (lat, lon) => project(lon, lat);
  return (
    <svg ref={svgRef} className={`gl-map ${className}`} viewBox={`0 0 ${size} ${size}`} preserveAspectRatio="xMidYMid meet" {...handlers}>
      <defs>
        <pattern id="gl-hatch" patternUnits="userSpaceOnUse" width={size / 90} height={size / 90} patternTransform="rotate(45)">
          <rect width={size / 90} height={size / 90} fill="#3d3a22" />
          <line x1="0" y1="0" x2="0" y2={size / 90} stroke="#7d7440" strokeWidth={size / 300} />
        </pattern>
        <radialGradient id="gl-ocean" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#24415e" />
          <stop offset="100%" stopColor="#0c1828" />
        </radialGradient>
      </defs>
      <circle cx={c} cy={c} r={r + 4} className="halo" />
      <circle cx={c} cy={c} r={r} className="ocean" />
      {grat.map((d, i) => (
        <path key={`g${i}`} d={d} className="grat" />
      ))}
      {paths.map((p) => (
        <path key={p.id} d={p.d} className={`rg ${MARSH[p.id] ? "marsh" : ""} ${p.id === targetId ? "target" : p.id === hotId ? "hot" : ""}`} />
      ))}
      {Object.entries(MARSH).map(([id, m]) => {
        const shape = paths.find((p) => p.id === id);
        const at = shape && surfaceFrame(view, m.lat, m.lon, c, c, r);
        if (!at) return null;
        const clip = `${uid}-m${id}`;
        return (
          <g key={`m${id}`} className="marsh-label-wrap" style={{ opacity: at.fade }}>
            <clipPath id={clip}>
              <path d={shape.d} />
            </clipPath>
            <g clipPath={`url(#${clip})`}>
              <text transform={at.matrix} className="marsh-label" fontSize={m.size * RAD * 100} strokeWidth={m.size * RAD * 100 * 0.08} textAnchor="middle" dominantBaseline="middle">
                {m.label}
              </text>
            </g>
          </g>
        );
      })}
      {lines.map((l) => {
        const [x1, y1, f1] = front(l.a.lat, l.a.lon);
        const [x2, y2, f2] = front(l.b.lat, l.b.lon);
        if (!f1 && !f2) return null;
        return <line key={l.key} x1={x1} y1={y1} x2={x2} y2={y2} className={`line ${l.cls || ""}`} />;
      })}
      {pins.map((p) => {
        const [x, y, f] = front(p.lat, p.lon);
        if (!f) return null;
        const pr = size / 60;
        return (
          <g key={p.key} className={`pin ${p.cls || ""}`}>
            {p.img ? <image href={p.img} x={x - pr * 1.6} y={y - pr * 3.4} width={pr * 3.2} height={pr * 3.2} /> : null}
            {p.cls === "draft" && (
              <>
                <line x1={x - pr * 3} y1={y} x2={x + pr * 3} y2={y} className="cross" />
                <line x1={x} y1={y - pr * 3} x2={x} y2={y + pr * 3} className="cross" />
              </>
            )}
            {p.cls?.includes("drop") && <circle cx={x} cy={y} r={pr} className="ripple" />}
            <circle cx={x} cy={y} r={pr} />
            {p.label ? (
              <text x={x} y={y + pr + size / 32} fontSize={size / 32} textAnchor="middle">
                {p.label}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/** Turn smoothly to a view (the TV at the result); ms <= 1: follow the target at once. */
function useTurning(target, ms = 1200) {
  const [view, setView] = useState(target);
  const from = useRef(target);
  const instant = ms <= 1;
  if (instant) from.current = target;
  const key = `${target.lon},${target.lat},${target.k}`;
  useEffect(() => {
    if (instant) return undefined;
    const start = gameClock.now();
    const a = { ...from.current };
    const dl = wrapLon(target.lon - a.lon);
    setView(a);
    const id = gameClock.setInterval(() => {
      const f = Math.min(1, (gameClock.now() - start) / ms);
      const e = 1 - (1 - f) ** 3;
      const v = { lon: wrapLon(a.lon + dl * e), lat: a.lat + (target.lat - a.lat) * e, k: a.k + (target.k - a.k) * e };
      from.current = v;
      setView(v);
      if (f >= 1) gameClock.clearInterval(id);
    }, 40);
    return () => gameClock.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, instant]);
  return instant ? target : view;
}

function Title({ small }) {
  return (
    <header className={`gl-head ${small ? "small" : ""}`}>
      <h2 className="gl-title">
        <em>Глобус</em>
      </h2>
    </header>
  );
}

function Stage() {
  return (
    <div className="gl-stage" aria-hidden="true">
      <span className="gl-fog f1" />
      <span className="gl-fog f2" />
      <span className="gl-vignette" />
    </div>
  );
}

function Ring({ msLeft, totalMs }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = totalMs ? Math.max(0, Math.min(1, msLeft / totalMs)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`gl-ring ${secs <= 5 && msLeft > 0 ? "hot" : ""}`}>
      <svg viewBox="0 0 40 40">
        <circle cx="20" cy="20" r={r} className="track" />
        <circle cx="20" cy="20" r={r} className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <b>{secs}</b>
    </div>
  );
}

function Lives({ n }) {
  if (!Number.isFinite(n)) return null;
  if (n <= 0) return <p className="gl-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <div className="gl-lives">
      <span>Залишилось життів</span>
      <b>{"❤".repeat(Math.min(10, n))}</b>
    </div>
  );
}

function useMusic(enabled) {
  useEffect(() => {
    if (!enabled || !SOUNDS.music) return undefined;
    const a = new Audio(SOUNDS.music);
    a.loop = true;
    a.volume = VOLUME.music;
    a.play().catch(() => {});
    const off = gameClock.subscribe((paused) => (paused ? a.pause() : a.play().catch(() => {})));
    return () => {
      off?.();
      a.pause();
      a.removeAttribute("src");
    };
  }, [enabled]);
}

// ---------------------------------------------------------------- the intro (title screen)

// Places the intro drops pins on (only to look alive, never a task).
const INTRO_PLACES = [
  [50.45, 30.52], [48.86, 2.35], [51.5, -0.12], [40.71, -74], [-22.9, -43.2], [30.04, 31.24], [35.68, 139.7], [-33.87, 151.2],
  [-33.92, 18.42], [19.43, -99.13], [39.9, 116.4], [28.6, 77.2], [-34.6, -58.4], [-12.05, -77.04], [-1.29, 36.82], [61.2, -149.9],
  [64.15, -21.94], [-6.2, 106.85], [41.9, 12.5], [55.75, 37.6], [1.35, 103.8], [-41.3, 174.8], [64.8, -147.7], [25.2, 55.27],
];
const LANDMARKS = ["🗽", "🗼", "🗿", "🏯", "🐪", "🦘", "🐧", "🌋", "🕌", "🏰"];

/** Twinkling stars and a shooting star or two behind everything (pure CSS). */
function Stars({ count = 46 }) {
  const stars = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const h = (n) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1; // stable pseudo-random
        return { x: h(1) * 100, y: h(2) * 100, s: 1 + h(3) * 2.4, d: h(4) * 4, t: 2.4 + h(5) * 3 };
      }),
    [count]
  );
  return (
    <div className="gl-stars" aria-hidden="true">
      {stars.map((st, i) => (
        <i key={i} style={{ left: `${st.x}%`, top: `${st.y}%`, width: st.s, height: st.s, animationDelay: `${st.d}s`, animationDuration: `${st.t}s` }} />
      ))}
      <b className="gl-shoot s1" />
      <b className="gl-shoot s2" />
    </div>
  );
}

/** «ГЛОБУС»: the letters drop in one by one, then a gold shine runs across them. */
function IntroTitle() {
  return (
    <header className="gl-head gl-intro-head">
      <h2 className="gl-title gl-title-fancy" aria-label="Глобус">
        {"Глобус".split("").map((ch, i) => (
          <span key={i} style={{ "--i": i }} aria-hidden="true">
            {ch}
          </span>
        ))}
      </h2>
    </header>
  );
}

/** A spinning globe that the players' characters keep landing on, with landmarks and a plane around it. */
function IntroGlobe({ world, slots = [], compact = false }) {
  const [spin, setSpin] = useState(START_VIEW.lon - 40);
  const [drops, setDrops] = useState([]);
  const spinRef = useRef(spin);
  spinRef.current = spin;
  useEffect(() => {
    const id = gameClock.setInterval(() => setSpin((l) => wrapLon(l + 0.5)), 50);
    return () => gameClock.clearInterval(id);
  }, []);
  useEffect(() => {
    let n = 0;
    const drop = () => {
      // a place that is on the front and has just come round the edge, so it stays in sight a while
      const fresh = INTRO_PLACES.filter(([, lon]) => {
        const d = wrapLon(lon - spinRef.current);
        return d > -10 && d < 55;
      });
      if (!fresh.length) return;
      const [lat, lon] = fresh[Math.floor(Math.random() * fresh.length)];
      const slot = slots.length ? slots[n % slots.length] : (n % 8) + 1;
      n += 1;
      setDrops((list) => [...list.slice(-4), { key: `d${n}`, lat, lon, cls: "locked drop", img: SPRITE(slot) }]);
    };
    const first = gameClock.setTimeout(drop, 500);
    const id = gameClock.setInterval(drop, 1300);
    return () => {
      gameClock.clearTimeout(first);
      gameClock.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots.join(",")]);
  return (
    <div className={`gl-orbit ${compact ? "compact" : ""}`}>
      <span className="gl-orbit-glow" />
      <span className="gl-orbit-path p1" />
      <span className="gl-orbit-path p2" />
      <div className="gl-orbit-globe">
        <Globe world={world} view={{ lon: spin, lat: 22, k: 1 }} pins={drops} className="gl-intro-globe" />
      </div>
      {!compact && (
        <div className="gl-orbit-ring">
          {LANDMARKS.map((e, i) => (
            <span key={e} className="gl-sat" style={{ "--a": `${(360 / LANDMARKS.length) * i}deg` }}>
              <i>{e}</i>
            </span>
          ))}
        </div>
      )}
      <div className="gl-orbit-plane">
        <span>✈️</span>
      </div>
    </div>
  );
}

/** The TV globe: spins slowly while the players search, turns to the country at the result. */
function TvGlobe({ world, res, nm, slotsById, spinning }) {
  const [spin, setSpin] = useState(START_VIEW.lon);
  useEffect(() => {
    if (!spinning) return undefined;
    const id = gameClock.setInterval(() => setSpin((l) => wrapLon(l + 0.6)), 50);
    return () => gameClock.clearInterval(id);
  }, [spinning]);
  const target = res ? { lon: res.truth.lon, lat: clampLat(res.truth.lat * 0.8), k: 1.35 } : { lon: spin, lat: 20, k: 1 };
  const view = useTurning(target, res ? 1400 : 1);
  const pins = res ? res.players.filter((p) => p.lat != null).map((p) => ({ key: p.id, lat: p.lat, lon: p.lon, cls: "locked", label: nm(p.id), img: SPRITE(slotsById[p.id]) })) : [];
  const lines = res ? res.players.filter((p) => p.lat != null && !p.inside).map((p) => ({ key: p.id, a: p, b: res.truth })) : [];
  return <Globe world={world} view={view} targetId={res?.truth.id} pins={pins} lines={lines} className="gl-tv-globe" />;
}

// ---------------------------------------------------------------- component

export default function GlobeMinigame({
  socket,
  uiMode = "mobile",
  isActive,
  myPlayerId,
  namesById = {},
  slotsById = {},
  livesById = {},
  contestantIds = [],
  results,
  onSceneDone,
  onVideoStartedAt,
}) {
  const isDisplay = uiMode === "display";
  useEffect(() => {
    if (isDisplay) probeSounds(ownSoundUrls(SOUND_DIR, SOUNDS));
  }, [isDisplay]);
  const world = useWorld();
  const [go, setGo] = useState(null);
  const [round, setRound] = useState(null);
  const [progress, setProgress] = useState({ index: -1, answered: 0, total: 0 });
  const [mine, setMine] = useState({}); // index -> { lat, lon } (server-confirmed)
  const [draft, setDraft] = useState(null); // { index, lat, lon, countryId } — the phone's marker, not sent yet
  const [sent, setSent] = useState(null);
  const [view, setView] = useState(START_VIEW); // the phone's globe
  const viewRef = useRef(view);
  viewRef.current = view;
  const zoomAnim = useRef(null); // { to, raf } while + / − glides
  useEffect(() => () => stopZoomAnim(zoomAnim), []);
  const [result, setResult] = useState(null);
  const [, setTick] = useState(0);
  const sceneDoneRef = useRef(false);
  const soundRef = useRef({});
  useMusic(isDisplay && isActive);

  useEffect(() => {
    if (!isDisplay || !isActive || !onVideoStartedAt) return undefined;
    const t = gameClock.setTimeout(() => onVideoStartedAt(), 300);
    return () => gameClock.clearTimeout(t);
  }, [isDisplay, isActive, onVideoStartedAt]);

  useEffect(() => {
    if (!socket) return undefined;
    const off = (d) => Number(d?.serverNow ?? gameClock.now()) - gameClock.now();
    const handlers = {
      "globe:go": (d) =>
        setGo({
          introEndsAt: +d.introEndsAt,
          rounds: +d.rounds || 3,
          maxPoints: +d.maxPoints || 1000,
          fullKm: +d.fullKm || 50,
          zeroKm: +d.zeroKm || 2500,
          playMs: +d.playMs || 20000,
          losers: +d.losers || 0,
          offset: off(d),
        }),
      "globe:round": (d) => {
        setRound((old) => {
          if (!old || old.index !== d.index) {
            stopZoomAnim(zoomAnim);
            setView(START_VIEW); // every country starts from the same globe
          }
          return { ...d, offset: off(d) };
        });
        setDraft((dr) => (dr && dr.index === d.index ? dr : null));
      },
      "globe:progress": (d) => setProgress(d || {}),
      "globe:ack": (d) => {
        if (Number.isInteger(d?.index)) setMine((m) => ({ ...m, [d.index]: { lat: +d.lat, lon: +d.lon } }));
      },
      "globe:result": (d) => setResult({ ...d, offset: off(d) }),
    };
    Object.entries(handlers).forEach(([ev, fn]) => socket.on(ev, fn));
    return () => Object.entries(handlers).forEach(([ev, fn]) => socket.off(ev, fn));
  }, [socket]);

  const amContestant = contestantIds.includes(myPlayerId);

  useEffect(() => {
    if (!socket || !isActive || !isDisplay) return;
    socket.emit("minigameHello");
  }, [socket, isActive, isDisplay]);
  useEffect(() => {
    if (isDisplay || !isActive || !socket || !amContestant) return;
    socket.emit("minigameEvent", { name: "globe:hello", data: {} });
  }, [isDisplay, isActive, socket, amContestant]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => gameClock.clearInterval(id);
  }, []);

  const isFinal = !!results && results.minigameId === "globe" && !!results.globe;

  // ---------------------------------------------------------------- phase
  const now = gameClock.now() + (round?.offset ?? go?.offset ?? 0);
  const res = result && round && result.index === round.index ? result : null;
  const phase = isFinal ? "final" : !round ? "intro" : res ? "result" : now < round.startAt ? "announce" : "live";
  const countdown = phase === "announce" ? Math.max(1, Math.ceil((round.startAt - now) / 1000)) : null;
  const msLeft = round ? Math.max(0, round.endAt - now) : 0;
  const playMs = round ? round.endAt - round.startAt : go?.playMs || 20000;

  const sKey = !isDisplay
    ? null
    : phase === "intro" && go
      ? "intro"
      : phase === "announce" && countdown <= 3
        ? `c${round.index}-${countdown}`
        : phase === "live"
          ? msLeft <= 5000 && msLeft > 0
            ? `h${round.index}`
            : `s${round.index}`
          : phase === "result"
            ? `r${round.index}`
            : phase === "final"
              ? "final"
              : null;
  useEffect(() => {
    if (!sKey || soundRef.current[sKey]) return;
    soundRef.current[sKey] = true;
    if (sKey === "intro") sound("intro");
    else if (sKey.startsWith("c")) sound("countdown");
    else if (sKey.startsWith("h")) sound("hurry");
    else if (sKey.startsWith("s")) sound("roundStart");
    else if (sKey.startsWith("r")) sound("reveal");
    else {
      if (pickSound(`${SOUND_DIR}/final.mp3`, SOUNDS.final)) sound("final");
      else playVictory(0.5);
      if ((results?.loserIds || []).length) gameClock.setTimeout(() => sfx(LOSE_SOUNDS[Math.floor(Math.random() * 4)], 0.8), 1600);
    }
  }, [sKey, results]);
  const answeredRef = useRef(0);
  useEffect(() => {
    if (!isDisplay || !round || progress.index !== round.index) return;
    if (progress.answered > answeredRef.current) sound("answer");
    answeredRef.current = progress.answered;
  }, [isDisplay, round, progress]);
  useEffect(() => {
    answeredRef.current = 0;
  }, [round?.index]);

  useEffect(() => {
    if (isDisplay || !isFinal || soundRef.current.myFinal) return;
    soundRef.current.myFinal = true;
    if ((results.loserIds || []).includes(myPlayerId)) sfx(LOSE_SOUNDS[Math.floor(Math.random() * 4)], 0.8);
  }, [isDisplay, isFinal, results, myPlayerId]);

  useEffect(() => {
    if (!isFinal || !isDisplay || sceneDoneRef.current) return undefined;
    const t = gameClock.setTimeout(() => {
      sceneDoneRef.current = true;
      onSceneDone?.();
    }, FINAL_SCENE_MS);
    return () => gameClock.clearTimeout(t);
  }, [isFinal, isDisplay, onSceneDone]);

  const nm = (id) => namesById[id] || "Гравець";
  const totals = (isFinal ? results.globe.totals : result?.totals) || {};
  const board = useMemo(
    () => [...contestantIds].sort((a, b) => (totals[b] || 0) - (totals[a] || 0) || nm(a).localeCompare(nm(b))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contestantIds, totals, namesById]
  );
  const cls = `gl-root ${isDisplay ? "gl-display" : "gl-mobile"} phase-${phase}`;
  const locked = round ? mine[round.index] : null;
  const marker = round && draft && draft.index === round.index ? draft : null;
  const canPick = phase === "live" && !locked && sent !== round?.index;

  const tap = (lat, lon) => {
    if (!round || !canPick) return;
    setDraft({ index: round.index, lat, lon, countryId: countryAt(world, lat, lon) });
  };
  const lock = () => {
    if (!round || !canPick || !marker) return;
    setSent(round.index);
    try {
      navigator.vibrate?.(20);
    } catch {
      /* no vibration */
    }
    socket?.emit("minigameEvent", { name: "globe:pin", data: { index: round.index, lat: marker.lat, lon: marker.lon } });
  };
  const turn = (dLon, dLat) => setView((v) => ({ ...v, lon: wrapLon(v.lon + dLon / v.k), lat: clampLat(v.lat + dLat / v.k) }));
  // + / −: glide to the next zoom step (an animation frame at a time) instead of jumping to it
  const zoomTo = (to) => {
    stopZoomAnim(zoomAnim);
    const from = viewRef.current.k || 1;
    if (Math.abs(to - from) < 1e-6) return;
    const start = performance.now();
    const anim = { to, raf: 0 };
    const step = (t) => {
      if (zoomAnim.current !== anim) return; // stopped, or a newer glide took over
      const f = Math.min(1, (t - start) / ZOOM_MS);
      const e = 1 - (1 - f) ** 3; // ease-out
      const k = from * (to / from) ** e; // even steps to the eye: zoom is a ratio
      setView((v) => ({ ...v, k: f >= 1 ? to : k }));
      if (f < 1) anim.raf = requestAnimationFrame(step);
      else zoomAnim.current = null;
    };
    zoomAnim.current = anim;
    anim.raf = requestAnimationFrame(step);
  };
  const zoomGoal = zoomAnim.current?.to ?? view.k;
  // the next step up or down from where the globe is (a pinch can leave it between two steps)
  const zoom = (dir) => {
    const next = dir > 0 ? ZOOMS.find((z) => z > zoomGoal + 1e-6) : [...ZOOMS].reverse().find((z) => z < zoomGoal - 1e-6);
    if (next != null) zoomTo(next);
  };

  // ================================================================== final
  if (isFinal) {
    const t = results.globe;
    const loserIds = results.loserIds || [];
    const placeOf = (id) => 1 + t.ranked.filter((x) => t.totals[x] > t.totals[id]).length;
    const statusOf = (id) => (loserIds.includes(id) ? "lost" : t.topIds.includes(id) ? "win" : "safe");
    const STATUS = { win: "Переможець", safe: "У безпеці", lost: "Втрачено життя" };
    const note = t.allEqual
      ? "Однаковий рахунок у всіх — ніхто не втрачає життя"
      : t.tie
        ? `Нічия на межі: життя втрачають усі з однаковим рахунком (${loserIds.length})`
        : loserIds.length
          ? `Найменше балів — мінус життя (${loserIds.length})`
          : "";
    const played = t.rounds.length;
    if (!isDisplay) {
      if (!t.ranked.includes(myPlayerId)) {
        return (
          <section className={cls}>
            <Stage />
            <Title />
            <p className="gl-muted">Дивись результати на головному екрані!</p>
          </section>
        );
      }
      const st = statusOf(myPlayerId);
      return (
        <section className={`${cls} st-${st}`}>
          <Stage />
          <Title small />
          <p className="gl-score">
            <b>{t.totals[myPlayerId] || 0}</b> балів
          </p>
          <p className="gl-place">
            {placeOf(myPlayerId)} місце з {t.ranked.length} · влучив у {t.hits?.[myPlayerId] || 0} з {played}
          </p>
          <p className={`gl-status ${st}`}>{STATUS[st]}</p>
          {st === "lost" && (
            <>
              <p className="gl-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
        </section>
      );
    }
    return (
      <section className={`${cls} gl-final`}>
        <Stage />
        <Title small />
        <p className="gl-final-sub">Підсумки · {t.rounds.map((r) => r.country).join(", ")}</p>
        <div className="gl-final-board">
          {t.ranked.map((id, k) => {
            const st = statusOf(id);
            return (
              <div key={id} className={`gl-final-row st-${st}`} style={{ "--k": k }}>
                <span className="pl">{placeOf(id)}</span>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">
                  {st === "win" && "👑 "}
                  {nm(id)}
                </span>
                <span className="cr">
                  🎯 {t.hits?.[id] || 0}/{played}
                </span>
                <span className="pts">{t.totals[id] || 0}</span>
                <span className={`chip ${st}`}>
                  {STATUS[st]}
                  {st === "lost" ? " −1 ❤" : ""}
                </span>
              </div>
            );
          })}
        </div>
        {note && <p className={`gl-note ${t.tie ? "tie" : ""}`}>{note}</p>}
      </section>
    );
  }

  // ================================================================== phone
  if (!isDisplay) {
    if (!amContestant) {
      return (
        <section className={cls}>
          <Stage />
          <Title />
          <p className="gl-muted">Дивись на головний екран!</p>
        </section>
      );
    }
    if (phase === "intro") {
      const n = go?.rounds || 3;
      return (
        <section className={`${cls} gl-phone-intro`}>
          <Stage />
          <Stars count={28} />
          <IntroTitle />
          <div className="gl-phone-intro-globe">
            <IntroGlobe world={world} slots={[slotsById[myPlayerId]].filter(Boolean)} compact />
          </div>
          <HowTo
            className="gl-howto"
            accent="#5ad1ff"
            goal={{ icon: "🌍", text: "Знайди країну на глобусі" }}
            facts={[
              { icon: "🔁", text: `${n} ${plural(n, "раунд", "раунди", "раундів")}` },
              { icon: "⏱", text: `${Math.round(playMs / 1000)} с` },
              { icon: "🏆", text: `до ${go?.maxPoints || 1000} балів` },
            ]}
            steps={[
              { icon: "🔄", title: "Крути глобус пальцем", text: "Або стрілками; «+» чи двома пальцями наближуєш" },
              { icon: "👆", title: "Торкнись країни", text: "Вона підсвітиться, потім «Зафіксувати»" },
              { icon: "🎯", title: `Влучив — ${go?.maxPoints || 1000} балів`, text: "Промахнувся: що ближче, то більше", tone: "good" },
            ]}
          />
        </section>
      );
    }
    const me = res?.players?.find((p) => p.id === myPlayerId);
    const resView = res ? { lon: res.truth.lon, lat: clampLat(res.truth.lat * 0.8), k: Math.max(view.k, 1.3) } : view;
    const myPin = res ? (me && me.lat != null ? { lat: me.lat, lon: me.lon } : null) : locked || marker;
    const pins = myPin ? [{ key: "me", lat: myPin.lat, lon: myPin.lon, cls: res || locked ? "locked" : "draft" }] : [];
    const lines = res && myPin && !me?.inside ? [{ key: "l", a: myPin, b: res.truth, cls: "mine" }] : [];
    const waiting = sent === round.index && !locked;
    return (
      <section className={`${cls} gl-phone-map`}>
        <Stage />
        <div className="gl-phone-top">
          <p className="gl-city">{round.country}</p>
          {phase === "live" ? (
            <Ring msLeft={msLeft} totalMs={playMs} />
          ) : (
            <span className="gl-round-pill">
              Країна {round.index + 1}/{round.total}
            </span>
          )}
        </div>
        <div className={`gl-phone-mapbox ${locked ? "locked" : ""}`}>
          <Globe
            world={world}
            view={res ? resView : view}
            size={600}
            hotId={res ? null : marker?.countryId || null}
            targetId={res?.truth.id || null}
            pins={pins}
            lines={lines}
            onTap={canPick && !waiting ? tap : undefined}
            onTurn={!res ? setView : undefined}
          />
          {phase === "live" && !locked && <span className="gl-hint">Свайп — крутити · дотик — обрати</span>}
          {!res && (
            <div className="gl-controls">
              <button type="button" aria-label="Ліворуч" onClick={() => turn(-25, 0)}>
                ◀
              </button>
              <button type="button" aria-label="Вгору" onClick={() => turn(0, 20)}>
                ▲
              </button>
              <button type="button" aria-label="Вниз" onClick={() => turn(0, -20)}>
                ▼
              </button>
              <button type="button" aria-label="Праворуч" onClick={() => turn(25, 0)}>
                ▶
              </button>
              <button type="button" aria-label="Віддалити" disabled={zoomGoal <= ZOOMS[0] + 1e-6} onClick={() => zoom(-1)}>
                −
              </button>
              <button type="button" aria-label="Наблизити" disabled={zoomGoal >= ZOOMS[ZOOMS.length - 1] - 1e-6} onClick={() => zoom(1)}>
                +
              </button>
            </div>
          )}
          {phase === "announce" && (
            <div className="gl-countdown phone" key={countdown} style={{ position: "absolute" }}>
              {countdown}
            </div>
          )}
        </div>
        {res ? (
          <div className={`gl-phone-result ${me?.points ? "good" : "bad"}`}>
            <b>{me?.lat == null ? "Не встиг — 0 балів" : me.inside ? `🎯 Влучив! +${me.points}` : `${kmText(me.km)} від країни · +${me.points}`}</b>
            {me?.rank === 1 && !me.inside && <span>Ти найближче!</span>}
            <em>Усього: {res.totals?.[myPlayerId] || 0} балів</em>
          </div>
        ) : (
          <button type="button" className="gl-lock" disabled={!canPick || waiting || !marker} onClick={lock}>
            {locked ? "✓ Зафіксовано — чекаємо інших" : waiting ? "Надсилаю…" : marker ? "📍 Зафіксувати" : phase === "live" ? "Торкнись країни" : "Готуйся…"}
          </button>
        )}
      </section>
    );
  }

  // ================================================================== TV
  if (phase === "intro") {
    const secs = go ? Math.max(0, Math.ceil((go.introEndsAt - now) / 1000)) : null;
    const losers = go?.losers || 3;
    const n = go?.rounds || 3;
    return (
      <section className={`${cls} gl-intro`}>
        <Stage />
        <Stars />
        <IntroTitle />
        <p className="gl-tagline gl-tagline-fancy">
          <span className="gl-tag-pin">📍</span> Де ця країна?
        </p>
        <div className="gl-intro-body">
          <div className="gl-intro-map">
            <IntroGlobe world={world} slots={contestantIds.map((id) => slotsById[id]).filter(Boolean)} />
          </div>
          <div className="gl-rules">
            <div className="gl-rule" style={{ "--i": 0 }}>
              <b>🌍</b>
              <span>
                <strong>
                  {n} {plural(n, "країна", "країни", "країн")}.
                </strong>{" "}
                Тут з'являється назва, а ви шукаєте її на глобусі в телефоні.
              </span>
            </div>
            <div className="gl-rule" style={{ "--i": 1 }}>
              <b>🎯</b>
              <span>
                <strong>Влучив у країну — {go?.maxPoints || 1000}.</strong> Промахнувся — що ближче, то більше, далі {go?.zeroKm || 2500} км — нуль.
              </span>
            </div>
            <div className="gl-rule" style={{ "--i": 2 }}>
              <b>💀</b>
              <span>
                <strong>Найменше балів — мінус життя</strong> ({losers === 1 ? "1 гравець" : `${losers} гравці`}).
              </span>
            </div>
          </div>
        </div>
        {secs != null && secs > 0 && (
          <p className="gl-loading gl-start-pill">
            Старт за <b key={secs}>{secs}</b>
          </p>
        )}
      </section>
    );
  }

  const ranked = res ? [...res.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)) : [];
  return (
    <section className={`${cls} gl-play`}>
      <Stage />
      <div className="gl-tv-top">
        <Title small />
        <span className="gl-round-pill">
          Країна {round.index + 1}/{round.total}
        </span>
      </div>
      <div className="gl-tv-body">
        <div className="gl-picture-col">
          <div className={`gl-map-frame ${res ? "result" : ""}`}>
            <TvGlobe world={world} res={res} nm={nm} slotsById={slotsById} spinning={!res} />
            {phase === "announce" && (
              <div className="gl-countdown" key={countdown}>
                {countdown}
              </div>
            )}
          </div>
          {world?.credit && <p className="gl-credit">{world.credit}</p>}
        </div>
        <aside className="gl-side">
          <p className="gl-find">{res ? "Це була" : "Знайдіть на глобусі"}</p>
          <p className="gl-city">{round.country}</p>
          {phase === "live" && (
            <>
              <Ring msLeft={msLeft} totalMs={playMs} />
              <p className="gl-answered">
                Обрали: <b>{progress.index === round.index ? progress.answered : 0}</b> з {progress.total || contestantIds.length}
              </p>
            </>
          )}
          {res && (
            <ol className="gl-km-list">
              {ranked.map((p, k) => (
                <li key={p.id} className={p.inside ? "top" : p.lat == null ? "none" : ""} style={{ "--k": k }}>
                  <span className="rk">{p.rank ?? "—"}</span>
                  <img src={SPRITE(slotsById[p.id])} alt="" />
                  <span>{nm(p.id)}</span>
                  <span className="km">{p.lat == null ? "без мітки" : p.inside ? "🎯 влучив" : kmText(p.km)}</span>
                  <b>+{p.points}</b>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
      <div className="gl-board">
        {board.map((id) => (
          <span key={id} className="gl-board-row">
            <img src={SPRITE(slotsById[id])} alt="" />
            {nm(id)} <b>{totals[id] || 0}</b>
          </span>
        ))}
      </div>
    </section>
  );
}
