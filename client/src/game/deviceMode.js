/**
 * Is this device the main screen (TV) or a player's gamepad (phone)?
 *
 * Android Smart TVs say "Android" in their user agent and often report a narrow
 * viewport, so the old rule took them for phones. Now, in order:
 *   1. a choice made on this device: whoiswho.top/tv  or  /phone (also ?screen=tv|phone),
 *      or the switch link on the join screen / main menu — remembered in localStorage;
 *   2. a known TV user agent (Android TV, Google TV, Fire TV, Tizen, webOS, BRAVIA…);
 *   3. the old rule: narrow screen or a phone/tablet user agent → gamepad.
 */
const KEY = "quizgame_device"; // "tv" | "phone"
const TV_UA = /Android ?TV|Google ?TV|GoogleTV|SmartTV|SMART-TV|Smart TV|BRAVIA|\bAFT[A-Z0-9]|Tizen|Web0S|webOS.*TV|HbbTV|NetCast|CrKey|MiTV|MIBOX|VIDAA|\bTV\b|; TV|Large Screen/i;

function readChoice() {
  if (typeof window === "undefined") return null;
  try {
    const path = window.location.pathname.replace(/\/+$/, "").toLowerCase();
    const q = new URLSearchParams(window.location.search).get("screen");
    let pick = null;
    if (path === "/tv" || q === "tv") pick = "tv";
    else if (path === "/phone" || q === "phone") pick = "phone";
    if (pick) {
      window.localStorage.setItem(KEY, pick);
      // a clean address afterwards (the game lives on "/")
      window.history.replaceState(null, "", "/");
      return pick;
    }
    const saved = window.localStorage.getItem(KEY);
    return saved === "tv" || saved === "phone" ? saved : null;
  } catch {
    return null;
  }
}

function detect() {
  if (typeof window === "undefined") return "tv";
  const choice = readChoice();
  if (choice) return choice;
  const ua = navigator.userAgent || "";
  if (TV_UA.test(ua)) return "tv";
  return window.innerWidth <= 768 || /Android|iPhone|iPad|iPod|webOS/i.test(ua) ? "phone" : "tv";
}

// decided once per page load: the whole app renders one way
export const DEVICE = detect();
export const isPhoneDevice = () => DEVICE === "phone";

/** Switch this device for good (until switched back) and reload. */
export function setDeviceMode(mode) {
  try {
    window.localStorage.setItem(KEY, mode);
  } catch {}
  window.location.replace("/");
}
