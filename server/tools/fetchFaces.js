#!/usr/bin/env node
/**
 * «Чия це пика?» — downloads the portraits (run once on the game PC; Node 18+).
 *
 *   cd server
 *   node tools/fetchFaces.js            # every person still without a photo
 *   node tools/fetchFaces.js --check    # only report which photo/licence each one would get
 *   node tools/fetchFaces.js --force    # download everybody again
 *   node tools/fetchFaces.js --only "Albert Einstein"   # one person (the wiki title or the Ukrainian name)
 *
 * For every entry of server/data/whoseFace.json:
 *   1. the main photo of its English Wikipedia article (the `wiki` title), or the
 *      Commons file named in `commonsFile`;
 *   2. the file's page on Wikimedia Commons: its licence must be public domain,
 *      CC0, CC BY or CC BY-SA (anything else, or a photo that lives only on
 *      Wikipedia as "fair use", is skipped and listed at the end);
 *   3. a 960-px copy goes to client/public/assets/minigames/whose-face/images/<id>.jpg,
 *      and the entry gets `file` and `credit` (author, licence, link to the file page);
 *   4. images/CREDITS.md is written again from the catalogue (CC BY / BY-SA ask
 *      for the author's name; the game shows it on the TV with the answer).
 *
 * Nothing else is touched. Safe to run again: done people are skipped.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CATALOG = path.join(ROOT, "data", "whoseFace.json");
const IMAGES = path.join(ROOT, "..", "client", "public", "assets", "minigames", "whose-face", "images");
const WIDTH = 960;
// Wikimedia asks every script to say who it is
const UA = "WhoIsWhoQuizGame/1.0 (fetchFaces.js; private party game, run by hand)";
const OK_LICENSE = /^(public domain|pd\b|pdm|cc0|cc[- ]by(-sa)?[- ]\d(\.\d)?)/i;

const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const FORCE = args.includes("--force");
const ONLY = args.includes("--only") ? String(args[args.indexOf("--only") + 1] || "").toLowerCase() : null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stripHtml = (s) =>
  String(s || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Wikimedia says how long to wait (Retry-After) when we ask too often: do as told, at least `min` ms. */
function retryWait(r, min) {
  const s = Number(r.headers.get("retry-after"));
  return Math.min(180000, Math.max(min, Number.isFinite(s) ? s * 1000 + 500 : 0));
}

async function getJson(url, tries = 5) {
  for (let k = 1; ; k++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, "Api-User-Agent": UA } });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { wait: r.status === 429 ? retryWait(r, 15000 * k) : 0 });
      return await r.json();
    } catch (e) {
      if (k >= tries) throw e;
      await sleep(e.wait || 1500 * k);
    }
  }
}

function api(host, params) {
  const q = new URLSearchParams({ format: "json", formatversion: "2", ...params });
  return `https://${host}/w/api.php?${q}`;
}

const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

/** wiki title -> "File:..." (the article's main photo), 50 titles per request. */
async function leadImages(titles) {
  const out = new Map();
  for (const part of chunks(titles, 50)) {
    const j = await getJson(api("en.wikipedia.org", { action: "query", prop: "pageimages", piprop: "name", redirects: "1", titles: part.join("|") }));
    const back = new Map(); // final title -> asked title
    for (const t of part) back.set(t, t);
    for (const n of j.query?.normalized || []) back.set(n.to, back.get(n.from) || n.from);
    for (const r of j.query?.redirects || []) back.set(r.to, back.get(r.from) || r.from);
    for (const p of j.query?.pages || []) if (p.pageimage) out.set(back.get(p.title) || p.title, `File:${p.pageimage}`);
    await sleep(300);
  }
  return out;
}

/** "File:..." -> { url, page, license, author, nonFree } from Commons, 50 per request. */
async function commonsInfo(files) {
  const out = new Map();
  for (const part of chunks(files, 50)) {
    const j = await getJson(
      api("commons.wikimedia.org", { action: "query", prop: "imageinfo", iiprop: "url|extmetadata|mime", iiurlwidth: String(WIDTH), titles: part.join("|") })
    );
    const back = new Map(part.map((f) => [f, f]));
    for (const n of j.query?.normalized || []) back.set(n.to, n.from);
    for (const p of j.query?.pages || []) {
      const asked = back.get(p.title) || p.title;
      const ii = p.imageinfo?.[0];
      if (p.missing || !ii) {
        out.set(asked, { missing: true });
        continue;
      }
      const m = ii.extmetadata || {};
      out.set(asked, {
        url: ii.thumburl || ii.url,
        page: ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}`,
        mime: ii.mime,
        license: stripHtml(m.LicenseShortName?.value),
        author: stripHtml(m.Artist?.value) || stripHtml(m.Credit?.value) || "невідомий автор",
        nonFree: !!m.NonFree?.value,
      });
    }
    await sleep(300);
  }
  return out;
}

async function download(url, file) {
  for (let k = 1; ; k++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA } });
      if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { wait: r.status === 429 ? retryWait(r, 15000 * k) : 0 });
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length < 2000) throw new Error("too small");
      fs.writeFileSync(file, buf);
      return buf.length;
    } catch (e) {
      if (k >= 5) throw e;
      await sleep(e.wait || 2000 * k);
    }
  }
}

const extOf = (url, mime) => {
  const m = String(url).match(/\.(jpe?g|png|webp|gif)(?:$|\?)/i);
  if (m) return m[1].toLowerCase().replace("jpeg", "jpg");
  return { "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[mime] || "jpg";
};

function writeCredits(items) {
  const rows = items
    .filter((it) => it.file && it.credit && !it.skip)
    .map((it) => `| ${it.file} | ${it.name} | ${String(it.credit.author).replace(/\|/g, "/")} | ${it.credit.license} | ${it.credit.source} |`);
  const md = [
    "# «Чия це пика?» — автори фото і ліцензії",
    "",
    "Усі фото взято з Wikimedia Commons (головне фото статті у Вікіпедії або файл, вибраний вручну: `commonsFile`) скриптом `server/tools/fetchFaces.js`.",
    "Скрипт бере лише фото з ліцензією public domain, CC0, CC BY або CC BY-SA і записує ліцензію зі сторінки файлу.",
    `Фото зменшено до ширини ${WIDTH} px; самі файли більше ніяк не змінено (гра лише показує їх у рамці 3:4).`,
    "CC BY і CC BY-SA вимагають вказувати автора — гра показує його на телевізорі разом з відповіддю.",
    "Фото людей можуть мати ще й особисті права (personality rights): тут вони лише впізнаються в грі, не рекламують нічого.",
    "",
    "| Файл | Хто це | Автор | Ліцензія | Джерело |",
    "|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(IMAGES, "CREDITS.md"), md, "utf8");
  return rows.length;
}

async function main() {
  if (typeof fetch !== "function") {
    console.error("Потрібен Node 18 або новіший (немає fetch).");
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(CATALOG, "utf8"));
  const items = data.items || [];
  fs.mkdirSync(IMAGES, { recursive: true });

  const todo = items.filter((it) => {
    if (it.skip || !it.wiki) return false;
    if (ONLY) return it.wiki.toLowerCase() === ONLY || String(it.name).toLowerCase() === ONLY || it.id === ONLY;
    return FORCE || CHECK || !(it.file && fs.existsSync(path.join(IMAGES, it.file)));
  });
  console.log(`Людей у каталозі: ${items.length}, обробляю: ${todo.length}`);
  if (!todo.length) return console.log(`CREDITS.md: ${writeCredits(items)} фото.`);

  const lead = await leadImages(todo.filter((it) => !it.commonsFile).map((it) => it.wiki));
  const fileOf = (it) => it.commonsFile || lead.get(it.wiki) || null;
  const info = await commonsInfo([...new Set(todo.map(fileOf).filter(Boolean))]);

  const skipped = [];
  let got = 0;
  for (const it of todo) {
    const f = fileOf(it);
    const i = f && info.get(f);
    const why = !f
      ? "у статті немає фото"
      : !i || i.missing
        ? "фото не з Commons (мабуть, fair use)"
        : i.nonFree || !OK_LICENSE.test(i.license)
          ? `ліцензія «${i.license || "?"}» не підходить`
          : null;
    if (why) {
      skipped.push(`${it.name} (${it.wiki}): ${why}`);
      continue;
    }
    if (CHECK) {
      console.log(`ок  ${it.name}: ${f} · ${i.license} · ${i.author}`);
      continue;
    }
    const file = `${it.id}.${extOf(i.url, i.mime)}`;
    try {
      const size = await download(i.url, path.join(IMAGES, file));
      it.file = file;
      it.credit = { author: i.author.slice(0, 120), license: i.license, source: i.page };
      got += 1;
      console.log(`ок  ${it.name} (${Math.round(size / 1024)} КБ, ${i.license})`);
      fs.writeFileSync(CATALOG, JSON.stringify(data, null, 2) + "\n", "utf8"); // save as we go
    } catch (e) {
      skipped.push(`${it.name} (${it.wiki}): не завантажилось — ${e.message}`);
    }
    await sleep(1000);
  }
  if (!CHECK) console.log(`\nЗавантажено: ${got}. CREDITS.md: ${writeCredits(items)} фото.`);
  if (skipped.length) {
    console.log(`\nПропущено (${skipped.length}) — їхні імена все одно бувають неправильними варіантами:`);
    skipped.forEach((s) => console.log(`  - ${s}`));
    console.log('Інше фото можна вказати вручну: "commonsFile": "File:....jpg" у записі, потім --only "<ім\'я>".');
  }
  const withPhoto = items.filter((it) => it.file && !it.skip && fs.existsSync(path.join(IMAGES, it.file))).length;
  console.log(`\nУ грі зараз ${withPhoto} людей з фото.`);
}

main().catch((e) => {
  console.error(`Помилка: ${e.message}`);
  process.exit(1);
});
