"""
Put a generated clip into the game as an announcement of round N.

    python server/tools/add-round-clip.py 8 design/video-tests/round-8-ninja.mp4

Upscales to 1920x1080, holds the last pose for 0.6 s, fades in and out, saves it as
the next free number in client/public/assets/rounds/announce/round-N/, levels the
sound, makes the light copy for weak TVs and puts the clip next in the rotation.
Existing clips are never overwritten. Needs ffmpeg / ffprobe on PATH.
"""
import importlib.util, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
STATE = os.path.join(REPO, "server", "data", "round-announce.json")
FPS = 24


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), os.path.join(HERE, name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", path],
                       capture_output=True, text=True, check=True)
    d = json.loads(r.stdout)
    video = next(s for s in d["streams"] if s["codec_type"] == "video")
    return video["width"], video["height"], float(d["format"]["duration"]), any(s["codec_type"] == "audio" for s in d["streams"])


def main():
    if len(sys.argv) != 3 or not re.fullmatch(r"[1-9]", sys.argv[1]):
        sys.exit(__doc__)
    rnd, src = sys.argv[1], sys.argv[2]
    _, _, dur, sound = probe(src)
    if not sound:
        sys.exit("The clip has no sound track")

    folder = os.path.join(REPO, "client", "public", "assets", "rounds", "announce", f"round-{rnd}")
    os.makedirs(folder, exist_ok=True)
    number = max([int(m[1]) for f in os.listdir(folder) if (m := re.match(r"(\d+)", f))], default=0) + 1
    rel = f"rounds/announce/round-{rnd}/{number}.mp4"
    dst = os.path.join(folder, f"{number}.mp4")

    frames = int(dur * FPS) + 15
    video = (
        "[0:v]scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos+accurate_rnd,crop=1920:1080,"
        f"hqdn3d=1.5:1.5:3:3,cas=0.45,fps={FPS},tpad=stop_mode=clone:stop_duration=2,trim=end_frame={frames},"
        f"fade=t=in:s=0:n=8,fade=t=out:s={frames - 11}:n=10,format=yuv420p[v]"
    )
    audio = f"[0:a]afade=t=in:d=0.1,afade=t=out:st={dur - 0.4:.2f}:d=0.4,apad[a]"
    tmp = os.path.join(REPO, "design", f"round-{rnd}.tmp.mp4")
    try:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-filter_complex", f"{video};{audio}", "-map", "[v]", "-map", "[a]",
                        "-t", str(frames / FPS), "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-maxrate", "6M", "-bufsize", "12M",
                        "-profile:v", "high", "-level", "4.1", "-g", "48", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                        "-map_metadata", "-1", "-movflags", "+faststart", tmp], check=True)
        w, h, out, ok = probe(tmp)
        assert (w, h) == (1920, 1080) and ok and abs(out - frames / FPS) < 0.2, (w, h, out, ok)
        os.replace(tmp, dst)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)

    level, lite = load("normalize-media"), load("make-lite-videos")
    print(level.work((rel, level.measure(dst)[1])))
    print(lite.work((rel, dst, os.path.join(lite.DST, rel + ".webm"))))

    # the game plays the file after the one named here
    before = sorted((f for f in os.listdir(folder) if f != f"{number}.mp4" and f.endswith(".mp4")),
                    key=lambda f: [int(x) for x in re.findall(r"\d+", f[:-4])])
    if before:
        with open(STATE, encoding="utf-8") as f:
            state = json.load(f)
        state[rnd] = before[-1]
        with open(STATE, "w", encoding="utf-8", newline="\n") as f:
            f.write(json.dumps(state, indent=2) + "\n")
    print("added:", rel)


if __name__ == "__main__":
    main()
