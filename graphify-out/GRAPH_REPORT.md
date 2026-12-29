# Graph Report - quizgame  (2026-12-29)

## Corpus Check
- 237 files · ~430,097 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 4, .bin 1, .ico 1)

## Summary
- 2510 nodes · 6106 edges · 83 communities (79 shown, 4 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 530 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- mapUkraine.js
- tapeMeasure.js
- drawShape.js
- penguins.js
- hotBomb.js
- blurPicture.js
- nameThatTune.js
- App.js
- globe.js
- shellShock.js
- store.js
- client/package.json
- colorTrap.js
- createPenguinScene
- exam.js
- translate.js
- GlobeMinigame.jsx
- TugOfWarMinigame.jsx
- memory.test.js
- phases.js
- gameClock.js
- rhythm.js
- HotBombMinigame.jsx
- admin.js
- BlurPictureMinigame.jsx
- questions.js
- FinalBattle.jsx
- RhythmMinigame.jsx
- normalize-media.py
- bake.js
- finalBattle.test.js
- ColorTrapMinigame.jsx
- MapUkraineMinigame.jsx
- MemoryMinigame.jsx
- bots.js
- media.js
- finalTraps.js
- ShellShockMinigame.jsx
- HowTo
- tugOfWar.js
- DrawShapeMinigame.jsx
- whoseFace.js
- src/index.js
- TranslateMinigame.jsx
- PerfectSecondMinigame.jsx
- ExamTeacher.jsx
- loudness.js
- mathRush.js
- siege.js
- cardWinners.test.js
- rps.js
- MinigameHost.jsx
- createFinalPreview
- TrueFalseMinigame.jsx
- deathSounds.js
- store.test.js
- FinalTraps.jsx
- rat.test.js
- game.test.js
- PhoneScreenGuard.jsx
- SiegeMinigame.jsx
- rooms.js
- createSiegeScene
- manifest.json
- Reactions.jsx
- BurningWords
- codebase-memory-mcp
- globe.test.js
- trueFalse.js
- createUsage
- WhoseFaceMinigame.jsx
- render.py
- liteMode.js
- ref_node_assert
- auth.js
- createStore
- fetchFaces.js
- minigames/index.js
- handlers.js
- server.js
- startFinalBattle

## God Nodes (most connected - your core abstractions)
1. `App()` - 56 edges
2. `react` - 47 edges
3. `HowTo()` - 43 edges
4. `playVictory()` - 40 edges
5. `createStore()` - 39 edges
6. `randomLose` - 39 edges
7. `gameClock` - 38 edges
8. `GlobeMinigame()` - 28 edges
9. `pickSound()` - 28 edges
10. `createPenguinScene()` - 24 edges

## Surprising Connections (you probably didn't know these)
- `emitScores()` --indirect_call--> `serializePlayer()`  [INFERRED]
  server/phases.js → server/rooms.js
- `createFinalPreview()` --indirect_call--> `clearTimeout()`  [INFERRED]
  client/src/components/finalBattlePreview.js → client/src/game/gameClock.js
- `createStore()` --indirect_call--> `cryptoShuffle()`  [INFERRED]
  server/content/store.js → server/content/util.js
- `FinalBattle()` --indirect_call--> `randomVictory`  [INFERRED]
  client/src/components/FinalBattle.jsx → client/src/game/victory.js
- `freshStore()` --calls--> `createStore()`  [EXTRACTED]
  server/content/store.test.js → server/content/store.js

## Import Cycles
- None detected.

## Communities (83 total, 4 thin omitted)

### Community 0 - "mapUkraine.js"
Cohesion: 0.09
Nodes (43): buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound(), CONFIG, crypto (+35 more)

### Community 1 - "tapeMeasure.js"
Cohesion: 0.07
Nodes (60): acceptStamp(), buildContest(), buildResults(), closeRound(), CONFIG, onClientEvent(), onDisplayEvent(), onStart() (+52 more)

### Community 2 - "drawShape.js"
Cohesion: 0.06
Nodes (56): bbox(), box(), buildContest(), buildResults(), circle(), cleanStrokes(), close(), closeRound() (+48 more)

### Community 3 - "penguins.js"
Cohesion: 0.10
Nodes (43): aliveOf(), bigAt(), botHold(), buildContest(), buildResults(), clamp(), collide(), CONFIG (+35 more)

### Community 4 - "hotBomb.js"
Cohesion: 0.08
Nodes (58): bombWordsFor(), active(), arm(), broadcast(), buildContest(), buildResults(), CONFIG, crypto (+50 more)

### Community 5 - "blurPicture.js"
Cohesion: 0.08
Nodes (49): afterIntro(), blurAt(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound() (+41 more)

### Community 6 - "nameThatTune.js"
Cohesion: 0.07
Nodes (60): afterIntro(), artistKey(), AUDIO_ROOT, audioTokens, audioUrlFor(), buildContest(), buildResults(), CATALOG_FILE (+52 more)

### Community 7 - "App.js"
Cohesion: 0.06
Nodes (41): AFTERMATH_DEBUG_MOCK, App(), applyFinished(), applyPause(), applyResume(), emitScoresDone(), finishResultsCheck(), resetToStart() (+33 more)

### Community 8 - "globe.js"
Cohesion: 0.12
Nodes (32): buildContest(), CATALOG_FILE, catalogProblem(), centerOf(), closeRound(), CONFIG, contains(), crypto (+24 more)

### Community 9 - "shellShock.js"
Cohesion: 0.09
Nodes (43): buildContest(), buildResults(), closeRound(), CONFIG, correctAnswer(), crypto, CUPS, DIFFICULTY (+35 more)

### Community 10 - "store.js"
Cohesion: 0.11
Nodes (18): RFC-4180, express, escapeField(), parseCsv(), toCsv(), buildSeed(), EXAMPLE_CATEGORIES, fs (+10 more)

### Community 11 - "client/package.json"
Cohesion: 0.06
Nodes (42): browserslist, development, production, dependencies, react@^19.2.4, react-dom@^19.2.4, react-scripts@5.0.1, socket.io-client@^4.6.1 (+34 more)

### Community 12 - "colorTrap.js"
Cohesion: 0.10
Nodes (38): answer(), blank(), boardPayload(), bombTarget(), buildContest(), buildResults(), cardFor(), closeRound() (+30 more)

### Community 13 - "createPenguinScene"
Cohesion: 0.11
Nodes (42): blitPenguin(), build(), CELL, chain(), createMotion(), ease(), EL, grow() (+34 more)

### Community 14 - "exam.js"
Cohesion: 0.11
Nodes (37): allDone(), answer(), armTimer(), cleanName(), create(), crypto, csvFor(), exams (+29 more)

### Community 15 - "translate.js"
Cohesion: 0.11
Nodes (38): answer(), blank(), boardPayload(), buildContest(), buildResults(), cardFor(), close(), CONFIG (+30 more)

### Community 16 - "GlobeMinigame.jsx"
Cohesion: 0.11
Nodes (37): clampLat(), countryAt(), countryPath(), Globe(), GlobeMinigame(), GRATICULE, inRing(), INTRO_PLACES (+29 more)

### Community 17 - "TugOfWarMinigame.jsx"
Cohesion: 0.10
Nodes (37): Arena, AVATAR(), Banner(), Bolt(), boltLevel(), Bolts(), Crown(), Field (+29 more)

### Community 18 - "memory.test.js"
Cohesion: 0.10
Nodes (37): answering(), buildContest(), buildResults(), card(), COLORS, CONFIG, crypto, fs (+29 more)

### Community 19 - "phases.js"
Cohesion: 0.13
Nodes (34): cancel(), schedule(), advanceRound(), applyMinigameLives(), armMinigame(), awardScore(), checkAnswers(), clearMinigame() (+26 more)

### Community 20 - "gameClock.js"
Cohesion: 0.08
Nodes (19): CinemaClip(), DARK_PAUSE_MS, IntroScene(), BUTTON_COLORS, sprite(), WELCOME_MS, WelcomePlayers(), markAutoMuted() (+11 more)

### Community 21 - "rhythm.js"
Cohesion: 0.12
Nodes (33): buildContest(), buildResults(), cleanTaps(), closeRound(), CONFIG, crypto, decideLosers(), goPayload() (+25 more)

### Community 22 - "HotBombMinigame.jsx"
Cohesion: 0.11
Nodes (33): Bomb(), centerOf(), Chain(), clockText(), DEAD_SPRITE(), DEFAULT_CATEGORY, Embers(), EXAMPLE (+25 more)

### Community 23 - "admin.js"
Cohesion: 0.20
Nodes (32): api(), categoryModal(), debounce(), deleteCategory(), attempt(), download(), esc(), field() (+24 more)

### Community 24 - "BlurPictureMinigame.jsx"
Cohesion: 0.10
Nodes (30): blurNow(), BlurPictureMinigame(), DEFAULT_STEPS, LETTERS, Lives(), longestWord(), Picture(), plural() (+22 more)

### Community 25 - "questions.js"
Cohesion: 0.15
Nodes (24): cryptoShuffle(), resolveCategoryId(), startGame(), byTopic(), categoryReadiness(), getFinalDeck(), getRounds(), levelOf() (+16 more)

### Community 26 - "FinalBattle.jsx"
Cohesion: 0.10
Nodes (39): FinalBattlePreview(), aliveSprite(), assignRows(), atDoorOf(), cellX(), CREDIT_ROLES, deadSprite(), DisplayScene() (+31 more)

### Community 27 - "RhythmMinigame.jsx"
Cohesion: 0.15
Nodes (27): StartPill(), audioCtx(), clickAt(), fallbackUrls(), noiseBuffer(), playUrl(), snareAt(), unlockAudio() (+19 more)

### Community 28 - "normalize-media.py"
Cohesion: 0.12
Nodes (12): load(), main(), probe(), main(), todo(), work(), bitrate(), is_music() (+4 more)

### Community 29 - "bake.js"
Cohesion: 0.15
Nodes (27): add(), aoAt(), beak(), cap(), clamp(), claws(), ell(), everything() (+19 more)

### Community 30 - "finalBattle.test.js"
Cohesion: 0.13
Nodes (25): activeRacers(), allAnswered(), beginStep(), byId(), createRace(), darknessAt(), darknessScheduleFor(), duelPair() (+17 more)

### Community 31 - "ColorTrapMinigame.jsx"
Cohesion: 0.13
Nodes (24): Card(), COLORS, ColorTrapMinigame(), demoCard(), DemoCards(), HEX, Lives(), MODE (+16 more)

### Community 32 - "MapUkraineMinigame.jsx"
Cohesion: 0.15
Nodes (21): HIDDEN_BORDERS, hiGroup(), INTRO_CITIES, kmText(), Lives(), loadMap(), MapUkraineMinigame(), Ring() (+13 more)

### Community 33 - "MemoryMinigame.jsx"
Cohesion: 0.07
Nodes (50): ac(), blip(), ColorDot(), Lives(), MemoryMinigame(), MODE_TEXT, popSound(), REVEAL (+42 more)

### Community 34 - "bots.js"
Cohesion: 0.13
Nodes (21): accuracy(), addBot(), BOMB_WORDS, BOT_ACCURACY, bots, chooseAnswer(), crypto, fs (+13 more)

### Community 35 - "media.js"
Cohesion: 0.11
Nodes (25): ANNOUNCE_DIR, ANNOUNCE_STATE_FILE, announceVideo(), ASSETS_DIR, crypto, dealFrom(), fs, LEGACY_RESULT (+17 more)

### Community 36 - "finalTraps.js"
Cohesion: 0.17
Nodes (27): afterStep(), ATTACKS, canRace(), CARD, closePick(), dealToEmptyHands(), drawCard(), eligiblePlayers() (+19 more)

### Community 37 - "ShellShockMinigame.jsx"
Cohesion: 0.16
Nodes (22): ac(), CupArt(), CupDefs(), CUPS, ease(), knock(), Lives(), loop() (+14 more)

### Community 38 - "HowTo"
Cohesion: 0.12
Nodes (27): Backdrop(), DEAD_SPRITE(), DOODLES, MathRushMinigame(), OPTION_COLORS, Race, sfx(), SPRITE() (+19 more)

### Community 39 - "tugOfWar.js"
Cohesion: 0.15
Nodes (22): begin(), buildContest(), buildResults(), canPlay(), CONFIG, crypto, failersOf(), finish() (+14 more)

### Community 40 - "DrawShapeMinigame.jsx"
Cohesion: 0.14
Nodes (23): Title(), ACCUSATIVE, bbox(), DrawPad(), DrawShapeMinigame(), fitTo(), Lives(), pctClass() (+15 more)

### Community 41 - "whoseFace.js"
Cohesion: 0.07
Nodes (55): afterIntro(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound(), CONFIG (+47 more)

### Community 42 - "src/index.js"
Cohesion: 0.10
Nodes (23): download(), ensureWorker(), eta(), keyOf(), mb(), MediaPreloader(), plan(), SoundUnlock() (+15 more)

### Community 43 - "TranslateMinigame.jsx"
Cohesion: 0.16
Nodes (20): Scanlines(), DEMO, Demo(), LEVEL, Lives(), plural(), pointsWord(), Ring() (+12 more)

### Community 44 - "PerfectSecondMinigame.jsx"
Cohesion: 0.17
Nodes (18): diffText(), FALLBACK, Lives(), loop(), PerfectSecondMinigame(), placeWord(), pos(), RunningTimer() (+10 more)

### Community 45 - "ExamTeacher.jsx"
Cohesion: 0.26
Nodes (19): call(), connectExam(), fmtDuration(), grade12(), gradeLevel(), gradeScale(), readJSON(), SERVER_URL (+11 more)

### Community 46 - "loudness.js"
Cohesion: 0.08
Nodes (40): Arena, arrowGeometry(), battleLines(), BEATS, BUTTON_ORDER, FIGHTERS, IMG(), playLoseSound() (+32 more)

### Community 47 - "mathRush.js"
Cohesion: 0.17
Nodes (19): buildContest(), buildResults(), CONFIG, crypto, isMaxLevel(), makePool(), makeProduct(), makeQuestion() (+11 more)

### Community 48 - "siege.js"
Cohesion: 0.07
Nodes (67): aimPayload(), avgTop(), BARRIER, BLAST, botShot(), buildContest(), buildResults(), CANNON_X (+59 more)

### Community 49 - "cardWinners.test.js"
Cohesion: 0.31
Nodes (9): better(), cardWinners(), paidPlaces(), placeKeys(), assert, ids(), run(), scored() (+1 more)

### Community 50 - "rps.js"
Cohesion: 0.15
Nodes (19): BEATS, beats(), buildContest(), buildResults(), CHOICES, crypto, finishChoosing(), onClientEvent() (+11 more)

### Community 51 - "MinigameHost.jsx"
Cohesion: 0.18
Nodes (16): MINIGAME_COMPONENTS, AlarmClock(), Chalkboard(), Classroom(), DECISION_SOUND(), DeskScene(), HOST_LINES, Lives() (+8 more)

### Community 52 - "createFinalPreview"
Cohesion: 0.22
Nodes (17): AT_ME, ATTACKS, createFinalPreview(), ask(), closeTraps(), openTraps(), pass(), play() (+9 more)

### Community 53 - "TrueFalseMinigame.jsx"
Cohesion: 0.13
Nodes (17): FadeVideo, LITE_STILLS, mood(), ROUND_RESULTS_MS, RoundResults(), sprite(), Verdict(), DEAD_SPRITE() (+9 more)

### Community 54 - "deathSounds.js"
Cohesion: 0.29
Nodes (8): DEATH_SOUNDS, KILL_SOUNDS, nextDeath, nextKill, playDeathSound(), playKillAndDeath(), playKillSound(), playOnce()

### Community 55 - "store.test.js"
Cohesion: 0.20
Nodes (9): assert, crypto, fourAnswers(), freshStore(), fs, makeQuestion(), os, path (+1 more)

### Community 56 - "FinalTraps.jsx"
Cohesion: 0.15
Nodes (25): MobileController(), CARD_INFO, cardOf(), CurseBanner(), cursedText(), ERRORS, errorText(), FORCES (+17 more)

### Community 57 - "rat.test.js"
Cohesion: 0.19
Nodes (21): buildContest(), buildResults(), CHOICES, CONFIG, decide(), goPayload(), isWrong(), onClientEvent() (+13 more)

### Community 58 - "game.test.js"
Cohesion: 0.12
Nodes (12): assert, crypto, fs, mkQ(), os, path, seed(), test (+4 more)

### Community 59 - "PhoneScreenGuard.jsx"
Cohesion: 0.47
Nodes (10): PhoneScreenGuard(), canFullscreen(), doc(), enterFullscreen(), exitFullscreen(), isFullscreen(), isInstalledApp(), isIOS() (+2 more)

### Community 60 - "SiegeMinigame.jsx"
Cohesion: 0.09
Nodes (37): buzz(), HoldButton(), Lives(), Penguin(), PenguinsMinigame(), sfx(), sound(), SOUNDS (+29 more)

### Community 61 - "rooms.js"
Cohesion: 0.17
Nodes (10): addPlayer(), createRoom(), crypto, generateRoomCode(), getRandomFreeCharacterSlot(), rekeyPlayer(), resetPlayersAnswered(), roomIsFull() (+2 more)

### Community 62 - "createSiegeScene"
Cohesion: 0.17
Nodes (25): brickTile(), createSiegeScene(), applyEvent(), blast(), drawCannon(), drawCrown(), drawDots(), drawGround() (+17 more)

### Community 63 - "manifest.json"
Cohesion: 0.22
Nodes (8): background_color, display, display_override, icons, name, short_name, start_url, theme_color

### Community 64 - "Reactions.jsx"
Cohesion: 0.31
Nodes (7): REACTION_EMOJI, ReactionBar(), ReactionFloat(), ReactionLayer(), SLOT_COLORS, slotColor(), useReactionSender()

### Community 69 - "globe.test.js"
Cohesion: 0.18
Nodes (14): isDefenceCategory(), norm(), buildResults(), decideLosers(), FOR_CATEGORY(), losersFor(), outcomeOf(), resolveLosers() (+6 more)

### Community 70 - "trueFalse.js"
Cohesion: 0.19
Nodes (11): defaultUsage, fs, loadStatements(), onClientEvent(), onStart(), path, resolveLosers(), startPayload() (+3 more)

### Community 71 - "createUsage"
Cohesion: 0.38
Nodes (11): createUsage(), draw(), entry(), has(), laps(), load(), mark(), markLap() (+3 more)

### Community 72 - "WhoseFaceMinigame.jsx"
Cohesion: 0.14
Nodes (23): DEFAULT_REVEAL, FaceHero(), LETTERS, Lives(), plural(), pointsNow(), Portrait(), quipFor() (+15 more)

### Community 73 - "render.py"
Cohesion: 0.49
Nodes (15): button(), dot(), fabric(), hole(), letter(), light(), line(), nail() (+7 more)

### Community 74 - "liteMode.js"
Cohesion: 0.73
Nodes (5): enable(), installLiteMode(), store(), stored(), watchFps()

### Community 75 - "ref_node_assert"
Cohesion: 0.15
Nodes (9): assert, items, quiet, test, CONFIG, EMOJI, react(), assert (+1 more)

### Community 76 - "auth.js"
Cohesion: 0.20
Nodes (10): crypto, isValid(), login(), logout(), requireAuth(), sweep(), assert, test (+2 more)

### Community 82 - "createStore"
Cohesion: 0.14
Nodes (39): legacyToQuestion(), createStore(), countQuestionsInCategory(), createCategory(), createQuestion(), deleteCategory(), deleteQuestion(), duplicateQuestion() (+31 more)

### Community 83 - "fetchFaces.js"
Cohesion: 0.19
Nodes (20): api(), args, CATALOG, CHECK, chunks(), commonsInfo(), download(), extOf() (+12 more)

### Community 86 - "minigames/index.js"
Cohesion: 0.23
Nodes (9): DISABLED, get(), MINIGAMES, REGISTRY, selectForRound(), shuffle(), ALL, assert (+1 more)

### Community 87 - "handlers.js"
Cohesion: 0.08
Nodes (23): arm(), cancelAll(), isPaused(), pause(), resume(), assert, test, handleDeparture() (+15 more)

### Community 88 - "server.js"
Cohesion: 0.09
Nodes (17): router, path, adminDir, app, CLIENT_LOG, express, fs, http (+9 more)

### Community 95 - "startFinalBattle"
Cohesion: 0.28
Nodes (18): now(), publicState(), awardTrapCards(), emitToPlayer(), endTrapPick(), finalSnapshot(), nextFinalStep(), playFinalTrap() (+10 more)

## Knowledge Gaps
- **2 isolated node(s):** `RFC-4180`, `codebase-memory-mcp`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 655 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `gameClock.js` to `App.js`, `client/package.json`, `GlobeMinigame.jsx`, `TugOfWarMinigame.jsx`, `HotBombMinigame.jsx`, `BlurPictureMinigame.jsx`, `FinalBattle.jsx`, `RhythmMinigame.jsx`, `ColorTrapMinigame.jsx`, `MapUkraineMinigame.jsx`, `MemoryMinigame.jsx`, `ShellShockMinigame.jsx`, `HowTo`, `DrawShapeMinigame.jsx`, `src/index.js`, `TranslateMinigame.jsx`, `PerfectSecondMinigame.jsx`, `ExamTeacher.jsx`, `loudness.js`, `MinigameHost.jsx`, `TrueFalseMinigame.jsx`, `FinalTraps.jsx`, `PhoneScreenGuard.jsx`, `SiegeMinigame.jsx`, `Reactions.jsx`, `WhoseFaceMinigame.jsx`?**
  _High betweenness centrality (0.081) - this node is a cross-community bridge._
- **Are the 26 inferred relationships involving `createStore()` (e.g. with `countQuestionsInCategory()` and `createCategory()`) actually correct?**
  _`createStore()` has 26 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `codebase-memory-mcp` to the rest of the system?**
  _2 weakly-connected nodes found - possible missing edges._
- **Should `mapUkraine.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09371980676328502 - nodes in this community are weakly interconnected._
- **Why does `gameClock` connect `gameClock.js` to `App.js`, `createPenguinScene`, `GlobeMinigame.jsx`, `TugOfWarMinigame.jsx`, `HotBombMinigame.jsx`, `BlurPictureMinigame.jsx`, `FinalBattle.jsx`, `RhythmMinigame.jsx`, `ColorTrapMinigame.jsx`, `MapUkraineMinigame.jsx`, `MemoryMinigame.jsx`, `ShellShockMinigame.jsx`, `HowTo`, `DrawShapeMinigame.jsx`, `TranslateMinigame.jsx`, `PerfectSecondMinigame.jsx`, `loudness.js`, `MinigameHost.jsx`, `TrueFalseMinigame.jsx`, `deathSounds.js`, `FinalTraps.jsx`, `SiegeMinigame.jsx`, `createSiegeScene`, `WhoseFaceMinigame.jsx`?**
  _High betweenness centrality (0.063) - this node is a cross-community bridge._
- **Should `tapeMeasure.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06874717322478517 - nodes in this community are weakly interconnected._
- **Why does `createStore()` connect `createStore` to `store.js`, `questions.js`, `store.test.js`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._