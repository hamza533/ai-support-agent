// Records the demo story against a running app with the real model, as full-resolution frames
// (Chrome screencast) plus markers; scripts/record-demo.sh turns them into an MP4 and the README GIF.
// With a narration from scripts/voiceover.mjs (artifacts/voiceover), each step is held until its line has finished and
// the line start times are written to narration.json for the mix.
// Run inside the toolbox: ./scripts/dev.sh scripts/record-demo.sh   (needs `make dev` and a Gemini key)
import fs from 'node:fs';
import path from 'node:path';

const pw = await import(process.env.PW_CORE);
const { chromium } = pw.default ?? pw;

const appUrl = (process.env.APP_URL ?? 'http://host.docker.internal:5080').replace(/\/$/, '');
const outDir = process.env.OUT_DIR ?? 'artifacts/video';
const shotsDir = process.env.SHOTS_DIR ?? 'showcase/screenshots';
const staffEmail = process.env.RECORDING_STAFF_EMAIL;
const staffPassword = process.env.RECORDING_STAFF_PASSWORD;
if (!staffEmail || !staffPassword) throw new Error('Set RECORDING_STAFF_EMAIL / RECORDING_STAFF_PASSWORD (.env) for the staff part.');

const W = 1440, H = 900;
const framesDir = path.join(outDir, 'frames');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });
fs.rmSync(shotsDir, { recursive: true, force: true });
fs.mkdirSync(shotsDir, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.setDefaultTimeout(90_000);

// ---- frame capture -------------------------------------------------------------------------------
const frames = [];
const markers = {};
const waits = []; // [start, end] epoch seconds of model waits: compressed in the edit, flagged on screen
const skips = []; // [start, end] epoch seconds while a screenshot is taken (overlays hidden): cut from the video

// Video time. Screenshot moments are cut; model waits longer than MAX_WAIT play back compressed to MAX_WAIT (the
// on-screen badge says so). Judged over a whole span, so a frame's playback time is right wherever it starts.
const MAX_WAIT = 1.6;
const spanList = () => [
  ...skips.map(([a, b]) => ({ a, b, f: 0 })),
  ...waits.filter(([a, b]) => b - a > MAX_WAIT).map(([a, b]) => ({ a, b, f: MAX_WAIT / (b - a) })),
];
function playback(from, to) {
  const spans = spanList();
  const factorAt = t => spans.find(x => t >= x.a && t < x.b)?.f ?? 1; // cuts are listed first, so they win over waits
  const points = [from, to, ...spans.flatMap(x => [x.a, x.b]).filter(x => x > from && x < to)].sort((x, y) => x - y);
  let d = 0;
  for (let i = 0; i < points.length - 1; i++) d += (points[i + 1] - points[i]) * factorAt((points[i] + points[i + 1]) / 2);
  return d;
}

// Narration (optional): durations per line id; each step lasts at least its line + a breath in VIDEO time.
const voDir = process.env.VO_DIR ?? 'artifacts/voiceover';
const voPath = path.join(voDir, 'durations.json');
const narrationDurations = fs.existsSync(voPath) ? JSON.parse(fs.readFileSync(voPath, 'utf8')) : null;
const narration = []; // { id, t } – t is the epoch second the line starts
const BREATH = 0.6;
if (narrationDurations) console.log(`[narration] ${Object.keys(narrationDurations).length} lines from ${voPath}`);
const cdp = await context.newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  const file = path.join(framesDir, `f${String(frames.length).padStart(6, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  frames.push({ file: path.basename(file), t: metadata.timestamp });
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
const mark = name => { markers[name] = Date.now() / 1000; console.log(`[mark] ${name}`); };
const pause = ms => page.waitForTimeout(ms);

// ---- overlays (CSSOM only: the app's CSP blocks inline style attributes) ---------------------------
async function caption(step, text) {
  await page.evaluate(([step, text]) => {
    let el = document.getElementById('__cap');
    if (!el) {
      el = document.createElement('div');
      el.id = '__cap';
      Object.assign(el.style, {
        position: 'fixed', left: '24px', bottom: '24px', zIndex: '2147483646', maxWidth: '600px',
        background: 'rgba(15,23,42,.93)', color: '#fff', fontWeight: '600', fontSize: '19px', lineHeight: '1.4',
        fontFamily: getComputedStyle(document.body).fontFamily, padding: '12px 18px', borderRadius: '12px',
        boxShadow: '0 10px 30px rgba(0,0,0,.25)', transition: 'opacity .25s',
      });
      document.body.appendChild(el);
    }
    el.replaceChildren();
    const badge = document.createElement('span');
    badge.textContent = step;
    Object.assign(badge.style, { display: 'inline-block', background: '#3b5bfd', borderRadius: '8px', padding: '1px 9px', marginRight: '10px', fontSize: '15px' });
    el.append(badge, document.createTextNode(text));
    el.style.opacity = '1';
  }, [step, text]);
}

async function fullCard(lines, ms, closeMark) {
  await page.evaluate(lines => {
    document.getElementById('__card')?.remove();
    const card = document.createElement('div');
    card.id = '__card';
    Object.assign(card.style, {
      position: 'fixed', inset: '0', zIndex: '2147483647', display: 'flex', flexDirection: 'column', justifyContent: 'center',
      padding: '0 120px', background: 'linear-gradient(135deg,#0f172a 0%,#1e2a5a 100%)', color: '#fff',
      fontFamily: getComputedStyle(document.body).fontFamily,
    });
    for (const [kind, text] of lines) {
      const el = document.createElement('div');
      el.textContent = text;
      const styles = {
        logo: { fontWeight: '700', fontSize: '22px', lineHeight: '1', color: '#8ea2ff', letterSpacing: '.08em', textTransform: 'uppercase', marginBottom: '28px' },
        title: { fontWeight: '700', fontSize: '54px', lineHeight: '1.15', marginBottom: '22px', maxWidth: '1100px' },
        sub: { fontWeight: '400', fontSize: '26px', lineHeight: '1.45', color: '#cbd5e1', maxWidth: '1050px', marginBottom: '10px' },
        stat: { fontWeight: '600', fontSize: '26px', lineHeight: '1.6', color: '#e2e8f0' },
        foot: { fontWeight: '500', fontSize: '22px', lineHeight: '1', color: '#8ea2ff', marginTop: '36px' },
      }[kind];
      Object.assign(el.style, styles);
      card.appendChild(el);
    }
    document.body.appendChild(card);
  }, lines);
  await pause(ms);
  if (closeMark) mark(closeMark); // stamped before removal: nothing after it belongs in the video
  await page.evaluate(() => document.getElementById('__card')?.remove());
}

async function cursorTo(locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) return;
  await page.evaluate(([x, y]) => {
    let c = document.getElementById('__cursor');
    if (!c) {
      c = document.createElement('div');
      c.id = '__cursor';
      Object.assign(c.style, {
        position: 'fixed', left: `${innerWidth / 2}px`, top: `${innerHeight / 2}px`, width: '26px', height: '26px', margin: '-13px 0 0 -13px',
        borderRadius: '50%', background: 'rgba(59,91,253,.35)', border: '2px solid #3b5bfd', zIndex: '2147483647',
        pointerEvents: 'none', transition: 'left .55s ease, top .55s ease, transform .15s',
      });
      document.body.appendChild(c);
    }
    requestAnimationFrame(() => { c.style.left = `${x}px`; c.style.top = `${y}px`; });
  }, [box.x + box.width / 2, box.y + box.height / 2]);
  await pause(650);
}

async function click(locator) {
  await cursorTo(locator);
  await page.evaluate(() => { const c = document.getElementById('__cursor'); if (c) { c.style.transform = 'scale(.7)'; setTimeout(() => { c.style.transform = 'scale(1)'; }, 160); } });
  await locator.click();
}

// Model waits are sped up in the video; a badge says so while they're on screen.
async function waiting(work) {
  await page.evaluate(() => {
    const b = document.createElement('div');
    b.id = '__wait';
    b.textContent = '⏩ model working · sped up';
    Object.assign(b.style, {
      position: 'fixed', right: '24px', top: '100px', zIndex: '2147483646', background: 'rgba(15,23,42,.85)', color: '#fff',
      fontWeight: '500', fontSize: '14px', lineHeight: '1', fontFamily: getComputedStyle(document.body).fontFamily, padding: '8px 12px', borderRadius: '999px',
    });
    document.body.appendChild(b);
  });
  const start = Date.now() / 1000;
  try {
    await work();
  } finally {
    waits.push([start, Date.now() / 1000]);
    await page.evaluate(() => document.getElementById('__wait')?.remove()).catch(() => {});
  }
}

// Full-resolution PNG of the viewport without captions, pointer or badges (for showcase/screenshots).
async function shot(name) {
  const start = Date.now() / 1000;
  await page.evaluate(() => {
    for (const id of ['__cap', '__cursor', '__wait']) { const el = document.getElementById(id); if (el) el.style.visibility = 'hidden'; }
    if (document.activeElement instanceof HTMLHeadingElement) document.activeElement.blur(); // Blazor focuses the h1 after navigation
  });
  await page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
  await page.evaluate(() => { for (const id of ['__cap', '__cursor', '__wait']) { const el = document.getElementById(id); if (el) el.style.visibility = 'visible'; } });
  skips.push([start, Date.now() / 1000 + 0.05]);
  console.log(`[shot] ${name}`);
}

// Starts a narrated step: holds the previous step until its line has finished, then shows the caption.
async function step(id, number, text) {
  await holdNarration();
  await caption(number, text);
  narration.push({ id, t: Date.now() / 1000 });
}

async function holdNarration() {
  const prev = narration.at(-1);
  const length = prev && narrationDurations?.[prev.id];
  if (!length) return;
  const missing = length + BREATH - playback(prev.t, Date.now() / 1000);
  if (missing > 0) await pause(Math.ceil(missing * 1000));
}

// ---- chat helpers --------------------------------------------------------------------------------
const counts = () => page.evaluate(() => ({
  messages: document.querySelectorAll('[data-testid=assistant-message]').length,
  cards: document.querySelectorAll('[data-testid=approval-card]').length,
  done: document.querySelectorAll('[data-testid=action-completed]').length,
}));

async function waitTurn(before) {
  await page.waitForFunction(before => {
    if (document.querySelector('[data-testid=chat-error]')) return true;
    if (document.querySelector('.bubble.typing')) return false;
    const input = document.querySelector('[data-testid=chat-input]');
    const msgs = document.querySelectorAll('[data-testid=assistant-message]').length;
    const cards = document.querySelectorAll('[data-testid=approval-card]').length;
    const pending = [...document.querySelectorAll('[data-testid=approval-confirm]')].some(b => !b.disabled);
    return (input && !input.disabled && msgs > before.messages) || (cards > before.cards && pending);
  }, before, { polling: 250 });
  if (await page.locator('[data-testid=chat-error]').count()) {
    throw new Error('Chat error: ' + await page.locator('[data-testid=chat-error]').last().innerText());
  }
  await pause(900); // let the last tokens and cards settle on screen
}

async function say(text) {
  const before = await counts();
  const input = page.getByTestId('chat-input');
  await click(input);
  await input.pressSequentially(text, { delay: 28 });
  await pause(300);
  await click(page.getByTestId('chat-send'));
  await waiting(() => waitTurn(before));
}

async function confirmPendingCard(cardShot) {
  const confirm = page.getByTestId('approval-confirm').last();
  if (!(await confirm.isVisible()) || await confirm.isDisabled()) return false;
  const before = await counts();
  if (cardShot) await shot(cardShot);
  await pause(1800); // give viewers time to read the card
  await click(confirm);
  await waiting(async () => {
    await page.waitForFunction(n => document.querySelectorAll('[data-testid=action-completed]').length > n, before.done, { polling: 250 });
    await page.waitForFunction(() => { const i = document.querySelector('[data-testid=chat-input]'); return i && !i.disabled && !document.querySelector('.bubble.typing'); }, null, { polling: 250 });
  });
  await pause(1200);
  return true;
}

const lastAssistantText = async () => (await page.getByTestId('assistant-message').last().innerText()).toLowerCase();

// ---- the story -----------------------------------------------------------------------------------
const summary = JSON.parse(fs.readFileSync('eval/results.json', 'utf8')).summary;
const pct = v => `${Math.round(v * 100)}%`;

await page.goto(appUrl);
await page.getByTestId('open-chat').waitFor();
mark('start');
narration.push({ id: 'intro', t: Date.now() / 1000 });
await fullCard([
  ['logo', 'Brightline · AI support agent for .NET'],
  ['title', 'Answers from your documents. Acts through your existing APIs.'],
  ['sub', 'A customer asks about returns, verifies an order and returns faulty headphones –'],
  ['sub', 'the agent cites its sources and asks before changing anything.'],
], Math.max(4500, ((narrationDurations?.intro ?? 0) + BREATH) * 1000));

await step('s01', '1', 'Help centre with an AI assistant');
await pause(700);
await shot('01-help-center');
await pause(800);
for (let i = 0; i < 5 && !(await page.getByTestId('chat-input').isVisible()); i++) {
  await click(page.getByTestId('open-chat'));
  await pause(800);
}
mark('chat');

await step('s02', '2', 'Answers only from the help-centre documents, with citations');
await say('How long do I have to return headphones?');
await shot('02-cited-policy-answer');
await pause(2500);

await step('s03', '3', 'Verifies the customer through the existing Orders API');
await say('The left ear on my Aurora headphones keeps cutting out. Order BL-10482, email maya.t@example.com');
await page.getByTestId('verified-chip').waitFor();
await shot('03-verified-and-eligible');
await pause(2500);

await step('s04', '4', 'Checks eligibility, then asks before changing anything');
if (!(await page.getByTestId('approval-confirm').last().isVisible().catch(() => false))) {
  await say('Yes, please start the return.');
}
if (!(await confirmPendingCard('04-confirmation-card'))) throw new Error('No return confirmation card appeared.');
await step('s05', '5', 'Return created in the legacy system – idempotent, re-checked on the server');
await shot('05-return-created');
await pause(2500);

// The customer asks for the ticket outright, so the story doesn't depend on whether the model offers one.
await step('s06', '6', 'Opens a support ticket for the defect – again only after Confirm');
await say((await lastAssistantText()).includes('ticket')
  ? 'Yes, please open a ticket for the defect too.'
  : 'Please also open a support ticket for the defect.');
if (!(await confirmPendingCard())) throw new Error('No ticket confirmation card appeared.');
await shot('06-ticket-created');
await pause(2000);
mark('chat-end');

await step('s07', '7', 'Staff console: every conversation, tool call and approval');
await page.goto(`${appUrl}/admin/tickets`);
await page.getByLabel('Email').waitFor();
await click(page.getByLabel('Email'));
await page.getByLabel('Email').pressSequentially(staffEmail, { delay: 20 });
await click(page.getByLabel('Password'));
await page.getByLabel('Password').fill(staffPassword);
await click(page.getByRole('button', { name: 'Sign in' }));
await page.getByTestId('ticket-table').waitFor();
await caption('7', 'Staff console: tickets the agent created, with priority and order');
await shot('07-staff-tickets');
await pause(3000);

const view = page.getByTestId('ticket-table').getByRole('link', { name: 'View' }).first();
const href = await view.getAttribute('href');
await cursorTo(view);
await page.goto(`${appUrl}${href}`);
await page.locator('.tid-agent-trace').waitFor();
await step('s08', '8', 'Full transcript and agent trace: tools, approvals, tokens');
await pause(800);
await shot('08-conversation-transcript');
await pause(1200);
for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 260); await pause(500); }
await shot('09-agent-trace-approvals');
await pause(2000);

await step('s09', '9', 'Overview: conversations, resolution, approvals and cost');
await page.goto(`${appUrl}/admin`);
await page.getByTestId('stats').waitFor();
await pause(800);
await shot('10-admin-overview');
await pause(2200);

await step('s10', '10', 'Help-centre documents: upload, durable indexing jobs, re-index');
await page.goto(`${appUrl}/admin/documents`);
await page.getByTestId('document-table').waitFor();
await pause(800);
await shot('11-documents');
await pause(2200);
await holdNarration();
mark('staff-end');

narration.push({ id: 'outro', t: Date.now() / 1000 });
await fullCard([
  ['logo', 'Measured with make eval (Microsoft.Extensions.AI.Evaluation)'],
  ['title', 'Safe by construction, measured on every change'],
  ['stat', `Groundedness ${summary.avgGroundedness.toFixed(2)} / 5 · citation validity ${pct(summary.citationValidity)} · "I don't know" ${pct(summary.iDontKnowAccuracy)}`],
  ['stat', `Agent scenarios ${summary.scenarios} · verification ${pct(summary.verificationEnforcement)} · approvals ${pct(summary.approvalBeforeWrites)}`],
  ['stat', `${summary.leaks} cross-customer leaks · ${summary.duplicates} duplicate writes · .NET 10 · Agent Framework · pgvector`],
  ['foot', 'github.com/hamza533/ai-support-agent'],
], Math.max(6000, ((narrationDurations?.outro ?? 0) + BREATH + 0.4) * 1000), 'end');

await cdp.send('Page.stopScreencast');
await browser.close();
fs.writeFileSync(path.join(outDir, 'frames.json'), JSON.stringify({ frames, markers, waits, skips }, null, 1));

const videoTime = t => playback(frames[0].t, t);
fs.writeFileSync(path.join(outDir, 'narration.json'),
  JSON.stringify(narration.map(n => ({ id: n.id, at: Math.round(videoTime(n.t) * 1000) / 1000 })), null, 1));

// ffmpeg concat list: each frame is shown until the next one arrived (the screencast only sends changes).
// Frames after the end card closes are dropped; the last kept frame (the static end card) stays until it closes.
const kept = frames.filter(f => f.t < markers.end);
const lines = [];
kept.forEach((f, i) => {
  const next = kept[i + 1]?.t ?? markers.end;
  lines.push(`file 'frames/${f.file}'`, `duration ${Math.max(0.001, playback(f.t, next)).toFixed(4)}`);
});
lines.push(`file 'frames/${kept.at(-1).file}'`);
fs.writeFileSync(path.join(outDir, 'concat.txt'), lines.join('\n') + '\n');

// README GIF = the customer chat part (from opening the chat to the last confirmation).
fs.writeFileSync(path.join(outDir, 'gif.env'),
  `GIF_START=${videoTime(markers.chat).toFixed(2)}\nGIF_DURATION=${(videoTime(markers['chat-end']) - videoTime(markers.chat)).toFixed(2)}\n`);
console.log(`Captured ${frames.length} frames: ${(markers.end - frames[0].t).toFixed(1)} s recorded, ${videoTime(markers.end).toFixed(1)} s in the video.`);
