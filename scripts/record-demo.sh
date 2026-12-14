#!/usr/bin/env bash
# Records the demo story against a running app (make dev, or APP_URL for a deployed one) with the real model and
# writes the showcase folder:
#   showcase/brightline-demo.mp4   – the showcase video
#   showcase/demo.gif              – the chat part, used at the top of the README
#   showcase/screenshots/*.png     – full-resolution screenshots taken during the same run
# Raw frames and the frame list stay in artifacts/video (git-ignored).
# Narration: run `node scripts/voiceover.mjs` first (Gemini TTS -> artifacts/voiceover); the recorder then paces each
# step to its line and this script mixes the voice in. Without it the video is silent.
# Run inside the toolbox: ./scripts/dev.sh scripts/record-demo.sh
# Needs RECORDING_STAFF_EMAIL / RECORDING_STAFF_PASSWORD in .env (create with: docker compose run --rm
# -e ADMIN_PASSWORD=... web --create-admin <email>).
set -euo pipefail
cd "$(dirname "$0")/.."

PW=tests/Brightline.E2ETests/bin/Release/net10.0/.playwright
[ -d "$PW" ] || dotnet build tests/Brightline.E2ETests -c Release
if [ -f .env ]; then
  export RECORDING_STAFF_EMAIL="${RECORDING_STAFF_EMAIL:-$(grep -E '^RECORDING_STAFF_EMAIL=' .env | cut -d= -f2-)}"
  export RECORDING_STAFF_PASSWORD="${RECORDING_STAFF_PASSWORD:-$(grep -E '^RECORDING_STAFF_PASSWORD=' .env | cut -d= -f2-)}"
fi
export PW_CORE="$PWD/$PW/package/index.mjs" OUT_DIR=artifacts/video SHOTS_DIR=showcase/screenshots VO_DIR=artifacts/voiceover
NODE="$PW/node/linux-x64/node"
VIDEO=showcase/brightline-demo.mp4
GIF=showcase/demo.gif

# Chromium's system libraries (as in `make e2e`) and ffmpeg for encoding – skipped when already installed.
ldconfig -p | grep -q libglib-2.0 || "$PW/node/linux-x64/node" "$PW/package/cli.js" install --with-deps chromium >/dev/null
command -v ffmpeg >/dev/null || { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg >/dev/null; }

"$NODE" scripts/record-demo.mjs

SILENT="$OUT_DIR/silent.mp4"
ffmpeg -loglevel error -y -f concat -safe 0 -i "$OUT_DIR/concat.txt" \
  -vf "fps=30,format=yuv420p" -c:v libx264 -crf 18 -preset medium -movflags +faststart "$SILENT"

if [ -f "$VO_DIR/durations.json" ] && [ -s "$OUT_DIR/narration.json" ]; then
  # One input per narration line, delayed to where its step starts in the video, mixed and loudness-normalised.
  "$NODE" -e '
    const fs = require("fs"), vo = process.env.VO_DIR;
    const lines = JSON.parse(fs.readFileSync(process.env.OUT_DIR + "/narration.json", "utf8"))
      .filter(l => fs.existsSync(vo + "/" + l.id + ".wav"));
    const args = lines.flatMap(l => ["-i", vo + "/" + l.id + ".wav"]);
    const parts = lines.map((l, i) => "[" + (i + 1) + ":a]aresample=48000,adelay=delays=" + Math.round((l.at + 0.25) * 1000) + ":all=1[a" + i + "]");
    const mix = lines.map((_, i) => "[a" + i + "]").join("") + "amix=inputs=" + lines.length + ":normalize=0:duration=longest,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,apad[vo]";
    fs.writeFileSync(process.env.OUT_DIR + "/mix.args", [...args, "-filter_complex", parts.concat(mix).join(";")].join("\n") + "\n");
  '
  mapfile -t MIX < "$OUT_DIR/mix.args"
  ffmpeg -loglevel error -y -i "$SILENT" "${MIX[@]}" -map 0:v -map "[vo]" -c:v copy -c:a aac -b:a 160k -shortest -movflags +faststart "$VIDEO"
else
  cp "$SILENT" "$VIDEO"
fi

# shellcheck disable=SC1091
. "$OUT_DIR/gif.env"
ffmpeg -loglevel error -y -ss "$GIF_START" -t "$GIF_DURATION" -i "$SILENT" \
  -vf "setpts=PTS/1.5,fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  "$GIF"

ls -lh "$VIDEO" "$GIF" showcase/screenshots
