/**
 * Реакції — run: node --test reactions.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const r = require("./reactions");

const player = (id = "p1") => ({ id, name: "Оля", characterSlot: 3 });

test("only the emoji from the set go through", () => {
  const room = {};
  assert.equal(r.react(room, player(), "hello").ok, false);
  assert.equal(r.react(room, player(), "<b>").ok, false);
  assert.equal(r.react(room, null, "🔥").ok, false);
  const ok = r.react(room, player(), "🔥", 1000);
  assert.equal(ok.ok, true);
  assert.deepEqual({ ...ok.reaction, id: undefined }, { id: undefined, playerId: "p1", name: "Оля", slot: 3, emoji: "🔥" });
});

test("a short gap between two taps, and a burst limit", () => {
  const room = {};
  const p = player();
  let t = 10000;
  assert.equal(r.react(room, p, "😂", t).ok, true);
  const tooSoon = r.react(room, p, "😂", t + 100);
  assert.equal(tooSoon.ok, false);
  assert.equal(tooSoon.retryInMs, r.CONFIG.MIN_GAP_MS - 100);
  for (let k = 1; k < r.CONFIG.BURST; k++) assert.equal(r.react(room, p, "😂", (t += r.CONFIG.MIN_GAP_MS)).ok, true, `tap ${k + 1}`);
  const burst = r.react(room, p, "😂", (t += r.CONFIG.MIN_GAP_MS));
  assert.equal(burst.ok, false);
  assert.ok(burst.retryInMs > 0);
  // another player is not held back
  assert.equal(r.react(room, player("p2"), "😂", t).ok, true);
  // after the window the first player can go again
  assert.equal(r.react(room, p, "😂", 10000 + r.CONFIG.WINDOW_MS + 1).ok, true);
});
