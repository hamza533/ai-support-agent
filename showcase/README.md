# Showcase

Final screenshots and the demo video of the Brightline AI support agent, recorded in one run against the app with the
real model (`gemini-3.5-flash-lite`) and synthetic data only.

## Demo video

**[brightline-demo.mp4](brightline-demo.mp4)** · 98 s · 1440×900 · narration + music

A customer asks about returns, verifies an order and returns faulty headphones; the agent cites the help-centre
articles, checks eligibility and asks before changing anything. Then the staff console: tickets, the full transcript
with the agent trace, the overview and the documents. Waits for the model are sped up and marked on screen.
The voiceover is Gemini text-to-speech (`gemini-3.1-flash-tts-preview`, voice Sulafat) reading
[`voiceover/script.json`](voiceover/script.json); each step on screen is held until its line has finished.
Music: "Digital Clouds" by Alejandro Magaña (Mixkit Stock Music Free License, see [`audio/ATTRIBUTION.md`](audio/ATTRIBUTION.md)),
ducked under the voice (narration about −16 LUFS, music about −30 LUFS in the pauses).

![Chat part of the demo](demo.gif)

## Screenshots

| | |
|---|---|
| ![Help centre](screenshots/01-help-center.png)<br>**1 · Help centre** with the assistant | ![Cited policy answer](screenshots/02-cited-policy-answer.png)<br>**2 · Policy answer** from the help-centre documents, with numbered citations and sources |
| ![Verified and eligible](screenshots/03-verified-and-eligible.png)<br>**3 · Verification** by order number + email through the existing Orders API, then eligibility | ![Confirmation card](screenshots/04-confirmation-card.png)<br>**4 · Confirmation card** built by the server – nothing changes until the customer confirms |
| ![Return created](screenshots/05-return-created.png)<br>**5 · Return created** in the legacy system (idempotent, re-checked on the server) | ![Ticket created](screenshots/06-ticket-created.png)<br>**6 · Support ticket** for the defect, again only after Confirm |
| ![Staff tickets](screenshots/07-staff-tickets.png)<br>**7 · Staff console:** tickets the agent created | ![Conversation transcript](screenshots/08-conversation-transcript.png)<br>**8 · Conversation** transcript with citations |
| ![Agent trace](screenshots/09-agent-trace-approvals.png)<br>**9 · Agent trace:** every tool call, its arguments (masked), result and approval | ![Admin overview](screenshots/10-admin-overview.png)<br>**10 · Overview:** conversations, tickets, first-response time, recent agent actions |
| ![Documents](screenshots/11-documents.png)<br>**11 · Documents:** help-centre sources and durable indexing jobs | |

## How it was made

`node scripts/voiceover.mjs` generates the narration (one Gemini TTS take, split per line, into `artifacts/voiceover`).
Then `scripts/record-demo.sh` (run in the dev toolbox: `./scripts/dev.sh scripts/record-demo.sh`) drives Chromium through
the story against a running instance (`make dev`, or `APP_URL` for a deployed one), captures full-resolution frames and
screenshots, paces each step to its narration line, mixes the voice and music in (`MIX_ONLY=1` remixes without recording again), and writes everything in this folder. Re-run it after UI or prompt changes; the end card reads the latest
`eval/results.json`.
