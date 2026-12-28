import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./BlurPictureMinigame.css";
import gameClock from "../game/gameClock";
import { ownSoundUrls, pickSound, probeSounds } from "../game/mgSounds";
import { playVictory } from "../game/victory";
import { FancyTitle, FilmFrame, HowTo, LensHero, Particles } from "./mgFancy";
import { MINIGAME_MUSIC } from "../game/loudness";

/**
 * «Розмита картинка» (id: blur) — 5 rounds, speed scoring. Server-authoritative
 * (server/minigames/blurPicture.js): pictures, options, the right answer and
 * the points are decided on the server.
 *
 * The TV shows the photo (from an opaque /blur/<token> url) very blurred at the
 * round's server start time; the blur clears smoothly (CONFIG.BLUR_STEPS, sharp 5 s before the end) for
 * everybody at the same moments, sharp only at the result. The TV tells the
 * server "blur:ready" (pictures loaded) / "blur:imageFail" (can't show one).
 * Phones show 6 options (2 x 3) and send one answer per round.
 *
 * Events in:  blur:go { rounds, introEndsAt, serverNow, maxPoints, minPoints, playMs, losers }
 *             blur:preload { urls }  blur:show { index, url, startAt, endAt, steps }  (TV only)
 *             blur:round { index, total, announceAt, startAt, endAt, options }
 *             blur:progress { index, answered, total }   blur:ack { index, choice }
 *             blur:result { index, correctIndex, answer, url, credit, players, totals, void, nextAt }
 *             blur:retry { index, message }
 * Out:        minigameEvent blur:answer { index, choice } | blur:hello
 *             minigameDisplayEvent blur:ready | blur:imageFail { index }
 */

// ---------------------------------------------------------------- sound hooks
// Everything plays on the TV only. Put a file in
// client/public/assets/minigames/blur-picture/ and write its path here;
// null = silent (or the game's usual sound where noted).
const SOUND_DIR = "/assets/minigames/blur-picture";
const SOUNDS = {
  music: `${SOUND_DIR}/background.mp3`, // loops under the whole minigame (no file yet = silent)
  intro: null, // the title appears
  countdown: "/assets/sounds/beep.mp3", // each 3-2-1 tick (the game's usual beep)
  roundStart: null, // the picture appears
  blurStep: null, // the picture gets a bit sharper
  answer: null, // somebody locked an answer (TV hears every one)
  hurry: null, // the last 5 seconds
  reveal: "/assets/sounds/notification.mp3", // the sharp picture + the answer
  final: null, // the final table (null -> the game's victory sound)
};
const VOLUME = { music: MINIGAME_MUSIC, intro: 0.6, countdown: 0.4, roundStart: 0.6, blurStep: 0.35, answer: 0.4, hurry: 0.5, reveal: 0.5, final: 0.6 };

const SPRITE = (slot) => `/assets/characters/alive/${slot >= 1 && slot <= 8 ? slot : 1}.png`;
const LOSE_SOUNDS = [1, 2, 3, 4].map((n) => `/assets/sounds/lose/${n}.mp3`);
const LETTERS = ["A", "B", "C", "D", "E", "F"];
/** Letters in the longest word of an answer: the button's font shrinks so that word fits on one line. */
const longestWord = (text) => String(text || "").split(/[\s-]+/).reduce((n, w) => Math.max(n, w.length), 0);
const TICK_MS = 100;
const FINAL_SCENE_MS = 11000;
const DEFAULT_STEPS = [48, 36, 26, 18, 12, 7];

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
/** Ukrainian plural: plural(3, "раунд", "раунди", "раундів"). */
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  return b >= 2 && b <= 4 ? few : many;
}

/** Same formula as the server (pointsAt): what a right answer is worth now. */
function pointsNow(msIn, playMs, max = 1000, min = 100) {
  const f = Math.min(1, Math.max(0, msIn / playMs));
  return Math.max(min, Math.round((max - (max - min) * f) / 10) * 10);
}
function stepIndex(msIn, playMs, steps) {
  if (msIn < 0) return 0;
  if (msIn >= playMs) return steps.length;
  return Math.min(steps.length - 1, Math.floor((msIn / playMs) * steps.length));
}
/** Blur (px) right now: the same smooth slide as server/minigames/blurPicture.js blurAt(). */
function blurNow(msIn, playMs, steps, sharpLeftMs = 5000) {
  if (msIn <= 0) return steps[0];
  const clearMs = Math.max(1, playMs - sharpLeftMs);
  if (msIn >= clearMs) return 0;
  const pts = [...steps, 0];
  const x = (msIn / clearMs) * (pts.length - 1);
  const i = Math.floor(x);
  return pts[i] + (pts[i + 1] - pts[i]) * (x - i);
}

function Title({ small }) {
  return (
    <FancyTitle prefix="bp" small={small} fx="focus" parts={[{ t: "Розмита" }, { t: "картинка", cls: "acc" }]} />
  );
}

/** The game's dark red room: a slow fog and a vignette. */
function Stage() {
  return (
    <div className="bp-stage" aria-hidden="true">
      <Particles kind="bokeh" count={14} />
      <FilmFrame />
      <span className="bp-fog f1" />
      <span className="bp-fog f2" />
      <span className="bp-vignette" />
    </div>
  );
}

function Ring({ msLeft, totalMs }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = totalMs ? Math.max(0, Math.min(1, msLeft / totalMs)) : 0;
  const secs = Math.ceil(msLeft / 1000);
  return (
    <div className={`bp-ring ${secs <= 5 && msLeft > 0 ? "hot" : ""}`}>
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
  if (n <= 0) return <p className="bp-lives dead">💀 Життів не лишилось — тепер ти привид</p>;
  return (
    <div className="bp-lives">
      <span>Залишилось життів</span>
      <b>{"❤".repeat(Math.min(10, n))}</b>
    </div>
  );
}

/**
 * The photo in its frame. `blurPx` is for a 1920-wide screen and is scaled to
 * the real frame width, so a laptop and a TV see the same amount of detail.
 */
function Picture({ url, blurPx, onError, sharp }) {
  const ref = useRef(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => setScale(Math.max(0.25, el.clientWidth / 1100)); // the frame is ~1100 px wide on a 1920 TV
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  const px = sharp ? 0 : blurPx * scale;
  return (
    <div className={`bp-frame ${sharp ? "sharp" : ""}`} ref={ref}>
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          onError={onError}
          style={{ filter: `blur(${px.toFixed(1)}px) saturate(${sharp ? 1 : 1.15})`, transform: `scale(${sharp ? 1 : 1.12})` }}
        />
      ) : (
        <div className="bp-frame-empty">?</div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the TV pictures + music

function useTvPictures({ enabled, socket }) {
  const cache = useRef(new Map()); // url -> HTMLImageElement
  const [loaded, setLoaded] = useState({ done: 0, total: 0 });
  const preload = useCallback(
    (urls) => {
      if (!enabled) return;
      const fresh = urls.filter((u) => !cache.current.has(u));
      if (!fresh.length) {
        socket?.emit("minigameDisplayEvent", { name: "blur:ready", data: {} });
        return;
      }
      let done = 0;
      setLoaded({ done: 0, total: fresh.length });
      const one = () => {
        done += 1;
        setLoaded({ done, total: fresh.length });
        // a picture that failed here is reported when its round starts (blur:imageFail)
        if (done === fresh.length) socket?.emit("minigameDisplayEvent", { name: "blur:ready", data: {} });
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

/** Background music (TV only), off while SOUNDS.music is null; follows the game pause. */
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

export default function BlurPictureMinigame({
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
  const [show, setShow] = useState(null); // { index, url, startAt, endAt, steps } (TV, or phones with SHOW_ON_PHONES)
  const [progress, setProgress] = useState({ index: -1, answered: 0, total: 0 });
  const [mine, setMine] = useState({}); // index -> choice (server-confirmed)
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
      "blur:go": (d) =>
        setGo({
          introEndsAt: +d.introEndsAt,
          rounds: +d.rounds || 3,
          maxPoints: +d.maxPoints || 1000,
          minPoints: +d.minPoints || 100,
          playMs: +d.playMs || 20000,
          losers: +d.losers || 0,
          offset: off(d),
        }),
      "blur:round": (d) => {
        setRound({ ...d, offset: off(d) });
        setPending(null);
        setRetry(null);
      },
      "blur:show": (d) => setShow({ ...d, steps: Array.isArray(d.steps) && d.steps.length ? d.steps : DEFAULT_STEPS }),
      "blur:preload": (d) => tvPreload(Array.isArray(d?.urls) ? d.urls : []),
      "blur:progress": (d) => setProgress(d || {}),
      "blur:ack": (d) => {
        if (Number.isInteger(d?.index)) setMine((m) => ({ ...m, [d.index]: d.choice }));
      },
      "blur:result": (d) => setResult({ ...d, offset: off(d) }),
      "blur:retry": (d) => {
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
    socket.emit("minigameEvent", { name: "blur:hello", data: {} });
  }, [isDisplay, isActive, socket, amContestant]);

  useEffect(() => {
    const id = gameClock.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => gameClock.clearInterval(id);
  }, []);

  const isFinal = !!results && results.minigameId === "blur" && !!results.blur;

  // ---------------------------------------------------------------- phase
  const now = gameClock.now() + (round?.offset ?? go?.offset ?? 0);
  const resultForRound = result && round && result.index === round.index ? result : null;
  const phase = isFinal ? "final" : !round ? "intro" : resultForRound ? "result" : now < round.startAt ? "announce" : "live";
  const countdown = phase === "announce" ? Math.max(1, Math.ceil((round.startAt - now) / 1000)) : null;
  const msLeft = round ? Math.max(0, round.endAt - now) : 0;
  const playMs = round ? round.endAt - round.startAt : go?.playMs || 20000;
  const msIn = round ? now - round.startAt : 0;
  const showNow = show && round && show.index === round.index ? show : null;
  const steps = showNow?.steps || DEFAULT_STEPS;
  const step = stepIndex(msIn, Math.max(1, playMs - (showNow?.sharpLeftMs ?? 5000)), steps);
  const blurPx = blurNow(msIn, playMs, steps, showNow?.sharpLeftMs ?? 5000);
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
            : `s${round.index}-${step}`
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
    else if (sKey.startsWith("s")) sound(sKey.endsWith("-0") ? "roundStart" : "blurStep");
    else if (sKey.startsWith("r")) sound("reveal");
    else {
      if (pickSound(`${SOUND_DIR}/final.mp3`, SOUNDS.final)) sound("final");
      else playVictory(0.5);
      if ((results?.loserIds || []).length) gameClock.setTimeout(() => sfx(LOSE_SOUNDS[Math.floor(Math.random() * 4)], 0.8), 1600);
    }
  }, [sKey, results]);
  // TV: a click for every locked answer
  const answeredRef = useRef(0);
  useEffect(() => {
    if (!isDisplay || !round || progress.index !== round.index) return;
    if (progress.answered > answeredRef.current) sound("answer");
    answeredRef.current = progress.answered;
  }, [isDisplay, round, progress]);
  useEffect(() => {
    answeredRef.current = 0;
  }, [round?.index]);

  // phone: the "lost a life" sting on the final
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
    socket?.emit("minigameDisplayEvent", { name: "blur:imageFail", data: { index } });
  };

  const answer = (choice) => {
    if (!round || phase !== "live" || mine[round.index] != null || pending?.index === round.index) return;
    setPending({ index: round.index, choice });
    try {
      navigator.vibrate?.(15);
    } catch {
      /* no vibration */
    }
    socket?.emit("minigameEvent", { name: "blur:answer", data: { index: round.index, choice } });
  };

  const nm = (id) => namesById[id] || "Гравець";
  const totals = (isFinal ? results.blur.totals : result?.totals) || {};
  const board = useMemo(
    () => [...contestantIds].sort((a, b) => (totals[b] || 0) - (totals[a] || 0) || nm(a).localeCompare(nm(b))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contestantIds, totals, namesById]
  );
  const cls = `bp-root ${isDisplay ? "bp-display" : "bp-mobile"} phase-${phase}`;
  const myChoice = round ? mine[round.index] ?? (pending?.index === round.index ? pending.choice : null) : null;

  // ================================================================== final
  if (isFinal) {
    const t = results.blur;
    const loserIds = results.loserIds || [];
    const place = (id) => 1 + t.ranked.filter((x) => t.totals[x] > t.totals[id]).length;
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
            <p className="bp-muted">Дивись результати на головному екрані!</p>
          </section>
        );
      }
      const st = statusOf(myPlayerId);
      return (
        <section className={`${cls} st-${st}`}>
          <Stage />
          <Title small />
          <p className="bp-score">
            <b>{t.totals[myPlayerId] || 0}</b> балів
          </p>
          <p className="bp-place">
            {place(myPlayerId)} місце з {t.ranked.length} · вгадано {t.correct[myPlayerId] || 0} з {t.rounds.length}
          </p>
          <p className={`bp-status ${st}`}>{STATUS[st]}</p>
          {st === "lost" && (
            <>
              <p className="bp-life">−1 ❤</p>
              {/* the server takes the life only after this scene, so count it in here */}
              <Lives n={Number(results.livesById?.[myPlayerId] ?? livesById[myPlayerId]) - 1} />
            </>
          )}
        </section>
      );
    }
    return (
      <section className={`${cls} bp-final`}>
        <Stage />
        <Title small />
        <p className="bp-final-sub">Підсумки · {t.rounds.length} картинок</p>
        <div className="bp-final-board">
          {t.ranked.map((id, k) => {
            const st = statusOf(id);
            return (
              <div key={id} className={`bp-final-row st-${st}`} style={{ "--k": k }}>
                <span className="pl">{place(id)}</span>
                <img src={SPRITE(slotsById[id])} alt="" />
                <span className="nm">
                  {st === "win" && "👑 "}
                  {nm(id)}
                </span>
                <span className="cr">
                  🔍 {t.correct[id] || 0} з {t.rounds.length}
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
        {note && <p className={`bp-note ${t.tie ? "tie" : ""}`}>{note}</p>}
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
          <p className="bp-muted">Дивись на головний екран!</p>
        </section>
      );
    }
    if (phase === "intro") {
      return (
        <section className={cls}>
          <Stage />
          <Title />
          <HowTo
            className="bp-howto"
            accent="#7fd3ff"
            goal={{ icon: "👁", text: "Вгадай, що на розмитому фото" }}
            facts={[
              { icon: "🔁", text: `${go?.rounds || 3} ${plural(go?.rounds || 3, "раунд", "раунди", "раундів")}` },
              { icon: "⏱", text: `${Math.round(playMs / 1000)} с` },
              { icon: "🏆", text: `до ${go?.maxPoints || 1000} балів` },
            ]}
            steps={[
              { icon: "📺", title: "Дивись на телевізор", text: "Фото спершу дуже розмите й поступово стає чіткішим" },
              { icon: "👆", title: "Обери відповідь тут, на телефоні", text: "Одна спроба на раунд" },
              { icon: "⚡", title: "Чим раніше вгадаєш, тим більше", text: `Від ${go?.maxPoints || 1000} до ${go?.minPoints || 100} балів`, tone: "good" },
              { icon: "✗", title: "Помилка — 0 балів", text: "Тож навгад краще не тиснути", tone: "bad" },
            ]}
          />
        </section>
      );
    }
    if (phase === "announce") {
      return (
        <section className={cls}>
          <Stage />
          <p className="bp-round-label">
            Картинка {round.index + 1}/{round.total}
          </p>
          {retry && <p className="bp-retry">{retry}</p>}
          <div className="bp-countdown phone" key={countdown}>
            {countdown}
          </div>
        </section>
      );
    }
    const res = resultForRound;
    const me = res?.players?.find((p) => p.id === myPlayerId);
    // a long word gets the whole width (one column) instead of breaking letter by letter
    const oneCol = round.options.some((o) => longestWord(o) > 12 || String(o).length > 24);
    return (
      <section className={`${cls} bp-phone-play`}>
        <Stage />
        <div className="bp-phone-top">
          <span className="bp-round-pill">
            Картинка {round.index + 1}/{round.total}
          </span>
          {!res && myChoice == null && <span className="bp-worth">{worth}</span>}
          {!res && <Ring msLeft={msLeft} totalMs={playMs} />}
        </div>
        {showNow && !res && <Picture url={showNow.url} blurPx={blurPx} />}
        {res ? (
          <div className={`bp-phone-result ${res.void ? "" : me?.correct ? "good" : "bad"}`}>
            <b>{res.void ? "Раунд скасовано" : me?.correct ? `Правильно! +${me.points}` : me?.choice == null ? "Не встиг — 0 балів" : "Не вгадав — 0 балів"}</b>
            {me?.correct && <span>{me.rank === 1 ? "Ти перший!" : `${me.rank}-й серед тих, хто вгадав`}</span>}
            {!res.void && <small>Це: {res.answer}</small>}
            <em>Усього: {res.totals?.[myPlayerId] || 0} балів</em>
          </div>
        ) : (
          <p className="bp-phone-hint">{myChoice != null ? "✓ Відповідь прийнята — чекаємо інших" : "Що на картинці?"}</p>
        )}
        <div className={`bp-answers ${oneCol ? "one" : ""}`}>
          {round.options.map((o, i) => {
            const chosen = myChoice === i;
            const state = res && !res.void ? (i === res.correctIndex ? "right" : chosen ? "wrong" : "dim") : chosen ? "chosen" : myChoice != null ? "dim" : "";
            return (
              <button key={i} type="button" className={`bp-answer ${state}`} style={{ "--len": Math.max(7, longestWord(o)), "--fit": oneCol ? 70 : 28 }} disabled={myChoice != null || !!res} onClick={() => answer(i)}>
                <span className="bp-letter">{LETTERS[i]}</span>
                <span className="bp-answer-text">{o}</span>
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
      <section className={`${cls} bp-intro mgf-intro`}>
        <Stage />
        <Title />
        <p className="bp-tagline">Що ховається в тумані?</p>
        <div className="bp-intro-body">
          <LensHero />
          <div className="bp-rules">
            <div className="bp-rule">
              <b>🔍</b>
              <span>
                <strong>{go?.rounds || 3} {plural(go?.rounds || 3, "картинка", "картинки", "картинок")}.</strong> Знайомий предмет дуже зблизька і дуже розмитий. Кожні кілька секунд він стає чіткішим.
              </span>
            </div>
            <div className="bp-rule">
              <b>⚡</b>
              <span>
                <strong>Раніше — більше балів.</strong> Від {go?.maxPoints || 1000} одразу до {go?.minPoints || 100} в останню секунду. Одна спроба на телефоні.
              </span>
            </div>
            <div className="bp-rule">
              <b>💀</b>
              <span>
                <strong>Найменше балів — мінус життя</strong> ({losers === 1 ? "1 гравець" : `${losers} гравці`}).
              </span>
            </div>
          </div>
        </div>
        <p className="bp-loading mgf-start">
          Завантажую картинки: {loaded}
          {secs != null && secs > 0 ? ` · старт за ${secs}` : ""}
        </p>
      </section>
    );
  }

  const res = resultForRound;
  const rightIds = res && !res.void ? res.players.filter((p) => p.correct).sort((a, b) => a.rank - b.rank) : [];
  return (
    <section className={`${cls} bp-play`}>
      <Stage />
      <div className="bp-tv-top">
        <Title small />
        <span className="bp-round-pill">
          Картинка {round.index + 1}/{round.total}
        </span>
      </div>
      <div className="bp-tv-body">
        <div className="bp-picture-col">
          {phase === "announce" ? (
            <div className="bp-frame">
              <div className="bp-frame-empty">
                {retry && <p className="bp-retry">{retry}</p>}
                <div className="bp-countdown" key={countdown}>
                  {countdown}
                </div>
              </div>
            </div>
          ) : (
            <Picture url={res ? res.url || showNow?.url : showNow?.url} blurPx={blurPx} sharp={!!res} onError={() => !res && imageFailed(round.index)} />
          )}
          {phase === "live" && (
            <div className="bp-steps" aria-hidden="true">
              {steps.map((_, k) => (
                <i key={k} className={k < step ? "done" : k === step ? "now" : ""} />
              ))}
            </div>
          )}
          {res && !res.void && res.credit?.author && (
            <p className="bp-credit">
              Фото: {res.credit.author} · {res.credit.license}
            </p>
          )}
        </div>
        <aside className="bp-side">
          {phase === "live" && (
            <>
              <Ring msLeft={msLeft} totalMs={playMs} />
              <div className="bp-worth big">
                <small>зараз коштує</small>
                <b>{worth}</b>
              </div>
              <p className="bp-answered">
                Відповіли: <b>{progress.index === round.index ? progress.answered : 0}</b> з {progress.total || contestantIds.length}
              </p>
              <ol className="bp-options-tv">
                {round.options.map((o, i) => (
                  <li key={i}>
                    <span className="bp-letter">{LETTERS[i]}</span>
                    {o}
                  </li>
                ))}
              </ol>
            </>
          )}
          {res && (
            <div className="bp-reveal">
              {res.void ? (
                <p className="bp-answer-big">Раунд скасовано</p>
              ) : (
                <>
                  <small>Це було</small>
                  <p className="bp-answer-big">{res.answer}</p>
                  {rightIds.length ? (
                    <ul className="bp-right">
                      {rightIds.map((p) => (
                        <li key={p.id}>
                          <img src={SPRITE(slotsById[p.id])} alt="" />
                          <span>{nm(p.id)}</span>
                          <b>+{p.points}</b>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="bp-nobody">Ніхто не вгадав</p>
                  )}
                </>
              )}
            </div>
          )}
        </aside>
      </div>
      <div className="bp-board">
        {board.map((id) => (
          <span key={id} className="bp-board-row">
            <img src={SPRITE(slotsById[id])} alt="" />
            {nm(id)} <b>{totals[id] || 0}</b>
          </span>
        ))}
      </div>
    </section>
  );
}
