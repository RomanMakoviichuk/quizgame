import { useEffect, useRef, useState } from "react";
import "./TranslateMinigame.css";
import gameClock from "../game/gameClock";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory } from "../game/victory";
import { FancyTitle, HowTo, Particles, Scanlines, StartPill } from "./mgFancy";
import { MINIGAME_MUSIC } from "../game/loudness";

/**
 * «Translate or Die» (id: translate) — 3 rounds of English -> Ukrainian at
 * your own pace, each round harder (easy -> medium -> hard). Server-authoritative (server/minigames/translate.js): the
 * phone gets the word and 4 options, never the answer.
 *
 * Phone: the word, 4 translations (one right, three traps: false friends,
 * look-alikes), «Пропустити». +1 for a right one, +2 from a streak of 5 on, −1
 * for a wrong one; a skip is 0 but the next word waits a second.
 * TV: the rules, 3-2-1, then the race of everybody's points and streaks.
 *
 * Events in:  tr:go { phase (intro|live|break|countdown|done), introEndsAt, startAt, endAt, nextAt, serverNow, playMs, round, rounds, levels,
 *                     level, levelName, roundPts, streakAt, streakPoints, skipMs, losers }
 *             tr:card { seq, card {en, options[4], level}|null, pts, streak, worth, pausedUntil, serverNow, prev? }
 *             tr:board { players { id: {pts, streak, right, wrong, skipped} }, last {id, kind, delta, streak, seq}, serverNow }
 * Out:        minigameEvent tr:pick { seq, option } | tr:skip { seq } | tr:hello
 */

// ---------------------------------------------------------------- sound hooks
// Everything plays on the TV only. Put a file in
// client/public/assets/minigames/translate-or-die/ and write its path here; null = silent.
const SOUND_DIR = "/assets/minigames/translate-or-die";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`, // loops under the whole minigame (no file yet = silent)
  intro: null,
  countdown: "/assets/sounds/beep.mp3",
  start: null,
  hurry: null, // the last 5 seconds
  time: "/assets/sounds/notification.mp3", // «Час!»
  final: null, // null -> the game's victory sound
};
const VOLUME = { music: MINIGAME_MUSIC, intro: 0.6, countdown: 0.4, start: 0.6, hurry: 0.5, time: 0.5, final: 0.6 };
void SOUND_DIR;

const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const LOSE_SOUNDS = [1, 2, 3, 4].map((n) => `/assets/sounds/lose/${n}.mp3`);
const TICK_MS = 100;
const FINAL_SCENE_MS = 11000;
const LEVEL = {
  easy: { name: "Легкий", icon: "🟢", text: "Прості слова: кіт, вода, школа." },
  medium: { name: "Середній", icon: "🟡", text: "Підступні слова й «фальшиві друзі»: magazine — це не магазин!" },
  hard: { name: "Важкий", icon: "🔴", text: "Фразові дієслова та ідіоми: give up, piece of cake…" },
};
// the TV intro's rolling examples
const DEMO = [
  { en: "magazine", options: ["магазин", "журнал", "газета", "книгарня"], answer: 1, trap: 0 },
  { en: "piece of cake", options: ["дуже складно", "дуже смачно", "дуже легко", "дуже дорого"], answer: 2, trap: 1 },
  { en: "data", options: ["дата", "дача", "дошка", "дані"], answer: 3, trap: 0 },
  { en: "hungry", options: ["голодний", "угорський", "злий", "ситий"], answer: 0, trap: 1 },
];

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
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  return b >= 2 && b <= 4 ? few : many;
}
const pointsWord = (n) => plural(n, "бал", "бали", "балів");

// ---------------------------------------------------------------- pieces

function Title({ small }) {
  return (
    <FancyTitle prefix="tr" small={small} fx="glitch" parts={[{ t: "Translate" }, { t: "or", cls: "or" }, { t: "Die", cls: "acc" }]} />
  );
}

function Stage() {
  return (
    <div className="tr-stage" aria-hidden="true">
      <Particles kind="letters" count={26} />
      <Scanlines />
      <span className="tr-fog f1" />
      <span className="tr-fog f2" />
      <span className="tr-letters">
        {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((c, k) => (
          <i key={c} style={{ "--k": k }}>
            {c}
          </i>
        ))}
      </span>
      <span className="tr-vignette" />
    </div>
  );
}

function Ring({ msLeft, totalMs }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = totalMs ? Math.max(0, Math.min(1, msLeft / totalMs)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`tr-ring ${secs <= 5 && msLeft > 0 ? "hot" : ""}`}>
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
  if (n <= 0) return <p className="tr-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <div className="tr-lives">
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

/** The English word on a tag, as big as it fits. */
function WordCard({ en, level, big = false, flash = null }) {
  const len = String(en || "").length;
  return (
    <div className={`tr-card ${big ? "big" : ""} ${flash || ""}`}>
      {level && <span className={`tr-level l-${level}`}>{LEVEL[level]?.icon} {LEVEL[level]?.name}</span>}
      <span className="tr-word" style={{ "--len": Math.max(4, len) }}>
        {en}
      </span>
    </div>
  );
}

/** The streak meter: 5 dots, then a burning ×2. */
function Streak({ streak = 0, at = 5, points = 2 }) {
  if (streak >= at) return <span className="tr-streak hot">🔥 {streak} поспіль · +{points} за слово</span>;
  return (
    <span className="tr-streak">
      {Array.from({ length: at }, (_, k) => (
        <i key={k} className={k < streak ? "on" : ""} />
      ))}
    </span>
  );
}

/** The TV intro: a word, its options, the trap crossed out, the right one lit. */
function Demo() {
  const [k, setK] = useState(0);
  useEffect(() => {
    const id = gameClock.setInterval(() => setK((x) => x + 1), 2600);
    return () => gameClock.clearInterval(id);
  }, []);
  const d = DEMO[k % DEMO.length];
  return (
    <div className="tr-demo" key={k}>
      <WordCard en={d.en} big />
      <ol className="tr-demo-options">
        {d.options.map((o, i) => (
          <li key={o} className={i === d.answer ? "right" : i === d.trap ? "trap" : ""}>
            {o}
            {i === d.trap && <small>пастка!</small>}
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------- component

export default function TranslateMinigame({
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
  const [mine, setMine] = useState(null); // the latest tr:card
  const [board, setBoard] = useState(null);
  const [fx, setFx] = useState(null); // { key, kind, delta, en, right } — the phone's feedback line
  const [sentSeq, setSentSeq] = useState(null);
  const [lastEvents, setLastEvents] = useState([]); // TV ticker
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
      "tr:go": (d) => {
        sync(d);
        setGo((was) => {
          if (d.phase === "live" && was?.phase !== "live") {
            setSentSeq(null); // a new round starts its words from 0 again
            setFx(null);
          }
          return { ...d, playMs: +d.playMs || 30000, round: +d.round || 0, rounds: +d.rounds || 1, streakAt: +d.streakAt || 5, streakPoints: +d.streakPoints || 2 };
        });
      },
      "tr:card": (d) => {
        sync(d);
        setMine(d);
        if (d.prev) setFx({ key: d.seq, at: Number(d.serverNow), ...d.prev });
      },
      "tr:board": (d) => {
        sync(d);
        setBoard(d);
        const l = d.last;
        if (l && (l.kind === "wrong" || (l.kind === "right" && l.streak >= 5 && l.streak % 5 === 0))) {
          setLastEvents((list) => [...list.filter((e) => e.seq !== l.seq), { ...l, at: Number(d.serverNow) }].slice(-3));
        }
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
    socket.emit("minigameEvent", { name: "tr:hello", data: {} });
  }, [isDisplay, isActive, socket, amContestant]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => gameClock.clearInterval(id);
  }, []);

  const isFinal = !!results && results.minigameId === "translate" && !!results.translate;
  const now = gameClock.now() + offsetRef.current;
  const roundNo = go?.round || 0;
  const rounds = go?.rounds || 3;
  const lastRound = roundNo >= rounds - 1;
  const timeUp = go?.phase === "live" && now >= go.endAt;
  const phase = isFinal
    ? "final"
    : !go || now < go.introEndsAt
      ? "intro"
      : go.phase === "done" || (timeUp && lastRound)
        ? "done"
        : go.phase === "break" || timeUp
          ? "break"
          : go.phase === "live"
            ? "live"
            : "countdown";
  const countdown = phase === "countdown" ? Math.max(1, Math.ceil((go.startAt - now) / 1000)) : null;
  const msLeft = go ? Math.max(0, go.endAt - now) : 0;
  const playMs = go?.playMs || 30000;
  const level = (phase === "live" && mine?.card?.level) || go?.level || "easy";
  const nextLevel = go?.levels?.[roundNo + 1] || null;
  // the round's points: from the server at the break, else from the board
  const roundPtsOf = (id) => Number(go?.roundPts?.[id] ?? board?.players?.[id]?.roundPts ?? 0);

  // a sound plays once per key; the round number keeps the rounds apart
  const sKey = !isDisplay
    ? null
    : phase === "intro" && go
      ? "intro"
      : phase === "countdown" && countdown <= 3
        ? `c${countdown}.${roundNo}`
        : phase === "live"
          ? msLeft <= 5000 && msLeft > 0
            ? `hurry.${roundNo}`
            : `start.${roundNo}`
          : phase === "done" || phase === "break"
            ? `time.${roundNo}`
            : phase === "final"
              ? "final"
              : null;
  useEffect(() => {
    if (!sKey || soundRef.current[sKey]) return;
    soundRef.current[sKey] = true;
    if (sKey === "intro") sound("intro");
    else if (sKey.startsWith("c")) sound("countdown");
    else if (sKey.startsWith("hurry")) sound("hurry");
    else if (sKey.startsWith("start")) sound("start");
    else if (sKey.startsWith("time")) sound("time");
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
  const cls = `tr-root ${isDisplay ? "tr-display" : "tr-mobile"} phase-${phase} level-${level}`;

  const send = (name, data) => {
    if (!mine?.card || !socket || sentSeq === mine.seq) return;
    if (now < Number(mine.pausedUntil)) return;
    setSentSeq(mine.seq);
    try {
      navigator.vibrate?.(15);
    } catch {
      /* no vibration */
    }
    socket.emit("minigameEvent", { name, data: { seq: mine.seq, ...data } });
  };

  // ================================================================== final
  if (isFinal) {
    const t = results.translate;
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
            <p className="tr-muted">Дивись результати на головному екрані!</p>
          </section>
        );
      }
      const st = statusOf(myPlayerId);
      const pts = t.totals[myPlayerId] || 0;
      return (
        <section className={`${cls} st-${st}`}>
          <Stage />
          <Title small />
          <p className="tr-score">
            <b>{pts}</b> {pointsWord(pts)}
          </p>
          <p className="tr-place">
            {placeOf(myPlayerId)} місце з {t.ranked.length} · ✓ {t.right?.[myPlayerId] || 0} · ✗ {t.wrong?.[myPlayerId] || 0} · 🔥 {t.best?.[myPlayerId] || 0}
          </p>
          <p className={`tr-status ${st}`}>{STATUS[st]}</p>
          {st === "lost" && (
            <>
              <p className="tr-life">−1 ❤</p>
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
        </section>
      );
    }
    return (
      <section className={`${cls} tr-final`}>
        <Stage />
        <Title small />
        <p className="tr-final-sub">Підсумки трьох раундів · 🟢 → 🟡 → 🔴</p>
        <div className="tr-final-board">
          {t.ranked.map((id, k) => {
            const st = statusOf(id);
            return (
              <div key={id} className={`tr-final-row st-${st}`} style={{ "--k": k }}>
                <span className="pl">{placeOf(id)}</span>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">
                  {st === "win" && "👑 "}
                  {nm(id)}
                </span>
                <span className="cr">
                  ✓{t.right?.[id] || 0} ✗{t.wrong?.[id] || 0} 🔥{t.best?.[id] || 0}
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
        {note && <p className={`tr-note ${t.tie ? "tie" : ""}`}>{note}</p>}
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
          <p className="tr-muted">Дивись на головний екран!</p>
        </section>
      );
    }
    if (phase === "countdown" && roundNo > 0) {
      const lv = LEVEL[go?.level] || LEVEL.easy;
      return (
        <section className={`${cls} tr-announce`}>
          <Stage />
          <span className="tr-round-pill">
            Раунд {roundNo + 1}/{rounds}
          </span>
          <p className={`tr-level-big l-${go?.level}`}>
            {lv.icon} {lv.name}
          </p>
          <p className="tr-level-text">{lv.text}</p>
          <div className="tr-countdown phone" key={countdown}>
            {countdown}
          </div>
        </section>
      );
    }
    if (phase === "break") {
      const rp = roundPtsOf(myPlayerId);
      const nx = LEVEL[nextLevel];
      return (
        <section className={`${cls} tr-break`}>
          <Stage />
          <span className="tr-round-pill">
            Раунд {roundNo + 1}/{rounds} завершено
          </span>
          <p className="tr-score">
            <b>{signed(rp)}</b> {pointsWord(rp)} за раунд
          </p>
          <p className="tr-muted">Усього: {board?.players?.[myPlayerId]?.pts ?? mine?.pts ?? 0}</p>
          {nx && (
            <p className={`tr-next l-${nextLevel}`}>
              Далі {nx.icon} <b>{nx.name}</b>: {nx.text}
            </p>
          )}
        </section>
      );
    }
    if (phase === "intro" || phase === "countdown") {
      return (
        <section className={cls}>
          <Stage />
          <Title />
          <HowTo
            className="tr-howto"
            accent="#ff4a4a"
            goal={{ icon: "🇬🇧", text: "Обери правильний переклад українською" }}
            facts={[
              { icon: "🔁", text: `${rounds} раунди` },
              { icon: "⏱", text: `${Math.round(playMs / 1000)} с кожен` },
              { icon: "📈", text: "щораз важче" },
            ]}
            steps={[
              { icon: "+1", title: "Правильно — +1", text: `${go?.streakAt || 5} поспіль — і далі по +${go?.streakPoints || 2} за слово`, tone: "good" },
              { icon: "☠️", title: "Помилка — −1", text: "Серед варіантів пастки: magazine — це не «магазин»", tone: "trap" },
              { icon: "⏭", title: "Не знаєш — пропусти", text: "0 балів, але секунда паузи" },
              { icon: "📈", title: "🟢 Легкий → 🟡 Середній → 🔴 Важкий", text: "Прості слова, потім «фальшиві друзі», потім ідіоми" },
            ]}
          />
          {phase === "countdown" && (
            <div className="tr-countdown phone" key={countdown}>
              {countdown}
            </div>
          )}
        </section>
      );
    }
    if (phase === "done") {
      return (
        <section className={cls}>
          <Stage />
          <p className="tr-time">ЧАС!</p>
          <p className="tr-score">
            <b>{mine?.pts ?? 0}</b> {pointsWord(mine?.pts ?? 0)}
          </p>
          <p className="tr-muted">Результати — на головному екрані</p>
        </section>
      );
    }
    // live
    const card = mine?.card;
    const paused = mine && now < Number(mine.pausedUntil);
    const waiting = mine && sentSeq === mine.seq;
    const pop = fx && mine && fx.key === mine.seq && now - fx.at < 1800 ? fx : null;
    const flash = pop ? (pop.kind === "right" ? "ok" : pop.kind === "wrong" ? "bad" : "skip") : null;
    return (
      <section className={`${cls} tr-phone-play`}>
        <Stage />
        <div className="tr-phone-top">
          <div className="tr-me">
            <b>{mine?.pts ?? 0}</b>
            <Streak streak={mine?.streak || 0} at={go?.streakAt} points={go?.streakPoints} />
          </div>
          <Ring msLeft={msLeft} totalMs={playMs} />
        </div>
        <div className="tr-play-area">
          <WordCard en={card?.en || "…"} level={card?.level} flash={flash} key={`w${mine?.seq}`} />
          <p className={`tr-feedback ${pop ? `k-${pop.kind}` : ""}`} key={`f${pop?.key ?? "none"}`}>
            {pop?.kind === "right" && `✓ ${signed(pop.delta)}`}
            {pop?.kind === "wrong" && (
              <>
                ✗ −1 · <i>{pop.en}</i> = <b>{pop.right}</b>
              </>
            )}
            {pop?.kind === "skip" && (
              <>
                ⏭ <i>{pop.en}</i> = <b>{pop.right}</b>
              </>
            )}
          </p>
          <div className="tr-options">
            {(card?.options || ["", "", "", ""]).map((o, i) => (
              <button key={`${mine?.seq}-${i}`} type="button" className="tr-option" disabled={!card || paused || waiting} onClick={() => send("tr:pick", { option: i })}>
                <span className="tr-letter">{"ABCD"[i]}</span>
                <span className="tr-option-text">{o}</span>
              </button>
            ))}
          </div>
          {paused && (
            <div className="tr-pause">
              <b>⏳ Пауза</b>
            </div>
          )}
        </div>
        <button type="button" className="tr-skip" disabled={!card || paused || waiting} onClick={() => send("tr:skip", {})}>
          ⏭ Пропустити · 0 балів
        </button>
      </section>
    );
  }

  // ================================================================== TV
  if (phase === "intro" || (phase === "countdown" && roundNo === 0)) {
    const secs = go ? Math.max(0, Math.ceil((go.introEndsAt - now) / 1000)) : null;
    const losers = go?.losers || 3;
    return (
      <section className={`${cls} tr-intro mgf-intro`}>
        <Stage />
        <Title />
        <p className="tr-tagline">Перекладай — або помри!</p>
        <div className="tr-intro-body">
          <Demo />
          <div className="tr-rules">
            <div className="tr-rule">
              <b>⏱</b>
              <span>
                <strong>
                  {rounds} раунди по {Math.round(playMs / 1000)} секунд.
                </strong>{" "}
                Англійське слово — обери правильний переклад з чотирьох.
              </span>
            </div>
            <div className="tr-rule">
              <b>☠️</b>
              <span>
                <strong>+1 за правильний, −1 за помилку.</strong> Серед варіантів пастки: навгад тикати — у мінус.
              </span>
            </div>
            <div className="tr-rule">
              <b>🔥</b>
              <span>
                <strong>{go?.streakAt || 5} поспіль</strong> — далі кожне слово +{go?.streakPoints || 2}. Не знаєш — ⏭ пропусти (секунда паузи).
              </span>
            </div>
            <div className="tr-rule">
              <b>📈</b>
              <span>
                <strong>Кожен раунд важчий:</strong> 🟢 прості слова → 🟡 «фальшиві друзі» → 🔴 ідіоми.
              </span>
            </div>
            <div className="tr-rule">
              <b>💀</b>
              <span>
                <strong>Найменше балів — мінус життя</strong> ({losers === 1 ? "1 гравець" : `${losers} гравці`}).
              </span>
            </div>
          </div>
        </div>
        {phase === "countdown" ? (
          <div className="tr-countdown over" key={countdown}>
            {countdown}
          </div>
        ) : (
          <StartPill prefix="tr" secs={secs} />
        )}
      </section>
    );
  }

  const rows = [...contestantIds]
    .map((id) => ({ id, ...(board?.players?.[id] || { pts: 0, streak: 0, right: 0, wrong: 0 }) }))
    .sort((a, b) => (b.pts || 0) - (a.pts || 0) || (a.wrong || 0) - (b.wrong || 0) || nm(a.id).localeCompare(nm(b.id)));
  const top = Math.max(1, ...rows.map((r) => r.pts || 0));
  const last = board?.last && Number(board.serverNow) + 900 > now ? board.last : null;
  const ticker = lastEvents.filter((e) => e.at + 4000 > now);
  return (
    <section className={`${cls} tr-play`}>
      <Stage />
      <div className="tr-tv-top">
        <Title small />
        <span className={`tr-level big l-${go?.level || "easy"}`}>
          Раунд {roundNo + 1}/{rounds} · {LEVEL[go?.level]?.icon} {LEVEL[go?.level]?.name || "Легкий"}
        </span>
        {phase === "live" ? <Ring msLeft={msLeft} totalMs={playMs} /> : <span className="tr-ring-spacer" />}
      </div>
      <div className="tr-race">
        {rows.map((r, k) => {
          const flash = last && last.id === r.id ? `f-${last.kind}` : "";
          return (
            <div key={r.id} className={`tr-lane ${flash} ${(r.streak || 0) >= (go?.streakAt || 5) ? "burning" : ""}`} style={{ "--k": k }}>
              <img src={SPRITE(slotsById[r.id])} alt="" />
              <span className="nm">{nm(r.id)}</span>
              <div className="track">
                <span className="fill" style={{ width: `${Math.max(2, (Math.max(0, r.pts || 0) / top) * 100)}%` }} />
              </div>
              <span className="stats">
                ✓{r.right || 0} ✗{r.wrong || 0}
                {(r.streak || 0) >= 3 && <i className="fire">🔥{r.streak}</i>}
              </span>
              {phase === "break" && <i className={`rp ${roundPtsOf(r.id) < 0 ? "neg" : ""}`}>{signed(roundPtsOf(r.id))}</i>}
              <b className="pts">{r.pts || 0}</b>
            </div>
          );
        })}
      </div>
      <div className="tr-ticker">
        {ticker.map((e) => (
          <span key={e.seq} className={`tr-event k-${e.kind}`}>
            {e.kind === "wrong" ? `☠️ Пастка! ${nm(e.id)} −1` : `🔥 ${nm(e.id)}: ${e.streak} поспіль!`}
          </span>
        ))}
      </div>
      {phase === "done" && <p className="tr-time over">ЧАС!</p>}
      {phase === "break" && (
        <div className="tr-break-banner">
          <b>Раунд {roundNo + 1} завершено!</b>
          {nextLevel && (
            <span>
              Далі {LEVEL[nextLevel]?.icon} {LEVEL[nextLevel]?.name}: {LEVEL[nextLevel]?.text}
            </span>
          )}
        </div>
      )}
      {phase === "countdown" && (
        <div className="tr-announce-over" key={`a${roundNo}`}>
          <span className="tr-round-pill">
            Раунд {roundNo + 1}/{rounds}
          </span>
          <p className={`tr-level-big l-${go?.level}`}>
            {LEVEL[go?.level]?.icon} {LEVEL[go?.level]?.name}
          </p>
          <p className="tr-level-text">{LEVEL[go?.level]?.text}</p>
          <b className="tr-countdown" key={countdown}>
            {countdown}
          </b>
        </div>
      )}
    </section>
  );
}
