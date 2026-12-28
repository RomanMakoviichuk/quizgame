import { useEffect, useRef, useState } from "react";
import "./PhoneScreenGuard.css";
import {
  canFullscreen,
  enterFullscreen,
  exitFullscreen,
  isFullscreen,
  isInstalledApp,
  isIOS,
  keepAwake,
  onFullscreenChange,
} from "../game/phoneScreen";

/**
 * The phone as a game controller: full screen, awake, and hard to leave by accident.
 *
 * - `inGame` (lobby, waiting, the game itself):
 *     · any tap puts the page back to full screen if it left it (Android): a fast
 *       tap in «Перетягни канат» can no longer hit the browser's bars or gestures;
 *     · the screen stays on;
 *     · the back button / back swipe stays in the game (a short note says so);
 *     · reloading or closing the tab asks first (where the browser shows it).
 * - `showButton`: a «На весь екран» button while not full screen. On the iPhone,
 *   where Safari can't go full screen, it explains the Home Screen icon instead.
 */
export default function PhoneScreenGuard({ inGame = false, showButton = false }) {
  const [full, setFull] = useState(() => isFullscreen() || isInstalledApp());
  const [help, setHelp] = useState(false);
  const [note, setNote] = useState("");
  const noteTimer = useRef(null);
  const ios = isIOS();
  const can = canFullscreen();

  useEffect(() => onFullscreenChange(() => setFull(isFullscreen() || isInstalledApp())), []);

  // back to full screen on the next tap (only a tap may ask for it)
  useEffect(() => {
    if (!inGame || !can || isInstalledApp()) return undefined;
    const again = () => {
      if (!isFullscreen()) enterFullscreen();
    };
    document.addEventListener("pointerup", again, true);
    document.addEventListener("touchend", again, true);
    return () => {
      document.removeEventListener("pointerup", again, true);
      document.removeEventListener("touchend", again, true);
    };
  }, [inGame, can]);

  // the iPhone: never stay in the page's own full screen (taps land off target there,
  // see canFullscreen), and after the keyboard closes put the page back in place,
  // or Safari can leave it shifted and the taps miss the buttons by that much
  useEffect(() => {
    if (!ios) return undefined;
    if (isFullscreen()) exitFullscreen();
    const vv = window.visualViewport;
    const settle = () => {
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return; // the keyboard is still up
      if (window.scrollX || window.scrollY || (vv && vv.offsetTop)) window.scrollTo(0, 0);
    };
    const later = () => setTimeout(settle, 120);
    document.addEventListener("focusout", later, true);
    vv?.addEventListener("resize", later);
    vv?.addEventListener("scroll", later);
    window.addEventListener("orientationchange", later);
    return () => {
      document.removeEventListener("focusout", later, true);
      vv?.removeEventListener("resize", later);
      vv?.removeEventListener("scroll", later);
      window.removeEventListener("orientationchange", later);
    };
  }, [ios]);

  // the controller is made for an upright phone: held sideways, it asks to be turned back
  const [sideways, setSideways] = useState(false);
  useEffect(() => {
    if (!inGame) return setSideways(false);
    const check = () => {
      // the device's own orientation, not the viewport's: an open keyboard also makes it wide
      const landscape = window.screen?.orientation?.type
        ? window.screen.orientation.type.startsWith("landscape")
        : Math.abs(window.orientation || 0) === 90;
      setSideways(landscape && window.innerWidth > window.innerHeight && window.innerHeight < 500);
    };
    check();
    window.addEventListener("resize", check);
    window.addEventListener("orientationchange", check);
    return () => {
      window.removeEventListener("resize", check);
      window.removeEventListener("orientationchange", check);
    };
  }, [inGame]);

  // the screen stays on
  useEffect(() => (inGame ? keepAwake() : undefined), [inGame]);

  // back gesture / back button: stay in the game
  useEffect(() => {
    if (!inGame) return undefined;
    const say = (text) => {
      setNote(text);
      clearTimeout(noteTimer.current);
      noteTimer.current = setTimeout(() => setNote(""), 2600);
    };
    try {
      if (!window.history.state?.qgGuard) window.history.pushState({ ...(window.history.state || {}), qgGuard: 1 }, "");
    } catch {
      /* history unavailable */
    }
    const onPop = () => {
      try {
        window.history.pushState({ ...(window.history.state || {}), qgGuard: 1 }, "");
      } catch {
        /* history unavailable */
      }
      say("Ти в грі! «Назад» тут не спрацює 🙂");
    };
    const onLeave = (e) => {
      e.preventDefault();
      e.returnValue = "";
      return "";
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onLeave);
      clearTimeout(noteTimer.current);
      // the game is over: drop the extra history entry quietly
      try {
        if (window.history.state?.qgGuard) window.history.back();
      } catch {
        /* history unavailable */
      }
    };
  }, [inGame]);

  const offer = showButton && !full && (can || ios);

  return (
    <>
      {offer && (
        <button
          type="button"
          className="psg-btn"
          onClick={() => (can ? enterFullscreen() : setHelp(true))}
          aria-label="На весь екран"
        >
          <span className="psg-icon" aria-hidden="true" />
          <span className="psg-label">На весь екран</span>
        </button>
      )}
      {sideways && (
        <div className="psg-rotate" role="alert">
          <span aria-hidden="true">📱</span>
          <b>Поверни телефон вертикально</b>
        </div>
      )}
      {help && (
        <div className="psg-sheet" role="dialog" aria-modal="true" onClick={() => setHelp(false)}>
          <div className="psg-card" onClick={(e) => e.stopPropagation()}>
            <b>Гра на весь екран на iPhone</b>
            <ol>
              <li>
                Натисни <span className="psg-key">⬆️ Поділитися</span> у Safari.
              </li>
              <li>
                Обери <span className="psg-key">На початковий екран</span>, потім <span className="psg-key">Додати</span>.
              </li>
              <li>Заходь у гру з цієї іконки: без адресного рядка, без зуму і без випадкових вкладок.</li>
            </ol>
            <button type="button" className="psg-ok" onClick={() => setHelp(false)}>
              Зрозуміло
            </button>
          </div>
        </div>
      )}
      {note && <div className="psg-note">{note}</div>}
    </>
  );
}
