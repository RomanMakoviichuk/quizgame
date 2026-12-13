import { useEffect, useState } from "react";
import { cardOf } from "./FinalTraps";
import "./MyCards.css";

/**
 * «Мої картки»: the trap cards this player won in minigames, on their own phone
 * only. The server answers "myTrapCards" to this socket alone and sends
 * "trapCardGained" to this player alone, so the TV and the other phones never see
 * which cards (they only learn, in the final, how many each one holds).
 *
 * A small «🎴 N» pill in the «me» card; a tap opens the list (which cards, how many,
 * what each does).
 */
export default function MyCards({ socket, refreshKey }) {
  const [cards, setCards] = useState([]);
  const [max, setMax] = useState(0);
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState(false); // a card just came: the pill glows once

  const ask = () =>
    socket?.emit("myTrapCards", {}, (r) => {
      if (r?.ok && Array.isArray(r.cards)) {
        setCards(r.cards);
        if (r.max) setMax(r.max);
      }
    });

  // on mount, on each phase change (a new game starts with an empty hand; the final's
  // catch-up card), and when the list is opened
  useEffect(() => {
    ask();
  }, [socket, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open) ask();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!socket) return undefined;
    let t = null;
    const onGained = (d) => {
      if (Array.isArray(d?.cards)) setCards(d.cards);
      if (d?.card) {
        setFresh(true);
        clearTimeout(t);
        t = setTimeout(() => setFresh(false), 2600);
      }
    };
    socket.on("trapCardGained", onGained);
    return () => {
      clearTimeout(t);
      socket.off("trapCardGained", onGained);
    };
  }, [socket]);

  // the same kind twice shows once, «×2»
  const groups = [];
  for (const k of cards) {
    const g = groups.find((x) => x.kind === k);
    if (g) g.n += 1;
    else groups.push({ kind: k, n: 1 });
  }

  return (
    <div className={`mc ${open ? "open" : ""}`}>
      <button
        type="button"
        className={`mc-pill ${fresh ? "fresh" : ""} ${cards.length ? "" : "empty"}`}
        aria-label={`Мої картки: ${cards.length}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">🎴</span>
        <b>{cards.length}</b>
      </button>
      {open && (
        <>
          <button type="button" className="mc-backdrop" aria-label="Закрити" onClick={() => setOpen(false)} />
          <div className="mc-sheet" role="dialog" aria-label="Мої картки">
            <div className="mc-head">
              <b>Мої картки</b>
              <small>бачиш тільки ти</small>
              <button type="button" className="mc-close" aria-label="Закрити" onClick={() => setOpen(false)}>
                ✕
              </button>
            </div>
            {groups.length ? (
              <ul className="mc-list">
                {groups.map((g) => {
                  const c = cardOf(g.kind);
                  return (
                    <li key={g.kind} className="mc-card">
                      <span className="mc-emoji">{c.emoji}</span>
                      <span className="mc-txt">
                        <b>
                          {c.name}
                          {g.n > 1 && <em> ×{g.n}</em>}
                        </b>
                        <small>{c.text}</small>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mc-empty">Ще немає карток. Переможець міні-гри отримує картку.</p>
            )}
            <p className="mc-foot">
              Картки грають у фінальній гонці{max ? ` · тримати можна до ${max}` : ""}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
