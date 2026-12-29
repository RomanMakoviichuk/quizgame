/**
 * Phase machine wiring: rating, lives -> ghost, minigame bonus, and the final
 * race end to end (fake io + mocked timers). Own process, so CONTENT_FILE can
 * point at a temp file.
 */
const os = require("os");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const TMP = path.join(os.tmpdir(), `quizgame-phases-${crypto.randomBytes(6).toString("hex")}.json`);
process.env.CONTENT_FILE = TMP;

const test = require("node:test");
const assert = require("node:assert/strict");

const store = require("./content/store");
const createPhases = require("./phases");
const rooms = require("./rooms");
const { GAME_STATE, TOTAL_ROUNDS, FINAL, LIVES_PER_PLAYER } = require("./config");

test.after(() => {
  try {
    fs.unlinkSync(TMP);
  } catch {}
});

store._reset({
  version: 1,
  categories: [
    { id: "cat", name: "Тест", slug: "test", description: null, icon: "?", isActive: true, createdAt: "x", updatedAt: "x" },
  ],
  questions: Array.from({ length: 30 }, (_, i) => ({
    id: `q${i}`,
    categoryId: "cat",
    type: "single",
    text: `Питання ${i}?`,
    difficulty: null,
    isActive: true,
    order: i,
    answers: [
      { id: `a${i}0`, text: `A${i}`, isCorrect: true },
      { id: `a${i}1`, text: `B${i}`, isCorrect: false },
      { id: `a${i}2`, text: `C${i}`, isCorrect: false },
      { id: `a${i}3`, text: `D${i}`, isCorrect: false },
    ],
    explanation: null,
    mediaUrl: null,
    tags: [],
    createdAt: "x",
    updatedAt: "x",
  })),
});

function fakeIo() {
  const log = [];
  return {
    log,
    to: (target) => ({ emit: (event, data) => log.push({ target, event, data }) }),
  };
}

const events = (io, name) => io.log.filter((e) => e.event === name);

/** Turn the final's trap cards off for one test (they have their own tests). */
function noTraps(t) {
  const was = FINAL.TRAPS.ENABLED;
  FINAL.TRAPS.ENABLED = false;
  t.after(() => (FINAL.TRAPS.ENABLED = was));
}

/** A room mid-game with `n` players and 9 scripted rounds (correctIndex 0). */
function setup(n = 3) {
  const io = fakeIo();
  const phases = createPhases(io);
  const room = rooms.createRoom("display-sock", "cat");
  const players = [];
  for (let i = 0; i < n; i++) players.push(rooms.addPlayer(room, `sock${i}`, `P${i}`));
  room.rounds = Array.from({ length: TOTAL_ROUNDS }, (_, i) => ({
    roundIndex: i + 1,
    question: { id: `q${i}`, text: `Q${i}`, options: ["a", "b", "c", "d"], correctIndex: 0 },
  }));
  room.currentRoundIndex = 0;
  room.gameState = GAME_STATE.ANSWER_PHASE;
  const cleanup = () => rooms.deleteRoom(room.code);
  return { io, phases, room, players, cleanup };
}

/** A minigame result as if it had been played: given losers / winner. */
function fakeResolvedMinigame(room, { losers = [], winner = null }) {
  room.minigame = {
    minigameId: "fake",
    roundIndex: room.currentRoundIndex + 1,
    contestantIds: [...room.players.values()].map((p) => p.id),
    def: {},
    resolved: true,
    livesApplied: false,
    pendingLoserIds: losers,
    pendingWinnerId: winner,
  };
  room.gameState = GAME_STATE.SCORES;
  room.scoresVideoDone = false; // keep the round from advancing in these tests
}

// ------------------------------------------------------------------ rating

test("a living player's correct answer adds 10, a wrong one adds 0", (t) => {
  const { io, phases, room, players, cleanup } = setup(2);
  t.after(cleanup);
  phases.submitAnswer(room, "sock0", 0);
  phases.submitAnswer(room, "sock1", 2);
  assert.equal(players[0].score, 10);
  assert.equal(players[1].score, 0);
  const res = events(io, "answerResult");
  assert.equal(res[0].data.scoreAwarded, 10);
  assert.equal(res[1].data.scoreAwarded, 0);
});

test("a ghost keeps answering and scores half the points", (t) => {
  const { io, phases, room, players, cleanup } = setup(2);
  t.after(cleanup);
  players[0].score = 30;
  players[0].isGhost = true;
  players[0].lives = 0;
  phases.submitAnswer(room, "sock0", 0);
  assert.equal(players[0].hasAnswered, true);
  assert.equal(players[0].score, 35); // 30 + half of 10
  const res = events(io, "answerResult")[0].data;
  assert.equal(res.correct, true);
  assert.equal(res.scoreAwarded, 5);
  assert.equal(res.isGhost, true);
  assert.equal(phases.awardScore(players[0], 5), 3); // half, rounded up
  assert.equal(players[0].score, 38);
});

// ------------------------------------------------------------------- lives

test("losing the last life turns a player into a ghost, exactly once", (t) => {
  const { phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  players[0].lives = 1;
  fakeResolvedMinigame(room, { losers: [players[0].id] });
  phases.applyMinigameLives(room);
  assert.equal(players[0].lives, 0);
  assert.equal(players[0].isGhost, true);
  assert.equal(players[0].diedAtRound, 1);

  // a ghost can't lose more lives even if a minigame named it
  fakeResolvedMinigame(room, { losers: [players[0].id] });
  phases.applyMinigameLives(room);
  assert.equal(players[0].lives, 0);
  assert.equal(players[0].diedAtRound, 1);
});

test("a life lost above zero keeps the player alive", (t) => {
  const { phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  fakeResolvedMinigame(room, { losers: [players[1].id] });
  phases.applyMinigameLives(room);
  assert.equal(players[1].lives, LIVES_PER_PLAYER - 1);
  assert.equal(players[1].isGhost, false);
});

test("minigame points: winner +10, other survivors +5, losers 0 — once; a ghost gets half", (t) => {
  const { phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  fakeResolvedMinigame(room, { winner: players[2].id, losers: [players[0].id] });
  phases.applyMinigameLives(room);
  phases.applyMinigameLives(room); // duplicate aftermath handshake
  assert.equal(players[2].score, 10);
  assert.equal(players[1].score, 5);
  assert.equal(players[0].score, 0);
  players.forEach((p) => (p.score = 0));

  players[1].isGhost = true;
  fakeResolvedMinigame(room, { winner: players[1].id });
  phases.applyMinigameLives(room);
  assert.equal(players[1].score, 5); // a ghost: half of the winner's 10
  assert.equal(players[2].score, 5); // survived, not the winner this time
});

test("ghosts sit minigames out; one survivor -> no minigame", (t) => {
  const { phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  players[0].isGhost = true;
  // everybody wrong -> True/False (round 1) among the living only
  for (const p of players) {
    p.hasAnswered = true;
    p.lastAnswerIndex = 3;
  }
  phases.emitScores(room);
  assert.ok(room.minigame);
  assert.ok(require("./content/usage").laps("minigames")[room.minigame.def.ID] > 0, "it is logged for the next games");
  assert.deepEqual(room.minigame.contestantIds.sort(), [players[1].id, players[2].id].sort());

  players[1].isGhost = true;
  phases.emitScores(room);
  assert.equal(room.minigame, null);
});

// ------------------------------------------------------------------- final

test("the final starts once after round 9, with ghosts in the race", (t) => {
  const { io, phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  noTraps(t); // the race alone (trap cards: see the tests below)
  t.mock.timers.enable({ apis: ["setTimeout"] });
  players[1].isGhost = true;
  room.currentRoundIndex = TOTAL_ROUNDS - 1;
  room.gameState = GAME_STATE.SCORES;
  room.roundAdvanced = false;
  phases.advanceRound(room);
  phases.advanceRound(room); // duplicate
  phases.startFinalBattle(room); // and a direct second call
  assert.equal(room.gameState, GAME_STATE.FINAL_BATTLE);
  const starts = events(io, "finalBattle");
  assert.equal(starts.length, 1);
  assert.equal(starts[0].data.participants.length, 3);
  assert.equal(starts[0].data.participants.find((p) => p.id === players[1].id).wasGhost, true);
  // the final deck skips the 9 questions already played
  const played = new Set(room.rounds.map((r) => r.question.id));
  assert.ok(room.finalDeck.slice(0, 21).every((q) => !played.has(q.id)));
});

test("final race end to end: questions, 3/2/1, winner once, gameFinished", (t) => {
  const { io, phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  noTraps(t); // the race alone (trap cards: see the tests below)
  t.mock.timers.enable({ apis: ["setTimeout"] });
  players[0].score = 90; // the leader: starts in the middle (15)
  players[2].isGhost = true; // 0 points: starts on 6, still races
  room.currentRoundIndex = TOTAL_ROUNDS;
  phases.startFinalBattle(room);
  phases.handleFinalIntroDone(room);
  phases.handleFinalIntroDone(room); // duplicate: no second question
  assert.equal(events(io, "finalQuestion").length, 1);

  const [a, b, ghost] = players.map((p) => p.id);
  let guard = 0;
  while (room.gameState === GAME_STATE.FINAL_BATTLE && room.finalBattle.stage === "question" && guard++ < 50) {
    const q = room.finalDeck[room.finalBattle.step - 1];
    // ghost answers first, then a, then b answers wrong
    phases.submitFinalAnswer(room, ghost, q.correctIndex);
    phases.submitFinalAnswer(room, ghost, q.correctIndex); // dup — ignored
    phases.submitFinalAnswer(room, a, q.correctIndex);
    phases.submitFinalAnswer(room, b, (q.correctIndex + 1) % 4);
    // all answered -> resolved immediately; next question after REVEAL_MS
    t.mock.timers.tick(FINAL.REVEAL_MS);
    if (room.finalBattle.stage === "duel") t.mock.timers.tick(FINAL.DUEL_MS);
  }
  const results = events(io, "finalStepResult");
  const first = results[0].data;
  assert.deepEqual(
    first.movers.map((m) => [m.id, m.to - m.from]),
    [[ghost, 4], [a, 3]]
  );
  const winners = results.filter((r) => r.data.winnerId);
  assert.equal(winners.length, 1);
  // a starts 15 (+3/step) and reaches 30 on step 5; the ghost from 6 (+4/step) only on step 6
  assert.equal(winners[0].data.winnerId, a);
  // rating untouched by the race
  assert.equal(players[2].score, 0);
  assert.equal(players[0].score, 90);

  t.mock.timers.tick(FINAL.END_SCENE_MS);
  const fin = events(io, "gameFinished");
  assert.equal(fin.length, 1);
  assert.equal(fin[0].data.winnerId, a);
  assert.equal(fin[0].data.standings[0].id, a);
  assert.equal(room.gameState, GAME_STATE.FINISHED);
  phases.finishGame(room);
  assert.equal(events(io, "gameFinished").length, 1);

  // a screen that was offline when "gameFinished" went out still gets it
  const snap = phases.finalSnapshot(room, a);
  assert.equal(snap.stage, "finished");
  assert.deepEqual(snap.finished, fin[0].data);
  assert.deepEqual(phases.resumeSnapshot(room, players[0]).finished, fin[0].data);
});

test("final: unanswered questions time out and the darkness ends the game", (t) => {
  const { io, phases, room, cleanup } = setup(2);
  t.after(cleanup);
  noTraps(t); // the race alone (trap cards: see the tests below)
  t.mock.timers.enable({ apis: ["setTimeout"] });
  room.currentRoundIndex = TOTAL_ROUNDS;
  phases.startFinalBattle(room);
  t.mock.timers.tick(FINAL.INTRO_MAX_MS); // display never sent IntroDone
  for (let i = 0; i < 40 && room.gameState === GAME_STATE.FINAL_BATTLE; i++) {
    t.mock.timers.tick(FINAL.ANSWER_MS);
    t.mock.timers.tick(Math.max(FINAL.REVEAL_MS, FINAL.END_SCENE_MS));
  }
  const fin = events(io, "gameFinished");
  assert.equal(fin.length, 1);
  assert.equal(fin[0].data.ending, "all_consumed");
  assert.equal(fin[0].data.winnerId, null);
});

test("pause: the answer window and the final race stand still until resume", (t) => {
  const clock = require("./clock");
  const { ANSWER_TIMER_MS, ANSWER_GRACE_MS } = require("./config");
  const { io, phases, room, cleanup } = setup(2);
  t.after(cleanup);
  noTraps(t); // the race alone (trap cards: see the tests below)
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });

  // main quiz: 30s answer window
  room.gameState = GAME_STATE.QUESTION_PLAY;
  phases.startAnswerPhase(room);
  t.mock.timers.tick(5000);
  clock.pause(room);
  t.mock.timers.tick(120_000);
  assert.equal(room.gameState, GAME_STATE.ANSWER_PHASE); // frozen, not timed out
  clock.resume(room);
  t.mock.timers.tick(ANSWER_TIMER_MS - 5000);
  assert.equal(room.gameState, GAME_STATE.ANSWER_PHASE); // the grace for a late tap's network trip
  t.mock.timers.tick(ANSWER_GRACE_MS);
  assert.equal(room.gameState, GAME_STATE.SCORES);

  // final race: the question deadline sent to phones is in game time
  room.currentRoundIndex = TOTAL_ROUNDS;
  room.gameState = GAME_STATE.SCORES;
  phases.startFinalBattle(room);
  phases.handleFinalIntroDone(room);
  const q = events(io, "finalQuestion")[0].data;
  assert.equal(q.endsAt - q.serverNow, FINAL.ANSWER_MS);
  clock.pause(room);
  t.mock.timers.tick(FINAL.ANSWER_MS * 3);
  assert.equal(events(io, "finalStepResult").length, 0);
  clock.resume(room);
  t.mock.timers.tick(FINAL.ANSWER_MS);
  assert.equal(events(io, "finalStepResult").length, 1);
});

test("everyone dead before the final -> the game ends in a draw, no race", (t) => {
  const { io, phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  players.forEach((p) => {
    p.lives = 0;
    p.isGhost = true;
  });
  players[1].score = 40;
  room.currentRoundIndex = 4; // mid-game, not even round 9
  room.gameState = GAME_STATE.SCORES;
  room.roundAdvanced = false;
  phases.advanceRound(room);

  assert.equal(room.gameState, GAME_STATE.FINISHED);
  assert.equal(events(io, "finalBattle").length, 0);
  assert.equal(events(io, "questionAnnounce").length, 0);
  const fin = events(io, "gameFinished");
  assert.equal(fin.length, 1);
  assert.equal(fin[0].data.ending, "draw");
  assert.equal(fin[0].data.winnerId, null);
  assert.equal(fin[0].data.standings.length, 3);
  assert.equal(fin[0].data.standings[0].id, players[1].id); // ranked by frozen rating
});

test("one survivor left -> the game goes on (no draw)", (t) => {
  const { io, phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  players[0].isGhost = true;
  players[1].isGhost = true;
  room.currentRoundIndex = 4;
  room.roundAdvanced = false;
  phases.advanceRound(room);
  assert.equal(events(io, "gameFinished").length, 0);
  assert.equal(events(io, "questionAnnounce").length, 1);
});

test("final: a departing player is no longer waited for", (t) => {
  const { io, phases, room, players, cleanup } = setup(2);
  t.after(cleanup);
  noTraps(t); // the race alone (trap cards: see the tests below)
  t.mock.timers.enable({ apis: ["setTimeout"] });
  room.currentRoundIndex = TOTAL_ROUNDS;
  phases.startFinalBattle(room);
  phases.handleFinalIntroDone(room);
  const q = room.finalDeck[0];
  phases.submitFinalAnswer(room, players[0].id, q.correctIndex);
  assert.equal(events(io, "finalStepResult").length, 0);
  room.players.delete("sock1");
  phases.handleFinalDeparture(room, players[1].id);
  assert.equal(events(io, "finalStepResult").length, 1);
});

test("everyone answered: the round ends right away", (t) => {
  const { io, phases, room, players, cleanup } = setup(2);
  t.after(cleanup);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  room.gameState = GAME_STATE.QUESTION_PLAY;
  phases.startAnswerPhase(room);
  phases.submitAnswer(room, "sock0", 0);
  assert.equal(room.gameState, GAME_STATE.ANSWER_PHASE); // one still to answer
  phases.submitAnswer(room, "sock1", 1);
  assert.equal(room.gameState, GAME_STATE.SCORES);
  assert.equal(events(io, "scores").length, 1);
  assert.equal(players[0].score, 10);
});

test("4 or fewer alive: everyone plays the minigame, but only the wrong ones can lose a life", (t) => {
  const { io, phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  const prev = process.env.MINIGAME_DEMO;
  process.env.MINIGAME_DEMO = "rat";
  t.after(() => {
    if (prev === undefined) delete process.env.MINIGAME_DEMO;
    else process.env.MINIGAME_DEMO = prev;
  });
  // P0 wrong, P1 and P2 right
  players.forEach((p, i) => {
    p.hasAnswered = true;
    p.lastAnswerIndex = i === 0 ? 2 : 0;
  });
  phases.emitScores(room);
  const mg = room.minigame;
  assert.equal(mg.minigameId, "rat");
  assert.deepEqual([...mg.contestantIds].sort(), players.map((p) => p.id).sort(), "everyone plays");
  assert.deepEqual([...mg.protectedIds].sort(), [players[1].id, players[2].id].sort());
  // everybody steals -> in the minigame everybody loses
  phases.startMinigame(room);
  phases.syncMinigame(room);
  mg.rat.voteStartAt = require("./clock").now(room) - 1; // open the vote window now
  for (const p of players) phases.handleMinigameEvent(room, p.id, "rat:vote", { choice: "steal" });
  phases.resolveMinigame(room);
  const res = events(io, "trueFalseResults")[0].data;
  assert.deepEqual(res.loserIds, [players[0].id], "only the wrong one is told they lose a life");
  phases.applyMinigameLives(room);
  assert.equal(players[0].lives, LIVES_PER_PLAYER - 1);
  assert.equal(players[1].lives, LIVES_PER_PLAYER, "answered right: protected");
  assert.equal(players[2].lives, LIVES_PER_PLAYER, "answered right: protected");
  assert.equal(players[1].score, 0, "lost the minigame: no minigame points");
});

test("5 alive: everybody plays, the right ones are protected", (t) => {
  const { phases, room, players, cleanup } = setup(5);
  t.after(cleanup);
  const prev = process.env.MINIGAME_DEMO;
  process.env.MINIGAME_DEMO = "rat";
  t.after(() => {
    if (prev === undefined) delete process.env.MINIGAME_DEMO;
    else process.env.MINIGAME_DEMO = prev;
  });
  players.forEach((p, i) => {
    p.hasAnswered = true;
    p.lastAnswerIndex = i < 2 ? 2 : 0; // P0, P1 wrong
  });
  phases.emitScores(room);
  assert.deepEqual([...room.minigame.contestantIds].sort(), players.map((p) => p.id).sort());
  assert.deepEqual([...room.minigame.protectedIds].sort(), players.slice(2).map((p) => p.id).sort());
});

test("8 alive (full room): the bomb takes everybody", (t) => {
  const { phases, room, players, cleanup } = setup(8);
  t.after(cleanup);
  const prev = process.env.MINIGAME_DEMO;
  process.env.MINIGAME_DEMO = "hotBomb";
  t.after(() => {
    if (prev === undefined) delete process.env.MINIGAME_DEMO;
    else process.env.MINIGAME_DEMO = prev;
  });
  players.forEach((p, i) => {
    p.hasAnswered = true;
    p.lastAnswerIndex = i < 3 ? 2 : 0; // P0..P2 wrong
  });
  phases.emitScores(room);
  assert.equal(room.minigame.minigameId, "hotBomb");
  assert.deepStrictEqual([...room.minigame.contestantIds].sort(), players.map((p) => p.id).sort());
});

test("a silent TV never hangs the game: every handshake has a fallback", (t) => {
  const { io, phases, room, cleanup } = setup(3);
  t.after(cleanup);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });

  // a round everybody got wrong -> results with a minigame next; the TV says nothing from here on
  room.gameState = GAME_STATE.QUESTION_PLAY;
  phases.startAnswerPhase(room);
  t.mock.timers.tick(32_000); // answer window runs out, nobody answered
  assert.equal(room.gameState, GAME_STATE.SCORES);
  assert.ok(room.minigame, "a minigame is armed");

  t.mock.timers.tick(120_000); // no "scoresDone"
  assert.equal(events(io, "trueFalseStart").length, 1, "the minigame starts anyway");
  t.mock.timers.tick(30_000); // no "trueFalseSync"
  assert.equal(events(io, "trueFalseSync").length, 1, "the minigame clock starts anyway");
  t.mock.timers.tick(room.minigame.def.TOTAL_DURATION_MS); // hard stop
  assert.equal(events(io, "trueFalseResults").length, 1);
  t.mock.timers.tick(60_000); // no "trueFalseResultsSceneDone"
  assert.equal(room.minigame, null, "lives applied, minigame cleared");
  assert.equal(room.gameState, GAME_STATE.QUESTION_ANNOUNCE);
  assert.equal(room.currentRoundIndex, 1);

  t.mock.timers.tick(60_000); // no "questionAnnounceDone"
  assert.equal(room.gameState, GAME_STATE.QUESTION_PLAY);
  t.mock.timers.tick(60_000); // no "questionPlayDone"
  assert.equal(room.gameState, GAME_STATE.ANSWER_PHASE);
});

test("a TV that answers in time cancels the fallback (no double moves)", (t) => {
  const { io, phases, room, cleanup } = setup(2);
  t.after(cleanup);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  room.gameState = GAME_STATE.SCORES;
  room.minigame = null;
  room.currentRoundIndex = 0;
  room.roundAdvanced = false;
  phases.advanceRound(room); // -> announce round 2
  phases.emitQuestionPlay(room); // the TV answered at once
  phases.startAnswerPhase(room);
  const announces = events(io, "questionAnnounce").length;
  t.mock.timers.tick(200_000);
  assert.equal(events(io, "questionAnnounce").length, announces);
  assert.equal(events(io, "questionPlay").length, 1);
});

test("a minigame's hard stop counts from its sync, not from its start", (t) => {
  // «Правда/Брехня»: it ends only when the phones report or by the hard stop
  // (other minigames may finish on their own clock first)
  const prevDemo = process.env.MINIGAME_DEMO;
  process.env.MINIGAME_DEMO = "trueFalse";
  const { io, phases, room, cleanup } = setup(3);
  t.after(() => {
    cleanup();
    if (prevDemo === undefined) delete process.env.MINIGAME_DEMO;
    else process.env.MINIGAME_DEMO = prevDemo;
  });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  room.gameState = GAME_STATE.QUESTION_PLAY;
  phases.startAnswerPhase(room);
  t.mock.timers.tick(32_000); // nobody answered -> a minigame
  phases.handleScoresDone(room); // the TV's results are over: the minigame starts
  assert.equal(room.minigame.minigameId, "trueFalse");
  const total = room.minigame.def.TOTAL_DURATION_MS;
  t.mock.timers.tick(5_000); // the TV takes 5 s to load its video
  phases.syncMinigame(room);
  t.mock.timers.tick(total - 1_000); // past "start + total", still inside "sync + total"
  assert.equal(events(io, "trueFalseResults").length, 0, "not cut short");
  t.mock.timers.tick(2_000);
  assert.equal(events(io, "trueFalseResults").length, 1);
});

test("uniqueByText: a question stored twice (two ids, same words) is played once", () => {
  const { uniqueByText, pickRoundsByDifficulty } = require("./questions");
  const mk = (id, text, order) => ({ id, text, order, difficulty: "easy", answers: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }] });
  const qs = [];
  for (let i = 0; i < 12; i++) {
    qs.push(mk(`a${i}`, `Питання ${i}?`, i));
    qs.push(mk(`b${i}`, ` питання  ${i} `, 100 + i));
  }
  const u = uniqueByText(qs);
  assert.equal(u.length, 12);
  assert.ok(u.every((q) => q.id.startsWith("a")), "the first copy stays");
  const { rounds } = pickRoundsByDifficulty(u, "easy", 9);
  assert.equal(new Set(rounds.map((r) => r.question.text.toLowerCase().trim())).size, 9);
});

test("no repeats: a new question of another difficulty beats a repeat of the wanted one", () => {
  const { pickRoundsByDifficulty } = require("./questions");
  const mk = (id, difficulty) => ({ id, text: id, difficulty, answers: [{ text: "a", isCorrect: true }, { text: "b", isCorrect: false }] });
  const qs = [...Array.from({ length: 9 }, (_, i) => mk(`e${i}`, "easy")), ...Array.from({ length: 9 }, (_, i) => mk(`m${i}`, "medium"))];
  const played = new Set(qs.filter((q) => q.difficulty === "easy").slice(0, 6).map((q) => q.id)); // 3 easy left new
  const { rounds } = pickRoundsByDifficulty(qs, "easy", 9, played);
  const ids = rounds.map((r) => r.question.id);
  assert.ok(ids.every((id) => !played.has(id)), "no played question while new ones exist");
  assert.equal(ids.filter((id) => id.startsWith("e")).length, 3, "all new easy ones are taken first");
});

// -------------------------------------------------------------- trap cards

test("trap cards: each top place draws its own, told privately; the hand has no limit", (t) => {
  const { io, phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  fakeResolvedMinigame(room, { winner: players[1].id });
  room.minigame.pendingTrapCards = { [players[1].id]: "trip" };
  phases.applyMinigameLives(room);
  assert.deepEqual(players[1].trapCards, ["trip"]);
  const gained = events(io, "trapCardGained");
  assert.equal(gained.length, 1);
  assert.equal(gained[0].target, "sock1");
  assert.equal(gained[0].data.card, "trip");
  const shown = events(io, "trapCardAwarded")[0].data;
  assert.deepEqual(shown.winners, [{ playerId: players[1].id, name: players[1].name }], "the TV doesn't see which card");

  players[1].trapCards = ["ice", "ink", "ward"];
  fakeResolvedMinigame(room, { winner: players[1].id });
  room.minigame.pendingTrapCards = { [players[1].id]: "trip", [players[2].id]: "ink" };
  phases.applyMinigameLives(room);
  assert.deepEqual(players[1].trapCards, ["ice", "ink", "ward", "trip"]);
  assert.deepEqual(players[2].trapCards, ["ink"]);
  assert.equal(events(io, "trapCardAwarded")[1].data.winners.length, 2);
});

test("trap cards: pick -> reveal with Оберіг -> question with curses -> knocks", (t) => {
  const { io, phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const [a, b, c] = players;
  a.score = 90;
  b.score = 60;
  c.score = 50;
  room.trapRng = () => 0.999; // the card dealt to c's empty hand: «Оберіг»
  a.trapCards = ["ink", "steal"];
  b.trapCards = ["trip"];
  room.currentRoundIndex = TOTAL_ROUNDS;
  phases.startFinalBattle(room);
  assert.deepEqual(c.trapCards, ["ward"]);
  assert.deepEqual(events(io, "finalBattle")[0].data.traps.catchUpIds, [c.id]);
  assert.equal(events(io, "trapCardGained")[0].data.gift, true);
  assert.ok(events(io, "finalTrapHand").length >= 3);

  phases.handleFinalIntroDone(room);
  assert.equal(events(io, "finalQuestion").length, 0);
  const pick = events(io, "finalTrapPick")[0].data;
  assert.deepEqual(pick.eligible.sort(), [a.id, b.id].sort());
  assert.equal(pick.endsAt - pick.serverNow, FINAL.TRAPS.PICK_MS);

  assert.equal(phases.playFinalTrap(room, a.id, { kind: "ink", targetId: a.id }).error, "self");
  assert.equal(phases.playFinalTrap(room, a.id, { kind: "ink", targetId: c.id }).ok, true);
  assert.deepEqual(a.trapCards, ["steal"]);
  // b: «Підніжка» aimed at a, then everybody has played -> the reveal starts at once
  assert.equal(phases.playFinalTrap(room, b.id, { kind: "trip", targetId: a.id }).ok, true);
  const reveal = events(io, "finalTrapReveal")[0].data;
  assert.equal(reveal.plays.length, 2);
  assert.equal(reveal.wardMs, FINAL.TRAPS.WARD_MS); // c holds «Оберіг»
  assert.equal(phases.playFinalTrap(room, b.id, { kind: "trip" }).error, "closed");

  // c cancels the ink with «Оберіг»
  const ink = reveal.plays.find((p) => p.kind === "ink");
  assert.equal(phases.useFinalWard(room, c.id, ink.id).ok, true);
  assert.deepEqual(c.trapCards, []);
  assert.equal(events(io, "finalTrapWarded")[0].data.plays.find((p) => p.id === ink.id).warded, true);

  t.mock.timers.tick(reveal.revealMs);
  const q = events(io, "finalQuestion")[0].data;
  assert.deepEqual(q.curses, { [a.id]: ["trip"] }); // the ink was cancelled

  // a is right, but the trip keeps them in place
  const startA = room.finalBattle.participants.find((p) => p.id === a.id).pos;
  phases.submitFinalAnswer(room, b.id, room.finalBattle.correctIndex);
  phases.submitFinalAnswer(room, a.id, room.finalBattle.correctIndex);
  phases.submitFinalAnswer(room, c.id, (room.finalBattle.correctIndex + 1) % 4);
  const res = events(io, "finalStepResult")[0].data;
  assert.deepEqual(res.knocks, []);
  assert.equal(res.movers.find((m) => m.id === a.id).tripped, true);
  assert.equal(res.participants.find((p) => p.id === a.id).pos, startA);
  assert.equal(res.cardCounts[a.id], 1);

  // next question: a still holds «Крадіжка» -> another pick, nobody else can play
  t.mock.timers.tick(FINAL.REVEAL_MS + 1500);
  const pick2 = events(io, "finalTrapPick")[1].data;
  assert.deepEqual(pick2.eligible, [a.id]);
  // a passes -> straight into the question (no reveal)
  assert.equal(phases.passFinalTrap(room, a.id).ok, true);
  assert.equal(events(io, "finalTrapReveal").length, 1);
  assert.equal(events(io, "finalQuestion").length, 2);

  // a phone that reloads mid-question still gets its curses and its hand
  const snap = phases.finalSnapshot(room, a.id);
  assert.deepEqual(snap.myCards, ["steal"]);
  assert.deepEqual(snap.question.curses, {});
});

test("duel: the title card comes after the reveal, then the next question", (t) => {
  const { io, phases, room, cleanup } = setup(3);
  t.after(cleanup);
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  room.players.forEach((p) => (p.trapCards = ["ward"]));
  phases.startFinalBattle(room);
  phases.handleFinalIntroDone(room);
  const race = room.finalBattle;
  race.participants[2].status = "consumed";
  t.mock.timers.tick(FINAL.ANSWER_MS);
  assert.equal(race.stage, "reveal");
  assert.equal(events(io, "finalDuel").length, 0);
  t.mock.timers.tick(FINAL.REVEAL_MS + 1500);
  assert.deepEqual(events(io, "finalDuel")[0].data.duel, race.participants.slice(0, 2).map((p) => p.id));
  assert.equal(phases.finalSnapshot(room, race.participants[0].id).stage, "duel");
  assert.equal(events(io, "finalQuestion").length, 1);
  t.mock.timers.tick(FINAL.DUEL_MS);
  assert.equal(events(io, "finalQuestion").length, 2);
});

test("trap cards: the pick times out; plays made in time still count", (t) => {
  const { io, phases, room, players, cleanup } = setup(3);
  t.after(cleanup);
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  const [a, b, c] = players;
  a.score = 10;
  b.score = 20;
  c.score = 30;
  room.trapRng = () => 0.4; // dealt to the empty hands of a and c: «Лід» (index 2)
  b.trapCards = ["flip"];
  room.currentRoundIndex = TOTAL_ROUNDS;
  phases.startFinalBattle(room);
  assert.deepEqual(a.trapCards, ["ice"]);
  phases.handleFinalIntroDone(room);
  phases.playFinalTrap(room, b.id, { kind: "flip", targetId: c.id });
  // a never answers
  t.mock.timers.tick(FINAL.TRAPS.PICK_MS);
  const reveal = events(io, "finalTrapReveal")[0].data;
  assert.equal(reveal.plays.length, 1);
  assert.equal(reveal.wardMs, 0); // nobody can cancel it: a shorter reveal
  t.mock.timers.tick(reveal.revealMs);
  assert.deepEqual(events(io, "finalQuestion")[0].data.curses, { [c.id]: ["flip"] });
  assert.deepEqual(a.trapCards, ["ice"]); // not played: still in the hand
});
