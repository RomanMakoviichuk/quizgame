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
      window.history.replaceState(null, "", "/" + window.location.search.replace(/([?&])screen=(tv|phone)&?/, "$1").replace(/[?&]$/, ""));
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

/**
 * Video quality on the main screen. "lite" = 720p copies (media-lite/, made by
 * server/tools/make-lite-videos.py) that cheap TV decoders can play; "full" = 1080p.
 * Chosen by ?video=lite|full (remembered), else automatically: lite on Android /
 * Smart TV browsers, full on computers. A TV whose decoder still fails on a full
 * video switches itself to lite (game/mediaGuard.js).
 */
const VIDEO_KEY = "quizgame_video"; // "lite" | "full"
function detectVideo() {
  if (typeof window === "undefined") return "full";
  const ua = navigator.userAgent || "";
  // a computer always gets the full videos (a remembered "lite" from a test or an
  // auto-switch must not stick there); only ?video=lite in the address, this load only
  const weak = TV_UA.test(ua) || /Android|Linux arm|aarch64/i.test(ua);
  try {
    const q = new URLSearchParams(window.location.search).get("video");
    if (!weak) {
      if (window.localStorage.getItem(VIDEO_KEY) === "lite") window.localStorage.removeItem(VIDEO_KEY);
      return q === "lite" ? "lite" : "full";
    }
    if (q === "lite" || q === "full") {
      window.localStorage.setItem(VIDEO_KEY, q);
      return q;
    }
    const saved = window.localStorage.getItem(VIDEO_KEY);
    if (saved === "lite" || saved === "full") return saved;
  } catch {}
  return weak ? "lite" : "full";
}
export const VIDEO_MODE = detectVideo();
export const isLiteVideo = () => VIDEO_MODE === "lite";

/** Switch the video quality on this device and reload. */
export function setVideoMode(mode) {
  try {
    window.localStorage.setItem(VIDEO_KEY, mode);
  } catch {}
  window.location.reload();
}
