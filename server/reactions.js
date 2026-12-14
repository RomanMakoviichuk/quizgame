/**
 * Реакції: a player taps an emoji on the phone and it flies across the TV while
 * the others are still thinking. Only the emoji from the fixed set below go
 * through (no free text), and each player is rate limited so nobody can flood
 * the screen: at least MIN_GAP_MS between two, and at most BURST in WINDOW_MS.
 */
const EMOJI = ["😂", "❤️", "🤣", "👍", "😭", "🙏", "🔥", "😍"]; // the emoji people send most on their phones

const CONFIG = {
  MIN_GAP_MS: 700,
  BURST: 5,
  WINDOW_MS: 8000,
};

let seq = 0;

/**
 * Checks one tap. Returns { ok: true, reaction } to show on the TV, or
 * { ok: false, retryInMs } when the player has to wait, or { ok: false } for an
 * emoji that is not in the set.
 */
function react(room, player, emoji, now = Date.now()) {
  if (!room || !player || !EMOJI.includes(emoji)) return { ok: false };
  if (!room.reactionLog) room.reactionLog = new Map();
  const log = (room.reactionLog.get(player.id) || []).filter((t) => now - t < CONFIG.WINDOW_MS);
  const last = log[log.length - 1];
  let wait = 0;
  if (last != null && now - last < CONFIG.MIN_GAP_MS) wait = CONFIG.MIN_GAP_MS - (now - last);
  if (log.length >= CONFIG.BURST) wait = Math.max(wait, CONFIG.WINDOW_MS - (now - log[0]));
  if (wait > 0) {
    room.reactionLog.set(player.id, log);
    return { ok: false, retryInMs: wait };
  }
  log.push(now);
  room.reactionLog.set(player.id, log);
  seq = (seq + 1) % 1e9;
  return {
    ok: true,
    reaction: { id: `${now.toString(36)}-${seq}`, playerId: player.id, name: player.name, slot: player.characterSlot, emoji },
  };
}

module.exports = { EMOJI, CONFIG, react };
