import { installFanfareDuck } from "./fanfareDuck";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("the music steps back under a victory fanfare and comes back", async () => {
  const proto = window.HTMLMediaElement.prototype;
  const native = Object.getOwnPropertyDescriptor(proto, "volume");
  proto.play = () => Promise.resolve();
  installFanfareDuck();
  const heard = (el) => native.get.call(el);
  const make = (src, volume) => {
    const a = new Audio(src);
    a.volume = volume;
    a.play();
    return a;
  };
  const bed = make("/assets/minigames/rat/background.mp3", 0.6);
  const effect = make("/assets/sounds/lose/1.mp3", 0.8);
  expect(heard(bed)).toBeCloseTo(0.6);

  const win = make("/assets/sounds/victory/3.mp3", 0.5);
  await wait(500);
  expect(heard(bed)).toBeCloseTo(0.12);
  expect(bed.volume).toBeCloseTo(0.6); // the minigame still reads its own volume
  expect(heard(win)).toBeCloseTo(0.5);
  expect(heard(effect)).toBeCloseTo(0.8);
  bed.volume = 0.3; // a fade under the fanfare stays under it
  expect(heard(bed)).toBeCloseTo(0.06);
  const late = make("/assets/minigames/memory/background.mp3", 0.6); // music that starts meanwhile
  expect(heard(late)).toBeCloseTo(0.12);

  win.dispatchEvent(new Event("ended"));
  await wait(1600);
  expect(heard(bed)).toBeCloseTo(0.3);
  expect(heard(late)).toBeCloseTo(0.6);
});
