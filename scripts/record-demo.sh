#!/usr/bin/env bash
# Records the demo story against a running app (make dev, or APP_URL for a deployed one) with the real model and
# writes the showcase folder:
#   showcase/brightline-demo.mp4   – the showcase video (narration + music)
#   showcase/demo.gif              – the chat part, used at the top of the README
#   showcase/screenshots/*.png     – full-resolution screenshots taken during the same run
# Raw frames and the frame list stay in artifacts/video (git-ignored).
# Narration: run `node scripts/voiceover.mjs` first (Gemini TTS -> artifacts/voiceover); the recorder then paces each
# step to its line. Music: showcase/audio/digital-clouds.mp3 (Mixkit, see ATTRIBUTION.md), ducked under the voice.
# MIX_ONLY=1 rebuilds the soundtrack from the last recording (artifacts/video) without recording again.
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
SILENT="$OUT_DIR/silent.mp4"
MUSIC="${MUSIC:-showcase/audio/digital-clouds.mp3}"
VOICE_LUFS="${VOICE_LUFS:--16}"  # narration level
MUSIC_LUFS="${MUSIC_LUFS:--30}"  # music bed level in the pauses; ducked further while the narrator speaks

# Chromium's system libraries (as in `make e2e`) and ffmpeg for encoding – skipped when already installed.
ldconfig -p | grep -q libglib-2.0 || "$PW/node/linux-x64/node" "$PW/package/cli.js" install --with-deps chromium >/dev/null
command -v ffmpeg >/dev/null || { apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg >/dev/null; }

if [ "${MIX_ONLY:-}" != 1 ]; then
  "$NODE" scripts/record-demo.mjs
  ffmpeg -loglevel error -y -f concat -safe 0 -i "$OUT_DIR/concat.txt" \
    -vf "fps=30,format=yuv420p" -c:v libx264 -crf 18 -preset medium -movflags +faststart "$SILENT"
fi
[ -f "$SILENT" ] || { echo "No recording in $OUT_DIR – run without MIX_ONLY first." >&2; exit 1; }
DURATION=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SILENT")
# Fixed gains from measured loudness (a single-pass loudnorm is dynamic and would lift the music in the pauses).
lufs() { ffmpeg -hide_banner -nostats -i "$1" -af ebur128=framelog=quiet -f null - 2>&1 | awk '/^ *I:/ {print $2; exit}'; }
VOICE_GAIN=0; MUSIC_GAIN=0
[ -f "$VO_DIR/take.wav" ] && VOICE_GAIN=$(awk -v t="$VOICE_LUFS" -v m="$(lufs "$VO_DIR/take.wav")" 'BEGIN { printf "%.2f", t - m }')
[ -f "$MUSIC" ] && MUSIC_GAIN=$(awk -v t="$MUSIC_LUFS" -v m="$(lufs "$MUSIC")" 'BEGIN { printf "%.2f", t - m }')
echo "voice gain ${VOICE_GAIN} dB, music gain ${MUSIC_GAIN} dB"

# Soundtrack: narration lines at their step start times, music under them (ducked while the narrator speaks, faded in
# and out), the sum loudness-normalised. Inputs and the filter graph are written by node to keep the quoting sane.
DURATION="$DURATION" MUSIC="$MUSIC" MUSIC_GAIN="$MUSIC_GAIN" VOICE_GAIN="$VOICE_GAIN" "$NODE" -e '
  const fs = require("fs"), vo = process.env.VO_DIR, out = process.env.OUT_DIR;
  const dur = Number(process.env.DURATION), music = process.env.MUSIC;
  const musicGain = process.env.MUSIC_GAIN + "dB", voiceGain = process.env.VOICE_GAIN + "dB";
  const finish = ",alimiter=limit=0.89:level=disabled,aresample=48000[aout]"; // peaks under -1 dBFS, no level changes
  const narration = fs.existsSync(out + "/narration.json") && fs.existsSync(vo + "/durations.json")
    ? JSON.parse(fs.readFileSync(out + "/narration.json", "utf8")).filter(l => fs.existsSync(vo + "/" + l.id + ".wav"))
    : [];
  const hasMusic = fs.existsSync(music);
  const args = [], graph = [];
  narration.forEach((l, i) => {
    args.push("-i", vo + "/" + l.id + ".wav");
    graph.push("[" + (i + 1) + ":a]aresample=48000,aformat=channel_layouts=stereo,adelay=delays=" + Math.round((l.at + 0.25) * 1000) + ":all=1[v" + i + "]");
  });
  const m = narration.length + 1;
  if (hasMusic) args.push("-stream_loop", "-1", "-i", music);
  const end = "atrim=0:" + dur.toFixed(3) + ",afade=t=out:st=" + Math.max(0, dur - 3).toFixed(3) + ":d=3";
  const music0 = "[" + m + ":a]aresample=48000,aformat=channel_layouts=stereo,volume=" + musicGain + ",afade=t=in:d=1.5";
  if (narration.length) {
    graph.push(narration.map((_, i) => "[v" + i + "]").join("") + "amix=inputs=" + narration.length + ":normalize=0:duration=longest,volume=" + voiceGain + ",apad,atrim=0:" + dur.toFixed(3) + "[voice]");
    if (hasMusic) {
      graph.push("[voice]asplit=2[say][key]");
      graph.push(music0 + "[bed]");
      graph.push("[bed][key]sidechaincompress=threshold=0.015:ratio=6:attack=15:release=450:makeup=1[ducked]");
      graph.push("[say][ducked]amix=inputs=2:normalize=0:duration=first," + end + finish);
    } else {
      graph.push("[voice]" + end + finish);
    }
  } else if (hasMusic) {
    graph.push(music0 + "," + end + finish);
  }
  fs.writeFileSync(out + "/mix.args", graph.length ? [...args, "-filter_complex", graph.join(";")].join("\n") + "\n" : "");
'
if [ -s "$OUT_DIR/mix.args" ]; then
  mapfile -t MIX < "$OUT_DIR/mix.args"
  ffmpeg -loglevel error -y -i "$SILENT" "${MIX[@]}" -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 192k -movflags +faststart "$VIDEO"
else
  cp "$SILENT" "$VIDEO"
fi

if [ "${MIX_ONLY:-}" != 1 ]; then
  # shellcheck disable=SC1091
  . "$OUT_DIR/gif.env"
  ffmpeg -loglevel error -y -ss "$GIF_START" -t "$GIF_DURATION" -i "$SILENT" \
    -vf "setpts=PTS/1.5,fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
    "$GIF"
fi

ls -lh "$VIDEO" "$GIF" showcase/screenshots
