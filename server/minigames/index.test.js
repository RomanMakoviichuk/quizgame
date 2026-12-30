const test = require("node:test");
const assert = require("node:assert");
const { MINIGAMES, DISABLED, selectForRound } = require("./index");
const { createUsage } = require("../content/usage");

const ids = (list) => list.map((d) => d.ID);
const ALL = ids(MINIGAMES).filter((id) => !DISABLED.has(id));

test("«Повтори ритм» is switched off: never offered, in any round", () => {
  for (let round = 1; round <= 9; round++) assert.ok(!ids(selectForRound(round, [])).includes("rhythm"));
});

test("a fresh game: every minigame is a candidate, in random order", () => {
  const firsts = new Set();
  for (let k = 0; k < 60; k++) {
    const list = ids(selectForRound(1, []));
    firsts.add(list[0]);
    assert.deepStrictEqual([...list].sort(), [...ALL].sort());
  }
  assert.ok(firsts.size >= 3, `the first one varies: ${[...firsts]}`);
});

test("a played minigame is never offered again while others are unplayed", () => {
  const history = ["tugOfWar", "rat", "tune"];
  const list = ids(selectForRound(4, history));
  assert.ok(history.every((id) => !list.includes(id)), list.join());
  assert.deepStrictEqual([...list].sort(), ALL.filter((id) => !history.includes(id)).sort());
});

test("the unplayed ones come in random order", () => {
  const firsts = new Set();
  for (let k = 0; k < 60; k++) firsts.add(selectForRound(2, ["tugOfWar"])[0].ID);
  assert.ok(firsts.size >= 3, `only ${[...firsts]}`);
});

test("a whole game: every minigame at most once; once all are played, no more minigames", () => {
  const history = [];
  // (with more minigames than a game's 9 rounds, some simply don't come up this game)
  for (let round = 1; round <= ALL.length; round++) {
    const list = ids(selectForRound(Math.min(round, 9), history));
    if (list.length) history.push(list[0]); // pretend the first candidate's trigger always holds
  }
  assert.deepStrictEqual([...history].sort(), [...ALL].sort(), "each one exactly once");
  assert.deepStrictEqual(ids(selectForRound(9, history)), []);
});

test("from round 5 an unplayed RARE minigame (tug of war) goes first", () => {
  const list = ids(selectForRound(5, ["rps", "tune"]));
  assert.strictEqual(list[0], "tugOfWar");
  assert.ok(!list.includes("rps"));
});

test("only one minigame left unplayed: it is the only candidate (no repeat as a fallback)", () => {
  const history = ALL.filter((id) => id !== "memory");
  assert.deepStrictEqual(ids(selectForRound(8, history)), ["memory"]);
});

test("«Вгадай мелодію» comes once in every game, in a random round, also when the first rounds have no minigame", () => {
  const usage = createUsage(null);
  for (const firstRound of [1, 7, 9]) {
    const rounds = new Set();
    for (let game = 0; game < 200; game++) {
      const history = [];
      for (let round = firstRound; round <= 9; round++) {
        const id = selectForRound(round, history, Math.random, { laps: usage.laps("minigames") })[0].ID;
        history.push(id);
        if (id !== "tune") usage.markLap("minigames", id);
        if (id === "tune") rounds.add(round);
      }
      assert.strictEqual(history.filter((id) => id === "tune").length, 1);
    }
    if (firstRound === 1) assert.ok(rounds.size >= 4, `rounds: ${[...rounds]}`);
  }
});

// «Вгадай мелодію» is in every game, so it does not take turns with the others
const TURNS = ALL.filter((id) => id !== "tune");

test("between games: nothing comes back until every minigame has been played, then a new lap", () => {
  const usage = createUsage(null);
  const played = [];
  for (let game = 0; game < 12; game++) {
    const history = [];
    for (let round = 1; round <= 9; round++) {
      const id = selectForRound(round, history, Math.random, { laps: usage.laps("minigames") })[0].ID;
      history.push(id);
      if (id !== "tune") usage.markLap("minigames", id);
    }
    played.push(...history.filter((id) => id !== "tune"));
  }
  for (let lap = 0; (lap + 1) * TURNS.length <= played.length; lap++) {
    assert.strictEqual(new Set(played.slice(lap * TURNS.length, (lap + 1) * TURNS.length)).size, TURNS.length, `lap ${lap + 1}`);
  }
});

test("a minigame that couldn't run (odd count, wrong category) doesn't stop the turns and goes first when it can", () => {
  const usage = createUsage(null);
  const can = TURNS.filter((id) => id !== "tugOfWar");
  const next = (ok) => {
    const id = ids(selectForRound(1, [], Math.random, { laps: usage.laps("minigames") })).find((x) => ok.includes(x));
    usage.markLap("minigames", id);
    return id;
  };
  for (let lap = 0; lap < 3; lap++) assert.strictEqual(new Set(can.map(() => next(can))).size, can.length);
  assert.strictEqual(next(TURNS), "tugOfWar");
  assert.notStrictEqual(next(TURNS), "tugOfWar");
});

test("MINIGAME_DEMO forces one minigame (+ mathRush fallback)", () => {
  process.env.MINIGAME_DEMO = "rat";
  try {
    assert.deepStrictEqual(ids(selectForRound(3, ["rat"])), ["rat", "mathRush"]);
  } finally {
    delete process.env.MINIGAME_DEMO;
  }
});
