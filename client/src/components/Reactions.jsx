import { useEffect, useRef, useState } from "react";
import "./Reactions.css";

/**
 * Реакції. The phone has a small round button in the top-left corner; a tap
 * opens a row of emoji, and each tap on one sends it (the server rate limits:
 * server/reactions.js). The TV shows every reaction flying up the screen with
 * the sender's character and name in the sender's colour.
 *
 *   phone -> server: "reaction" { emoji }  (ack { ok, retryInMs })
 *   server -> room:  "reaction" { id, playerId, name, slot, emoji }
 */
export const REACTION_EMOJI = ["😂", "🔥", "😱", "👏", "🤯", "😈", "🤡", "❤️"]; // the same set as the server's
const SLOT_COLORS = ["#ff5a5a", "#4f9dff", "#ffd23f", "#4ade80", "#c084fc", "#ff8a3d", "#22d3ee", "#f472b6"];
export const slotColor = (slot) => SLOT_COLORS[(((Number(slot) || 1) - 1) % 8 + 8) % 8];
const MIN_GAP_MS = 700; // the server's gap, kept here too so a fast double tap is not even sent
const CLOSE_AFTER_MS = 4000;
const FLY_MS = 3600;
const MAX_ON_SCREEN = 28;

/** The phone: the round button and its row of emoji. */
export function ReactionBar({ socket }) {
  const [open, setOpen] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  const [, tick] = useState(0);
  const [pop, setPop] = useState(null); // the emoji just sent, for a little bounce
  const lastSent = useRef(0);
  const closeTimer = useRef(null);

  const armClose = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_AFTER_MS);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  // while waiting out the limit, redraw so the button wakes up again by itself
  useEffect(() => {
    if (waitUntil <= Date.now()) return undefined;
    const id = setTimeout(() => tick((n) => n + 1), waitUntil - Date.now() + 20);
    return () => clearTimeout(id);
  }, [waitUntil]);

  const cooling = waitUntil > Date.now();
  const send = (emoji) => {
    armClose();
    const now = Date.now();
    if (!socket || cooling || now - lastSent.current < MIN_GAP_MS) return;
    lastSent.current = now;
    setPop(`${emoji}-${now}`);
    navigator.vibrate?.(12);
    socket.emit("reaction", { emoji }, (ack) => {
      if (ack && !ack.ok && ack.retryInMs > 0) setWaitUntil(Date.now() + ack.retryInMs);
    });
  };

  return (
    <div className={`rx-bar ${open ? "open" : ""}`}>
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
            <button key={e} type="button" className={`rx-emoji ${pop?.startsWith(e) ? "pop" : ""}`} disabled={cooling} onClick={() => send(e)}>
              <span key={pop?.startsWith(e) ? pop : e}>{e}</span>
            </button>
          ))}
          {cooling && <span className="rx-wait">Зачекай трохи…</span>}
        </div>
      )}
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
