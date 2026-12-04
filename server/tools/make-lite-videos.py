"""
Light copies of every video for weak TVs (Android TV boxes, old Smart TVs).

    python server/tools/make-lite-videos.py          # make what is missing or out of date
    python server/tools/make-lite-videos.py --force  # remake all

The game's clips are 1080p H.264 High@5.0 at up to 9 Mbit/s; cheap TV decoders
refuse them (Chrome: PIPELINE_ERROR_DECODE). Each client/public/assets/**/*.mp4
gets a copy at media-lite/assets/<same path>: at most 1280x720, H.264 Main@3.1,
~2.5 Mbit/s cap, fast start; the sound is copied as it is (already leveled).
The server sends these to devices in the "lite" video mode (cookie qg_video=lite,
see server/server.js and client/src/game/deviceMode.js). A copy is remade when
its source is newer. media-lite/ is not in git — run this after adding videos.
Needs ffmpeg on PATH.
"""
import os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
SRC = os.path.join(REPO, "client", "public", "assets")
DST = os.path.join(REPO, "media-lite", "assets")
FORCE = "--force" in sys.argv

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def todo():
    for root, _, files in os.walk(SRC):
        for f in files:
            if not f.lower().endswith(".mp4"):
                continue
            src = os.path.join(root, f)
            rel = os.path.relpath(src, SRC).replace("\\", "/")
            dst = os.path.join(DST, rel)
            if not FORCE and os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
                continue
            yield rel, src, dst


def work(job):
    rel, src, dst = job
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".tmp.mp4"
    cmd = [
        "ffmpeg", "-v", "error", "-y", "-i", src,
        "-map", "0:v:0", "-map", "0:a:0?",
        "-vf", "scale=w=1280:h=720:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v", "libx264", "-profile:v", "main", "-level", "3.1", "-preset", "slow", "-crf", "23",
        "-maxrate", "2500k", "-bufsize", "5000k", "-pix_fmt", "yuv420p", "-refs", "3",
        "-c:a", "copy", "-movflags", "+faststart", tmp,
    ]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        if os.path.exists(tmp):
            os.remove(tmp)
        return f"FAIL {rel}: {r.stderr.strip()[-300:]}"
    os.replace(tmp, dst)
    return f"ok   {rel}  {os.path.getsize(src) // 1024} KB -> {os.path.getsize(dst) // 1024} KB"


if __name__ == "__main__":
    jobs = list(todo())
    print(f"{len(jobs)} video(s) to make")
    with ThreadPoolExecutor(max_workers=max(1, (os.cpu_count() or 4) // 4)) as ex:
        for line in ex.map(work, jobs):
            print(line, flush=True)
