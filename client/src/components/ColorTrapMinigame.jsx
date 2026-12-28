import { useEffect, useMemo, useRef, useState } from "react";
import "./ColorTrapMinigame.css";
import gameClock from "../game/gameClock";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory } from "../game/victory";
import { Drips, FancyTitle, HowTo, Particles, StartPill } from "./mgFancy";
import { MINIGAME_MUSIC } from "../game/loudness";

/**
 * «Пастка кольору» (id: colorTrap) — a Stroop race in 3 rounds. Server-
 * authoritative (server/minigames/colorTrap.js): the cards, the points, the
 * combos and the bombs are decided on the server; the phone never learns which
 * card is a trap.
 *
 * Phone: the card (a colour's name written in another colour), the rule above
 * it, five colour buttons, the combo and the paint bomb. A word written in its
 * own colour is a trap: hands off for a moment and it counts.
 * TV: the round's rule, then the race of everybody's points, combos and bombs.
 *
 * Events in:  ct:go { rounds, modes, introEndsAt, serverNow, playMs, trapMs, base, miss, trapPenalty, bombEvery, splashMs, losers }
 *             ct:round { index, total, mode, announceAt, startAt, endAt, status, serverNow }
 *             ct:card { round, seq, card {rule,word,ink,bg,buttons}|null, total, roundPts, streak, mult, bombs, frozenUntil, splashUntil, serverNow, prev? }
 *             ct:board { round, players { id: {total,roundPts,streak,mult,bombs,splashUntil,frozenUntil} }, serverNow }
 *             ct:boom { from, to, until, serverNow, seq }
 *             ct:result { index, mode, players [{id,rank,pts,hits,misses,traps,best,thrown}], totals, nextAt }
 * Out:        minigameEvent ct:tap { round, seq, color } | ct:hold { round, seq } | ct:bomb | ct:hello
 */

// ---------------------------------------------------------------- sound hooks
// Everything plays on the TV only. Put a file in
// client/public/assets/minigames/color-trap/ and write its path here; null = silent.
const SOUND_DIR = "/assets/minigames/color-trap";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`, // loops under the whole minigame (no file yet = silent)
  intro: null,
  countdown: "/assets/sounds/beep.mp3",
  roundStart: null,
  boom: null, // a paint bomb hits somebody
  hurry: null,
  reveal: "/assets/sounds/notification.mp3",
  final: null, // null -> the game's victory sound
};
const VOLUME = { music: MINIGAME_MUSIC, intro: 0.6, countdown: 0.4, roundStart: 0.6, boom: 0.6, hurry: 0.5, reveal: 0.5, final: 0.6 };
void SOUND_DIR;

const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const LOSE_SOUNDS = [1, 2, 3, 4].map((n) => `/assets/sounds/lose/${n}.mp3`);
const TICK_MS = 100;
const FINAL_SCENE_MS = 11000;

const COLORS = ["red", "blue", "green", "yellow", "purple"];
const HEX = { red: "#e53935", blue: "#1e6fe5", green: "#2e9d3f", yellow: "#fdd835", purple: "#9c27b0" };
const NAMES = { red: "ЧЕРВОНИЙ", blue: "СИНІЙ", green: "ЗЕЛЕНИЙ", yellow: "ЖОВТИЙ", purple: "ФІОЛЕТОВИЙ" };
const SHORT = { red: "червоний", blue: "синій", green: "зелений", yellow: "жовтий", purple: "фіолетовий" };
const RULE = {
  ink: { icon: "🎨", label: "КОЛІР БУКВ" },
  word: { icon: "🔤", label: "СЛОВО" },
  bg: { icon: "🟪", label: "ФОН" },
};
const MODE = {
  ink: { name: "Колір букв", text: "Тисни колір, яким написане слово, а не те, що написано." },
  switch: { name: "Перемикач", text: "Над карткою правило: «КОЛІР БУКВ» — тисни колір букв, «СЛОВО» — тисни те, що написано. Міняється щокартки!" },
  chaos: { name: "Хаос", text: "Додається «ФОН» — колір самої картки. І кнопки щоразу міняються місцями!" },
};
const TRAP_TEXT = "Слово написане своїм кольором — це пастка: нічого не тисни!";
// what the rule badge means, in one line (the phone's announce screen and the intro)
const RULE_HOW = {
  ink: "дивись, ЯКИМ кольором написано",
  word: "читай, ЩО написано",
  bg: "дивись на колір самої картки",
};
const WHY_MS = 2600; // how long the phone explains a mistake

/** Under the card: why the last move was wrong (or right), else the trap reminder. */
function Why({ fx, now }) {
  const recent = fx && now - fx.at < WHY_MS ? fx : null;
  if (recent?.kind === "trap") {
    return (
      <p className="ct-why bad" key={`w${recent.key}`}>
        🚫 <b style={{ color: HEX[recent.word] }}>{NAMES[recent.word]}</b> було написано своїм кольором — це пастка, її не тиснуть
      </p>
    );
  }
  if (recent?.kind === "miss" && recent.answer) {
    return (
      <p className="ct-why bad" key={`w${recent.key}`}>
        ✗ Правило «{RULE[recent.rule]?.label || "КОЛІР БУКВ"}» — треба було <i className="ct-swatch" style={{ background: HEX[recent.answer] }} /> <b>{SHORT[recent.answer]}</b>
      </p>
    );
  }
  if (recent?.kind === "trapPass") {
    return (
      <p className="ct-why good" key={`w${recent.key}`}>
        ✓ Не повівся на пастку!
      </p>
    );
  }
  return <p className="ct-why hint">🚫 Слово своїм кольором? Руки геть!</p>;
}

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
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

/** A random card for the TV's demo (the same rules as the server's). */
function demoCard(mode, k) {
  const r = (n) => Math.floor(Math.random() * n);
  const trap = k % 5 === 4;
  const rule = mode === "ink" ? "ink" : mode === "switch" ? ["ink", "word"][r(2)] : ["ink", "word", "bg"][r(3)];
  const word = COLORS[r(5)];
  const others = COLORS.filter((c) => c !== word);
  const ink = trap ? word : others[r(4)];
  const bgs = COLORS.filter((c) => c !== ink && c !== word);
  return { rule, word: NAMES[word], ink, bg: mode === "chaos" ? bgs[r(bgs.length)] : null, trap };
}

// ---------------------------------------------------------------- pieces

function Title({ small }) {
  return (
    <FancyTitle prefix="ct" small={small} fx="paint" parts={[{ t: "Пастка", cls: "acc", colors: [HEX.red, HEX.yellow, HEX.green, HEX.blue, HEX.purple, HEX.red] }, { t: "кольору" }]} />
  );
}

function Stage() {
  return (
    <div className="ct-stage" aria-hidden="true">
      <Particles kind="splats" count={12} />
      <Drips />
      <span className="ct-fog f1" />
      <span className="ct-fog f2" />
      <span className="ct-vignette" />
    </div>
  );
}

function Ring({ msLeft, totalMs }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = totalMs ? Math.max(0, Math.min(1, msLeft / totalMs)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`ct-ring ${secs <= 5 && msLeft > 0 ? "hot" : ""}`}>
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
  if (n <= 0) return <p className="ct-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <div className="ct-lives">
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

/** The rule badge above a card. */
function RuleBadge({ rule }) {
  const r = RULE[rule] || RULE.ink;
  return (
    <span className={`ct-rule-badge r-${rule}`}>
      <i>{r.icon}</i> {r.label}
    </span>
  );
}

/** The card itself: the word in its ink, on its background (chaos). */
export function Card({ card, big = false, flash = null }) {
  if (!card) return <div className={`ct-card empty ${big ? "big" : ""}`} />;
  const len = String(card.word).length;
  return (
    <div className={`ct-card ${big ? "big" : ""} ${card.bg ? "has-bg" : ""} ${flash || ""}`} style={card.bg ? { background: HEX[card.bg] } : undefined}>
      <span className="ct-word" style={{ color: HEX[card.ink], "--len": len }}>
        {card.word}
      </span>
    </div>
  );
}

/** Paint splashes over the phone — they don't block the taps, they only hide. */
function Splash({ seed, until, now }) {
  const blobs = useMemo(() => {
    let s = Math.abs(Math.floor(seed)) % 2147483647 || 7;
    const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    return Array.from({ length: 7 }, (_, k) => ({
      k,
      x: 5 + rnd() * 80,
      y: 5 + rnd() * 80,
      r: 16 + rnd() * 18,
      c: HEX[COLORS[Math.floor(rnd() * 5)]],
      rot: rnd() * 360,
    }));
  }, [seed]);
  const left = until - now;
  if (left <= 0) return null;
  return (
    <div className={`ct-splash ${left < 700 ? "fading" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {blobs.map((b) => (
          <g key={b.k} transform={`translate(${b.x} ${b.y}) rotate(${b.rot})`}>
            <path
              d={`M0 ${-b.r} C${b.r * 0.7} ${-b.r} ${b.r} ${-b.r * 0.5} ${b.r * 0.9} 0 C${b.r * 1.2} ${b.r * 0.6} ${b.r * 0.3} ${b.r} 0 ${b.r * 0.85} C${-b.r * 0.8} ${b.r * 1.1} ${-b.r * 1.1} ${b.r * 0.2} ${-b.r * 0.8} ${-b.r * 0.3} C${-b.r * 0.6} ${-b.r * 0.9} ${-b.r * 0.3} ${-b.r} 0 ${-b.r}Z`}
              fill={b.c}
            />
            <circle cx={b.r * 1.1} cy={b.r * 0.9} r={b.r * 0.18} fill={b.c} />
            <circle cx={-b.r * 1.05} cy={-b.r * 0.6} r={b.r * 0.12} fill={b.c} />
          </g>
        ))}
      </svg>
      <b>🎨 Тебе заляпали!</b>
    </div>
  );
}

/** A rolling demo of a mode's cards (TV intro and round announcement). */
function DemoCards({ mode }) {
  const [k, setK] = useState(0);
  useEffect(() => {
    const id = gameClock.setInterval(() => setK((x) => x + 1), 1600);
    return () => gameClock.clearInterval(id);
  }, []);
  const card = useMemo(() => demoCard(mode, k), [mode, k]);
  return (
    <div className="ct-demo" key={k}>
      <RuleBadge rule={card.rule} />
      <Card card={card} big />
      <p className={`ct-demo-answer ${card.trap ? "trap" : ""}`}>
        {card.trap ? "🚫 Пастка — не тисни!" : `Тиснеш: ${SHORT[card.rule === "word" ? COLORS.find((c) => NAMES[c] === card.word) : card.rule === "bg" ? card.bg : card.ink]}`}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- component

export default function ColorTrapMinigame({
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
  const [mine, setMine] = useState(null); // the latest ct:card
  const [board, setBoard] = useState(null);
  const [booms, setBooms] = useState([]); // the latest paint bombs (TV ticker)
  const [result, setResult] = useState(null);
  const [fx, setFx] = useState(null); // { key, kind, delta, bomb } — the phone's feedback pop
  const [sentKey, setSentKey] = useState(null);
  const [, setTick] = useState(0);
  const offsetRef = useRef(0);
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
      "ct:go": (d) => {
        sync(d);
        setGo({ ...d, rounds: +d.rounds || 3, playMs: +d.playMs || 25000, trapMs: +d.trapMs || 1500 });
      },
      "ct:round": (d) => {
        sync(d);
        setRound(d);
      },
      "ct:card": (d) => {
        sync(d);
        setMine(d);
        if (d.prev) setFx({ key: `${d.round}:${d.seq}`, at: Number(d.serverNow) || 0, ...d.prev });
      },
      "ct:board": (d) => {
        sync(d);
        setBoard(d);
      },
      "ct:boom": (d) => {
        sync(d);
        setBooms((list) => [...list.filter((b) => b.seq !== d.seq), d].slice(-4));
        if (isDisplay) sound("boom");
      },
      "ct:result": (d) => {
        sync(d);
        setResult(d);
      },
    };
    Object.entries(handlers).forEach(([ev, fn]) => socket.on(ev, fn));
    return () => Object.entries(handlers).forEach(([ev, fn]) => socket.off(ev, fn));
  }, [socket, isDisplay]);

  const amContestant = contestantIds.includes(myPlayerId);

  useEffect(() => {
    if (!socket || !isActive || !isDisplay) return;
    socket.emit("minigameHello");
  }, [socket, isActive, isDisplay]);
  useEffect(() => {
    if (isDisplay || !isActive || !socket || !amContestant) return;
    socket.emit("minigameEvent", { name: "ct:hello", data: {} });
  }, [isDisplay, isActive, socket, amContestant]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => gameClock.clearInterval(id);
  }, []);

  const isFinal = !!results && results.minigameId === "colorTrap" && !!results.colorTrap;
  const now = gameClock.now() + offsetRef.current;
  const res = result && round && result.index === round.index ? result : null;
  const phase = isFinal ? "final" : !round ? "intro" : res ? "result" : now < round.startAt ? "announce" : "live";
  const countdown = phase === "announce" ? Math.max(1, Math.ceil((round.startAt - now) / 1000)) : null;
  const msLeft = round ? Math.max(0, round.endAt - now) : 0;
  const playMs = round ? round.endAt - round.startAt : go?.playMs || 25000;
  const mode = round?.mode || "ink";

  // ---- the phone: hands off a card long enough -> tell the server (it decides whether it was a trap)
  const cardKey = mine?.card ? `${mine.round}:${mine.seq}` : null;
  useEffect(() => {
    if (isDisplay || !socket || !cardKey || !mine?.card) return undefined;
    const frozenLeft = Math.max(0, Number(mine.frozenUntil) - (gameClock.now() + offsetRef.current));
    const wait = Math.max(go?.trapMs || 1500, frozenLeft) + 120;
    const { round: r, seq } = mine;
    const t = gameClock.setTimeout(() => socket.emit("minigameEvent", { name: "ct:hold", data: { round: r, seq } }), wait);
    return () => gameClock.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey, isDisplay, socket]);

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
  const totals = (isFinal ? results.colorTrap.totals : res?.totals) || Object.fromEntries(Object.entries(board?.players || {}).map(([id, p]) => [id, p.total]));
  const cls = `ct-root ${isDisplay ? "ct-display" : "ct-mobile"} phase-${phase} mode-${mode}`;

  const tap = (color) => {
    if (!mine?.card || !socket || sentKey === cardKey) return;
    if (now < Number(mine.frozenUntil)) return;
    setSentKey(cardKey);
    try {
      navigator.vibrate?.(15);
    } catch {
      /* no vibration */
    }
    socket.emit("minigameEvent", { name: "ct:tap", data: { round: mine.round, seq: mine.seq, color } });
  };
  const throwBomb = () => {
    if (!socket || !(mine?.bombs > 0)) return;
    try {
      navigator.vibrate?.([30, 40, 30]);
    } catch {
      /* no vibration */
    }
    socket.emit("minigameEvent", { name: "ct:bomb", data: {} });
  };

  // ================================================================== final
  if (isFinal) {
    const t = results.colorTrap;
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
            <p className="ct-muted">Дивись результати на головному екрані!</p>
          </section>
        );
      }
      const st = statusOf(myPlayerId);
      return (
        <section className={`${cls} st-${st}`}>
          <Stage />
          <Title small />
          <p className="ct-score">
            <b>{t.totals[myPlayerId] || 0}</b> балів
          </p>
          <p className="ct-place">
            {placeOf(myPlayerId)} місце з {t.ranked.length} · найдовше комбо {t.best?.[myPlayerId] || 0}
          </p>
          <p className={`ct-status ${st}`}>{STATUS[st]}</p>
          {st === "lost" && (
            <>
              <p className="ct-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
        </section>
      );
    }
    return (
      <section className={`${cls} ct-final`}>
        <Stage />
        <Title small />
        <p className="ct-final-sub">Підсумки трьох раундів</p>
        <div className="ct-final-board">
          {t.ranked.map((id, k) => {
            const st = statusOf(id);
            return (
              <div key={id} className={`ct-final-row st-${st}`} style={{ "--k": k }}>
                <span className="pl">{placeOf(id)}</span>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">
                  {st === "win" && "👑 "}
                  {nm(id)}
                </span>
                <span className="cr">🔥 {t.best?.[id] || 0}</span>
                <span className="pts">{t.totals[id] || 0}</span>
                <span className={`chip ${st}`}>
                  {STATUS[st]}
                  {st === "lost" ? " −1 ❤" : ""}
                </span>
              </div>
            );
          })}
        </div>
        {note && <p className={`ct-note ${t.tie ? "tie" : ""}`}>{note}</p>}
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
          <p className="ct-muted">Дивись на головний екран!</p>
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
            className="ct-howto"
            accent="#ff5fd2"
            goal={{ icon: "🎨", text: "Тисни те, що каже правило над карткою" }}
            facts={[
              { icon: "🔁", text: `${n} ${plural(n, "раунд", "раунди", "раундів")}` },
              { icon: "⏱", text: `${Math.round(playMs / 1000)} с` },
              { icon: "🔥", text: "комбо до ×4" },
            ]}
            steps={[
              { icon: "1", title: "Колір букв", text: "СИНІЙ написано червоним — тисни червоний" },
              { icon: "2", title: "Перемикач", text: "Над карткою то «КОЛІР БУКВ», то «СЛОВО» — дивись щоразу" },
              { icon: "3", title: "Хаос", text: "Додається «ФОН», а кнопки міняються місцями" },
              { icon: "🚫", title: "Пастка: слово своїм кольором", text: "ЧЕРВОНИЙ червоним — нічого не тисни, просто чекай", tone: "trap" },
              { icon: "💣", title: `${go?.bombEvery || 5} поспіль — бомба фарбою`, text: "Заляпує телефон лідера", tone: "good" },
            ]}
          />
        </section>
      );
    }
    if (phase === "announce") {
      return (
        <section className={`${cls} ct-phone-announce`}>
          <Stage />
          <span className="ct-round-pill">
            Раунд {round.index + 1}/{round.total}
          </span>
          <p className="ct-mode-name">{MODE[mode].name}</p>
          <HowTo
            className="ct-howto"
            accent="#ff5fd2"
            steps={[
              mode === "ink"
                ? { icon: "🎨", title: "Тисни колір букв", text: "Не те, що написано, а яким кольором" }
                : mode === "switch"
                  ? { icon: "🔀", title: "Правило над карткою міняється", text: `«КОЛІР БУКВ» — ${RULE_HOW.ink}; «СЛОВО» — ${RULE_HOW.word}` }
                  : { icon: "🌀", title: "Три правила й кнопки навмання", text: `«ФОН» — ${RULE_HOW.bg}` },
              { icon: "🚫", title: "Слово своїм кольором — пастка", text: "Нічого не тисни, хоч би що казало правило", tone: "trap" },
            ]}
          />
          <div className="ct-countdown phone" key={countdown}>
            {countdown}
          </div>
        </section>
      );
    }
    if (phase === "result") {
      const me = res.players.find((p) => p.id === myPlayerId);
      return (
        <section className={cls}>
          <Stage />
          <Title small />
          <span className="ct-round-pill">
            Раунд {res.index + 1}/{res.total} · {MODE[res.mode].name}
          </span>
          <div className={`ct-phone-result ${me?.pts > 0 ? "good" : "bad"}`}>
            <b>
              {signed(me?.pts || 0)} балів · {me?.rank} місце
            </b>
            <span>
              ✓ {me?.hits || 0} · ✗ {me?.misses || 0} · 🚫 пасток {me?.traps || 0} · 🔥 комбо {me?.best || 0}
            </span>
            <em>Усього: {res.totals?.[myPlayerId] || 0} балів</em>
          </div>
        </section>
      );
    }
    // live
    const card = mine?.round === round.index ? mine.card : null;
    const frozen = mine && now < Number(mine.frozenUntil);
    const waiting = sentKey === cardKey;
    const pop = fx && fx.key && mine && `${mine.round}:${mine.seq}` === fx.key ? fx : null;
    const flash = pop ? (pop.ok ? "ok" : "bad") : null;
    return (
      <section className={`${cls} ct-phone-play ${frozen ? "frozen" : ""}`}>
        <Stage />
        <div className="ct-phone-top">
          <div className="ct-me">
            <b>{mine?.total ?? 0}</b>
            <span className={`ct-mult m${mine?.mult || 1}`}>{(mine?.mult || 1) > 1 ? `🔥 ×${mine.mult}` : `комбо ${mine?.streak || 0}`}</span>
          </div>
          <span className="ct-round-pill small">
            {round.index + 1}/{round.total} · {MODE[mode].name}
          </span>
          <Ring msLeft={msLeft} totalMs={playMs} />
        </div>
        <div className="ct-play-area">
          {card && <RuleBadge rule={card.rule} />}
          <Card card={card} flash={flash} key={cardKey || "none"} />
          <Why fx={fx} now={now} />
          {pop && (
            <span className={`ct-pop k-${pop.kind}`} key={`pop-${pop.key}`}>
              {pop.kind === "trapPass" ? "Не повівся! " : pop.kind === "trap" ? "Пастка! " : ""}
              {signed(pop.delta)}
              {pop.bomb ? " · 💣" : ""}
            </span>
          )}
          <div className={`ct-buttons ${mode === "chaos" ? "chaos" : ""}`}>
            {(card?.buttons || COLORS).map((c) => (
              <button key={c} type="button" className={`ct-btn c-${c}`} style={{ background: HEX[c] }} disabled={!card || frozen || waiting} onClick={() => tap(c)}>
                {SHORT[c]}
              </button>
            ))}
          </div>
          {frozen && (
            <div className="ct-freeze">
              <b>{pop?.kind === "trap" ? "🚫 Пастка" : "❄ Не той колір"}</b>
            </div>
          )}
          {mine && <Splash seed={Number(mine.splashUntil) || 1} until={Number(mine.splashUntil) || 0} now={now} />}
        </div>
        <button type="button" className="ct-bomb" disabled={!(mine?.bombs > 0)} onClick={throwBomb}>
          {mine?.bombs > 0 ? `💣 Фарбою в лідера ×${mine.bombs}` : `💣 Бомба за ${go?.bombEvery || 5} правильних поспіль`}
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
      <section className={`${cls} ct-intro mgf-intro`}>
        <Stage />
        <Title />
        <p className="ct-tagline">Тисни колір, а не слово!</p>
        <div className="ct-intro-body">
          <DemoCards mode="ink" />
          <div className="ct-rules">
            <div className="ct-rule">
              <b>🎨</b>
              <span>
                <strong>
                  {n} {plural(n, "раунд", "раунди", "раундів")}, кожен підступніший:
                </strong>{" "}
                колір букв → перемикач правил → хаос.
              </span>
            </div>
            <div className="ct-rule">
              <b>🚫</b>
              <span>
                <strong>Пастка:</strong> слово своїм кольором (ЧЕРВОНИЙ червоним) — нічого не тисни, хоч би що казало правило!
              </span>
            </div>
            <div className="ct-rule">
              <b>🔥</b>
              <span>
                <strong>Комбо ×2 ×3 ×4</strong> за правильні поспіль. Помилка — мінус бали й заморозка.
              </span>
            </div>
            <div className="ct-rule">
              <b>💣</b>
              <span>
                <strong>Фарбова бомба</strong> за {go?.bombEvery || 5} поспіль: заляпує телефон лідера.
              </span>
            </div>
            <div className="ct-rule">
              <b>💀</b>
              <span>
                <strong>Найменше балів — мінус життя</strong> ({losers === 1 ? "1 гравець" : `${losers} гравці`}).
              </span>
            </div>
          </div>
        </div>
        <StartPill prefix="ct" secs={secs} />
      </section>
    );
  }

  if (phase === "announce") {
    return (
      <section className={`${cls} ct-announce`}>
        <Stage />
        <div className="ct-tv-top">
          <Title small />
          <span className="ct-round-pill">
            Раунд {round.index + 1}/{round.total}
          </span>
        </div>
        <p className="ct-mode-name big">{MODE[mode].name}</p>
        <div className="ct-intro-body">
          <DemoCards mode={mode} />
          <div className="ct-rules">
            <div className="ct-rule">
              <b>{mode === "ink" ? "🎨" : mode === "switch" ? "🔀" : "🌪"}</b>
              <span>{MODE[mode].text}</span>
            </div>
            <div className="ct-rule">
              <b>🚫</b>
              <span>{TRAP_TEXT}</span>
            </div>
          </div>
        </div>
        <div className="ct-countdown" key={countdown}>
          {countdown}
        </div>
      </section>
    );
  }

  const rows = res
    ? res.players
    : [...contestantIds]
        .map((id) => ({ id, ...(board?.players?.[id] || { total: 0, roundPts: 0, streak: 0, mult: 1, bombs: 0 }) }))
        .sort((a, b) => (b.total || 0) - (a.total || 0) || nm(a.id).localeCompare(nm(b.id)));
  const top = Math.max(1, ...rows.map((r) => (res ? totals[r.id] || 0 : r.total || 0)));
  const recentBooms = booms.filter((b) => b.serverNow + 6000 > now);
  return (
    <section className={`${cls} ct-play`}>
      <Stage />
      <div className="ct-tv-top">
        <Title small />
        <span className="ct-round-pill">
          Раунд {round.index + 1}/{round.total} · {MODE[mode].name}
        </span>
        {phase === "live" ? <Ring msLeft={msLeft} totalMs={playMs} /> : <span className="ct-ring-spacer" />}
      </div>
      {res && <p className="ct-result-title">Раунд {res.index + 1}: хто скільки набрав</p>}
      <div className="ct-race">
        {rows.map((r, k) => {
          const total = res ? totals[r.id] || 0 : r.total || 0;
          const splashed = !res && Number(r.splashUntil) > now;
          const frozen = !res && Number(r.frozenUntil) > now;
          return (
            <div key={r.id} className={`ct-lane ${splashed ? "splashed" : ""} ${frozen ? "frozen" : ""}`} style={{ "--k": k }}>
              <img src={SPRITE(slotsById[r.id])} alt="" />
              <span className="nm">{nm(r.id)}</span>
              <div className="track">
                <span className="fill" style={{ width: `${Math.max(2, (Math.max(0, total) / top) * 100)}%` }} />
              </div>
              {res ? (
                <span className="stats">
                  {signed(r.pts)} · ✓{r.hits} ✗{r.misses} 🚫{r.traps} 🔥{r.best}
                </span>
              ) : (
                <span className="stats">
                  {r.mult > 1 && <i className={`ct-mult m${r.mult}`}>🔥×{r.mult}</i>}
                  {r.bombs > 0 && <i>{"💣".repeat(r.bombs)}</i>}
                  {splashed && <i>🎨</i>}
                  {frozen && <i>❄</i>}
                </span>
              )}
              <b className="pts">{total}</b>
            </div>
          );
        })}
      </div>
      <div className="ct-ticker">
        {!res &&
          recentBooms.map((b) => (
            <span key={b.seq} className="ct-boom">
              💥 Фарбова бомба: {nm(b.from)} ➜ 🎨 {nm(b.to)}
            </span>
          ))}
      </div>
    </section>
  );
}
