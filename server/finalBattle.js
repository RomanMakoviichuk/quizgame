/**
 * Final race rules — pure functions, no io, no timers (phases.js drives them).
 *
 *   createRace(players)            everyone races; start cell from the rating vs the leader
 *   beginStep(race, correctIndex)  open a question
 *   submitAnswer(race, id, index)  first answer per player only; server arrival seq
 *   resolveStep(race, fx)          move 4/3/2 -> door -> trap cards -> exit check -> grabs -> darkness -> end check
 *
 * Participant status: "racing" -> "escaped" (exactly one: race.winnerId)
 *                               -> "consumed" (darkness reached their cell)
 * `wasGhost` is display-only: ghosts race on equal terms.
 */
const { FINAL } = require("./config");

// ALL_CONSUMED (the shadow took everyone in the final) and DRAW (everyone died
// before the final) both end the game without a winner — a draw.
const ENDING = { ESCAPED: "escaped", ALL_CONSUMED: "all_consumed", DRAW: "draw" };

/**
 * Rating -> start cell, relative to the best rating in the final:
 * the leader starts in the middle (START_MAX), 0 points on START_MIN, everyone
 * else in proportion (half the leader's points -> halfway). Always START_MIN..START_MAX.
 */
function startPosition(score, bestScore) {
  const s = Math.max(0, Number(score) || 0);
  const best = Math.max(0, Number(bestScore) || 0);
  if (best <= 0) return FINAL.START_MIN;
  const share = Math.min(1, s / best);
  return FINAL.START_MIN + Math.round(share * (FINAL.START_MAX - FINAL.START_MIN));
}

function darknessScheduleFor(playerCount) {
  return (
    FINAL.DARKNESS.find((s) => playerCount <= s.maxPlayers) ||
    FINAL.DARKNESS[FINAL.DARKNESS.length - 1]
  );
}

/** Darkness cell after `step` questions by its schedule (resolveStep may hold it back). */
function darknessAt(step, playerCount) {
  const sched = darknessScheduleFor(playerCount);
  let pos = FINAL.DARKNESS_START;
  for (let i = sched.grace + 1; i <= step; i++) {
    const phase = sched.phases.find((p) => i <= p.untilStep);
    pos += phase ? phase.delta : 0;
  }
  return pos;
}

function createRace(players) {
  const best = Math.max(0, ...players.map((p) => Number(p.score) || 0));
  const participants = players.map((p) => ({
    id: p.id,
    name: p.name,
    characterSlot: p.characterSlot ?? 1,
    wasGhost: !!p.isGhost,
    score: p.score || 0,
    start: startPosition(p.score, best),
    pos: startPosition(p.score, best),
    status: "racing",
    consumedAtStep: null,
    disconnected: false,
  }));
  return {
    participants,
    playerCount: participants.length,
    step: 0,
    darkness: FINAL.DARKNESS_START,
    exit: FINAL.EXIT,
    winnerId: null,
    ending: null,
    duel: null, // [id, id] while two racers fight it out (duelPair)
    duelsShown: [],
    open: false, // accepting answers
    correctIndex: null,
    answers: new Map(), // playerId -> { answerIndex, seq }
    seq: 0,
  };
}

const byId = (race, id) => race.participants.find((p) => p.id === id) || null;

/** Racing and still connected — the players a question waits for. */
function activeRacers(race) {
  return race.participants.filter((p) => p.status === "racing" && !p.disconnected);
}

function beginStep(race, correctIndex) {
  if (race.ending) return false;
  race.step += 1;
  race.open = true;
  race.correctIndex = correctIndex;
  race.answers = new Map();
  race.seq = 0;
  return true;
}

/**
 * Only a player's first answer counts; the consumed answer too (they grab the
 * leader, see resolveStep) but nobody waits for them. Returns { accepted }.
 */
function submitAnswer(race, playerId, answerIndex) {
  if (!race.open) return { accepted: false };
  const p = byId(race, playerId);
  if (!p || p.disconnected) return { accepted: false };
  if (race.answers.has(playerId)) return { accepted: false };
  const idx = Number(answerIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx > 3) return { accepted: false };
  race.seq += 1;
  race.answers.set(playerId, { answerIndex: idx, seq: race.seq });
  return { accepted: true };
}

function allAnswered(race) {
  const active = activeRacers(race);
  return active.length > 0 && active.every((p) => race.answers.has(p.id));
}

function markDisconnected(race, playerId) {
  const p = byId(race, playerId);
  if (p) p.disconnected = true;
}

/** The phone came back: it races again from the next question. */
function markReconnected(race, playerId) {
  const p = byId(race, playerId);
  if (p) p.disconnected = false;
}

/**
 * Close the question and apply it. Order inside a step:
 *   1. correct answers move by server arrival: FINAL.MOVES for the first three
 *      (+4/+3/+2), then MOVE_OTHER_CORRECT (+1) for every later one; capped at EXIT.
 *      A racer within SECOND_WIND_GAP of the darkness moves SECOND_WIND more.
 *      «Лід» halves the target's move (rounded up), «Підніжка» cancels it
 *   2. the door on EXIT is locked: whoever stood there when the question opened
 *      escapes with a correct answer, otherwise the door throws them DOOR_SLAM back
 *   3. trap cards (`fx`, see finalTraps.stepEffects): «Підніжка» (-TRIP for a
 *      target who didn't answer right), then «Крадіжка» (STEAL cells from the
 *      target to the thief). They can't be thrown at a racer who already stands at the door
 *   4. the earliest correct answer still at the door wins -> race over
 *   5. every consumed player who answered correctly pulls the leading racer
 *      GRAB back (GRAB_MAX in all); the door cell is lit: no grabs, no darkness there
 *   6. the darkness advances, up to MERCY_STEPS never onto the leading racer;
 *      racers on or behind it are consumed — one a card pushed back into it too
 *   7. nobody left racing (and connected) -> "all consumed" ending
 */
function resolveStep(race, fx = {}) {
  if (!race.open) return null;
  race.open = false;
  const T = FINAL.TRAPS;
  const iced = new Set(fx.ice || []);
  const tripped = new Set((fx.trips || []).map((t) => t.targetId));

  const allCorrect = [...race.answers.entries()]
    .filter(([, a]) => a.answerIndex === race.correctIndex)
    .sort((a, b) => a[1].seq - b[1].seq)
    .map(([id]) => id);
  const correct = allCorrect.filter((id) => byId(race, id).status === "racing");
  const grabbers = allCorrect.filter((id) => byId(race, id).status === "consumed");
  const atDoor = race.participants.filter((p) => p.status === "racing" && p.pos >= race.exit).map((p) => p.id);

  const movers = correct.map((id, rank) => {
    const p = byId(race, id);
    const from = p.pos;
    let move = FINAL.MOVES[rank] ?? FINAL.MOVE_OTHER_CORRECT;
    const wind = from - race.darkness <= FINAL.SECOND_WIND_GAP;
    if (wind) move += FINAL.SECOND_WIND;
    if (iced.has(id)) move = Math.ceil(move / 2);
    if (tripped.has(id)) move = 0;
    p.pos = Math.min(race.exit, p.pos + move);
    return { id, rank: rank + 1, from, to: p.pos, ...(iced.has(id) ? { iced: true } : {}), ...(tripped.has(id) ? { tripped: true } : {}), ...(wind ? { wind: true } : {}) };
  });

  const result = {
    step: race.step,
    correctIndex: race.correctIndex,
    correctIds: correct,
    answeredIds: [...race.answers.keys()],
    movers,
    knocks: [], // { id, from, to, kind, by } — cells a card, the door ("door") or a grab ("grab") took away
    gains: [], // { id, cells, from } — cells a thief («Крадіжка») took from racer `from`
    grabbers, // consumed players who answered correctly
    darkness: { from: race.darkness, to: race.darkness },
    consumed: [],
    winnerId: null,
    ending: null,
  };

  const knock = (id, cells, kind, by) => {
    const p = byId(race, id);
    if (!p || p.status !== "racing") return false;
    const from = p.pos;
    p.pos = Math.max(0, p.pos - cells);
    result.knocks.push({ id, from, to: p.pos, kind, by });
    return true;
  };

  for (const id of atDoor) if (!correct.includes(id)) knock(id, FINAL.DOOR_SLAM, "door", null);

  for (const trip of fx.trips || []) if (!correct.includes(trip.targetId)) knock(trip.targetId, T.TRIP, "trip", trip.by);
  for (const steal of fx.steals || []) {
    const thief = byId(race, steal.by);
    if (!knock(steal.targetId, T.STEAL, "steal", steal.by) || thief?.status !== "racing") continue;
    const { from, to } = result.knocks[result.knocks.length - 1];
    thief.pos = Math.min(race.exit, thief.pos + from - to);
    result.gains.push({ id: thief.id, cells: from - to, from: steal.targetId });
  }

  // movers are in seq order
  const finisher = movers.find((m) => atDoor.includes(m.id) && byId(race, m.id).pos >= race.exit);
  if (finisher) {
    byId(race, finisher.id).status = "escaped";
    race.winnerId = finisher.id;
    race.duel = null;
    race.ending = ENDING.ESCAPED;
    result.winnerId = finisher.id;
    result.ending = race.ending;
    return result;
  }

  const prey = race.participants
    .filter((p) => p.status === "racing" && p.pos < race.exit)
    .sort((a, b) => b.pos - a.pos)[0];
  // a hand drags them to the edge of the darkness, never into it
  const pull = prey ? Math.min(FINAL.GRAB_MAX, grabbers.length * FINAL.GRAB, prey.pos - race.darkness - 1) : 0;
  if (prey && pull > 0) knock(prey.id, pull, "grab", grabbers[0]);

  // it stops one cell behind the leading racer until MERCY_STEPS: rarely a race without a winner
  const pace = darknessAt(race.step, race.playerCount) - darknessAt(race.step - 1, race.playerCount);
  const lead = Math.max(...race.participants.filter((p) => p.status === "racing").map((p) => p.pos));
  // (short of the door by a slam too: a mistake there leaves one more try); the door cell itself is always lit
  const reach = race.step <= FINAL.MERCY_STEPS ? Math.min(race.exit - FINAL.DOOR_SLAM, lead) - 1 : race.exit - 1;
  race.darkness = Math.max(race.darkness, Math.min(race.darkness + pace, reach));
  result.darkness.to = race.darkness;
  for (const p of race.participants) {
    if (p.status === "racing" && p.pos < race.exit && p.pos <= race.darkness) {
      p.status = "consumed";
      p.consumedAtStep = race.step;
      result.consumed.push(p.id);
    }
  }

  if (activeRacers(race).length === 0) {
    race.ending = ENDING.ALL_CONSUMED;
    result.ending = race.ending;
  }
  race.duel = duelPair(race);
  // each pair gets the title card once
  const pairKey = race.duel?.join("|");
  result.duelStart = !!pairKey && !race.duelsShown.includes(pairKey);
  if (result.duelStart) race.duelsShown.push(pairKey);
  return result;
}

/**
 * A duel changes no rule, only how the TV and the phones look: two racers are
 * left, or exactly two stand at the door (the next right answer may end it).
 * A final of two is one long duel already, so it never gets the scene.
 */
function duelPair(race) {
  if (race.ending || race.playerCount < 3) return null;
  const racing = race.participants.filter((p) => p.status === "racing");
  const atDoor = racing.filter((p) => p.pos >= race.exit);
  const pair = racing.length === 2 ? racing : atDoor.length === 2 ? atDoor : null;
  return pair && pair.map((p) => p.id);
}

/** Winner, then racers by cell, then consumed (latest first); rating breaks ties. */
function standings(race) {
  const rankOf = (p) => (p.status === "escaped" ? 0 : p.status === "racing" ? 1 : 2);
  return [...race.participants]
    .sort(
      (a, b) =>
        rankOf(a) - rankOf(b) ||
        (b.consumedAtStep ?? 0) - (a.consumedAtStep ?? 0) ||
        b.pos - a.pos ||
        b.score - a.score ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    )
    .map((p, i) => ({ place: i + 1, ...publicParticipant(p) }));
}

function publicParticipant(p) {
  return {
    id: p.id,
    name: p.name,
    characterSlot: p.characterSlot,
    wasGhost: p.wasGhost,
    score: p.score,
    start: p.start,
    pos: p.pos,
    status: p.status,
    consumedAtStep: p.consumedAtStep,
    disconnected: p.disconnected,
  };
}

/** Wire snapshot of the race (no answers, no correct index). */
function publicState(race) {
  return {
    step: race.step,
    exit: race.exit,
    darkness: race.darkness,
    winnerId: race.winnerId,
    ending: race.ending,
    duel: race.duel,
    participants: race.participants.map(publicParticipant),
  };
}

module.exports = {
  ENDING,
  startPosition,
  darknessAt,
  createRace,
  beginStep,
  submitAnswer,
  allAnswered,
  markDisconnected,
  markReconnected,
  resolveStep,
  standings,
  publicState,
};
