import { useEffect, useMemo, useRef, useState } from "react";
import "./MapUkraineMinigame.css";
import gameClock from "../game/gameClock";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory } from "../game/victory";
import { FancyTitle, HowTo, Particles, StartPill, Vyshyvanka } from "./mgFancy";
import { MINIGAME_MUSIC } from "../game/loudness";

/**
 * «Карта України» (id: map) — 3 rounds, distance scoring. Server-authoritative
 * (server/minigames/mapUkraine.js): the cities, the distances and the points are
 * decided on the server; the place of a city is sent only with the result.
 *
 * The map: client/public/assets/minigames/ukraine-map/ukraine-map.json — the
 * oblasts with Crimea (MapSVG, CC BY 4.0), viewBox 0 0 1000 670. Pins travel in
 * those map units. The TV draws the map as it is; the phone turns it 90°
 * clockwise so it fills the screen's height (north is on the right).
 *
 * Events in:  map:go { rounds, introEndsAt, serverNow, maxPoints, fullKm, zeroKm, playMs, losers }
 *             map:round { index, total, announceAt, startAt, endAt, city }
 *             map:progress { index, answered, total }   map:ack { index, x, y }
 *             map:result { index, city, truth {x,y}, players [{id,x,y,km,points,rank}], totals, nextAt }
 * Out:        minigameEvent map:pin (after the marker was dragged and «Зафіксувати» pressed) { index, x, y } | map:hello
 */

// ---------------------------------------------------------------- sound hooks
// Everything plays on the TV only. Put a file in
// client/public/assets/minigames/ukraine-map/ and write its path here; null = silent.
const SOUND_DIR = "/assets/minigames/ukraine-map";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`, // loops under the whole minigame (no file yet = silent)
  intro: null, // the title appears
  countdown: "/assets/sounds/beep.mp3", // each 3-2-1 tick (the game's usual beep)
  roundStart: null, // the map opens for pins
  answer: null, // somebody locked a pin (TV hears every one)
  hurry: null, // the last 5 seconds
  reveal: "/assets/sounds/notification.mp3", // the real place + the pins
  final: null, // the final table (null -> the game's victory sound)
};
const VOLUME = { music: MINIGAME_MUSIC, intro: 0.6, countdown: 0.4, roundStart: 0.6, answer: 0.4, hurry: 0.5, reveal: 0.5, final: 0.6 };
void SOUND_DIR;

const MAP_URL = "/assets/minigames/ukraine-map/ukraine-map.json";
const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const LOSE_SOUNDS = [1, 2, 3, 4].map((n) => `/assets/sounds/lose/${n}.mp3`);
const TICK_MS = 100;
const FINAL_SCENE_MS = 11000;
const HIDDEN_BORDERS = new Set(["kyiv-city"]); // drawn as part of Kyiv oblast: its outline would give Kyiv away
const hiGroup = (id) => (id === "kyiv-city" ? "kyiv" : id); // Kyiv city lights up with its oblast, for the same reason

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
const kmText = (km) => (km == null ? "—" : `${km} км`);

// ---------------------------------------------------------------- the map data

let mapCache = null;
let mapPromise = null;
function loadMap() {
  if (mapCache) return Promise.resolve(mapCache);
  if (!mapPromise) {
    mapPromise = fetch(MAP_URL)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`map ${r.status}`))))
      .then((d) => {
        const [, , w, h] = String(d.viewBox || "0 0 1000 670").split(/\s+/).map(Number);
        mapCache = { w: w || 1000, h: h || 670, regions: Array.isArray(d.regions) ? d.regions : [], credit: d.credit || "" };
        return mapCache;
      })
      .catch((e) => {
        mapPromise = null;
        throw e;
      });
  }
  return mapPromise;
}
function useUkraineMap() {
  const [map, setMap] = useState(mapCache);
  useEffect(() => {
    if (map) return undefined;
    let alive = true;
    const tryLoad = (left) =>
      loadMap()
        .then((m) => alive && setMap(m))
        .catch(() => alive && left > 0 && setTimeout(() => tryLoad(left - 1), 1500));
    tryLoad(5);
    return () => {
      alive = false;
    };
  }, [map]);
  return map;
}

/**
 * The map with its overlays. Everything is given in map units (x 0..w, y 0..h);
 * `turned` draws it 90° clockwise (for a phone held upright).
 *   pins: [{ key, x, y, cls, label, img }]  lines: [{ key, x1, y1, x2, y2, cls }]  truth: { x, y, label }
 *   dragPin + onDrag(x, y): the phone's marker. A drag anywhere on the map moves
 *   the marker by the same distance (the finger never hides it); a tap alone
 *   moves nothing, so a stray touch can't put the marker somewhere else.
 */
export function UkraineMap({ map, turned = false, pins = [], lines = [], truth = null, dragPin = null, onDrag, hiAt = null, pinR = 9, fontSize = 18, className = "" }) {
  const svgRef = useRef(null);
  const drag = useRef(null); // { pointerId, sx, sy, px, py, cx, cy, moved }
  const pathRefs = useRef({});
  const [hiId, setHiId] = useState(null);
  // the oblast under hiAt lights up, as a country does on the globe
  const hx = hiAt ? Math.round(hiAt.x) : null;
  const hy = hiAt ? Math.round(hiAt.y) : null;
  useEffect(() => {
    if (hx == null || !map) {
      setHiId(null);
      return;
    }
    const svg = svgRef.current;
    let found = null;
    try {
      const pt = svg.createSVGPoint();
      pt.x = hx;
      pt.y = hy;
      for (const r of map.regions) {
        const el = pathRefs.current[r.id];
        if (el?.isPointInFill?.(pt)) {
          found = hiGroup(r.id);
          break;
        }
      }
    } catch {
      found = null; // an old browser: no highlight, the marker still works
    }
    setHiId(found);
  }, [hx, hy, map]);
  if (!map) return <div className={`mu-map ${className}`} />;
  const { w, h } = map;
  const vw = turned ? h : w;
  const vh = turned ? w : h;
  const view = (x, y) => (turned ? [h - y, x] : [x, y]);
  const clamp = (v, max) => Math.min(max, Math.max(0, v));

  const toMap = (e) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return turned ? { x: p.y, y: h - p.x } : { x: p.x, y: p.y };
  };
  const handlers =
    onDrag && dragPin
      ? {
          // a drag moves the marker by the finger's way; a tap puts it where the finger touched
          onPointerDown: (e) => {
            if (drag.current) return; // one finger at a time
            const p = toMap(e);
            if (!p) return;
            drag.current = { pointerId: e.pointerId, sx: p.x, sy: p.y, px: dragPin.x, py: dragPin.y, cx: e.clientX, cy: e.clientY, moved: false };
            e.currentTarget.setPointerCapture?.(e.pointerId);
          },
          onPointerMove: (e) => {
            const d = drag.current;
            if (!d || d.pointerId !== e.pointerId) return;
            if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 8) return;
            d.moved = true;
            const p = toMap(e);
            if (p) onDrag(clamp(d.px + p.x - d.sx, w), clamp(d.py + p.y - d.sy, h));
          },
          onPointerUp: (e) => {
            const d = drag.current;
            if (d?.pointerId !== e.pointerId) return;
            drag.current = null;
            if (!d.moved) onDrag(clamp(d.sx, w), clamp(d.sy, h));
          },
          onPointerCancel: () => {
            drag.current = null;
          },
        }
      : {};

  return (
    <svg ref={svgRef} className={`mu-map ${className}`} viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet" {...handlers}>
      <g transform={turned ? `translate(${h} 0) rotate(90)` : undefined}>
        {map.regions.map((r) =>
          HIDDEN_BORDERS.has(r.id) ? (
            <path key={r.id} ref={(el) => (pathRefs.current[r.id] = el)} d={r.path} className={`rg ${hiId && hiGroup(r.id) === hiId ? "hi" : ""}`} style={{ stroke: "#12294a", strokeWidth: 3 }} />
          ) : (
            <path key={r.id} ref={(el) => (pathRefs.current[r.id] = el)} d={r.path} className={`rg ${hiId && hiGroup(r.id) === hiId ? "hi" : ""}`} />
          )
        )}
      </g>
      {lines.map((l) => {
        const [x1, y1] = view(l.x1, l.y1);
        const [x2, y2] = view(l.x2, l.y2);
        return <line key={l.key} x1={x1} y1={y1} x2={x2} y2={y2} className={`line ${l.cls || ""}`} />;
      })}
      {pins.map((p) => {
        const [x, y] = view(p.x, p.y);
        return (
          <g key={p.key} className={`pin ${p.cls || ""}`} style={p.style}>
            {p.img ? (
              <image href={p.img} x={x - pinR * 1.6} y={y - pinR * 3.4} width={pinR * 3.2} height={pinR * 3.2} />
            ) : null}
            {p.cls === "draft" && (
              <>
                <line x1={x - pinR * 3} y1={y} x2={x + pinR * 3} y2={y} className="cross" />
                <line x1={x} y1={y - pinR * 3} x2={x} y2={y + pinR * 3} className="cross" />
              </>
            )}
            <circle cx={x} cy={y} r={pinR} />
            {p.label ? (
              <text x={x} y={y + pinR + fontSize} fontSize={fontSize} textAnchor="middle">
                {p.label}
              </text>
            ) : null}
          </g>
        );
      })}
      {truth &&
        (() => {
          const [x, y] = view(truth.x, truth.y);
          return (
            <g className="truth">
              <circle cx={x} cy={y} r={pinR * 1.2} className="wave" />
              <circle cx={x} cy={y} r={pinR * 0.9} className="core" />
              {truth.label ? (
                <text x={x} y={y - pinR * 1.8} fontSize={fontSize * 1.5} textAnchor="middle">
                  {truth.label}
                </text>
              ) : null}
            </g>
          );
        })()}
    </svg>
  );
}

/** True while the phone's screen is wider than tall (it turned with the phone). */
function useLandscape() {
  const q = "(orientation: landscape)";
  const get = () => typeof window !== "undefined" && !!window.matchMedia?.(q).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    if (!mq) return undefined;
    const f = () => setOn(mq.matches);
    f();
    mq.addEventListener ? mq.addEventListener("change", f) : mq.addListener(f);
    return () => (mq.removeEventListener ? mq.removeEventListener("change", f) : mq.removeListener(f));
  }, []);
  return on;
}

/**
 * Before the game: a phone that turns on its side, with the map on its screen
 * coming upright, so players know to hold the phone sideways.
 * `done`: the screen already turned with the phone.
 */
function RotateHint({ map, done }) {
  return (
    <div className={`mu-rotate ${done ? "done" : ""}`} role="img" aria-label="Поверни телефон боком">
      <svg className="mu-rotate-art" viewBox="-20 -20 200 200" aria-hidden="true">
        <path className="mu-rotate-arrow" d="M 150 52 A 74 74 0 0 0 52 8" />
        <path className="mu-rotate-arrow head" d="M 62 0 L 50 8 L 62 17" />
        <g className="mu-rotate-phone">
          <rect x="44" y="20" width="72" height="120" rx="12" className="body" />
          <rect x="49" y="30" width="62" height="100" rx="4" className="screen" />
          {map && (
            <g transform="translate(50 35) scale(0.0896)">
              <g transform="translate(670 0) rotate(90)">
                {map.regions.map((r) => (
                  <path key={r.id} d={r.path} className="rg" />
                ))}
              </g>
            </g>
          )}
          <rect x="70" y="24" width="20" height="3" rx="1.5" className="notch" />
        </g>
      </svg>
      <div className="mu-rotate-text">
        <b>{done ? "✓ Саме так!" : "↺ Поверни телефон боком"}</b>
        <span>{done ? "Тримай його так, поки шукаєш міста" : "Карта стане більшою, північ буде вгорі"}</span>
      </div>
    </div>
  );
}

function Title({ small }) {
  return (
    <FancyTitle prefix="mu" small={small} parts={[{ t: "Карта" }, { t: "України", cls: "acc" }]} />
  );
}

// The title screen's cities (map coordinates, as the server's projection puts them): they pop up in turn.
const INTRO_CITIES = [
  ["Київ", 465, 173], ["Львів", 106, 225], ["Одеса", 476, 503], ["Харків", 781, 212], ["Дніпро", 716, 341],
  ["Чернігів", 508, 81], ["Сімферополь", 663, 624], ["Полтава", 688, 246], ["Луганськ", 952, 332],
].map(([label, x, y], i) => ({ key: label, x, y, label, cls: "locked", style: { "--d": `${2 + i * 0.6}s` } }));

function Stage() {
  return (
    <div className="mu-stage" aria-hidden="true">
      <Vyshyvanka />
      <Particles kind="petals" count={22} />
      <span className="mu-fog f1" />
      <span className="mu-fog f2" />
      <span className="mu-vignette" />
    </div>
  );
}

function Ring({ msLeft, totalMs }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = totalMs ? Math.max(0, Math.min(1, msLeft / totalMs)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`mu-ring ${secs <= 5 && msLeft > 0 ? "hot" : ""}`}>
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
  if (n <= 0) return <p className="mu-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <div className="mu-lives">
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

// ---------------------------------------------------------------- component

export default function MapUkraineMinigame({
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
  const map = useUkraineMap();
  const [go, setGo] = useState(null);
  const [round, setRound] = useState(null);
  const landscape = useLandscape();
  const [progress, setProgress] = useState({ index: -1, answered: 0, total: 0 });
  const [mine, setMine] = useState({}); // index -> { x, y } (server-confirmed)
  const [draft, setDraft] = useState(null); // { index, x, y } — on the phone, not sent yet
  const [sent, setSent] = useState(null); // index sent, waiting for the ack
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
      "map:go": (d) =>
        setGo({
          introEndsAt: +d.introEndsAt,
          rounds: +d.rounds || 3,
          maxPoints: +d.maxPoints || 1000,
          fullKm: +d.fullKm || 15,
          zeroKm: +d.zeroKm || 450,
          playMs: +d.playMs || 15000,
          losers: +d.losers || 0,
          offset: off(d),
        }),
      "map:round": (d) => {
        setRound({ ...d, offset: off(d) });
        setDraft((dr) => (dr && dr.index === d.index ? dr : null));
      },
      "map:progress": (d) => setProgress(d || {}),
      "map:ack": (d) => {
        if (Number.isInteger(d?.index)) setMine((m) => ({ ...m, [d.index]: { x: +d.x, y: +d.y } }));
      },
      "map:result": (d) => setResult({ ...d, offset: off(d) }),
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
    socket.emit("minigameEvent", { name: "map:hello", data: {} });
  }, [isDisplay, isActive, socket, amContestant]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => gameClock.clearInterval(id);
  }, []);

  const isFinal = !!results && results.minigameId === "map" && !!results.map;

  // ---------------------------------------------------------------- phase
  const now = gameClock.now() + (round?.offset ?? go?.offset ?? 0);
  const res = result && round && result.index === round.index ? result : null;
  const phase = isFinal ? "final" : !round ? "intro" : res ? "result" : now < round.startAt ? "announce" : "live";
  const countdown = phase === "announce" ? Math.max(1, Math.ceil((round.startAt - now) / 1000)) : null;
  const msLeft = round ? Math.max(0, round.endAt - now) : 0;
  const playMs = round ? round.endAt - round.startAt : go?.playMs || 15000;

  // sounds (TV): every hook fires once per moment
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
  const totals = (isFinal ? results.map.totals : result?.totals) || {};
  const board = useMemo(
    () => [...contestantIds].sort((a, b) => (totals[b] || 0) - (totals[a] || 0) || nm(a).localeCompare(nm(b))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contestantIds, totals, namesById]
  );
  const cls = `mu-root ${isDisplay ? "mu-display" : "mu-mobile"} phase-${phase}${!isDisplay && landscape ? " mu-land" : ""}`;
  const locked = round ? mine[round.index] : null;

  // the phone's marker: starts in the middle of the map each round and only moves when dragged
  const marker = round && draft && draft.index === round.index ? draft : round ? { index: round.index, x: (map?.w || 1000) / 2, y: (map?.h || 670) / 2, moved: false } : null;
  const move = (x, y) => {
    if (!round || phase !== "live" || locked || sent === round.index) return;
    setDraft({ index: round.index, x, y, moved: true });
  };
  const lock = () => {
    if (!round || phase !== "live" || locked || sent === round.index || !marker?.moved) return;
    setSent(round.index);
    try {
      navigator.vibrate?.(20);
    } catch {
      /* no vibration */
    }
    socket?.emit("minigameEvent", { name: "map:pin", data: { index: round.index, x: marker.x, y: marker.y } });
  };

  // ================================================================== final
  if (isFinal) {
    const t = results.map;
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
    if (!isDisplay) {
      if (!t.ranked.includes(myPlayerId)) {
        return (
          <section className={cls}>
            <Stage />
            <Title />
            <p className="mu-muted">Дивись результати на головному екрані!</p>
          </section>
        );
      }
      const st = statusOf(myPlayerId);
      return (
        <section className={`${cls} st-${st}`}>
          <Stage />
          <Title small />
          <p className="mu-score">
            <b>{t.totals[myPlayerId] || 0}</b> балів
          </p>
          <p className="mu-place">
            {placeOf(myPlayerId)} місце з {t.ranked.length} · в середньому {kmText(t.avgKm?.[myPlayerId])} від міста
          </p>
          <p className={`mu-status ${st}`}>{STATUS[st]}</p>
          {st === "lost" && (
            <>
              <p className="mu-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
        </section>
      );
    }
    return (
      <section className={`${cls} mu-final`}>
        <Stage />
        <Title small />
        <p className="mu-final-sub">Підсумки · {t.rounds.map((r) => r.city).join(", ")}</p>
        <div className="mu-final-board">
          {t.ranked.map((id, k) => {
            const st = statusOf(id);
            return (
              <div key={id} className={`mu-final-row st-${st}`} style={{ "--k": k }}>
                <span className="pl">{placeOf(id)}</span>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">
                  {st === "win" && "👑 "}
                  {nm(id)}
                </span>
                <span className="cr">📍 ~{kmText(t.avgKm?.[id])}</span>
                <span className="pts">{t.totals[id] || 0}</span>
                <span className={`chip ${st}`}>
                  {STATUS[st]}
                  {st === "lost" ? " −1 ❤" : ""}
                </span>
              </div>
            );
          })}
        </div>
        {note && <p className={`mu-note ${t.tie ? "tie" : ""}`}>{note}</p>}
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
          <p className="mu-muted">Дивись на головний екран!</p>
        </section>
      );
    }
    if (phase === "intro") {
      return (
        <section className={cls}>
          <Stage />
          <Title />
          <RotateHint map={map} done={landscape} />
          <HowTo
            className="mu-howto"
            accent="#ffd500"
            goal={{ icon: "📍", text: "Знайди місто на карті України" }}
            facts={[
              { icon: "🔁", text: `${go?.rounds || 3} раунди` },
              { icon: "⏱", text: `${Math.round(playMs / 1000)} с на місто` },
              { icon: "🏆", text: `до ${go?.maxPoints || 1000} балів` },
            ]}
            steps={[
              { icon: "👆", title: "Торкнись області або тягни маркер", text: "Область підсвітиться, маркер стане туди, де місто" },
              { icon: "🔒", title: "Натисни «Зафіксувати»", text: "Після цього відповідь уже не змінити" },
              { icon: "🎯", title: `Ближче ${go?.fullKm || 15} км — усі ${go?.maxPoints || 1000} балів`, text: `Що далі, то менше; від ${go?.zeroKm || 450} км — 0`, tone: "good" },
            ]}
          />
        </section>
      );
    }
    const me = res?.players?.find((p) => p.id === myPlayerId);
    const myPin = res ? (me && me.x != null ? { x: me.x, y: me.y } : null) : locked || (phase === "live" ? marker : null);
    const pins = myPin ? [{ key: "me", x: myPin.x, y: myPin.y, cls: res || locked ? "locked" : "draft" }] : [];
    const lines = res && myPin ? [{ key: "l", x1: myPin.x, y1: myPin.y, x2: res.truth.x, y2: res.truth.y, cls: "mine" }] : [];
    const waiting = sent === round.index && !locked;
    return (
      <section className={`${cls} mu-phone-map`}>
        <Stage />
        <div className="mu-phone-top">
          <p className="mu-city">{round.city}</p>
          {phase === "live" ? <Ring msLeft={msLeft} totalMs={playMs} /> : <span className="mu-round-pill">Місто {round.index + 1}/{round.total}</span>}
        </div>
        <div className={`mu-phone-mapbox ${locked ? "locked" : ""}`}>
          <UkraineMap
            map={map}
            turned={!landscape}
            pins={pins}
            lines={lines}
            truth={res ? { x: res.truth.x, y: res.truth.y } : null}
            dragPin={phase === "live" && !locked && !waiting ? marker : null}
            onDrag={move}
            hiAt={myPin}
            pinR={11}
          />
          <span className="mu-north">{landscape ? "Пн ↑" : "Пн →"}</span>
          {phase === "announce" && (
            <div className="mu-countdown phone" key={countdown} style={{ position: "absolute" }}>
              {countdown}
            </div>
          )}
        </div>
        {res ? (
          <div className={`mu-phone-result ${me?.points ? "good" : "bad"}`}>
            <b>{me?.x == null ? "Не встиг — 0 балів" : `${kmText(me.km)} · +${me.points}`}</b>
            {me?.rank === 1 && <span>Ти найближче!</span>}
            <em>Усього: {res.totals?.[myPlayerId] || 0} балів</em>
          </div>
        ) : (
          <button type="button" className="mu-lock" disabled={phase !== "live" || !!locked || waiting || !marker?.moved} onClick={lock}>
            {locked ? "✓ Зафіксовано — чекаємо інших" : waiting ? "Надсилаю…" : marker?.moved ? "📍 Зафіксувати" : phase === "live" ? "Тягни пальцем — маркер рухається" : "Готуйся…"}
          </button>
        )}
      </section>
    );
  }

  // ================================================================== TV
  if (phase === "intro") {
    const secs = go ? Math.max(0, Math.ceil((go.introEndsAt - now) / 1000)) : null;
    const losers = go?.losers || 3;
    return (
      <section className={`${cls} mu-intro mgf-intro`}>
        <Stage />
        <Title />
        <p className="mu-tagline">Де це місто?</p>
        <div className="mu-intro-body">
          <div className="mu-intro-map">
            <UkraineMap map={map} pins={INTRO_CITIES} pinR={11} fontSize={26} />
          </div>
          <div className="mu-rules">
            <div className="mu-rule">
              <b>📍</b>
              <span>
                <strong>{go?.rounds || 3} міста.</strong> Тут з'являється назва, а ви ставите мітку на карті в телефоні.
              </span>
            </div>
            <div className="mu-rule">
              <b>🎯</b>
              <span>
                <strong>Ближче — більше балів.</strong> До {go?.fullKm || 15} км — {go?.maxPoints || 1000}, далі {go?.zeroKm || 450} км — нуль.
              </span>
            </div>
            <div className="mu-rule">
              <b>💀</b>
              <span>
                <strong>Найменше балів — мінус життя</strong> ({losers === 1 ? "1 гравець" : `${losers} гравці`}).
              </span>
            </div>
          </div>
        </div>
        <StartPill prefix="mu" secs={secs} />
      </section>
    );
  }

  const ranked = res ? [...res.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)) : [];
  const tvPins = res
    ? res.players.filter((p) => p.x != null).map((p) => ({ key: p.id, x: p.x, y: p.y, cls: "locked", label: nm(p.id), img: SPRITE(slotsById[p.id]) }))
    : [];
  const tvLines = res ? res.players.filter((p) => p.x != null).map((p) => ({ key: p.id, x1: p.x, y1: p.y, x2: res.truth.x, y2: res.truth.y })) : [];
  return (
    <section className={`${cls} mu-play`}>
      <Stage />
      <div className="mu-tv-top">
        <Title small />
        <span className="mu-round-pill">
          Місто {round.index + 1}/{round.total}
        </span>
      </div>
      <div className="mu-tv-body">
        <div className="mu-picture-col">
          <div className={`mu-map-frame ${res ? "result" : ""}`}>
            <UkraineMap map={map} pins={tvPins} lines={tvLines} truth={res ? { ...res.truth, label: res.city } : null} pinR={8} fontSize={17} />
            {phase === "announce" && (
              <div className="mu-countdown" key={countdown}>
                {countdown}
              </div>
            )}
          </div>
          {map?.credit && <p className="mu-credit">{map.credit}</p>}
        </div>
        <aside className="mu-side">
          <p className="mu-find">{res ? "Це було тут" : "Знайдіть на карті"}</p>
          <p className="mu-city">{round.city}</p>
          {phase === "live" && (
            <>
              <Ring msLeft={msLeft} totalMs={playMs} />
              <p className="mu-answered">
                Поставили мітку: <b>{progress.index === round.index ? progress.answered : 0}</b> з {progress.total || contestantIds.length}
              </p>
            </>
          )}
          {res && (
            <ol className="mu-km-list">
              {ranked.map((p, k) => (
                <li key={p.id} className={p.rank === 1 ? "top" : p.x == null ? "none" : ""} style={{ "--k": k }}>
                  <span className="rk">{p.rank ?? "—"}</span>
                  <img src={SPRITE(slotsById[p.id])} alt="" />
                  <span>{nm(p.id)}</span>
                  <span className="km">{p.x == null ? "без мітки" : kmText(p.km)}</span>
                  <b>+{p.points}</b>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
      <div className="mu-board">
        {board.map((id) => (
          <span key={id} className="mu-board-row">
            <img src={SPRITE(slotsById[id])} alt="" />
            {nm(id)} <b>{totals[id] || 0}</b>
          </span>
        ))}
      </div>
    </section>
  );
}
