// Generates the demo narration with Gemini text-to-speech as ONE take (consistent voice, one request from the small
// free-tier TTS quota), then cuts it into one WAV per line at the longest pauses.
//   node scripts/voiceover.mjs            -> artifacts/voiceover/<id>.wav, take.wav, durations.json
//   VO_REUSE=1 node scripts/voiceover.mjs -> re-split the saved take, no request
// Reads the key from GEMINI_API_KEY or Ai__Gemini__ApiKey in .env. Only the script text is sent to Google.
// scripts/record-demo.mjs then holds each step until its line has finished, and record-demo.sh mixes the lines in.
import fs from 'node:fs';
import path from 'node:path';

const script = JSON.parse(fs.readFileSync('showcase/voiceover/script.json', 'utf8'));
const outDir = process.env.VO_DIR ?? 'artifacts/voiceover';
const lines = script.lines;
fs.mkdirSync(outDir, { recursive: true });

const WIN_S = 0.02;          // analysis window
const SILENCE_DB = -42;      // quieter than this counts as silence
const MIN_GAP_S = 0.4;       // candidate pauses
const PAD_START_S = 0.06, PAD_END_S = 0.15;

function apiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  const env = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
  const m = /^Ai__Gemini__ApiKey=(.+)$/m.exec(env);
  if (!m) throw new Error('Set GEMINI_API_KEY or Ai__Gemini__ApiKey in .env');
  return m[1].trim();
}

function readWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  let off = 12, rate = 24000;
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') rate = buf.readUInt32LE(off + 12);
    if (id === 'data') return { pcm: buf.subarray(off + 8, off + 8 + size), rate };
    off += 8 + size + (size % 2);
  }
  throw new Error('WAV without data chunk');
}

function writeWav(file, samples, rate) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(s, i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

const takePath = path.join(outDir, 'take.wav');
let pcm, rate;
if (process.env.VO_REUSE && fs.existsSync(takePath)) {
  ({ pcm, rate } = readWav(fs.readFileSync(takePath)));
} else {
  const prompt = `${script.style}\n\nRead the following ${lines.length} lines in order. ` +
    'After each line, stay completely silent for two full seconds before the next one.\n\n' +
    lines.map(l => l.text).join('\n\n');
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${script.model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey() },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: script.voice } } } },
    }),
  });
  if (!r.ok) throw new Error(`TTS failed: ${r.status} ${(await r.text()).slice(0, 300)}`);
  const part = (await r.json()).candidates[0].content.parts[0].inlineData;
  const bytes = Buffer.from(part.data, 'base64');
  const wav = readWav(bytes);
  ({ pcm, rate } = wav ?? { pcm: bytes, rate: Number(/rate=(\d+)/.exec(part.mimeType)?.[1] ?? 24000) });
}

const n = Math.floor(pcm.length / 2);
const samples = Array.from({ length: n }, (_, i) => pcm.readInt16LE(i * 2));
writeWav(takePath, samples, rate);

// Loudness per window, then silent runs long enough to be a pause between lines.
const win = Math.round(WIN_S * rate);
const loud = [];
for (let i = 0; i < n; i += win) {
  let sum = 0, c = 0;
  for (let j = i; j < Math.min(n, i + win); j++) { sum += samples[j] * samples[j]; c++; }
  loud.push(20 * Math.log10((Math.sqrt(sum / Math.max(1, c)) || 1) / 32768));
}
const runs = [];
let start = null;
[...loud, 0].forEach((db, i) => {
  if (db < SILENCE_DB && start === null) start = i;
  else if (db >= SILENCE_DB && start !== null) { runs.push([start, i]); start = null; }
});
const need = lines.length - 1;
let cands = runs.filter(([a, b]) => (b - a) * WIN_S >= MIN_GAP_S && a > 0 && b < loud.length);
// Pauses between lines are the longest; keep those plus two spares so a comma pause can't be chosen.
cands = cands.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0])).slice(0, need + 2).sort((x, y) => x[0] - y[0]);
if (cands.length < need) throw new Error(`found ${cands.length} pauses, need ${need}; take saved for inspection`);

// Choose the pauses whose segments best fit each line's expected length (speech shared out by characters).
const cut = cands.map(([a, b]) => Math.floor((a + b) / 2) * win / rate);
const gapLen = cands.map(([a, b]) => (b - a) * WIN_S);
const chars = lines.map(l => l.text.length), total = n / rate;
const expected = chars.map(c => total * c / chars.reduce((s, x) => s + x, 0));
const best = Array.from({ length: need }, () => cut.map(() => Infinity));
const back = Array.from({ length: need }, () => cut.map(() => -1));
cut.forEach((t, j) => { best[0][j] = ((t - expected[0]) / expected[0]) ** 2 - 0.2 * gapLen[j]; });
for (let k = 1; k < need; k++) {
  for (let j = 0; j < cut.length; j++) {
    for (let i = 0; i < j; i++) {
      if (best[k - 1][i] === Infinity) continue;
      const cost = best[k - 1][i] + ((cut[j] - cut[i] - expected[k]) / expected[k]) ** 2 - 0.2 * gapLen[j];
      if (cost < best[k][j]) { best[k][j] = cost; back[k][j] = i; }
    }
  }
}
let last = 0, lastCost = Infinity;
cut.forEach((t, j) => {
  const c = best[need - 1][j] + ((total - t - expected.at(-1)) / expected.at(-1)) ** 2;
  if (c < lastCost) { lastCost = c; last = j; }
});
const chosen = [last];
for (let k = need - 1; k > 0; k--) chosen.push(back[k][chosen.at(-1)]);
chosen.reverse();

const bounds = [0, ...chosen.map(j => Math.round(cut[j] * rate)), n];
const durations = {};
lines.forEach((line, i) => {
  let seg = samples.slice(bounds[i], bounds[i + 1]);
  const first = seg.findIndex(s => Math.abs(s) > 600);
  const lastLoud = seg.length - 1 - [...seg].reverse().findIndex(s => Math.abs(s) > 600);
  if (first >= 0) seg = seg.slice(Math.max(0, first - Math.round(PAD_START_S * rate)), lastLoud + Math.round(PAD_END_S * rate));
  writeWav(path.join(outDir, `${line.id}.wav`), seg, rate);
  durations[line.id] = Math.round(seg.length / rate * 1000) / 1000;
  console.log(line.id.padEnd(6), `${durations[line.id].toFixed(2)}s`, line.text.slice(0, 60));
});
fs.writeFileSync(path.join(outDir, 'durations.json'), JSON.stringify(durations, null, 1));
console.log(`take ${total.toFixed(1)}s · model ${script.model} · voice ${script.voice}`);
