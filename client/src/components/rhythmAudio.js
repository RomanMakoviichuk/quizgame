/**
 * «Повтори ритм»: the snare drum and the count-in click, made in the browser
 * with Web Audio (no sound files, nothing to license). The TV schedules the
 * rhythm on the audio clock (exact timing); the phone plays one hit per tap.
 *
 * iOS and Chrome keep an AudioContext silent until a tap or click on the page:
 * the phone's first tap on the drum unlocks it; the TV has been clicked
 * before the game starts. When the context still is not running, the TV falls
 * back to a rendered WAV of the same sounds played through <audio> elements.
 */

let ctx = null;
let noise = null;

export function audioCtx() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try {
      ctx = new AC({ latencyHint: "interactive" });
    } catch {
      ctx = null;
    }
  }
  return ctx;
}

/** Resume the context (call it from a tap or click). Resolves to whether it runs. */
export async function unlockAudio() {
  const ac = audioCtx();
  if (!ac) return false;
  if (ac.state !== "running") {
    try {
      await ac.resume();
    } catch {
      /* not allowed yet */
    }
  }
  return ac.state === "running";
}

function noiseBuffer(ac) {
  if (noise && noise.sampleRate === ac.sampleRate) return noise;
  const len = Math.floor(ac.sampleRate * 0.4);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noise = buf;
  return buf;
}

/** One snare hit at `when` (seconds on the context's clock). */
export function snareAt(ac, when, { velocity = 1, out = null } = {}) {
  const dest = out || ac.destination;
  const t = Math.max(when, ac.currentTime);
  // the snares: bright noise, a fast decay
  const n = ac.createBufferSource();
  n.buffer = noiseBuffer(ac);
  const hp = ac.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 1200;
  const bp = ac.createBiquadFilter();
  bp.type = "peaking";
  bp.frequency.value = 4200;
  bp.gain.value = 6;
  const ng = ac.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(0.8 * velocity, t + 0.002);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  n.connect(hp).connect(bp).connect(ng).connect(dest);
  n.start(t);
  n.stop(t + 0.25);
  // the drum's body: a short low tone
  const o = ac.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(230, t);
  o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
  const og = ac.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.7 * velocity, t + 0.002);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(og).connect(dest);
  o.start(t);
  o.stop(t + 0.15);
}

/** A stick click (the count-in): short and high. */
export function clickAt(ac, when, { accent = false, out = null } = {}) {
  const dest = out || ac.destination;
  const t = Math.max(when, ac.currentTime);
  const o = ac.createOscillator();
  o.type = "square";
  o.frequency.value = accent ? 1900 : 1400;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.25, t + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.06);
}

// ------------------------------------------------------------ the <audio> fallback

const urls = {};

function wavUrl(buffer) {
  const ch = buffer.getChannelData(0);
  const rate = buffer.sampleRate;
  const bytes = new ArrayBuffer(44 + ch.length * 2);
  const v = new DataView(bytes);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + ch.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, ch.length * 2, true);
  for (let i = 0; i < ch.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, ch[i])) * 0x7fff, true);
  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

/** Render the snare and the click once into WAV files (an OfflineAudioContext needs no tap). */
export async function fallbackUrls() {
  if (urls.snare) return urls;
  const OAC = typeof window !== "undefined" && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!OAC) return urls;
  try {
    const render = async (fn) => {
      const off = new OAC(1, 22050 * 0.3, 22050);
      fn(off);
      return wavUrl(await off.startRendering());
    };
    urls.snare = await render((off) => snareAt(off, 0));
    urls.click = await render((off) => clickAt(off, 0));
  } catch {
    /* no fallback */
  }
  return urls;
}

export function playUrl(url, volume = 1) {
  if (!url) return;
  try {
    const a = new Audio(url);
    a.volume = volume;
    a.play().catch(() => {});
  } catch {
    /* no audio */
  }
}
