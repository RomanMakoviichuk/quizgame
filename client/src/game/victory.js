/**
 * Victory and loss sounds: client/public/assets/sounds/{victory,lose}/N.mp3,
 * taken from a shuffled bag — all of them play before any comes back. Add a
 * file there and raise the number below. The result sounds are in results/.
 *
 * Long tracks fade out after `maxMs`, so a fanfare never runs into the next scene.
 */
function bag(name, count) {
  let left = [];
  let last = 0;
  return () => {
    if (!left.length) for (let n = 1; n <= count; n++) left.push(n);
    const choice = left.filter((n) => n !== last);
    last = choice[Math.floor(Math.random() * choice.length)];
    left = left.filter((n) => n !== last);
    return `/assets/sounds/${name}/${last}.mp3`;
  };
}

export const randomVictory = bag("victory", 7);
export const randomLose = bag("lose", 4);

const RESULTS = "/assets/sounds/results";
const RESULT_SOUNDS = ["mainResult", "Result", "Result2", "Result3"];
let lastResult = null;
export function randomResult() {
  const choice = RESULT_SOUNDS.filter((n) => n !== lastResult);
  lastResult = choice[Math.floor(Math.random() * choice.length)];
  return `${RESULTS}/${lastResult}.mp3`;
}

/** The sound of a question's results: by how many of the players answered right. */
export function roundResultSound(players) {
  const right = players.filter((p) => p.lastCorrect).length;
  const wrong = players.length - right;
  const name = !right ? "AllWrong" : !wrong ? "AllCorrect" : right === 1 ? "OneCorrect" : wrong === 1 ? "OneWrong" : null;
  return name ? `${RESULTS}/${name}.mp3` : randomResult();
}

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
