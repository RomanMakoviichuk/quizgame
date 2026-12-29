import { kindOfSrc } from "./loudness";

/**
 * While a victory fanfare plays (sounds/victory/, see kindOfSrc), every music bed
 * steps back to DUCK of its volume and comes back when the fanfare is over.
 *
 * It sits under the `volume` property, so the volumes and fades set by the
 * minigames keep working: they read and write the volume they asked for.
 */
const DUCK = 0.2; // -14 dB
const DOWN_MS = 200;
const UP_MS = 1200;
const STEP_MS = 40;

let level = 1; // what the music is multiplied by now
let timer = null;
const asked = new WeakMap(); // element -> the volume the game set
const beds = new Set(); // music playing now
const fanfares = new Set(); // fanfares playing now

export function installFanfareDuck() {
  const proto = window.HTMLMediaElement.prototype;
  const native = Object.getOwnPropertyDescriptor(proto, "volume");
  const kind = (el) => kindOfSrc(el.currentSrc || el.src);
  const apply = (el) => native.set.call(el, (asked.get(el) ?? native.get.call(el)) * (kind(el) === "music" ? level : 1));

  Object.defineProperty(proto, "volume", {
    ...native,
    get() {
      return asked.get(this) ?? native.get.call(this);
    },
    set(v) {
      native.set.call(this, v); // refuses a wrong value the usual way
      asked.set(this, native.get.call(this));
      if (level !== 1) apply(this);
    },
  });

  const step = () => {
    const down = fanfares.size > 0;
    const move = (1 - DUCK) * (STEP_MS / (down ? DOWN_MS : UP_MS));
    level = down ? Math.max(DUCK, level - move) : Math.min(1, level + move);
    beds.forEach(apply);
    if (level === (down ? DUCK : 1)) {
      window.clearInterval(timer);
      timer = null;
    }
  };
  const start = () => {
    if (!timer) timer = window.setInterval(step, STEP_MS);
  };

  const track = (el, set) => {
    if (set.has(el)) return;
    set.add(el);
    const off = () => {
      ["pause", "ended", "error", "emptied"].forEach((ev) => el.removeEventListener(ev, off));
      set.delete(el);
      if (set === fanfares) start();
    };
    ["pause", "ended", "error", "emptied"].forEach((ev) => el.addEventListener(ev, off));
    return off;
  };

  const play = proto.play;
  proto.play = function playAndDuck(...args) {
    const k = kind(this);
    let off;
    if (k === "music") {
      if (!asked.has(this)) asked.set(this, native.get.call(this));
      off = track(this, beds);
      apply(this);
    } else if (k === "fanfare") {
      off = track(this, fanfares);
      start();
    }
    const p = play.apply(this, args);
    if (off) p?.catch?.(off); // refused: it isn't playing
    return p;
  };
}
