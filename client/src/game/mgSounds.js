/**
 * Minigame sounds you can drop in without touching the code: a file named
 * `<key>.mp3` in the minigame's folder (client/public/assets/minigames/<game>/,
 * e.g. countdown.mp3, reveal.mp3, final.mp3) plays instead of the default for
 * that moment. The TV asks once (HEAD) which of them exist; until the answer
 * comes, and for a file that is not there, the default plays.
 */
const known = new Map(); // url -> true (there) / false (not) / null (asking)

export function probeSounds(urls) {
  for (const u of urls) {
    if (!u || known.has(u)) continue;
    known.set(u, null);
    fetch(u, { method: "HEAD", cache: "no-store" })
      .then((r) => known.set(u, r.ok && !String(r.headers.get("content-type") || "").includes("text/html")))
      .catch(() => known.set(u, false));
  }
}

/** The folder's own file when it exists, otherwise the default (may be null = silent). */
export const pickSound = (own, fallback) => (known.get(own) === true ? own : fallback);

/** The file names a minigame looks for: one per SOUNDS key. */
export const ownSoundUrls = (dir, sounds) => Object.keys(sounds).filter((k) => k !== "music").map((k) => `${dir}/${k}.mp3`);
