/**
 * TEST MODE ONLY — bots the admin adds in the lobby (config.TEST_BOTS).
 *
 * A bot is a real Socket.IO client connected to this same server, so it joins and
 * plays exactly like a phone: the quiz, every minigame and the final. Its quiz
 * accuracy follows the game difficulty (BOT_ACCURACY). Bots live only in memory:
 * a server restart drops them. Remove this file (and the "addBot"/"removeBot"
 * handlers) when the game ships.
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { io: connect } = require("socket.io-client");
const { PORT } = require("./config");
const { getRoom } = require("./rooms");

/** joinRoom with this key marks the player as a bot (never admin, shown with 🤖). */
const KEY = crypto.randomBytes(16).toString("hex");

// chance to answer a quiz / final question right, by game difficulty
const BOT_ACCURACY = { easy: 0.75, medium: 0.6, hard: 0.45 };
const MIXED_BY_ROUND = (round) => (round <= 3 ? 0.75 : round <= 6 ? 0.6 : 0.45);

const NAMES = ["Оксана", "Тарас", "Марко", "Ліна", "Денис", "Ірина", "Богдан", "Соломія", "Остап", "Христя"];
// «Гаряча бомба»: the words of every category (the game says which one it is)
const bombWords = require("./minigames/hotBombWords");
const mapUkraine = require("./minigames/mapUkraine");
let MAP_CITIES = null;
const mapCities = () => (MAP_CITIES = MAP_CITIES || mapUkraine.loadCatalog());
const globe = require("./minigames/globe");
const siege = require("./minigames/siege");
const penguins = require("./minigames/penguins");
let GLOBE_COUNTRIES = null;
const globeCountries = () => (GLOBE_COUNTRIES = GLOBE_COUNTRIES || globe.loadCatalog());
const BOMB_WORDS = {};
const bombWordsFor = (cat) => {
  const id = bombWords.CATEGORIES[cat] ? cat : "animals";
  if (!BOMB_WORDS[id]) BOMB_WORDS[id] = [...bombWords.dictionary(id).byKey.values()].map((e) => e.word);
  return BOMB_WORDS[id];
};

const bots = new Map(); // playerId -> { socket, roomCode }

const rnd = (a, b) => a + Math.random() * (b - a);
let translateDict = null; // «Translate or Die»: en -> uk, read on first use
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function accuracy(roomCode, round) {
  const room = getRoom(roomCode);
  const d = room?.difficulty;
  return BOT_ACCURACY[d] ?? MIXED_BY_ROUND(Number(round) || room?.currentRoundIndex + 1 || 1);
}

/** Answer index: right with the difficulty's chance, otherwise a wrong one. */
function chooseAnswer(correct, chance) {
  if (Number.isInteger(correct) && correct >= 0 && Math.random() < chance) return correct;
  const wrong = [0, 1, 2, 3].filter((x) => x !== correct);
  return pick(wrong);
}

/** A bot joins the room. Resolves with its player id, or rejects with the server's error. */
function addBot(roomCode) {
  const room = getRoom(roomCode);
  if (!room) return Promise.reject(new Error("Кімнату не знайдено"));
  const used = new Set([...room.players.values()].map((p) => p.name));
  const name = "🤖 " + (NAMES.find((n) => !used.has("🤖 " + n)) || "Бот");

  const s = connect(`http://127.0.0.1:${PORT}`, { transports: ["websocket"], forceNew: true, reconnection: false });
  const bot = { s, roomCode, id: null, inMg: false, mgId: null };
  wire(bot);
  return new Promise((resolve, reject) => {
    s.once("connect_error", (e) => reject(e));
    s.once("connect", () => {
      s.emit("joinRoom", { roomCode, playerName: name, botKey: KEY }, (d) => {
        if (!d || d.error) {
          s.disconnect();
          return reject(new Error(d?.error || "Не вдалося додати бота"));
        }
        bot.id = d.playerId;
        bots.set(bot.id, bot);
        s.on("disconnect", () => bots.delete(bot.id));
        resolve(bot.id);
      });
    });
  });
}

function removeBot(playerId) {
  const bot = bots.get(playerId);
  if (!bot) return false;
  bots.delete(playerId);
  bot.s.emit("leaveRoom");
  setTimeout(() => bot.s.disconnect(), 200);
  return true;
}

function removeAll(roomCode) {
  for (const [id, bot] of bots) if (bot.roomCode === roomCode) removeBot(id);
}

/** Plays like a phone: the same events, human-ish delays. */
function wire(bot) {
  const s = bot.s;
  const later = (ms, fn) => setTimeout(() => s.connected && fn(), Math.max(0, ms));
  const mg = (name, data) => s.emit("minigameEvent", { name, data });

  // ---------------------------------------------------------------- quiz
  s.on("answerPhase", (d) => {
    const q = d?.question;
    if (!q) return;
    const idx = chooseAnswer(q.correctIndex, accuracy(bot.roomCode, d.roundIndex));
    later(rnd(2000, 8000), () => s.emit("answer", { answerIndex: idx }));
  });

  // ---------------------------------------------------------------- minigames
  s.on("trueFalseStart", (d) => {
    bot.inMg = (d.contestantIds || []).includes(bot.id);
    bot.mgId = d.minigameId;
  });
  // Правда/Брехня: answers from 15s (12s intro + 3-2-1) for 30s, live progress to the TV
  s.on("trueFalseSync", () => {
    if (!bot.inMg || bot.mgId !== "trueFalse") return;
    let score = 0;
    let at = 15000 + rnd(500, 1500);
    while (at < 44500) {
      if (Math.random() < 0.7) {
        const sc = ++score;
        later(at, () => mg("tf:progress", { score: sc, frozen: false }));
        at += rnd(900, 2200);
      } else {
        const sc = score;
        later(at, () => mg("tf:progress", { score: sc, frozen: true }));
        later(at + 3000, () => mg("tf:progress", { score: sc, frozen: false }));
        at += 3000 + rnd(600, 1500);
      }
    }
    const finalScore = score;
    later(45500, () => s.emit("trueFalseScore", { score: finalScore }));
  });
  // Тупоматика: questions only once the round has started; ~80% right (× too)
  s.on("mathRush:go", (d) => {
    bot.mrStartIn = Math.max(0, Number(d.playStartAt) - Number(d.serverNow));
    bot.mrGoAt = Date.now();
  });
  s.on("mathRush:question", (q) => {
    if (!bot.inMg) return;
    const startsIn = bot.mrGoAt ? Math.max(0, bot.mrStartIn - (Date.now() - bot.mrGoAt)) : 0;
    const m = String(q.text).match(/(-?\d+)\s*([+\-−×])\s*(-?\d+)/);
    let idx = Math.floor(Math.random() * 4);
    if (m && Math.random() < 0.8) {
      const a = +m[1];
      const b = +m[3];
      const val = m[2] === "+" ? a + b : m[2] === "×" ? a * b : a - b;
      const k = q.options.findIndex((o) => Number(o) === val);
      if (k >= 0) idx = k;
    }
    const think = m?.[2] === "×" ? rnd(1800, 4000) : rnd(900, 2600);
    later(startsIn + think, () => mg("mathRush:answer", { seq: q.seq, choice: idx }));
  });
  // Ідеальна секунда: stops around 10.00 s — looser the sooner the timer hides; now and then forgets
  s.on("ps:round", (d) => {
    if (!bot.inMg || Math.random() < 0.08) return;
    const offset = Number(d.serverNow) - Date.now(); // the bots share the server's machine: no latency
    const spread = 300 + (10000 - (Number(d.hideAt) - Number(d.startAt))) * 0.18;
    const at = Number(d.startAt) + 10000 + (Math.random() + Math.random() - 1) * spread;
    later(at - offset - Date.now(), () => mg("ps:stop", { round: d.round, at: Date.now() + offset }));
  });
  // До міліметра: starts measuring, locks a few mm off (by eye); now and then too late
  s.on("tm:round", (d) => {
    if (!bot.inMg) return;
    const startsIn = Number(d.startAt) - Number(d.serverNow);
    later(startsIn + rnd(500, 1500), () => mg("tm:busy", { round: d.round }));
    if (Math.random() < 0.08) return;
    const spread = 9; // by eye: a few mm off
    const mm = Number(d.targetMm) + (Math.random() + Math.random() - 1) * spread;
    later(startsIn + rnd(4000, 16000), () => mg("tm:lock", { round: d.round, mm }));
  });
  // Карта України: knows roughly where the city is — a pin 10-200 km off; now and then none
  s.on("map:round", (d) => {
    if (!bot.inMg || Math.random() < 0.08) return;
    const city = mapCities().find((c) => c.name === d.city);
    if (!city) return;
    const km = rnd(10, 200);
    const angle = Math.random() * 2 * Math.PI;
    const lat = city.lat + (km * Math.sin(angle)) / 111;
    const lon = city.lon + (km * Math.cos(angle)) / (111 * Math.cos((city.lat * Math.PI) / 180));
    const { x, y } = mapUkraine.toMap(lat, lon);
    const startsIn = Number(d.startAt) - Number(d.serverNow);
    later(startsIn + rnd(2500, 12000), () => mg("map:pin", { index: d.index, x, y }));
  });
  // Глобус: a third of the time right in the middle of the country, else 200-1500 km off; now and then none
  s.on("globe:round", (d) => {
    if (!bot.inMg || Math.random() < 0.08) return;
    const c = globeCountries().find((x) => x.name === d.country);
    if (!c) return;
    const km = Math.random() < 0.33 ? 0 : rnd(200, 1500);
    const angle = Math.random() * 2 * Math.PI;
    const lat = Math.max(-85, Math.min(85, c.lat + (km * Math.sin(angle)) / 111));
    const lon = c.lon + (km * Math.cos(angle)) / (111 * Math.cos((c.lat * Math.PI) / 180));
    const startsIn = Number(d.startAt) - Number(d.serverNow);
    later(startsIn + rnd(3000, 16000), () => mg("globe:pin", { index: d.index, lat, lon }));
  });
  // Намалюй фігуру: the shape's own lines, shaky and a bit off, sometimes nothing at all
  s.on("draw:round", (d) => {
    if (!bot.inMg || d.status !== "draw" || bot.drawIndex === d.index) return;
    bot.drawIndex = d.index;
    if (Math.random() < 0.06) return;
    const shape = require("./minigames/drawShape").SHAPES.find((x) => x.id === d.shape?.id);
    if (!shape) return;
    const wob = rnd(5, 45) / 1000;
    const size = rnd(450, 850);
    const ox = rnd(50, 950 - size);
    const oy = rnd(50, 950 - size);
    const stretch = 1 + (Math.random() - 0.5) * 0.4;
    const strokes = shape.lines.map((l) => {
      const out = [];
      let ph = Math.random() * 6;
      for (let i = 1; i < l.length; i++) {
        const [ax, ay] = l[i - 1];
        const [bx, by] = l[i];
        const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.02));
        for (let k = 0; k < n; k++) {
          const t = k / n;
          ph += 0.12;
          out.push([ox + size * stretch * (ax + (bx - ax) * t + wob * Math.sin(ph)), oy + size * (ay + (by - ay) * t + wob * Math.cos(ph * 0.8))]);
        }
      }
      out.push([ox + size * stretch * l[l.length - 1][0], oy + size * l[l.length - 1][1]]);
      return out;
    });
    const startsIn = Number(d.startAt) - Number(d.serverNow);
    later(Math.max(0, startsIn) + rnd(4000, Math.max(5000, Number(d.endAt) - Number(d.startAt) - 1500)), () => mg("draw:submit", { index: d.index, strokes }));
  });
  // Повтори ритм: the rhythm with a human wobble (steadier on the easy rounds), now and then a lost hit or an extra one
  s.on("rhythm:round", (d) => {
    if (!bot.inMg || d.status !== "play" || bot.rhythmIndex === d.index) return;
    bot.rhythmIndex = d.index;
    if (Math.random() < 0.05 || !Array.isArray(d.hits)) return;
    const sd = rnd(12, 30) + 18 * (Number(d.tier) || 0);
    const taps = [];
    for (const h of d.hits) {
      if (Math.random() < 0.05) continue;
      taps.push(h + (Math.random() + Math.random() + Math.random() - 1.5) * sd * 1.4);
      if (Math.random() < 0.03) taps.push(h + rnd(60, 140));
    }
    const first = Math.min(...taps);
    const startsIn = Number(d.startAt) - Number(d.serverNow);
    const span = Number(d.lengthMs) || 3000;
    later(Math.max(0, startsIn) + rnd(800, 2500) + span, () => mg("rhythm:submit", { index: d.index, taps: taps.map((t) => t - first) }));
  });
  // Пастка кольору: read the rule like a human (~85% right), fall for a trap now and then, throw bombs at once
  s.on("ct:card", (d) => {
    if (!bot.inMg || !d?.card) return;
    if (d.bombs > 0 && bot.ctBombAt !== d.round * 1000 + d.bombs) {
      bot.ctBombAt = d.round * 1000 + d.bombs;
      later(rnd(400, 1500), () => mg("ct:bomb", {}));
    }
    const key = `${d.round}:${d.seq}`;
    if (bot.ctKey === key) return;
    bot.ctKey = key;
    const c = d.card;
    const NAME = { ЧЕРВОНИЙ: "red", СИНІЙ: "blue", ЗЕЛЕНИЙ: "green", ЖОВТИЙ: "yellow", ФІОЛЕТОВИЙ: "purple" };
    const word = NAME[c.word];
    const wait = Math.max(0, Number(d.frozenUntil) - Number(d.serverNow)) + rnd(650, 1700);
    if (word === c.ink && Math.random() < 0.7) {
      later(1500 + rnd(50, 300), () => mg("ct:hold", { round: d.round, seq: d.seq }));
      return;
    }
    const right = c.rule === "word" ? word : c.rule === "bg" ? c.bg : c.ink;
    const color = Math.random() < 0.85 ? right : pick(c.buttons);
    later(wait, () => mg("ct:tap", { round: d.round, seq: d.seq, color }));
  });
  // Translate or Die: the bots know ~75% of the words, skip a few and think 0.9–2.4 s
  s.on("tr:card", (d) => {
    if (!bot.inMg || !d?.card) return;
    const key = `tr:${d.seq}`;
    if (bot.trKey === key) return;
    bot.trKey = key;
    const wait = Math.max(0, Number(d.pausedUntil) - Number(d.serverNow)) + rnd(900, 2400);
    if (Math.random() < 0.08) return later(wait, () => mg("tr:skip", { seq: d.seq }));
    // a bot reads the same dictionary as the server (it never gets the answer over the socket)
    if (!translateDict) {
      translateDict = new Map();
      const words = require("./minigames/translate").loadWords();
      for (const list of Object.values(words)) for (const w of list) translateDict.set(w.en, w.uk);
    }
    const knows = Math.random() < 0.75 ? d.card.options.indexOf(translateDict.get(d.card.en)) : -1;
    const option = knows >= 0 ? knows : Math.floor(Math.random() * 4);
    later(wait, () => mg("tr:pick", { seq: d.seq, option }));
  });
  // Не кліпай: the bots don't see the cups — a guess once the answers open; now and then none
  s.on("ss:round", (d) => {
    if (!bot.inMg || Math.random() < 0.08) return;
    const opensIn = Number(d.answerAt) - Number(d.serverNow);
    later(opensIn + rnd(700, 4500), () => mg("ss:pick", { round: d.round, pos: pick([1, 2, 3]) }));
  });
  s.on("rps:round", (d) => {
    if (!(d.alive || []).includes(bot.id)) return;
    later(rnd(800, 4000), () => mg("rps:choose", { choice: pick(["rock", "scissors", "paper", "solder", "yanukovych"]) }));
  });
  // Гаряча бомба: names real words of the game's category, sometimes too slowly
  s.on("hb:state", (d) => {
    if (d.phase !== "live" || d.holderId !== bot.id) return;
    const seq = d.seq;
    if (bot.hbSeq === seq && !d.awaitingTarget) return;
    bot.hbSeq = seq;
    const others = (d.activeIds || []).filter((x) => x !== bot.id);
    const to = pick(others);
    if (d.awaitingTarget) {
      later(rnd(300, 900), () => mg("hb:target", { seq, targetId: to }));
      return;
    }
    mg("hb:target", { seq, targetId: to });
    const used = new Set((d.chain || []).map((c) => bombWords.normalize(c.word)));
    const options = bombWordsFor(d.category?.id).filter((w) => bombWords.normalize(w)[0] === d.letter && !used.has(bombWords.normalize(w)));
    const think = rnd(2000, 9000);
    if (Math.random() < 0.25) later(think * 0.5, () => mg("hb:word", { seq, text: d.letter + "абвгд" }));
    if (options.length) later(think, () => mg("hb:word", { seq, text: pick(options) }));
  });
  // Перетягни канат: 6-14 taps a second, every round of the series
  let towN = 0;
  const towScheduled = new Set();
  const towRound = (d, round) => {
    if (towScheduled.has(round)) return;
    towScheduled.add(round);
    const startIn = Number(d.startAt) - Number(d.serverNow);
    const playMs = Number(d.endsAt) - Number(d.startAt);
    const rate = rnd(6, 14);
    for (let t = rnd(50, 300); t < playMs + 400; t += 1000 / rate) {
      later(startIn + t, () => mg("tow:pull", { n: ++towN }));
    }
  };
  s.on("tow:go", (d) => {
    towScheduled.clear();
    towRound(d, 1);
  });
  s.on("tow:state", (d) => {
    if (d.phase === "break") towRound(d, d.round);
  });
  // Серед нас: КРИСА — mostly honest, sometimes steals, sometimes forgets to vote
  s.on("rat:go", (d) => {
    const openIn = Number(d.voteStartAt) - Number(d.serverNow);
    const r = Math.random();
    const choice = r < 0.25 ? "steal" : r < 0.9 ? "keep" : null;
    if (choice) later(openIn + rnd(1500, 20000), () => mg("rat:vote", { choice }));
  });
  // Меморі: phones never get the answer, so the bot guesses
  s.on("mem:task", (d) => {
    later(rnd(2500, 9000), () => {
      const data =
        d.mode === "order"
          ? { order: [...d.items.map((it) => it.id)].sort(() => Math.random() - 0.5) }
          : { colors: d.items.map(() => pick(d.colors)) };
      mg("mem:answer", { ...data, final: true });
    });
  });
  // Чия це пика?: knows some stars — right about half the time, quicker when sure; now and then silent
  s.on("faces:round", (d) => {
    if (!bot.inMg || bot.mgId !== "faces" || Math.random() < 0.1) return;
    const knows = Math.random() < 0.55;
    const right = getRoom(bot.roomCode)?.minigame?.faces?.rounds?.[d.index]?.correctIndex;
    const n = (d.options || []).length || 4;
    const choice = knows && Number.isInteger(right) ? right : Math.floor(Math.random() * n);
    const wait = Number(d.startAt) - Number(d.serverNow) + (knows ? rnd(1500, 7000) : rnd(5000, 12500));
    later(wait, () => mg("faces:answer", { index: d.index, choice }));
  });
  // Передряга: turns the barrel for a while, then shoots roughly at the enemy crown
  s.on("siege:turn", (d) => {
    if (!bot.inMg || bot.mgId !== "siege" || (d.locked || []).includes(bot.id) || Math.random() < 0.05) return;
    const live = getRoom(bot.roomCode)?.minigame;
    const shot = live?.siege && siege.botShot(live, bot.id, 0.1);
    if (!shot) return;
    const wait = Number(d.aimStart) - Number(d.serverNow) + rnd(2000, 8000);
    later(wait * 0.5, () => mg("siege:aim", { angle: shot.angle * 0.8 }));
    later(wait * 0.8, () => mg("siege:aim", { angle: shot.angle }));
    later(wait, () => mg("siege:fire", { turn: d.turn, ...shot }));
  });
  // Пінгвіни на крижині: looks at the ice several times a second and decides whether to hold the button
  s.on("peng:go", () => {
    if (!bot.inMg || bot.mgId !== "penguins") return;
    clearInterval(bot.pengTimer);
    const mood = { until: 0 };
    let down = false;
    bot.pengTimer = setInterval(() => {
      const live = getRoom(bot.roomCode)?.minigame;
      if (!s.connected || !live?.peng || live.resolved) return clearInterval(bot.pengTimer);
      const want = penguins.botHold(live, bot.id, mood);
      if (want !== down) mg("peng:hold", { down: (down = want) });
    }, 130);
  });
  // Вгадай мелодію: the bot can't hear — it guesses at a random moment
  s.on("tune:round", (d) => {
    if (Math.random() < 0.12) return;
    const wait = Number(d.startAt) - Number(d.serverNow) + rnd(900, 11000);
    later(wait, () => mg("tune:answer", { index: d.index, choice: Math.floor(Math.random() * 4) }));
  });

  // ---------------------------------------------------------------- final
  // trap cards: a bot aims a random card at a random rival most of the time,
  // and uses «Оберіг» on the first card aimed at it
  let hand = [];
  s.on("finalTrapHand", (d) => (hand = Array.isArray(d?.cards) ? d.cards : []));
  s.on("finalTrapPick", (d) => {
    if (!(d.eligible || []).includes(bot.id)) return;
    later(rnd(1200, Math.max(1500, Number(d.pickMs || 6000) - 1500)), () => {
      const race = getRoom(bot.roomCode)?.finalBattle;
      const attacks = hand.filter((k) => k !== "ward");
      const rivals = (race?.participants || []).filter(
        (p) => p.id !== bot.id && p.status === "racing" && !(d.shields || []).includes(p.id)
      );
      if (!attacks.length || Math.random() < 0.25) return s.emit("finalTrapPass", {}, () => {});
      const kind = pick(attacks);
      const target = rivals.length ? pick(rivals).id : null;
      const data = { kind, targetId: target };
      s.emit("finalTrapPlay", data, (r) => r?.ok || s.emit("finalTrapPass", {}, () => {}));
    });
  });
  s.on("finalTrapReveal", (d) => {
    const mine = (d.plays || []).filter((p) => p.targetId === bot.id && !p.warded);
    if (!mine.length || !hand.includes("ward") || Math.random() < 0.3) return;
    later(rnd(700, 2200), () => s.emit("finalTrapWard", { playId: pick(mine).id }, () => {}));
  });
  s.on("finalQuestion", (q) => {
    const room = getRoom(bot.roomCode);
    const deck = room?.finalDeck || [];
    const card = deck.find((c) => c.text === q.text) || null;
    const correct = card && card.text === q.text ? card.correctIndex : -1;
    const idx = chooseAnswer(correct, accuracy(bot.roomCode, 9));
    later(rnd(1500, 7000), () => s.emit("finalAnswer", { answerIndex: idx }));
  });
}

module.exports = { KEY, addBot, removeBot, removeAll, BOT_ACCURACY };
