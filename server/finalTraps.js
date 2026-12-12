/**
 * Trap cards of the final race — pure functions, no io, no timers (phases.js
 * drives them, finalBattle.resolveStep applies what reaches the track).
 *
 * Cards are won in minigames (drawCard) and held in a hand of up to
 * TRAPS.HAND_MAX (player.trapCards on the server, an array of card kinds).
 * Before each final question:
 *
 *   openPick(race, hands)           who may play this question (racing + an attack card)
 *   playCard(race, hands, id, play) one card per player per question, checked here
 *   passPick(race, id)              "I play nothing"
 *   pickDone(race)                  everyone who could play has played or passed
 *   closePick(race)                 -> the plays the TV reveals (the trap's guess hidden)
 *   useWard(race, hands, id, playId) the target cancels one card aimed at them
 *   stepEffects(race)               what the question and finalBattle.resolveStep apply
 *   afterStep(race, hands, result)  unused «Підніжка» goes back, shields for the next question
 *
 * Kinds:
 *   trip    «Підніжка»       you answer first: +TRIP_SELF to you, or -TRIP_OTHER to your target
 *   trap    «Пастка»         guess how far the target moves (0..4); right -> TRAP_BACK cells back
 *   ice     «Лід»            the target's move this question is halved (rounded up)
 *   ink     «Клякса»         an ink blot over the target's answers (wipe it off with a finger)
 *   flip    «Догори ногами»  the target's answers are upside down
 *   letters «Без літер»      the target's answers lose some letters
 *   ward    «Оберіг»         not aimed: cancels one card aimed at you (during the reveal)
 *
 * Balance: no aiming at yourself; at most MAX_PER_TARGET cards on one player,
 * all of different kinds; whoever was hit by SHIELD_AFTER or more cards can't be
 * aimed at on the next question.
 */
const { FINAL } = require("./config");

const T = FINAL.TRAPS;

const CARD = {
  TRIP: "trip",
  TRAP: "trap",
  ICE: "ice",
  INK: "ink",
  FLIP: "flip",
  LETTERS: "letters",
  WARD: "ward",
};
const KINDS = Object.values(CARD);
const ATTACKS = KINDS.filter((k) => k !== CARD.WARD);
/** Cards that only change the target's phone (the server just tells it). */
const PHONE_CURSES = [CARD.INK, CARD.FLIP, CARD.LETTERS];

const isKind = (k) => KINDS.includes(k);

/** A random card kind (every kind equally likely). */
function drawCard(rng = Math.random) {
  const i = Math.min(KINDS.length - 1, Math.floor(rng() * KINDS.length));
  return KINDS[i];
}

/** Adds the card unless the hand is full. Returns whether it was added. */
function giveCard(hand, kind) {
  if (!Array.isArray(hand) || !isKind(kind) || hand.length >= T.HAND_MAX) return false;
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
  const st = ensure(race);
  const shields = new Set(st.shields);
  const targets = race.participants.filter((p) => canRace(p) && !shields.has(p.id));
  return race.participants
    .filter((p) => canRace(p) && handOf(hands, p.id).some((k) => ATTACKS.includes(k)))
    .filter((p) => {
      const kinds = handOf(hands, p.id);
      // «Підніжка» on yourself needs no target
      if (kinds.includes(CARD.TRIP)) return true;
      return targets.some((t) => t.id !== p.id);
    })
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
  const onTarget = st.plays.filter((p) => p.targetId === targetId);
  if (onTarget.length >= T.MAX_PER_TARGET) return "full";
  if (onTarget.some((p) => p.kind === kind)) return "same-kind";
  return null;
}

/**
 * One card from the hand: { kind, targetId, guess } — for «Підніжка» targetId
 * null means "+TRIP_SELF to me". Returns { ok, reason, play }.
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
  let guess = null;
  if (kind === CARD.TRIP && !targetId) {
    // +TRIP_SELF to me: aimed at nobody
  } else {
    const problem = targetProblem(race, playerId, targetId, kind);
    if (problem) return { ok: false, reason: problem };
  }
  if (kind === CARD.TRAP) {
    guess = Number(input.guess);
    if (!T.GUESSES.includes(guess)) return { ok: false, reason: "bad-guess" };
  }

  hand.splice(hand.indexOf(kind), 1);
  st.seq += 1;
  const play = { id: `t${pick.step}-${st.seq}`, by: playerId, kind, targetId, guess, warded: false };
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

/** A play as the TV and the phones may see it: the trap's guess stays secret until it fires. */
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
 *   trips   [{ by, targetId }]                 — targetId null: +TRIP_SELF to `by`
 *   traps   [{ by, targetId, guess }]
 */
function stepEffects(race) {
  const live = ensure(race).plays.filter((p) => !p.warded);
  const curses = {};
  for (const p of live) {
    if (!p.targetId) continue;
    (curses[p.targetId] = curses[p.targetId] || []).push(p.kind);
  }
  return {
    curses,
    ice: live.filter((p) => p.kind === CARD.ICE).map((p) => p.targetId),
    trips: live.filter((p) => p.kind === CARD.TRIP).map((p) => ({ by: p.by, targetId: p.targetId })),
    traps: live
      .filter((p) => p.kind === CARD.TRAP)
      .map((p) => ({ by: p.by, targetId: p.targetId, guess: p.guess })),
  };
}

/**
 * After the question: a «Підніжка» that didn't fire (its owner wasn't first)
 * goes back to the hand if there's room; who was hit by SHIELD_AFTER+ cards is
 * shielded for the next question. Returns { returned: [{ id, kind }], shields }.
 */
function afterStep(race, hands, result) {
  const st = ensure(race);
  const fired = new Set((result?.trips || []).filter((t) => t.fired).map((t) => t.by));
  const returned = [];
  for (const p of st.plays) {
    if (p.kind !== CARD.TRIP || p.warded || fired.has(p.by)) continue;
    if (giveCard(hands.get(p.by), CARD.TRIP)) returned.push({ id: p.by, kind: CARD.TRIP });
  }
  const hits = {};
  for (const p of st.plays) if (p.targetId && !p.warded) hits[p.targetId] = (hits[p.targetId] || 0) + 1;
  st.shields = Object.keys(hits).filter((id) => hits[id] >= T.SHIELD_AFTER && canRace(racer(race, id)));
  st.plays = [];
  return { returned, shields: [...st.shields] };
}

/** The lowest rating among the racers (ties: the earliest in the line-up). */
function catchUpPlayer(race) {
  const racing = race.participants.filter((p) => p.status === "racing");
  if (racing.length < 2) return null;
  return racing.reduce((low, p) => (p.score < low.score ? p : low), racing[0]).id;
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
  catchUpPlayer,
};
