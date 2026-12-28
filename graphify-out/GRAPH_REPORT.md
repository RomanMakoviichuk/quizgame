# Graph Report - quizgame  (2026-12-28)

## Corpus Check
- 230 files · ~450,013 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: (none) 4, .map 3, .ico 2)

## Summary
- 2997 nodes · 7512 edges · 108 communities (94 shown, 14 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 698 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- mapUkraine.js
- tapeMeasure.js
- drawShape.js
- main.ef1dfa8b.js
- hotBomb.js
- blurPicture.js
- nameThatTune.js
- App.js
- globe.js
- shellShock.js
- handlers.js
- client/package.json
- colorTrap.js
- seed.js
- exam.js
- translate.js
- GlobeMinigame.jsx
- TugOfWarMinigame.jsx
- memory.test.js
- clock.js
- gameClock.js
- rhythm.js
- HotBombMinigame.jsx
- admin.js
- BlurPictureMinigame.jsx
- questions.js
- FinalBattle.jsx
- RhythmMinigame.jsx
- normalize-media.py
- 4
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
- rat.test.js
- cardWinners.test.js
- rps.js
- RatMinigame.jsx
- createFinalPreview
- TrueFalseMinigame.jsx
- md
- ao
- FinalTraps.jsx
- phases.js
- W
- PhoneScreenGuard.jsx
- FireTitle
- store.test.js
- l
- manifest.json
- Reactions.jsx
- BurningWords
- codebase-memory-mcp
- createUsage
- vo
- ce
- WhoseFaceMinigame.jsx
- g
- Pe
- n
- Re
- bots.js
- mu
- l
- store.js
- od
- createStore
- fetchFaces.js
- MathRushMinigame.jsx
- globe.test.js
- minigames/index.js
- ho
- server.js
- zu
- build-old/manifest.json
- ws
- Me
- 288
- id
- ve
- liteMode.js
- 896
- al
- reactions.test.js
- X
- mc
- zn
- ue

## God Nodes (most connected - your core abstractions)
1. `4()` - 303 edges
2. `ao()` - 61 edges
3. `l()` - 56 edges
4. `App()` - 56 edges
5. `n()` - 46 edges
6. `react` - 45 edges
7. `Re` - 43 edges
8. `l()` - 39 edges
9. `createStore()` - 39 edges
10. `HowTo()` - 39 edges

## Surprising Connections (you probably didn't know these)
- `wu()` --indirect_call--> `clearTimeout()`  [INFERRED]
  client/build-old/static/js/main.ef1dfa8b.js → client/src/game/gameClock.js
- `createStore()` --indirect_call--> `cryptoShuffle()`  [INFERRED]
  server/content/store.js → server/content/util.js
- `freshStore()` --calls--> `createStore()`  [EXTRACTED]
  server/content/store.test.js → server/content/store.js
- `FinalBattle()` --indirect_call--> `randomVictory()`  [INFERRED]
  client/src/components/FinalBattle.jsx → client/src/game/victory.js
- `socket.io-client@^4.8.4` --declares--> `socket.io-client`  [EXTRACTED]
  server/package.json → client/package.json

## Import Cycles
- None detected.

## Communities (108 total, 14 thin omitted)

### Community 0 - "mapUkraine.js"
Cohesion: 0.09
Nodes (44): mapCities(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound(), CONFIG (+36 more)

### Community 1 - "tapeMeasure.js"
Cohesion: 0.07
Nodes (60): acceptStamp(), buildContest(), buildResults(), closeRound(), CONFIG, onClientEvent(), onDisplayEvent(), onStart() (+52 more)

### Community 2 - "drawShape.js"
Cohesion: 0.06
Nodes (56): bbox(), box(), buildContest(), buildResults(), circle(), cleanStrokes(), close(), closeRound() (+48 more)

### Community 3 - "main.ef1dfa8b.js"
Cohesion: 0.02
Nodes (35): 799(), bl(), bn(), ci(), er(), Et(), fi(), fo() (+27 more)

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
Nodes (38): AFTERMATH_DEBUG_MOCK, App(), applyFinished(), applyPause(), applyResume(), emitScoresDone(), finishResultsCheck(), resetToStart() (+30 more)

### Community 8 - "globe.js"
Cohesion: 0.13
Nodes (28): CATALOG_FILE, centerOf(), closeRound(), CONFIG, contains(), crypto, distanceKm(), distanceToShapeKm() (+20 more)

### Community 9 - "shellShock.js"
Cohesion: 0.09
Nodes (43): buildContest(), buildResults(), closeRound(), CONFIG, correctAnswer(), crypto, CUPS, DIFFICULTY (+35 more)

### Community 10 - "handlers.js"
Cohesion: 0.07
Nodes (32): arm(), cancelAll(), isPaused(), pause(), resume(), schedule(), assert, test (+24 more)

### Community 11 - "client/package.json"
Cohesion: 0.06
Nodes (42): browserslist, development, production, dependencies, react@^19.2.4, react-dom@^19.2.4, react-scripts@5.0.1, socket.io-client@^4.6.1 (+34 more)

### Community 12 - "colorTrap.js"
Cohesion: 0.10
Nodes (38): answer(), blank(), boardPayload(), bombTarget(), buildContest(), buildResults(), cardFor(), closeRound() (+30 more)

### Community 13 - "seed.js"
Cohesion: 0.15
Nodes (24): buildSeed(), EXAMPLE_CATEGORIES, fs, legacyToQuestion(), loadLegacyRound(), path, createCategory(), createQuestion() (+16 more)

### Community 14 - "exam.js"
Cohesion: 0.11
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

### Community 19 - "clock.js"
Cohesion: 0.14
Nodes (33): cancel(), advanceRound(), applyMinigameLives(), armMinigame(), awardScore(), checkAllAnswered(), checkAnswers(), clearMinigame() (+25 more)

### Community 20 - "gameClock.js"
Cohesion: 0.08
Nodes (16): CinemaClip(), DARK_PAUSE_MS, DarkPause(), HorrorTimer(), IntroScene(), TypewriterSubtitles(), markAutoMuted(), arm() (+8 more)

### Community 21 - "rhythm.js"
Cohesion: 0.12
Nodes (33): buildContest(), buildResults(), cleanTaps(), closeRound(), CONFIG, crypto, decideLosers(), goPayload() (+25 more)

### Community 22 - "HotBombMinigame.jsx"
Cohesion: 0.08
Nodes (41): Bomb(), centerOf(), Chain(), clockText(), DEAD_SPRITE(), DEFAULT_CATEGORY, Embers(), EXAMPLE (+33 more)

### Community 23 - "admin.js"
Cohesion: 0.20
Nodes (32): api(), categoryModal(), debounce(), deleteCategory(), attempt(), download(), esc(), field() (+24 more)

### Community 24 - "BlurPictureMinigame.jsx"
Cohesion: 0.13
Nodes (26): blurNow(), BlurPictureMinigame(), DEFAULT_STEPS, LETTERS, Lives(), longestWord(), LOSE_SOUNDS, Picture() (+18 more)

### Community 25 - "questions.js"
Cohesion: 0.11
Nodes (26): assert, crypto, fs, mkQ(), os, path, seed(), test (+18 more)

### Community 26 - "FinalBattle.jsx"
Cohesion: 0.12
Nodes (39): FinalBattlePreview(), aliveSprite(), assignRows(), atDoorOf(), cellX(), CREDIT_ROLES, deadSprite(), DisplayScene() (+31 more)

### Community 27 - "RhythmMinigame.jsx"
Cohesion: 0.15
Nodes (27): audioCtx(), clickAt(), fallbackUrls(), noiseBuffer(), playUrl(), snareAt(), unlockAudio(), urls (+19 more)

### Community 28 - "normalize-media.py"
Cohesion: 0.12
Nodes (12): load(), main(), probe(), main(), todo(), work(), bitrate(), is_music() (+4 more)

### Community 29 - "4"
Cohesion: 0.07
Nodes (66): 4(), au(), ba(), bm(), bt(), c(), Ce(), cm() (+58 more)

### Community 30 - "finalBattle.test.js"
Cohesion: 0.14
Nodes (24): activeRacers(), beginStep(), byId(), createRace(), darknessAt(), darknessScheduleFor(), duelPair(), ENDING (+16 more)

### Community 31 - "ColorTrapMinigame.jsx"
Cohesion: 0.11
Nodes (27): Card(), COLORS, ColorTrapMinigame(), demoCard(), DemoCards(), HEX, Lives(), LOSE_SOUNDS (+19 more)

### Community 32 - "MapUkraineMinigame.jsx"
Cohesion: 0.11
Nodes (29): Stage(), HIDDEN_BORDERS, hiGroup(), INTRO_CITIES, kmText(), Lives(), loadMap(), LOSE_SOUNDS (+21 more)

### Community 33 - "MemoryMinigame.jsx"
Cohesion: 0.14
Nodes (26): ac(), blip(), ColorDot(), Lives(), LOSE_SOUNDS, MemoryMinigame(), MODE_TEXT, popSound() (+18 more)

### Community 34 - "server.js"
Cohesion: 0.18
Nodes (10): crypto, isValid(), login(), logout(), requireAuth(), sweep(), assert, test (+2 more)

### Community 35 - "media.js"
Cohesion: 0.10
Nodes (25): ANNOUNCE_DIR, ANNOUNCE_STATE_FILE, announceVideo(), ASSETS_DIR, crypto, dealFrom(), fs, LEGACY_RESULT (+17 more)

### Community 36 - "finalTraps.js"
Cohesion: 0.17
Nodes (27): afterStep(), ATTACKS, canRace(), CARD, closePick(), dealToEmptyHands(), drawCard(), eligiblePlayers() (+19 more)

### Community 37 - "TapeMeasureMinigame.jsx"
Cohesion: 0.07
Nodes (46): clamp01(), cm(), ease(), FALLBACK, IdleTape(), jokeFor(), Lives(), loop() (+38 more)

### Community 38 - "MinigameHost.jsx"
Cohesion: 0.23
Nodes (13): HowTo(), LETTERS, Lives(), LOSE_SOUNDS, NameThatTuneMinigame(), Ring(), sfx(), SPRITE() (+5 more)

### Community 39 - "tugOfWar.js"
Cohesion: 0.15
Nodes (22): begin(), buildContest(), buildResults(), canPlay(), CONFIG, crypto, failersOf(), finish() (+14 more)

### Community 40 - "DrawShapeMinigame.jsx"
Cohesion: 0.15
Nodes (23): ACCUSATIVE, bbox(), DrawPad(), DrawShapeMinigame(), fitTo(), Lives(), LOSE_SOUNDS, pctClass() (+15 more)

### Community 41 - "whoseFace.js"
Cohesion: 0.06
Nodes (55): afterIntro(), buildContest(), buildResults(), CATALOG_FILE, catalogProblem(), clean(), closeRound(), CONFIG (+47 more)

### Community 42 - "ShellShockMinigame.jsx"
Cohesion: 0.15
Nodes (23): ac(), CupArt(), CupDefs(), CUPS, ease(), knock(), Lives(), loop() (+15 more)

### Community 43 - "TranslateMinigame.jsx"
Cohesion: 0.15
Nodes (22): FancyTitle(), Scanlines(), DEMO, Demo(), LEVEL, Lives(), LOSE_SOUNDS, plural() (+14 more)

### Community 44 - "PerfectSecondMinigame.jsx"
Cohesion: 0.14
Nodes (21): diffText(), FALLBACK, Lives(), loop(), LOSE_SOUNDS, PerfectSecondMinigame(), placeWord(), pos() (+13 more)

### Community 45 - "src/index.js"
Cohesion: 0.09
Nodes (27): download(), ensureWorker(), eta(), keyOf(), mb(), MediaPreloader(), plan(), SoundUnlock() (+19 more)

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

### Community 50 - "rps.js"
Cohesion: 0.15
Nodes (19): BEATS, beats(), buildContest(), buildResults(), CHOICES, crypto, finishChoosing(), onClientEvent() (+11 more)

### Community 51 - "RatMinigame.jsx"
Cohesion: 0.18
Nodes (17): AlarmClock(), Chalkboard(), Classroom(), DECISION_SOUND(), DeskScene(), HOST_LINES, Lives(), LOSE_SOUNDS (+9 more)

### Community 52 - "createFinalPreview"
Cohesion: 0.20
Nodes (18): AT_ME, ATTACKS, createFinalPreview(), ask(), closeTraps(), openTraps(), pass(), play() (+10 more)

### Community 53 - "TrueFalseMinigame.jsx"
Cohesion: 0.13
Nodes (18): FadeVideo, LITE_STILLS, mood(), ROUND_RESULTS_MS, RoundResults(), sprite(), Verdict(), DEAD_SPRITE() (+10 more)

### Community 54 - "md"
Cohesion: 0.07
Nodes (61): ad(), Ae(), ai(), bd(), cd(), Cs(), dd(), $e() (+53 more)

### Community 55 - "ao"
Cohesion: 0.08
Nodes (60): _a(), aa(), ao(), ar(), B(), bi(), ci(), Cr() (+52 more)

### Community 56 - "FinalTraps.jsx"
Cohesion: 0.15
Nodes (23): CARD_INFO, cardOf(), cursedText(), ERRORS, errorText(), FORCES, groupCards(), INK (+15 more)

### Community 57 - "phases.js"
Cohesion: 0.18
Nodes (24): now(), allAnswered(), awardTrapCards(), displayMinigameSnapshot(), emitToPlayer(), endTrapPick(), finalSnapshot(), handleFinalDeparture() (+16 more)

### Community 58 - "W"
Cohesion: 0.07
Nodes (13): createSocket(), doClose(), doOpen(), doWrite(), F(), K, q(), request() (+5 more)

### Community 59 - "PhoneScreenGuard.jsx"
Cohesion: 0.47
Nodes (10): PhoneScreenGuard(), canFullscreen(), doc(), enterFullscreen(), exitFullscreen(), isFullscreen(), isInstalledApp(), isIOS() (+2 more)

### Community 60 - "FireTitle"
Cohesion: 0.24
Nodes (6): FireTitle(), RoundIntro(), BUTTON_COLORS, sprite(), WELCOME_MS, WelcomePlayers()

### Community 61 - "store.test.js"
Cohesion: 0.07
Nodes (27): assert, crypto, fourAnswers(), freshStore(), fs, makeQuestion(), os, path (+19 more)

### Community 62 - "l"
Cohesion: 0.12
Nodes (36): al(), bl(), cl(), dl(), ed(), el(), fl(), Gc() (+28 more)

### Community 63 - "manifest.json"
Cohesion: 0.22
Nodes (8): background_color, display, display_override, icons, name, short_name, start_url, theme_color

### Community 64 - "Reactions.jsx"
Cohesion: 0.31
Nodes (7): REACTION_EMOJI, ReactionBar(), ReactionFloat(), ReactionLayer(), SLOT_COLORS, slotColor(), useReactionSender()

### Community 69 - "createUsage"
Cohesion: 0.44
Nodes (9): createUsage(), draw(), entry(), has(), load(), mark(), save(), usedSet() (+1 more)

### Community 70 - "vo"
Cohesion: 0.17
Nodes (29): bo(), cc(), dc(), Do(), Dr(), ec(), eo(), go() (+21 more)

### Community 71 - "ce"
Cohesion: 0.15
Nodes (4): ce, de, o(), r()

### Community 72 - "WhoseFaceMinigame.jsx"
Cohesion: 0.13
Nodes (25): FilmFrame(), DEFAULT_REVEAL, FaceHero(), LETTERS, Lives(), LOSE_SOUNDS, plural(), pointsNow() (+17 more)

### Community 73 - "g"
Cohesion: 0.24
Nodes (26): da(), Fs(), Hs(), ma(), a(), c(), d(), f() (+18 more)

### Community 75 - "n"
Cohesion: 0.08
Nodes (22): 391(), 43(), 579(), 672(), 853(), 950(), ea(), gd() (+14 more)

### Community 77 - "bots.js"
Cohesion: 0.10
Nodes (40): call(), connectExam(), fmtDuration(), grade12(), gradeLevel(), gradeScale(), readJSON(), SERVER_URL (+32 more)

### Community 78 - "mu"
Cohesion: 0.15
Nodes (23): ac(), Bu(), em(), et(), gr(), gu(), hu(), Iu() (+15 more)

### Community 79 - "l"
Cohesion: 0.17
Nodes (23): ct(), dt(), l(), Mi(), Pu(), Qe(), rt(), c() (+15 more)

### Community 80 - "store.js"
Cohesion: 0.13
Nodes (13): RFC-4180, express, path, escapeField(), parseCsv(), toCsv(), importCSV(), defaultStore (+5 more)

### Community 81 - "od"
Cohesion: 0.13
Nodes (20): at(), bc(), bd(), $c(), cd(), D(), Dc(), kc() (+12 more)

### Community 82 - "createStore"
Cohesion: 0.21
Nodes (21): createStore(), countQuestionsInCategory(), deleteCategory(), ensureLoaded(), exportCSV(), exportJSON(), filteredQuestions(), filterSets() (+13 more)

### Community 83 - "fetchFaces.js"
Cohesion: 0.19
Nodes (20): api(), args, CATALOG, CHECK, chunks(), commonsInfo(), download(), extOf() (+12 more)

### Community 84 - "MathRushMinigame.jsx"
Cohesion: 0.21
Nodes (13): Backdrop(), DEAD_SPRITE(), DOODLES, LOSE_SOUNDS, MathRushMinigame(), OPTION_COLORS, Race, randomLoseSound() (+5 more)

### Community 85 - "globe.test.js"
Cohesion: 0.15
Nodes (18): isDefenceCategory(), norm(), buildContest(), buildResults(), catalogProblem(), decideLosers(), FOR_CATEGORY(), goPayload() (+10 more)

### Community 86 - "minigames/index.js"
Cohesion: 0.23
Nodes (9): DISABLED, get(), MINIGAMES, REGISTRY, selectForRound(), shuffle(), ALL, assert (+1 more)

### Community 87 - "ho"
Cohesion: 0.24
Nodes (18): br(), Bs(), ca(), d(), fo(), Fu(), ho(), io() (+10 more)

### Community 88 - "server.js"
Cohesion: 0.13
Nodes (10): router, adminDir, app, CLIENT_LOG, express, fs, http, io (+2 more)

### Community 89 - "zu"
Cohesion: 0.20
Nodes (14): em(), Fe(), Gu(), le(), nm(), Ou(), qu(), rm() (+6 more)

### Community 90 - "build-old/manifest.json"
Cohesion: 0.22
Nodes (8): background_color, display, display_override, icons, name, short_name, start_url, theme_color

### Community 91 - "ws"
Cohesion: 0.21
Nodes (13): e(), As(), ds(), _e(), Ft(), I(), ls(), _o() (+5 more)

### Community 92 - "Me"
Cohesion: 0.22
Nodes (4): Ae(), $e, Ie(), Me

### Community 93 - "288"
Cohesion: 0.27
Nodes (5): 288(), A(), C(), I(), M()

### Community 94 - "id"
Cohesion: 0.20
Nodes (10): B(), [ca.fanfare](), [ca.perfect](), id(), Kt(), _n(), Pn(), Qt() (+2 more)

### Community 95 - "ve"
Cohesion: 0.29
Nodes (6): ge(), je(), Se, ve(), We(), xe()

### Community 96 - "liteMode.js"
Cohesion: 0.73
Nodes (5): enable(), installLiteMode(), store(), stored(), watchFps()

### Community 100 - "896"
Cohesion: 0.64
Nodes (8): 896(), a(), E(), n(), r(), s(), T(), y()

### Community 101 - "al"
Cohesion: 0.32
Nodes (8): al(), Ka(), nl(), Qa(), rl(), sl(), Xa(), ya()

### Community 103 - "reactions.test.js"
Cohesion: 0.29
Nodes (5): CONFIG, EMOJI, react(), assert, test

## Knowledge Gaps
- **2 isolated node(s):** `RFC-4180`, `codebase-memory-mcp`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 769 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `wu()` connect `l` to `main.ef1dfa8b.js`, `createFinalPreview`, `n`, `id`?**
  _High betweenness centrality (0.360) - this node is a cross-community bridge._
- **Are the 22 inferred relationships involving `4()` (e.g. with `ai()` and `bl()`) actually correct?**
  _`4()` has 22 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `codebase-memory-mcp` to the rest of the system?**
  _2 weakly-connected nodes found - possible missing edges._
- **Should `mapUkraine.js` be split into smaller, more focused modules?**
  _Cohesion score 0.09065679925994449 - nodes in this community are weakly interconnected._
- **Why does `clearTimeout()` connect `createFinalPreview` to `gameClock.js`, `FinalTraps.jsx`, `l`?**
  _High betweenness centrality (0.360) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `ao()` (e.g. with `sl()` and `yo()`) actually correct?**
  _`ao()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `tapeMeasure.js` be split into smaller, more focused modules?**
  _Cohesion score 0.06874717322478517 - nodes in this community are weakly interconnected._