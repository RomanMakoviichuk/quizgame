import { useEffect, useRef, useState } from "react";
import "./Reactions.css";

/**
 * Реакції. On the phone a small round button in the page's layout opens a row
 * of emoji, and while the player waits, emoji float in a band of their own; each
 * tap on one sends it (the server rate limits: server/reactions.js). The TV shows every reaction flying up the screen with
 * the sender's character and name in the sender's colour.
 *
 *   phone -> server: "reaction" { emoji }  (ack { ok, retryInMs })
 *   server -> room:  "reaction" { id, playerId, name, slot, emoji }
 */
export const REACTION_EMOJI = ["😂", "❤️", "🤣", "👍", "😭", "🙏", "🔥", "😍"]; // the same set as the server's
const SLOT_COLORS = ["#ff5a5a", "#4f9dff", "#ffd23f", "#4ade80", "#c084fc", "#ff8a3d", "#22d3ee", "#f472b6"];
export const slotColor = (slot) => SLOT_COLORS[(((Number(slot) || 1) - 1) % 8 + 8) % 8];
const MIN_GAP_MS = 700; // the server's gap, kept here too so a fast double tap is not even sent
const CLOSE_AFTER_MS = 4000;
const FLY_MS = 3600;
const MAX_ON_SCREEN = 28;

/** Sending, shared by the button and the floating emoji: the local gap, the server's limit, a bounce. */
function useReactionSender(socket) {
  const [waitUntil, setWaitUntil] = useState(0);
  const [, tick] = useState(0);
  const [pop, setPop] = useState(null); // `${emoji}-${time}` of the one just sent
  const lastSent = useRef(0);
  // while waiting out the limit, redraw so the emoji wake up again by themselves
  useEffect(() => {
    if (waitUntil <= Date.now()) return undefined;
    const id = setTimeout(() => tick((n) => n + 1), waitUntil - Date.now() + 20);
    return () => clearTimeout(id);
  }, [waitUntil]);
  const cooling = waitUntil > Date.now();
  const send = (emoji) => {
    const now = Date.now();
    if (!socket || cooling || now - lastSent.current < MIN_GAP_MS) return false;
    lastSent.current = now;
    setPop(`${emoji}-${now}`);
    navigator.vibrate?.(12);
    socket.emit("reaction", { emoji }, (ack) => {
      if (ack && !ack.ok && ack.retryInMs > 0) setWaitUntil(Date.now() + ack.retryInMs);
    });
    return true;
  };
  return { send, cooling, pop };
}

/**
 * The phone: a small round 😀 button that sits in the page's own layout (in the
 * «me» card on the question screens, beside «Гравці» in the lobby), so it never
 * lies on top of anything; a tap opens the emoji under it for a few seconds.
 */
export function ReactionBar({ socket, className = "" }) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef(null);
  const { send, cooling, pop } = useReactionSender(socket);

  const armClose = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_AFTER_MS);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  return (
    <div className={`rx-bar ${open ? "open" : ""} ${className}`}>
      <button
        type="button"
        className="rx-toggle"
        aria-label={open ? "Сховати реакції" : "Реакції"}
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          armClose();
        }}
      >
        {open ? "✕" : "😀"}
      </button>
      {open && (
        <div className={`rx-row ${cooling ? "cooling" : ""}`} role="group" aria-label="Реакції на екран">
          {REACTION_EMOJI.map((e) => (
            <button
              key={e}
              type="button"
              className={`rx-emoji ${pop?.startsWith(e) ? "pop" : ""}`}
              disabled={cooling}
              onClick={() => {
                armClose();
                send(e);
              }}
            >
              <span key={pop?.startsWith(e) ? pop : e}>{e}</span>
            </button>
          ))}
          {cooling && <span className="rx-wait">Зачекай трохи…</span>}
        </div>
      )}
    </div>
  );
}

/**
 * The phone, while the player waits for the others (answer sent, or the game is
 * starting): the emoji drift up a band of their own, and a tap on one sends it to
 * the TV. The band takes its own room in the layout, so it covers nothing.
 */
export function ReactionFloat({ socket, hint = "Тисни на емодзі — вони полетять на екран" }) {
  const { send, cooling, pop } = useReactionSender(socket);
  const [sparks, setSparks] = useState([]); // a little copy of the tapped emoji flying off
  const timers = useRef(new Set());
  useEffect(() => {
    const set = timers.current;
    return () => {
      for (const t of set) clearTimeout(t);
    };
  }, []);
  // each emoji its own lane, speed and start, so they never move together
  const lanes = useRef(
    REACTION_EMOJI.map((e, i) => ({
      e,
      x: 6 + ((i * 37) % 88), // % across, spread out
      dur: 5.5 + ((i * 1.7) % 3.5), // s
      delay: -((i * 1.3) % 6), // s, negative: already on the way
      sway: (i % 2 ? 1 : -1) * (6 + (i % 3) * 4), // px
    })),
  ).current;

  const tap = (lane, ev) => {
    if (!send(lane.e)) return;
    const box = ev.currentTarget.getBoundingClientRect();
    const host = ev.currentTarget.parentElement.getBoundingClientRect();
    const spark = { id: `${lane.e}-${Date.now()}`, e: lane.e, x: box.left - host.left + box.width / 2, y: box.top - host.top + box.height / 2 };
    setSparks((list) => [...list.slice(-5), spark]);
    const t = setTimeout(() => {
      timers.current.delete(t);
      setSparks((list) => list.filter((s) => s.id !== spark.id));
    }, 800);
    timers.current.add(t);
  };

  return (
    <div className={`rx-float ${cooling ? "cooling" : ""}`}>
      <div className="rx-float-sky" role="group" aria-label="Реакції на екран">
        {lanes.map((l) => (
          <button
            key={l.e}
            type="button"
            className={`rx-bubble ${pop?.startsWith(l.e) ? "pop" : ""}`}
            style={{ left: `${l.x}%`, "--dur": `${l.dur}s`, "--delay": `${l.delay}s`, "--sway": `${l.sway}px` }}
            disabled={cooling}
            aria-label={`Надіслати ${l.e}`}
            onClick={(ev) => tap(l, ev)}
          >
            <span>{l.e}</span>
          </button>
        ))}
        {sparks.map((s) => (
          <span key={s.id} className="rx-spark" style={{ left: s.x, top: s.y }} aria-hidden="true">
            {s.e}
          </span>
        ))}
      </div>
      <p className="rx-float-hint">{cooling ? "Зачекай трохи…" : hint}</p>
    </div>
  );
}

/** The TV: reactions flying up the screen. */
export function ReactionLayer({ socket }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    if (!socket) return undefined;
    const timers = new Set();
    const onReaction = (r) => {
      if (!r?.id || !REACTION_EMOJI.includes(r.emoji)) return;
      const item = {
        ...r,
        slot: Number(r.slot) || 1,
        x: 6 + Math.random() * 88, // % across
        sway: (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 3), // vw
        tilt: Math.round(Math.random() * 24 - 12),
      };
      setItems((list) => [...list.slice(-(MAX_ON_SCREEN - 1)), item]);
      const t = setTimeout(() => {
        timers.delete(t);
        setItems((list) => list.filter((i) => i.id !== item.id));
      }, FLY_MS + 200);
      timers.add(t);
    };
    socket.on("reaction", onReaction);
    return () => {
      socket.off("reaction", onReaction);
      for (const t of timers) clearTimeout(t);
    };
  }, [socket]);

  if (!items.length) return null;
  return (
    <div className="rx-layer" aria-hidden="true">
      {items.map((i) => {
        const slot = i.slot >= 1 && i.slot <= 8 ? i.slot : 1;
        return (
          <div key={i.id} className="rx-fly" style={{ left: `${i.x}%`, "--sway": `${i.sway}vw`, "--tilt": `${i.tilt}deg`, "--c": slotColor(slot), "--fly": `${FLY_MS}ms` }}>
            <span className="rx-big">{i.emoji}</span>
            <span className="rx-who">
              <img src={`/assets/characters/alive/${slot}.png`} alt="" />
              <b>{i.name}</b>
            </span>
          </div>
        );
      })}
    </div>
  );
}
