import { useCallback, useEffect, useRef, useState } from "react";
import "./SiegeMinigame.css";
import gameClock from "../game/gameClock";
import { MINIGAME_RESULTS_MS } from "../game/constants";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory, randomLose } from "../game/victory";
import { MINIGAME_MUSIC } from "../game/loudness";
import { createSiegeScene } from "../game/siegeScene";
import { HowTo } from "./mgFancy";

/**
 * «Передряга» (id: siege) — two teams of cannons shell each other's castles.
 * Server-authoritative (server/minigames/siege.js): it owns the clock, the wind,
 * the flight of every ball and the damage. The TV draws the battlefield
 * (game/siegeScene.js); a phone only sends an angle and a power.
 *
 * Events in:  siege:go { startAt, teams, turns, aimMs, powerCycleMs, minPower }
 *             siege:turn { turn, aimStart, aimEnd, specials, doubles, locked }   siege:locked { turn, ids }
 *             siege:fly { turn, endAt }   siege:result { turn, crowns, score, shots }
 *   TV only:  siege:world, siege:wind { wind }, siege:aim { id, angle, power, dots }, siege:volley
 * Out:        minigameEvent siege:aim { angle, power? } | siege:fire { turn, angle, power }
 */

// Sounds play on the TV only. Drop `<key>.mp3` into the folder and it plays instead of the default.
const SOUND_DIR = "/assets/minigames/siege";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`,
  shot: `${SOUND_DIR}/shot.mp3`, // the whole volley
  boom: "/assets/minigames/hot-bomb/bomb boom.mp3",
  split: null,
  turn: "/assets/sounds/bell.mp3",
  countdown: "/assets/sounds/beep.mp3",
  final: null, // null -> the game's victory sound
};
const VOLUME = { shot: 0.6, boom: 0.5, split: 0.4, turn: 0.35, countdown: 0.4, final: 0.6 };

const TEAMS = ["blue", "red"];
const OTHER = { blue: "red", red: "blue" };
const NAME = { blue: "СИНІ", red: "ЧЕРВОНІ" };
const SPECIAL = {
  cluster: { icon: "🎆", name: "Розривне ядро", text: "Угорі розлетиться на 4 частини" },
  drill: { icon: "🔩", name: "Бур", text: "Проходить крізь стіну й вибухає всередині" },
  delay: { icon: "💣", name: "Бомба із затримкою", text: "Відскакує, а тоді сильно вибухає" },
};
const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const CREW = (slot) => `/assets/minigames/siege/crew/${slot >= 1 && slot <= 8 ? slot : 1}.webp`;
const ART = { "--art": `url("${SOUND_DIR}/intro.webp")` }; // the picture of the title screen, for the css
const AIM_SEND_MS = 110;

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

/** The name as nine burlap letters (server/tools/siege-logo draws them): two rows, or one when small. */
const LOGO = [
  [1, 2, 3, 4],
  [5, 6, 7, 8, 9],
];
const TILT = [-5, 3, -2, 5, -3, 3, -4, 2, 6];
const Title = ({ small }) => (
  <h2 className={`sg-logo ${small ? "line" : ""}`} aria-label="Передряга">
    {LOGO.map((row, k) => (
      <span key={k}>
        {row.map((n) => (
          <img key={n} src={`${SOUND_DIR}/logo/${n}.webp`} alt="" style={{ "--i": n, "--r": `${TILT[n - 1]}deg` }} />
        ))}
      </span>
    ))}
  </h2>
);

function Ring({ msLeft, totalMs }) {
  const c = 2 * Math.PI * 17;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`sg-ring ${secs <= 3 ? "hot" : ""}`}>
      <svg viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="17" className="track" />
        <circle cx="20" cy="20" r="17" className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, msLeft / totalMs)))} />
      </svg>
      <b>{secs}</b>
    </div>
  );
}

/** Which way it blows and how hard: > is weak, >>>> is strong. */
function Wind({ wind }) {
  const a = Math.abs(wind);
  const n = Math.min(4, Math.ceil(a / 2.5));
  return (
    <div className={`sg-wind w${n}`} key={wind}>
      <small>ВІТЕР</small>
      <b>{n ? (wind < 0 ? "<" : ">").repeat(n) : "штиль"}</b>
    </div>
  );
}

function Lives({ n }) {
  if (!Number.isFinite(n)) return null;
  if (n <= 0) return <p className="sg-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <p className="sg-lives">
      Залишилось життів <b>{"❤".repeat(Math.min(10, n))}</b>
    </p>
  );
}

// ---------------------------------------------------------------- the phone's cannon

/**
 * Turn the barrel with a finger, hold the button for the power, let go = fire.
 * The power is measured on the phone, so a slow network doesn't change the shot.
 */
function Gun({ team, turn, open, deadline, offset, cycleMs, minPower, memory, socket, onFired }) {
  const [angle, setAngle] = useState(memory.current.angle);
  const [power, setPower] = useState(null); // null = the button is not held
  const angleRef = useRef(angle);
  const holdRef = useRef(null); // when the button went down
  const firedRef = useRef(false);
  const padRef = useRef(null);
  const sentRef = useRef(0);
  const right = team === "red"; // the red castle is on the right and shoots to the left

  const powerAt = useCallback((from) => ((gameClock.now() - from) % cycleMs) / cycleMs, [cycleMs]);
  const send = useCallback(
    (p, force) => {
      const now = performance.now();
      if (!force && now - sentRef.current < AIM_SEND_MS) return;
      sentRef.current = now;
      socket?.emit("minigameEvent", { name: "siege:aim", data: { angle: angleRef.current, power: p } });
    },
    [socket]
  );
  const turnTo = (a) => {
    const v = Math.max(0, Math.min(90, Math.round(a)));
    if (v === angleRef.current || firedRef.current) return;
    angleRef.current = v;
    memory.current.angle = v;
    setAngle(v);
    send(holdRef.current == null ? null : powerAt(holdRef.current));
  };
  const drag = (e) => {
    const r = padRef.current.getBoundingClientRect();
    const dx = right ? r.right - e.clientX : e.clientX - r.left;
    const dy = r.bottom - e.clientY;
    if (Math.hypot(dx, dy) < 24) return; // right on the pivot the angle jumps
    turnTo((Math.atan2(dy, dx) * 180) / Math.PI);
  };

  const release = useCallback(() => {
    if (holdRef.current == null || firedRef.current) return;
    const p = powerAt(holdRef.current);
    holdRef.current = null;
    setPower(null);
    if (p < minPower) return send(null, true); // a slip of the finger is not a shot
    firedRef.current = true;
    buzz(40);
    socket?.emit("minigameEvent", { name: "siege:fire", data: { turn, angle: angleRef.current, power: p } });
    onFired({ turn, angle: angleRef.current, power: p });
  }, [minPower, onFired, powerAt, send, socket, turn]);
  const cancel = () => {
    if (holdRef.current == null) return;
    holdRef.current = null;
    setPower(null);
    send(null, true);
  };
  const press = (e) => {
    e.preventDefault();
    if (!open || firedRef.current || holdRef.current != null) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    holdRef.current = gameClock.now();
    setPower(0);
    buzz(10);
  };

  // the TV shows where every barrel stands from the start of the turn
  useEffect(() => send(null, true), [send]);

  const holding = power != null;
  useEffect(() => {
    if (!holding) return undefined;
    let raf = 0;
    const tick = () => {
      if (holdRef.current == null) return;
      if (gameClock.now() + offset >= deadline) return release(); // the time is up while holding: it fires
      const p = powerAt(holdRef.current);
      setPower(p);
      if (!gameClock.isPaused()) send(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [holding, deadline, offset, powerAt, release, send]);

  const rad = (angle * Math.PI) / 180;
  const px = 12 + Math.cos(rad) * 74;
  const py = 88 - Math.sin(rad) * 74;
  return (
    <>
      <div
        className={`sg-pad ${team}`}
        ref={padRef}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          drag(e);
        }}
        onPointerMove={(e) => (e.buttons || e.pointerType === "touch") && drag(e)}
      >
        <svg viewBox="0 0 100 100" style={right ? { transform: "scaleX(-1)" } : undefined} aria-hidden="true">
          <path className="arc" d="M86 88 A74 74 0 0 0 12 14" />
          {Array.from({ length: 19 }, (_, k) => {
            const a = (k * 5 * Math.PI) / 180;
            const r0 = k % 3 ? 70 : 66;
            return <line key={k} className="tick" x1={12 + Math.cos(a) * r0} y1={88 - Math.sin(a) * r0} x2={12 + Math.cos(a) * 74} y2={88 - Math.sin(a) * 74} />;
          })}
          <line className="ray" x1="12" y1="88" x2={px} y2={py} />
          <g transform={`rotate(${-angle} 12 88)`}>
            <path className="barrel" d="M4 81 L52 83 L52 93 L4 95 Z" />
            <rect className="muzzle" x="47" y="81" width="6" height="14" rx="1.5" />
          </g>
          <circle className="wheel" cx="12" cy="88" r="9" />
          <circle className="knob" cx={px} cy={py} r="5.5" />
        </svg>
        <b className="sg-angle">{angle}°</b>
      </div>
      <div className="sg-fine">
        <button type="button" onClick={() => turnTo(angleRef.current - 1)} aria-label="Нижче на градус">
          −1°
        </button>
        <span>точний кут</span>
        <button type="button" onClick={() => turnTo(angleRef.current + 1)} aria-label="Вище на градус">
          +1°
        </button>
      </div>
      <div className="sg-power">
        <i style={{ transform: `scaleX(${power || 0})` }} />
        <b>{holding ? `${Math.round(power * 100)}%` : ""}</b>
      </div>
      <button
        type="button"
        className={`sg-fire ${team} ${holding ? "held" : ""}`}
        disabled={!open}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        <b>{!open ? "ЗАРЯДЖАЄМО…" : holding ? "ВІДПУСТИ — ВОГОНЬ!" : "ТРИМАЙ — СИЛА"}</b>
        {!holding && open && <small>дійде до кінця — почне з нуля</small>}
      </button>
    </>
  );
}

// ---------------------------------------------------------------- component

export default function SiegeMinigame({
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
  const [turn, setTurn] = useState(null);
  const [locked, setLocked] = useState([]);
  const [fly, setFly] = useState(null);
  const [res, setRes] = useState(null);
  const [wind, setWind] = useState(0);
  const [score, setScore] = useState({ blue: 0, red: 0 });
  const [fired, setFired] = useState(null);
  const [offset, setOffset] = useState(0);
  const [, setTick] = useState(0);
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const pendingRef = useRef([]); // scene calls that came before the canvas
  const memory = useRef({ angle: 45 }); // the barrel stays where it was
  const sceneDoneRef = useRef(false);
  const soundRef = useRef({});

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
    let lastBoom = 0;
    const scene = createSiegeScene(canvasRef.current, {
      onLaunch: () => sound("shot"),
      onEvent: (e) => {
        if (e.kind === "split") return sound("split");
        if (!e.hit) return undefined;
        setScore((s) => ({ blue: s.blue + e.hit.red, red: s.red + e.hit.blue }));
        const now = performance.now();
        if (now - lastBoom > 90) sound("boom"); // four fragments at once are one bang
        lastBoom = now;
        return undefined;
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
    sceneRef.current?.setPeople({ namesById, slotsById });
  }, [namesById, slotsById]);

  useEffect(() => {
    if (!socket) return undefined;
    const onScene = (fn) => (sceneRef.current ? fn(sceneRef.current) : pendingRef.current.push(fn));
    const sync = (d) => {
      const o = Number(d?.serverNow) - gameClock.now();
      if (Number.isFinite(o)) setOffset(o);
      return o;
    };
    const handlers = {
      "siege:go": (d) => {
        sync(d);
        setGo(d);
      },
      "siege:turn": (d) => {
        sync(d);
        setTurn(d);
        setLocked(d.locked || []);
        setFly(null);
        setRes(null);
        onScene((s) => s.clearAims());
      },
      "siege:locked": (d) => setLocked(d.ids || []),
      "siege:fly": (d) => {
        sync(d);
        setFly(d);
      },
      "siege:result": (d) => {
        setRes(d);
        setScore(d.score);
      },
      "siege:world": (d) => onScene((s) => s.setWorld(d)),
      "siege:wind": (d) => {
        setWind(d.wind);
        onScene((s) => s.setWind(d.wind));
      },
      "siege:aim": (d) => onScene((s) => s.setAim(d)),
      "siege:volley": (d) => {
        const o = sync(d);
        onScene((s) => s.play(d, o));
      },
    };
    Object.entries(handlers).forEach(([ev, fn]) => socket.on(ev, fn));
    return () => Object.entries(handlers).forEach(([ev, fn]) => socket.off(ev, fn));
  }, [socket]);

  // (re)opened in the middle: ask for the game as it is now
  useEffect(() => {
    if (socket && isActive) socket.emit("minigameHello");
  }, [socket, isActive]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), 100);
    return () => gameClock.clearInterval(id);
  }, []);

  // ---------------------------------------------------------------- phase
  const final = results && results.minigameId === "siege" ? results.siege : null;
  const now = gameClock.now() + offset;
  const phase = final ? "final" : !turn ? "intro" : res ? "result" : fly ? "fly" : now < turn.aimStart ? "ready" : "aim";
  useMusic(isDisplay && (isActive || !!results)); // on through the final board, until the announcement
  const teams = final?.teams || go?.teams || { blue: [], red: [] };
  const myTeam = TEAMS.find((t) => teams[t].includes(myPlayerId)) || null;
  const nm = (id) => namesById[id] || "Гравець";
  const msLeft = turn ? Math.max(0, turn.aimEnd - now) : 0;
  const aimMs = go?.aimMs || 10000;
  const startIn = go ? Math.max(0, Math.ceil((go.startAt - now) / 1000)) : null;
  const cls = `sg-root ${isDisplay ? "sg-display" : "sg-mobile"} phase-${phase} ${myTeam || ""}`;

  // a TV that opened the results directly (a reload) has no world yet
  useEffect(() => {
    if (!isDisplay || !final || go) return;
    sceneRef.current?.setWorld(final.world);
  }, [isDisplay, final, go]);

  const secs = Math.ceil(msLeft / 1000);
  const sKey = !isDisplay ? null : phase === "ready" ? `t${turn.turn}` : phase === "aim" && secs <= 3 && secs > 0 ? `c${turn.turn}-${secs}` : phase === "final" ? "final" : null;
  useEffect(() => {
    if (!sKey || soundRef.current[sKey]) return;
    soundRef.current[sKey] = true;
    if (sKey === "final") {
      if (pickSound(`${SOUND_DIR}/final.mp3`, SOUNDS.final)) sound("final");
      else playVictory(0.5);
    } else sound(sKey[0] === "t" ? "turn" : "countdown");
  }, [sKey]);

  const iLost = !isDisplay && !!final && (results.loserIds || []).includes(myPlayerId);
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

  const reasonText = !final
    ? ""
    : final.reason === "crown"
      ? "Корону суперника зруйновано!"
      : final.reason === "left"
        ? "Команда суперника вийшла з гри"
        : final.winner === "draw"
          ? "Шкода однакова — ніхто не втрачає життя"
          : "Час вийшов — виграла більша шкода";

  // ================================================================== phone
  if (!isDisplay) {
    if (!myTeam) {
      return (
        <section className={cls}>
          <Title />
          <p className="sg-muted">{contestantIds.includes(myPlayerId) ? "Збираємо команди…" : "Дивись на головний екран!"}</p>
        </section>
      );
    }
    if (final) {
      const w = final.winner;
      const me = final.stats[myPlayerId] || { dealt: 0, own: 0 };
      return (
        <section className={cls}>
          <Title small />
          <p className={`sg-big ${w === "draw" ? "" : w === myTeam ? "good" : "bad"}`}>{w === "draw" ? "НІЧИЯ!" : w === myTeam ? "ВИ ПЕРЕМОГЛИ!" : final.reason === "crown" ? "ВАШ ЗАМОК ВПАВ" : "ВИ ПРОГРАЛИ"}</p>
          <p className="sg-muted">{w !== "draw" && w !== myTeam && final.reason === "crown" ? "Вашу корону зруйновано" : reasonText}</p>
          <div className="sg-mine">
            <span>
              Твоя шкода <b>{me.dealt}</b>
            </span>
            {me.own > 0 && (
              <span className="own">
                По своїх <b>{me.own}</b>
              </span>
            )}
          </div>
          {iLost && (
            <>
              <p className="sg-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
          {!iLost && w !== "draw" && w !== myTeam && <p className="sg-safe">Ти відповів на питання — життя лишається</p>}
        </section>
      );
    }
    if (phase === "intro") {
      return (
        <section className={`${cls} sg-phone-intro`} style={ART}>
          <Title />
          <p className={`sg-team ${myTeam}`}>
            Ти за <b>{NAME[myTeam] === "СИНІ" ? "СИНІХ" : "ЧЕРВОНИХ"}</b>
          </p>
          <HowTo
            accent={myTeam === "red" ? "#ff6a5a" : "#5aa5ff"}
            goal={{ icon: "👑", text: "Збий корону з вежі суперника" }}
            facts={[
              { icon: "🔁", text: `до ${go?.turns || 10} ходів` },
              { icon: "⏱", text: `${Math.round(aimMs / 1000)} с на постріл` },
            ]}
            steps={[
              { icon: "👆", title: "Крути ствол пальцем", text: "Кут видно тут і на телевізорі" },
              { icon: "✊", title: "Тримай кнопку — росте сила", text: "Відпустив — вистрілив. Шкала по колу: повна → нуль" },
              { icon: "💨", title: "Вітер — лише на телевізорі", text: "І щоходу інший", tone: "trap" },
              { icon: "💀", title: "Програла команда — мінус життя", tone: "bad" },
            ]}
          />
        </section>
      );
    }
    const special = turn.specials?.[myPlayerId];
    const sp = SPECIAL[special];
    const shot = fired?.turn === turn.turn ? fired : null;
    const done = !!shot || locked.includes(myPlayerId);
    const mine = res?.shots?.[myPlayerId];
    return (
      <section className={`${cls} sg-phone-play`}>
        <div className="sg-phone-top">
          <span className={`sg-chip ${myTeam}`}>{NAME[myTeam]}</span>
          <span className="sg-chip">
            Хід {turn.turn}/{turn.turns}
          </span>
          {phase === "aim" && <Ring msLeft={msLeft} totalMs={aimMs} />}
        </div>
        {(phase === "ready" || phase === "aim") && !done && (
          <>
            {sp ? (
              <p className="sg-special">
                <i>{sp.icon}</i>
                <span>
                  <b>{sp.name}</b>
                  <small>{sp.text}</small>
                </span>
              </p>
            ) : (
              <p className="sg-hint">💨 Глянь на вітер на телевізорі</p>
            )}
            {turn.doubles?.includes(myPlayerId) && <p className="sg-double">✌ Подвійний заряд: полетять два ядра</p>}
            <Gun
              key={turn.turn}
              team={myTeam}
              turn={turn.turn}
              open={phase === "aim" && msLeft > 0}
              deadline={turn.aimEnd}
              offset={offset}
              cycleMs={go?.powerCycleMs || 1700}
              minPower={go?.minPower || 0.05}
              memory={memory}
              socket={socket}
              onFired={setFired}
            />
          </>
        )}
        {(phase === "ready" || phase === "aim") && done && (
          <div className="sg-wait">
            <p className="sg-big good">ЗАРЯДЖЕНО!</p>
            {shot && (
              <p className="sg-shot">
                кут <b>{shot.angle}°</b> · сила <b>{Math.round(shot.power * 100)}%</b>
              </p>
            )}
            <p className="sg-muted">Залп — коли всі будуть готові</p>
          </div>
        )}
        {phase === "fly" && (
          <div className="sg-wait">
            <p className="sg-eyes">📺</p>
            <p className="sg-big">ЗАЛП!</p>
            <p className="sg-muted">Дивись на телевізор</p>
          </div>
        )}
        {phase === "result" && (
          <div className="sg-wait">
            <p className={`sg-big ${mine?.dealt > 0 ? "good" : "bad"}`}>
              {!mine?.fired ? "ТИ НЕ ВИСТРІЛИВ" : mine.crown > 0 ? "У КОРОНУ!" : mine.dealt > 0 ? "ВЛУЧИВ!" : mine.own > 0 ? "ПО СВОЇХ!" : "ПОВЗ!"}
            </p>
            {mine?.dealt > 0 && <p className="sg-shot">шкода {mine.dealt}</p>}
            {mine?.own > 0 && <p className="sg-shot bad">по своїх {mine.own}</p>}
          </div>
        )}
      </section>
    );
  }

  // ================================================================== TV
  const roster = (team) => (
    <div className={`sg-roster ${team}`}>
      {teams[team].map((id) => {
        const sp = (phase === "ready" || phase === "aim") && SPECIAL[turn?.specials?.[id]];
        const ready = locked.includes(id);
        return (
          <div key={id} className={`sg-man ${ready ? "ready" : ""}`}>
            <img src={SPRITE(slotsById[id])} alt="" />
            <span>{nm(id).replace("🤖 ", "")}</span>
            {phase === "aim" && <em>{ready ? "✓" : "…"}</em>}
            {sp && <i title={sp.name}>{sp.icon}</i>}
            {(phase === "ready" || phase === "aim") && turn?.doubles?.includes(id) && <i>✌</i>}
            {phase === "result" && res.shots[id] && <em className={res.shots[id].dealt > 0 ? "hit" : ""}>{res.shots[id].dealt > 0 ? `+${res.shots[id].dealt}` : "0"}</em>}
          </div>
        );
      })}
    </div>
  );
  const kind = turn && Object.values(turn.specials || {})[0];
  const shownScore = final?.score || score;
  return (
    <section className={cls}>
      <canvas className="sg-canvas" ref={canvasRef} />
      {phase === "intro" && (
        <div className="sg-intro" style={ART}>
          {/* the two armies fly in and crash together, the name drops letter by letter; after
              about 4 s it moves up and the teams and the rules come in */}
          <div className="sg-army blue" />
          <div className="sg-army red" />
          <div className="sg-scene" />
          <div className="sg-embers" aria-hidden="true">
            {Array.from({ length: 16 }, (_, k) => (
              <i key={k} style={{ left: `${(k * 37 + 5) % 100}%`, "--k": k, "--s": `${0.5 + ((k * 7) % 5) * 0.22}vh` }} />
            ))}
          </div>
          <div className="sg-flash" />
          <Title />
          <ul className="sg-rules">
            <li>
              <b>👑</b>
              <span>
                <strong>Збийте корону суперника</strong>
                або більше шкоди за {go?.turns || 10} ходів
              </span>
            </li>
            <li>
              <b>📱</b>
              <span>
                <strong>Кут пальцем, сила кнопкою</strong>
                {Math.round(aimMs / 1000)} секунд, і всі стріляють залпом
              </span>
            </li>
            <li>
              <b>💨</b>
              <span>
                <strong>Вітер щоходу новий</strong>і видно його лише тут
              </span>
            </li>
            <li>
              <b>💀</b>
              <span>
                <strong>Програли — мінус життя</strong>
              </span>
            </li>
          </ul>
          {startIn > 0 && (
            <p className="sg-start">
              Бій за <b key={startIn}>{startIn}</b>
            </p>
          )}
          {TEAMS.map((team) => (
            <div key={team} className={`sg-squad ${team}`}>
              <h3>{NAME[team]}</h3>
              <div>
                {teams[team].map((id) => (
                  <span key={id}>
                    <img src={CREW(slotsById[id])} alt="" />
                    <em>{nm(id).replace("🤖 ", "")}</em>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {phase !== "intro" && phase !== "final" && (
        <>
          <header className="sg-top">
            <div className="sg-score blue">
              <b>{NAME.blue}</b>
              <span>
                шкода <strong key={shownScore.blue}>{shownScore.blue}</strong>
              </span>
            </div>
            <div className="sg-mid">
              <span className="sg-turn">
                Хід {turn.turn}/{turn.turns}
              </span>
              <Wind wind={wind} />
              {phase === "aim" ? <Ring msLeft={msLeft} totalMs={aimMs} /> : <span className="sg-ring-gap" />}
            </div>
            <div className="sg-score red">
              <b>{NAME.red}</b>
              <span>
                шкода <strong key={shownScore.red}>{shownScore.red}</strong>
              </span>
            </div>
          </header>
          {phase === "ready" && (
            <div className="sg-call" key={turn.turn}>
              <b>ХІД {turn.turn}</b>
              {SPECIAL[kind] && (
                <span>
                  {SPECIAL[kind].icon} {SPECIAL[kind].name}: {SPECIAL[kind].text.toLowerCase()}
                </span>
              )}
            </div>
          )}
          <footer className="sg-bottom">
            {roster("blue")}
            {roster("red")}
          </footer>
        </>
      )}
      {final && (
        <div className={`sg-final ${final.winner}`}>
          <Title small />
          <h3>{final.winner === "draw" ? "НІЧИЯ!" : `ПЕРЕМОГЛИ ${NAME[final.winner]}!`}</h3>
          <p>{reasonText}</p>
          <div className="sg-final-teams">
            {TEAMS.map((team) => (
              <div key={team} className={`sg-final-team ${team} ${final.winner === team ? "won" : ""}`}>
                <h4>
                  {final.winner === team && "👑 "}
                  {NAME[team]} <b>{shownScore[team]}</b>
                </h4>
                {[...teams[team]]
                  .sort((a, b) => final.stats[b].dealt - final.stats[a].dealt)
                  .map((id) => (
                    <div key={id} className="sg-final-row">
                      <img src={SPRITE(slotsById[id])} alt="" />
                      <span>{nm(id).replace("🤖 ", "")}</span>
                      <b>{final.stats[id].dealt}</b>
                      <em className={(results.loserIds || []).includes(id) ? "lost" : ""}>
                        {(results.loserIds || []).includes(id) ? "−1 ❤" : final.winner === OTHER[team] ? "врятований" : ""}
                      </em>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
