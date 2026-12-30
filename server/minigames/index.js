/**
 * Minigame registry.
 *
 * `selectForRound(roundIndex, history)` returns an ordered list of candidate
 * minigames for the round that just ended. phases.js runs the first one whose
 * `buildContest()` returns a contest (i.e. whose trigger condition is met) and
 * records its id in `room.minigameHistory`; if none match, no minigame runs.
 *
 * Trigger conditions:
 *   trueFalse — 2+ players wrong
 *   rps       — 2+ players wrong
 *   hotBomb   — 1+ player wrong, everyone alive plays
 *   tugOfWar  — 2/4/6/8 players wrong (two equal teams)          RARE
 *   rat       — 2+ players wrong (secret vote among them)
 *   memory    — 2+ players wrong (remember the coloured row)
 *   tune      — 1+ player wrong, every living player plays (5 song rounds)
 *   mathRush  — 1+ player wrong
 *   perfectSecond — 1+ player wrong, everyone plays (stop the clock at 10.00 s)
 *   tapeMeasure — 1+ player wrong, everyone plays (pull the tape to N cm)
 *   shellShock — 1+ player wrong, everyone plays (the shell game, 3 rounds)
 *   blur      — 1+ player wrong, every living player plays (3 blurred photos)
 *   map       — 1+ player wrong, every living player plays (3 cities on the map); only in «Захист України»
 *   globe     — 1+ player wrong, every living player plays (3 countries on a globe); every other category
 *   colorTrap — 1+ player wrong, every living player plays (Stroop race, 3 rounds, traps and paint bombs)
 *   draw      — 1+ player wrong, every living player plays (draw a shape from memory, 3 rounds, scored in %)
 *   translate — 1+ player wrong, every living player plays («Translate or Die»: 30 s of English -> Ukrainian, level by difficulty)
 *   rhythm    — 1+ player wrong, every living player plays (repeat the snare rhythm from the TV, 3 rounds, scored in %)   OFF (see DISABLED)
 *   faces     — 1+ player wrong, every living player plays («Чия це пика?»: 5 famous faces under falling tiles, 4 names, speed)
 *   siege     — 1+ player wrong, every living player plays («Передряга»: two teams of cannons, simultaneous volleys, wind; an odd count is fine)
 *   penguins  — 1+ player wrong, every living player plays («Пінгвіни на крижині»: one-button sumo on a rocking floe, the last one stands)
 *
 * Candidates — a minigame NEVER repeats within a game, and between games they take
 * turns (content/usage.js, "minigames"): the ones not played in this lap first, in
 * random order; when all have been played, a new lap starts. From RARE_FROM_ROUND on, a RARE minigame still unplayed
 * goes first in its lap, so a narrow trigger (e.g. «Перетягни канат» on an even count) gets
 * its chance before the game ends.
 * An EVERY_GAME minigame («Вгадай мелодію») does not wait for its turn: it jumps the queue in a
 * random round up to EVERY_GAME_BY_ROUND, or in the first later round that has a minigame.
 * It is not counted in the laps (phases.js). If none of the unplayed ones can run this round — or every one has been played — there is no minigame this round.
 *
 * Adding a minigame: require it and put it in MINIGAMES. Export `RARE = true`
 * when its trigger is narrow and it should jump the queue while unplayed.
 */
const trueFalse = require("./trueFalse");
const mathRush = require("./mathRush");
const rps = require("./rps");
const hotBomb = require("./hotBomb");
const tugOfWar = require("./tugOfWar");
const rat = require("./rat");
const memory = require("./memory");
const tune = require("./nameThatTune");
const perfectSecond = require("./perfectSecond");
const tapeMeasure = require("./tapeMeasure");
const shellShock = require("./shellShock");
const blurPicture = require("./blurPicture");
const mapUkraine = require("./mapUkraine");
const globe = require("./globe");
const colorTrap = require("./colorTrap");
const drawShape = require("./drawShape");
const translate = require("./translate");
const rhythm = require("./rhythm");
const whoseFace = require("./whoseFace");
const siege = require("./siege");
const penguins = require("./penguins");

const MINIGAMES = [trueFalse, mathRush, rps, hotBomb, tugOfWar, rat, memory, tune, perfectSecond, tapeMeasure, shellShock, blurPicture, mapUkraine, globe, colorTrap, drawShape, translate, rhythm, whoseFace, siege, penguins];

// Switched off for now: never picked in a real game (MINIGAME_DEMO still runs them). Remove the id to switch it back on.
const DISABLED = new Set(["rhythm"]);

const REGISTRY = Object.fromEntries(MINIGAMES.map((def) => [def.ID, def]));

function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const RARE_FROM_ROUND = 5;
const EVERY_GAME_BY_ROUND = 6; // leaves rounds 7-9 as spares: a round everybody got right has no minigame

/**
 * categoryName: the quiz's category (the host's choice). A minigame with
 * FOR_CATEGORY(name) plays only where it says yes («Карта України» only in
 * «Захист України», «Глобус» everywhere else). Unknown category: no filter.
 * laps: id -> the lap it was last played in (usage.laps), over all games.
 */
function selectForRound(roundIndex, history = [], rng = Math.random, { categoryName, laps = {} } = {}) {
  // Dev/demo only: MINIGAME_DEMO=rps runs that minigame after every round.
  const forced = REGISTRY[process.env.MINIGAME_DEMO];
  if (forced) return forced === mathRush ? [mathRush] : [forced, mathRush];

  const played = new Set(history);
  const fits = (def) => !def.FOR_CATEGORY || categoryName == null || def.FOR_CATEGORY(categoryName);
  const fresh = shuffle(MINIGAMES.filter((def) => !DISABLED.has(def.ID) && !played.has(def.ID) && fits(def)), rng);
  const lap = (def) => laps[def.ID] || 0;
  const rareFirst = (Number(roundIndex) || 1) >= RARE_FROM_ROUND;
  // 1/6 in round 1, 1/5 in round 2 ... certain from round 6: every round is equally likely
  const everyGameNow = rng() * (EVERY_GAME_BY_ROUND + 1 - (Number(roundIndex) || 1)) < 1;
  const outOfTurn = (def) => (def.EVERY_GAME ? (everyGameNow ? -1 : 1) : 0); // before or after all the others
  return fresh.sort((a, b) => outOfTurn(a) - outOfTurn(b) || lap(a) - lap(b) || (rareFirst ? !!b.RARE - !!a.RARE : 0));
}

function get(id) {
  return REGISTRY[id] || null;
}

module.exports = { REGISTRY, MINIGAMES, DISABLED, selectForRound, get };
