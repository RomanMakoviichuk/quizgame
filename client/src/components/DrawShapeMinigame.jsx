import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import "./DrawShapeMinigame.css";
import gameClock from "../game/gameClock";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory } from "../game/victory";
import { ChalkHero, FancyTitle, HowTo, Particles, StartPill } from "./mgFancy";
import { MINIGAME_MUSIC } from "../game/loudness";

/**
 * «Намалюй фігуру» (id: draw) — 3 rounds: nobody is shown the shape, only its
 * name (3-2-1), and everybody draws it on the phone from what they know. Server-
 * authoritative (server/minigames/drawShape.js): the shape's lines reach
 * everybody only with the result; the server scores each drawing in per cent.
 *
 * Phone: a square pad — draw with a finger in as many lines as you like,
 * «Назад» takes the last line away, «Стерти» clears, «Готово» sends (at the
 * end of the time the drawing is sent by itself).
 * TV: the name, then "draw it!", then everybody's drawings side by side, each
 * with the real shape drawn faintly over it and the per cent.
 *
 * Events in:  draw:go { rounds, introEndsAt, serverNow, readyMs, drawMs, losers }
 *             draw:round { index, total, shape {id,name,tier}, showAt, startAt, endAt, status, serverNow }
 *             draw:progress { index, done, total }   draw:ack { index }
 *             draw:result { index, shape {id,name,tier,lines}, players [{id,rank,pct,points,strokes}], totals, nextAt }
 * Out:        minigameEvent draw:submit { index, strokes [[[x,y]...]...] (0..1000) } | draw:hello
 */

// ---------------------------------------------------------------- sound hooks
// Everything plays on the TV only. Put a file in
// client/public/assets/minigames/draw-shape/ and write its path here; null = silent.
const SOUND_DIR = "/assets/minigames/draw-shape";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`, // loops under the whole minigame (no file yet = silent)
  intro: null,
  countdown: "/assets/sounds/beep.mp3",
  show: null, // the name appears (3-2-1)
  drawStart: null, // draw!
  answer: null, // somebody finished a drawing
  hurry: null,
  reveal: "/assets/sounds/notification.mp3",
  final: null, // null -> the game's victory sound
};
const VOLUME = { music: MINIGAME_MUSIC, intro: 0.6, countdown: 0.4, show: 0.6, drawStart: 0.6, answer: 0.4, hurry: 0.5, reveal: 0.5, final: 0.6 };
void SOUND_DIR;

const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const LOSE_SOUNDS = [1, 2, 3, 4].map((n) => `/assets/sounds/lose/${n}.mp3`);
const TICK_MS = 100;
const FINAL_SCENE_MS = 11000;
const GALLERY_MS = 12000; // the TV first shows every drawing of every round, then the final board
const CANVAS = 1000;
const MIN_STEP = 6; // a finger moving less than this (in pad units) adds no point
const TIER = ["Проста фігура", "Складніша фігура", "Найскладніша фігура"];
const ACCUSATIVE = { Коло: "коло", Трикутник: "трикутник", Квадрат: "квадрат", Ромб: "ромб", Зірка: "зірку", Шестикутник: "шестикутник", Восьмикутник: "восьмикутник", Серце: "серце", Куб: "куб", Паралелепіпед: "паралелепіпед", Піраміда: "піраміду", Блискавка: "блискавку", "Скрипічний ключ": "скрипічний ключ" };
const toDraw = (name) => ACCUSATIVE[name] || String(name || "").toLowerCase();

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
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  return b >= 2 && b <= 4 ? few : many;
}
const pctClass = (p) => (p >= 75 ? "great" : p >= 50 ? "good" : p >= 25 ? "meh" : "bad");

// ---------------------------------------------------------------- geometry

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
/** The shape (0..1 box) placed the way the server compares it: same centre, larger side = the drawing's larger side. */
function fitTo(shapeLines, strokes) {
  const sb = bbox(shapeLines);
  const ss = Math.max(sb.w, sb.h) || 1;
  let cx = CANVAS / 2;
  let cy = CANVAS / 2;
  let size = CANVAS * 0.8;
  if (strokes?.length) {
    const b = bbox(strokes);
    if (Number.isFinite(b.w) && Math.max(b.w, b.h) > 10) {
      cx = (b.x0 + b.x1) / 2;
      cy = (b.y0 + b.y1) / 2;
      size = Math.max(b.w, b.h);
    }
  }
  const k = size / ss;
  const mx = (sb.x0 + sb.x1) / 2;
  const my = (sb.y0 + sb.y1) / 2;
  return shapeLines.map((l) => l.map(([x, y]) => [cx + (x - mx) * k, cy + (y - my) * k]));
}
const pointsAttr = (l) => l.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(" ");

/** A drawing (canvas units) with the shape faintly over it; or the shape alone, big. */
export function ShapeView({ lines = null, strokes = null, className = "" }) {
  const ghost = lines ? fitTo(lines, strokes) : null;
  // the view hugs what is drawn (a stroke off the canvas edge or a big ghost too),
  // square, with room for the line width: nothing pokes out of its tile on the TV
  const all = [...(ghost || []), ...(strokes || [])].filter((l) => l && l.length);
  let view = `-40 -40 ${CANVAS + 80} ${CANVAS + 80}`;
  if (all.length) {
    const b = bbox(all);
    if (Number.isFinite(b.w) && Number.isFinite(b.h)) {
      const side = Math.max(b.w, b.h, 200) + 120;
      const cx = (b.x0 + b.x1) / 2;
      const cy = (b.y0 + b.y1) / 2;
      view = `${Math.round(cx - side / 2)} ${Math.round(cy - side / 2)} ${Math.round(side)} ${Math.round(side)}`;
    }
  }
  return (
    <svg className={`ds-shape ${className}`} viewBox={view} preserveAspectRatio="xMidYMid meet">
      {ghost && ghost.map((l, k) => <polyline key={`g${k}`} className={strokes ? "ghost" : "sample"} points={pointsAttr(l)} />)}
      {strokes && strokes.map((l, k) => (l.length === 1 ? <circle key={`s${k}`} className="ink-dot" cx={l[0][0]} cy={l[0][1]} r="8" /> : <polyline key={`s${k}`} className="ink" points={pointsAttr(l)} />))}
    </svg>
  );
}

// ---------------------------------------------------------------- pieces

function Title({ small }) {
  return (
    <FancyTitle prefix="ds" small={small} fx="chalk" parts={[{ t: "Намалюй" }, { t: "фігуру", cls: "acc" }]} />
  );
}

function Stage() {
  return (
    <div className="ds-stage" aria-hidden="true">
      <Particles kind="chalk" count={30} />
      <span className="ds-fog f1" />
      <span className="ds-fog f2" />
      <span className="ds-vignette" />
    </div>
  );
}

function Ring({ msLeft, totalMs }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = totalMs ? Math.max(0, Math.min(1, msLeft / totalMs)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`ds-ring ${secs <= 5 && msLeft > 0 ? "hot" : ""}`}>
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
  if (n <= 0) return <p className="ds-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <div className="ds-lives">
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

/** The phone's drawing pad: any number of lines, drawn with a finger (or a mouse). */
function DrawPad({ strokes, setStrokes, disabled }) {
  const ref = useRef(null);
  const drawing = useRef(false);
  const toPad = (e) => {
    const r = ref.current.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * CANVAS;
    const y = ((e.clientY - r.top) / r.height) * CANVAS;
    return [Math.round(Math.max(0, Math.min(CANVAS, x))), Math.round(Math.max(0, Math.min(CANVAS, y)))];
  };
  const down = (e) => {
    if (disabled) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* no capture */
    }
    drawing.current = true;
    const p = toPad(e);
    setStrokes((s) => [...s, [p]]);
  };
  const move = (e) => {
    if (!drawing.current || disabled) return;
    const p = toPad(e);
    setStrokes((s) => {
      if (!s.length) return s;
      const last = s[s.length - 1];
      const q = last[last.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < MIN_STEP) return s;
      return [...s.slice(0, -1), [...last, p]];
    });
  };
  const up = () => {
    drawing.current = false;
  };
  return (
    <svg
      ref={ref}
      className={`ds-pad ${disabled ? "off" : ""}`}
      viewBox={`0 0 ${CANVAS} ${CANVAS}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
    >
      {strokes.map((l, k) => (l.length === 1 ? <circle key={k} className="ink-dot" cx={l[0][0]} cy={l[0][1]} r="8" /> : <polyline key={k} className="ink" points={pointsAttr(l)} />))}
    </svg>
  );
}

// ---------------------------------------------------------------- component

export default function DrawShapeMinigame({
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
  const [go, setGo] = useState(null);
  const [round, setRound] = useState(null);
  const [progress, setProgress] = useState({ index: -1, done: 0, total: 0 });
  const [acked, setAcked] = useState({}); // index -> true
  const [sent, setSent] = useState(null); // index sent, waiting for the ack
  const [strokes, setStrokes] = useState([]);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState({}); // TV: round index -> { shape, players } for the gallery at the end
  const finalAtRef = useRef(0);
  const [, setTick] = useState(0);
  const offsetRef = useRef(0);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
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
    const sync = (d) => {
      if (d?.serverNow != null) offsetRef.current = Number(d.serverNow) - gameClock.now();
    };
    const handlers = {
      "draw:go": (d) => {
        sync(d);
        setGo({ ...d, rounds: +d.rounds || 3 });
      },
      "draw:round": (d) => {
        sync(d);
        setRound((old) => {
          if (!old || old.index !== d.index) setStrokes([]); // a clean pad for every shape
          return d;
        });
      },
      "draw:progress": (d) => setProgress(d || {}),
      "draw:ack": (d) => {
        if (Number.isInteger(d?.index)) setAcked((a) => ({ ...a, [d.index]: true }));
      },
      "draw:result": (d) => {
        sync(d);
        setResult(d);
        if (Number.isInteger(d?.index) && d.shape) setHistory((h) => ({ ...h, [d.index]: { index: d.index, shape: d.shape, players: d.players || [] } }));
      },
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
    socket.emit("minigameEvent", { name: "draw:hello", data: {} });
  }, [isDisplay, isActive, socket, amContestant]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => gameClock.clearInterval(id);
  }, []);

  const isFinal = !!results && results.minigameId === "draw" && !!results.draw;
  const now = gameClock.now() + offsetRef.current;
  const res = result && round && result.index === round.index ? result : null;
  const phase = isFinal ? "final" : !round ? "intro" : res ? "result" : now < round.startAt ? "ready" : "draw";
  const countdown = phase === "ready" ? Math.max(1, Math.ceil((round.startAt - now) / 1000)) : null;
  const msLeft = round ? Math.max(0, round.endAt - now) : 0;
  const drawMs = round ? round.endAt - round.startAt : go?.drawMs || 15000;
  const done = round ? !!acked[round.index] : false;

  const submit = () => {
    if (!socket || !round || phase !== "draw" || done || sent === round.index) return;
    setSent(round.index);
    try {
      navigator.vibrate?.(20);
    } catch {
      /* no vibration */
    }
    socket.emit("minigameEvent", { name: "draw:submit", data: { index: round.index, strokes: strokesRef.current } });
  };

  // the time is up: whatever is on the pad goes by itself
  useEffect(() => {
    if (isDisplay || !socket || !round || round.status !== "draw" || !amContestant) return undefined;
    const idx = round.index;
    const left = round.endAt - (gameClock.now() + offsetRef.current) - 250;
    const t = gameClock.setTimeout(() => {
      setSent((s) => {
        if (s === idx) return s;
        socket.emit("minigameEvent", { name: "draw:submit", data: { index: idx, strokes: strokesRef.current } });
        return idx;
      });
    }, Math.max(0, left));
    return () => gameClock.clearTimeout(t);
  }, [isDisplay, socket, round, amContestant]);

  const sKey = !isDisplay
    ? null
    : phase === "intro" && go
      ? "intro"
      : phase === "ready"
        ? countdown <= 3
          ? `c${round.index}-${countdown}`
          : `w${round.index}`
        : phase === "draw"
          ? msLeft <= 5000 && msLeft > 0
            ? `h${round.index}`
            : `d${round.index}`
          : phase === "result"
            ? `r${round.index}`
            : phase === "final"
              ? "final"
              : null;
  useEffect(() => {
    if (!sKey || soundRef.current[sKey]) return;
    soundRef.current[sKey] = true;
    if (sKey === "intro") sound("intro");
    else if (sKey.startsWith("w")) sound("show");
    else if (sKey.startsWith("c")) sound("countdown");
    else if (sKey.startsWith("h")) sound("hurry");
    else if (sKey.startsWith("d")) sound("drawStart");
    else if (sKey.startsWith("r")) sound("reveal");
    else {
      if (pickSound(`${SOUND_DIR}/final.mp3`, SOUNDS.final)) sound("final");
      else playVictory(0.5);
      if ((results?.loserIds || []).length) gameClock.setTimeout(() => sfx(LOSE_SOUNDS[Math.floor(Math.random() * 4)], 0.8), 1600);
    }
  }, [sKey, results]);
  const doneRef = useRef(0);
  useEffect(() => {
    if (!isDisplay || !round || progress.index !== round.index) return;
    if (progress.done > doneRef.current) sound("answer");
    doneRef.current = progress.done;
  }, [isDisplay, round, progress]);
  useEffect(() => {
    doneRef.current = 0;
  }, [round?.index]);

  useEffect(() => {
    if (isDisplay || !isFinal || soundRef.current.myFinal) return;
    soundRef.current.myFinal = true;
    if ((results.loserIds || []).includes(myPlayerId)) sfx(LOSE_SOUNDS[Math.floor(Math.random() * 4)], 0.8);
  }, [isDisplay, isFinal, results, myPlayerId]);

  useEffect(() => {
    if (isActive) setHistory({});
  }, [isActive]);
  const historyRows = useMemo(() => Object.values(history).sort((a, b) => a.index - b.index), [history]);
  if (isFinal && !finalAtRef.current) finalAtRef.current = gameClock.now();
  if (!isFinal && finalAtRef.current) finalAtRef.current = 0;
  const galleryMs = historyRows.length ? GALLERY_MS : 0;
  const galleryRef = useRef(galleryMs);
  galleryRef.current = galleryMs;

  useEffect(() => {
    if (!isFinal || !isDisplay || sceneDoneRef.current) return undefined;
    const t = gameClock.setTimeout(() => {
      sceneDoneRef.current = true;
      onSceneDone?.();
    }, FINAL_SCENE_MS + galleryRef.current);
    return () => gameClock.clearTimeout(t);
  }, [isFinal, isDisplay, onSceneDone]);

  const nm = (id) => namesById[id] || "Гравець";
  const totals = (isFinal ? results.draw.totals : res?.totals) || {};
  const board = useMemo(
    () => [...contestantIds].sort((a, b) => (totals[b] || 0) - (totals[a] || 0) || nm(a).localeCompare(nm(b))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contestantIds, totals, namesById]
  );
  const cls = `ds-root ${isDisplay ? "ds-display" : "ds-mobile"} phase-${phase}`;

  // ================================================================== final
  if (isFinal) {
    const t = results.draw;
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
            <p className="ds-muted">Дивись результати на головному екрані!</p>
          </section>
        );
      }
      const st = statusOf(myPlayerId);
      return (
        <section className={`${cls} st-${st}`}>
          <Stage />
          <Title small />
          <p className="ds-score">
            <b>{t.totals[myPlayerId] || 0}</b> балів
          </p>
          <p className="ds-place">
            {placeOf(myPlayerId)} місце з {t.ranked.length} · в середньому {t.avgPct?.[myPlayerId] || 0}%
          </p>
          <p className={`ds-status ${st}`}>{STATUS[st]}</p>
          {st === "lost" && (
            <>
              <p className="ds-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
        </section>
      );
    }
    if (galleryMs && gameClock.now() - finalAtRef.current < galleryMs) {
      const cols = t.ranked.filter((id) => historyRows.some((r) => r.players.some((p) => p.id === id)));
      return (
        <section className={`${cls} ds-final ds-allart-wrap`}>
          <Stage />
          <Title small />
          <p className="ds-final-sub">Усі малюнки</p>
          <div className="ds-allart" style={{ "--cols": cols.length + 1 }}>
            <span className="ds-allart-corner" />
            {cols.map((id, k) => (
              <span key={id} className="ds-allart-head" style={{ "--k": k }}>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">{nm(id)}</span>
              </span>
            ))}
            {historyRows.map((r, ri) => (
              <Fragment key={r.index}>
                <figure className="ds-allart-cell ref" style={{ "--k": ri * (cols.length + 1) }}>
                  <div className="ds-art-pic">
                    <ShapeView lines={r.shape.lines} />
                  </div>
                  <figcaption>{r.shape.name}</figcaption>
                </figure>
                {cols.map((id, k) => {
                  const p = r.players.find((x) => x.id === id);
                  const pct = p?.strokes?.length ? p.pct : 0;
                  return (
                    <figure key={id} className={`ds-allart-cell ${pctClass(pct)} ${p?.rank === 1 && pct > 0 ? "top" : ""}`} style={{ "--k": ri * (cols.length + 1) + k + 1 }}>
                      <div className="ds-art-pic">{p?.strokes?.length ? <ShapeView lines={r.shape.lines} strokes={p.strokes} /> : <span className="ds-empty">нічого</span>}</div>
                      <figcaption>
                        <b>{pct}%</b>
                      </figcaption>
                    </figure>
                  );
                })}
              </Fragment>
            ))}
          </div>
        </section>
      );
    }
    return (
      <section className={`${cls} ds-final`}>
        <Stage />
        <Title small />
        <p className="ds-final-sub">Підсумки · {(t.shapes || []).join(", ")}</p>
        <div className="ds-final-board">
          {t.ranked.map((id, k) => {
            const st = statusOf(id);
            return (
              <div key={id} className={`ds-final-row st-${st}`} style={{ "--k": k }}>
                <span className="pl">{placeOf(id)}</span>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">
                  {st === "win" && "👑 "}
                  {nm(id)}
                </span>
                <span className="cr">✏️ {t.avgPct?.[id] || 0}%</span>
                <span className="pts">{t.totals[id] || 0}</span>
                <span className={`chip ${st}`}>
                  {STATUS[st]}
                  {st === "lost" ? " −1 ❤" : ""}
                </span>
              </div>
            );
          })}
        </div>
        {note && <p className={`ds-note ${t.tie ? "tie" : ""}`}>{note}</p>}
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
          <p className="ds-muted">Дивись на головний екран!</p>
        </section>
      );
    }
    if (phase === "intro") {
      const n = go?.rounds || 3;
      return (
        <section className={cls}>
          <Stage />
          <Title />
          <HowTo
            className="ds-howto"
            accent="#f6e58d"
            goal={{ icon: "✏️", text: "Почуєш назву — намалюй фігуру з голови" }}
            facts={[
              { icon: "🔷", text: `${n} ${plural(n, "фігура", "фігури", "фігур")}` },
              { icon: "📈", text: "кожна складніша" },
              { icon: "🎯", text: "точність у %" },
            ]}
            steps={[
              { icon: "🧠", title: "Фігуру ніхто не покаже", text: "Лише назва: хто знає, той і намалює" },
              { icon: "☝️", title: "Малюй пальцем тут", text: "Можна кількома лініями, без поспіху" },
              { icon: "📐", title: "Важать форма й пропорції", text: "Розмір і місце на екрані не важливі" },
              { icon: "🏆", title: "Найточніший малюнок виграє", text: "У кого найбільший відсоток збігу", tone: "good" },
            ]}
          />
        </section>
      );
    }
    if (phase === "ready") {
      return (
        <section className={`${cls} ds-phone-show`}>
          <Stage />
          <span className="ds-round-pill">
            Фігура {round.index + 1}/{round.total} · {TIER[round.shape?.tier] || ""}
          </span>
          <p className="ds-big-name">{round.shape?.name}</p>
          <p className="ds-look">🧠 Згадай, яка вона, і готуйся малювати!</p>
          <div className="ds-countdown phone" key={countdown}>
            {countdown}
          </div>
        </section>
      );
    }
    if (phase === "result") {
      const me = res.players.find((p) => p.id === myPlayerId);
      return (
        <section className={`${cls} ds-phone-result-wrap`}>
          <Stage />
          <span className="ds-round-pill">
            {res.shape.name} · {me?.rank ? `${me.rank} місце` : "без малюнка"}
          </span>
          <div className="ds-phone-pad-frame result">
            <ShapeView lines={res.shape.lines} strokes={me?.strokes || []} />
          </div>
          <div className={`ds-phone-result ${pctClass(me?.pct || 0)}`}>
            <b>{me?.strokes?.length ? `${me.pct}% схожості · +${me.points}` : "Нічого не намальовано — 0"}</b>
            <em>Усього: {res.totals?.[myPlayerId] || 0} балів</em>
          </div>
        </section>
      );
    }
    // draw
    const waiting = sent === round.index && !done;
    return (
      <section className={`${cls} ds-phone-draw`}>
        <Stage />
        <div className="ds-phone-top">
          <p className="ds-task">
            Намалюй <b>{toDraw(round.shape?.name)}</b>
          </p>
          <Ring msLeft={msLeft} totalMs={drawMs} />
        </div>
        <div className={`ds-phone-pad-frame ${done ? "locked" : ""}`}>
          <DrawPad strokes={strokes} setStrokes={setStrokes} disabled={done || waiting} />
          {!strokes.length && !done && <span className="ds-hint">Малюй пальцем тут</span>}
        </div>
        <div className="ds-tools">
          <button type="button" disabled={!strokes.length || done || waiting} onClick={() => setStrokes((s) => s.slice(0, -1))}>
            ↶ Назад
          </button>
          <button type="button" disabled={!strokes.length || done || waiting} onClick={() => setStrokes([])}>
            🗑 Стерти
          </button>
        </div>
        <button type="button" className="ds-done" disabled={!strokes.length || done || waiting} onClick={submit}>
          {done ? "✓ Надіслано — чекаємо інших" : waiting ? "Надсилаю…" : "✓ Готово"}
        </button>
      </section>
    );
  }

  // ================================================================== TV
  if (phase === "intro") {
    const secs = go ? Math.max(0, Math.ceil((go.introEndsAt - now) / 1000)) : null;
    const losers = go?.losers || 3;
    const n = go?.rounds || 3;
    return (
      <section className={`${cls} ds-intro mgf-intro`}>
        <Stage />
        <Title />
        <p className="ds-tagline">Почуєш назву — намалюй з голови!</p>
        <div className="ds-intro-body">
          <ChalkHero />
          <div className="ds-rules">
            <div className="ds-rule">
              <b>🧠</b>
              <span>
                <strong>Фігуру ніхто не покаже:</strong> лише назву. Хто знає, як вона виглядає, той і виграє.
              </span>
            </div>
            <div className="ds-rule">
              <b>✏️</b>
              <span>
                <strong>Малюйте на телефоні</strong> пальцем, можна кількома лініями. {n} {plural(n, "фігура", "фігури", "фігур")}: проста, складніша й найскладніша.
              </span>
            </div>
            <div className="ds-rule">
              <b>📐</b>
              <span>
                <strong>Відсоток схожості:</strong> важать форма й пропорції, а не розмір чи місце на екрані.
              </span>
            </div>
            <div className="ds-rule">
              <b>💀</b>
              <span>
                <strong>Найменше балів — мінус життя</strong> ({losers === 1 ? "1 гравець" : `${losers} гравці`}).
              </span>
            </div>
          </div>
        </div>
        <StartPill prefix="ds" secs={secs} />
      </section>
    );
  }

  if (phase === "ready" || phase === "draw") {
    return (
      <section className={`${cls} ds-play`}>
        <Stage />
        <div className="ds-tv-top">
          <Title small />
          <span className="ds-round-pill">
            Фігура {round.index + 1}/{round.total} · {TIER[round.shape?.tier] || ""}
          </span>
          {phase === "draw" ? <Ring msLeft={msLeft} totalMs={drawMs} /> : <span className="ds-ring-spacer" />}
        </div>
        <p className="ds-big-name">{phase === "ready" ? `Приготуйтеся: ${round.shape?.name}` : `Малюйте: ${toDraw(round.shape?.name)}!`}</p>
        <div className={`ds-tv-frame ${phase}`}>
          <span className="ds-hidden">?</span>
          {phase === "ready" && (
            <div className="ds-countdown" key={countdown}>
              {countdown}
            </div>
          )}
        </div>
        {phase === "draw" && (
          <p className="ds-answered">
            Намалювали: <b>{progress.index === round.index ? progress.done : 0}</b> з {progress.total || contestantIds.length}
          </p>
        )}
      </section>
    );
  }

  // result
  return (
    <section className={`${cls} ds-play ds-result`}>
      <Stage />
      <div className="ds-tv-top">
        <Title small />
        <span className="ds-round-pill">
          Фігура {res.index + 1}/{res.total}
        </span>
        <span className="ds-ring-spacer" />
      </div>
      <p className="ds-big-name">{res.shape.name}: хто намалював найточніше?</p>
      <div className={`ds-gallery n${Math.min(9, res.players.length + 1)}`}>
        <figure className="ds-art ref" style={{ "--k": 0 }}>
          <div className="ds-art-pic">
            <ShapeView lines={res.shape.lines} />
          </div>
          <figcaption>
            <span className="nm">✨ Ось яка вона</span>
          </figcaption>
        </figure>
        {res.players.map((p, k) => (
          <figure key={p.id} className={`ds-art ${pctClass(p.pct)} ${p.rank === 1 && p.pct > 0 ? "top" : ""}`} style={{ "--k": k + 1 }}>
            <div className="ds-art-pic">{p.strokes?.length ? <ShapeView lines={res.shape.lines} strokes={p.strokes} /> : <span className="ds-empty">нічого</span>}</div>
            <figcaption>
              <img src={SPRITE(slotsById[p.id])} alt="" />
              <span className="nm">
                {p.rank === 1 && p.pct > 0 ? "👑 " : ""}
                {nm(p.id)}
              </span>
              <b>{p.pct}%</b>
            </figcaption>
          </figure>
        ))}
      </div>
      <div className="ds-board">
        {board.map((id) => (
          <span key={id} className="ds-board-row">
            <img src={SPRITE(slotsById[id])} alt="" />
            {nm(id)} <b>{totals[id] || 0}</b>
          </span>
        ))}
      </div>
    </section>
  );
}
