# Graph Report - quizgame  (2026-12-29)

## Corpus Check
- 237 files · ~428,411 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 6 file(s) not represented in the graph (top: (none) 4, .bin 1, .ico 1)

## Summary
- 2510 nodes · 6031 edges · 83 communities (79 shown, 4 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 529 edges (avg confidence: 0.85)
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
- RoundResults.jsx
- deathSounds.js
- store.test.js
- FinalTraps.jsx
- startFinalBattle
- rat.test.js
- PhoneScreenGuard.jsx
- SiegeMinigame.jsx
- handlers.js
- createSiegeScene
- manifest.json
- Reactions.jsx
- BurningWords
- codebase-memory-mcp
- usage.js
- globe.test.js
- WelcomePlayers.jsx
- WhoseFaceMinigame.jsx
- render.py
- PenguinsMinigame.jsx
- createUsage
- bots.js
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
- `resumeSnapshot()` --calls--> `now()`  [EXTRACTED]
  server/phases.js → server/clock.js
- `displayMinigameSnapshot()` --calls--> `now()`  [EXTRACTED]
  server/phases.js → server/clock.js
- `createFinalPreview()` --indirect_call--> `clearTimeout()`  [INFERRED]
  client/src/components/finalBattlePreview.js → client/src/game/gameClock.js
- `createStore()` --indirect_call--> `cryptoShuffle()`  [INFERRED]
  server/content/store.js → server/content/util.js

## Import Cycles
- None detected.

## Communities (83 total, 4 thin omitted)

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
Cohesion: 0.07
Nodes (39): AFTERMATH_DEBUG_MOCK, App(), applyFinished(), applyPause(), applyResume(), emitScoresDone(), finishResultsCheck(), resetToStart() (+31 more)

### Community 8 - "globe.js"
Cohesion: 0.12
Nodes (31): buildResults(), CATALOG_FILE, centerOf(), closeRound(), CONFIG, contains(), crypto, decideLosers() (+23 more)

### Community 9 - "shellShock.js"
Cohesion: 0.09
Nodes (43): buildContest(), buildResults(), closeRound(), CONFIG, correctAnswer(), crypto, CUPS, DIFFICULTY (+35 more)

### Community 10 - "handlers.js"
Cohesion: 0.10
Nodes (14): arm(), cancelAll(), isPaused(), pause(), resume(), assert, test, assert (+6 more)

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
Cohesion: 0.10
Nodes (37): allDone(), answer(), armTimer(), cleanName(), create(), crypto, csvFor(), exams (+29 more)

### Community 15 - "translate.js"
Cohesion: 0.11
Nodes (38): answer(), blank(), boardPayload(), buildContest(), buildResults(), cardFor(), close(), CONFIG (+30 more)

### Community 16 - "GlobeMinigame.jsx"
Cohesion: 0.10
Nodes (38): clampLat(), countryAt(), countryPath(), Globe(), GlobeMinigame(), GRATICULE, inRing(), INTRO_PLACES (+30 more)

### Community 17 - "TugOfWarMinigame.jsx"
Cohesion: 0.10
Nodes (37): Arena, AVATAR(), Banner(), Bolt(), boltLevel(), Bolts(), Crown(), Field (+29 more)

### Community 18 - "memory.test.js"
Cohesion: 0.10
Nodes (37): answering(), buildContest(), buildResults(), card(), COLORS, CONFIG, crypto, fs (+29 more)

### Community 19 - "phases.js"
Cohesion: 0.13
Nodes (34): cancel(), schedule(), advanceRound(), applyMinigameLives(), armMinigame(), awardScore(), checkAllAnswered(), checkAnswers() (+26 more)

### Community 20 - "gameClock.js"
Cohesion: 0.08
Nodes (19): CinemaClip(), DARK_PAUSE_MS, DarkPause(), HorrorTimer(), IntroScene(), PauseOverlay(), TypewriterSubtitles(), markAutoMuted() (+11 more)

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
Cohesion: 0.10
Nodes (27): assert, crypto, fs, mkQ(), os, path, seed(), test (+19 more)

### Community 26 - "FinalBattle.jsx"
Cohesion: 0.11
Nodes (34): aliveSprite(), assignRows(), atDoorOf(), cellX(), CREDIT_ROLES, deadSprite(), DisplayScene(), drawText() (+26 more)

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
Cohesion: 0.14
Nodes (24): activeRacers(), allAnswered(), beginStep(), byId(), createRace(), darknessAt(), darknessScheduleFor(), duelPair() (+16 more)

### Community 31 - "ColorTrapMinigame.jsx"
Cohesion: 0.12
Nodes (26): Card(), COLORS, ColorTrapMinigame(), demoCard(), DemoCards(), HEX, Lives(), LOSE_SOUNDS (+18 more)

### Community 32 - "MapUkraineMinigame.jsx"
Cohesion: 0.11
Nodes (28): Stage(), HIDDEN_BORDERS, hiGroup(), INTRO_CITIES, kmText(), Lives(), loadMap(), LOSE_SOUNDS (+20 more)

### Community 33 - "MemoryMinigame.jsx"
Cohesion: 0.14
Nodes (26): ac(), blip(), ColorDot(), Lives(), LOSE_SOUNDS, MemoryMinigame(), MODE_TEXT, popSound() (+18 more)

### Community 34 - "server.js"
Cohesion: 0.20
Nodes (10): crypto, isValid(), login(), logout(), requireAuth(), sweep(), assert, test (+2 more)

### Community 35 - "media.js"
Cohesion: 0.11
Nodes (25): ANNOUNCE_DIR, ANNOUNCE_STATE_FILE, announceVideo(), ASSETS_DIR, crypto, dealFrom(), fs, LEGACY_RESULT (+17 more)

### Community 36 - "finalTraps.js"
Cohesion: 0.16
Nodes (29): afterStep(), ATTACKS, canRace(), CARD, closePick(), dealToEmptyHands(), drawCard(), eligiblePlayers() (+21 more)

### Community 37 - "TapeMeasureMinigame.jsx"
Cohesion: 0.07
Nodes (46): clamp01(), cm(), ease(), FALLBACK, IdleTape(), jokeFor(), Lives(), loop() (+38 more)

### Community 38 - "MinigameHost.jsx"
Cohesion: 0.14
Nodes (21): HowTo(), MINIGAME_COMPONENTS, LETTERS, Lives(), LOSE_SOUNDS, NameThatTuneMinigame(), Ring(), sfx() (+13 more)

### Community 39 - "tugOfWar.js"
Cohesion: 0.15
Nodes (22): begin(), buildContest(), buildResults(), canPlay(), CONFIG, crypto, failersOf(), finish() (+14 more)

### Community 40 - "DrawShapeMinigame.jsx"
Cohesion: 0.15
Nodes (23): ACCUSATIVE, bbox(), DrawPad(), DrawShapeMinigame(), fitTo(), Lives(), LOSE_SOUNDS, pctClass() (+15 more)

### Community 41 - "whoseFace.js"
Cohesion: 0.07
Nodes (55): afterIntro(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound(), CONFIG (+47 more)

### Community 42 - "ShellShockMinigame.jsx"
Cohesion: 0.15
Nodes (23): ac(), CupArt(), CupDefs(), CUPS, ease(), knock(), Lives(), loop() (+15 more)

### Community 43 - "TranslateMinigame.jsx"
Cohesion: 0.15
Nodes (21): Scanlines(), DEMO, Demo(), LEVEL, Lives(), LOSE_SOUNDS, plural(), pointsWord() (+13 more)

### Community 44 - "PerfectSecondMinigame.jsx"
Cohesion: 0.16
Nodes (19): diffText(), FALLBACK, Lives(), loop(), LOSE_SOUNDS, PerfectSecondMinigame(), placeWord(), pos() (+11 more)

### Community 45 - "src/index.js"
Cohesion: 0.07
Nodes (48): download(), ensureWorker(), eta(), keyOf(), mb(), MediaPreloader(), plan(), SoundUnlock() (+40 more)

### Community 46 - "RockPaperScissorsMinigame.jsx"
Cohesion: 0.17
Nodes (21): Arena, arrowGeometry(), battleLines(), BEATS, BUTTON_ORDER, FIGHTERS, IMG(), LOSE_SOUNDS (+13 more)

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
Cohesion: 0.16
Nodes (19): AlarmClock(), Chalkboard(), Classroom(), DECISION_SOUND(), DeskScene(), HOST_LINES, Lives(), LOSE_SOUNDS (+11 more)

### Community 52 - "createFinalPreview"
Cohesion: 0.22
Nodes (17): AT_ME, ATTACKS, createFinalPreview(), ask(), closeTraps(), openTraps(), pass(), play() (+9 more)

### Community 53 - "RoundResults.jsx"
Cohesion: 0.18
Nodes (11): FadeVideo, LITE_STILLS, mood(), ROUND_RESULTS_MS, RoundResults(), sprite(), Verdict(), DEAD_SPRITE() (+3 more)

### Community 54 - "deathSounds.js"
Cohesion: 0.18
Nodes (13): FinalBattlePreview(), FinalBattle(), useCountdown(), useMsLeft(), DEATH_SOUNDS, KILL_SOUNDS, nextDeath, nextKill (+5 more)

### Community 55 - "store.test.js"
Cohesion: 0.18
Nodes (9): assert, crypto, fourAnswers(), freshStore(), fs, makeQuestion(), os, path (+1 more)

### Community 56 - "FinalTraps.jsx"
Cohesion: 0.15
Nodes (25): MobileController(), CARD_INFO, cardOf(), CurseBanner(), cursedText(), ERRORS, errorText(), FORCES (+17 more)

### Community 57 - "startFinalBattle"
Cohesion: 0.27
Nodes (18): now(), awardTrapCards(), emitToPlayer(), endTrapPick(), finalSnapshot(), handleFinalDeparture(), nextFinalStep(), playFinalTrap() (+10 more)

### Community 58 - "rat.test.js"
Cohesion: 0.19
Nodes (21): buildContest(), buildResults(), CHOICES, CONFIG, decide(), goPayload(), isWrong(), onClientEvent() (+13 more)

### Community 59 - "PhoneScreenGuard.jsx"
Cohesion: 0.47
Nodes (10): PhoneScreenGuard(), canFullscreen(), doc(), enterFullscreen(), exitFullscreen(), isFullscreen(), isInstalledApp(), isIOS() (+2 more)

### Community 60 - "SiegeMinigame.jsx"
Cohesion: 0.12
Nodes (26): ART, buzz(), CREW(), Gun(), Lives(), LOGO, LOSE_SOUNDS, NAME (+18 more)

### Community 61 - "handlers.js"
Cohesion: 0.13
Nodes (20): handleDeparture(), removePlayer(), resolveCategoryId(), fakeIo(), setup(), categoryReadiness(), addPlayer(), clearRoomTimers() (+12 more)

### Community 62 - "createSiegeScene"
Cohesion: 0.17
Nodes (25): brickTile(), createSiegeScene(), applyEvent(), blast(), drawCannon(), drawCrown(), drawDots(), drawGround() (+17 more)

### Community 63 - "manifest.json"
Cohesion: 0.22
Nodes (8): background_color, display, display_override, icons, name, short_name, start_url, theme_color

### Community 64 - "Reactions.jsx"
Cohesion: 0.31
Nodes (7): REACTION_EMOJI, ReactionBar(), ReactionFloat(), ReactionLayer(), SLOT_COLORS, slotColor(), useReactionSender()

### Community 69 - "usage.js"
Cohesion: 0.15
Nodes (14): crypto, defaultUsage, fs, path, fs, loadStatements(), onClientEvent(), onStart() (+6 more)

### Community 70 - "globe.test.js"
Cohesion: 0.16
Nodes (16): globeCountries(), isDefenceCategory(), norm(), buildContest(), catalogProblem(), FOR_CATEGORY(), loadCatalog(), loadWorld() (+8 more)

### Community 71 - "WelcomePlayers.jsx"
Cohesion: 0.40
Nodes (4): BUTTON_COLORS, sprite(), WELCOME_MS, WelcomePlayers()

### Community 72 - "WhoseFaceMinigame.jsx"
Cohesion: 0.13
Nodes (24): DEFAULT_REVEAL, FaceHero(), LETTERS, Lives(), LOSE_SOUNDS, plural(), pointsNow(), Portrait() (+16 more)

### Community 73 - "render.py"
Cohesion: 0.49
Nodes (15): button(), dot(), fabric(), hole(), letter(), light(), line(), nail() (+7 more)

### Community 74 - "PenguinsMinigame.jsx"
Cohesion: 0.21
Nodes (15): FancyTitle(), buzz(), HoldButton(), Lives(), LOSE_SOUNDS, Penguin(), PenguinsMinigame(), sfx() (+7 more)

### Community 75 - "createUsage"
Cohesion: 0.38
Nodes (11): createUsage(), draw(), entry(), has(), laps(), load(), mark(), markLap() (+3 more)

### Community 77 - "bots.js"
Cohesion: 0.13
Nodes (20): accuracy(), addBot(), BOMB_WORDS, bombWordsFor(), BOT_ACCURACY, bots, chooseAnswer(), crypto (+12 more)

### Community 82 - "createStore"
Cohesion: 0.11
Nodes (47): buildSeed(), EXAMPLE_CATEGORIES, fs, legacyToQuestion(), loadLegacyRound(), path, createStore(), countQuestionsInCategory() (+39 more)

### Community 83 - "fetchFaces.js"
Cohesion: 0.19
Nodes (20): api(), args, CATALOG, CHECK, chunks(), commonsInfo(), download(), extOf() (+12 more)

### Community 84 - "MathRushMinigame.jsx"
Cohesion: 0.22
Nodes (13): Backdrop(), DEAD_SPRITE(), DOODLES, LOSE_SOUNDS, MathRushMinigame(), OPTION_COLORS, Race, randomLoseSound() (+5 more)

### Community 86 - "minigames/index.js"
Cohesion: 0.23
Nodes (9): DISABLED, get(), MINIGAMES, REGISTRY, selectForRound(), shuffle(), ALL, assert (+1 more)

### Community 88 - "server.js"
Cohesion: 0.06
Nodes (27): RFC-4180, express, router, path, escapeField(), parseCsv(), toCsv(), importCSV() (+19 more)

### Community 103 - "reactions.test.js"
Cohesion: 0.15
Nodes (9): assert, items, quiet, test, CONFIG, EMOJI, react(), assert (+1 more)

## Knowledge Gaps
- **2 isolated node(s):** `codebase-memory-mcp`, `RFC-4180`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 669 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `gameClock.js` to `App.js`, `client/package.json`, `GlobeMinigame.jsx`, `TugOfWarMinigame.jsx`, `HotBombMinigame.jsx`, `BlurPictureMinigame.jsx`, `FinalBattle.jsx`, `RhythmMinigame.jsx`, `ColorTrapMinigame.jsx`, `MapUkraineMinigame.jsx`, `MemoryMinigame.jsx`, `TapeMeasureMinigame.jsx`, `MinigameHost.jsx`, `DrawShapeMinigame.jsx`, `ShellShockMinigame.jsx`, `TranslateMinigame.jsx`, `PerfectSecondMinigame.jsx`, `src/index.js`, `RockPaperScissorsMinigame.jsx`, `RatMinigame.jsx`, `RoundResults.jsx`, `FinalTraps.jsx`, `PhoneScreenGuard.jsx`, `SiegeMinigame.jsx`, `Reactions.jsx`, `WelcomePlayers.jsx`, `WhoseFaceMinigame.jsx`, `PenguinsMinigame.jsx`, `MathRushMinigame.jsx`?**
  _High betweenness centrality (0.109) - this node is a cross-community bridge._
- **Are the 26 inferred relationships involving `createStore()` (e.g. with `countQuestionsInCategory()` and `createCategory()`) actually correct?**
  _`createStore()` has 26 INFERRED edges - model-reasoned connections that need verification._
- **What connects `codebase-memory-mcp`, `RFC-4180` to the rest of the system?**
  _2 weakly-connected nodes found - possible missing edges._
- **Should `mapUkraine.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09065679925994449 - nodes in this community are weakly interconnected._
- **Why does `gameClock` connect `gameClock.js` to `App.js`, `createPenguinScene`, `GlobeMinigame.jsx`, `TugOfWarMinigame.jsx`, `HotBombMinigame.jsx`, `BlurPictureMinigame.jsx`, `FinalBattle.jsx`, `RhythmMinigame.jsx`, `ColorTrapMinigame.jsx`, `MapUkraineMinigame.jsx`, `MemoryMinigame.jsx`, `TapeMeasureMinigame.jsx`, `MinigameHost.jsx`, `DrawShapeMinigame.jsx`, `ShellShockMinigame.jsx`, `TranslateMinigame.jsx`, `PerfectSecondMinigame.jsx`, `RockPaperScissorsMinigame.jsx`, `RatMinigame.jsx`, `RoundResults.jsx`, `deathSounds.js`, `FinalTraps.jsx`, `SiegeMinigame.jsx`, `createSiegeScene`, `WelcomePlayers.jsx`, `WhoseFaceMinigame.jsx`, `PenguinsMinigame.jsx`, `MathRushMinigame.jsx`?**
  _High betweenness centrality (0.082) - this node is a cross-community bridge._
- **Should `tapeMeasure.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06874717322478517 - nodes in this community are weakly interconnected._
- **Why does `createStore()` connect `createStore` to `questions.js`, `store.test.js`, `server.js`?**
  _High betweenness centrality (0.016) - this node is a cross-community bridge._