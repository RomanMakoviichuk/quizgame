/**
 * Videos and sounds on the main screen when the browser is stricter than desktop
 * Chrome (Android TV browsers, WebView, Smart TV apps). Installed on the TV only.
 *
 * 1. Android draws a grey ▶ over every <video> that has not started yet: each
 *    video gets a transparent poster, so a waiting clip is just black.
 * 2. A refused play() (autoplay rules: no click yet) is retried on the first
 *    remote/keyboard/touch press. A clip with sound is first retried muted, so the
 *    picture runs at once, and gets its sound back on that press.
 *    "sound-blocked" shows the «Натисніть, щоб увімкнути звук» button.
 * 3. Media errors and refusals are reported to the server (POST /api/client-log),
 *    so a TV nobody can debug in person still tells us what went wrong.
 */
import { isLiteVideo, setVideoMode } from "./deviceMode";

// computers never switch to the light videos on their own
const LITE_CAPABLE =
  typeof navigator !== "undefined" &&
  /Android|Linux arm|aarch64|TV|Tizen|Web0S|webOS|BRAVIA|CrKey|HbbTV|NetCast|VIDAA|\bAFT/i.test(navigator.userAgent || "");
const EMPTY_POSTER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const blocked = new Set(); // refused, still want to play
const autoMuted = new Set(); // muted only because sound was refused
let sent = 0;

export function reportMedia(event, el, extra = {}) {
  if (sent >= 40) return; // a broken TV would otherwise flood the log
  sent += 1;
  const err = el?.error;
  const body = {
    event,
    src: el ? String(el.currentSrc || el.src || "").replace(window.location.origin, "") : "",
    code: err?.code,
    message: err?.message,
    readyState: el?.readyState,
    networkState: el?.networkState,
    ua: navigator.userAgent,
    screen: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`,
    ...extra,
  };
  try {
    fetch("/api/client-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

function fixPoster(v) {
  if (v instanceof HTMLVideoElement && !v.getAttribute("poster")) v.setAttribute("poster", EMPTY_POSTER);
}

function unblock() {
  for (const el of autoMuted) el.muted = false;
  autoMuted.clear();
  for (const el of blocked) if (el.__wantsPlay && el.paused && !el.ended) el.play().catch(() => {});
  blocked.clear();
}

export function installMediaGuard() {
  if (typeof window === "undefined" || window.__mediaGuard) return;
  window.__mediaGuard = { blocked, autoMuted };

  // 1. no grey ▶
  document.querySelectorAll("video").forEach(fixPoster);
  new MutationObserver((list) => {
    for (const m of list)
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === "VIDEO") fixPoster(n);
        else n.querySelectorAll?.("video").forEach(fixPoster);
      }
  }).observe(document.documentElement, { childList: true, subtree: true });

  // 2. refused plays come back on the first press
  ["pointerdown", "keydown", "touchstart", "click"].forEach((ev) =>
    window.addEventListener(ev, unblock, { passive: true, capture: true })
  );
  const play = HTMLMediaElement.prototype.play;
  const pause = HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.play = function guardedPlay(...args) {
    this.__wantsPlay = true;
    const p = play.apply(this, args);
    p?.catch?.((err) => {
      if (err?.name === "AbortError") return; // paused / src changed meanwhile — normal
      if (err?.name !== "NotAllowedError") {
        if (this.error?.code === 4 && !(this instanceof HTMLVideoElement)) return; // optional sound files (README in their folder)
        reportMedia("play-failed", this, { error: `${err?.name}: ${err?.message}` });
        return;
      }
      blocked.add(this);
      window.dispatchEvent(new Event("sound-blocked"));
      reportMedia("autoplay-refused", this, { muted: this.muted });
      // the picture can usually run muted: start it now, sound on the first press
      if (this instanceof HTMLVideoElement && !this.muted) {
        this.muted = true;
        autoMuted.add(this);
        play.apply(this).then(() => blocked.delete(this)).catch(() => {});
      }
    });
    return p;
  };
  HTMLMediaElement.prototype.pause = function guardedPause(...args) {
    this.__wantsPlay = false;
    return pause.apply(this, args);
  };

  // 3. media that cannot load or decode at all
  window.addEventListener(
    "error",
    (e) => {
      const t = e.target;
      if (!(t instanceof HTMLMediaElement)) return;
      reportMedia("media-error", t, { lite: isLiteVideo() });
      const src = String(t.currentSrc || t.src || "");
      // light videos: the decoder may still be held by the clip before — try once more
      if (isLiteVideo() && t.error?.code === 3 && t.__retried !== src) {
        t.__retried = src;
        setTimeout(() => {
          if (!t.isConnected) return;
          t.load();
          if (t.__wantsPlay || t.autoplay) t.play().catch(() => {});
        }, 600);
        return;
      }
      // the decoder can't take the 1080p clips: switch this TV to the light videos, once
      if (!isLiteVideo() && LITE_CAPABLE && /\.mp4(\?|$)/i.test(src) && (t.error?.code === 3 || t.error?.code === 4)) {
        try {
          if (sessionStorage.getItem("quizgame_lite_auto")) return;
          sessionStorage.setItem("quizgame_lite_auto", "1");
        } catch {}
        reportMedia("switch-to-lite", t);
        setTimeout(() => setVideoMode("lite"), 300);
      }
    },
    true
  );
  reportMedia("tv-start", null, {
    canH264: document.createElement("video").canPlayType('video/mp4; codecs="avc1.640032"'),
    canVP8: document.createElement("video").canPlayType('video/webm; codecs="vp8, opus"'),
    sw: !!navigator.serviceWorker?.controller,
    lite: isLiteVideo(),
  });
}
