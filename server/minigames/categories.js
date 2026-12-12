/**
 * Which quiz category a minigame belongs to. A minigame may export
 * FOR_CATEGORY(name) -> boolean; selectForRound skips it when it says no.
 * The name is the category's name from the admin panel, as the host chose it.
 */
const norm = (s) => String(s ?? "").toLocaleLowerCase("uk").replace(/\s+/g, " ").trim();

/** «Захист України» (any case / spacing; also «Захист Вітчизни»). */
function isDefenceCategory(name) {
  const n = norm(name);
  return /захист\s+україни/.test(n) || /захист\s+вітчизни/.test(n);
}

module.exports = { isDefenceCategory, norm };
