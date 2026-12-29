# Graph Report - quizgame  (2026-12-29)

## Corpus Check
- 235 files · ~426,877 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 4, .bin 1, .ico 1)

## Summary
- 2482 nodes · 5939 edges · 83 communities (78 shown, 5 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 527 edges (avg confidence: 0.85)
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
- handlers.js
- client/package.json
- colorTrap.js
- createPenguinScene
- exam.js
- translate.js
- GlobeMinigame.jsx
- TugOfWarMinigame.jsx
- memory.test.js
- cancel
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
- server.js
- media.js
- finalTraps.js
- TapeMeasureMinigame.jsx
- MinigameHost.jsx
- tugOfWar.js
- DrawShapeMinigame.jsx
- whoseFace.js
- ShellShockMinigame.jsx
- TranslateMinigame.jsx
- PerfectSecondMinigame.jsx
- src/index.js
- RockPaperScissorsMinigame.jsx
- mathRush.js
- siege.js
- cardWinners.test.js
- rps.js
- RatMinigame.jsx
- createFinalPreview
- react
- deathSounds.js
- store.test.js
- FinalTraps.jsx
- phases.js
- loudness.js
- PhoneScreenGuard.jsx
- SiegeMinigame.jsx
- handlers.js
- createSiegeScene
- manifest.json
- Reactions.jsx
- BurningWords
- codebase-memory-mcp
- shellShock.test.js
- globe.test.js
- FireTitle
- WhoseFaceMinigame.jsx
- sendState
- CinemaClip.jsx
- bots.js
- store.js
- createStore
- fetchFaces.js
- MathRushMinigame.jsx
- minigames/index.js
- server.js
- reactions.test.js

## God Nodes (most connected - your core abstractions)
1. `App()` - 56 edges
2. `react` - 47 edges
3. `HowTo()` - 43 edges
4. `playVictory()` - 40 edges
5. `createStore()` - 39 edges
6. `gameClock` - 38 edges
7. `pickSound()` - 28 edges
8. `GlobeMinigame()` - 27 edges
9. `createPenguinScene()` - 24 edges
10. `BlurPictureMinigame()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `emitScores()` --indirect_call--> `serializePlayer()`  [INFERRED]
  server/phases.js → server/rooms.js
- `createStore()` --indirect_call--> `cryptoShuffle()`  [INFERRED]
  server/content/store.js → server/content/util.js
- `createFinalPreview()` --indirect_call--> `clearTimeout()`  [INFERRED]
  client/src/components/finalBattlePreview.js → client/src/game/gameClock.js
- `FinalBattle()` --indirect_call--> `randomVictory()`  [INFERRED]
  client/src/components/FinalBattle.jsx → client/src/game/victory.js
- `freshStore()` --calls--> `createStore()`  [EXTRACTED]
  server/content/store.test.js → server/content/store.js

## Import Cycles
- None detected.

## Communities (83 total, 5 thin omitted)

### Community 0 - "mapUkraine.js"
Cohesion: 0.09
Nodes (44): mapCities(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound(), CONFIG (+36 more)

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
Nodes (57): active(), arm(), broadcast(), buildContest(), buildResults(), CONFIG, crypto, drawCategory() (+49 more)

### Community 5 - "blurPicture.js"
Cohesion: 0.08
Nodes (49): afterIntro(), blurAt(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound() (+41 more)

### Community 6 - "nameThatTune.js"
Cohesion: 0.08
Nodes (45): afterIntro(), AUDIO_DIR, audioTokens, audioUrlFor(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem() (+37 more)

### Community 7 - "App.js"
Cohesion: 0.06
Nodes (40): AFTERMATH_DEBUG_MOCK, App(), applyFinished(), applyPause(), applyResume(), emitScoresDone(), finishResultsCheck(), resetToStart() (+32 more)

### Community 8 - "globe.js"
Cohesion: 0.12
Nodes (31): buildResults(), CATALOG_FILE, centerOf(), closeRound(), CONFIG, contains(), crypto, decideLosers() (+23 more)

### Community 9 - "shellShock.js"
Cohesion: 0.14
Nodes (17): CONFIG, crypto, CUPS, DIFFICULTY, fs, HOST, ITEMS_DIR, loadObjects() (+9 more)

### Community 10 - "handlers.js"
Cohesion: 0.09
Nodes (18): arm(), cancelAll(), isPaused(), pause(), resume(), assert, test, awardScore() (+10 more)

### Community 11 - "client/package.json"
Cohesion: 0.06
Nodes (42): browserslist, development, production, dependencies, react@^19.2.4, react-dom@^19.2.4, react-scripts@5.0.1, socket.io-client@^4.6.1 (+34 more)

### Community 12 - "colorTrap.js"
Cohesion: 0.10
Nodes (38): answer(), blank(), boardPayload(), bombTarget(), buildContest(), buildResults(), cardFor(), closeRound() (+30 more)

### Community 13 - "createPenguinScene"
Cohesion: 0.11
Nodes (41): blitPenguin(), build(), CELL, chain(), createMotion(), ease(), EL, grow() (+33 more)

### Community 14 - "exam.js"
Cohesion: 0.11
Nodes (37): allDone(), answer(), armTimer(), cleanName(), create(), crypto, csvFor(), exams (+29 more)

### Community 15 - "translate.js"
Cohesion: 0.06
Nodes (61): createUsage(), draw(), entry(), has(), load(), mark(), save(), usedSet() (+53 more)

### Community 16 - "GlobeMinigame.jsx"
Cohesion: 0.10
Nodes (38): clampLat(), countryAt(), countryPath(), Globe(), GlobeMinigame(), GRATICULE, inRing(), INTRO_PLACES (+30 more)

### Community 17 - "TugOfWarMinigame.jsx"
Cohesion: 0.10
Nodes (37): Arena, AVATAR(), Banner(), Bolt(), boltLevel(), Bolts(), Crown(), Field (+29 more)

### Community 18 - "memory.test.js"
Cohesion: 0.06
Nodes (58): answering(), buildContest(), buildResults(), card(), COLORS, CONFIG, crypto, fs (+50 more)

### Community 19 - "cancel"
Cohesion: 0.36
Nodes (17): cancel(), schedule(), advanceRound(), applyMinigameLives(), checkAnswers(), emitQuestionAnnounce(), emitQuestionPlay(), emitScores() (+9 more)

### Community 20 - "gameClock.js"
Cohesion: 0.14
Nodes (10): IntroScene(), arm(), clearTimeout(), isPaused(), listeners, notify(), pause(), resume() (+2 more)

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
Cohesion: 0.14
Nodes (23): blurNow(), BlurPictureMinigame(), DEFAULT_STEPS, LETTERS, Lives(), longestWord(), LOSE_SOUNDS, Picture() (+15 more)

### Community 25 - "questions.js"
Cohesion: 0.09
Nodes (30): path, assert, crypto, fs, mkQ(), os, path, seed() (+22 more)

### Community 26 - "FinalBattle.jsx"
Cohesion: 0.11
Nodes (39): FinalBattlePreview(), aliveSprite(), assignRows(), atDoorOf(), cellX(), CREDIT_ROLES, deadSprite(), DisplayScene() (+31 more)

### Community 27 - "RhythmMinigame.jsx"
Cohesion: 0.14
Nodes (28): StartPill(), audioCtx(), clickAt(), fallbackUrls(), noiseBuffer(), playUrl(), snareAt(), unlockAudio() (+20 more)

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
Cohesion: 0.12
Nodes (26): Card(), COLORS, ColorTrapMinigame(), demoCard(), DemoCards(), HEX, Lives(), LOSE_SOUNDS (+18 more)

### Community 32 - "MapUkraineMinigame.jsx"
Cohesion: 0.14
Nodes (22): HIDDEN_BORDERS, hiGroup(), INTRO_CITIES, kmText(), Lives(), loadMap(), LOSE_SOUNDS, MapUkraineMinigame() (+14 more)

### Community 33 - "MemoryMinigame.jsx"
Cohesion: 0.14
Nodes (26): ac(), blip(), ColorDot(), Lives(), LOSE_SOUNDS, MemoryMinigame(), MODE_TEXT, popSound() (+18 more)

### Community 34 - "server.js"
Cohesion: 0.18
Nodes (10): crypto, isValid(), login(), logout(), requireAuth(), sweep(), assert, test (+2 more)

### Community 35 - "media.js"
Cohesion: 0.11
Nodes (25): ANNOUNCE_DIR, ANNOUNCE_STATE_FILE, announceVideo(), ASSETS_DIR, crypto, dealFrom(), fs, LEGACY_RESULT (+17 more)

### Community 36 - "finalTraps.js"
Cohesion: 0.17
Nodes (27): afterStep(), ATTACKS, canRace(), CARD, closePick(), dealToEmptyHands(), drawCard(), eligiblePlayers() (+19 more)

### Community 37 - "TapeMeasureMinigame.jsx"
Cohesion: 0.14
Nodes (25): clamp01(), cm(), ease(), FALLBACK, IdleTape(), jokeFor(), Lives(), loop() (+17 more)

### Community 38 - "MinigameHost.jsx"
Cohesion: 0.23
Nodes (13): HowTo(), LETTERS, Lives(), LOSE_SOUNDS, NameThatTuneMinigame(), Ring(), sfx(), SPRITE() (+5 more)

### Community 39 - "tugOfWar.js"
Cohesion: 0.15
Nodes (22): begin(), buildContest(), buildResults(), canPlay(), CONFIG, crypto, failersOf(), finish() (+14 more)

### Community 40 - "DrawShapeMinigame.jsx"
Cohesion: 0.11
Nodes (29): Stage(), ACCUSATIVE, bbox(), DrawPad(), DrawShapeMinigame(), fitTo(), Lives(), LOSE_SOUNDS (+21 more)

### Community 41 - "whoseFace.js"
Cohesion: 0.06
Nodes (55): afterIntro(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound(), CONFIG (+47 more)

### Community 42 - "ShellShockMinigame.jsx"
Cohesion: 0.15
Nodes (23): ac(), CupArt(), CupDefs(), CUPS, ease(), knock(), Lives(), loop() (+15 more)

### Community 43 - "TranslateMinigame.jsx"
Cohesion: 0.15
Nodes (21): Scanlines(), DEMO, Demo(), LEVEL, Lives(), LOSE_SOUNDS, plural(), pointsWord() (+13 more)

### Community 44 - "PerfectSecondMinigame.jsx"
Cohesion: 0.14
Nodes (21): diffText(), FALLBACK, Lives(), loop(), LOSE_SOUNDS, PerfectSecondMinigame(), placeWord(), pos() (+13 more)

### Community 45 - "src/index.js"
Cohesion: 0.07
Nodes (48): download(), ensureWorker(), eta(), keyOf(), mb(), MediaPreloader(), plan(), SoundUnlock() (+40 more)

### Community 46 - "RockPaperScissorsMinigame.jsx"
Cohesion: 0.16
Nodes (22): Arena, arrowGeometry(), battleLines(), BEATS, BUTTON_ORDER, FIGHTERS, IMG(), LOSE_SOUNDS (+14 more)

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

### Community 51 - "RatMinigame.jsx"
Cohesion: 0.18
Nodes (17): AlarmClock(), Chalkboard(), Classroom(), DECISION_SOUND(), DeskScene(), HOST_LINES, Lives(), LOSE_SOUNDS (+9 more)

### Community 52 - "createFinalPreview"
Cohesion: 0.22
Nodes (17): AT_ME, ATTACKS, createFinalPreview(), ask(), closeTraps(), openTraps(), pass(), play() (+9 more)

### Community 53 - "react"
Cohesion: 0.09
Nodes (24): DARK_PAUSE_MS, DarkPause(), FadeVideo, LITE_STILLS, HorrorTimer(), PauseOverlay(), mood(), ROUND_RESULTS_MS (+16 more)

### Community 54 - "deathSounds.js"
Cohesion: 0.29
Nodes (8): DEATH_SOUNDS, KILL_SOUNDS, nextDeath, nextKill, playDeathSound(), playKillAndDeath(), playKillSound(), playOnce()

### Community 55 - "store.test.js"
Cohesion: 0.18
Nodes (9): assert, crypto, fourAnswers(), freshStore(), fs, makeQuestion(), os, path (+1 more)

### Community 56 - "FinalTraps.jsx"
Cohesion: 0.16
Nodes (23): MobileController(), CARD_INFO, cardOf(), CurseBanner(), cursedText(), ERRORS, errorText(), FORCES (+15 more)

### Community 57 - "phases.js"
Cohesion: 0.12
Nodes (33): now(), publicState(), armMinigame(), awardTrapCards(), clearMinigame(), displayMinigameSnapshot(), emitToPlayer(), endTrapPick() (+25 more)

### Community 58 - "loudness.js"
Cohesion: 0.14
Nodes (21): autoMuted, blocked, build(), installAudioLeveler(), playing(), route(), routed, tracks (+13 more)

### Community 59 - "PhoneScreenGuard.jsx"
Cohesion: 0.47
Nodes (10): PhoneScreenGuard(), canFullscreen(), doc(), enterFullscreen(), exitFullscreen(), isFullscreen(), isInstalledApp(), isIOS() (+2 more)

### Community 60 - "SiegeMinigame.jsx"
Cohesion: 0.09
Nodes (38): FancyTitle(), buzz(), HoldButton(), Lives(), LOSE_SOUNDS, Penguin(), PenguinsMinigame(), sfx() (+30 more)

### Community 61 - "handlers.js"
Cohesion: 0.11
Nodes (22): handleDeparture(), removePlayer(), resolveCategoryId(), fakeIo(), setup(), categoryReadiness(), CONFIG, EMOJI (+14 more)

### Community 62 - "createSiegeScene"
Cohesion: 0.17
Nodes (25): brickTile(), createSiegeScene(), applyEvent(), blast(), drawCannon(), drawCrown(), drawDots(), drawGround() (+17 more)

### Community 63 - "manifest.json"
Cohesion: 0.22
Nodes (8): background_color, display, display_override, icons, name, short_name, start_url, theme_color

### Community 64 - "Reactions.jsx"
Cohesion: 0.31
Nodes (7): REACTION_EMOJI, ReactionBar(), ReactionFloat(), ReactionLayer(), SLOT_COLORS, slotColor(), useReactionSender()

### Community 69 - "shellShock.test.js"
Cohesion: 0.17
Nodes (16): buildContest(), buildResults(), correctAnswer(), finalPositions(), onDisplayEvent(), outcomeOf(), rankIds(), resolveLosers() (+8 more)

### Community 70 - "globe.test.js"
Cohesion: 0.16
Nodes (16): globeCountries(), isDefenceCategory(), norm(), buildContest(), catalogProblem(), FOR_CATEGORY(), loadCatalog(), loadWorld() (+8 more)

### Community 71 - "FireTitle"
Cohesion: 0.24
Nodes (6): FireTitle(), RoundIntro(), BUTTON_COLORS, sprite(), WELCOME_MS, WelcomePlayers()

### Community 72 - "WhoseFaceMinigame.jsx"
Cohesion: 0.13
Nodes (24): DEFAULT_REVEAL, FaceHero(), LETTERS, Lives(), LOSE_SOUNDS, plural(), pointsNow(), Portrait() (+16 more)

### Community 73 - "sendState"
Cohesion: 0.33
Nodes (10): closeRound(), goPayload(), onClientEvent(), onSync(), progressPayload(), roundMeta(), roundPayload(), sendState() (+2 more)

### Community 77 - "bots.js"
Cohesion: 0.13
Nodes (20): accuracy(), addBot(), BOMB_WORDS, bombWordsFor(), BOT_ACCURACY, bots, chooseAnswer(), crypto (+12 more)

### Community 80 - "store.js"
Cohesion: 0.11
Nodes (13): RFC-4180, express, escapeField(), parseCsv(), toCsv(), EXAMPLE_CATEGORIES, fs, loadLegacyRound() (+5 more)

### Community 82 - "createStore"
Cohesion: 0.13
Nodes (42): buildSeed(), legacyToQuestion(), createStore(), countQuestionsInCategory(), createCategory(), createQuestion(), deleteCategory(), deleteQuestion() (+34 more)

### Community 83 - "fetchFaces.js"
Cohesion: 0.19
Nodes (20): api(), args, CATALOG, CHECK, chunks(), commonsInfo(), download(), extOf() (+12 more)

### Community 84 - "MathRushMinigame.jsx"
Cohesion: 0.21
Nodes (13): Backdrop(), DEAD_SPRITE(), DOODLES, LOSE_SOUNDS, MathRushMinigame(), OPTION_COLORS, Race, randomLoseSound() (+5 more)

### Community 86 - "minigames/index.js"
Cohesion: 0.23
Nodes (9): DISABLED, get(), MINIGAMES, REGISTRY, selectForRound(), shuffle(), ALL, assert (+1 more)

### Community 88 - "server.js"
Cohesion: 0.11
Nodes (13): router, adminDir, app, CLIENT_LOG, express, fs, http, io (+5 more)

### Community 103 - "reactions.test.js"
Cohesion: 0.20
Nodes (6): assert, items, quiet, test, assert, test

## Knowledge Gaps
- **2 isolated node(s):** `codebase-memory-mcp`, `RFC-4180`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 667 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `App.js`, `client/package.json`, `GlobeMinigame.jsx`, `TugOfWarMinigame.jsx`, `gameClock.js`, `HotBombMinigame.jsx`, `BlurPictureMinigame.jsx`, `FinalBattle.jsx`, `RhythmMinigame.jsx`, `ColorTrapMinigame.jsx`, `MapUkraineMinigame.jsx`, `MemoryMinigame.jsx`, `TapeMeasureMinigame.jsx`, `MinigameHost.jsx`, `DrawShapeMinigame.jsx`, `ShellShockMinigame.jsx`, `TranslateMinigame.jsx`, `PerfectSecondMinigame.jsx`, `src/index.js`, `RockPaperScissorsMinigame.jsx`, `RatMinigame.jsx`, `FinalTraps.jsx`, `PhoneScreenGuard.jsx`, `SiegeMinigame.jsx`, `Reactions.jsx`, `FireTitle`, `WhoseFaceMinigame.jsx`, `CinemaClip.jsx`, `MathRushMinigame.jsx`?**
  _High betweenness centrality (0.089) - this node is a cross-community bridge._
- **Are the 26 inferred relationships involving `createStore()` (e.g. with `countQuestionsInCategory()` and `createCategory()`) actually correct?**
  _`createStore()` has 26 INFERRED edges - model-reasoned connections that need verification._
- **What connects `codebase-memory-mcp`, `RFC-4180` to the rest of the system?**
  _2 weakly-connected nodes found - possible missing edges._
- **Should `mapUkraine.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09065679925994449 - nodes in this community are weakly interconnected._
- **Why does `gameClock` connect `react` to `App.js`, `createPenguinScene`, `GlobeMinigame.jsx`, `TugOfWarMinigame.jsx`, `gameClock.js`, `HotBombMinigame.jsx`, `BlurPictureMinigame.jsx`, `FinalBattle.jsx`, `RhythmMinigame.jsx`, `ColorTrapMinigame.jsx`, `MapUkraineMinigame.jsx`, `MemoryMinigame.jsx`, `TapeMeasureMinigame.jsx`, `MinigameHost.jsx`, `DrawShapeMinigame.jsx`, `ShellShockMinigame.jsx`, `TranslateMinigame.jsx`, `PerfectSecondMinigame.jsx`, `RockPaperScissorsMinigame.jsx`, `RatMinigame.jsx`, `deathSounds.js`, `FinalTraps.jsx`, `SiegeMinigame.jsx`, `createSiegeScene`, `FireTitle`, `WhoseFaceMinigame.jsx`, `CinemaClip.jsx`, `MathRushMinigame.jsx`?**
  _High betweenness centrality (0.082) - this node is a cross-community bridge._
- **Should `tapeMeasure.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06874717322478517 - nodes in this community are weakly interconnected._
- **Why does `createStore()` connect `createStore` to `questions.js`, `store.test.js`, `store.js`?**
  _High betweenness centrality (0.027) - this node is a cross-community bridge._