import { useMemo } from "react";
import "./mgFancy.css";

/**
 * Shared eye candy for the minigames' title screens and backgrounds: no library,
 * only CSS animations and SVG drawn here (nothing extra to download on a phone).
 *
 *   <FancyTitle prefix="mu" parts={[{ t: "Карта " }, { t: "України", cls: "acc" }]} fx="drop" small />
 *       the game's own title classes (mu-head / mu-title) keep its font and size;
 *       the letters fall in one by one and a shine runs across them.
 *       fx: drop | focus (blur -> sharp) | glitch | chalk | paint
 *   <Particles kind="petals" count={18} />   kinds: petals | bokeh | splats | chalk | letters
 *   <StartPill secs={5} prefix="mu" />       «Старт за 5» in a pill, the number pops each second
 *   <HowTo goal facts steps accent />        the rules card of a phone intro, the same look in every game
 */

// stable pseudo-random numbers: the same layout on every render
export const rnd = (i, n) => (((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1;

export function FancyTitle({ prefix, parts, small = false, fx = "drop" }) {
  let k = 0;
  const label = parts.map((p) => p.t).join("");
  return (
    <header className={`${prefix}-head mgf-head ${small ? "small" : ""}`}>
      <h2 className={`${prefix}-title mgf-title fx-${fx}`} aria-label={label}>
        {parts.map((p, pi) => (
          <span key={pi} className={`mgf-word ${p.cls || ""}`} aria-hidden="true">
            {fx === "chalk"
              ? // hand-written: a word is one piece of text, written left to right as a whole. Split
                // into letters, the joined-up Caveat letters run into each other and parts look rubbed out
                (() => {
                  const i = k;
                  k += p.t.length;
                  return (
                    <span className="mgf-ch mgf-chw" style={{ "--i": i, "--n": p.t.length }}>
                      {p.t}
                    </span>
                  );
                })()
              : p.t.split("").map((ch, j) => {
              if (ch === " ") return <span key={j} className="mgf-sp" />;
              const i = k++;
              return (
                <span key={j} className="mgf-ch" style={{ "--i": i, ...(p.colors ? { "--c": p.colors[j % p.colors.length] } : null) }} data-ch={ch}>
                  {ch}
                </span>
              );
            })}
          </span>
        ))}
      </h2>
    </header>
  );
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯ";
const SPLAT_COLORS = ["#e53935", "#fdd835", "#43a047", "#1e88e5", "#8e24aa", "#fb8c00"];
const SPLAT =
  "M50 8c7 0 9 12 15 13s14-9 19-4-4 14 0 19 14 3 14 10-12 7-13 13 8 14 3 18-14-4-19 0-5 14-13 14-8-12-14-13-13 9-18 4 3-14-1-19-14-4-14-11 12-7 13-13-8-13-3-18 14 4 19 0 6-14 13-14z";

export function Particles({ kind, count = 18 }) {
  const items = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: rnd(i, 1) * 100,
        y: rnd(i, 2) * 100,
        s: rnd(i, 3),
        d: rnd(i, 4) * 10,
        t: rnd(i, 5),
        c: Math.floor(rnd(i, 6) * 1000),
      })),
    [count]
  );
  return (
    <div className={`mgf-particles mgf-${kind}`} aria-hidden="true">
      {items.map((p, i) => {
        const style = { left: `${p.x}%`, top: `${p.y}%`, "--s": p.s, "--t": p.t, animationDelay: `-${p.d}s` };
        if (kind === "petals") {
          return (
            <i key={i} className={i % 3 === 0 ? "flower" : i % 2 ? "dot blue" : "dot yellow"} style={style}>
              {i % 3 === 0 ? "🌻" : null}
            </i>
          );
        }
        if (kind === "letters") {
          return (
            <i key={i} style={style}>
              {LETTERS[p.c % LETTERS.length]}
            </i>
          );
        }
        if (kind === "splats") {
          return (
            <svg key={i} viewBox="0 0 100 100" style={{ ...style, "--c": SPLAT_COLORS[p.c % SPLAT_COLORS.length], "--r": `${Math.round(p.t * 360)}deg` }}>
              <path d={SPLAT} />
              <circle cx={12 + p.s * 10} cy={86} r={4} />
              <circle cx={88} cy={20 + p.t * 20} r={3} />
            </svg>
          );
        }
        return <i key={i} style={style} />;
      })}
    </div>
  );
}

export function StartPill({ secs, prefix, text = "Старт за" }) {
  if (secs == null || secs <= 0) return null;
  return (
    <p className={`${prefix}-loading mgf-start`}>
      {text} <b key={secs}>{secs}</b>
    </p>
  );
}

/**
 * How to play, one look for every minigame's phone intro:
 *   <HowTo accent="#ffd400" goal={{ icon: "📍", text: "Знайди місто на карті" }}
 *          facts={[{ icon: "🔁", text: "3 раунди" }, { icon: "⏱", text: "20 с" }]}
 *          steps={[{ icon: "👆", title: "Тягни маркер", text: "на місто, потім «Зафіксувати»" }, { icon: "💀", title: "…", tone: "bad" }]} />
 * goal: the one-line task; facts: small chips; steps: numbered cards (tone good | bad | trap).
 */
export function HowTo({ goal, facts = [], steps = [], accent, className = "" }) {
  return (
    <div className={`mgf-howto ${className}`} style={accent ? { "--hw-acc": accent } : undefined}>
      {goal && (
        <p className="mgf-howto-goal">
          {goal.icon && <span className="ico" aria-hidden="true">{goal.icon}</span>}
          <span>{goal.text}</span>
        </p>
      )}
      {facts.length > 0 && (
        <ul className="mgf-howto-facts">
          {facts.filter(Boolean).map((f, k) => (
            <li key={k} style={{ "--k": k }}>
              {f.icon && <i aria-hidden="true">{f.icon}</i>}
              {f.text}
            </li>
          ))}
        </ul>
      )}
      <ol className="mgf-howto-steps">
        {steps.filter(Boolean).map((s, k) => (
          <li key={k} className={`mgf-step ${s.tone ? `t-${s.tone}` : ""}`} style={{ "--k": k }}>
            <b className="ico" aria-hidden="true">
              {s.icon}
            </b>
            <span className="txt">
              <strong>{s.title}</strong>
              {s.text && <small>{s.text}</small>}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Ukrainian cross-stitch strips along the top and the bottom of the screen. */
export function Vyshyvanka() {
  return (
    <>
      <span className="mgf-vysh top" aria-hidden="true" />
      <span className="mgf-vysh bottom" aria-hidden="true" />
    </>
  );
}

/** Film strips down the sides and a little film grain over everything. */
export function FilmFrame() {
  return (
    <>
      <span className="mgf-film left" aria-hidden="true" />
      <span className="mgf-film right" aria-hidden="true" />
      <span className="mgf-grain" aria-hidden="true" />
    </>
  );
}

/** Paint dripping from the top edge. */
export function Drips() {
  return (
    <div className="mgf-drips" aria-hidden="true">
      {SPLAT_COLORS.concat(SPLAT_COLORS).map((c, i) => (
        <i key={i} style={{ "--c": c, left: `${4 + i * 8.2}%`, "--s": rnd(i, 7), animationDelay: `-${rnd(i, 8) * 6}s` }} />
      ))}
    </div>
  );
}

/** Red scan lines and a flicker (Translate or Die). */
export function Scanlines() {
  return <span className="mgf-scan" aria-hidden="true" />;
}

/** A camera lens whose iris opens and closes around a blurred «?» that comes into focus. */
export function LensHero() {
  return (
    <div className="mgf-lens" aria-hidden="true">
      <svg viewBox="0 0 200 200">
        <defs>
          <radialGradient id="mgf-glass" cx="38%" cy="32%" r="75%">
            <stop offset="0%" stopColor="#5d7896" />
            <stop offset="55%" stopColor="#1b2735" />
            <stop offset="100%" stopColor="#05080c" />
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r="98" className="barrel" />
        <circle cx="100" cy="100" r="88" className="ring" />
        <g className="ticks">
          {Array.from({ length: 36 }, (_, i) => (
            <line key={i} x1="100" y1="6" x2="100" y2={i % 3 ? 11 : 15} transform={`rotate(${i * 10} 100 100)`} />
          ))}
        </g>
        <circle cx="100" cy="100" r="78" fill="url(#mgf-glass)" />
        <text x="100" y="118" textAnchor="middle" className="q">
          ?
        </text>
        <g className="iris">
          {Array.from({ length: 8 }, (_, i) => (
            <g key={i} transform={`rotate(${i * 45} 100 100)`}>
              <path className="blade" d="M100 22 L178 100 L120 100 Z" />
            </g>
          ))}
        </g>
        <circle cx="100" cy="100" r="78" className="rim" />
        <ellipse cx="72" cy="66" rx="22" ry="12" className="glint" transform="rotate(-30 72 66)" />
      </svg>
      <span className="mgf-vf tl" />
      <span className="mgf-vf tr" />
      <span className="mgf-vf bl" />
      <span className="mgf-vf br" />
      <span className="mgf-rec">● REC</span>
    </div>
  );
}

/** Chalk shapes drawn one after another, the way the players will draw them. */
const CHALK = [
  { d: "M100 20 L119 76 L178 76 L130 110 L148 168 L100 132 L52 168 L70 110 L22 76 L81 76 Z" }, // star
  { d: "M60 70 L130 70 L130 140 L60 140 Z M60 70 L90 40 L160 40 L130 70 M160 40 L160 110 L130 140 M90 40 L90 110 L60 140 M90 110 L160 110" }, // cube
  { d: "M75 30 L125 30 L165 70 L165 120 L125 160 L75 160 L35 120 L35 70 Z" }, // octagon
  { d: "M100 30 L170 150 L30 150 Z M100 30 L100 150" }, // triangle
];
export function ChalkHero() {
  return (
    <div className="mgf-chalk-hero" aria-hidden="true">
      <svg viewBox="0 0 200 190">
        {CHALK.map((s, i) => (
          <g key={i} className="shape" style={{ "--k": i }}>
            <path d={s.d} pathLength="1" />
          </g>
        ))}
      </svg>
      <span className="mgf-pencil">✏️</span>
    </div>
  );
}
