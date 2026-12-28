import { useEffect, useRef, useState } from "react";
import "./FinalTraps.css";
import gameClock from "../game/gameClock";

/**
 * Trap cards of the final race (rules: server/finalTraps.js).
 *
 *   Phone:  PhoneHand · PhoneTrapPicker (card -> target) · PhoneTrapReveal
 *           (Оберіг) · CursedOptions (ink blot, upside down, missing letters)
 *   TV:     TvTrapOverlay (choosing / who aimed at whom) · TvCurses (icons over a racer)
 *   App:    TrapCardNotice (the top places of a minigame drew cards)
 */

export const CARD_INFO = {
  // the numbers are server/config.js FINAL.TRAPS (TRIP, STEAL)
  trip: { emoji: "🦶", name: "Підніжка", text: "Відповість правильно: стоїть на місці. Помилиться: −2", hit: "стоїть або −2" },
  steal: { emoji: "🦝", name: "Крадіжка", text: "Забери в суперника 1 смугу собі", hit: "краде 1 смугу" },
  ice: { emoji: "🧊", name: "Лід", text: "За правильну відповідь удвічі менше: +4 стане +2", hit: "хід удвічі менший" },
  ink: { emoji: "🖋️", name: "Клякса", text: "Чорнило на його відповідях. Стирати пальцем" },
  flip: { emoji: "🙃", name: "Догори ногами", text: "Його відповіді перевернуті" },
  letters: { emoji: "🔤", name: "Без літер", text: "У його відповідях бракує літер" },
  ward: { emoji: "🛡️", name: "Оберіг", text: "Знімає одну пастку, кинуту на тебе" },
};
// what else can throw a racer back (result.knocks), shown like a card
const FORCES = {
  door: { emoji: "🚪", name: "Двері не піддались", text: "" },
  grab: { emoji: "🖐️", name: "Рука з темряви", text: "" },
};
export const cardOf = (kind) => CARD_INFO[kind] || FORCES[kind] || { emoji: "🎴", name: "Картка", text: "" };

/** They move racers, so they don't work on whoever stands at the door (finalTraps.js MOVERS). */
const MOVERS = ["trip", "steal", "ice"];

/** A hand has no limit, so the same kind shows once with its count: [{ kind, n }]. */
export function groupCards(cards) {
  const n = new Map();
  for (const k of cards || []) n.set(k, (n.get(k) || 0) + 1);
  return [...n].map(([kind, count]) => ({ kind, n: count }));
}

const ERRORS = {
  self: "На себе не можна",
  shielded: "Його захищає щит цього питання",
  "at-door": "Біля дверей ця картка не діє",
  "same-kind": "Таку картку на нього вже кинули",
  "not-racing": "Він уже не в гонці",
  closed: "Час вийшов",
  late: "Не встиг",
  already: "Ти вже зробив хід",
  "no-card": "Цієї картки вже нема",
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
      {groupCards(cards).map(({ kind: k, n }) => (
        <span key={k} className="ft-hand-card" title={cardOf(k).text}>
          {cardOf(k).emoji} {cardOf(k).name}
          {n > 1 && <b> ×{n}</b>}
        </span>
      ))}
    </div>
  );
}

/**
 * Choose a card, then a target. Sends as soon as everything is picked: there are only a few seconds.
 */
export function PhoneTrapPicker({ phase, race, me, cards, shields, clock, socket, eligible }) {
  const left = useSecondsLeft(phase?.endsAt, clock);
  const [kind, setKind] = useState(null);
  const [sent, setSent] = useState(null); // { kind, targetId } | "pass"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    setKind(null);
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
            {` → ${nameOf(race, sent.targetId)}`}
          </p>
        )}
        <p className="ft-note">Дивись на екран: зараз буде видно, хто на кого кинув.</p>
      </div>
    );
  }

  // 1. the card (every kind once, with its count; «Оберіг» last: it can't be thrown)
  if (!kind) {
    const kinds = groupCards(cards).sort((a, b) => (a.kind === "ward") - (b.kind === "ward"));
    return (
      <div className="fb-m-panel ft-pick">
        {header}
        <div className={`ft-cards ${kinds.length > 4 ? "many" : kinds.length > 2 ? "some" : ""}`}>
          {kinds.map(({ kind: k, n }) => {
            const c = cardOf(k);
            const passive = k === "ward";
            return (
              <button
                key={k}
                type="button"
                className={`ft-card ft-card-${k}`}
                disabled={passive || busy}
                onClick={() => setKind(k)}
              >
                <span className="ft-card-emoji">{c.emoji}</span>
                {n > 1 && <b className="ft-card-n">×{n}</b>}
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
  // 2. the target
  return (
    <div className="fb-m-panel ft-pick">
      {header}
      <p className="ft-step">
        {c.emoji} <b>{c.name}</b>: на кого?
      </p>
      <div className={`ft-targets ${rivals.length > 3 ? "many" : ""}`}>
        {rivals.map((p) => {
          const atDoor = MOVERS.includes(kind) && p.pos >= race.exit;
          const blocked = shielded.has(p.id) || atDoor;
          return (
            <button
              key={p.id}
              type="button"
              className="ft-target"
              disabled={blocked || busy}
              onClick={() => send({ kind, targetId: p.id })}
            >
              <span>
                {p.wasGhost ? "👻 " : ""}
                {p.name}
              </span>
              <small>{atDoor ? "🚪 біля дверей" : blocked ? "🛡 під щитом" : `смуга ${p.pos}`}</small>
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
              ? `Твоя ${cardOf(mine.kind).name.toLowerCase()} ${mine.warded ? "знята оберегом" : "летить"} → ${nameOf(race, mine.targetId)}.`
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
// it off cell by cell, and what is wiped stays clean
const INK = {
  COLS: 14,
  ROWS: 12,
  PAD: 12, // the splash reaches this far (px) outside the answers; same as the inset in the CSS
  BRUSH: 0.13, // brush radius, share of the wider side (at most 0.3 of the other one)
  RUB_PX: 3000, // the finger travels about this far to clean a blot of any size
  MAX_PX_PER_MS: 1.4, // rubbing faster than this doesn't clean faster
  CLEAN: 0.12, // less ink than this is gone for good
  BLOCK_TAP: 0.45, // a tap through more ink than this doesn't reach the answer
};

/** Paints the whole blot (w x h is the area with the answers) into its own canvas. */
function paintBlot(w, h, dpr, seed) {
  const P = INK.PAD;
  const cv = document.createElement("canvas");
  cv.width = Math.round((w + 2 * P) * dpr);
  cv.height = Math.round((h + 2 * P) * dpr);
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, P * dpr, P * dpr);
  const rnd = seeded(String(seed));
  const edge = [];
  const n = Math.round((w + h) / 16);
  for (let k = 0; k < n; k++) {
    const t = (k / n) * 2 * (w + h);
    const [x, y] = t < w ? [t, 0] : t < w + h ? [w, t - w] : t < 2 * w + h ? [2 * w + h - t, h] : [0, 2 * (w + h) - t];
    edge.push([Math.max(8, Math.min(w - 8, x)), Math.max(8, Math.min(h - 8, y)), 8 + rnd() * 10]);
  }
  const fill = (grow) => {
    ctx.beginPath();
    ctx.rect(4 - grow, 4 - grow, w - 8 + 2 * grow, h - 8 + 2 * grow);
    for (const [x, y, r] of edge) {
      ctx.moveTo(x + r + grow, y);
      ctx.arc(x, y, r + grow, 0, Math.PI * 2);
    }
    ctx.fill();
  };
  ctx.fillStyle = "#a58bff"; // the light rim that lifts the ink off the dark screen
  fill(2);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#5a34d6");
  g.addColorStop(0.5, "#3a1ba3");
  g.addColorStop(1, "#260f78");
  ctx.fillStyle = g;
  fill(0);
  for (let k = 0; k < 16; k++) {
    // wet lumps with a glint
    const x = 20 + rnd() * (w - 40);
    const y = 16 + rnd() * (h - 32);
    const r = 8 + rnd() * 20;
    ctx.fillStyle = "rgba(20, 6, 70, 0.35)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.beginPath();
    ctx.ellipse(x - r * 0.35, y - r * 0.45, r * 0.3, r * 0.13, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  return cv;
}

/**
 * «Клякса»: covers its children with ink. Rubbing with a finger (or the mouse)
 * clears it in ~4-5 s; the cleaned part stays clean. A tap goes through to the
 * answer only where the ink is thin.
 */
export function InkBlot({ children, active, seed = "ink" }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const inkRef = useRef(null);
  const drag = useRef({ down: false, x: 0, y: 0, t: 0, moved: 0 });
  const [hint, setHint] = useState(true);

  if (!inkRef.current) inkRef.current = new Float32Array(INK.COLS * INK.ROWS).fill(1);

  useEffect(() => {
    if (!active) return undefined;
    inkRef.current.fill(1);
    setHint(true);
    const mask = document.createElement("canvas");
    mask.width = INK.COLS;
    mask.height = INK.ROWS;
    const maskCtx = mask.getContext("2d");
    const alpha = maskCtx.createImageData(INK.COLS, INK.ROWS);
    let blot = null;
    let raf = 0;
    const draw = () => {
      const cv = canvasRef.current;
      const wrap = wrapRef.current;
      const w = wrap?.clientWidth;
      const h = wrap?.clientHeight;
      if (cv && w && h) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (!blot || blot.w !== w || blot.h !== h) {
          blot = { w, h, cv: paintBlot(w, h, dpr, seed) };
          cv.width = blot.cv.width;
          cv.height = blot.cv.height;
        }
        inkRef.current.forEach((a, i) => (alpha.data[i * 4 + 3] = Math.min(1, a * 1.25) * 255));
        maskCtx.putImageData(alpha, 0, 0);
        const ctx = cv.getContext("2d");
        ctx.globalCompositeOperation = "copy";
        ctx.drawImage(blot.cv, 0, 0);
        ctx.globalCompositeOperation = "destination-in";
        ctx.drawImage(mask, 0, 0, cv.width, cv.height);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active, seed]);

  const local = (e) => {
    const rect = wrapRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height };
  };

  const wipe = (x0, y0, x1, y1, w, h, ms) => {
    const ink = inkRef.current;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    if (dist <= 0) return;
    const R = Math.min(Math.max(w, h) * INK.BRUSH, Math.min(w, h) * 0.3);
    const perPx = (3 * w * h) / (Math.PI * R * R * INK.RUB_PX); // the brush fades to its edge, like a cone
    const cw = w / INK.COLS;
    const ch = h / INK.ROWS;
    const steps = Math.max(1, Math.ceil(dist / 6));
    for (let s = 1; s <= steps; s++) {
      const px = x0 + ((x1 - x0) * s) / steps;
      const py = y0 + ((y1 - y0) * s) / steps;
      const seg = Math.min(dist, ms * INK.MAX_PX_PER_MS) / steps;
      for (let r = 0; r < INK.ROWS; r++) {
        for (let c = 0; c < INK.COLS; c++) {
          const d = Math.hypot((c + 0.5) * cw - px, (r + 0.5) * ch - py);
          if (d >= R) continue;
          const i = r * INK.COLS + c;
          const left = ink[i] - perPx * seg * (1 - d / R);
          ink[i] = left < INK.CLEAN ? 0 : left;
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
        drag.current = { down: true, x: p.x, y: p.y, t: e.timeStamp, moved: 0 };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d.down) return;
        const p = local(e);
        wipe(d.x, d.y, p.x, p.y, p.w, p.h, e.timeStamp - d.t);
        d.t = e.timeStamp;
        d.moved += Math.hypot(p.x - d.x, p.y - d.y);
        d.x = p.x;
        d.y = p.y;
        if (d.moved > 40) setHint(false);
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
          if (!wiped) setHint(true); // tapped the ink instead of rubbing it
        }
      }}
    >
      {children}
      <canvas ref={canvasRef} className="ft-ink-canvas" aria-hidden />
      {hint && (
        <div className="ft-ink-hint" aria-hidden>
          <span>👆</span>
          <b>Зітри кляксу пальцем!</b>
        </div>
      )}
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
          <span key={phase.step} style={{ animationDuration: `${phase.pickMs || 7000}ms` }} />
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
                <span className="ft-tv-arrow">→</span>
                <span className="ft-tv-who">{nameOf(race, p.targetId)}</span>
                <span className="ft-tv-card">{c.name}</span>
                {c.hit && !p.warded && <span className="ft-tv-hit">{c.hit}</span>}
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
 * The top places of a minigame drew trap cards: the TV says who (not which card),
 * each one's phone shows the card. Also the card dealt to an empty hand at the final. Mounted once in App.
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
      if (isDisplay && d?.winners?.length) show({ kind: "tv", names: d.winners.map((w) => w.name) });
    };
    const onGained = (d) => {
      if (!isDisplay && d?.card) show({ kind: "card", card: d.card, gift: !!d.gift });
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
          <b>{note.names.join(", ")}</b> {note.names.length > 1 ? "отримують по картці" : "отримує картку"} для фінальної битви!
        </span>
      </div>
    );
  }
  const c = cardOf(note.card);
  return (
    <div className="ft-notice ft-notice-phone" key={note.key}>
      <span className="ft-notice-emoji">{c.emoji}</span>
      <span>
        {note.gift ? "Картка на фінал:" : "Твоя нова картка:"} <b>«{c.name}»</b>!
        <small>{c.text}{note.gift ? "" : ". Знадобиться у фінальній битві"}.</small>
      </span>
    </div>
  );
}
