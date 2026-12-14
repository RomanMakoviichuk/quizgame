/**
 * «Розмита картинка» — run: node --test minigames/blurPicture.test.js
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const blur = require("./blurPicture");

const players = (n, wrong = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, hasAnswered: true, lastAnswerIndex: i < wrong ? 0 : 2 })); // correctIndex 2

// ---------------------------------------------------------------- catalogue

test("the real catalogue: every picture exists, 5 wrong answers each, enough to play", () => {
  const catalog = blur.loadCatalog();
  assert.ok(catalog.length >= 5, `pictures found: ${catalog.length}`);
  assert.equal(blur.catalogProblem(catalog), null);
  for (const p of catalog) {
    assert.ok(fs.existsSync(p.path), p.file);
    assert.equal(p.wrong.length, 5, `${p.file}: 5 wrong answers`);
    assert.ok(p.credit.author && p.credit.license, `${p.file}: credit`);
  }
  // every entry in the json is usable (nothing silently dropped)
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "blurPictures.json"), "utf8")).items;
  assert.equal(catalog.length, raw.filter((i) => !i.skip).length);
});

test("missing files, duplicates of the answer and too few wrong answers are skipped", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "blur-"));
  for (const f of ["a.jpg", "b.png", "c.jpg", "notes.txt"]) fs.writeFileSync(path.join(dir, f), "x");
  const cat = path.join(dir, "c.json");
  fs.writeFileSync(
    cat,
    JSON.stringify({
      items: [
        { file: "a.jpg", answer: "Кіт", wrong: ["Пес", "кіт", "Лис", "Вовк"] }, // "кіт" = the answer -> dropped
        { file: "b.png", answer: "Сир", wrong: ["Хліб", "Масло"] }, // 2 wrong -> skipped
        { file: "c.jpg", answer: "Ліс", wrong: ["Поле", "Море", "Гори"], skip: true },
        { file: "missing.jpg", answer: "X", wrong: ["A", "B", "C"] },
      ],
    })
  );
  const pics = blur.loadCatalog(dir, cat);
  assert.deepEqual(pics.map((p) => p.file), ["a.jpg"]);
  assert.deepEqual(pics[0].wrong, ["Пес", "Лис", "Вовк"]);
  assert.match(blur.catalogProblem(pics), /щонайменше 3 картинок/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("6 options: unique, the answer included, its position varies", () => {
  const catalog = blur.loadCatalog();
  const positions = new Set();
  for (let k = 0; k < 300; k++) {
    const pic = catalog[k % catalog.length];
    const { options, correctIndex } = blur.makeOptions(pic);
    assert.equal(options.length, 6);
    assert.equal(new Set(options).size, 6);
    assert.equal(options[correctIndex], pic.answer);
    positions.add(correctIndex);
  }
  assert.equal(positions.size, 6);
});

test("points fall from 1000 to 100 with time; blur steps down and is sharp only at the end", () => {
  const P = blur.CONFIG.PLAY_MS;
  assert.equal(blur.pointsAt(0), 1000);
  assert.equal(blur.pointsAt(P / 2), 550);
  assert.equal(blur.pointsAt(P - 1), 100);
  assert.equal(blur.pointsAt(P + 5000), 100);
  assert.ok(blur.pointsAt(1000) > blur.pointsAt(5000));
  const steps = blur.CONFIG.BLUR_STEPS;
  assert.equal(blur.blurAt(-100), steps[0]);
  assert.equal(blur.blurAt(0), steps[0]);
  const clear = P - blur.CONFIG.SHARP_LEFT_MS;
  assert.equal(blur.blurAt(clear), 0, "sharp once SHARP_LEFT_MS are left");
  assert.equal(blur.blurAt(P), 0);
  for (let ms = 100; ms <= clear; ms += 100) assert.ok(blur.blurAt(ms) < blur.blurAt(ms - 100), "smooth: a little less blur every moment");
  assert.ok(blur.blurAt(clear / 2) > 0 && blur.blurAt(clear - 1) < 1, "no jump at the end");
  for (let k = 1; k < steps.length; k++) assert.ok(steps[k] < steps[k - 1], "always less blur");
});

// ---------------------------------------------------------------- harness

function harness(n = 4) {
  const mg = blur.buildContest({ players: players(n), correctIndex: 2, roundIndex: 3 });
  blur.onStart(mg);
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
    scheduleResolve: () => {},
    resolveNow: () => {
      resolved += 1;
    },
  };
  blur.onSync(mg, clock, ctx);
  const runTo = (t) => {
    while (timer && timer.at <= t) {
      const tm = timer;
      timer = null;
      clock = tm.at;
      tm.fn();
    }
    clock = t;
  };
  const t = () => mg.blur;
  const r = () => mg.blur.rounds[mg.blur.index];
  const toLive = () => runTo(r().startAt);
  const answer = (id, choice, index = mg.blur.index) => blur.onClientEvent(mg, id, "blur:answer", { index, choice }, ctx);
  const wrongOf = (round) => (round.correctIndex + 1) % round.options.length;
  return {
    mg, ctx, all, display, toPlayer, runTo, t, r, toLive, answer, wrongOf,
    get clock() { return clock; },
    get resolved() { return resolved; },
    leave: (id) => { present = present.filter((p) => p.id !== id); },
  };
}

function startFirstRound(h) {
  blur.onDisplayEvent(h.mg, "blur:ready", {}, h.ctx);
  h.runTo(blur.CONFIG.INTRO_MS);
  h.toLive();
}

// ---------------------------------------------------------------- the game

test("trigger: 2+ players and someone wrong", () => {
  assert.equal(blur.buildContest({ players: players(1), correctIndex: 2, roundIndex: 1 }), null);
  assert.equal(blur.buildContest({ players: players(3, 0), correctIndex: 2, roundIndex: 1 }), null);
  assert.deepEqual(blur.buildContest({ players: players(3, 1), correctIndex: 2, roundIndex: 1 }).contestantIds, ["P1", "P2", "P3"]);
});

test("3 rounds, 3 different pictures; options without the answer; the picture only on the TV", () => {
  const h = harness(3);
  assert.equal(h.t().rounds.length, blur.CONFIG.ROUNDS);
  assert.equal(blur.CONFIG.ROUNDS, 3);
  assert.equal(new Set(h.t().rounds.map((r) => r.pic.id)).size, 3);
  startFirstRound(h);
  const roundMsg = h.all.find(([ev]) => ev === "blur:round")[1];
  assert.equal(roundMsg.options.length, 6);
  const leaked = JSON.stringify(h.all) + JSON.stringify(h.toPlayer);
  assert.ok(!leaked.includes("correctIndex"), "no answer before the round closes");
  assert.ok(!leaked.includes(".jpg"), "no file names anywhere");
  assert.ok(!h.all.some(([ev]) => ev === "blur:show"), "phones don't get the picture by default");
  const show = h.display.find(([ev]) => ev === "blur:show")[1];
  assert.match(show.url, /^\/blur\/[0-9a-f]{24}$/);
  assert.deepEqual(show.steps, blur.CONFIG.BLUR_STEPS);
  assert.equal(show.endAt - show.startAt, blur.CONFIG.PLAY_MS);
});

test("speed scoring: earlier = more; wrong and silent = 0; one answer only", () => {
  const h = harness(4);
  startFirstRound(h);
  const r = h.r();
  h.runTo(r.startAt + 2000);
  h.answer("P1", r.correctIndex); // 2 s
  h.answer("P1", h.wrongOf(r)); // ignored: locked
  h.runTo(r.startAt + 10000);
  h.answer("P2", r.correctIndex); // 10 s
  h.answer("P3", h.wrongOf(r));
  h.runTo(r.endAt);
  const res = h.all.filter(([ev]) => ev === "blur:result").at(-1)[1];
  assert.equal(res.correctIndex, r.correctIndex);
  assert.equal(res.answer, r.pic.answer);
  const pts = Object.fromEntries(res.players.map((p) => [p.id, p.points]));
  assert.deepEqual(pts, { P1: blur.pointsAt(2000), P2: blur.pointsAt(10000), P3: 0, P4: 0 });
  assert.deepEqual(h.t().totals, pts);
  assert.ok(pts.P1 > pts.P2);
  assert.equal(res.players.find((p) => p.id === "P1").rank, 1);
  assert.ok(res.credit.author, "the photo credit goes with the reveal");
});

test("answers before the start, after the end, for another round, from outsiders are rejected", () => {
  const h = harness(3);
  blur.onDisplayEvent(h.mg, "blur:ready", {}, h.ctx);
  h.runTo(blur.CONFIG.INTRO_MS);
  const r = h.r();
  h.answer("P1", r.correctIndex); // announce: too early
  assert.deepEqual(r.answers, {});
  h.toLive();
  h.answer("P1", r.correctIndex, 3); // another round
  h.answer("X9", r.correctIndex); // not a contestant
  h.answer("P1", 6); // no such option
  h.answer("P1", -1);
  assert.deepEqual(r.answers, {});
  h.runTo(r.endAt);
  assert.equal(r.status, "done");
  h.answer("P2", r.correctIndex, 0); // too late
  assert.equal(r.answers.P2, undefined);
});

test("everybody answered -> the round closes early; a player who left isn't waited for", () => {
  const h = harness(3);
  startFirstRound(h);
  const r = h.r();
  h.leave("P3");
  h.answer("P1", r.correctIndex);
  assert.equal(r.status, "live");
  h.answer("P2", h.wrongOf(r));
  assert.equal(r.status, "done");
});

test("all rounds are summed; the game ends once; results and bonus", () => {
  const h = harness(3);
  startFirstRound(h);
  for (let i = 0; i < blur.CONFIG.ROUNDS; i++) {
    const r = h.r();
    h.runTo(r.startAt + 1000);
    h.answer("P1", r.correctIndex);
    if (i < blur.CONFIG.ROUNDS - 1) h.answer("P2", r.correctIndex);
    h.runTo(r.endAt + blur.CONFIG.RESULT_MS + blur.CONFIG.ANNOUNCE_MS);
  }
  assert.equal(h.resolved, 1);
  assert.equal(h.t().phase, "done");
  const res = blur.buildResults(h.mg);
  assert.equal(res.minigameScores.P1, blur.CONFIG.ROUNDS * blur.pointsAt(1000));
  assert.equal(res.minigameScores.P3, 0);
  assert.deepEqual(res.blur.ranked, ["P1", "P2", "P3"]);
  assert.equal(blur.resolveWinner(h.mg), "P1");
  assert.deepEqual(blur.resolveLosers(h.mg), ["P3"]);
  assert.equal(res.blur.rounds.length, blur.CONFIG.ROUNDS);
  assert.ok(res.blur.rounds.every((r) => r.played && r.answer));
});

test("4+ players -> the 3 lowest lose; 2-3 players -> 1; ties on the border all lose; all equal -> nobody", () => {
  const ids = ["A", "B", "C", "D", "E"];
  assert.deepEqual(blur.decideLosers(ids, { A: 900, B: 700, C: 500, D: 300, E: 0 }).loserIds.sort(), ["C", "D", "E"]);
  assert.deepEqual(blur.decideLosers(["A", "B"], { A: 900, B: 700 }).loserIds, ["B"]);
  assert.deepEqual(blur.decideLosers(["A", "B", "C"], { A: 900, B: 700, C: 0 }).loserIds, ["C"]);
  const top = blur.decideLosers(ids, { A: 900, B: 900, C: 500, D: 300, E: 0 }); // a tie at the top changes nothing
  assert.deepEqual(top.loserIds.sort(), ["C", "D", "E"]);
  const tie = blur.decideLosers(ids, { A: 900, B: 500, C: 500, D: 300, E: 0 }); // B and C share the border
  assert.equal(tie.tie, true);
  assert.deepEqual(tie.loserIds.sort(), ["B", "C", "D", "E"]);
  const tie2 = blur.decideLosers(ids, { A: 900, B: 300, C: 300, D: 300, E: 300 });
  assert.equal(tie2.tie, true);
  assert.equal(tie2.loserIds.length, 4);
  assert.deepEqual(blur.decideLosers(ids, { A: 0, B: 0, C: 0, D: 0, E: 0 }).loserIds, []);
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
  process.env.MINIGAME_DEMO = "blur";
  t.after(() => {
    if (prev === undefined) delete process.env.MINIGAME_DEMO;
    else process.env.MINIGAME_DEMO = prev;
  });
  phases.emitScores(room);
  const mg = room.minigame;
  assert.equal(mg.minigameId, "blur");
  assert.equal(mg.contestantIds.length, 5);
  phases.startMinigame(room);
  phases.syncMinigame(room);
  Object.assign(mg.blur.totals, { [ps[0].id]: 4000, [ps[1].id]: 3000, [ps[2].id]: 1000, [ps[3].id]: 600, [ps[4].id]: 0 });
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

// ---------------------------------------------------------------- failures & reconnects

test("a picture the TV can't load: the round is replayed with a spare, nobody punished; no spare -> void", () => {
  const h = harness(3);
  startFirstRound(h);
  const before = h.r();
  h.answer("P1", before.correctIndex);
  blur.onDisplayEvent(h.mg, "blur:imageFail", { index: 0 }, h.ctx);
  assert.ok(h.all.some(([ev]) => ev === "blur:retry"));
  h.runTo(h.clock + 1500);
  const after = h.r();
  assert.notEqual(after.pic.id, before.pic.id);
  assert.deepEqual(after.answers, {});
  assert.deepEqual(h.t().totals, { P1: 0, P2: 0, P3: 0 });
  h.t().spares = [];
  h.toLive();
  blur.onDisplayEvent(h.mg, "blur:imageFail", { index: 0 }, h.ctx);
  const res = h.all.filter(([ev]) => ev === "blur:result").at(-1)[1];
  assert.equal(res.void, true);
  assert.equal(res.correctIndex, null);
  assert.equal(res.url, null);
});

test("the TV is not waited for forever: no 'ready' -> the first round starts anyway", () => {
  const h = harness(2);
  h.runTo(blur.CONFIG.INTRO_MS + blur.CONFIG.READY_TIMEOUT_MS + 600);
  assert.equal(h.t().index, 0);
});

test("a reopened phone gets the round and its locked answer back; a reopened TV gets the picture", () => {
  const h = harness(3);
  startFirstRound(h);
  const r = h.r();
  h.answer("P2", r.correctIndex);
  h.toPlayer.length = 0;
  blur.onClientEvent(h.mg, "P2", "blur:hello", {}, h.ctx);
  const evs = h.toPlayer.filter(([id]) => id === "P2").map(([, ev, d]) => [ev, d]);
  assert.ok(evs.some(([ev]) => ev === "blur:round"));
  assert.ok(evs.some(([ev, d]) => ev === "blur:ack" && d.choice === r.correctIndex));
  const sent = [];
  blur.onDisplayHello(h.mg, (ev, d) => sent.push([ev, d]), h.ctx);
  assert.ok(sent.some(([ev, d]) => ev === "blur:show" && d.url === r.url));
});

test("SHOW_ON_PHONES sends the picture to everybody", (t) => {
  blur.CONFIG.SHOW_ON_PHONES = true;
  t.after(() => (blur.CONFIG.SHOW_ON_PHONES = false));
  const h = harness(2);
  startFirstRound(h);
  assert.ok(h.all.some(([ev]) => ev === "blur:show"));
});

test("the image route serves a token, refuses anything else", () => {
  const h = harness(2);
  const url = h.display.find(([ev]) => ev === "blur:preload")[1].urls[0];
  const res = { set() {}, type() {}, sendFile: (p) => (res.sent = p), sendStatus: (c) => (res.status = c), headersSent: false };
  blur.serveImage({ params: { token: url.split("/").pop() } }, res);
  assert.ok(fs.existsSync(res.sent));
  const bad = { set() {}, type() {}, sendFile() {}, sendStatus: (c) => (bad.status = c) };
  blur.serveImage({ params: { token: "nope" } }, bad);
  assert.equal(bad.status, 404);
});
