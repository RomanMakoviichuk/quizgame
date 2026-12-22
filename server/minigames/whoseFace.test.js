/**
 * «Чия це пика?» — run: node --test minigames/whoseFace.test.js
 *
 * The real photos come from tools/fetchFaces.js on the game PC, so these tests
 * play with stand-in files in a temp folder (one per person of the real catalogue).
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const faces = require("./whoseFace");

const REAL = JSON.parse(fs.readFileSync(faces.CATALOG_FILE, "utf8")).items;

// a temp copy of the catalogue where every person has a (fake) photo
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "faces-"));
const TMP_CAT = path.join(TMP, "whoseFace.json");
fs.writeFileSync(
  TMP_CAT,
  JSON.stringify({
    items: REAL.map((it) => ({ ...it, file: `${it.id}.jpg`, credit: it.credit || { author: "Тест Автор", license: "CC BY-SA 4.0", source: "x" } })),
  })
);
for (const it of REAL) fs.writeFileSync(path.join(TMP, `${it.id}.jpg`), "x");
faces.PATHS.dir = TMP;
faces.PATHS.catalog = TMP_CAT;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const players = (n, wrong = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 }));

// ---------------------------------------------------------------- catalogue

test("the real catalogue: 100+ people, every field there, unique ids and names", () => {
  assert.ok(REAL.length >= 100, `people: ${REAL.length}`);
  const groups = new Set(["actor", "musician", "uamusic", "science", "arts", "sport", "public"]);
  const ids = new Set();
  const names = new Set();
  for (const it of REAL) {
    assert.match(it.id, /^[a-z0-9-]+$/, it.name);
    assert.ok(it.name && it.wiki, it.id);
    assert.ok(groups.has(it.group), `${it.id}: group ${it.group}`);
    assert.ok(it.sex === "m" || it.sex === "f", `${it.id}: sex`);
    assert.ok(it.born > 1400 && it.born < 2015, `${it.id}: born`);
    assert.ok(!ids.has(it.id), `dup id ${it.id}`);
    assert.ok(!names.has(it.name), `dup name ${it.name}`);
    ids.add(it.id);
    names.add(it.name);
  }
  assert.ok(REAL.filter((it) => it.ua).length >= 30, "plenty of Ukrainians");
});

test("with photos: everybody is usable (3+ believable wrong names each)", () => {
  const cat = faces.loadCatalog();
  assert.equal(cat.length, REAL.filter((p) => !p.skip).length);
  assert.ok(cat.length >= 100);
  assert.equal(faces.catalogProblem(cat), null);
});

test("no photos yet -> the game doesn't start and says how to fetch them", () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "faces-empty-"));
  const cat = faces.loadCatalog(empty, TMP_CAT);
  assert.equal(cat.length, 0);
  assert.match(faces.catalogProblem(cat), /fetchFaces/);
  assert.ok(cat.pool.length >= 100, "names still make wrong options");
  fs.rmSync(empty, { recursive: true, force: true });
});

test("wrong options are believable: same group and sex, close in age", () => {
  const cat = faces.loadCatalog();
  const einstein = cat.find((p) => p.id === "albert-einstein");
  for (let k = 0; k < 50; k++) {
    const { options, correctIndex } = faces.makeOptions(einstein, cat.pool);
    assert.equal(options.length, 4);
    assert.equal(new Set(options).size, 4);
    assert.equal(options[correctIndex], "Альберт Ейнштейн");
    const others = options.filter((o) => o !== einstein.answer).map((o) => cat.pool.find((p) => p.name === o));
    assert.ok(others.every((p) => p.group === "science" && p.sex === "m"), options.join(", "));
  }
  for (const pic of cat) {
    const w = faces.wrongFor(pic, cat.pool);
    assert.ok(w.length >= 3, pic.answer);
    for (const name of w.slice(0, 3)) {
      const p = cat.pool.find((x) => x.name === name);
      assert.equal(p.group, pic.group, `${pic.answer} vs ${name}`);
      assert.equal(p.sex, pic.sex, `${pic.answer} vs ${name}`);
    }
  }
  // the answer's position varies
  const pos = new Set();
  for (let k = 0; k < 200; k++) pos.add(faces.makeOptions(einstein, cat.pool).correctIndex);
  assert.equal(pos.size, 4);
});

test("an entry's own wrong list wins; duplicates of the answer are dropped", () => {
  const pic = { answer: "Кіт", wrong: ["Пес", "кіт", "Лис"], group: "x", sex: "m", born: 1 };
  const pool = [{ name: "Вовк", group: "x", sex: "m", born: 1 }, { name: "Кіт", group: "x", sex: "m", born: 1 }];
  // loadCatalog cleans `wrong`; wrongFor adds the group after it
  assert.deepEqual(faces.wrongFor({ ...pic, wrong: ["Пес", "Лис"] }, pool), ["Пес", "Лис", "Вовк"]);
});

test("points fall 1000 -> 100; tiles fall away evenly, all open SHARP_LEFT_MS before the end", () => {
  const P = faces.CONFIG.PLAY_MS;
  assert.equal(faces.pointsAt(0), 1000);
  assert.equal(faces.pointsAt(P / 2), 550);
  assert.equal(faces.pointsAt(P + 1), 100);
  const n = faces.CONFIG.COLS * faces.CONFIG.ROWS;
  assert.equal(faces.tilesOpenAt(-5), faces.CONFIG.OPEN_AT_START);
  assert.equal(faces.tilesOpenAt(0), faces.CONFIG.OPEN_AT_START);
  const clear = P - faces.CONFIG.SHARP_LEFT_MS;
  assert.equal(faces.tilesOpenAt(clear), n);
  assert.ok(faces.tilesOpenAt(clear - 1) < n);
  for (let ms = 100; ms <= P; ms += 100) assert.ok(faces.tilesOpenAt(ms) >= faces.tilesOpenAt(ms - 100));
  assert.ok(Math.abs(faces.tilesOpenAt(clear / 2) - (faces.CONFIG.OPEN_AT_START + n) / 2) <= 2, "about half open halfway");
});

// ---------------------------------------------------------------- harness

function harness(n = 4) {
  const mg = faces.buildContest({ players: players(n), correctIndex: 2, roundIndex: 3 });
  faces.onStart(mg);
  let clock = 0;
  let timer = null;
  const all = [];
  const display = [];
  const toPlayer = [];
  let resolved = 0;
  let present = mg.contestantIds.map((id) => ({ id }));
  const ctx = {
    now: () => clock,
    players: () => present,
    emitAll: (ev, d) => all.push([ev, d]),
    emitDisplay: (ev, d) => display.push([ev, d]),
    emitPlayer: (id, ev, d) => toPlayer.push([id, ev, d]),
    setTimer: (fn, ms) => {
      timer = { at: clock + ms, fn };
    },
    resolveNow: () => {
      resolved += 1;
    },
  };
  faces.onSync(mg, clock, ctx);
  const runTo = (t) => {
    while (timer && timer.at <= t) {
      const tm = timer;
      timer = null;
      clock = tm.at;
      tm.fn();
    }
    clock = t;
  };
  const t = () => mg.faces;
  const r = () => mg.faces.rounds[mg.faces.index];
  const toLive = () => runTo(r().startAt);
  const answer = (id, choice, index = mg.faces.index) => faces.onClientEvent(mg, id, "faces:answer", { index, choice }, ctx);
  const wrongOf = (round) => (round.correctIndex + 1) % round.options.length;
  return {
    mg, ctx, all, display, toPlayer, runTo, t, r, toLive, answer, wrongOf,
    get clock() { return clock; },
    get resolved() { return resolved; },
    leave: (id) => { present = present.filter((p) => p.id !== id); },
  };
}

function startFirstRound(h) {
  faces.onDisplayEvent(h.mg, "faces:ready", {}, h.ctx);
  h.runTo(faces.CONFIG.INTRO_MS);
  h.toLive();
}

// ---------------------------------------------------------------- the game

test("trigger: 2+ players and someone wrong", () => {
  assert.equal(faces.buildContest({ players: players(1), correctIndex: 2, roundIndex: 1 }), null);
  assert.equal(faces.buildContest({ players: players(3, 0), correctIndex: 2, roundIndex: 1 }), null);
  assert.deepEqual(faces.buildContest({ players: players(3, 1), correctIndex: 2, roundIndex: 1 }).contestantIds, ["P1", "P2", "P3"]);
});

test("5 rounds, 5 different people from different groups; 4 options without the answer; photo only on the TV", () => {
  const h = harness(3);
  const rounds = h.t().rounds;
  assert.equal(rounds.length, faces.CONFIG.ROUNDS);
  assert.equal(new Set(rounds.map((r) => r.pic.id)).size, rounds.length);
  assert.equal(new Set(rounds.map((r) => r.pic.group)).size, rounds.length, "a mix: not two of one group");
  startFirstRound(h);
  const roundMsg = h.all.find(([ev]) => ev === "faces:round")[1];
  assert.equal(roundMsg.options.length, 4);
  const leaked = JSON.stringify(h.all) + JSON.stringify(h.toPlayer);
  assert.ok(!leaked.includes("correctIndex"), "no answer before the round closes");
  assert.ok(!leaked.includes(".jpg"), "no file names anywhere");
  assert.ok(!h.all.some(([ev]) => ev === "faces:show"), "phones don't get the photo by default");
  const show = h.display.find(([ev]) => ev === "faces:show")[1];
  assert.match(show.url, /^\/faces\/[0-9a-f]{24}$/);
  assert.ok(!JSON.stringify(show).includes(h.r().pic.id), "the TV message doesn't name the person");
  assert.equal(show.reveal.mode, "tiles");
  assert.ok(Number.isInteger(show.reveal.seed));
});

test("speed scoring: earlier = more; wrong and silent = 0; one answer only", () => {
  const h = harness(4);
  startFirstRound(h);
  const r = h.r();
  h.runTo(r.startAt + 2000);
  h.answer("P1", r.correctIndex);
  h.answer("P1", h.wrongOf(r)); // locked
  h.runTo(r.startAt + 9000);
  h.answer("P2", r.correctIndex);
  h.answer("P3", h.wrongOf(r));
  h.runTo(r.endAt);
  const res = h.all.filter(([ev]) => ev === "faces:result").at(-1)[1];
  assert.equal(res.answer, r.pic.answer);
  const pts = Object.fromEntries(res.players.map((p) => [p.id, p.points]));
  assert.deepEqual(pts, { P1: faces.pointsAt(2000), P2: faces.pointsAt(9000), P3: 0, P4: 0 });
  assert.deepEqual(h.t().totals, pts);
  assert.ok(res.credit.author);
});

test("answers too early, too late, for another round, from outsiders are rejected", () => {
  const h = harness(3);
  faces.onDisplayEvent(h.mg, "faces:ready", {}, h.ctx);
  h.runTo(faces.CONFIG.INTRO_MS);
  const r = h.r();
  h.answer("P1", r.correctIndex);
  assert.deepEqual(r.answers, {});
  h.toLive();
  h.answer("P1", r.correctIndex, 3);
  h.answer("X9", r.correctIndex);
  h.answer("P1", 4);
  assert.deepEqual(r.answers, {});
  h.runTo(r.endAt);
  h.answer("P2", r.correctIndex, 0);
  assert.equal(r.answers.P2, undefined);
});

test("everybody answered -> the round closes early; all rounds summed; winner and losers", () => {
  const h = harness(3);
  startFirstRound(h);
  for (let i = 0; i < faces.CONFIG.ROUNDS; i++) {
    const r = h.r();
    h.runTo(r.startAt + 1000);
    h.answer("P1", r.correctIndex);
    h.answer("P2", i < faces.CONFIG.ROUNDS - 1 ? r.correctIndex : h.wrongOf(r));
    h.answer("P3", h.wrongOf(r));
    assert.equal(r.status, "done", "closed early");
    h.runTo(h.clock + faces.CONFIG.RESULT_MS + faces.CONFIG.ANNOUNCE_MS);
  }
  assert.equal(h.resolved, 1);
  const res = faces.buildResults(h.mg);
  assert.equal(res.minigameScores.P1, faces.CONFIG.ROUNDS * faces.pointsAt(1000));
  assert.deepEqual(res.faces.ranked, ["P1", "P2", "P3"]);
  assert.equal(faces.resolveWinner(h.mg), "P1");
  assert.deepEqual(faces.resolveLosers(h.mg), ["P3"]);
});

test("a photo the TV can't load: replayed with a spare; no spare -> void", () => {
  const h = harness(3);
  startFirstRound(h);
  const before = h.r();
  faces.onDisplayEvent(h.mg, "faces:imageFail", { index: 0 }, h.ctx);
  h.runTo(h.clock + 1500);
  assert.notEqual(h.r().pic.id, before.pic.id);
  h.t().spares = [];
  h.toLive();
  faces.onDisplayEvent(h.mg, "faces:imageFail", { index: 0 }, h.ctx);
  const res = h.all.filter(([ev]) => ev === "faces:result").at(-1)[1];
  assert.equal(res.void, true);
  assert.equal(res.correctIndex, null);
});

test("a reopened phone gets its round and answer back; a reopened TV gets the photo", () => {
  const h = harness(3);
  startFirstRound(h);
  const r = h.r();
  h.answer("P2", r.correctIndex);
  h.toPlayer.length = 0;
  faces.onClientEvent(h.mg, "P2", "faces:hello", {}, h.ctx);
  const evs = h.toPlayer.filter(([id]) => id === "P2").map(([, ev, d]) => [ev, d]);
  assert.ok(evs.some(([ev]) => ev === "faces:round"));
  assert.ok(evs.some(([ev, d]) => ev === "faces:ack" && d.choice === r.correctIndex));
  const sent = [];
  faces.onDisplayHello(h.mg, (ev, d) => sent.push([ev, d]), h.ctx);
  assert.ok(sent.some(([ev, d]) => ev === "faces:show" && d.url === r.url));
});

test("the image route serves a token, refuses anything else", () => {
  const h = harness(2);
  const url = h.display.find(([ev]) => ev === "faces:preload")[1].urls[0];
  const res = { set() {}, type() {}, sendFile: (p) => (res.sent = p), sendStatus: (c) => (res.status = c), headersSent: false };
  faces.serveImage({ params: { token: url.split("/").pop() } }, res);
  assert.ok(fs.existsSync(res.sent));
  const bad = { set() {}, type() {}, sendFile() {}, sendStatus: (c) => (bad.status = c) };
  faces.serveImage({ params: { token: "nope" } }, bad);
  assert.equal(bad.status, 404);
});

test("through phases: lives are taken once, only from the losers", (t) => {
  const createPhases = require("../phases");
  const rooms = require("../rooms");
  const { GAME_STATE, TOTAL_ROUNDS, LIVES_PER_PLAYER } = require("../config");
  const log = [];
  const io = { to: (target) => ({ emit: (event, data) => log.push({ target, event, data }) }) };
  const phases = createPhases(io);
  const room = rooms.createRoom("display-sock", "cat");
  t.after(() => rooms.deleteRoom(room.code));
  const ps = [0, 1, 2, 3, 4].map((i) => rooms.addPlayer(room, `s${i}`, `P${i}`));
  room.rounds = Array.from({ length: TOTAL_ROUNDS }, (_, i) => ({
    roundIndex: i + 1,
    question: { id: `q${i}`, text: `Q${i}`, options: ["a", "b", "c", "d"], correctIndex: 0 },
  }));
  room.currentRoundIndex = 0;
  room.gameState = GAME_STATE.ANSWER_PHASE;
  ps.forEach((p) => {
    p.hasAnswered = true;
    p.lastAnswerIndex = 2;
  });
  const prev = process.env.MINIGAME_DEMO;
  process.env.MINIGAME_DEMO = "faces";
  t.after(() => {
    if (prev === undefined) delete process.env.MINIGAME_DEMO;
    else process.env.MINIGAME_DEMO = prev;
  });
  phases.emitScores(room);
  const mg = room.minigame;
  assert.equal(mg.minigameId, "faces");
  assert.equal(mg.contestantIds.length, 5);
  phases.startMinigame(room);
  phases.syncMinigame(room);
  Object.assign(mg.faces.totals, { [ps[0].id]: 4000, [ps[1].id]: 3000, [ps[2].id]: 1000, [ps[3].id]: 600, [ps[4].id]: 0 });
  phases.resolveMinigame(room);
  phases.resolveMinigame(room);
  const results = log.filter((e) => e.event === "trueFalseResults");
  assert.equal(results.length, 1);
  assert.deepEqual([...results[0].data.loserIds].sort(), [ps[2].id, ps[3].id, ps[4].id].sort());
  phases.applyMinigameLives(room);
  phases.applyMinigameLives(room);
  assert.deepEqual(ps.map((p) => p.lives), [LIVES_PER_PLAYER, LIVES_PER_PLAYER, LIVES_PER_PLAYER - 1, LIVES_PER_PLAYER - 1, LIVES_PER_PLAYER - 1]);
  assert.ok(ps[0].score > ps[1].score, "the best total gets the usual bonus");
});

test("registered: the registry knows «faces»", () => {
  const reg = require("./index");
  assert.equal(reg.get("faces"), faces);
});
