# Graph Report - quizgame  (2026-12-28)

## Corpus Check
- 216 files · ~375,567 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 3, .ico 1)

## Summary
- 2111 nodes · 5009 edges · 68 communities (64 shown, 4 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 454 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- mapUkraine.js
- tapeMeasure.js
- drawShape.js
- src/index.js
- hotBomb.js
- blurPicture.js
- nameThatTune.js
- App.js
- globe.js
- shellShock.js
- handlers.js
- client/package.json
- colorTrap.js
- createStore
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
- store.js
- finalBattle.test.js
- ColorTrapMinigame.jsx
- MapUkraineMinigame.jsx
- MemoryMinigame.jsx
- server.js
- media.js
- finalTraps.js
- TapeMeasureMinigame.jsx
- MinigameHost.jsx
- minigames/index.js
- DrawShapeMinigame.jsx
- phases.test.js
- ShellShockMinigame.jsx
- TranslateMinigame.jsx
- PerfectSecondMinigame.jsx
- src/index.js
- RockPaperScissorsMinigame.jsx
- mathRush.js
- rat.test.js
- cardWinners.test.js
- RatMinigame.jsx
- createFinalPreview
- RoundResults.jsx
- deathSounds.js
- FinalTraps.jsx
- startFinalBattle
- PhoneScreenGuard.jsx
- WelcomePlayers.jsx
- store.test.js
- manifest.json
- Reactions.jsx
- BurningWords
- codebase-memory-mcp
- clock.js
- ref_node_assert
- MathRushMinigame.jsx

## God Nodes (most connected - your core abstractions)
1. `App()` - 56 edges
2. `react` - 44 edges
3. `createStore()` - 39 edges
4. `HowTo()` - 37 edges
5. `playVictory()` - 34 edges
6. `gameClock` - 33 edges
7. `GlobeMinigame()` - 27 edges
8. `DisplayScene()` - 23 edges
9. `BlurPictureMinigame()` - 23 edges
10. `RhythmMinigame()` - 23 edges

## Surprising Connections (you probably didn't know these)
- `FinalBattle()` --indirect_call--> `randomVictory()`  [INFERRED]
  client/src/components/FinalBattle.jsx → client/src/game/victory.js
- `createFinalPreview()` --indirect_call--> `clearTimeout()`  [INFERRED]
  client/src/components/finalBattlePreview.js → client/src/game/gameClock.js
- `createStore()` --indirect_call--> `cryptoShuffle()`  [INFERRED]
  server/content/store.js → server/content/util.js
- `freshStore()` --calls--> `createStore()`  [EXTRACTED]
  server/content/store.test.js → server/content/store.js
- `socket.io-client@^4.8.4` --declares--> `socket.io-client`  [EXTRACTED]
  server/package.json → client/package.json

## Import Cycles
- None detected.

## Communities (68 total, 4 thin omitted)

### Community 0 - "mapUkraine.js"
Cohesion: 0.06
Nodes (63): accuracy(), addBot(), BOMB_WORDS, BOT_ACCURACY, bots, chooseAnswer(), crypto, fs (+55 more)

### Community 1 - "tapeMeasure.js"
Cohesion: 0.07
Nodes (60): acceptStamp(), buildContest(), buildResults(), closeRound(), CONFIG, onClientEvent(), onDisplayEvent(), onStart() (+52 more)

### Community 2 - "drawShape.js"
Cohesion: 0.06
Nodes (56): bbox(), box(), buildContest(), buildResults(), circle(), cleanStrokes(), close(), closeRound() (+48 more)

### Community 3 - "src/index.js"
Cohesion: 0.13
Nodes (21): download(), ensureWorker(), eta(), keyOf(), mb(), MediaPreloader(), plan(), detect() (+13 more)

### Community 4 - "hotBomb.js"
Cohesion: 0.08
Nodes (58): bombWordsFor(), active(), arm(), broadcast(), buildContest(), buildResults(), CONFIG, crypto (+50 more)

### Community 5 - "blurPicture.js"
Cohesion: 0.08
Nodes (49): afterIntro(), blurAt(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound() (+41 more)

### Community 6 - "nameThatTune.js"
Cohesion: 0.08
Nodes (45): afterIntro(), AUDIO_DIR, audioTokens, audioUrlFor(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem() (+37 more)

### Community 7 - "App.js"
Cohesion: 0.07
Nodes (37): AFTERMATH_DEBUG_MOCK, App(), applyFinished(), applyPause(), applyResume(), emitScoresDone(), finishResultsCheck(), resetToStart() (+29 more)

### Community 8 - "globe.js"
Cohesion: 0.09
Nodes (47): globeCountries(), isDefenceCategory(), norm(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), centerOf() (+39 more)

### Community 9 - "shellShock.js"
Cohesion: 0.09
Nodes (43): buildContest(), buildResults(), closeRound(), CONFIG, correctAnswer(), crypto, CUPS, DIFFICULTY (+35 more)

### Community 10 - "handlers.js"
Cohesion: 0.13
Nodes (16): handleDeparture(), removePlayer(), resolveCategoryId(), fakeIo(), setup(), categoryReadiness(), addPlayer(), createRoom() (+8 more)

### Community 11 - "client/package.json"
Cohesion: 0.06
Nodes (42): browserslist, development, production, dependencies, react@^19.2.4, react-dom@^19.2.4, react-scripts@5.0.1, socket.io-client@^4.6.1 (+34 more)

### Community 12 - "colorTrap.js"
Cohesion: 0.10
Nodes (38): answer(), blank(), boardPayload(), bombTarget(), buildContest(), buildResults(), cardFor(), closeRound() (+30 more)

### Community 13 - "createStore"
Cohesion: 0.15
Nodes (33): createStore(), countQuestionsInCategory(), createCategory(), createQuestion(), deleteCategory(), deleteQuestion(), duplicateQuestion(), ensureLoaded() (+25 more)

### Community 14 - "exam.js"
Cohesion: 0.10
Nodes (38): defaultStore, allDone(), answer(), armTimer(), cleanName(), create(), crypto, csvFor() (+30 more)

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
Nodes (36): cancel(), schedule(), advanceRound(), applyMinigameLives(), armMinigame(), awardScore(), checkAnswers(), clearMinigame() (+28 more)

### Community 20 - "gameClock.js"
Cohesion: 0.09
Nodes (16): CinemaClip(), DARK_PAUSE_MS, DarkPause(), HorrorTimer(), IntroScene(), markAutoMuted(), arm(), clearTimeout() (+8 more)

### Community 21 - "rhythm.js"
Cohesion: 0.05
Nodes (60): createUsage(), draw(), entry(), has(), load(), mark(), save(), usedSet() (+52 more)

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
Cohesion: 0.11
Nodes (26): assert, crypto, fs, mkQ(), os, path, seed(), test (+18 more)

### Community 26 - "FinalBattle.jsx"
Cohesion: 0.10
Nodes (38): FinalBattlePreview(), aliveSprite(), assignRows(), atDoorOf(), cellX(), CREDIT_ROLES, deadSprite(), DisplayScene() (+30 more)

### Community 27 - "RhythmMinigame.jsx"
Cohesion: 0.14
Nodes (28): StartPill(), audioCtx(), clickAt(), fallbackUrls(), noiseBuffer(), playUrl(), snareAt(), unlockAudio() (+20 more)

### Community 28 - "normalize-media.py"
Cohesion: 0.12
Nodes (12): load(), main(), probe(), main(), todo(), work(), bitrate(), is_music() (+4 more)

### Community 29 - "store.js"
Cohesion: 0.13
Nodes (22): RFC-4180, escapeField(), parseCsv(), toCsv(), buildSeed(), EXAMPLE_CATEGORIES, fs, legacyToQuestion() (+14 more)

### Community 30 - "finalBattle.test.js"
Cohesion: 0.14
Nodes (24): activeRacers(), allAnswered(), beginStep(), byId(), createRace(), darknessAt(), darknessScheduleFor(), duelPair() (+16 more)

### Community 31 - "ColorTrapMinigame.jsx"
Cohesion: 0.09
Nodes (33): Card(), COLORS, ColorTrapMinigame(), demoCard(), DemoCards(), HEX, Lives(), LOSE_SOUNDS (+25 more)

### Community 32 - "MapUkraineMinigame.jsx"
Cohesion: 0.14
Nodes (22): HIDDEN_BORDERS, hiGroup(), INTRO_CITIES, kmText(), Lives(), loadMap(), LOSE_SOUNDS, MapUkraineMinigame() (+14 more)

### Community 33 - "MemoryMinigame.jsx"
Cohesion: 0.14
Nodes (26): ac(), blip(), ColorDot(), Lives(), LOSE_SOUNDS, MemoryMinigame(), MODE_TEXT, popSound() (+18 more)

### Community 34 - "server.js"
Cohesion: 0.08
Nodes (22): crypto, isValid(), login(), logout(), requireAuth(), sweep(), assert, test (+14 more)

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
Cohesion: 0.21
Nodes (14): LETTERS, Lives(), LOSE_SOUNDS, NameThatTuneMinigame(), Ring(), sfx(), SPRITE(), Stage() (+6 more)

### Community 39 - "minigames/index.js"
Cohesion: 0.06
Nodes (49): DISABLED, MINIGAMES, REGISTRY, selectForRound(), shuffle(), ALL, assert, test (+41 more)

### Community 40 - "DrawShapeMinigame.jsx"
Cohesion: 0.13
Nodes (27): ACCUSATIVE, bbox(), DrawPad(), DrawShapeMinigame(), fitTo(), Lives(), LOSE_SOUNDS, pctClass() (+19 more)

### Community 41 - "phases.test.js"
Cohesion: 0.14
Nodes (7): assert, crypto, fs, os, path, test, TMP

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
Nodes (50): SoundUnlock(), call(), connectExam(), fmtDuration(), grade12(), gradeLevel(), gradeScale(), readJSON() (+42 more)

### Community 46 - "RockPaperScissorsMinigame.jsx"
Cohesion: 0.17
Nodes (21): Arena, arrowGeometry(), battleLines(), BEATS, BUTTON_ORDER, FIGHTERS, IMG(), LOSE_SOUNDS (+13 more)

### Community 47 - "mathRush.js"
Cohesion: 0.17
Nodes (19): buildContest(), buildResults(), CONFIG, crypto, isMaxLevel(), makePool(), makeProduct(), makeQuestion() (+11 more)

### Community 48 - "rat.test.js"
Cohesion: 0.19
Nodes (21): buildContest(), buildResults(), CHOICES, CONFIG, decide(), goPayload(), isWrong(), onClientEvent() (+13 more)

### Community 49 - "cardWinners.test.js"
Cohesion: 0.31
Nodes (9): better(), cardWinners(), paidPlaces(), placeKeys(), assert, ids(), run(), scored() (+1 more)

### Community 51 - "RatMinigame.jsx"
Cohesion: 0.18
Nodes (17): AlarmClock(), Chalkboard(), Classroom(), DECISION_SOUND(), DeskScene(), HOST_LINES, Lives(), LOSE_SOUNDS (+9 more)

### Community 52 - "createFinalPreview"
Cohesion: 0.22
Nodes (17): AT_ME, ATTACKS, createFinalPreview(), ask(), closeTraps(), openTraps(), pass(), play() (+9 more)

### Community 53 - "RoundResults.jsx"
Cohesion: 0.10
Nodes (22): FadeVideo, LITE_STILLS, MINIGAME_COMPONENTS, MinigameHost(), PauseOverlay(), mood(), ROUND_RESULTS_MS, RoundResults() (+14 more)

### Community 54 - "deathSounds.js"
Cohesion: 0.29
Nodes (8): DEATH_SOUNDS, KILL_SOUNDS, nextDeath, nextKill, playDeathSound(), playKillAndDeath(), playKillSound(), playOnce()

### Community 56 - "FinalTraps.jsx"
Cohesion: 0.15
Nodes (25): MobileController(), statusLabel(), CARD_INFO, cardOf(), CurseBanner(), cursedText(), ERRORS, errorText() (+17 more)

### Community 57 - "startFinalBattle"
Cohesion: 0.22
Nodes (21): now(), awardTrapCards(), displayMinigameSnapshot(), emitToPlayer(), endTrapPick(), finalSnapshot(), handleFinalDeparture(), nextFinalStep() (+13 more)

### Community 59 - "PhoneScreenGuard.jsx"
Cohesion: 0.47
Nodes (10): PhoneScreenGuard(), canFullscreen(), doc(), enterFullscreen(), exitFullscreen(), isFullscreen(), isInstalledApp(), isIOS() (+2 more)

### Community 60 - "WelcomePlayers.jsx"
Cohesion: 0.40
Nodes (4): BUTTON_COLORS, sprite(), WELCOME_MS, WelcomePlayers()

### Community 61 - "store.test.js"
Cohesion: 0.18
Nodes (9): assert, crypto, fourAnswers(), freshStore(), fs, makeQuestion(), os, path (+1 more)

### Community 63 - "manifest.json"
Cohesion: 0.22
Nodes (8): background_color, display, display_override, icons, name, short_name, start_url, theme_color

### Community 64 - "Reactions.jsx"
Cohesion: 0.31
Nodes (7): REACTION_EMOJI, ReactionBar(), ReactionFloat(), ReactionLayer(), SLOT_COLORS, slotColor(), useReactionSender()

### Community 69 - "clock.js"
Cohesion: 0.24
Nodes (9): arm(), cancelAll(), isPaused(), pause(), resume(), assert, test, checkAllAnswered() (+1 more)

### Community 71 - "ref_node_assert"
Cohesion: 0.25
Nodes (5): CONFIG, EMOJI, react(), assert, test

### Community 84 - "MathRushMinigame.jsx"
Cohesion: 0.23
Nodes (13): Backdrop(), DEAD_SPRITE(), DOODLES, LOSE_SOUNDS, MathRushMinigame(), OPTION_COLORS, Race, randomLoseSound() (+5 more)

## Knowledge Gaps
- **2 isolated node(s):** `RFC-4180`, `codebase-memory-mcp`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 578 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `RoundResults.jsx` to `src/index.js`, `App.js`, `client/package.json`, `GlobeMinigame.jsx`, `TugOfWarMinigame.jsx`, `gameClock.js`, `HotBombMinigame.jsx`, `BlurPictureMinigame.jsx`, `FinalBattle.jsx`, `RhythmMinigame.jsx`, `ColorTrapMinigame.jsx`, `MapUkraineMinigame.jsx`, `MemoryMinigame.jsx`, `TapeMeasureMinigame.jsx`, `MinigameHost.jsx`, `DrawShapeMinigame.jsx`, `ShellShockMinigame.jsx`, `TranslateMinigame.jsx`, `PerfectSecondMinigame.jsx`, `src/index.js`, `RockPaperScissorsMinigame.jsx`, `RatMinigame.jsx`, `FinalTraps.jsx`, `PhoneScreenGuard.jsx`, `WelcomePlayers.jsx`, `Reactions.jsx`, `MathRushMinigame.jsx`?**
  _High betweenness centrality (0.121) - this node is a cross-community bridge._
- **Are the 26 inferred relationships involving `createStore()` (e.g. with `countQuestionsInCategory()` and `createCategory()`) actually correct?**
  _`createStore()` has 26 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `codebase-memory-mcp` to the rest of the system?**
  _2 weakly-connected nodes found - possible missing edges._
- **Should `mapUkraine.js` be split into smaller, more focused modules?**
  _Cohesion score 0.05711849957374254 - nodes in this community are weakly interconnected._
- **Why does `gameClock` connect `gameClock.js` to `App.js`, `GlobeMinigame.jsx`, `TugOfWarMinigame.jsx`, `HotBombMinigame.jsx`, `BlurPictureMinigame.jsx`, `FinalBattle.jsx`, `RhythmMinigame.jsx`, `ColorTrapMinigame.jsx`, `MapUkraineMinigame.jsx`, `MemoryMinigame.jsx`, `TapeMeasureMinigame.jsx`, `MinigameHost.jsx`, `DrawShapeMinigame.jsx`, `ShellShockMinigame.jsx`, `TranslateMinigame.jsx`, `PerfectSecondMinigame.jsx`, `RockPaperScissorsMinigame.jsx`, `RatMinigame.jsx`, `RoundResults.jsx`, `deathSounds.js`, `FinalTraps.jsx`, `WelcomePlayers.jsx`, `MathRushMinigame.jsx`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._
- **Should `tapeMeasure.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06874717322478517 - nodes in this community are weakly interconnected._
- **Should `drawShape.js` be split into smaller, more focused modules?**
  _Cohesion score 0.062003968253968256 - nodes in this community are weakly interconnected._