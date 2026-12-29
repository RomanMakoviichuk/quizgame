/**
 * Is this device the main screen (TV) or a player's gamepad (phone)?
 *
 * Only the address can force it: whoiswho.top/tv or /phone (also ?screen=tv|phone).
 * The address stays as typed, so a reload keeps it, and nothing is remembered:
 * a phone that once opened as the TV must not stay one.
 * Otherwise a phone always gets the gamepad: a narrow page, a mobile user agent,
 * or a small touch screen (a phone in "desktop site" mode). An Android TV looks
 * the same, so it needs /tv.
 */
const TV_UA = /Android ?TV|Google ?TV|GoogleTV|SmartTV|SMART-TV|Smart TV|BRAVIA|\bAFT[A-Z0-9]|Tizen|Web0S|webOS.*TV|HbbTV|NetCast|CrKey|MiTV|MIBOX|VIDAA|\bTV\b|; TV|Large Screen/i;

function detect() {
  if (typeof window === "undefined") return "tv";
  const path = window.location.pathname.replace(/\/+$/, "").toLowerCase();
  const forced = path === "/tv" || path === "/phone" ? path.slice(1) : new URLSearchParams(window.location.search).get("screen");
  if (forced === "tv" || forced === "phone") return forced;
  const ua = navigator.userAgent || "";
  const touch = navigator.maxTouchPoints > 1;
  const smallTouch = touch && Math.min(window.screen.width, window.screen.height) <= 600;
  const iPad = touch && /Macintosh/.test(ua);
  return window.innerWidth <= 768 || /Android|iPhone|iPad|iPod|webOS/i.test(ua) || smallTouch || iPad ? "phone" : "tv";
}

// decided once per page load: the whole app renders one way
export const DEVICE = detect();
export const isPhoneDevice = () => DEVICE === "phone";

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
