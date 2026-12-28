/**
 * Socket.IO wiring. Three groups of events:
 *   lobby     — createRoom / joinRoom / start intro / rules
 *   gameplay  — phase *Done handshakes + answers
 *   minigame  — sync / score / aftermath handshakes
 *   final     — intro handshake + race answers
 *
 * All game logic lives in phases.js; handlers only validate the socket and
 * forward to it.
 */
const {
  MAX_PLAYERS,
  INTRO_DURATION_MS,
  GAME_STATE,
  RECONNECT_GRACE_MS,
  TEST_BOTS,
  FINAL,
} = require("./config");
const {
  createRoom,
  getRoom,
  deleteRoom,
  roomIsFull,
  addPlayer,
  rekeyPlayer,
  takenSlots,
  getPlayersList,
} = require("./rooms");
const { categoryReadiness, normalizeGameDifficulty, NOT_ENOUGH_MESSAGE } = require("./questions");
const store = require("./content/store");
const clock = require("./clock");
const reactions = require("./reactions");
const bots = TEST_BOTS ? require("./bots") : null;

module.exports = function registerHandlers(io) {
  const phases = require("./phases")(io);

  /** Resolve the room's category, falling back to the first ready active one. */
  function resolveCategoryId(requestedId) {
    const active = store.getPublicCategories();
    if (requestedId && active.some((c) => c.id === requestedId)) return requestedId;
    const ready = active.find(
      (c) => c.questionCount >= 0 && categoryReadiness(c.id).ok
    );
    return (ready || active[0] || {}).id || null;
  }

  io.on("connection", (socket) => {
    const roomOf = () => getRoom(socket.roomCode);
    const playerOf = (room) => room?.players.get(socket.id) || null;
    const isAdmin = (room) => !!playerOf(room)?.isAdmin;

    // Game events that arrive while the room is paused (a display video that
    // ended right at the pause, a late answer, a minigame action) are queued and
    // replayed on resume, in order — nothing is lost and nothing runs frozen.
    const onGame = (event, fn) =>
      socket.on(event, (...args) => {
        const room = roomOf();
        if (room && clock.isPaused(room)) {
          room.deferredWhilePaused.push(() => fn(...args));
          return;
        }
        fn(...args);
      });

    // ------------------------------------------------------------------ lobby

    socket.on("createRoom", (data, callback) => {
      // a double click on the TV: the room of the first one is empty, drop it
      const old = roomOf();
      if (old && socket.isDisplay && old.displaySocketId === socket.id && old.players.size === 0) deleteRoom(old.code);
      const categoryId = resolveCategoryId(data?.categoryId);
      const difficulty = normalizeGameDifficulty(data?.difficulty);
      const room = createRoom(socket.id, categoryId, difficulty);
      socket.join(room.code);
      socket.roomCode = room.code;
      socket.isDisplay = true;
      const category = store.getCategory(categoryId);
      callback?.({
        roomCode: room.code,
        displayToken: room.displayToken,
        players: [],
        gameState: room.gameState,
        categoryId,
        categoryName: category ? category.name : null,
        difficulty,
      });
    });

    socket.on("selectCategory", (data) => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.WAITING) return;
      if (!(isAdmin(room) || socket.isDisplay)) return;
      const categoryId = resolveCategoryId(data?.categoryId);
      room.categoryId = categoryId;
      const category = store.getCategory(categoryId);
      io.to(room.code).emit("categorySelected", {
        categoryId,
        categoryName: category ? category.name : null,
      });
    });

    socket.on("joinRoom", (data, callback) => {
      const code = String(data?.roomCode || "")
        .replace(/\D/g, "")
        .padStart(4, "0")
        .slice(0, 4);
      const room = getRoom(code);

      if (!room) return callback?.({ error: "Кімнату не знайдено" });
      // a double tap on «Грати за цього!»: the seat is already theirs (a second one would take another character)
      const seated = room.players.get(socket.id);
      if (!seated && roomIsFull(room))
        return callback?.({
          error: `Кімната заповнена (макс. ${MAX_PLAYERS} гравців)`,
        });
      if (room.gameState !== GAME_STATE.WAITING)
        return callback?.({ error: "Гра вже почалася" });

      const player = seated || addPlayer(room, socket.id, data?.playerName, data?.characterSlot);
      if (bots && data?.botKey === bots.KEY) {
        player.isBot = true;
        player.isAdmin = false;
      }
      socket.join(code);
      socket.roomCode = code;
      socket.playerId = player.id;

      const players = getPlayersList(room);
      const category = store.getCategory(room.categoryId);
      callback?.({
        roomCode: code,
        playerId: player.id,
        token: player.token, // the phone keeps it to come back after a reload
        characterSlot: player.characterSlot,
        players,
        gameState: room.gameState,
        isAdmin: player.isAdmin,
        categoryId: room.categoryId,
        categoryName: category ? category.name : null,
      });
      io.to(code).emit("playerJoined", { players });
    });

    // TEST MODE: the admin adds / removes bots while the room waits for players
    socket.on("addBot", (data, callback) => {
      const room = roomOf();
      if (!bots) return callback?.({ error: "Боти вимкнені" });
      if (!room || room.gameState !== GAME_STATE.WAITING || room.introStarted || !isAdmin(room))
        return callback?.({ error: "Бота можна додати лише в лобі" });
      if (roomIsFull(room)) return callback?.({ error: `Кімната заповнена (макс. ${MAX_PLAYERS} гравців)` });
      bots
        .addBot(room.code)
        .then((id) => callback?.({ ok: true, playerId: id }))
        .catch((e) => callback?.({ error: e.message }));
    });
    socket.on("removeBot", (data) => {
      const room = roomOf();
      if (!bots || !room || room.gameState !== GAME_STATE.WAITING || !isAdmin(room)) return;
      const target = [...room.players.values()].find((p) => p.id === data?.playerId && p.isBot);
      if (target) bots.removeBot(target.id);
    });

    socket.on("startIntro", (data) => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.WAITING || !isAdmin(room)) return;

      if (data?.categoryId) room.categoryId = resolveCategoryId(data.categoryId);

      const readiness = categoryReadiness(room.categoryId);
      if (!readiness.ok) {
        io.to(room.code).emit("gameError", {
          message: NOT_ENOUGH_MESSAGE,
          available: readiness.available,
          needed: readiness.needed,
        });
        return;
      }

      room.introStarted = true;
      // Dev/demo only (MINIGAME_DEMO=…): no intro / rules video, straight into round 1.
      if (process.env.MINIGAME_DEMO) {
        phases.startGame(room);
        return;
      }
      io.to(room.code).emit("showIntro");

      if (room.introTimer) clock.cancel(room.introTimer);
      room.introTimer = clock.schedule(room, () => {
        if (room.gameState === GAME_STATE.WAITING && room.players.size >= 1) {
          room.introTimer = null;
          phases.startGame(room);
        }
      }, INTRO_DURATION_MS);
    });

    onGame("startGame", () => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.WAITING) return;
      if (!(isAdmin(room) || socket.isDisplay) || room.players.size < 1) return;
      if (room.introTimer) {
        clock.cancel(room.introTimer);
        room.introTimer = null;
      }
      phases.startGame(room);
    });

    onGame("introEnded", () => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.WAITING) return;
      if (!socket.isDisplay || room.players.size < 1) return;
      if (room.introTimer) {
        clock.cancel(room.introTimer);
        room.introTimer = null;
      }
      phases.startGame(room);
    });

    // Admin's phone: skip the cinematic intro (the display jumps to the rules video)
    onGame("skipIntro", () => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.WAITING || !room.introStarted || !isAdmin(room)) return;
      io.to(room.code).emit("skipIntro");
    });

    onGame("skipRules", () => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.WAITING || !isAdmin(room)) return;
      io.to(room.code).emit("skipRules");
    });

    onGame("rulesStarted", () => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.WAITING || !socket.isDisplay)
        return;
      room.rulesStarted = true; // a phone that reconnects now gets the «Пропустити правила» screen back
      io.to(room.code).emit("rulesStarted");
    });

    // --------------------------------------------------------------- gameplay

    onGame("questionAnnounceDone", () => {
      const room = roomOf();
      if (!room || !socket.isDisplay) return;
      if (room.gameState === GAME_STATE.QUESTION_ANNOUNCE)
        phases.emitQuestionPlay(room);
    });

    onGame("questionPlayDone", () => {
      const room = roomOf();
      if (!room || !socket.isDisplay) return;
      if (room.gameState !== GAME_STATE.QUESTION_PLAY) return;
      // Round 1 transitions on its own fixed timer.
      if (room.currentRoundIndex === 0) return;
      phases.startAnswerPhase(room);
    });

    onGame("answer", (data, callback) => {
      const ack = typeof callback === "function" ? callback : () => {};
      const room = roomOf();
      if (!room) return ack({ error: "no-seat" });
      ack(phases.submitAnswer(room, socket.id, data?.answerIndex) || { error: "closed" });
    });

    onGame("scoresDone", () => {
      const room = roomOf();
      if (!room || !socket.isDisplay) return;
      phases.handleScoresDone(room);
    });

    // ------------------------------------------------------------ final race

    onGame("finalBattleIntroDone", () => {
      const room = roomOf();
      if (!room || !socket.isDisplay) return;
      phases.handleFinalIntroDone(room);
    });

    // a phone (re)joining the final asks for the race and the open question
    socket.on("finalSync", (data, callback) => {
      const room = roomOf();
      const player = playerOf(room);
      if (!room || (!player && !socket.isDisplay)) return callback?.(null);
      callback?.(phases.finalSnapshot(room, player?.id ?? null));
    });

    // trap cards: aim one before a question, pass, or cancel one aimed at you (Оберіг)
    onGame("finalTrapPlay", (data, callback) => {
      const room = roomOf();
      const ack = typeof callback === "function" ? callback : () => {};
      if (!room || room.gameState !== GAME_STATE.FINAL_BATTLE) return ack({ error: "closed" });
      ack(phases.playFinalTrap(room, socket.playerId, data));
    });
    onGame("finalTrapPass", (data, callback) => {
      const room = roomOf();
      const ack = typeof callback === "function" ? callback : () => {};
      if (!room || room.gameState !== GAME_STATE.FINAL_BATTLE) return ack({ error: "closed" });
      ack(phases.passFinalTrap(room, socket.playerId));
    });
    onGame("finalTrapWard", (data, callback) => {
      const room = roomOf();
      const ack = typeof callback === "function" ? callback : () => {};
      if (!room || room.gameState !== GAME_STATE.FINAL_BATTLE) return ack({ error: "closed" });
      ack(phases.useFinalWard(room, socket.playerId, data?.playId ?? null));
    });

    onGame("finalAnswer", (data) => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.FINAL_BATTLE) return;
      phases.submitFinalAnswer(room, socket.playerId, data?.answerIndex);
    });

    // Dev/demo only (FINAL_DEMO=1, or test mode with bots): jump from the lobby
    // straight into the final with made-up ratings and a few ghosts.
    if (process.env.FINAL_DEMO === "1" || TEST_BOTS) {
      onGame("debugStartFinal", () => {
        const room = roomOf();
        if (!room || room.gameState !== GAME_STATE.WAITING) return;
        if (!(isAdmin(room) || socket.isDisplay) || room.players.size < 1) return;
        const list = [...room.players.values()];
        list.forEach((p, i) => {
          p.score = [72, 41, 90, 20, 61, 0, 51, 31][i % 8];
          if (i % 3 === 2) {
            p.lives = 0;
            p.isGhost = true;
            p.diedAtRound = 5 + (i % 4);
          } else {
            p.lives = 1 + (i % 3);
          }
        });
        room.rounds = [];
        // trap cards to try out: two random ones each (as if they had won minigames)
        const { drawCard } = require("./finalTraps");
        list.forEach((p) => (p.trapCards = [drawCard(), drawCard()]));
        phases.startFinalBattle(room);
      });
    }

    // --------------------------------------------------------------- minigame

    onGame("trueFalseSync", () => {
      const room = roomOf();
      if (!room || !socket.isDisplay || room.gameState !== GAME_STATE.SCORES)
        return;
      phases.syncMinigame(room);
    });

    // Реакції: a phone taps an emoji and it flies across the TV (rate limited per player)
    socket.on("reaction", (data, callback) => {
      const room = roomOf();
      const player = playerOf(room);
      if (!room || !player || socket.isDisplay) return callback?.({ ok: false });
      const res = reactions.react(room, player, String(data?.emoji || ""));
      if (res.ok) io.to(room.code).emit("reaction", res.reaction);
      callback?.({ ok: res.ok, retryInMs: res.retryInMs || 0 });
    });

    // «Мої картки»: the trap cards this player won in minigames. Only to the player's
    // own phone (the ack goes to this socket alone); the TV and the others never get it.
    socket.on("myTrapCards", (_data, callback) => {
      const room = roomOf();
      const player = playerOf(room);
      if (typeof callback !== "function") return;
      if (!room || !player || socket.isDisplay || !FINAL?.TRAPS?.ENABLED) return callback({ ok: false, cards: [] });
      callback({ ok: true, cards: [...(player.trapCards || [])] });
    });

    // a minigame was (re)mounted on a phone or the TV: send it the state as it is now
    socket.on("minigameHello", () => {
      const room = roomOf();
      if (!room) return;
      if (socket.isDisplay) return phases.minigameHello(room, null, (ev, d) => socket.emit(ev, d));
      const player = playerOf(room);
      if (player) phases.minigameHello(room, player.id, (ev, d) => socket.emit(ev, d));
    });

    onGame("trueFalseScore", (data) => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.SCORES) return;
      phases.submitMinigameScore(room, socket.playerId, data?.score);
    });

    // Server-authoritative minigames (Math Rush answers, RPS choices, …).
    onGame("minigameEvent", (msg) => {
      const room = roomOf();
      if (!room || room.gameState !== GAME_STATE.SCORES) return;
      phases.handleMinigameEvent(room, socket.playerId, msg?.name, msg?.data);
    });

    // the TV reports things only it knows (e.g. «Вгадай мелодію»: songs loaded / audio failed)
    onGame("minigameDisplayEvent", (msg) => {
      const room = roomOf();
      if (!room || !socket.isDisplay || room.gameState !== GAME_STATE.SCORES) return;
      phases.handleMinigameDisplayEvent(room, msg?.name, msg?.data);
    });

    onGame("trueFalseResultsSceneDone", () => {
      const room = roomOf();
      if (!room || !socket.isDisplay || room.gameState !== GAME_STATE.SCORES)
        return;
      phases.applyMinigameLives(room);
    });

    // ------------------------------------------------------------------ pause
    // Only the room admin (first player) pauses/resumes, any time after the
    // intro has started and until the game is finished.

    const canPause = (room) =>
      room.gameState !== GAME_STATE.FINISHED &&
      (room.gameState !== GAME_STATE.WAITING || room.introStarted);

    socket.on("pauseGame", () => {
      const room = roomOf();
      if (!room || !isAdmin(room) || !canPause(room)) return;
      if (!clock.pause(room)) return;
      console.log(`[game] room ${room.code}: paused by ${playerOf(room)?.name || "?"}`);
      io.to(room.code).emit("gamePaused", { by: playerOf(room)?.name || null });
    });

    // the admin (phone) or the TV ends the game from the pause screen: everybody back to the start
    socket.on("abortGame", () => {
      const room = roomOf();
      if (!room || !(isAdmin(room) || socket.isDisplay) || !clock.isPaused(room)) return;
      io.to(room.code).emit("gameAborted", { by: playerOf(room)?.name || null });
      bots?.removeAll(room.code);
      deleteRoom(room.code); // clears every timer
      io.in(room.code).socketsLeave(room.code);
    });

    socket.on("resumeGame", () => {
      const room = roomOf();
      if (!room || !isAdmin(room) || !clock.isPaused(room)) return;
      const pausedMs = clock.resume(room);
      console.log(`[game] room ${room.code}: resumed after ${Math.round(pausedMs / 1000)}s`);
      io.to(room.code).emit("gameResumed", { pausedMs });
      for (const fn of room.deferredWhilePaused.splice(0)) fn();
    });

    // Phone, before joining: which characters are already taken in that room.
    socket.on("roomSlots", (data, callback) => {
      const code = String(data?.roomCode || "").replace(/\D/g, "").padStart(4, "0").slice(0, 4);
      const room = getRoom(code);
      // a teacher's test under this code: the phone goes to the test page instead
      if (!room && require("./exam").isJoinable(code)) return callback?.({ exam: true, roomCode: code });
      if (!room) return callback?.({ error: "Кімнату не знайдено" });
      if (roomIsFull(room)) return callback?.({ error: `Кімната заповнена (макс. ${MAX_PLAYERS} гравців)` });
      if (room.gameState !== GAME_STATE.WAITING) return callback?.({ error: "Гра вже почалася" });
      callback?.({ roomCode: code, taken: takenSlots(room) });
    });

    // The TV comes back (socket.io reconnect or a page reload): same room, new socket.
    socket.on("resumeDisplay", (data, callback) => {
      const code = String(data?.roomCode || "").replace(/\D/g, "").padStart(4, "0").slice(0, 4);
      const room = getRoom(code);
      if (!room || !data?.token || data.token !== room.displayToken) return callback?.({ error: "Гру завершено" });
      if (room.displayDropTimer) {
        clearTimeout(room.displayDropTimer);
        room.displayDropTimer = null;
      }
      const oldSid = room.displaySocketId;
      room.displaySocketId = socket.id;
      if (oldSid && oldSid !== socket.id) io.sockets.sockets.get(oldSid)?.disconnect(true); // a stale TV tab
      socket.join(code);
      socket.roomCode = code;
      socket.isDisplay = true;
      console.log(`[game] room ${code}: the TV is back`);
      const category = store.getCategory(room.categoryId);
      callback?.({
        roomCode: code,
        players: getPlayersList(room),
        gameState: room.gameState,
        roundIndex: room.currentRoundIndex + 1,
        categoryName: category ? category.name : null,
        difficulty: room.difficulty,
        paused: clock.isPaused(room),
        // the game ended while the TV was away: it goes straight to the credits / standings
        finished: room.gameState === GAME_STATE.FINISHED ? room.finishedPayload || null : null,
        // a minigame on (or its results scene due): the TV mounts it again
        minigame: phases.displayMinigameSnapshot(room),
      });
      phases.minigameHello(room, null, (ev, d) => socket.emit(ev, d));
    });

    // A phone that comes back (page reload, dropped Wi-Fi): same player, new socket.
    socket.on("resumeSession", (data, callback) => {
      const code = String(data?.roomCode || "").replace(/\D/g, "").padStart(4, "0").slice(0, 4);
      const room = getRoom(code);
      if (!room) return callback?.({ error: "Гру завершено" });
      const entry = [...room.players.entries()].find(([, p]) => p.id === data?.playerId && p.token === data?.token);
      if (!entry) return callback?.({ error: "Сесію не знайдено" });
      const [oldSid, player] = entry;
      if (player.dropTimer) {
        clearTimeout(player.dropTimer);
        player.dropTimer = null;
      }
      player.disconnected = false;
      phases.handleFinalReturn(room, player.id);
      // the admin's phone dropped for a moment (screen lock, Wi-Fi): it gets the role (start / pause) back
      let adminRestored = false;
      if (room.droppedAdminId === player.id) {
        room.droppedAdminId = null;
        for (const p of room.players.values()) p.isAdmin = false;
        player.isAdmin = true;
        adminRestored = true;
      }
      if (oldSid !== socket.id) {
        rekeyPlayer(room, oldSid, socket.id); // first, so the stale socket below finds nobody to drop
        io.sockets.sockets.get(oldSid)?.disconnect(true); // a stale tab of the same player
      }
      socket.join(code);
      socket.roomCode = code;
      socket.playerId = player.id;
      const category = store.getCategory(room.categoryId);
      const players = getPlayersList(room);
      callback?.({
        roomCode: code,
        playerId: player.id,
        token: player.token,
        players,
        isAdmin: player.isAdmin,
        paused: clock.isPaused(room),
        categoryName: category ? category.name : null,
        // still WAITING while the TV plays the intro / the rules: the phone goes back to
        // «Зачекайте…» with the admin's skip button, not to the lobby
        introStage:
          room.gameState === GAME_STATE.WAITING && room.introStarted ? (room.rulesStarted ? "rules" : "intro") : null,
        ...phases.resumeSnapshot(room, player),
      });
      if (adminRestored) io.to(code).emit("adminChanged", { players });
      io.to(code).emit("playersUpdate", { players });
      // a phone whose minigame is still on screen (only the connection dropped) gets its state now;
      // one that reloaded asks itself once the minigame is mounted ("minigameHello")
      phases.minigameHello(room, player.id, (ev, d) => socket.emit(ev, d));
    });

    // ---------------------------------------------------------- leave/disconnect

    function handleDeparture({ viaLeave }) {
      const room = roomOf();
      if (!room) return;

      if (socket.isDisplay) {
        if (viaLeave) {
          // the TV left on purpose ("Вийти"): the game is over for everybody
          socket.leave(room.code);
          socket.roomCode = null;
          // the phones must not sit in a room that is gone (after the final they stay on the results)
          if (room.gameState !== GAME_STATE.FINISHED) io.to(room.code).emit("gameAborted", { by: null, reason: "display" });
          bots?.removeAll(room.code);
          deleteRoom(room.code);
          io.in(room.code).socketsLeave(room.code);
          return;
        }
        // A dropped connection (Wi-Fi, the tunnel reconnecting, a sleeping tab): this
        // used to close the room at once and the game froze on every screen. Now the
        // room waits for the TV (resumeDisplay); the game itself goes on meanwhile —
        // every TV handshake has a fallback in phases.js.
        if (room.displaySocketId !== socket.id) return; // an old TV socket, already replaced
        console.warn(`[game] room ${room.code}: the TV lost its connection — waiting ${RECONNECT_GRACE_MS / 1000}s for it`);
        if (room.displayDropTimer) clearTimeout(room.displayDropTimer);
        room.displayDropTimer = setTimeout(() => {
          room.displayDropTimer = null;
          if (getRoom(room.code) !== room || room.displaySocketId !== socket.id) return;
          console.warn(`[game] room ${room.code}: the TV did not come back — closing the room`);
          io.to(room.code).emit("gameAborted", { by: null, reason: "display" });
          bots?.removeAll(room.code);
          deleteRoom(room.code);
          io.in(room.code).socketsLeave(room.code);
        }, RECONNECT_GRACE_MS);
        room.displayDropTimer.unref?.();
        return;
      }

      const player = playerOf(room);
      if (!player) return;

      // A dropped connection (not "Вийти"): keep the seat for RECONNECT_GRACE_MS
      // so the phone can come back with resumeSession; only then the player leaves.
      if (!viaLeave) {
        player.disconnected = true;
        const sid = socket.id;
        if (player.dropTimer) clearTimeout(player.dropTimer);
        player.dropTimer = setTimeout(() => {
          player.dropTimer = null;
          if (room.players.get(sid) !== player || !player.disconnected) return;
          if (gameRunning(room)) {
            // mid-game the seat is kept to the end (a long phone call, a dead battery,
            // no signal): the phone can always come back with resumeSession. Only the
            // minigame / the final stop waiting for it.
            console.warn(`[game] room ${room.code}: ${player.name} is still away — the seat is kept`);
            phases.handleFinalDeparture(room, player.id);
            phases.handleMinigameDeparture(room, player.id);
            phases.checkAllAnswered(room);
            return;
          }
          removePlayer(room, sid, player, false);
        }, RECONNECT_GRACE_MS);
        player.dropTimer.unref?.();
        // the admin dropped out: hand the admin role (start / pause) to the next player
        // who is still connected, so nobody waits for a phone that may not come back
        if (player.isAdmin) {
          const next = [...room.players.values()].find((p) => p !== player && !p.disconnected && !p.isBot);
          if (next) {
            player.isAdmin = false;
            next.isAdmin = true;
            room.droppedAdminId = player.id; // gets the role back on resumeSession
            io.to(room.code).emit("adminChanged", { players: getPlayersList(room) });
          }
        }
        io.to(room.code).emit("playersUpdate", { players: getPlayersList(room) });
        return;
      }
      removePlayer(room, socket.id, player, true);
    }

    const gameRunning = (room) =>
      room.gameState !== GAME_STATE.WAITING && room.gameState !== GAME_STATE.FINISHED;

    /** The player is gone for good: out of the room, out of the race / minigame, admin handed on. */
    function removePlayer(room, sid, player, viaLeave) {
      if (player.dropTimer) {
        clearTimeout(player.dropTimer);
        player.dropTimer = null;
      }
      const wasAdmin = player.isAdmin;
      if (room.droppedAdminId === player.id) room.droppedAdminId = null;
      room.players.delete(sid);
      phases.handleFinalDeparture(room, player.id);
      phases.handleMinigameDeparture(room, player.id);
      if (viaLeave) {
        socket.leave(room.code);
        socket.roomCode = null;
      }
      io.to(room.code).emit("playerLeft", { players: getPlayersList(room) });

      if (wasAdmin && room.players.size > 0) {
        const next = [...room.players.values()].find((p) => !p.isBot);
        if (next) next.isAdmin = true;
        io.to(room.code).emit("adminChanged", { players: getPlayersList(room) });
      }
      // only bots left: they leave too (the room then closes)
      if (bots && room.players.size > 0 && [...room.players.values()].every((p) => p.isBot)) bots.removeAll(room.code);
      if (room.players.size === 0) deleteRoom(room.code);
      else phases.checkAllAnswered(room);
    }

    socket.on("leaveRoom", () => handleDeparture({ viaLeave: true }));
    socket.on("disconnect", () => handleDeparture({ viaLeave: false }));
  });
};
