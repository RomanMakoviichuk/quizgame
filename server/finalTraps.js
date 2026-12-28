/**
 * Trap cards of the final race — pure functions, no io, no timers (phases.js
 * drives them, finalBattle.resolveStep applies what reaches the track).
 *
 * Cards are won in minigames (minigames/cardWinners.js, drawCard) and pile up in
 * the hand without a limit (player.trapCards on the server, an array of kinds).
 * A thrown card is spent, whether or not it worked.
 * Before each final question:
 *
 *   openPick(race, hands)           who may play this question (racing + an attack card)
 *   playCard(race, hands, id, play) one card per player per question, checked here
 *   passPick(race, id)              "I play nothing"
 *   pickDone(race)                  everyone who could play has played or passed
 *   closePick(race)                 -> the plays the TV reveals
 *   useWard(race, hands, id, playId) the target cancels one card aimed at them
 *   stepEffects(race)               what the question and finalBattle.resolveStep apply
 *   afterStep(race)                 shields for the next question
 *
 * Kinds:
 *   trip    «Підніжка»       a right answer doesn't move the target, a wrong one costs TRIP cells
 *   steal   «Крадіжка»       STEAL cells from the target to you
 *   ice     «Лід»            the target's move this question is halved (rounded up)
 *   ink     «Клякса»         an ink blot over the target's answers (wipe it off with a finger)
 *   flip    «Догори ногами»  the target's answers are upside down
 *   letters «Без літер»      the target's answers lose some letters
 *   ward    «Оберіг»         not aimed: cancels one card aimed at you (during the reveal)
 *
 * Every card is "pick it, pick a rival, done": no conditions, no second choice.
 *
 * Balance: the cards that move racers (MOVERS) don't work on whoever stands at
 * the door, only the phone curses do; no aiming at yourself; the cards on one player are all of different
 * kinds (a second «Клякса» would be wasted); whoever was hit by SHIELD_AFTER or more cards can't be
 * aimed at on the next question.
 */
const { FINAL } = require("./config");

const T = FINAL.TRAPS;

const CARD = {
  TRIP: "trip",
  STEAL: "steal",
  ICE: "ice",
  INK: "ink",
  FLIP: "flip",
  LETTERS: "letters",
  WARD: "ward",
};
const KINDS = Object.values(CARD);
const ATTACKS = KINDS.filter((k) => k !== CARD.WARD);
/** Cards that change the target's place on the track: useless at the door. */
const MOVERS = [CARD.TRIP, CARD.STEAL, CARD.ICE];
/** Cards that only change the target's phone (the server just tells it). */
const PHONE_CURSES = [CARD.INK, CARD.FLIP, CARD.LETTERS];

const isKind = (k) => KINDS.includes(k);

/** A random card kind (every kind equally likely). */
function drawCard(rng = Math.random) {
  const i = Math.min(KINDS.length - 1, Math.floor(rng() * KINDS.length));
  return KINDS[i];
}

/** Adds the card (the hand has no limit). Returns whether it was added. */
function giveCard(hand, kind) {
  if (!Array.isArray(hand) || !isKind(kind)) return false;
  hand.push(kind);
  return true;
}

const racer = (race, id) => race.participants.find((p) => p.id === id) || null;
const canRace = (p) => !!p && p.status === "racing" && !p.disconnected;
const handOf = (hands, id) => (hands && hands.get(id)) || [];

function ensure(race) {
  if (!race.traps) race.traps = { pick: null, plays: [], shields: [], seq: 0 };
  return race.traps;
}

/** Players who could aim a card now: racing, connected, holding an attack card, with a target. */
function eligiblePlayers(race, hands) {
  return race.participants
    .filter((p) => canRace(p))
    .filter((p) =>
      handOf(hands, p.id).some(
        (k) => ATTACKS.includes(k) && race.participants.some((t) => !targetProblem(race, p.id, t.id, k))
      )
    )
    .map((p) => p.id);
}

/** Start choosing for the next question. Returns the eligible ids (empty: skip the phase). */
function openPick(race, hands) {
  const st = ensure(race);
  st.plays = [];
  st.pick = { step: race.step + 1, eligible: eligiblePlayers(race, hands), done: [] };
  return st.pick.eligible;
}

/** Why a target can't take this card now (null: it can). */
function targetProblem(race, byId, targetId, kind) {
  const st = ensure(race);
  if (!targetId) return "no-target";
  if (targetId === byId) return "self";
  const t = racer(race, targetId);
  if (!canRace(t)) return "not-racing";
  if (st.shields.includes(targetId)) return "shielded";
  if (MOVERS.includes(kind) && t.pos >= race.exit) return "at-door";
  if (st.plays.some((p) => p.targetId === targetId && p.kind === kind)) return "same-kind";
  return null;
}

/**
 * One card from the hand: { kind, targetId }. Returns { ok, reason, play }.
 */
function playCard(race, hands, playerId, input = {}) {
  const st = ensure(race);
  const pick = st.pick;
  if (!pick) return { ok: false, reason: "closed" };
  if (!pick.eligible.includes(playerId)) return { ok: false, reason: "not-eligible" };
  if (pick.done.includes(playerId)) return { ok: false, reason: "already" };
  const me = racer(race, playerId);
  if (!canRace(me)) return { ok: false, reason: "not-racing" };
  const kind = String(input.kind || "");
  const hand = handOf(hands, playerId);
  if (!ATTACKS.includes(kind) || !hand.includes(kind)) return { ok: false, reason: "no-card" };

  const targetId = input.targetId ? String(input.targetId) : null;
  const problem = targetProblem(race, playerId, targetId, kind);
  if (problem) return { ok: false, reason: problem };

  hand.splice(hand.indexOf(kind), 1);
  st.seq += 1;
  const play = { id: `t${pick.step}-${st.seq}`, by: playerId, kind, targetId, warded: false };
  st.plays.push(play);
  pick.done.push(playerId);
  return { ok: true, play };
}

function passPick(race, playerId) {
  const pick = ensure(race).pick;
  if (!pick || !pick.eligible.includes(playerId) || pick.done.includes(playerId)) return false;
  pick.done.push(playerId);
  return true;
}

/** Everyone who could play has played or passed (the disconnected aren't waited for). */
function pickDone(race) {
  const pick = ensure(race).pick;
  if (!pick) return true;
  return pick.eligible.every((id) => pick.done.includes(id) || !canRace(racer(race, id)));
}

/** A play as the TV and the phones see it. */
function publicPlay(play) {
  return {
    id: play.id,
    by: play.by,
    kind: play.kind,
    targetId: play.targetId,
    warded: !!play.warded,
  };
}

/** End the choosing. Returns the public plays (empty: nothing was played). */
function closePick(race) {
  const st = ensure(race);
  st.pick = null;
  return st.plays.map(publicPlay);
}

/** Plays aimed at this player that «Оберіг» could still cancel. */
function wardablePlays(race, playerId) {
  return ensure(race).plays.filter((p) => p.targetId === playerId && !p.warded);
}

/**
 * The target cancels one card aimed at them with «Оберіг» (one per question).
 * `playId` may be left out when only one card is aimed at them.
 * Returns { ok, reason, play }.
 */
function useWard(race, hands, playerId, playId) {
  const st = ensure(race);
  const hand = handOf(hands, playerId);
  if (!hand.includes(CARD.WARD)) return { ok: false, reason: "no-ward" };
  if (st.plays.some((p) => p.wardedBy === playerId)) return { ok: false, reason: "already" };
  const mine = wardablePlays(race, playerId);
  const play = playId ? mine.find((p) => p.id === playId) : mine.length === 1 ? mine[0] : null;
  if (!play) return { ok: false, reason: playId ? "no-such-card" : "choose" };
  hand.splice(hand.indexOf(CARD.WARD), 1);
  play.warded = true;
  play.wardedBy = playerId;
  return { ok: true, play: publicPlay(play) };
}

/**
 * What this question carries:
 *   curses  { playerId: ["ink", "flip", ...] } — for the target's phone
 *   ice     [ids]                              — moves halved
 *   trips   [{ by, targetId }]
 *   steals  [{ by, targetId }]
 */
function stepEffects(race) {
  const live = ensure(race).plays.filter((p) => !p.warded);
  const curses = {};
  for (const p of live) (curses[p.targetId] = curses[p.targetId] || []).push(p.kind);
  const of = (kind) => live.filter((p) => p.kind === kind).map((p) => ({ by: p.by, targetId: p.targetId }));
  return {
    curses,
    ice: of(CARD.ICE).map((p) => p.targetId),
    trips: of(CARD.TRIP),
    steals: of(CARD.STEAL),
  };
}

/**
 * After the question: who was hit by SHIELD_AFTER+ cards is shielded for the
 * next question. Returns the shielded ids.
 */
function afterStep(race) {
  const st = ensure(race);
  const hits = {};
  for (const p of st.plays) if (!p.warded) hits[p.targetId] = (hits[p.targetId] || 0) + 1;
  st.shields = Object.keys(hits).filter((id) => hits[id] >= T.SHIELD_AFTER && canRace(racer(race, id)));
  st.plays = [];
  return [...st.shields];
}

/** The final starts: every racer with an empty hand draws one card. Returns their ids. */
function dealToEmptyHands(race, hands, rng) {
  const racing = race.participants.filter((p) => p.status === "racing");
  if (racing.length < 2) return [];
  return racing
    .filter((p) => hands.get(p.id)?.length === 0 && giveCard(hands.get(p.id), drawCard(rng)))
    .map((p) => p.id);
}

module.exports = {
  CARD,
  KINDS,
  ATTACKS,
  PHONE_CURSES,
  drawCard,
  giveCard,
  eligiblePlayers,
  openPick,
  targetProblem,
  playCard,
  passPick,
  pickDone,
  closePick,
  publicPlay,
  wardablePlays,
  useWard,
  stepEffects,
  afterStep,
  dealToEmptyHands,
};
