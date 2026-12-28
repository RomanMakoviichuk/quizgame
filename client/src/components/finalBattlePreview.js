/**
 * Dev-only stand-in for the server in `?finalPreview=display|mobile` — lets the
 * final race scene be styled without playing 9 rounds. It fakes the wire
 * events of server/phases.js with a scripted, simplified race, trap cards
 * included (the phone preview plays as "fp-3" / Марко: the bots aim a card at
 * Марко every question, so each curse can be seen). Not game logic: the real
 * rules live in server/finalBattle.js and server/finalTraps.js.
 */
const QUESTIONS = [
  ["Столиця Франції?", ["Париж", "Ліон", "Марсель", "Ніцца"], 0],
  ["Скільки ніг у павука?", ["Шість", "Вісім", "Десять", "Дванадцять"], 1],
  ["Найбільший океан?", ["Атлантичний", "Індійський", "Тихий", "Північний Льодовитий"], 2],
  ["Хімічний символ золота?", ["Срібло (Ag)", "Золото (Au)", "Залізо (Fe)", "Гадоліній (Gd)"], 1],
  ["Яка планета червона?", ["Венера", "Юпітер", "Марс", "Сатурн"], 2],
];

export const FINAL_PREVIEW_PLAYERS = [
  { id: "fp-1", name: "Оксана", characterSlot: 1, wasGhost: false, score: 61 },
  { id: "fp-2", name: "Тарас", characterSlot: 2, wasGhost: false, score: 40 },
  { id: "fp-3", name: "Марко", characterSlot: 3, wasGhost: true, score: 21 },
  { id: "fp-4", name: "Ліна", characterSlot: 4, wasGhost: false, score: 90 },
  { id: "fp-5", name: "Денис", characterSlot: 5, wasGhost: true, score: 0 },
  { id: "fp-6", name: "Ірина", characterSlot: 6, wasGhost: false, score: 30 },
];

const ME = "fp-3";
const ATTACKS = ["trip", "steal", "ice", "ink", "flip", "letters"];
const KINDS = [...ATTACKS, "ward"];
// what the bots throw at Марко, question by question, so every curse shows up
const AT_ME = ["ink", "flip", "letters", "ice", "steal", "trip"];
// what Марко finds in his hand, question by question
const MY_CARDS = [["steal", "ward"], ["ice"], ["trip"], ["ink"], ["flip", "ward"], ["letters"]];

const startCell = (score) => 6 + Math.floor((Math.min(1000, Math.round((score / 99) * 1000)) * 9) / 1001);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function createFinalPreview({ answerMs = 8000, revealMs = 3500, pickMs = 7000, trapRevealMs = 4500, duel = false } = {}) {
  const handlers = {};
  const fire = (ev, data) => (handlers[ev] || []).forEach((fn) => fn(data));
  const participants = FINAL_PREVIEW_PLAYERS.map((p) => ({
    ...p,
    start: startCell(p.score),
    pos: startCell(p.score),
    status: duel && p.id !== "fp-1" && p.id !== ME ? "consumed" : "racing", // ?duel=1: only two are left
    consumedAtStep: null,
    disconnected: false,
  }));
  const race = { step: 0, exit: 30, darkness: 2, participants, winnerId: null, ending: null, duel: null };
  let duelShown = "";
  const hands = Object.fromEntries(participants.map((p) => [p.id, p.id === ME ? [] : [pick(KINDS), pick(KINDS)]]));
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const snapshot = () => ({ ...race, participants: race.participants.map((p) => ({ ...p })) });
  const counts = () => Object.fromEntries(Object.entries(hands).map(([id, h]) => [id, h.length]));
  const racing = () => race.participants.filter((p) => p.status === "racing");
  let current = null;
  let pickState = null; // { step, plays, done, eligible }
  let reveal = null;
  let seq = 0;

  function sendHand() {
    fire("finalTrapHand", { cards: [...hands[ME]] });
  }

  function openTraps() {
    const step = race.step + 1;
    // Марко's hand for this question (the preview tops it up so every card can be tried)
    hands[ME] = [...MY_CARDS[(step - 1) % MY_CARDS.length]];
    // and keeps every bot armed, so a card comes at Марко on every question
    for (const p of racing()) if (p.id !== ME && !hands[p.id].some((k) => ATTACKS.includes(k))) hands[p.id] = [pick(ATTACKS), ...hands[p.id]].slice(0, 2);
    sendHand();
    const eligible = racing()
      .filter((p) => hands[p.id].some((k) => ATTACKS.includes(k)))
      .map((p) => p.id);
    if (!eligible.length) return ask([]);
    pickState = { step, plays: [], done: [], eligible };
    const now = Date.now();
    fire("finalTrapPick", { step, endsAt: now + pickMs, pickMs, eligible, doneIds: [], cardCounts: counts(), shields: [], serverNow: now });

    // the bots: one of them always aims at Марко with this question's card
    const bots = eligible.filter((id) => id !== ME);
    bots.forEach((id, i) =>
      later(() => {
        if (!pickState || pickState.step !== step) return;
        const meRacing = race.participants.find((p) => p.id === ME)?.status === "racing";
        const kind = i === 0 && meRacing ? AT_ME[(step - 1) % AT_ME.length] : pick(hands[id].filter((k) => k !== "ward")) || "ice";
        const rivals = racing().filter((p) => p.id !== id);
        const targetId = i === 0 && meRacing ? ME : pick(rivals)?.id;
        if (!targetId) return pass(id);
        const h = hands[id];
        if (h.includes(kind)) h.splice(h.indexOf(kind), 1);
        play(id, { kind, targetId });
      }, 900 + i * 700)
    );
    later(() => closeTraps(step), pickMs);
  }

  function play(by, data) {
    seq += 1;
    pickState.plays.push({ id: `pv${seq}`, by, kind: data.kind, targetId: data.targetId, warded: false });
    pickState.done.push(by);
    fire("finalTrapProgress", { step: pickState.step, doneIds: [...pickState.done], cardCounts: counts(), shields: [] });
    if (pickState.eligible.every((id) => pickState.done.includes(id))) closeTraps(pickState.step);
  }
  function pass(id) {
    if (!pickState || pickState.done.includes(id)) return;
    pickState.done.push(id);
    fire("finalTrapProgress", { step: pickState.step, doneIds: [...pickState.done], cardCounts: counts(), shields: [] });
    if (pickState.eligible.every((x) => pickState.done.includes(x))) closeTraps(pickState.step);
  }

  function closeTraps(step) {
    if (!pickState || pickState.step !== step) return;
    const plays = pickState.plays;
    pickState = null;
    if (!plays.length) return ask([]);
    const now = Date.now();
    const canWard = plays.some((p) => p.targetId && hands[p.targetId]?.includes("ward"));
    reveal = { step, plays, wardEndsAt: now + (canWard ? 3000 : 0), wardMs: canWard ? 3000 : 0, revealMs: trapRevealMs };
    fire("finalTrapReveal", {
      ...reveal,
      plays: plays.map((p) => ({ ...p })),
      cardCounts: counts(),
      shields: [],
      serverNow: now,
    });
    // a bot with «Оберіг» uses it on the first card aimed at it
    plays.forEach((p) => {
      if (p.targetId && p.targetId !== ME && hands[p.targetId]?.includes("ward") && !plays.some((x) => x.wardedBy === p.targetId)) {
        later(() => ward(p.targetId, p.id), 1200);
      }
    });
    later(() => ask(reveal.plays.filter((p) => !p.warded)), trapRevealMs);
  }

  function ward(by, playId) {
    if (!reveal) return { error: "closed" };
    const p = reveal.plays.find((x) => x.id === playId && x.targetId === by && !x.warded);
    const h = hands[by];
    if (!p || !h.includes("ward")) return { error: "no-ward" };
    h.splice(h.indexOf("ward"), 1);
    p.warded = true;
    p.wardedBy = by;
    if (by === ME) sendHand();
    fire("finalTrapWarded", { playId, by, plays: reveal.plays.map((x) => ({ ...x })), cardCounts: counts(), shields: [] });
    return { ok: true };
  }

  function ask(live) {
    reveal = null;
    race.step += 1;
    const [text, options, correctIndex] = QUESTIONS[(race.step - 1) % QUESTIONS.length];
    const curses = {};
    for (const p of live) if (p.targetId) (curses[p.targetId] = curses[p.targetId] || []).push(p.kind);
    current = { correctIndex, answered: [], live };
    const now = Date.now();
    fire("finalQuestion", { step: race.step, text, options, endsAt: now + answerMs, answerMs, curses, serverNow: now });
    racing()
      .filter((p) => p.id !== ME)
      .forEach((p, i) =>
        later(() => {
          current.answered.push(p.id);
          fire("finalAnswerProgress", { step: race.step, answeredIds: [...current.answered] });
        }, 600 + i * 450)
      );
    later(resolve, answerMs);
  }

  function resolve() {
    const live = current.live || [];
    const iced = new Set(live.filter((p) => p.kind === "ice").map((p) => p.targetId));
    const atDoor = racing().filter((p) => p.pos >= race.exit).map((p) => p.id);
    const grabbers = race.participants.filter((p) => p.status === "consumed" && Math.random() < 0.6).map((p) => p.id);
    const correct = racing()
      .filter(() => Math.random() < 0.6)
      .sort(() => Math.random() - 0.5);
    const movers = correct.map((p, rank) => {
      const from = p.pos;
      let move = [4, 3, 2][rank] ?? 1;
      const wind = from - race.darkness <= 3;
      if (wind) move += 2;
      const tripped = live.some((t) => t.kind === "trip" && t.targetId === p.id);
      if (iced.has(p.id)) move = Math.ceil(move / 2);
      if (tripped) move = 0;
      p.pos = Math.min(race.exit, p.pos + move);
      return { id: p.id, rank: rank + 1, from, to: p.pos, ...(iced.has(p.id) ? { iced: true } : {}), ...(tripped ? { tripped: true } : {}), ...(wind ? { wind: true } : {}) };
    });
    const knocks = [];
    const knock = (id, n, kind, by) => {
      const p = race.participants.find((x) => x.id === id);
      if (!p || p.status !== "racing") return;
      const from = p.pos;
      p.pos = Math.max(0, p.pos - n);
      knocks.push({ id, from, to: p.pos, kind, by });
    };
    for (const id of atDoor) if (!movers.some((m) => m.id === id)) knock(id, 3, "door", null);
    const gains = [];
    for (const t of live.filter((p) => p.kind === "trip")) if (!movers.some((m) => m.id === t.targetId)) knock(t.targetId, 2, "trip", t.by);
    for (const t of live.filter((p) => p.kind === "steal")) {
      const thief = race.participants.find((p) => p.id === t.by);
      knock(t.targetId, 1, "steal", t.by);
      thief.pos = Math.min(race.exit, thief.pos + 1);
      gains.push({ id: t.by, cells: 1, from: t.targetId });
    }
    const result = {
      step: race.step,
      correctIndex: current.correctIndex,
      correctIds: correct.map((p) => p.id),
      answeredIds: current.answered,
      movers,
      knocks,
      gains,
      grabbers,
      darkness: { from: race.darkness, to: race.darkness },
      consumed: [],
      winnerId: null,
      ending: null,
    };
    const finisher = movers.find((m) => atDoor.includes(m.id) && race.participants.find((p) => p.id === m.id).pos >= race.exit);
    if (finisher) {
      race.participants.find((p) => p.id === finisher.id).status = "escaped";
      race.winnerId = result.winnerId = finisher.id;
      race.ending = result.ending = "escaped";
    } else {
      const prey = racing().filter((p) => p.pos < race.exit).sort((a, b) => b.pos - a.pos)[0];
      if (prey && grabbers.length) knock(prey.id, Math.min(2, grabbers.length), "grab", grabbers[0]);
      if (race.step > 1) race.darkness += race.step > 4 && race.step <= 7 ? 2 : 3;
      result.darkness.to = race.darkness;
      for (const p of racing()) {
        if (p.pos < race.exit && p.pos <= race.darkness) {
          p.status = "consumed";
          p.consumedAtStep = race.step;
          result.consumed.push(p.id);
        }
      }
      if (!racing().length) race.ending = result.ending = "all_consumed";
    }
    // the bots win a card now and then (as if from minigames)
    for (const p of racing()) if (p.id !== ME && hands[p.id].length < 2 && Math.random() < 0.5) hands[p.id].push(pick(KINDS));
    const left = racing().length === 2 ? racing() : racing().filter((p) => p.pos >= race.exit);
    race.duel = !race.ending && left.length === 2 ? left.map((p) => p.id) : null;
    result.duelStart = !!race.duel && duelShown !== race.duel.join();
    if (result.duelStart) duelShown = race.duel.join();
    fire("finalStepResult", { ...result, ...snapshot(), cardCounts: counts(), shields: [] });
    const wait = revealMs + (knocks.length ? 1500 : 0);
    if (result.duelStart) later(() => fire("finalDuel", { duel: race.duel }), wait);
    if (!race.ending) later(openTraps, wait + (result.duelStart ? 4000 : 0));
  }

  const socket = {
    on: (ev, fn) => ((handlers[ev] = handlers[ev] || []).push(fn)),
    off: (ev, fn) => (handlers[ev] = (handlers[ev] || []).filter((h) => h !== fn)),
    emit: (ev, data, cb) => {
      if (ev === "finalBattleIntroDone" && race.step === 0 && !pickState) openTraps();
      if (ev === "finalAnswer" && current) {
        fire("finalAnswerAck", { step: race.step, answerIndex: data?.answerIndex });
      }
      if (ev === "finalTrapPlay") {
        const h = hands[ME];
        if (!pickState || pickState.done.includes(ME)) return cb?.({ error: "closed" });
        if (!h.includes(data?.kind)) return cb?.({ error: "no-card" });
        h.splice(h.indexOf(data.kind), 1);
        sendHand();
        play(ME, data);
        cb?.({ ok: true });
      }
      if (ev === "finalTrapPass") {
        pass(ME);
        cb?.({ ok: true });
      }
      if (ev === "finalTrapWard") cb?.(ward(ME, data?.playId));
      if (ev === "finalSync") cb?.(null);
    },
  };

  return {
    socket,
    intro: {
      stage: "intro",
      ...snapshot(),
      rules: { exit: 30, moves: [4, 3, 2], otherMove: 1, answerMs },
      traps: { cardCounts: counts(), shields: [], catchUpIds: ["fp-5"] },
    },
    /** phone preview skips the TV intro handshake */
    startNow: () => later(openTraps, 1500),
    stop: () => timers.forEach(clearTimeout),
  };
}
