import { useEffect, useMemo, useRef, useState } from "react";
import "./FinalTraps.css";
import gameClock from "../game/gameClock";

/**
 * Trap cards of the final race (rules: server/finalTraps.js).
 *
 *   Phone:  PhoneHand · PhoneTrapPicker (card -> target -> guess) · PhoneTrapReveal
 *           (Оберіг) · CursedOptions (ink blot, upside down, missing letters)
 *   TV:     TvTrapOverlay (choosing / who aimed at whom) · TvCurses (icons over a racer)
 *   App:    TrapCardNotice (a minigame winner drew a card)
 */

export const CARD_INFO = {
  trip: { emoji: "🦶", name: "Підніжка", text: "Відповіси першим: +4 собі або −3 суперникові" },
  trap: { emoji: "🕳️", name: "Пастка", text: "Вгадай, на скільки він піде. Вгадав: −2" },
  ice: { emoji: "🧊", name: "Лід", text: "Його хід цього питання вдвічі менший" },
  ink: { emoji: "🖋️", name: "Клякса", text: "Чорнило на його відповідях. Стирати пальцем" },
  flip: { emoji: "🙃", name: "Догори ногами", text: "Його відповіді перевернуті" },
  letters: { emoji: "🔤", name: "Без літер", text: "У його відповідях бракує літер" },
  ward: { emoji: "🛡️", name: "Оберіг", text: "Знімає одну пастку, кинуту на тебе" },
};
export const cardOf = (kind) => CARD_INFO[kind] || { emoji: "🎴", name: "Картка", text: "" };

const GUESS_LABEL = { 0: "Стоятиме", 1: "+1", 2: "+2", 3: "+3", 4: "+4" };

const ERRORS = {
  self: "На себе не можна",
  shielded: "Його захищає щит цього питання",
  full: "На нього вже кинули 3 картки",
  "same-kind": "Таку картку на нього вже кинули",
  "not-racing": "Він уже не в гонці",
  closed: "Час вийшов",
  late: "Не встиг",
  already: "Ти вже зробив хід",
  "no-card": "Цієї картки вже нема",
  "bad-guess": "Обери, на скільки він піде",
  "not-eligible": "Цього разу без карток",
};
const errorText = (reason) => ERRORS[reason] || "Не вийшло";

const nameOf = (race, id) => race.participants.find((p) => p.id === id)?.name || "?";

/** Seconds left until `endsAt` on the given clock. */
function useSecondsLeft(endsAt, clock) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!endsAt) return setLeft(0);
    const tick = () => setLeft(Math.max(0, Math.ceil((endsAt - clock.now()) / 1000)));
    tick();
    const t = gameClock.setInterval(tick, 200);
    return () => gameClock.clearInterval(t);
  }, [endsAt, clock]);
  return left;
}

// ==================================================================== phone

/** My cards, small, on the phone. */
export function PhoneHand({ cards }) {
  if (!cards?.length) return null;
  return (
    <div className="ft-hand" aria-label="Твої картки">
      <span className="ft-hand-label">Картки:</span>
      {cards.map((k, i) => (
        <span key={`${k}-${i}`} className="ft-hand-card" title={cardOf(k).text}>
          {cardOf(k).emoji} {cardOf(k).name}
        </span>
      ))}
    </div>
  );
}

/**
 * Choose a card, then a target (and for «Пастка» how far the target moves).
 * Sends as soon as everything is picked: there are only a few seconds.
 */
export function PhoneTrapPicker({ phase, race, me, cards, shields, clock, socket, eligible }) {
  const left = useSecondsLeft(phase?.endsAt, clock);
  const [kind, setKind] = useState(null);
  const [targetId, setTargetId] = useState(undefined); // undefined: not chosen; null: «+4 собі»
  const [sent, setSent] = useState(null); // { kind, targetId, guess } | "pass"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setKind(null);
    setTargetId(undefined);
    setSent(null);
    setError(null);
  }, [phase?.step]);

  const shielded = new Set(shields || []);
  const rivals = race.participants.filter((p) => p.id !== me.id && p.status === "racing");

  const send = (data) => {
    if (!socket || busy) return;
    setBusy(true);
    setError(null);
    socket.emit("finalTrapPlay", data, (r) => {
      setBusy(false);
      if (r?.ok) return setSent(data);
      setError(errorText(r?.error));
      setTargetId(undefined);
      if (r?.error === "no-card" || r?.error === "closed") setKind(null);
    });
  };
  const pass = () => {
    if (!socket || busy) return;
    setBusy(true);
    socket.emit("finalTrapPass", {}, () => {
      setBusy(false);
      setSent("pass");
    });
  };

  const header = (
    <div className="ft-pick-head">
      <h3>Пастки</h3>
      <span className={`ft-sec ${left <= 2 ? "low" : ""}`}>{left}</span>
    </div>
  );

  if (!eligible) {
    return (
      <div className="fb-m-panel ft-pick">
        {header}
        <p className="ft-note">Гравці з картками обирають, на кого їх кинути…</p>
        <PhoneHand cards={cards} />
      </div>
    );
  }

  if (sent) {
    return (
      <div className="fb-m-panel ft-pick">
        {header}
        {sent === "pass" ? (
          <p className="ft-note">Цього разу без пасток. Картки чекають наступного питання.</p>
        ) : (
          <p className="ft-sent">
            {cardOf(sent.kind).emoji} <b>{cardOf(sent.kind).name}</b>
            {sent.targetId ? ` → ${nameOf(race, sent.targetId)}` : " собі"}
            {sent.kind === "trap" ? ` (${GUESS_LABEL[sent.guess]})` : ""}
          </p>
        )}
        <p className="ft-note">Дивись на екран: зараз буде видно, хто на кого кинув.</p>
      </div>
    );
  }

  // 1. the card
  if (!kind) {
    return (
      <div className="fb-m-panel ft-pick">
        {header}
        <div className="ft-cards">
          {cards.map((k, i) => {
            const c = cardOf(k);
            const passive = k === "ward";
            return (
              <button
                key={`${k}-${i}`}
                type="button"
                className={`ft-card ft-card-${k}`}
                disabled={passive || busy}
                onClick={() => setKind(k)}
              >
                <span className="ft-card-emoji">{c.emoji}</span>
                <span className="ft-card-name">{c.name}</span>
                <small>{passive ? "Спрацює, коли на тебе кинуть пастку" : c.text}</small>
              </button>
            );
          })}
        </div>
        {error && <p className="ft-error">{error}</p>}
        <button type="button" className="ft-skip" onClick={pass} disabled={busy}>
          Пропустити
        </button>
      </div>
    );
  }

  const c = cardOf(kind);
  // 3. «Пастка»: how far will the target move?
  if (kind === "trap" && targetId) {
    return (
      <div className="fb-m-panel ft-pick">
        {header}
        <p className="ft-step">
          {c.emoji} На скільки смуг піде <b>{nameOf(race, targetId)}</b> цього питання?
        </p>
        <div className="ft-guesses">
          {[0, 1, 2, 3, 4].map((g) => (
            <button key={g} type="button" className="ft-guess" disabled={busy} onClick={() => send({ kind, targetId, guess: g })}>
              {GUESS_LABEL[g]}
            </button>
          ))}
        </div>
        <button type="button" className="ft-back" onClick={() => setTargetId(undefined)}>
          ← Інший гравець
        </button>
      </div>
    );
  }

  // 2. the target
  return (
    <div className="fb-m-panel ft-pick">
      {header}
      <p className="ft-step">
        {c.emoji} <b>{c.name}</b>: на кого?
      </p>
      <div className="ft-targets">
        {kind === "trip" && (
          <button type="button" className="ft-target ft-target-self" disabled={busy} onClick={() => send({ kind, targetId: null })}>
            <span>+4 собі</span>
            <small>якщо відповіси першим</small>
          </button>
        )}
        {rivals.map((p) => {
          const blocked = shielded.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className="ft-target"
              disabled={blocked || busy}
              onClick={() => (kind === "trap" ? setTargetId(p.id) : send({ kind, targetId: p.id }))}
            >
              <span>
                {p.wasGhost ? "👻 " : ""}
                {p.name}
              </span>
              <small>{blocked ? "🛡 під щитом" : kind === "trip" ? `−3, смуга ${p.pos}` : `смуга ${p.pos}`}</small>
            </button>
          );
        })}
      </div>
      {error && <p className="ft-error">{error}</p>}
      <button type="button" className="ft-back" onClick={() => setKind(null)}>
        ← Інша картка
      </button>
    </div>
  );
}

/** Who aimed at me; with «Оберіг» in the hand I may cancel one of them. */
export function PhoneTrapReveal({ reveal, race, me, cards, clock, socket }) {
  const left = useSecondsLeft(reveal?.wardEndsAt, clock);
  const [used, setUsed] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    setUsed(false);
    setError(null);
  }, [reveal?.step]);

  const onMe = (reveal?.plays || []).filter((p) => p.targetId === me.id);
  const mine = (reveal?.plays || []).find((p) => p.by === me.id);
  const hasWard = (cards || []).includes("ward");
  const canWard = hasWard && !used && left > 0 && onMe.some((p) => !p.warded);

  const ward = (playId) => {
    if (!socket) return;
    setUsed(true);
    socket.emit("finalTrapWard", { playId }, (r) => {
      if (!r?.ok) {
        setUsed(false);
        setError(errorText(r?.error));
      }
    });
  };

  return (
    <div className="fb-m-panel ft-reveal">
      {onMe.length === 0 ? (
        <>
          <h3>Пастки кинуто</h3>
          <p className="ft-note">
            {mine
              ? `Твоя ${cardOf(mine.kind).name.toLowerCase()} ${mine.warded ? "знята оберегом" : "летить"}${mine.targetId ? ` → ${nameOf(race, mine.targetId)}` : ""}.`
              : "На тебе цього разу ніхто не напав."}
          </p>
        </>
      ) : (
        <>
          <div className="ft-pick-head">
            <h3>На тебе напали!</h3>
            {canWard && <span className={`ft-sec ${left <= 1 ? "low" : ""}`}>{left}</span>}
          </div>
          <div className="ft-onme">
            {onMe.map((p) => (
              <div key={p.id} className={`ft-onme-row ${p.warded ? "warded" : ""}`}>
                <span className="ft-onme-card">
                  {cardOf(p.kind).emoji} <b>{cardOf(p.kind).name}</b> від гравця {nameOf(race, p.by)}
                </span>
                {p.warded ? (
                  <span className="ft-warded">🛡 знято</span>
                ) : (
                  canWard && (
                    <button type="button" className="ft-ward" onClick={() => ward(p.id)}>
                      🛡 Зняти
                    </button>
                  )
                )}
              </div>
            ))}
          </div>
          {hasWard && !canWard && !used && left === 0 && <p className="ft-note">Оберіг лишається на наступний раз.</p>}
          {error && <p className="ft-error">{error}</p>}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------- curses

/** Deterministic "random" from a string (same blanks on every render). */
function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/**
 * «Без літер»: about 40% of the letters become "_" — never a word's first
 * letter, never in words of 1-2 letters, digits stay.
 */
export function maskLetters(text, share = 0.4) {
  const s = String(text ?? "");
  const rnd = seeded(s);
  return s.replace(/[\p{L}]+/gu, (word) => {
    if (word.length <= 2) return word;
    return [...word].map((ch, i) => (i > 0 && rnd() < share ? "_" : ch)).join("");
  });
}

/** How the target's phone shows one answer under «Догори ногами» / «Без літер». */
export function cursedText(text, curses) {
  const t = curses?.includes("letters") ? maskLetters(text) : String(text ?? "");
  return curses?.includes("flip") ? <span className="ft-flip">{t}</span> : t;
}

// ink blot: a grid of ink cells over the answers (1 = full ink); a finger wipes
// it off cell by cell, and the ink slowly flows back
const INK = {
  COLS: 14,
  ROWS: 12,
  BRUSH: 0.13, // brush radius, share of the wider side
  WIPE_PER_PX: 0.011, // ink taken off per pixel the finger travels (centre of the brush)
  REFILL_PER_S: 0.1, // ink that flows back per second (to a cell not fully clean)
  BLOCK_TAP: 0.45, // a tap through more ink than this doesn't reach the answer
};

/**
 * «Клякса»: covers its children with ink. Rubbing with a finger (or the mouse)
 * clears it in ~3-5 s of scrubbing; it seeps back while you wait. A tap goes
 * through to the answer only where the ink is thin.
 */
export function InkBlot({ children, active, seed = "ink" }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const inkRef = useRef(null);
  const drag = useRef({ down: false, x: 0, y: 0, moved: 0 });

  if (!inkRef.current) inkRef.current = new Float32Array(INK.COLS * INK.ROWS).fill(1);

  // the shape of the blot: fixed splash offsets per cell, from the seed
  const blobs = useMemo(() => {
    const rnd = seeded(String(seed));
    return Array.from({ length: INK.COLS * INK.ROWS }, () => ({
      dx: (rnd() - 0.5) * 0.9,
      dy: (rnd() - 0.5) * 0.9,
      r: 0.75 + rnd() * 0.7,
    }));
  }, [seed]);

  useEffect(() => {
    if (!active) return undefined;
    inkRef.current.fill(1);
    let raf = 0;
    let last = performance.now();
    const draw = (now) => {
      const cv = canvasRef.current;
      const wrap = wrapRef.current;
      if (cv && wrap) {
        const w = wrap.clientWidth;
        const h = wrap.clientHeight;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
          cv.width = Math.round(w * dpr);
          cv.height = Math.round(h * dpr);
        }
        const ink = inkRef.current;
        const dt = Math.min(0.2, (now - last) / 1000);
        last = now;
        if (!gameClock.isPaused()) {
          for (let i = 0; i < ink.length; i++) if (ink[i] < 1) ink[i] = Math.min(1, ink[i] + INK.REFILL_PER_S * dt);
        }
        const ctx = cv.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const cw = w / INK.COLS;
        const ch = h / INK.ROWS;
        for (let r = 0; r < INK.ROWS; r++) {
          for (let c = 0; c < INK.COLS; c++) {
            const i = r * INK.COLS + c;
            const a = ink[i];
            if (a <= 0.02) continue;
            const b = blobs[i];
            const x = (c + 0.5 + b.dx * 0.5) * cw;
            const y = (r + 0.5 + b.dy * 0.5) * ch;
            const rad = Math.max(cw, ch) * b.r;
            const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
            g.addColorStop(0, `rgba(8, 6, 22, ${Math.min(1, a * 1.15)})`);
            g.addColorStop(0.6, `rgba(12, 8, 30, ${a * 0.95})`);
            g.addColorStop(1, "rgba(12, 8, 30, 0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(x, y, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active, blobs]);

  const local = (e) => {
    const rect = wrapRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height };
  };

  const wipe = (x0, y0, x1, y1, w, h) => {
    const ink = inkRef.current;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist <= 0) return;
    const R = Math.max(w, h) * INK.BRUSH;
    const cw = w / INK.COLS;
    const ch = h / INK.ROWS;
    const steps = Math.max(1, Math.ceil(dist / 6));
    for (let s = 1; s <= steps; s++) {
      const px = x0 + ((x1 - x0) * s) / steps;
      const py = y0 + ((y1 - y0) * s) / steps;
      const seg = dist / steps;
      for (let r = 0; r < INK.ROWS; r++) {
        for (let c = 0; c < INK.COLS; c++) {
          const d = Math.hypot((c + 0.5) * cw - px, (r + 0.5) * ch - py);
          if (d >= R) continue;
          const i = r * INK.COLS + c;
          ink[i] = Math.max(0, ink[i] - INK.WIPE_PER_PX * seg * (1 - d / R));
        }
      }
    }
  };

  const inkAt = (x, y, w, h) => {
    const c = Math.max(0, Math.min(INK.COLS - 1, Math.floor((x / w) * INK.COLS)));
    const r = Math.max(0, Math.min(INK.ROWS - 1, Math.floor((y / h) * INK.ROWS)));
    return inkRef.current[r * INK.COLS + c];
  };

  if (!active) return children;

  return (
    <div
      ref={wrapRef}
      className="ft-ink"
      onPointerDown={(e) => {
        const p = local(e);
        drag.current = { down: true, x: p.x, y: p.y, moved: 0 };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d.down) return;
        const p = local(e);
        wipe(d.x, d.y, p.x, p.y, p.w, p.h);
        d.moved += Math.hypot(p.x - d.x, p.y - d.y);
        d.x = p.x;
        d.y = p.y;
      }}
      onPointerUp={() => (drag.current.down = false)}
      onPointerCancel={() => (drag.current.down = false)}
      onPointerLeave={() => (drag.current.down = false)}
      onClickCapture={(e) => {
        // a wipe that ends on a button is not an answer; nor is a tap through thick ink
        const p = local(e);
        const wiped = drag.current.moved > 12;
        drag.current.moved = 0;
        if (wiped || inkAt(p.x, p.y, p.w, p.h) > INK.BLOCK_TAP) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {children}
      <canvas ref={canvasRef} className="ft-ink-canvas" aria-hidden />
      <span className="ft-ink-hint" aria-hidden>
        Стирай пальцем
      </span>
    </div>
  );
}

/** The curse line over the answers on the phone, so the target knows what hit them. */
export function CurseBanner({ curses }) {
  if (!curses?.length) return null;
  return (
    <div className="ft-curse-banner">
      {curses.map((k) => (
        <span key={k}>
          {cardOf(k).emoji} {cardOf(k).name}
        </span>
      ))}
    </div>
  );
}

// ======================================================================= TV

/** The choosing ("Хтось готує пастку…") and the reveal of who aimed at whom. */
export function TvTrapOverlay({ stage, phase, reveal, race, clock }) {
  const pickLeft = useSecondsLeft(stage === "traps" ? phase?.endsAt : null, clock);
  if (stage === "traps" && phase) {
    const done = phase.doneIds?.length || 0;
    return (
      <div className="ft-tv ft-tv-pick">
        <div className="ft-tv-cards" aria-hidden>
          <span>🎴</span>
          <span>🎴</span>
          <span>🎴</span>
        </div>
        <h2>Хтось готує пастку…</h2>
        <p>
          Обрали: <b>{done}</b> з {phase.eligible?.length || 0} · <b>{pickLeft}</b> с
        </p>
        <div className="ft-tv-bar">
          <span key={phase.step} style={{ animationDuration: `${phase.pickMs || 6000}ms` }} />
        </div>
      </div>
    );
  }
  if (stage === "trapReveal" && reveal) {
    return (
      <div className="ft-tv ft-tv-reveal">
        <h2>Пастки кинуто!</h2>
        <ul>
          {reveal.plays.map((p, i) => {
            const c = cardOf(p.kind);
            return (
              <li key={p.id} className={p.warded ? "warded" : ""} style={{ animationDelay: `${0.15 + i * 0.35}s` }}>
                <span className="ft-tv-emoji">{c.emoji}</span>
                <span className="ft-tv-who">{nameOf(race, p.by)}</span>
                {p.targetId ? (
                  <>
                    <span className="ft-tv-arrow">→</span>
                    <span className="ft-tv-who">{nameOf(race, p.targetId)}</span>
                  </>
                ) : (
                  <span className="ft-tv-self">собі</span>
                )}
                <span className="ft-tv-card">{c.name}</span>
                {p.kind === "trap" && !p.warded && <span className="ft-tv-secret">місце в секреті</span>}
                {p.warded && <span className="ft-tv-ward">🛡 Оберіг!</span>}
              </li>
            );
          })}
        </ul>
        {reveal.wardMs > 0 && (
          <div className="ft-tv-bar ft-tv-bar-ward">
            <span key={reveal.step} style={{ animationDuration: `${reveal.wardMs}ms` }} />
          </div>
        )}
      </div>
    );
  }
  return null;
}

/** Icons over a racer: the cards in their hand (count) and the curses on them now. */
export function TvRacerTraps({ count, curses, shielded }) {
  if (!count && !curses?.length && !shielded) return null;
  return (
    <span className="ft-tv-racer">
      {shielded && <i title="Щит">🛡</i>}
      {(curses || []).map((k) => (
        <i key={k} className="ft-tv-curse">
          {cardOf(k).emoji}
        </i>
      ))}
      {count > 0 && <i className="ft-tv-count">🎴{count > 1 ? count : ""}</i>}
    </span>
  );
}

/** A card pushed this racer back: "−3 🦶" (shown after the move). */
export function TvKnockBadge({ knock }) {
  if (!knock) return null;
  return (
    <span className="ft-knock">
      −{knock.from - knock.to} {cardOf(knock.kind).emoji}
    </span>
  );
}

// ====================================================================== App

/**
 * A minigame winner drew a trap card: the TV says who (not which card), the
 * winner's phone shows the card. Mounted once in App.
 */
export function TrapCardNotice({ socket, isDisplay, myPlayerId }) {
  const [note, setNote] = useState(null);
  useEffect(() => {
    if (!socket) return undefined;
    let t = null;
    const show = (n) => {
      setNote({ ...n, key: Date.now() });
      clearTimeout(t);
      t = setTimeout(() => setNote(null), 4200);
    };
    const onAwarded = (d) => {
      if (isDisplay && d?.name) show({ kind: "tv", name: d.name });
    };
    const onGained = (d) => {
      if (isDisplay) return;
      show(d?.card ? { kind: "card", card: d.card } : { kind: "full", n: d?.cards?.length || 3 });
    };
    socket.on("trapCardAwarded", onAwarded);
    socket.on("trapCardGained", onGained);
    return () => {
      clearTimeout(t);
      socket.off("trapCardAwarded", onAwarded);
      socket.off("trapCardGained", onGained);
    };
  }, [socket, isDisplay, myPlayerId]);

  if (!note) return null;
  if (note.kind === "tv") {
    return (
      <div className="ft-notice ft-notice-tv" key={note.key}>
        <span className="ft-notice-emoji">🎴</span>
        <span>
          <b>{note.name}</b> отримує картку пастки для фінальної битви!
        </span>
      </div>
    );
  }
  if (note.kind === "full") {
    return (
      <div className="ft-notice ft-notice-phone" key={note.key}>
        <span className="ft-notice-emoji">🎴</span>
        <span>У тебе вже {note.n} картки, це максимум. Нова не влізла.</span>
      </div>
    );
  }
  const c = cardOf(note.card);
  return (
    <div className="ft-notice ft-notice-phone" key={note.key}>
      <span className="ft-notice-emoji">{c.emoji}</span>
      <span>
        Ти виграв картку <b>«{c.name}»</b>!
        <small>{c.text}. Знадобиться у фінальній битві.</small>
      </span>
    </div>
  );
}
