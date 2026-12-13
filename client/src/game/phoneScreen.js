/**
 * Phone screen helpers: full screen, staying awake, and not leaving the game by accident.
 *
 * Android Chrome (and most Android browsers) can go full screen from a tap: the
 * address bar and the system bars hide, so a quick sloppy tap can no longer hit
 * the browser's own buttons or gestures. The iPhone's Safari can't (no Fullscreen
 * API for pages): there the game opens full screen only when added to the Home
 * Screen (manifest + apple meta tags in public/index.html).
 */

const doc = () => (typeof document === "undefined" ? null : document);

export function isFullscreen() {
  const d = doc();
  return !!(d && (d.fullscreenElement || d.webkitFullscreenElement));
}

/**
 * The page can ask for full screen here. Never on the iPhone: newer Safari does
 * let a page go full screen, but there it draws the page lower than where it
 * takes the taps, so every button answers only to a tap above it. On the
 * iPhone the game goes full screen from the Home Screen icon instead.
 */
export function canFullscreen() {
  const d = doc();
  if (!d || isIOS()) return false;
  const el = d.documentElement;
  return !!((d.fullscreenEnabled || d.webkitFullscreenEnabled) && (el.requestFullscreen || el.webkitRequestFullscreen));
}

/** Opened from the Home Screen icon (already full screen / standalone). */
export function isInstalledApp() {
  if (typeof window === "undefined") return false;
  try {
    if (window.navigator.standalone) return true; // iOS Safari
    return ["fullscreen", "standalone", "minimal-ui"].some((m) => window.matchMedia(`(display-mode: ${m})`).matches);
  } catch {
    return false;
  }
}

export function isIOS() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Must run inside a tap (click / pointerup / touchend). Never throws. */
export async function enterFullscreen() {
  const d = doc();
  if (!d || isFullscreen() || !canFullscreen()) return false;
  const el = d.documentElement;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
    else el.webkitRequestFullscreen();
  } catch {
    return false;
  }
  // the controller is made for an upright phone: keep it upright while full screen
  try {
    await window.screen?.orientation?.lock?.("portrait");
  } catch {
    /* not allowed on this device: fine */
  }
  return true;
}

export async function exitFullscreen() {
  const d = doc();
  if (!d || !isFullscreen()) return;
  try {
    if (d.exitFullscreen) await d.exitFullscreen();
    else d.webkitExitFullscreen?.();
  } catch {
    /* already out */
  }
}

export function onFullscreenChange(fn) {
  const d = doc();
  if (!d) return () => {};
  d.addEventListener("fullscreenchange", fn);
  d.addEventListener("webkitfullscreenchange", fn);
  return () => {
    d.removeEventListener("fullscreenchange", fn);
    d.removeEventListener("webkitfullscreenchange", fn);
  };
}

/**
 * Keep the screen on while `active` (the phone must not dim and lock between
 * questions). Returns a stop function. The lock drops when the page is hidden,
 * so it is taken again on coming back.
 */
export function keepAwake() {
  if (typeof navigator === "undefined" || !navigator.wakeLock) return () => {};
  let lock = null;
  let stopped = false;
  const take = async () => {
    if (stopped || document.visibilityState !== "visible" || lock) return;
    try {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener?.("release", () => {
        lock = null;
      });
      if (stopped) lock.release().catch(() => {});
    } catch {
      lock = null;
    }
  };
  const onVisible = () => take();
  document.addEventListener("visibilitychange", onVisible);
  take();
  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisible);
    lock?.release?.().catch(() => {});
    lock = null;
  };
}
