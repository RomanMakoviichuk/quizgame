import { act, render } from "@testing-library/react";
import DrawShapeMinigame from "./DrawShapeMinigame";
import { MINIGAME_RESULTS_MS } from "../game/constants";

test("the final board: the music plays on, and the scene ends after MINIGAME_RESULTS_MS", () => {
  jest.useFakeTimers();
  const playing = new Set();
  jest.spyOn(window.HTMLMediaElement.prototype, "play").mockImplementation(function () {
    playing.add(this);
    return Promise.resolve();
  });
  jest.spyOn(window.HTMLMediaElement.prototype, "pause").mockImplementation(function () {
    playing.delete(this);
  });
  const music = () => [...playing].filter((a) => a.src.endsWith("/draw-shape/background.mp3")).length;
  const handlers = {};
  const socket = { on: (ev, fn) => (handlers[ev] = fn), off: () => {}, emit: () => {} };
  const onSceneDone = jest.fn();
  const props = { uiMode: "display", socket, contestantIds: ["a", "b"], namesById: { a: "A", b: "B" }, slotsById: {}, livesById: {}, onSceneDone };
  const results = {
    minigameId: "draw",
    loserIds: ["b"],
    draw: { ranked: ["a", "b"], totals: { a: 9, b: 1 }, avgPct: { a: 90, b: 10 }, topIds: ["a"], shapes: ["Куб"] },
  };

  const view = render(<DrawShapeMinigame {...props} isActive />);
  act(() => handlers["draw:result"]({ index: 0, shape: { id: "x", name: "Куб", tier: 0, lines: [] }, players: [], totals: {} }));
  expect(music()).toBe(1);
  view.rerender(<DrawShapeMinigame {...props} isActive={false} results={results} />);
  expect(music()).toBe(1);
  act(() => jest.advanceTimersByTime(MINIGAME_RESULTS_MS - 200));
  expect(onSceneDone).not.toHaveBeenCalled();
  expect(music()).toBe(1);
  act(() => jest.advanceTimersByTime(400));
  expect(onSceneDone).toHaveBeenCalledTimes(1);
  view.unmount();
  expect(music()).toBe(0);
});
