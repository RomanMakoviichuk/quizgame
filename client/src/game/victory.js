/**
 * Victory, loss and round-result sounds: client/public/assets/sounds/
 * {victory,lose,result}/N.mp3, taken from a shuffled bag — all of them play
 * before any comes back. Add a file there and raise the last number below.
 * victory/1-7, lose/1-4 and result.mp3 are the old set, retired 2026-12-29
 * (set the first number to 1 to bring them back into the mix).
 *
 * Long tracks fade out after `maxMs`, so a fanfare never runs into the next scene.
 */
function bag(name, from, to) {
  let left = [];
  let last = 0;
  return () => {
    if (!left.length) for (let n = from; n <= to; n++) left.push(n);
    const choice = left.filter((n) => n !== last);
    last = choice[Math.floor(Math.random() * choice.length)];
    left = left.filter((n) => n !== last);
    return `/assets/sounds/${name}/${last}.mp3`;
  };
}

export const randomVictory = bag("victory", 8, 19);
export const randomLose = bag("lose", 5, 10);
export const randomResult = bag("result", 1, 5);

/** Play a random victory track now; returns the element (or null). */
export function playVictory(volume = 0.5, maxMs = 8000) {
  try {
    const a = new Audio(randomVictory());
    a.volume = volume;
    a.play().catch(() => {});
    if (maxMs > 0) {
      window.setTimeout(() => {
        const fade = window.setInterval(() => {
          a.volume = Math.max(0, a.volume - volume / 10);
          if (a.volume <= 0.001) {
            window.clearInterval(fade);
            a.pause();
          }
        }, 60);
      }, maxMs);
    }
    return a;
  } catch {
    return null; // audio unavailable
  }
}
