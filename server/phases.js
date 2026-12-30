/**
 * The round phase machine.
 *
 *   WAITING
 *     -> startGame()                     (after intro + rules)
 *   QUESTION_ANNOUNCE  emit "questionAnnounce"
 *     -> display: "questionAnnounceDone" -> emitQuestionPlay()
 *   QUESTION_PLAY      emit "questionPlay"
 *     -> round 1: fixed timer            -> startAnswerPhase()
 *     -> rounds 2-10: "questionPlayDone" -> startAnswerPhase()
 *   ANSWER_PHASE       emit "answerPhase" + 25s timer
 *     -> all answered OR timeout         -> checkAnswers() -> emitScores()
 *   SCORES            emit "scores"; a minigame contest is armed here
 *     -> display: "scoresDone"           -> handleScoresDone()
 *          - minigame pending  -> startMinigame()
 *          - minigame resolved -> wait for "trueFalseResultsSceneDone"
 *          - no minigame       -> advanceRound()
 *   ...loop x TOTAL_ROUNDS
 *   FINAL_BATTLE      emit "finalBattle" (intro) -> display: "finalBattleIntroDone"
 *     -> loop: [trap cards: "finalTrapPick" -> plays / 6s -> "finalTrapReveal" (Оберіг)]
 *              "finalQuestion" -> answers / 10s -> "finalStepResult"
 *     -> someone escaped / darkness took everyone -> FINISHED emit "gameFinished"
 *
 * Rating: only awardScore() changes player.score; a ghost (lives hit 0 in
 * applyMinigameLives) gets GHOST_SCORE_SHARE (half) of every award.
 *
 * Exported as a factory so `io` is injected, not global.
 */
const {
  GAME_STATE,
  TOTAL_ROUNDS,
  SCORE_CORRECT,
  MINIGAME_WIN_BONUS,
  MINIGAME_SAFE_POINTS,
  SMALL_GAME_MAX_PLAYERS,
  GHOST_SCORE_SHARE,
  LIVES_PER_PLAYER,
  ANSWER_TIMER_MS,
  ANSWER_GRACE_MS,
  ROUND1_ANSWER_DELAY_MS,
  FINAL,
} = require("./config");
const { getRounds, getFinalDeck, markPlayed } = require("./questions");
const finalBattle = require("./finalBattle");
const finalTraps = require("./finalTraps");
const { cardWinners } = require("./minigames/cardWinners");
const clock = require("./clock");
const media = require("./media");
const {
  serializePlayer,
  getPlayersList,
  resetPlayersAnswered,
} = require("./rooms");
const minigames = require("./minigames");
const store = require("./content/store");
const usage = require("./content/usage");

module.exports = function createPhases(io) {
  const to = (room) => io.to(room.code);

  function emitToPlayer(room, playerId, event, data) {
    for (const [sid, p] of room.players) {
      if (p.id === playerId) {
        io.to(sid).emit(event, data);
        return;
      }
    }
  }

  /** The only way the rating changes. Ghosts are frozen. Returns points awarded. */
  /** Every rating change. A ghost (lost all lives) still scores, but only half (rounded up). */
  // ------------------------------------------------------------- the TV handshakes
  //
  // The TV moves the round on ("questionAnnounceDone", "scoresDone",
  // "trueFalseSync", "trueFalseResultsSceneDone"…). If one never comes — the TV
  // froze, reloaded mid-scene, its tab was throttled — the game used to wait
  // forever. Every such wait now arms one generous fallback (game clock, so the
  // admin pause stops it too) that moves on by itself and says so in the log.
  const STALL_MS = {
    questionAnnounceDone: 60000,
    firstAnnounceDone: 150000, // round 1: the welcome of every player comes first
    questionPlayDone: 60000,
    scoresDone: 120000, // after-round clip, the reveal board, the reaction clip
    trueFalseSync: 30000,
    trueFalseResultsSceneDone: 60000,
  };

  function step(room, what) {
    if (process.env.NODE_ENV === "test" || process.env.NODE_TEST_CONTEXT) return;
    console.log(`[game] room ${room.code} round ${room.currentRoundIndex + 1}: ${what}`);
  }

  function watchTv(room, what, fn, ms = STALL_MS[what]) {
    unwatchTv(room);
    room.stallTimer = clock.schedule(room, () => {
      room.stallTimer = null;
      if (!(process.env.NODE_ENV === "test" || process.env.NODE_TEST_CONTEXT))
        console.warn(`[stall] room ${room.code}: no "${what}" from the TV after ${ms / 1000}s — moving on without it`);
      fn();
    }, ms);
  }

  function unwatchTv(room) {
    if (room.stallTimer) clock.cancel(room.stallTimer);
    room.stallTimer = null;
  }

  function awardScore(player, points) {
    if (!player || !(points > 0)) return 0;
    const gained = player.isGhost ? Math.ceil(points * GHOST_SCORE_SHARE) : points;
    player.score += gained;
    return gained;
  }

  // ---------------------------------------------------------------- round flow

  function startGame(room) {
    const result = getRounds(room.categoryId, room.difficulty);
    if (result.error) {
      // Not enough questions / category unavailable — abort back to the lobby.
      room.gameState = GAME_STATE.WAITING;
      room.introStarted = false;
      room.rulesStarted = false;
      to(room).emit("gameError", {
        message: result.error,
        available: result.available,
      });
      return;
    }
    room.currentRoundIndex = 0;
    room.rounds = result.rounds;
    room.minigameHistory = [];
    for (const p of room.players.values()) p.trapCards = []; // trap cards are won anew each game
    room.announceVideos = {}; // this game's "РАУНД N" clips (media.announceVideo)
    room.questionVideos = {}; // and question backgrounds (media.questionVideo)
    emitQuestionAnnounce(room);
  }

  function emitQuestionAnnounce(room) {
    room.gameState = GAME_STATE.QUESTION_ANNOUNCE;
    const roundIndex = room.currentRoundIndex + 1;
    // dev/demo (MINIGAME_DEMO): the TV skips the rules and round intro videos
    const skipIntroVideos = !!process.env.MINIGAME_DEMO;
    step(room, "announce");
    watchTv(
      room,
      roundIndex === 1 ? "firstAnnounceDone" : "questionAnnounceDone",
      () => room.gameState === GAME_STATE.QUESTION_ANNOUNCE && emitQuestionPlay(room)
    );
    to(room).emit("questionAnnounce", {
      roundIndex,
      skipIntroVideos,
      introVideo: skipIntroVideos ? null : media.announceVideo(room, roundIndex),
      questionVideo: media.questionVideo(room, roundIndex),
    });
  }

  function emitQuestionPlay(room) {
    const roundData = room.rounds[room.currentRoundIndex];
    if (!roundData?.question) return emitScores(room);

    room.gameState = GAME_STATE.QUESTION_PLAY;
    step(room, "question");
    if (room.currentRoundIndex === 0) unwatchTv(room); // round 1 runs on its own timer
    else watchTv(room, "questionPlayDone", () => room.gameState === GAME_STATE.QUESTION_PLAY && startAnswerPhase(room));
    to(room).emit("questionPlay", {
      roundIndex: room.currentRoundIndex + 1,
      question: roundData.question,
      audioSrc: roundData.audioSrc,
    });

    // Round 1: answer phase starts on a fixed delay from the question video start.
    if (room.currentRoundIndex === 0) {
      if (room.preAnswerTimer) clock.cancel(room.preAnswerTimer);
      room.preAnswerTimer = clock.schedule(room, () => {
        if (room.gameState !== GAME_STATE.QUESTION_PLAY) return;
        room.preAnswerTimer = null;
        startAnswerPhase(room);
      }, ROUND1_ANSWER_DELAY_MS);
    }
  }

  function startAnswerPhase(room) {
    if (room.preAnswerTimer) {
      clock.cancel(room.preAnswerTimer);
      room.preAnswerTimer = null;
    }
    const roundData = room.rounds[room.currentRoundIndex];
    if (!roundData?.question) return emitScores(room);

    room.gameState = GAME_STATE.ANSWER_PHASE;
    unwatchTv(room);
    step(room, "answers open");
    room.answerEndsAt = clock.now(room) + ANSWER_TIMER_MS; // for a phone that comes back mid-question
    resetPlayersAnswered(room);
    to(room).emit("playersUpdate", { players: getPlayersList(room) }); // fresh "answered" marks on the TV
    to(room).emit("answerPhase", {
      question: roundData.question,
      roundIndex: room.currentRoundIndex + 1,
      answerMs: ANSWER_TIMER_MS,
    });
    // a little longer than the phones show: a tap in the last second still gets here over a slow network
    room.questionTimer = clock.schedule(room, () => checkAnswers(room), ANSWER_TIMER_MS + ANSWER_GRACE_MS);
  }

  /** Everyone answered, or the answer timer ran out: on to the results. */
  function checkAnswers(room) {
    if (room.gameState !== GAME_STATE.ANSWER_PHASE) return;
    if (room.questionTimer) {
      clock.cancel(room.questionTimer);
      room.questionTimer = null;
    }
    emitScores(room);
  }

  /** Everyone answered: the round ends right away. A phone gone for good (its grace is over) isn't waited for. */
  function checkAllAnswered(room) {
    if (room.gameState !== GAME_STATE.ANSWER_PHASE || clock.isPaused(room)) return;
    const waiting = [...room.players.values()].filter((p) => !(p.disconnected && !p.dropTimer));
    if (waiting.length && waiting.every((p) => p.hasAnswered)) checkAnswers(room);
  }

  function submitAnswer(room, socketId, answerIndex) {
    const player = room.players.get(socketId);
    if (!player) return { error: "no-seat" }; // a socket not (yet) tied to a seat: the phone resends after resuming
    if (room.gameState !== GAME_STATE.ANSWER_PHASE) return { error: "closed" };
    if (player.hasAnswered) return { ok: true, already: true };

    const roundData = room.rounds[room.currentRoundIndex];
    if (!roundData?.question) return { error: "closed" };

    const isCorrect = answerIndex === roundData.question.correctIndex;
    player.hasAnswered = true;
    player.lastAnswerIndex = answerIndex;
    const scoreAwarded = isCorrect ? awardScore(player, SCORE_CORRECT) : 0;

    io.to(socketId).emit("answerResult", {
      correct: isCorrect,
      correctIndex: roundData.question.correctIndex,
      score: player.score,
      scoreAwarded,
      isGhost: !!player.isGhost,
    });
    to(room).emit("playersUpdate", { players: getPlayersList(room) });
    to(room).emit("answerBeep");

    checkAllAnswered(room);
    return { ok: true };
  }

  function emitScores(room) {
    room.gameState = GAME_STATE.SCORES;
    room.scoresVideoDone = false;
    room.roundAdvanced = false;

    const roundData = room.rounds[room.currentRoundIndex];
    const correctIndex = roundData?.question?.correctIndex ?? 0;
    const roundIndex = room.currentRoundIndex + 1;

    for (const p of room.players.values()) p.lastCorrect = !!p.hasAnswered && p.lastAnswerIndex === correctIndex;
    const playersList = [...room.players.values()]
      .map(serializePlayer)
      .sort((a, b) => b.score - a.score);

    // results sequence clips on the display: after-round -> reveal -> reaction
    const videos = media.roundVideos(room, playersList);
    // armed first, so the display knows a minigame follows (a pause in the dark before it)
    armMinigame(room, correctIndex, roundIndex);
    // the right answer, shown on the TV results board and on the phones
    const q = roundData?.question;
    const answer = q ? { question: q.text, index: correctIndex, text: q.options?.[correctIndex] ?? "" } : null;
    to(room).emit("scores", { players: playersList, roundIndex, videos, minigameNext: !!room.minigame, answer });
    step(room, `results (${room.minigame ? `then ${room.minigame.minigameId}` : "no minigame"})`);
    watchTv(room, "scoresDone", () => room.gameState === GAME_STATE.SCORES && !room.scoresVideoDone && handleScoresDone(room));
  }

  function advanceRound(room) {
    if (!room || room.roundAdvanced) return;
    room.roundAdvanced = true;
    room.currentRoundIndex++;

    // Everyone died before the final: nobody is left to play for — a draw.
    const everyone = [...room.players.values()];
    if (everyone.length > 0 && everyone.every((p) => p.isGhost)) {
      return finishGame(room, { ending: finalBattle.ENDING.DRAW });
    }

    if (room.currentRoundIndex >= TOTAL_ROUNDS) {
      startFinalBattle(room);
    } else {
      emitQuestionAnnounce(room);
    }
  }

  // --------------------------------------------------------------- final battle
  //
  // Rules live in finalBattle.js (pure). Here: one timer at a time in
  // room.finalBattleTimer (cleared by clearRoomTimers), stage guards against
  // duplicate events, and the wire events.

  function setFinalTimer(room, fn, ms) {
    if (room.finalBattleTimer) clock.cancel(room.finalBattleTimer);
    room.finalBattleTimer = clock.schedule(room, () => {
      room.finalBattleTimer = null;
      fn();
    }, ms);
  }

  // ------------------------------------------------------------ trap cards
  //
  // Rules in finalTraps.js (pure). A hand is player.trapCards (card kinds); only
  // its owner's phone sees it ("finalTrapHand"), everyone sees how many cards
  // each player holds (cardCounts).

  const TRAPS = FINAL.TRAPS;
  const trapRng = (room) => room.trapRng || Math.random;

  function trapHands(room) {
    const hands = new Map();
    for (const p of room.players.values()) {
      if (!Array.isArray(p.trapCards)) p.trapCards = [];
      hands.set(p.id, p.trapCards);
    }
    return hands;
  }

  function sendHand(room, playerId) {
    const p = [...room.players.values()].find((x) => x.id === playerId);
    if (p) emitToPlayer(room, playerId, "finalTrapHand", { cards: [...(p.trapCards || [])] });
  }

  function trapsPublic(room) {
    const cardCounts = {};
    for (const p of room.players.values()) cardCounts[p.id] = (p.trapCards || []).length;
    return { cardCounts, shields: [...(room.finalBattle?.traps?.shields || [])] };
  }

  /** After the intro and after every reveal: the trap phase if anyone can play, else the question. */
  function nextFinalStep(room) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || !race || race.ending) return;
    if (["question", "traps", "trapReveal"].includes(race.stage)) return;
    if (!TRAPS.ENABLED) return startFinalStep(room);
    const eligible = finalTraps.openPick(race, trapHands(room));
    if (eligible.length === 0) {
      finalTraps.closePick(race);
      return startFinalStep(room);
    }
    race.stage = "traps";
    const now = clock.now(room);
    race.trapPhase = { step: race.step + 1, endsAt: now + TRAPS.PICK_MS, pickMs: TRAPS.PICK_MS, eligible, doneIds: [] };
    to(room).emit("finalTrapPick", { ...race.trapPhase, ...trapsPublic(room), serverNow: now });
    setFinalTimer(room, () => endTrapPick(room), TRAPS.PICK_MS);
  }

  /** A phone aims a card: { kind, targetId }. Returns the ack for the phone. */
  function playFinalTrap(room, playerId, data) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || race?.stage !== "traps") return { error: "closed" };
    const r = finalTraps.playCard(race, trapHands(room), playerId, {
      kind: data?.kind,
      targetId: data?.targetId,
    });
    if (!r.ok) return { error: r.reason };
    sendHand(room, playerId);
    trapPickProgress(room);
    return { ok: true, play: finalTraps.publicPlay(r.play) };
  }

  /** "Nothing this time." */
  function passFinalTrap(room, playerId) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || race?.stage !== "traps") return { error: "closed" };
    if (!finalTraps.passPick(race, playerId)) return { error: "already" };
    trapPickProgress(room);
    return { ok: true };
  }

  function trapPickProgress(room) {
    const race = room.finalBattle;
    const pick = race.traps?.pick;
    if (!pick) return;
    race.trapPhase.doneIds = [...pick.done];
    to(room).emit("finalTrapProgress", { step: pick.step, doneIds: [...pick.done], ...trapsPublic(room) });
    if (finalTraps.pickDone(race)) endTrapPick(room);
  }

  /** Choosing is over: the TV shows who aimed at whom; the targets may use «Оберіг». */
  function endTrapPick(room) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || race?.stage !== "traps") return;
    const plays = finalTraps.closePick(race);
    race.trapPhase = null;
    if (plays.length === 0) return startFinalStep(room);
    race.stage = "trapReveal";
    const now = clock.now(room);
    const hands = trapHands(room);
    const canWard = plays.some((pl) => pl.targetId && (hands.get(pl.targetId) || []).includes(finalTraps.CARD.WARD));
    const revealMs = canWard ? TRAPS.REVEAL_MS : Math.max(2500, TRAPS.REVEAL_MS - TRAPS.WARD_MS + 1000);
    race.trapReveal = {
      step: race.step + 1,
      plays,
      wardEndsAt: canWard ? now + TRAPS.WARD_MS : now,
      wardMs: canWard ? TRAPS.WARD_MS : 0,
      revealMs,
    };
    to(room).emit("finalTrapReveal", { ...race.trapReveal, ...trapsPublic(room), serverNow: now });
    setFinalTimer(room, () => startFinalStep(room), revealMs);
  }

  /** A target cancels a card aimed at them (during the reveal). */
  function useFinalWard(room, playerId, playId) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || race?.stage !== "trapReveal") return { error: "closed" };
    if (clock.now(room) > race.trapReveal.wardEndsAt + 400) return { error: "late" };
    const r = finalTraps.useWard(race, trapHands(room), playerId, playId);
    if (!r.ok) return { error: r.reason };
    race.trapReveal.plays = race.trapReveal.plays.map((pl) => (pl.id === r.play.id ? { ...pl, warded: true } : pl));
    sendHand(room, playerId);
    to(room).emit("finalTrapWarded", { playId: r.play.id, by: playerId, plays: race.trapReveal.plays, ...trapsPublic(room) });
    return { ok: true };
  }

  /** The top places of a minigame get their cards (after the results scene, with the rating bonus). */
  function awardTrapCards(room, cardsById = {}) {
    const winners = [];
    for (const [id, kind] of Object.entries(cardsById)) {
      const p = [...room.players.values()].find((x) => x.id === id);
      if (!p) continue;
      if (!Array.isArray(p.trapCards)) p.trapCards = [];
      if (!finalTraps.giveCard(p.trapCards, kind)) continue;
      emitToPlayer(room, id, "trapCardGained", { card: kind, cards: [...p.trapCards] });
      winners.push({ playerId: id, name: p.name });
    }
    if (winners.length) to(room).emit("trapCardAwarded", { winners, cardCounts: trapsPublic(room).cardCounts });
  }

  /** After round 9 (its minigame and lives are already settled). Runs once. */
  function startFinalBattle(room) {
    if (room.gameState === GAME_STATE.FINAL_BATTLE || room.gameState === GAME_STATE.FINISHED)
      return;
    room.gameState = GAME_STATE.FINAL_BATTLE;
    unwatchTv(room); // the final has its own fallbacks
    step(room, "final");
    const race = finalBattle.createRace([...room.players.values()]);
    race.stage = "intro";
    room.finalBattle = race;
    room.finalDeck = getFinalDeck(
      room.categoryId,
      (room.rounds || []).map((r) => r.question?.id).filter(Boolean)
    );

    if (race.participants.length === 0 || room.finalDeck.length === 0) {
      race.ending = finalBattle.ENDING.ALL_CONSUMED;
      return finishGame(room);
    }

    // nobody races empty-handed: whoever won no card all game draws one now
    const catchUpIds =
      TRAPS.ENABLED && TRAPS.CATCH_UP ? finalTraps.dealToEmptyHands(race, trapHands(room), trapRng(room)) : [];

    to(room).emit("finalBattle", {
      stage: "intro",
      ...finalBattle.publicState(race),
      rules: {
        exit: FINAL.EXIT,
        moves: FINAL.MOVES,
        otherMove: FINAL.MOVE_OTHER_CORRECT,
        answerMs: FINAL.ANSWER_MS,
        doorSlam: FINAL.DOOR_SLAM,
        windGap: FINAL.SECOND_WIND_GAP,
        wind: FINAL.SECOND_WIND,
      },
      traps: TRAPS.ENABLED ? { ...trapsPublic(room), catchUpIds } : null,
    });
    if (TRAPS.ENABLED)
      for (const p of room.players.values()) {
        sendHand(room, p.id);
        if (catchUpIds.includes(p.id))
          emitToPlayer(room, p.id, "trapCardGained", { card: p.trapCards[0], cards: [...p.trapCards], gift: true });
      }
    setFinalTimer(room, () => nextFinalStep(room), FINAL.INTRO_MAX_MS);
  }

  /** Display finished the intro (title, line-up, rules, 3-2-1). */
  function handleFinalIntroDone(room) {
    if (room.gameState !== GAME_STATE.FINAL_BATTLE) return;
    if (room.finalBattle?.stage !== "intro") return;
    nextFinalStep(room);
  }

  function startFinalStep(room) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || !race || race.ending) return;
    if (race.stage === "question") return;

    const q = room.finalDeck[race.step % room.finalDeck.length];
    // a final question seen today is not new in the next game either
    if (q?.id && room.categoryId) markPlayed(room.categoryId, [q.id]);
    finalBattle.beginStep(race, q.correctIndex);
    race.stage = "question";
    race.trapReveal = null;
    // the cards that reached this question (Оберіг already took its pick)
    race.stepFx = TRAPS.ENABLED ? finalTraps.stepEffects(race) : {};
    const now = clock.now(room);
    race.question = {
      step: race.step,
      text: q.text,
      options: q.options,
      endsAt: now + FINAL.ANSWER_MS,
      answerMs: FINAL.ANSWER_MS,
      curses: race.stepFx.curses || {},
    };
    to(room).emit("finalQuestion", { ...race.question, serverNow: now });
    setFinalTimer(room, () => resolveFinalStep(room), FINAL.ANSWER_MS);
  }

  /** A phone answers a final question. Only the index is trusted. */
  function submitFinalAnswer(room, playerId, answerIndex) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || race?.stage !== "question") return;
    const { accepted } = finalBattle.submitAnswer(race, playerId, answerIndex);
    if (!accepted) return;
    emitToPlayer(room, playerId, "finalAnswerAck", {
      step: race.step,
      answerIndex: Number(answerIndex),
    });
    to(room).emit("finalAnswerProgress", {
      step: race.step,
      answeredIds: [...race.answers.keys()],
    });
    if (finalBattle.allAnswered(race)) resolveFinalStep(room);
  }

  function resolveFinalStep(room) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || race?.stage !== "question") return;
    race.stage = "reveal";
    const result = finalBattle.resolveStep(race, race.stepFx || {});
    race.stepFx = null;
    if (TRAPS.ENABLED) finalTraps.afterStep(race);
    to(room).emit("finalStepResult", {
      ...result,
      ...finalBattle.publicState(race),
      ...(TRAPS.ENABLED ? trapsPublic(room) : {}),
    });

    if (race.ending) {
      race.stage = "done";
      setFinalTimer(room, () => finishGame(room), FINAL.END_SCENE_MS);
    } else {
      // knocks back need a little longer on the TV
      const extra = result.knocks?.length ? 1500 : 0;
      setFinalTimer(room, () => (result.duelStart ? startDuel(room) : nextFinalStep(room)), FINAL.REVEAL_MS + extra);
    }
  }

  /** Two racers left (or two at the door): a title card, then the race goes on by the same rules. */
  function startDuel(room) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || race?.stage !== "reveal") return;
    race.stage = "duel";
    to(room).emit("finalDuel", { duel: race.duel });
    setFinalTimer(room, () => nextFinalStep(room), FINAL.DUEL_MS);
  }

  /** A player left mid-final: they stop being waited for (darkness takes them). */
  function handleFinalDeparture(room, playerId) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || !race || !playerId) return;
    finalBattle.markDisconnected(race, playerId);
    if (race.stage === "traps" && finalTraps.pickDone(race)) return endTrapPick(room);
    if (race.stage !== "question") return;
    const nobodyLeft = race.participants.every((p) => p.status !== "racing" || p.disconnected);
    if (nobodyLeft || finalBattle.allAnswered(race)) resolveFinalStep(room);
  }

  /** A player whose phone dropped mid-final came back: they race again. */
  function handleFinalReturn(room, playerId) {
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || !race || !playerId) return;
    finalBattle.markReconnected(race, playerId);
  }

  /**
   * The final as one phone should see it right now — for a phone that reloaded or
   * lost its connection mid-final and missed "finalBattle" / "finalQuestion".
   */
  function finalSnapshot(room, playerId) {
    // the race ended while this screen was away: hand it the outcome it missed
    if (room.gameState === GAME_STATE.FINISHED && room.finishedPayload)
      return { stage: "finished", finished: room.finishedPayload, serverNow: clock.now(room) };
    const race = room.finalBattle;
    if (room.gameState !== GAME_STATE.FINAL_BATTLE || !race) return null;
    const open = race.stage === "question" && race.open && race.question;
    const mine = open ? race.answers.get(playerId) : null;
    const me = playerId ? [...room.players.values()].find((p) => p.id === playerId) : null;
    return {
      stage: race.stage,
      ...finalBattle.publicState(race),
      question: open ? race.question : null,
      myAnswer: mine ? Number(mine.answerIndex) : null,
      ...(TRAPS.ENABLED
        ? {
            ...trapsPublic(room),
            trapPhase: race.stage === "traps" ? race.trapPhase : null,
            trapReveal: race.stage === "trapReveal" ? race.trapReveal : null,
            myCards: me ? [...(me.trapCards || [])] : null,
          }
        : {}),
      serverNow: clock.now(room),
    };
  }

  /** Final standings when the game ends without a race (everyone died before it). */
  function standingsWithoutRace(room) {
    return [...room.players.values()]
      .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))
      .map((p, i) => ({
        place: i + 1,
        id: p.id,
        name: p.name,
        characterSlot: p.characterSlot ?? 1,
        wasGhost: !!p.isGhost,
        score: p.score,
        start: null,
        pos: 0,
        status: "consumed",
        consumedAtStep: null,
        disconnected: false,
      }));
  }

  function finishGame(room, opts = {}) {
    if (room.gameState === GAME_STATE.FINISHED) return;
    if (room.finalBattleTimer) {
      clock.cancel(room.finalBattleTimer);
      room.finalBattleTimer = null;
    }
    room.gameState = GAME_STATE.FINISHED;
    unwatchTv(room);
    step(room, "game over");
    const race = opts.ending ? null : room.finalBattle;
    // kept: a screen that was offline when it went out gets it on resume / finalSync
    room.finishedPayload = {
      players: getPlayersList(room).sort((a, b) => b.score - a.score),
      winnerId: race?.winnerId || null,
      ending: opts.ending || race?.ending || null,
      standings: race ? finalBattle.standings(race) : standingsWithoutRace(room),
    };
    to(room).emit("gameFinished", room.finishedPayload);
  }

  // ------------------------------------------------------------------ minigame
  //
  // phases.js drives a generic lifecycle; the behaviour lives in
  // server/minigames/<id>.js. A minigame def may implement any of:
  //   buildContest(ctx)  onStart(mg,ctx)  onSync(mg,nowTs,ctx)
  //   onClientEvent(mg,playerId,name,data,ctx)  onDisplayEvent(mg,name,data,ctx)
  //   onPlayerLeft(mg,playerId,ctx)  resolveLosers(mg)  resolveWinner(mg)  buildResults(mg)
  //   clientScored: true   (phones report a final score via "trueFalseScore")

  /** Helpers handed to minigame hooks so they can emit + schedule without `io`. */
  function minigameCtx(room) {
    return {
      now: () => clock.now(room),
      players: () =>
        [...room.players.values()].map((p) => ({
          id: p.id,
          name: p.name,
          lives: p.lives ?? LIVES_PER_PLAYER,
          characterSlot: p.characterSlot ?? 1,
          disconnected: !!p.disconnected, // the phone dropped (it may come back)
        })),
      emitAll: (event, data) => to(room).emit(event, data),
      // the TV only (e.g. what the players must not see on their phones)
      emitDisplay: (event, data) => {
        if (room.displaySocketId) io.to(room.displaySocketId).emit(event, data);
      },
      emitPlayer: (playerId, event, data) => {
        for (const [sid, p] of room.players) {
          if (p.id === playerId) {
            io.to(sid).emit(event, data);
            return;
          }
        }
      },
      // one pending minigame timer at a time (cleared on room teardown)
      setTimer: (fn, ms) => {
        if (!room.minigame) return;
        if (room.minigame.playTimer) clock.cancel(room.minigame.playTimer);
        room.minigame.playTimer = clock.schedule(room, fn, Math.max(0, ms));
      },
      scheduleResolve: (ms) => {
        if (!room.minigame) return;
        if (room.minigame.playTimer) clock.cancel(room.minigame.playTimer);
        room.minigame.playTimer = clock.schedule(room, 
          () => resolveMinigame(room),
          Math.max(0, ms)
        );
      },
      resolveNow: () => resolveMinigame(room),
    };
  }

  function clearMinigame(room) {
    const mg = room.minigame;
    if (mg?.timeoutHandle) clock.cancel(mg.timeoutHandle);
    if (mg?.playTimer) clock.cancel(mg.playTimer);
    room.minigame = null;
  }

  /** Build (but don't start) the first matching minigame for the round that ended. */
  function armMinigame(room, correctIndex, roundIndex) {
    clearMinigame(room);

    // Ghosts sit minigames out (they can't lose a life twice, nor soak up a
    // living player's loss). With a single survivor there is no contest.
    const living = [...room.players.values()].filter((p) => !p.isGhost);
    if (living.length < 2) return;

    // A minigame only follows a round somebody got wrong.
    const wrong = (p) => !(p.hasAnswered && p.lastAnswerIndex === correctIndex);
    if (!living.some(wrong)) return;

    // Up to SMALL_GAME_MAX_PLAYERS alive (today: the whole room) everybody plays —
    // each module sees every living player as "wrong", so all of them take part —
    // but the ones who answered right are protected: the minigame can't take their
    // life. Bigger game: only the wrong ones play — also in the minigames that
    // would otherwise take everybody alive (bomb, tune, math rush).
    const everyonePlays = living.length <= SMALL_GAME_MAX_PLAYERS;
    const protectedIds = everyonePlays ? living.filter((p) => !wrong(p)).map((p) => p.id) : [];
    const pool = everyonePlays
      ? living.map((p) => ({ ...p, hasAnswered: true, lastAnswerIndex: (correctIndex + 1) % 4 }))
      : living.filter(wrong);

    room.minigameHistory ??= [];
    let categoryName;
    try {
      categoryName = room.categoryId ? store.getCategory(room.categoryId)?.name : undefined;
    } catch {
      categoryName = undefined; // no category: every minigame may play
    }
    const candidates = minigames.selectForRound(roundIndex, room.minigameHistory, Math.random, { categoryName, laps: usage.laps("minigames") });
    for (const def of candidates) {
      const contest = def.buildContest({
        players: pool,
        correctIndex,
        roundIndex,
        difficulty: room.difficulty, // e.g. the memory level follows it
      });
      // e.g. «Перетягни канат» with an odd number of wrong players: try the next one
      if (!contest || !contest.contestantIds || contest.contestantIds.length === 0) continue;
      room.minigame = {
        ...contest,
        def,
        scores: new Map(), // playerId -> score (clientScored path)
        resolved: false,
        startEmitted: false,
        syncReceived: false,
        livesApplied: false,
        pendingLoserIds: [],
        protectedIds, // answered the round right: can't lose a life in this minigame
        startedAtTs: null,
        timeoutHandle: null,
        playTimer: null,
      };
      room.minigameHistory.push(def.ID); // no repeats within the game
      if (!process.env.MINIGAME_DEMO && !def.EVERY_GAME) usage.markLap("minigames", def.ID); // nor in the next games, until all have been played
      def.onStart?.(room.minigame, minigameCtx(room));
      logMinigame(room, roundIndex, `${def.ID} (${contest.contestantIds.length} play${everyonePlays ? ", everyone" : ""})`);
      return;
    }
    logMinigame(
      room,
      roundIndex,
      `none — no candidate could start (alive ${living.length}, wrong ${living.filter(wrong).length}, tried: ${candidates.map((d) => d.ID).join(", ") || "-"}, played: ${room.minigameHistory.join(", ") || "-"})`
    );
  }

  /** One line per round in the server log: which minigame, or why none (for chasing "it didn't start"). */
  function logMinigame(room, roundIndex, what) {
    if (process.env.NODE_ENV === "test") return;
    console.log(`[minigame] room ${room.code} round ${roundIndex}: ${what}`);
  }

  function startMinigame(room) {
    const mg = room.minigame;
    if (!mg || mg.resolved || mg.startEmitted) return;
    mg.startEmitted = true;
    step(room, `minigame ${mg.minigameId} starts`);
    watchTv(room, "trueFalseSync", () => syncMinigame(room));

    to(room).emit("trueFalseStart", {
      minigameId: mg.minigameId,
      roundIndex: mg.roundIndex,
      contestantIds: mg.contestantIds,
      mode: mg.mode,
      ...(mg.def.startPayload?.(mg) || {}),
    });

    if (!mg.timeoutHandle) {
      mg.timeoutHandle = clock.schedule(room, 
        () => resolveMinigame(room),
        mg.def.TOTAL_DURATION_MS
      );
    }
  }

  /** Display asks for a shared clock so every device runs the same 3-2-1. */
  function syncMinigame(room) {
    const mg = room.minigame;
    if (!mg || mg.resolved || mg.syncReceived) return;
    mg.syncReceived = true;
    unwatchTv(room);
    // the minigame's own clock starts now (its 3-2-1, its round): so does its hard stop.
    // Counted from the start event it fired too early whenever the TV took a moment to
    // load its video — e.g. «Правда/Брехня» closed before the phones sent their scores.
    if (mg.timeoutHandle) clock.cancel(mg.timeoutHandle);
    mg.timeoutHandle = clock.schedule(room, () => resolveMinigame(room), mg.def.TOTAL_DURATION_MS);
    step(room, `minigame ${mg.minigameId} running`);
    const now = clock.now(room);
    mg.startedAtTs = now;
    to(room).emit("trueFalseSync", { startedAtTs: now, serverTime: now });
    mg.def.onSync?.(mg, now, minigameCtx(room));
  }

  /** clientScored minigames (True/False): a phone reports its final score. */
  function submitMinigameScore(room, playerId, rawScore) {
    const mg = room.minigame;
    if (!mg || mg.resolved || !mg.def.clientScored || !playerId) return;
    if (!mg.contestantIds.includes(playerId)) return;

    const score = Number.isFinite(Number(rawScore))
      ? Math.max(0, Math.floor(Number(rawScore)))
      : 0;
    mg.scores.set(playerId, score);

    if (mg.scores.size >= mg.contestantIds.length) resolveMinigame(room);
  }

  /** Server-authoritative minigames: a "minigame:*" event from a player. */
  function handleMinigameEvent(room, playerId, name, data) {
    const mg = room.minigame;
    if (!mg || mg.resolved || !mg.def.onClientEvent || !playerId) return;
    if (!mg.contestantIds.includes(playerId)) return;
    mg.def.onClientEvent(mg, playerId, name, data || {}, minigameCtx(room));
  }

  /** The display reports something only it knows (audio loaded / failed…). */
  function handleMinigameDisplayEvent(room, name, data) {
    const mg = room.minigame;
    if (!mg || mg.resolved || !mg.def.onDisplayEvent) return;
    mg.def.onDisplayEvent(mg, name, data || {}, minigameCtx(room));
  }

  /**
   * A phone or the TV (re)opened the running minigame — a reload, a dropped
   * connection, a phone call: send it the minigame as it is now, only to it
   * (`send`). playerId is null for the TV. Minigames with their own "x:hello"
   * (HELLO) answer through it; the rest through onHello.
   */
  function minigameHello(room, playerId, send) {
    const mg = room.minigame;
    if (room.gameState !== GAME_STATE.SCORES || !mg || !mg.startEmitted || mg.resolved) return;
    const ctx = minigameCtx(room);
    if (mg.def.onHello) return mg.def.onHello(mg, send, ctx, playerId);
    if (playerId == null && mg.def.onDisplayHello) return mg.def.onDisplayHello(mg, send, ctx);
    if (!mg.def.HELLO) return;
    if (playerId == null) mg.def.onDisplayEvent?.(mg, mg.def.HELLO, {}, ctx);
    else if (mg.contestantIds.includes(playerId)) mg.def.onClientEvent?.(mg, playerId, mg.def.HELLO, {}, ctx);
  }

  /** A contestant left the room while a minigame runs (e.g. the bomb holder). */
  function handleMinigameDeparture(room, playerId) {
    const mg = room.minigame;
    if (!mg || mg.resolved || !mg.def.onPlayerLeft || !playerId) return;
    mg.def.onPlayerLeft(mg, playerId, minigameCtx(room));
  }

  /** Score the contest and broadcast results. Lives are NOT applied yet. */
  function resolveMinigame(room) {
    const mg = room.minigame;
    if (!mg || mg.resolved) return;
    if (mg.timeoutHandle) {
      clock.cancel(mg.timeoutHandle);
      mg.timeoutHandle = null;
    }
    if (mg.playTimer) {
      clock.cancel(mg.playTimer);
      mg.playTimer = null;
    }
    mg.resolved = true;
    unwatchTv(room); // (a minigame that ends before its sync: the sync wait is over)
    watchTv(room, "trueFalseResultsSceneDone", () => room.gameState === GAME_STATE.SCORES && applyMinigameLives(room));
    // who lost the minigame (for the rating) / who actually loses a life (not the protected)
    mg.minigameLoserIds = mg.def.resolveLosers(mg) || [];
    const shielded = new Set(mg.protectedIds || []);
    mg.pendingLoserIds = mg.minigameLoserIds.filter((id) => !shielded.has(id));
    mg.pendingWinnerId = mg.def.resolveWinner?.(mg) || null;

    const namesById = {};
    const livesById = {};
    for (const p of room.players.values()) {
      namesById[p.id] = p.name;
      livesById[p.id] = p.lives ?? LIVES_PER_PLAYER;
    }
    const extra = mg.def.buildResults ? mg.def.buildResults(mg) : {};
    // the top places each draw their own trap card for the final (given with the bonus, after the scene)
    mg.pendingTrapCards = {};
    if (TRAPS.ENABLED) for (const id of cardWinners(mg, extra)) mg.pendingTrapCards[id] = finalTraps.drawCard(trapRng(room));

    // kept for a TV that reloads before the results scene is over (displayMinigameSnapshot)
    mg.resultsPayload = {
      minigameId: mg.minigameId,
      roundIndex: mg.roundIndex,
      mode: mg.mode,
      contestantIds: mg.contestantIds,
      loserIds: mg.pendingLoserIds,
      namesById,
      livesById,
      minigameScores: extra.minigameScores || {},
      ...extra,
      bonusWinnerId: mg.pendingWinnerId,
      bonusPoints: mg.pendingWinnerId ? MINIGAME_WIN_BONUS : 0,
      trapCardWinnerIds: Object.keys(mg.pendingTrapCards),
      safePoints: MINIGAME_SAFE_POINTS, // every other contestant who kept their life
    };
    to(room).emit("trueFalseResults", mg.resultsPayload);
    to(room).emit("playersUpdate", { players: getPlayersList(room) });
  }

  /**
   * After the aftermath scene: winner bonus, take the lives (0 -> ghost), then
   * advance the round. Guarded by livesApplied, so it all happens once.
   */
  function applyMinigameLives(room) {
    const mg = room.minigame;
    if (!mg || !mg.resolved || mg.livesApplied) return;
    mg.livesApplied = true;
    unwatchTv(room);
    step(room, `minigame ${mg.minigameId} over (lost a life: ${mg.pendingLoserIds.length})`);

    const playerById = (id) => [...room.players.values()].find((p) => p.id === id);

    // rating: the winner +MINIGAME_WIN_BONUS, every other contestant who kept their life +MINIGAME_SAFE_POINTS
    if (mg.pendingWinnerId) awardScore(playerById(mg.pendingWinnerId), MINIGAME_WIN_BONUS);
    awardTrapCards(room, mg.pendingTrapCards);
    const losers = new Set(mg.minigameLoserIds || mg.pendingLoserIds);
    for (const id of mg.contestantIds || []) {
      if (id === mg.pendingWinnerId || losers.has(id)) continue;
      awardScore(playerById(id), MINIGAME_SAFE_POINTS);
    }

    for (const id of mg.pendingLoserIds) {
      const p = playerById(id);
      if (!p || p.isGhost) continue;
      p.lives = Math.max(0, (p.lives ?? LIVES_PER_PLAYER) - 1);
      if (p.lives === 0) {
        p.isGhost = true;
        p.diedAtRound = mg.roundIndex ?? room.currentRoundIndex + 1;
      }
    }
    to(room).emit("playersUpdate", { players: getPlayersList(room) });

    const scoresVideoWasDone = room.scoresVideoDone;
    clearMinigame(room);
    if (scoresVideoWasDone) advanceRound(room);
  }

  /** Display finished the score video. */
  function handleScoresDone(room) {
    if (room.gameState !== GAME_STATE.SCORES) return;
    unwatchTv(room);
    room.scoresVideoDone = true;

    const mg = room.minigame;
    if (mg && !mg.resolved) return startMinigame(room);
    if (mg && mg.resolved && !mg.livesApplied) return; // waiting on aftermath scene
    advanceRound(room);
  }

  /**
   * Everything a phone that came back (reload / dropped connection) needs to
   * draw the current moment: the phase, the open question and its time left,
   * a running minigame. Then the normal events take over.
   */
  function resumeSnapshot(room, player) {
    const snap = {
      gameState: room.gameState,
      roundIndex: room.currentRoundIndex + 1,
      question: null,
      answerMsLeft: 0,
      answered: !!player.hasAnswered,
      answerIndex: player.hasAnswered ? player.lastAnswerIndex : null,
      minigame: null,
      finished: room.gameState === GAME_STATE.FINISHED ? room.finishedPayload || null : null,
    };
    if (room.gameState === GAME_STATE.ANSWER_PHASE) {
      snap.question = room.rounds[room.currentRoundIndex]?.question || null;
      snap.answerMsLeft = Math.max(0, (room.answerEndsAt || 0) - clock.now(room));
      snap.answerMs = ANSWER_TIMER_MS;
    }
    const mg = room.minigame;
    if (room.gameState === GAME_STATE.SCORES && mg && mg.startEmitted && !mg.livesApplied) {
      snap.minigame = {
        minigameId: mg.minigameId,
        roundIndex: mg.roundIndex,
        contestantIds: mg.contestantIds,
        mode: mg.mode,
        ...(mg.def.startPayload?.(mg) || {}),
        // the phone missed "trueFalseSync" while it was away: without it its 3-2-1 never starts
        startedAtTs: mg.startedAtTs ?? null,
        serverNow: clock.now(room),
        // the minigame is over and its results are on the TV: the phone shows them too
        results: mg.resolved ? mg.resultsPayload || null : null,
      };
    }
    return snap;
  }

  /**
   * The minigame as a TV that reloaded mid-way should mount it again: which one,
   * who plays, its start payload, its clock (the sync) — or its results, while
   * the results scene is still due. The minigame itself then sends its own state
   * on the TV's hello (never a new deal). null when no minigame is on.
   */
  function displayMinigameSnapshot(room) {
    const mg = room.minigame;
    if (room.gameState !== GAME_STATE.SCORES || !mg || !mg.startEmitted || mg.livesApplied) return null;
    return {
      minigameId: mg.minigameId,
      roundIndex: mg.roundIndex,
      contestantIds: mg.contestantIds,
      mode: mg.mode,
      ...(mg.def.startPayload?.(mg) || {}),
      startedAtTs: mg.startedAtTs ?? null,
      serverNow: clock.now(room),
      results: mg.resolved ? mg.resultsPayload || null : null,
    };
  }

  return {
    resumeSnapshot,
    displayMinigameSnapshot,
    finalSnapshot,
    minigameCtxFor: (room) => minigameCtx(room),
    minigameHello,
    handleMinigameDeparture,
    startGame,
    emitQuestionAnnounce,
    emitQuestionPlay,
    startAnswerPhase,
    checkAnswers,
    checkAllAnswered,
    submitAnswer,
    emitScores,
    advanceRound,
    awardScore,
    startFinalBattle,
    handleFinalIntroDone,
    playFinalTrap,
    passFinalTrap,
    useFinalWard,
    submitFinalAnswer,
    resolveFinalStep,
    handleFinalDeparture,
    handleFinalReturn,
    finishGame,
    handleScoresDone,
    startMinigame,
    syncMinigame,
    submitMinigameScore,
    handleMinigameEvent,
    handleMinigameDisplayEvent,
    resolveMinigame,
    applyMinigameLives,
  };
};
