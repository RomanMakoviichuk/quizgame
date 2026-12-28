import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./WhoseFaceMinigame.css";
import gameClock from "../game/gameClock";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory } from "../game/victory";
import { FancyTitle, FilmFrame, HowTo, Particles } from "./mgFancy";
import { MINIGAME_MUSIC } from "../game/loudness";

/**
 * «Чия це пика?» (id: faces) — 5 rounds, 4 options, speed scoring. Server-authoritative
 * (server/minigames/whoseFace.js): photos, options, the right answer and points
 * are decided on the server. Built the same way as «Розмита картинка».
 *
 * The TV shows the portrait (from an opaque /faces/<token> url) hidden under
 * tiles that fall away one by one in the round's own order (seed from the server),
 * the whole face open for the last few seconds. The TV tells the server
 * "faces:ready" (photos loaded) / "faces:imageFail" (can't show one).
 * Phones show 4 names and send one answer per round.
 *
 * Events in:  faces:go { rounds, introEndsAt, serverNow, maxPoints, minPoints, playMs, losers }
 *             faces:preload { urls }  faces:show { index, url, startAt, endAt, focus, reveal }  (TV only)
 *             faces:round { index, total, announceAt, startAt, endAt, options }
 *             faces:progress { index, answered, total }   faces:ack { index, choice }
 *             faces:result { index, correctIndex, answer, url, focus, credit, players, totals, void, nextAt }
 *             faces:retry { index, message }
 * Out:        minigameEvent faces:answer { index, choice } | faces:hello
 *             minigameDisplayEvent faces:ready | faces:imageFail { index }
 */

// The game's title: change it here (and in server/minigames/whoseFace.js header) if you like another one.
// one part per word: FancyTitle puts the gap between parts (a space inside a part gets lost)
const TITLE = [{ t: "Чия" }, { t: "це" }, { t: "пика?", cls: "acc" }];
const TITLE_TEXT = "Чия це пика?";

// ---------------------------------------------------------------- sound hooks
// Everything plays on the TV only. Drop `<key>.mp3` into
// client/public/assets/minigames/whose-face/ and it plays instead of the default.
const SOUND_DIR = "/assets/minigames/whose-face";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`, // loops under the whole minigame (no file yet = silent)
  intro: null, // the title appears
  countdown: "/assets/sounds/beep.mp3", // each 3-2-1 tick
  roundStart: null, // the hidden portrait appears
  tile: null, // a tile falls away
  answer: null, // somebody locked an answer
  hurry: null, // the last 5 seconds
  reveal: "/assets/sounds/notification.mp3", // the face + the name
  final: null, // the final table (null -> the game's victory sound)
};
const VOLUME = { music: MINIGAME_MUSIC, intro: 0.6, countdown: 0.4, roundStart: 0.6, tile: 0.25, answer: 0.4, hurry: 0.5, reveal: 0.5, final: 0.6 };

const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const LOSE_SOUNDS = [1, 2, 3, 4].map((n) => `/assets/sounds/lose/${n}.mp3`);
const LETTERS = ["A", "B", "C", "D", "E", "F"];
const TICK_MS = 100;
const FINAL_SCENE_MS = 11000;
const DEFAULT_REVEAL = { mode: "tiles", cols: 5, rows: 6, openAtStart: 3, sharpLeftMs: 4000, seed: 1 };

// a funny line under the name, by how many guessed it
const QUIPS = {
  all: ["Цю пику знають усі!", "Ну це було легко 😎", "Впізнали навіть із заплющеними очима"],
  most: ["Майже всі впізнали", "Хтось явно не дивиться телевізор", "Більшість у темі!"],
  few: ["Впізнали одиниці", "Зірка трохи ображена", "Хто ж це такий був…"],
  none: ["Ніхто не впізнав. Зірка в шоці 😱", "Слава — річ мінлива", "Це хто взагалі? 🤷"],
};
const quipFor = (right, total, seed) => {
  const k = !total ? "none" : right === total ? "all" : right === 0 ? "none" : right / total >= 0.5 ? "most" : "few";
  const list = QUIPS[k];
  return list[Math.abs(seed) % list.length];
};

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
const sound = (key) => sfx(pickSound(`${SOUND_DIR}/${key}.mp3`, SOUNDS[key]), VOLUME[key] ?? 0.6);
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  return b >= 2 && b <= 4 ? few : many;
}

/** Same formula as the server (pointsAt). */
function pointsNow(msIn, playMs, max = 1000, min = 100) {
  const f = Math.min(1, Math.max(0, msIn / playMs));
  return Math.max(min, Math.round((max - (max - min) * f) / 10) * 10);
}
/** Same as server/minigames/whoseFace.js tilesOpenAt(). */
function tilesOpen(msIn, playMs, rv) {
  const n = rv.cols * rv.rows;
  if (msIn <= 0) return rv.openAtStart;
  const clearMs = Math.max(1, playMs - rv.sharpLeftMs);
  if (msIn >= clearMs) return n;
  return Math.min(n, rv.openAtStart + Math.floor((msIn / clearMs) * (n - rv.openAtStart)));
}
/** The order the tiles fall in: a shuffle from the round's seed (same after a TV reload). */
function tileOrder(n, seed) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s = (s * 1103515245 + 12345) >>> 0;
    return s / 4294967296;
  };
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  const rank = new Array(n);
  a.forEach((tile, k) => (rank[tile] = k));
  return rank; // rank[tile] = when it falls (0 = first)
}

function Title({ small }) {
  return <FancyTitle prefix="wf" small={small} fx="drop" parts={TITLE} />;
}

/** The red carpet: spotlights, camera flashes from the crowd, film strips. */
function Stage() {
  return (
    <div className="wf-stage" aria-hidden="true">
      <Particles kind="bokeh" count={12} />
      <FilmFrame />
      <span className="wf-spot s1" />
      <span className="wf-spot s2" />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <i key={k} className={`wf-flash f${k}`} />
      ))}
      <span className="wf-carpet" />
      <span className="wf-vignette" />
    </div>
  );
}

/** A paparazzi camera and a silhouette with «?» (TV intro). */
function FaceHero() {
  return (
    <div className="wf-hero" aria-hidden="true">
      <svg viewBox="0 0 200 240">
        <defs>
          <linearGradient id="wf-sil" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3a1414" />
            <stop offset="1" stopColor="#120606" />
          </linearGradient>
        </defs>
        <rect x="6" y="6" width="188" height="228" rx="10" className="wf-hero-frame" />
        <circle cx="100" cy="92" r="44" fill="url(#wf-sil)" />
        <path d="M30 228c4-52 34-78 70-78s66 26 70 78z" fill="url(#wf-sil)" />
        <text x="100" y="112" textAnchor="middle" className="wf-hero-q">
          ?
        </text>
      </svg>
      <span className="wf-hero-pop">📸</span>
    </div>
  );
}

function Ring({ msLeft, totalMs }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = totalMs ? Math.max(0, Math.min(1, msLeft / totalMs)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`wf-ring ${secs <= 5 && msLeft > 0 ? "hot" : ""}`}>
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
  if (n <= 0) return <p className="wf-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <div className="wf-lives">
      <span>Залишилось життів</span>
      <b>{"❤".repeat(Math.min(10, n))}</b>
    </div>
  );
}

/** The portrait under its tiles. `open` tiles are off; `sharp` = every tile off, gold frame. */
function Portrait({ url, focus, zoom = 1, reveal, open, sharp, onError }) {
  const rv = reveal || DEFAULT_REVEAL;
  const n = rv.cols * rv.rows;
  const rank = useMemo(() => tileOrder(n, rv.seed), [n, rv.seed]);
  const tiles = rv.mode === "tiles" && !sharp;
  return (
    <div className={`wf-frame ${sharp ? "sharp" : ""}`}>
      {url ? (
        <img src={url} alt="" draggable={false} onError={onError} style={{ ...(focus ? { objectPosition: focus } : null), ...(zoom > 1 ? { scale: String(zoom), transformOrigin: focus || "50% 22%" } : null) }} />
      ) : (
        <div className="wf-frame-empty">?</div>
      )}
      {tiles && url && (
        <div className="wf-tiles" style={{ gridTemplateColumns: `repeat(${rv.cols}, 1fr)`, gridTemplateRows: `repeat(${rv.rows}, 1fr)` }}>
          {rank.map((r, k) => (
            <i key={k} className={r < open ? "off" : ""} style={{ "--d": `${(k % rv.cols) * 0.03}s` }}>
              <span>?</span>
            </i>
          ))}
        </div>
      )}
      <span className="wf-frame-shine" />
    </div>
  );
}

// ---------------------------------------------------------------- the TV photos + music

function useTvPictures({ enabled, socket }) {
  const cache = useRef(new Map());
  const [loaded, setLoaded] = useState({ done: 0, total: 0 });
  const preload = useCallback(
    (urls) => {
      if (!enabled) return;
      const fresh = urls.filter((u) => !cache.current.has(u));
      if (!fresh.length) {
        socket?.emit("minigameDisplayEvent", { name: "faces:ready", data: {} });
        return;
      }
      let done = 0;
      setLoaded({ done: 0, total: fresh.length });
      const one = () => {
        done += 1;
        setLoaded({ done, total: fresh.length });
        if (done === fresh.length) socket?.emit("minigameDisplayEvent", { name: "faces:ready", data: {} });
      };
      fresh.forEach((u) => {
        const img = new Image();
        img.onload = one;
        img.onerror = one;
        img.src = u;
        cache.current.set(u, img);
      });
    },
    [enabled, socket]
  );
  return { preload, loaded };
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

export default function WhoseFaceMinigame({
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
  const [show, setShow] = useState(null);
  const [progress, setProgress] = useState({ index: -1, answered: 0, total: 0 });
  const [mine, setMine] = useState({});
  const [pending, setPending] = useState(null);
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(null);
  const [, setTick] = useState(0);
  const sceneDoneRef = useRef(false);
  const soundRef = useRef({});
  const failedRef = useRef({});

  const tv = useTvPictures({ enabled: isDisplay, socket });
  const { preload: tvPreload } = tv;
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
      "faces:go": (d) =>
        setGo({
          introEndsAt: +d.introEndsAt,
          rounds: +d.rounds || 5,
          maxPoints: +d.maxPoints || 1000,
          minPoints: +d.minPoints || 100,
          playMs: +d.playMs || 15000,
          losers: +d.losers || 0,
          offset: off(d),
        }),
      "faces:round": (d) => {
        setRound({ ...d, offset: off(d) });
        setPending(null);
        setRetry(null);
      },
      "faces:show": (d) => setShow({ ...d, reveal: { ...DEFAULT_REVEAL, ...(d?.reveal || {}) } }),
      "faces:preload": (d) => tvPreload(Array.isArray(d?.urls) ? d.urls : []),
      "faces:progress": (d) => setProgress(d || {}),
      "faces:ack": (d) => {
        if (Number.isInteger(d?.index)) setMine((m) => ({ ...m, [d.index]: d.choice }));
      },
      "faces:result": (d) => setResult({ ...d, offset: off(d) }),
      "faces:retry": (d) => {
        setRetry(d?.message || "Ще раз!");
        setShow(null);
      },
    };
    Object.entries(handlers).forEach(([ev, fn]) => socket.on(ev, fn));
    return () => Object.entries(handlers).forEach(([ev, fn]) => socket.off(ev, fn));
  }, [socket, tvPreload]);

  const amContestant = contestantIds.includes(myPlayerId);

  useEffect(() => {
    if (!socket || !isActive || !isDisplay) return;
    socket.emit("minigameHello");
  }, [socket, isActive, isDisplay]);
  useEffect(() => {
    if (isDisplay || !isActive || !socket || !amContestant) return;
    socket.emit("minigameEvent", { name: "faces:hello", data: {} });
  }, [isDisplay, isActive, socket, amContestant]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => gameClock.clearInterval(id);
  }, []);

  const isFinal = !!results && results.minigameId === "faces" && !!results.faces;

  // ---------------------------------------------------------------- phase
  const now = gameClock.now() + (round?.offset ?? go?.offset ?? 0);
  const resultForRound = result && round && result.index === round.index ? result : null;
  const phase = isFinal ? "final" : !round ? "intro" : resultForRound ? "result" : now < round.startAt ? "announce" : "live";
  const countdown = phase === "announce" ? Math.max(1, Math.ceil((round.startAt - now) / 1000)) : null;
  const msLeft = round ? Math.max(0, round.endAt - now) : 0;
  const playMs = round ? round.endAt - round.startAt : go?.playMs || 15000;
  const msIn = round ? now - round.startAt : 0;
  const showNow = show && round && show.index === round.index ? show : null;
  const reveal = showNow?.reveal || DEFAULT_REVEAL;
  const open = tilesOpen(msIn, playMs, reveal);
  const allTiles = reveal.cols * reveal.rows;
  const worth = pointsNow(msIn, playMs, go?.maxPoints, go?.minPoints);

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
            : `s${round.index}-${open}`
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
    else if (sKey.startsWith("s")) sound(sKey.endsWith(`-${reveal.openAtStart}`) ? "roundStart" : "tile");
    else if (sKey.startsWith("r")) sound("reveal");
    else {
      if (pickSound(`${SOUND_DIR}/final.mp3`, SOUNDS.final)) sound("final");
      else playVictory(0.5);
      if ((results?.loserIds || []).length) gameClock.setTimeout(() => sfx(LOSE_SOUNDS[Math.floor(Math.random() * 4)], 0.8), 1600);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const imageFailed = (index) => {
    if (!isDisplay || failedRef.current[`${index}-${showNow?.url}`]) return;
    failedRef.current[`${index}-${showNow?.url}`] = true;
    socket?.emit("minigameDisplayEvent", { name: "faces:imageFail", data: { index } });
  };

  const answer = (choice) => {
    if (!round || phase !== "live" || mine[round.index] != null || pending?.index === round.index) return;
    setPending({ index: round.index, choice });
    try {
      navigator.vibrate?.(15);
    } catch {
      /* no vibration */
    }
    socket?.emit("minigameEvent", { name: "faces:answer", data: { index: round.index, choice } });
  };

  const nm = (id) => namesById[id] || "Гравець";
  const totals = (isFinal ? results.faces.totals : result?.totals) || {};
  const board = useMemo(
    () => [...contestantIds].sort((a, b) => (totals[b] || 0) - (totals[a] || 0) || nm(a).localeCompare(nm(b))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contestantIds, totals, namesById]
  );
  const cls = `wf-root ${isDisplay ? "wf-display" : "wf-mobile"} phase-${phase}`;
  const myChoice = round ? mine[round.index] ?? (pending?.index === round.index ? pending.choice : null) : null;

  // ================================================================== final
  if (isFinal) {
    const t = results.faces;
    const loserIds = results.loserIds || [];
    const place = (id) => 1 + t.ranked.filter((x) => t.totals[x] > t.totals[id]).length;
    const statusOf = (id) => (loserIds.includes(id) ? "lost" : t.topIds.includes(id) ? "win" : "safe");
    const STATUS = { win: "Знавець зірок", safe: "У безпеці", lost: "Втрачено життя" };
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
            <p className="wf-muted">Дивись результати на головному екрані!</p>
          </section>
        );
      }
      const st = statusOf(myPlayerId);
      return (
        <section className={`${cls} st-${st}`}>
          <Stage />
          <Title small />
          <p className="wf-score">
            <b>{t.totals[myPlayerId] || 0}</b> балів
          </p>
          <p className="wf-place">
            {place(myPlayerId)} місце з {t.ranked.length} · впізнано {t.correct[myPlayerId] || 0} з {t.rounds.length}
          </p>
          <p className={`wf-status ${st}`}>{STATUS[st]}</p>
          {st === "lost" && (
            <>
              <p className="wf-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
        </section>
      );
    }
    return (
      <section className={`${cls} wf-final`}>
        <Stage />
        <Title small />
        <p className="wf-final-sub">Підсумки · {t.rounds.length} {plural(t.rounds.length, "зірка", "зірки", "зірок")}</p>
        <div className="wf-final-board">
          {t.ranked.map((id, k) => {
            const st = statusOf(id);
            return (
              <div key={id} className={`wf-final-row st-${st}`} style={{ "--k": k }}>
                <span className="pl">{place(id)}</span>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">
                  {st === "win" && "👑 "}
                  {nm(id)}
                </span>
                <span className="cr">
                  ⭐ {t.correct[id] || 0} з {t.rounds.length}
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
        {note && <p className={`wf-note ${t.tie ? "tie" : ""}`}>{note}</p>}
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
          <p className="wf-muted">Дивись на головний екран!</p>
        </section>
      );
    }
    if (phase === "intro") {
      return (
        <section className={cls}>
          <Stage />
          <Title />
          <HowTo
            className="wf-howto"
            accent="#ffd98a"
            goal={{ icon: "🌟", text: "Впізнай відому людину за фото" }}
            facts={[
              { icon: "🔁", text: `${go?.rounds || 5} ${plural(go?.rounds || 5, "зірка", "зірки", "зірок")}` },
              { icon: "⏱", text: `${Math.round(playMs / 1000)} с` },
              { icon: "🏆", text: `до ${go?.maxPoints || 1000} балів` },
            ]}
            steps={[
              { icon: "📺", title: "Дивись на телевізор", text: "Портрет закритий плитками, вони падають одна за одною" },
              { icon: "👆", title: "Обери ім'я тут, на телефоні", text: "4 варіанти, одна спроба" },
              { icon: "⚡", title: "Чим раніше впізнаєш, тим більше", text: `Від ${go?.maxPoints || 1000} до ${go?.minPoints || 100} балів`, tone: "good" },
              { icon: "✗", title: "Помилка — 0 балів", text: "Не впевнений — почекай ще плитку", tone: "bad" },
            ]}
          />
        </section>
      );
    }
    if (phase === "announce") {
      return (
        <section className={cls}>
          <Stage />
          <p className="wf-round-label">
            Зірка {round.index + 1}/{round.total}
          </p>
          {retry && <p className="wf-retry">{retry}</p>}
          <div className="wf-countdown phone" key={countdown}>
            {countdown}
          </div>
        </section>
      );
    }
    const res = resultForRound;
    const me = res?.players?.find((p) => p.id === myPlayerId);
    return (
      <section className={`${cls} wf-phone-play`}>
        <Stage />
        <div className="wf-phone-top">
          <span className="wf-round-pill">
            Зірка {round.index + 1}/{round.total}
          </span>
          {!res && myChoice == null && <span className="wf-worth">{worth}</span>}
          {!res && <Ring msLeft={msLeft} totalMs={playMs} />}
        </div>
        {showNow && !res && <Portrait url={showNow.url} focus={showNow.focus} zoom={showNow.zoom} reveal={reveal} open={open} />}
        {res ? (
          <div className={`wf-phone-result ${res.void ? "" : me?.correct ? "good" : "bad"}`}>
            <b>{res.void ? "Раунд скасовано" : me?.correct ? `Впізнав! +${me.points}` : me?.choice == null ? "Не встиг — 0 балів" : "Не впізнав — 0 балів"}</b>
            {me?.correct && <span>{me.rank === 1 ? "Ти перший!" : `${me.rank}-й серед тих, хто впізнав`}</span>}
            {!res.void && <small>Це: {res.answer}</small>}
            <em>Усього: {res.totals?.[myPlayerId] || 0} балів</em>
          </div>
        ) : (
          <p className="wf-phone-hint">{myChoice != null ? "✓ Прийнято — чекаємо інших" : "Хто це на телевізорі?"}</p>
        )}
        <div className="wf-answers">
          {round.options.map((o, i) => {
            const chosen = myChoice === i;
            const state = res && !res.void ? (i === res.correctIndex ? "right" : chosen ? "wrong" : "dim") : chosen ? "chosen" : myChoice != null ? "dim" : "";
            return (
              <button key={i} type="button" className={`wf-answer ${state}`} disabled={myChoice != null || !!res} onClick={() => answer(i)}>
                <span className="wf-letter">{LETTERS[i]}</span>
                <span className="wf-answer-text">{o}</span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  // ================================================================== TV
  if (phase === "intro") {
    const loaded = tv.loaded.total ? `${tv.loaded.done} з ${tv.loaded.total}` : "…";
    const secs = go ? Math.max(0, Math.ceil((go.introEndsAt - now) / 1000)) : null;
    const losers = go?.losers || 3;
    return (
      <section className={`${cls} wf-intro mgf-intro`}>
        <Stage />
        <Title />
        <p className="wf-tagline">Зірки прийшли на вечірку. А ти їх знаєш?</p>
        <div className="wf-intro-body">
          <FaceHero />
          <div className="wf-rules">
            <div className="wf-rule">
              <b>🌟</b>
              <span>
                <strong>
                  {go?.rounds || 5} {plural(go?.rounds || 5, "відома людина", "відомі людини", "відомих людей")}.
                </strong>{" "}
                Актори, музиканти, вчені, спортсмени. Портрет закритий плитками — вони падають одна за одною.
              </span>
            </div>
            <div className="wf-rule">
              <b>⚡</b>
              <span>
                <strong>Раніше — більше балів.</strong> Від {go?.maxPoints || 1000} одразу до {go?.minPoints || 100} в останню секунду. 4 імені на телефоні, одна спроба.
              </span>
            </div>
            <div className="wf-rule">
              <b>💀</b>
              <span>
                <strong>Найменше балів — мінус життя</strong> ({losers === 1 ? "1 гравець" : `${losers} гравці`}).
              </span>
            </div>
          </div>
        </div>
        <p className="wf-loading mgf-start">
          Запрошую зірок: {loaded}
          {secs != null && secs > 0 ? ` · старт за ${secs}` : ""}
        </p>
      </section>
    );
  }

  const res = resultForRound;
  const rightIds = res && !res.void ? res.players.filter((p) => p.correct).sort((a, b) => a.rank - b.rank) : [];
  return (
    <section className={`${cls} wf-play`}>
      <Stage />
      <div className="wf-tv-top">
        <Title small />
        <span className="wf-round-pill">
          Зірка {round.index + 1}/{round.total}
        </span>
      </div>
      <div className="wf-tv-body">
        <div className="wf-picture-col">
          {phase === "announce" ? (
            <div className="wf-frame">
              <div className="wf-frame-empty">
                {retry && <p className="wf-retry">{retry}</p>}
                <div className="wf-countdown" key={countdown}>
                  {countdown}
                </div>
              </div>
            </div>
          ) : (
            <Portrait
              url={res ? res.url || showNow?.url : showNow?.url}
              focus={res?.focus || showNow?.focus}
              zoom={res?.zoom || showNow?.zoom}
              reveal={reveal}
              open={open}
              sharp={!!res}
              onError={() => !res && imageFailed(round.index)}
            />
          )}
          {phase === "live" && reveal.mode === "tiles" && (
            <div className="wf-meter" aria-hidden="true">
              <i style={{ width: `${Math.round((100 * Math.min(open, allTiles)) / allTiles)}%` }} />
            </div>
          )}
          {res && !res.void && res.credit?.author && (
            <p className="wf-credit">
              Фото: {res.credit.author} · {res.credit.license} · Wikimedia Commons
            </p>
          )}
        </div>
        <aside className="wf-side">
          {phase === "live" && (
            <>
              <Ring msLeft={msLeft} totalMs={playMs} />
              <div className="wf-worth big">
                <small>зараз коштує</small>
                <b>{worth}</b>
              </div>
              <p className="wf-answered">
                Відповіли: <b>{progress.index === round.index ? progress.answered : 0}</b> з {progress.total || contestantIds.length}
              </p>
              <ol className="wf-options-tv">
                {round.options.map((o, i) => (
                  <li key={i}>
                    <span className="wf-letter">{LETTERS[i]}</span>
                    {o}
                  </li>
                ))}
              </ol>
            </>
          )}
          {res && (
            <div className="wf-reveal">
              {res.void ? (
                <p className="wf-answer-big">Раунд скасовано</p>
              ) : (
                <>
                  <small>Це</small>
                  <p className="wf-answer-big">{res.answer}</p>
                  <p className="wf-quip">{quipFor(rightIds.length, res.players.length, round.index + rightIds.length)}</p>
                  {rightIds.length ? (
                    <ul className="wf-right">
                      {rightIds.map((p) => (
                        <li key={p.id}>
                          <img src={SPRITE(slotsById[p.id])} alt="" />
                          <span>{nm(p.id)}</span>
                          <b>+{p.points}</b>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </div>
          )}
        </aside>
      </div>
      <div className="wf-board">
        {board.map((id) => (
          <span key={id} className="wf-board-row">
            <img src={SPRITE(slotsById[id])} alt="" />
            {nm(id)} <b>{totals[id] || 0}</b>
          </span>
        ))}
      </div>
    </section>
  );
}

export { TITLE_TEXT };
