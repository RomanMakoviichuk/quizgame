import { useCallback, useEffect, useRef, useState } from "react";
import "./PenguinsMinigame.css";
import gameClock from "../game/gameClock";
import { MINIGAME_RESULTS_MS } from "../game/constants";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory, randomLose } from "../game/victory";
import { MINIGAME_MUSIC } from "../game/loudness";
import { createMotion, moveMotion } from "../game/penguin3d";
import { createPenguinScene, drawPenguin, PENGUIN_COLORS } from "../game/penguinScene";
import { FancyTitle, HowTo } from "./mgFancy";

/**
 * «Пінгвіни на крижині» (id: penguins) — one-button sumo on a rocking floe.
 * Server-authoritative (server/minigames/penguins.js): it moves everybody, rocks
 * and melts the ice. The TV draws it (game/penguinScene.js), a phone is one button.
 *
 * Events in:  peng:go { startAt, order, r0, losers, fallen, winnerId }
 *             peng:out { id, at, by, left, place, x, y, alive }   peng:won { winnerId }
 *   TV only:  peng:state { q, now, t, r, tilt, p, hits }   peng:wave { dir, ms }
 * Out:        minigameEvent peng:hold { down }
 */
const TITLE = [{ t: "Пінгвіни" }, { t: "на" }, { t: "крижині", cls: "acc" }];

// Sounds play on the TV only. Drop `<key>.mp3` into the folder and it plays instead of the default.
const SOUND_DIR = "/assets/minigames/penguins";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`,
  bump: `${SOUND_DIR}/bump.mp3`,
  splash: `${SOUND_DIR}/splash.mp3`,
  wave: `${SOUND_DIR}/wave.mp3`,
  countdown: "/assets/sounds/beep.mp3",
  go: "/assets/sounds/bell.mp3",
  final: null, // null -> the game's victory sound
};
const VOLUME = { bump: 0.5, splash: 0.7, wave: 0.6, countdown: 0.4, go: 0.4, final: 0.6 };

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
const sound = (key, k = 1) => sfx(pickSound(`${SOUND_DIR}/${key}.mp3`, SOUNDS[key]), (VOLUME[key] ?? 0.6) * k);
const buzz = (ms) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* no vibration */
  }
};

function useMusic(enabled) {
  useEffect(() => {
    if (!enabled) return undefined;
    const a = new Audio(SOUNDS.music);
    a.loop = true;
    a.volume = MINIGAME_MUSIC;
    a.play().catch(() => {});
    const off = gameClock.subscribe((paused) => (paused ? a.pause() : a.play().catch(() => {})));
    return () => {
      off();
      a.pause();
      a.removeAttribute("src");
    };
  }, [enabled]);
}

const Title = ({ small }) => <FancyTitle prefix="pg" small={small} fx="drop" parts={TITLE} />;

/** One penguin on its own little canvas (the phone, the final table). */
function Penguin({ k, run = false, happy = false, className = "" }) {
  const ref = useRef(null);
  const want = useRef({});
  want.current = { run, happy };
  const size = className.includes("big") || className === "hold" ? 360 : 170;
  useEffect(() => {
    const c = ref.current;
    const ctx = c.getContext("2d");
    const m = createMotion(k);
    let a = 1.15;
    let raf = 0;
    let last = performance.now();
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      const dt = gameClock.isPaused() ? 0 : Math.min(0.05, Math.max(0, t - last) / 1000);
      last = t;
      const { run: running, happy: glad } = want.current;
      a += ((running ? 0.5 : 1.15) - a) * (1 - Math.exp(-dt / 0.1));
      moveMotion(m, { running, speed: running ? 50 : 0, happy: glad }, dt);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.translate(c.width / 2, c.height * 0.9);
      drawPenguin(ctx, c.height / 34, { ...m, a, color: PENGUIN_COLORS[k % 8] });
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [k, size]);
  return <canvas ref={ref} width={size} height={size} className={`pg-bird ${className}`} />;
}

function Lives({ n }) {
  if (!Number.isFinite(n)) return null;
  if (n <= 0) return <p className="pg-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <p className="pg-lives">
      Залишилось життів <b>{"❤".repeat(Math.min(10, n))}</b>
    </p>
  );
}

/** The whole phone is one button. */
function HoldButton({ socket, live, k }) {
  const [down, setDown] = useState(false);
  const downRef = useRef(false);
  const set = useCallback(
    (v) => {
      if (downRef.current === v) return;
      downRef.current = v;
      setDown(v);
      socket?.emit("minigameEvent", { name: "peng:hold", data: { down: v } });
    },
    [socket]
  );
  // the finger is gone without a "pointerup" (a call, another app): the penguin must not run on
  useEffect(() => {
    const stop = () => set(false);
    window.addEventListener("blur", stop);
    document.addEventListener("visibilitychange", stop);
    return () => {
      window.removeEventListener("blur", stop);
      document.removeEventListener("visibilitychange", stop);
      stop();
    };
  }, [set]);
  return (
    <button
      type="button"
      className={`pg-hold ${down ? "down" : ""}`}
      disabled={!live}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        buzz(12);
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Penguin k={k} run={down} className="hold" />
      <b>{!live ? "ГОТУЙСЬ…" : down ? "БІЖИТЬ!" : "ТРИМАЙ — БІГТИ"}</b>
      <small>{down ? "відпусти, щоб крутитися" : "коли стрілка на ТВ дивиться куди треба"}</small>
    </button>
  );
}

// ---------------------------------------------------------------- component

export default function PenguinsMinigame({
  socket,
  uiMode = "mobile",
  isActive,
  myPlayerId,
  namesById = {},
  livesById = {},
  contestantIds = [],
  results,
  onSceneDone,
  onVideoStartedAt,
}) {
  const isDisplay = uiMode === "display";
  const [go, setGo] = useState(null);
  const [offset, setOffset] = useState(0);
  const [fallen, setFallen] = useState([]);
  const [winnerId, setWinnerId] = useState(null);
  const [wave, setWave] = useState(null); // { dir, until }
  const [, setTick] = useState(0);
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const pendingRef = useRef([]); // scene calls that came before the canvas
  const sceneDoneRef = useRef(false);
  const soundRef = useRef({});

  useMusic(isDisplay && (isActive || !!results)); // on through the final board, until the announcement
  useEffect(() => {
    if (isDisplay) probeSounds(ownSoundUrls(SOUND_DIR, SOUNDS));
  }, [isDisplay]);
  useEffect(() => {
    if (!isDisplay || !isActive || !onVideoStartedAt) return undefined;
    const t = gameClock.setTimeout(() => onVideoStartedAt(), 300);
    return () => gameClock.clearTimeout(t);
  }, [isDisplay, isActive, onVideoStartedAt]);

  useEffect(() => {
    if (!isDisplay || !canvasRef.current) return undefined;
    let lastHit = 0;
    const scene = createPenguinScene(canvasRef.current, {
      onHit: (f) => {
        const now = performance.now();
        if (now - lastHit > 70) sound("bump", 0.4 + 0.6 * f);
        lastHit = now;
      },
    });
    sceneRef.current = scene;
    pendingRef.current.splice(0).forEach((fn) => fn(scene));
    return () => {
      sceneRef.current = null;
      scene.destroy();
    };
  }, [isDisplay]);
  useEffect(() => {
    sceneRef.current?.setCrew({ names: namesById });
  }, [namesById]);

  useEffect(() => {
    if (!socket) return undefined;
    const onScene = (fn) => (sceneRef.current ? fn(sceneRef.current) : pendingRef.current.push(fn));
    const handlers = {
      "peng:go": (d) => {
        setOffset(Number(d.serverNow) - gameClock.now());
        setGo(d);
        setFallen(d.fallen || []);
        setWinnerId(d.winnerId);
        onScene((s) => {
          s.setCrew({ order: d.order, r0: d.r0 });
          if (d.winnerId) s.crown(d.winnerId);
        });
      },
      "peng:state": (d) => onScene((s) => s.push(d)),
      "peng:wave": (d) => {
        setWave({ dir: d.dir, until: gameClock.now() + 2600 });
        sound("wave");
        onScene((s) => s.wave(d.dir));
      },
      "peng:out": (d) => {
        setFallen((f) => [...f.filter((x) => x.id !== d.id), d]);
        if (isDisplay) gameClock.setTimeout(() => sound("splash"), 600);
        else if (d.id === myPlayerId) buzz([60, 40, 120]);
        onScene((s) => s.fall(d));
      },
      "peng:won": (d) => {
        setWinnerId(d.winnerId);
        onScene((s) => s.crown(d.winnerId));
      },
    };
    if (!isDisplay) ["peng:state", "peng:wave"].forEach((ev) => delete handlers[ev]);
    Object.entries(handlers).forEach(([ev, fn]) => socket.on(ev, fn));
    return () => Object.entries(handlers).forEach(([ev, fn]) => socket.off(ev, fn));
  }, [socket, isDisplay, myPlayerId]);

  // (re)opened in the middle: ask for the game as it is now
  useEffect(() => {
    if (socket && isActive) socket.emit("minigameHello");
  }, [socket, isActive]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), 100);
    return () => gameClock.clearInterval(id);
  }, []);

  // ---------------------------------------------------------------- phase
  const final = results && results.minigameId === "penguins" ? results.penguins : null;
  const now = gameClock.now() + offset;
  const left = go ? go.startAt - now : null;
  const phase = final ? "final" : !go || left > 3400 ? "intro" : left > 0 ? "count" : winnerId ? "won" : "live";
  const count = phase === "count" ? Math.max(1, Math.ceil(left / 1000)) : null;
  const order = final?.order || go?.order || contestantIds;
  const nm = (id) => namesById[id] || "Гравець";
  const colorOf = (id) => PENGUIN_COLORS[Math.max(0, order.indexOf(id)) % 8];
  const loserIds = results?.loserIds || [];
  const losers = go?.losers || 1;
  const outOf = (id) => fallen.find((f) => f.id === id);
  const lastFall = fallen[fallen.length - 1];
  const cls = `pg-root ${isDisplay ? "pg-display" : "pg-mobile"} phase-${phase}`;

  const sKey = !isDisplay ? null : count ? `c${count}` : phase === "live" && left > -1500 ? "go" : phase === "final" ? "final" : null;
  useEffect(() => {
    if (!sKey || soundRef.current[sKey]) return;
    soundRef.current[sKey] = true;
    if (sKey === "go") sound("go");
    else if (sKey !== "final") sound("countdown");
    else if (pickSound(`${SOUND_DIR}/final.mp3`, SOUNDS.final)) sound("final");
    else playVictory(0.5);
  }, [sKey]);

  const iLost = !isDisplay && !!final && loserIds.includes(myPlayerId);
  useEffect(() => {
    if (iLost) sfx(randomLose(), 0.8);
  }, [iLost]);

  useEffect(() => {
    if (!final || !isDisplay || sceneDoneRef.current) return undefined;
    const t = gameClock.setTimeout(() => {
      sceneDoneRef.current = true;
      onSceneDone?.();
    }, MINIGAME_RESULTS_MS);
    return () => gameClock.clearTimeout(t);
  }, [final, isDisplay, onSceneDone]);

  // ================================================================== phone
  if (!isDisplay) {
    const k = order.indexOf(myPlayerId);
    if (k < 0) {
      return (
        <section className={cls}>
          <Title />
          <p className="pg-muted">Дивись на головний екран!</p>
        </section>
      );
    }
    const style = { "--pg-me": PENGUIN_COLORS[k % 8] };
    if (final) {
      const place = final.ranked.indexOf(myPlayerId) + 1;
      const won = final.winnerId === myPlayerId;
      return (
        <section className={cls} style={style}>
          <Title small />
          <Penguin k={k} happy={won} className="big" />
          <p className={`pg-big ${won ? "good" : ""}`}>{won ? "ТИ КОРОЛЬ КРИЖИНИ!" : `${place} місце з ${final.ranked.length}`}</p>
          <p className="pg-muted">
            Протримався {Math.round(final.seconds[myPlayerId])} с{final.pushed[myPlayerId] > 0 ? ` · скинув у воду: ${final.pushed[myPlayerId]}` : ""}
          </p>
          {iLost && (
            <>
              <p className="pg-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
          {!iLost && !won && place > final.ranked.length - losers && <p className="pg-safe">Ти відповів на питання — життя лишається</p>}
        </section>
      );
    }
    if (phase === "intro") {
      return (
        <section className={`${cls} pg-phone-intro`} style={style}>
          <Title small />
          <div className="pg-mine">
            <Penguin k={k} />
            <p>
              Це ти. Шукай на телевізорі <b>цей колір</b>
            </p>
          </div>
          <HowTo
            accent={PENGUIN_COLORS[k % 8]}
            goal={{ icon: "🐧", text: "Останнім лишитися на крижині" }}
            steps={[
              { icon: "🧭", title: "Пінгвін крутиться сам", text: "Стрілка над ним — куди він побіжить" },
              { icon: "👇", title: "Тримай кнопку — біжить", text: "Відпустив — знову крутиться, але ще ковзає" },
              { icon: "🌊", title: "Крижину гойдає", text: "Хто стоїть вище, той штовхає сильніше", tone: "trap" },
              { icon: "💀", title: losers === 1 ? "Хто впав першим — мінус життя" : `Перші ${losers}, хто впав, — мінус життя`, tone: "bad" },
            ]}
          />
        </section>
      );
    }
    const me = outOf(myPlayerId);
    if (me) {
      return (
        <section className={cls} style={style}>
          <Penguin k={k} className="big wet" />
          <p className="pg-big">БУЛЬК! 💦</p>
          <p className="pg-muted">{me.by ? `Тебе скинув пінгвін: ${nm(me.by)}` : "Послизнувся сам. Буває"}</p>
          <p className="pg-muted">
            {me.place} місце з {order.length}
          </p>
        </section>
      );
    }
    if (phase === "won") {
      return (
        <section className={cls} style={style}>
          <Penguin k={k} happy className="big" />
          <p className="pg-big good">ТИ ОСТАННІЙ НА КРИЖИНІ!</p>
        </section>
      );
    }
    return (
      <section className={`${cls} pg-play`} style={style}>
        <p className="pg-phone-top">
          На крижині <b>{order.length - fallen.length}</b> з {order.length}
        </p>
        <HoldButton socket={socket} live={phase === "live"} k={k} />
      </section>
    );
  }

  // ================================================================== TV
  const waveOn = wave && phase === "live" && gameClock.now() < wave.until;
  return (
    <section className={cls}>
      <canvas className="pg-canvas" ref={canvasRef} />
      {phase === "intro" && (
        <div className="pg-intro mgf-intro">
          <Title />
          <p className="pg-tagline">Крижина одна. Пінгвінів забагато.</p>
          <ul className="pg-rules">
            <li>
              <b>🧭</b>
              <span>
                <strong>Пінгвін крутиться сам.</strong> Стрілка над ним показує, куди він побіжить
              </span>
            </li>
            <li>
              <b>👇</b>
              <span>
                <strong>Тримай кнопку на телефоні</strong> — біжить і штовхає. Відпустив — ще ковзає
              </span>
            </li>
            <li>
              <b>🌊</b>
              <span>
                <strong>Хвилі нахиляють крижину.</strong> Хто вище, той штовхає сильніше. А крижина тане
              </span>
            </li>
            <li>
              <b>💀</b>
              <span>
                <strong>{losers === 1 ? "Хто впав першим — мінус життя" : `Перші ${losers}, хто впав, — мінус життя`}</strong>
              </span>
            </li>
          </ul>
          <div className="pg-crew">
            {order.map((id, k) => (
              <span key={id} style={{ color: PENGUIN_COLORS[k % 8] }}>
                <Penguin k={k} />
                {nm(id)}
              </span>
            ))}
          </div>
          {left > 0 && (
            <p className="pg-loading mgf-start">
              Старт за <b key={Math.ceil(left / 1000)}>{Math.ceil(left / 1000)}</b>
            </p>
          )}
        </div>
      )}
      {count && (
        <div className="pg-count" key={count}>
          {count}
        </div>
      )}
      {phase === "live" && left > -900 && <div className="pg-count go">ШТОВХАЙ!</div>}
      {(phase === "live" || phase === "won" || phase === "count") && (
        <header className="pg-top">
          <Title small />
          <span className="pg-alive">
            🐧 На крижині <b key={fallen.length}>{order.length - fallen.length}</b>
          </span>
        </header>
      )}
      {waveOn && (
        <div className="pg-wave">
          <b>🌊 ВЕЛИКА ХВИЛЯ!</b>
          <span>
            нахилить сюди{" "}
            <i style={{ transform: `rotate(${wave.dir}rad)` }} aria-hidden="true">
              ➜
            </i>
          </span>
        </div>
      )}
      {(phase === "live" || phase === "won") && lastFall && !waveOn && (
        <p className="pg-news" key={lastFall.id}>
          {lastFall.by ? (
            <>
              <b style={{ color: colorOf(lastFall.by) }}>{nm(lastFall.by)}</b> скидає у воду: <b style={{ color: colorOf(lastFall.id) }}>{nm(lastFall.id)}</b>
            </>
          ) : (
            <>
              <b style={{ color: colorOf(lastFall.id) }}>{nm(lastFall.id)}</b> {lastFall.left ? "виходить з гри" : "— бульк!"}
            </>
          )}
        </p>
      )}
      {phase === "won" && (
        <div className="pg-winner">
          <b style={{ color: colorOf(winnerId) }}>{nm(winnerId)}</b> — король крижини!
        </div>
      )}
      {final && (
        <div className="pg-final">
          <Title small />
          <div className="pg-table">
            {final.ranked.map((id, i) => (
              <div key={id} className={`pg-row ${loserIds.includes(id) ? "lost" : final.winnerId === id ? "won" : ""}`} style={{ "--k": i }}>
                <span>{i + 1}</span>
                <Penguin k={order.indexOf(id)} happy={final.winnerId === id} />
                <b style={{ color: colorOf(id) }}>{nm(id)}</b>
                <span>{Math.round(final.seconds[id])} с</span>
                <span>{final.pushed[id] > 0 ? `💥 ${final.pushed[id]}` : ""}</span>
                <em>{loserIds.includes(id) ? "−1 ❤" : final.winnerId === id ? "👑 Король крижини" : "У безпеці"}</em>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
