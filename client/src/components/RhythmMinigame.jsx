import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./RhythmMinigame.css";
import gameClock from "../game/gameClock";
import { playVictory } from "../game/victory";
import { FancyTitle, HowTo, Particles, StartPill } from "./mgFancy";
import { audioCtx, clickAt, fallbackUrls, playUrl, snareAt, unlockAudio } from "./rhythmAudio";

/**
 * «Повтори ритм» (id: rhythm) — 3 rounds: the TV plays a snare-drum rhythm
 * (4 clicks to count in, the rhythm, a pause, the rhythm again), then everybody
 * taps it back on the snare drum on the phone. Server-authoritative
 * (server/minigames/rhythm.js): the phone sends its taps measured from its first
 * tap, the server scores the timing in per cent.
 *
 * Phone: listen (the beats light up with the TV), 3-2-1, then the drum — tap it;
 * «Заново» starts over, «Готово» sends; a pause of a few beats after the last tap
 * (or the end of the time) sends by itself.
 * TV: the drum with its sticks playing the rhythm, a strip of the hits, then every
 * player's taps on the strip under the rhythm's hits with the per cent.
 *
 * Every picture is drawn here in SVG and every sound is made with Web Audio
 * (rhythmAudio.js): no image or sound files to license.
 *
 * Events in:  rhythm:go { rounds, introEndsAt, serverNow, readyMs, countIn, losers }
 *             rhythm:round { index, total, tier, bpm, beatMs, hits[], lengthMs, countIn, listenAt, countInAt, passes[2], startAt, endAt, status, serverNow }
 *             rhythm:progress { index, done, total }   rhythm:ack { index, pct }
 *             rhythm:result { index, hits, lengthMs, players [{id,rank,pct,points,taps,shift,offsets,hit,extra}], totals, nextAt }
 * Out:        minigameEvent rhythm:submit { index, taps [ms from the first tap] } | rhythm:hello
 */

const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const LOSE_SOUNDS = [1, 2, 3, 4].map((n) => `/assets/sounds/lose/${n}.mp3`);
const TICK_MS = 100;
const FINAL_SCENE_MS = 11000;
const TIER = ["Простий ритм", "Складніший ритм", "Найскладніший ритм"];
const ROUND_WORD = ["Перший", "Другий", "Третій"];

function sfx(src, volume = 0.6) {
  try {
    const a = new Audio(src);
    a.volume = volume;
    a.play().catch(() => {});
  } catch {
    /* no audio */
  }
}

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

const pctClass = (p) => (p >= 85 ? "great" : p >= 60 ? "good" : p >= 35 ? "meh" : "bad");
const vibrate = (ms) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* no vibration */
  }
};

// ---------------------------------------------------------------- pictures

/** A snare drum seen from the side, with two sticks (the TV). `hit` toggles which stick strikes. */
export function DrumSide({ hit = 0, className = "" }) {
  const side = hit % 2 ? "r" : "l";
  return (
    <svg className={`rh-drum-side ${className}`} viewBox="0 0 260 230" aria-hidden="true">
      <defs>
        <linearGradient id="rh-shell" x1="0" x2="1">
          <stop offset="0" stopColor="#7a0f2a" />
          <stop offset="0.35" stopColor="#e0245e" />
          <stop offset="0.55" stopColor="#ff6b9a" />
          <stop offset="1" stopColor="#5c0a1f" />
        </linearGradient>
        <linearGradient id="rh-chrome" x1="0" x2="1">
          <stop offset="0" stopColor="#8a919c" />
          <stop offset="0.45" stopColor="#f4f6f8" />
          <stop offset="1" stopColor="#6b7280" />
        </linearGradient>
        <radialGradient id="rh-head" cx="0.45" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#fffdf7" />
          <stop offset="1" stopColor="#d9d1bd" />
        </radialGradient>
        <linearGradient id="rh-stick" x1="0" x2="1">
          <stop offset="0" stopColor="#c58b4c" />
          <stop offset="1" stopColor="#f2c98e" />
        </linearGradient>
      </defs>
      {/* the stand */}
      <g className="rh-stand" stroke="#9aa3ad" strokeWidth="4" strokeLinecap="round">
        <line x1="130" y1="160" x2="130" y2="200" />
        <line x1="130" y1="200" x2="85" y2="226" />
        <line x1="130" y1="200" x2="175" y2="226" />
        <line x1="130" y1="200" x2="130" y2="226" />
      </g>
      {/* the shell */}
      <rect x="40" y="96" width="180" height="56" fill="url(#rh-shell)" />
      {Array.from({ length: 7 }, (_, k) => (
        <g key={k} transform={`translate(${52 + k * 26} 100)`}>
          <rect x="-3" y="4" width="6" height="40" rx="3" fill="url(#rh-chrome)" />
        </g>
      ))}
      <ellipse cx="130" cy="152" rx="90" ry="20" fill="#3a0613" />
      <rect x="40" y="146" width="180" height="8" fill="url(#rh-chrome)" />
      {/* the head, with a flash on every hit */}
      <ellipse cx="130" cy="96" rx="90" ry="22" fill="url(#rh-head)" stroke="url(#rh-chrome)" strokeWidth="6" />
      <ellipse key={`f${hit}`} className={hit ? "rh-flash" : "rh-flash idle"} cx="130" cy="96" rx="40" ry="10" />
      {/* the sticks: held up, one comes down on every hit (left, right, left…) */}
      <g key={`s${hit}`} className={`rh-sticks ${hit ? `hit-${side}` : ""}`}>
        <g className="rh-stick l">
          <line x1="22" y1="18" x2="112" y2="86" stroke="url(#rh-stick)" strokeWidth="8" strokeLinecap="round" />
          <ellipse cx="112" cy="86" rx="7" ry="5" fill="#f2c98e" />
        </g>
        <g className="rh-stick r">
          <line x1="238" y1="18" x2="148" y2="86" stroke="url(#rh-stick)" strokeWidth="8" strokeLinecap="round" />
          <ellipse cx="148" cy="86" rx="7" ry="5" fill="#f2c98e" />
        </g>
      </g>
    </svg>
  );
}

/** The snare drum seen from above: the phone's pad. */
function DrumTop({ ripples }) {
  return (
    <svg className="rh-drum-top" viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <radialGradient id="rh-top-head" cx="0.42" cy="0.38" r="0.75">
          <stop offset="0" stopColor="#fffef9" />
          <stop offset="0.7" stopColor="#ece5d3" />
          <stop offset="1" stopColor="#cfc6b0" />
        </radialGradient>
        <linearGradient id="rh-top-rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4f6f8" />
          <stop offset="0.5" stopColor="#9aa3ad" />
          <stop offset="1" stopColor="#e5e7eb" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill="#e0245e" />
      {Array.from({ length: 10 }, (_, k) => {
        const a = (k / 10) * 2 * Math.PI;
        return <rect key={k} x="-5" y="-9" width="10" height="18" rx="4" fill="url(#rh-top-rim)" transform={`translate(${100 + 93 * Math.cos(a)} ${100 + 93 * Math.sin(a)}) rotate(${(a * 180) / Math.PI})`} />;
      })}
      <circle cx="100" cy="100" r="88" fill="url(#rh-top-rim)" />
      <circle cx="100" cy="100" r="81" fill="url(#rh-top-head)" />
      <circle cx="100" cy="100" r="58" fill="none" stroke="rgba(0,0,0,0.05)" strokeWidth="1.5" />
      <text x="100" y="150" textAnchor="middle" className="rh-drum-brand">
        ХТО Є ХТО
      </text>
      <circle cx="100" cy="100" r="9" fill="rgba(0,0,0,0.08)" />
      {ripples.map((r) => (
        <circle key={r.k} className="rh-ripple" cx={r.x} cy={r.y} r="10" />
      ))}
    </svg>
  );
}

/**
 * The rhythm on a line: beats (thin) and bars (thick), the hits as notes.
 * `lit`: hits played so far (listening); `taps`: a player's taps (already shifted);
 * `offsets`: each hit's timing (ms) — the note turns green / yellow / red.
 */
function Strip({ hits, lengthMs, beatMs, lit = -1, taps = null, offsets = null, small = false }) {
  const W = 1000;
  const pad = 30;
  const x = (ms) => pad + ((W - 2 * pad) * ms) / Math.max(1, lengthMs);
  const beats = Math.round(lengthMs / Math.max(1, beatMs));
  const col = (o) => (o == null ? "miss" : Math.abs(o) <= 35 ? "ok" : Math.abs(o) <= 80 ? "near" : "off");
  return (
    <svg className={`rh-strip ${small ? "small" : ""}`} viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" aria-hidden="true">
      <line x1={pad} y1="50" x2={W - pad} y2="50" className="rh-strip-axis" />
      {Array.from({ length: beats + 1 }, (_, k) => (
        <line key={k} x1={x(k * beatMs)} x2={x(k * beatMs)} y1={k % 4 === 0 ? 18 : 32} y2={k % 4 === 0 ? 82 : 68} className={k % 4 === 0 ? "rh-strip-bar" : "rh-strip-beat"} />
      ))}
      {hits.map((h, k) => (
        <circle key={k} cx={x(h)} cy="50" r={small ? 11 : 13} className={`rh-note ${k <= lit ? "lit" : ""} ${offsets ? col(offsets[k]) : ""} ${k === lit ? "now" : ""}`} />
      ))}
      {taps &&
        taps.map((t, k) => (
          <path key={`t${k}`} d={`M ${x(t)} 74 l 9 16 l -18 0 z`} className="rh-tap" />
        ))}
    </svg>
  );
}

function Title({ small }) {
  return <FancyTitle prefix="rh" small={small} parts={[{ t: "Повтори " }, { t: "ритм", cls: "acc" }]} />;
}

function Stage() {
  return (
    <div className="rh-stage" aria-hidden="true">
      <span className="rh-spot s1" />
      <span className="rh-spot s2" />
      <span className="rh-spot s3" />
      <Particles kind="notes" count={22} />
      <span className="rh-floor" />
      <span className="rh-vignette" />
    </div>
  );
}

function Ring({ msLeft, totalMs }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = totalMs ? Math.max(0, Math.min(1, msLeft / totalMs)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`rh-ring ${secs <= 3 && msLeft > 0 ? "hot" : ""}`}>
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
  if (n <= 0) return <p className="rh-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <div className="rh-lives">
      <span>Залишилось життів</span>
      <b>{"❤".repeat(Math.min(10, n))}</b>
    </div>
  );
}

/**
 * Where the listening is: the count-in click (0..countIn-1), the play (0 | 1),
 * the hit just played. Polled every animation frame, re-renders only on a change.
 */
function useListenPos(round, offsetRef, enabled) {
  const [pos, setPos] = useState({ count: -1, pass: -1, hit: -1, n: 0 });
  useEffect(() => {
    if (!enabled || !round) return undefined;
    let raf = 0;
    let last = "";
    const tick = () => {
      const now = gameClock.now() + offsetRef.current;
      let count = -1;
      let pass = -1;
      let hit = -1;
      let n = 0;
      const ci = Math.floor((now - round.countInAt) / round.beatMs);
      if (now >= round.countInAt && ci < round.countIn) count = ci;
      round.passes.forEach((p0, pi) => {
        if (now >= p0 - round.beatMs) pass = pi;
        round.hits.forEach((h, k) => {
          if (now >= p0 + h) {
            if (pi === pass) hit = k;
            n += 1;
          }
        });
      });
      if (pass >= 0 && now > round.passes[pass] + round.lengthMs + round.beatMs) hit = -1;
      const key = `${count}|${pass}|${hit}|${n}`;
      if (key !== last) {
        last = key;
        setPos({ count, pass, hit, n });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [round, offsetRef, enabled]);
  return pos;
}

/** The TV plays the round: count-in clicks and the rhythm twice, on the audio clock. */
function useDrumPlayer(round, offsetRef, enabled) {
  const doneRef = useRef(new Set());
  useEffect(() => {
    if (!enabled || !round || round.status !== "listen") return undefined;
    const key = `${round.index}:${round.listenAt}`;
    if (doneRef.current.has(key)) return undefined;
    doneRef.current.add(key);
    const events = [];
    for (let k = 0; k < round.countIn; k++) events.push({ at: round.countInAt + k * round.beatMs, kind: "click", accent: k === 0 });
    for (const p0 of round.passes) for (const h of round.hits) events.push({ at: p0 + h, kind: "snare" });
    const timers = [];
    let cancelled = false;
    (async () => {
      const running = await unlockAudio();
      if (cancelled) return;
      const nowServer = gameClock.now() + offsetRef.current;
      const ac = audioCtx();
      if (running && ac) {
        const base = ac.currentTime + 0.05;
        for (const e of events) {
          const dt = (e.at - nowServer) / 1000;
          if (dt < -0.02) continue;
          if (e.kind === "click") clickAt(ac, base + dt, { accent: e.accent });
          else snareAt(ac, base + dt);
        }
        return;
      }
      // the audio clock is not allowed yet: rendered sounds through <audio>, on timers
      const urls = await fallbackUrls();
      if (cancelled) return;
      const t0 = gameClock.now() + offsetRef.current;
      for (const e of events) {
        const dt = e.at - t0;
        if (dt < -20) continue;
        timers.push(gameClock.setTimeout(() => playUrl(e.kind === "click" ? urls.click : urls.snare, e.kind === "click" ? 0.5 : 0.9), Math.max(0, dt)));
      }
    })();
    return () => {
      cancelled = true;
      timers.forEach((t) => gameClock.clearTimeout(t));
    };
  }, [round, offsetRef, enabled]);
}

// ================================================================== the component

export default function RhythmMinigame({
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
  const [go, setGo] = useState(null);
  const [round, setRound] = useState(null);
  const [progress, setProgress] = useState({ index: -1, done: 0, total: 0 });
  const [acked, setAcked] = useState({}); // index -> pct
  const [sent, setSent] = useState(null); // index sent, waiting for the ack
  const [taps, setTaps] = useState([]); // performance.now() of each tap
  const [ripples, setRipples] = useState([]);
  const [result, setResult] = useState(null);
  const [, setTick] = useState(0);
  const offsetRef = useRef(0);
  const tapsRef = useRef(taps);
  tapsRef.current = taps;
  const sceneDoneRef = useRef(false);
  const soundRef = useRef({});
  const idleRef = useRef(null);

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
      "rhythm:go": (d) => {
        sync(d);
        setGo({ ...d, rounds: +d.rounds || 3 });
      },
      "rhythm:round": (d) => {
        sync(d);
        setRound((old) => {
          if (!old || old.index !== d.index) setTaps([]); // a clean drum for every rhythm
          return d;
        });
      },
      "rhythm:progress": (d) => setProgress(d || {}),
      "rhythm:ack": (d) => {
        if (Number.isInteger(d?.index)) setAcked((a) => ({ ...a, [d.index]: d.pct ?? true }));
      },
      "rhythm:result": (d) => {
        sync(d);
        setResult(d);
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
    socket.emit("minigameEvent", { name: "rhythm:hello", data: {} });
  }, [isDisplay, isActive, socket, amContestant]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => gameClock.clearInterval(id);
  }, []);

  // the TV renders the WAV fallback early, so it is ready if the audio clock is not allowed
  useEffect(() => {
    if (isDisplay && isActive) fallbackUrls();
  }, [isDisplay, isActive]);

  const isFinal = !!results && results.minigameId === "rhythm" && !!results.rhythm;
  const now = gameClock.now() + offsetRef.current;
  const res = result && round && result.index === round.index ? result : null;
  const phase = isFinal ? "final" : !round ? "intro" : res ? "result" : round.status === "listen" || now < round.startAt - (go?.readyMs || 3000) ? "listen" : now < round.startAt ? "ready" : "play";
  const countdown = phase === "ready" ? Math.max(1, Math.ceil((round.startAt - now) / 1000)) : null;
  const msLeft = round ? Math.max(0, round.endAt - now) : 0;
  const playMs = round ? round.endAt - round.startAt : 10000;
  const done = round ? acked[round.index] != null : false;
  const listen = useListenPos(round, offsetRef, phase === "listen");
  useDrumPlayer(round, offsetRef, isDisplay && isActive && !isFinal);

  const submit = useCallback(() => {
    if (!socket || !round || done) return;
    const list = tapsRef.current;
    if (!list.length) return;
    setSent((s) => {
      if (s === round.index) return s;
      const first = list[0];
      socket.emit("minigameEvent", { name: "rhythm:submit", data: { index: round.index, taps: list.map((t) => Math.round(t - first)) } });
      return round.index;
    });
    vibrate(20);
  }, [socket, round, done]);

  // a pause of a few beats after the last tap sends the go by itself; so does the end of the time
  useEffect(() => {
    if (isDisplay || !round || phase !== "play" || done || sent === round.index || !taps.length) return undefined;
    const wait = Math.max(1800, 3 * (round.beatMs || 600));
    const t = gameClock.setTimeout(() => submit(), wait);
    idleRef.current = t;
    return () => gameClock.clearTimeout(t);
  }, [isDisplay, round, phase, done, sent, taps, submit]);
  useEffect(() => {
    if (isDisplay || !socket || !round || round.status !== "play" || !amContestant) return undefined;
    const left = round.endAt - (gameClock.now() + offsetRef.current) - 300;
    const t = gameClock.setTimeout(() => submit(), Math.max(0, left));
    return () => gameClock.clearTimeout(t);
  }, [isDisplay, socket, round, amContestant, submit]);

  const onDrum = (e) => {
    e.preventDefault();
    if (!round || phase !== "play" || done || sent === round.index) return;
    const at = performance.now();
    const ac = audioCtx();
    if (ac) {
      if (ac.state !== "running") unlockAudio();
      try {
        snareAt(ac, ac.currentTime);
      } catch {
        /* no audio */
      }
    }
    vibrate(8);
    const box = e.currentTarget.getBoundingClientRect?.();
    const px = box && box.width ? ((e.clientX - box.left) / box.width) * 200 : 100;
    const py = box && box.height ? ((e.clientY - box.top) / box.height) * 200 : 100;
    setTaps((list) => [...list, at]);
    setRipples((list) => [...list.slice(-5), { k: at, x: Math.max(20, Math.min(180, px)), y: Math.max(20, Math.min(180, py)) }]);
  };
  // the phone's first touch anywhere unlocks its audio (iOS), before the drum is needed
  useEffect(() => {
    if (isDisplay || !isActive) return undefined;
    const on = () => unlockAudio();
    window.addEventListener("pointerdown", on, { passive: true });
    return () => window.removeEventListener("pointerdown", on);
  }, [isDisplay, isActive]);

  // ---------------------------------------------------------- sounds (TV)
  const sKey = !isDisplay ? null : phase === "intro" && go ? "intro" : phase === "ready" ? `c${round.index}-${countdown}` : phase === "result" ? `r${round.index}` : phase === "final" ? "final" : null;
  useEffect(() => {
    if (!sKey || soundRef.current[sKey]) return;
    soundRef.current[sKey] = true;
    if (sKey.startsWith("c")) sfx("/assets/sounds/beep.mp3", 0.4);
    else if (sKey.startsWith("r")) sfx("/assets/sounds/notification.mp3", 0.5);
    else if (sKey === "final") {
      playVictory(0.5);
      if ((results?.loserIds || []).length) gameClock.setTimeout(() => sfx(LOSE_SOUNDS[Math.floor(Math.random() * 4)], 0.8), 1600);
    }
  }, [sKey, results]);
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
  const totals = (isFinal ? results.rhythm.totals : res?.totals) || {};
  const board = useMemo(
    () => [...contestantIds].sort((a, b) => (totals[b] || 0) - (totals[a] || 0) || nm(a).localeCompare(nm(b))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contestantIds, totals, namesById]
  );
  const cls = `rh-root ${isDisplay ? "rh-display" : "rh-mobile"} phase-${phase}`;
  const nHits = round?.hits?.length || 0;
  const roundPill = round ? `${ROUND_WORD[round.index] || `${round.index + 1}-й`} ритм · ${round.index + 1}/${round.total}` : "";

  // ================================================================== final
  if (isFinal) {
    const t = results.rhythm;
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
            <p className="rh-muted">Дивись результати на головному екрані!</p>
          </section>
        );
      }
      const st = statusOf(myPlayerId);
      return (
        <section className={`${cls} st-${st}`}>
          <Stage />
          <Title small />
          <p className="rh-score">
            <b>{t.totals[myPlayerId] || 0}</b> балів
          </p>
          <p className="rh-place">
            {placeOf(myPlayerId)} місце з {t.ranked.length} · в середньому {t.avgPct?.[myPlayerId] || 0}%
          </p>
          <p className={`rh-status ${st}`}>{STATUS[st]}</p>
          {st === "lost" && (
            <>
              <p className="rh-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
        </section>
      );
    }
    return (
      <section className={`${cls} rh-final`}>
        <Stage />
        <Title small />
        <p className="rh-final-sub">Підсумки · {(t.bpms || []).map((b) => `${b} BPM`).join(" → ")}</p>
        <div className="rh-final-board">
          {t.ranked.map((id, k) => {
            const st = statusOf(id);
            return (
              <div key={id} className={`rh-final-row st-${st}`} style={{ "--k": k }}>
                <span className="pl">{placeOf(id)}</span>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">
                  {st === "win" && "👑 "}
                  {nm(id)}
                </span>
                <span className="cr">🥁 {t.avgPct?.[id] || 0}%</span>
                <span className="pts">{t.totals[id] || 0}</span>
                <span className={`chip ${st}`}>
                  {STATUS[st]}
                  {st === "lost" ? " −1 ❤" : ""}
                </span>
              </div>
            );
          })}
        </div>
        {note && <p className={`rh-note ${t.tie ? "tie" : ""}`}>{note}</p>}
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
          <p className="rh-muted">Дивись на головний екран!</p>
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
            className="rh-howto"
            accent="#ff3d81"
            goal={{ icon: "🥁", text: "Послухай барабан на телевізорі й відстукай так само" }}
            facts={[
              { icon: "🔁", text: `${n} ${plural(n, "ритм", "ритми", "ритмів")}` },
              { icon: "📈", text: "кожен складніший" },
              { icon: "🎯", text: "точність у %" },
            ]}
            steps={[
              { icon: "🎧", title: "Слухай телевізор", text: "Раз-два-три-чотири, і ритм звучить двічі" },
              { icon: "👆", title: "Стукай по барабану тут", text: "Після 3-2-1, у тому самому темпі" },
              { icon: "⏱", title: "Важить кожен удар", text: "Зайвий удар чи пропущений забирає відсотки" },
              { icon: "🏆", title: "Найточніший виграє", text: "Найменше балів — мінус життя", tone: "good" },
            ]}
          />
          <p className="rh-sound-tip">🔊 Увімкни звук (на iPhone вимкни беззвучний режим)</p>
        </section>
      );
    }
    if (phase === "listen") {
      return (
        <section className={`${cls} rh-phone-listen`}>
          <Stage />
          <span className="rh-round-pill">{roundPill}</span>
          <p className="rh-big">{listen.pass === 1 ? "Ще раз!" : listen.pass === 0 ? "Слухай!" : "🎧 Слухай телевізор"}</p>
          <div className="rh-count">
            {Array.from({ length: round.countIn || 4 }, (_, k) => (
              <span key={k} className={k <= listen.count && listen.pass < 0 ? "on" : ""}>
                {k + 1}
              </span>
            ))}
          </div>
          <Strip hits={round.hits} lengthMs={round.lengthMs} beatMs={round.beatMs} lit={listen.hit} />
          <p className="rh-look">
            {nHits} {plural(nHits, "удар", "удари", "ударів")} · {round.bpm} BPM · {TIER[round.tier] || ""}
          </p>
        </section>
      );
    }
    if (phase === "ready") {
      return (
        <section className={`${cls} rh-phone-ready`}>
          <Stage />
          <span className="rh-round-pill">{roundPill}</span>
          <p className="rh-big">Твоя черга!</p>
          <div className="rh-countdown phone" key={countdown}>
            {countdown}
          </div>
          <p className="rh-look">Почни з першого удару, коли будеш готовий</p>
        </section>
      );
    }
    if (phase === "result") {
      const me = res.players.find((p) => p.id === myPlayerId);
      return (
        <section className={`${cls} rh-phone-result-wrap`}>
          <Stage />
          <span className="rh-round-pill">
            {roundPill} · {me?.rank ? `${me.rank} місце` : "без гри"}
          </span>
          <div className="rh-strip-card">
            <Strip hits={res.hits} lengthMs={res.lengthMs} beatMs={round.beatMs} lit={res.hits.length} taps={(me?.taps || []).map((t) => t + (me?.shift || 0))} offsets={me?.offsets} small />
          </div>
          <div className={`rh-phone-result ${pctClass(me?.pct || 0)}`}>
            <b>{me?.taps?.length ? `${me.pct}% точності · +${me.points}` : "Не зіграно — 0"}</b>
            {me?.taps?.length > 0 && (
              <em>
                Влучних: {me.hit} з {res.hits.length}
                {me.extra ? ` · зайвих: ${me.extra}` : ""}
              </em>
            )}
            <em>Усього: {res.totals?.[myPlayerId] || 0} балів</em>
          </div>
        </section>
      );
    }
    // play
    const waiting = sent === round.index && !done;
    const locked = done || waiting;
    return (
      <section className={`${cls} rh-phone-play`}>
        <Stage />
        <div className="rh-phone-top">
          <p className="rh-task">
            Відстукай ритм <b>{nHits} {plural(nHits, "удар", "удари", "ударів")}</b>
          </p>
          <Ring msLeft={msLeft} totalMs={playMs} />
        </div>
        <div className={`rh-pad ${locked ? "locked" : ""}`} onPointerDown={onDrum} onContextMenu={(e) => e.preventDefault()} role="button" aria-label="Барабан">
          <DrumTop ripples={ripples} />
          {!taps.length && !locked && <span className="rh-hint">Стукай тут</span>}
          <span className="rh-tapcount" key={taps.length}>
            {taps.length}
          </span>
        </div>
        <div className="rh-tools">
          <button
            type="button"
            disabled={!taps.length || locked}
            onClick={() => {
              if (idleRef.current) gameClock.clearTimeout(idleRef.current);
              setTaps([]);
              setRipples([]);
            }}
          >
            ↺ Заново
          </button>
          <button type="button" className="rh-done" disabled={!taps.length || locked} onClick={submit}>
            {done ? "✓ Надіслано — чекаємо інших" : waiting ? "Надсилаю…" : "✓ Готово"}
          </button>
        </div>
        <p className="rh-look small">{done ? "Готово! Дивись на телевізор" : "Пауза після останнього удару надішле сама"}</p>
      </section>
    );
  }

  // ================================================================== TV
  if (phase === "intro") {
    const secs = go ? Math.max(0, Math.ceil((go.introEndsAt - now) / 1000)) : null;
    const losers = go?.losers || 3;
    const n = go?.rounds || 3;
    return (
      <section className={`${cls} rh-intro mgf-intro`}>
        <Stage />
        <Title />
        <p className="rh-tagline">Слухай барабан — і відстукай на телефоні!</p>
        <div className="rh-intro-body">
          <div className="rh-hero">
            <DrumSide hit={Math.floor(now / 375) % 8 < 5 ? Math.floor(now / 375) : 0} />
          </div>
          <div className="rh-rules">
            <div className="rh-rule">
              <b>🎧</b>
              <span>
                <strong>Слухайте малий барабан:</strong> раз-два-три-чотири, і ритм звучить двічі.
              </span>
            </div>
            <div className="rh-rule">
              <b>🥁</b>
              <span>
                <strong>Відстукайте на телефоні</strong> по барабану в тому самому темпі. {n} {plural(n, "ритм", "ритми", "ритмів")}, третій дуже складний.
              </span>
            </div>
            <div className="rh-rule">
              <b>🎯</b>
              <span>
                <strong>Відсоток точності:</strong> важить кожен удар, зайвий чи пропущений забирає відсотки.
              </span>
            </div>
            <div className="rh-rule">
              <b>💀</b>
              <span>
                <strong>Найменше балів — мінус життя</strong> ({losers === 1 ? "1 гравець" : `${losers} гравці`}).
              </span>
            </div>
          </div>
        </div>
        <StartPill prefix="rh" secs={secs} />
      </section>
    );
  }

  if (phase === "listen" || phase === "ready" || phase === "play") {
    const heading =
      phase === "listen"
        ? listen.pass === 1
          ? "Ще раз!"
          : listen.pass === 0
            ? "Слухайте!"
            : listen.count >= 0
              ? "Раз, два, три, чотири…"
              : `${TIER[round.tier] || ""}`
        : phase === "ready"
          ? "Ваша черга! Готуйтеся"
          : "Відстукуйте на телефонах!";
    return (
      <section className={`${cls} rh-play`}>
        <Stage />
        <div className="rh-tv-top">
          <Title small />
          <span className="rh-round-pill">
            {roundPill} · {round.bpm} BPM
          </span>
          {phase === "play" ? <Ring msLeft={msLeft} totalMs={playMs} /> : <span className="rh-ring-spacer" />}
        </div>
        <p className="rh-big">{heading}</p>
        <div className={`rh-tv-stage ${phase}`}>
          <DrumSide hit={phase === "listen" && listen.hit >= 0 ? listen.n : 0} className={phase === "play" ? "idle" : ""} />
          {phase === "ready" && (
            <div className="rh-countdown" key={countdown}>
              {countdown}
            </div>
          )}
        </div>
        <div className="rh-count tv">
          {phase === "listen" &&
            Array.from({ length: round.countIn || 4 }, (_, k) => (
              <span key={k} className={k <= listen.count && listen.pass < 0 ? "on" : ""}>
                {k + 1}
              </span>
            ))}
        </div>
        <Strip hits={round.hits} lengthMs={round.lengthMs} beatMs={round.beatMs} lit={phase === "listen" ? listen.hit : -1} />
        {phase === "play" && (
          <p className="rh-answered">
            Відстукали: <b>{progress.index === round.index ? progress.done : 0}</b> з {progress.total || contestantIds.length}
          </p>
        )}
      </section>
    );
  }

  // result: every player's taps under the rhythm
  return (
    <section className={`${cls} rh-play rh-result`}>
      <Stage />
      <div className="rh-tv-top">
        <Title small />
        <span className="rh-round-pill">
          {roundPill} · {res.bpm} BPM
        </span>
        <span className="rh-ring-spacer" />
      </div>
      <p className="rh-big">Хто відстукав найточніше?</p>
      <div className="rh-rows">
        <div className="rh-row ref" style={{ "--k": 0 }}>
          <span className="who">🥁 Ритм</span>
          <Strip hits={res.hits} lengthMs={res.lengthMs} beatMs={round.beatMs} lit={res.hits.length} small />
          <b className="pct" />
        </div>
        {res.players.map((p, k) => (
          <div key={p.id} className={`rh-row ${pctClass(p.pct)} ${p.rank === 1 && p.pct > 0 ? "top" : ""}`} style={{ "--k": k + 1 }}>
            <span className="who">
              <img src={SPRITE(slotsById[p.id])} alt="" />
              <span className="nm">
                {p.rank === 1 && p.pct > 0 ? "👑 " : ""}
                {nm(p.id)}
              </span>
            </span>
            {p.taps?.length ? (
              <Strip hits={res.hits} lengthMs={res.lengthMs} beatMs={round.beatMs} taps={p.taps.map((t) => t + (p.shift || 0))} offsets={p.offsets} small />
            ) : (
              <span className="rh-empty">не зіграв</span>
            )}
            <b className="pct">{p.pct}%</b>
          </div>
        ))}
      </div>
      <div className="rh-board">
        {board.map((id) => (
          <span key={id} className="rh-board-row">
            <img src={SPRITE(slotsById[id])} alt="" />
            {nm(id)} <b>{totals[id] || 0}</b>
          </span>
        ))}
      </div>
    </section>
  );
}
