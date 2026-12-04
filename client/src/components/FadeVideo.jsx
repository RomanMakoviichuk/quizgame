import { forwardRef, useState } from "react";
import "./FadeVideo.css";
import { isLiteVideo } from "../game/deviceMode";

// Weak TVs (lite video mode) decode one video at a time: the endless decorative
// loops become still pictures there, so the clip on top of them always gets the decoder.
const LITE_STILLS = {
  "/assets/game/background.mp4": "/assets/game/background-still.jpg",
};

/**
 * A <video> that never shows a stale picture: every new `src` gets a fresh
 * element (keyed by src), hidden until it really plays, then faded in over
 * black. Without this, swapping `src` keeps the last frame of the old clip on
 * screen until the new one has loaded — the "old scene, then the new one" glitch.
 * All other props go to the <video> as usual.
 */
const FadeVideo = forwardRef(function FadeVideo({ src, className = "", onPlaying, ...rest }, ref) {
  const [readySrc, setReadySrc] = useState(null);
  const still = isLiteVideo() && LITE_STILLS[src];
  if (still) {
    return <img src={still} alt="" className={`${className} fade-video fade-video-on`} aria-hidden draggable={false} />;
  }
  const ready = !!src && readySrc === src;
  return (
    <video
      key={src || "none"}
      ref={ref}
      src={src}
      className={`${className} fade-video ${ready ? "fade-video-on" : "fade-video-wait"}`}
      onPlaying={(e) => {
        setReadySrc(src);
        onPlaying?.(e);
      }}
      {...rest}
    />
  );
});

export default FadeVideo;
