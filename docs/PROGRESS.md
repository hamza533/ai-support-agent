# PROGRESS – handoff log

## Status
- **Current milestone:** M9 – Final check
- **Done:** M0 foundation; M1 legacy Orders API + typed client; M2 app DB (EF migrations incl. pgvector/tsvector), Identity (admin/staff, optional Entra ID), Data Protection keys in DB, Postgres job queue + worker + retention purge, health/ready, rate limiting, security headers/CSP, OpenTelemetry; M3 AI provider switch (Gemini compat / Azure OpenAI / OpenAI) + knowledge base (PDF/DOCX/MD parsing, chunking, pgvector + FTS hybrid search with RRF, atomic re-index, durable ingestion jobs, 10 synthetic help-centre docs); M4 Agent Framework agent with 7 tools, server-side verification, approval-gated writes with server-built confirmation cards, idempotency keys, injection-safe prompt, citation binding; M5 customer Help Center + streaming chat (citations, verified chip, order card, confirmation cards, What I did, ticket offer, order-system-down state, cold-start message) with bUnit tests; M6 admin console (overview stats + chart, conversations with transcript/citations/agent trace/tokens/cost, tickets with drawer, documents + live ingestion jobs with retry, settings with admin-only save and locked approvals, staff users, Test as customer); M7 eval harness (40+8 questions with AI.Evaluation quality evaluators, 25 agent scenarios with DB + legacy-state assertions, performance metrics, results.md/json writer); M8 Playwright E2E (chat → verify → return with confirmation → staff sees ticket, real browser), demo mode (cap, nightly reset, read-only staff), render.yaml + Render/Neon guide, Azure Bicep (validated: build + lint), CI (e2e, images + Trivy, Bicep), disabled-by-default deploy workflow, README; M9 independent code review with fixes and regression tests (128 tests + E2E green)
- **In progress:** live demo on Render + Neon (repo is on GitHub, CI green; waiting for the Neon/Render accounts)
- **Next:** deploy the demo (Render + Neon, needs the user's accounts) and add the link + demo staff login to the README.

| # | Milestone | Status |
|---|---|---|
| M0 | Solution foundation | ✅ done |
| M1 | Legacy Orders API | ✅ done |
| M2 | Data, auth, foundation services | ✅ done |
| M3 | AI provider + knowledge base | ✅ done |
| M4 | Agent + tools | ✅ done |
| M5 | Customer chat UI | ✅ done |
| M6 | Admin console | ✅ done |
| M7 | Evaluation | ✅ done – live run 2026-11-29 (Flash-Lite, free tier): groundedness 4.90, 25/25 scenarios, 100% verification/approvals, 0 leaks/duplicates |
| M8 | End-to-end + demo + production profile | ✅ done |
| M9 | Final check | ✅ done (independent review + live-eval fixes; 138 tests + E2E green; fresh clone verified) |

## Acceptance checklist (SPEC section 9)
- [x] `make setup && make dev` starts app, legacy API, Postgres and Aspire Dashboard; `make seed` loads documents and legacy data. *(Gemini key needed for live answers.)*
- [x] Policy questions answered with valid citations; unanswerable → "I don't know" + ticket offer. *Live eval: citation validity 100%, "I don't know" 100%, ticket offered 100%.*
- [x] Order tools refuse without verification; with order number + email, status / order list / eligibility are correct against the legacy API (unit + integration tests).
- [x] `create_return_request` / `create_support_ticket` show a confirmation card and run only after Confirm; Cancel cancels; retries don't duplicate (unit, integration, bUnit, E2E).
- [x] Legacy API reached only through the typed client over HTTP; architecture tests fail if the app references the legacy project or its connection string.
- [x] Legacy API stopped → retries, circuit breaker, "can't reach the order system" + ticket offer (resilience unit tests + agent tests + scenario S21).
- [x] Admin console shows conversations with tool calls, approvals and token usage; ingestion jobs visible and durable across restarts (Postgres jobs table, lease recovery test).
- [x] Traces (agent steps, tool calls, LLM calls) exported via OTLP to the Aspire Dashboard (`Experimental.Microsoft.Agents.AI*`, `Microsoft.Extensions.AI*`, `Brightline.*` sources).
- [x] `make eval` reproduces README numbers with 100% verification, 100% approvals, 0 leaks, 0 duplicates (`eval/results.md`, 2026-11-29, 25/25 scenarios).
- [x] `Ai:Provider` switch between `gemini-openai-compat` and `azure-openai` needs no code change (configuration test).
- [x] Production readiness: EF migrations · Data Protection keys in DB · rate limiting · `/health` + `/ready` · security headers/CSP · Key Vault in production (Bicep) · optional Entra ID · Playwright E2E · Dependabot, CodeQL, Trivy · Bicep validated in CI with a disabled deploy workflow · README production section with 1k/10k cost estimate.
- [~] UI matches `docs/ui/`: built from `docs/ui/STITCH_PROMPT.md` (all 7 screens, same story data) with NeoUI.Blazor; exported Stitch images not available to compare.
- [x] MCP: only `neon` (read-only) in `.mcp.json`, added at the deploy step.
- [x] `AGENTS.md` Gotchas cover verification, approvals, legacy boundary, Gemini compat + provider switch, pgvector dimension, WebSockets/sticky sessions, Data Protection keys, Render cold starts.

## Done checklist (CONVENTIONS section 8)
- [x] Every SPEC acceptance criterion passes (UI compared against the Stitch brief, not exported images – see `[~]` above).
- [x] Production readiness (CONVENTIONS 10): met or covered; `deploy/azure/` Bicep validates (build + lint) in CI.
- [x] Handoff: `AGENTS.md`, `CLAUDE.md` (`@AGENTS.md`), Makefile targets, up-to-date PROGRESS; fresh clone `make setup && make check` green (verified in the toolbox container).
- [x] `docker compose up` works on a clean machine (verified with a fresh volume).
- [x] Evaluation numbers in README (from `eval/results.md`).
- [ ] CI green – needs a GitHub remote (workflows are in place).
- [x] Showcase folder `showcase/`: 98 s narrated demo video (Gemini TTS voiceover, Mixkit music bed), README GIF and 11 full-resolution screenshots, recorded in one run with the real model by `scripts/record-demo.sh`.
- [ ] Live demo deployed – user creates Neon + Render (guide: docs/deploy-render-neon.md).
- [ ] Upwork case study – eval numbers are ready.

## What the user does
1. ~~Gemini key + `make eval`~~ – done 2026-11-27. Re-run `make eval` after prompt or model changes and commit `eval/results.*`.
2. Push to GitHub (enables CI, CodeQL, Dependabot).
3. Create Neon databases + Render services (docs/deploy-render-neon.md); add the demo link and demo staff credentials to the README.
4. ~~Record the demo GIF and video~~ – done 2026-11-28 (`scripts/record-demo.sh`; re-record against the live demo if wanted).
5. Optional: export the Stitch screens into `docs/ui/` for a pixel comparison; optional Entra ID app registration.

## Blockers / open questions
- **UI designs:** the Stitch project (stitch.google.com/projects/1080427977122841862) could not be read automatically
  (screens render in a cross-origin frame). TODO: export each screen as PNG (+HTML) into `docs/ui/`
  (`01-help-center.png` … `07-settings.png`, chat states `02a`–`02d`). Until then the UI follows
  `docs/ui/STITCH_PROMPT.md` with NeoUI defaults.
- **Gemini API key** needed for live chat and for `make eval` numbers (`Ai__Gemini__ApiKey` in `.env`). All automated tests run without it. Without a key the app starts, indexes documents for keyword search only, and the chat explains that the assistant isn't configured.
- **Gemini free-tier quota:** `gemini-3.6-flash` allows 20 requests/day per project and `gemini-3.5-flash-lite` 500/day (checked 2026-11-27). Defaults are Flash-Lite (`gemini-3.5-flash-lite` agent, `gemini-3.1-flash-lite` judge); a full eval uses most of a day's agent quota, so run it at most once a day on the free tier. A public demo on the free tier can still run out on a busy day. Enabling billing on the AI Studio project (Tier 1) lifts it; a full eval run is roughly 1.5–2M tokens (see current Flash pricing).
- **No git remote yet:** milestones are merged locally with `--no-ff`. Add a GitHub remote to get CI, CodeQL and Dependabot running.
- **Local toolchain:** the .NET SDK and `make` are not installed on the dev machine; everything runs in the
  `docker/dev.Dockerfile` toolbox via `scripts/dev.ps1` / `scripts/dev.sh` (see "How to verify").

## How to verify
With a local .NET 10 SDK + make:
```
make setup && make check
```
Without them (Docker only):
```
./scripts/dev.ps1 make setup check      # PowerShell
./scripts/dev.sh make setup check       # bash
```
Stack: `make dev` → app http://localhost:5080/health, legacy API http://localhost:5081/health, Aspire Dashboard http://localhost:18888, Postgres on host port 55432.

Legacy API by hand (with `make dev` running):
```
curl -X POST localhost:5081/api/verifications -H "X-Api-Key: dev-legacy-api-key-change-me" -H "Content-Type: application/json" -d '{"orderNumber":"BL-10482","email":"maya.t@example.com"}'
```
→ `{"customerId":1,"firstName":"Maya"}`. OpenAPI UI: http://localhost:5081/scalar. Integration tests need Docker (Testcontainers).

Expected: build succeeds with 0 warnings, `dotnet format --verify-no-changes` clean, all tests pass.

## Session log
- 2026-11-26 – Claude Code – plan, architecture.md, package/licence research, M0 scaffold.
- 2026-11-26 – Claude Code – M1: legacy Orders & Returns API (EF migrations, deterministic seed, API key, OpenAPI/Scalar, idempotent returns, reset) and typed client with standard resilience; Testcontainers integration tests.
- 2026-11-26 – Claude Code – M2: app schema + migrations, Identity/Entra, Data Protection, job queue (SKIP LOCKED, backoff, dead-letter, lease recovery), retention, health/ready, rate limiting, CSP, OTel; integration tests.
- 2026-11-27 – Claude Code – M3: Brightline.Ai provider registration (config switch test), Brightline.Knowledge ingestion + hybrid search, sample help-centre docs, shared test fakes.
- 2026-11-27 – Claude Code – M4: agent + tools (Brightline.Agent), ChatService streaming/approvals, conversation audit store; unit + integration tests with scripted model and fake legacy API.
- 2026-11-27 – Claude Code – M5: Help Center home/articles, ChatPanel (streaming, citations, approvals, errors), safe Markdown, keyword-only indexing without a key, bUnit tests; verified in the browser against docker compose.
- 2026-11-27 – Claude Code – M6: admin console pages (AdminService read models), role checks (staff read, admin change), integration tests for every page; verified in the browser.
- 2026-11-27 – Claude Code – M7: tests/Brightline.Eval harness (quality evaluators, 25 scenarios, metrics, report), eval/README.md; flaky-test fixes (DB timeouts, ranking tie). Real numbers pending a Gemini key.
- 2026-11-27 – Claude Code – M8: E2E (Playwright, scripted model, screenshots), demo mode services, render.yaml + docs/deploy-render-neon.md, deploy/azure Bicep + CI validation, deploy workflow, README; fixed admin transcript HTML rendering and empty usage messages.
- 2026-11-27 – Claude Code – M9: independent security/correctness review; fixed parallel-call approvals, outage cards, citation stability, line-keyed idempotency + legacy row lock, job-queue poison/lease/fencing, verification oracle, ticket order ownership, link allow-list, admin hardening; regression tests; fresh-clone `make setup && make check` verified.
- 2026-11-27 – Claude Code – First live eval: fixed Gemini 3 tool calls (thought signatures echoed back via GeminiThoughtSignaturePolicy, DECISIONS 54) and the retired default chat model (now gemini-3.6-flash); 133 tests green. Full eval blocked by the free-tier daily quota.
- 2026-11-27 – Claude Code – Full live eval on Flash-Lite: fixed judge options Gemini rejects (seed, frequency_penalty), ticket idempotency keyed on category + verified order (S19 duplicate), seeded BL-10600/BL-10611 in the real legacy seed (S12/S25), AggregateException → "assistant unavailable"; defaults moved to Flash-Lite; README Results filled in; 138 tests green.
- 2026-11-27 – Claude Code – S07 prompt fix (eligibility checked on its own and stated before the return card) and smooth throttle with queue time excluded from eval TTFT; 141 tests green. Third eval run hit the 500/day Flash-Lite quota at S13 (not published): S01–S13 all passed incl. S07, quality 4.90/4.62/4.80, TTFT p50 2.2 s / p95 3.7 s. Committed results stay from run 2 until a full re-run.
- 2026-11-28 – Claude Code – Repo published (github.com/hamza533/ai-support-agent), CI green after fixing a test-order dependency and a bad trivy-action pin. Demo GIF + 105 s video recorded with the real model (scripts/record-demo.sh: Chrome screencast frames, model waits compressed and marked on screen); recorded with gemini-3.1-flash-lite because 3.5-flash-lite's daily quota was spent. Fixed long source titles overflowing the chat panel.
- 2026-11-29 – Claude Code – Full eval re-run (after the S07 prompt fix and throttle change): groundedness 4.90 / relevance 4.53 / completeness 4.75, citation validity 100%, "I don't know" 100%, 25/25 scenarios, 100% verification and approvals, 0 leaks/duplicates, TTFT p50 2.4 s / p95 9.6 s. Earlier attempts were discarded: a Docker network outage (run 4) and a run that hung while the machine slept (run 5).
- 2026-12-10 – Claude Code – Showcase folder: `showcase/` holds the final video (74 s), GIF and 11 screenshots from one real-model run (recorder now also saves screenshots and visits overview + documents); old `docs/images` / `docs/media` removed, E2E screenshots go to `artifacts/`. Fixed the edit cutting pauses after screenshots (playback time now judged over each frame's whole span).
- 2026-12-15 – Claude Code – Demo video narrated with Gemini TTS (gemini-3.1-flash-tts-preview, voice Sulafat, same as the other showcase projects): scripts/voiceover.mjs makes one take split per line; the recorder holds each step until its line ends and record-demo.sh mixes the voice in (98 s, -17 LUFS). Ticket step no longer depends on the model offering one; end card held for the full outro.
- 2026-12-14 – Claude Code – Background music under the narration: "Digital Clouds" (Alejandro Magaña, Mixkit Stock Music Free License, same licence as the other showcase projects; source in showcase/audio/ATTRIBUTION.md), ducked with a sidechain compressor. Fixed measured gains (voice -16 LUFS, music -30 LUFS in pauses) replace the dynamic loudnorm; MIX_ONLY=1 remixes the last recording.

## Open items and known limits

Moved out of the public README and case study on 2026-12-19, so those stay focused on what the project does and has proven. Keep this list current; it is for development, not for readers of the README.

### From README: Limitations & next steps

- Microsoft Teams and other channels (the agent and tools are channel-independent; next step).
- Uploads are stored in Postgres for the demo (10 MB limit); the production profile provisions Blob Storage for them.
- A Blazor circuit that is lost (e.g. a server restart) starts a new chat; the transcript is kept for staff.
- Single company per deployment (not multi-tenant). Refunds stay in the legacy system's own process.
- UI follows the Stitch design brief (`docs/ui/STITCH_PROMPT.md`); exported Stitch screens can be added to `docs/ui/`.

### From README: Demo and hosting

There is no public deployment yet: the demo video below shows the full story with the real model, and [Quick start](#quick-start) runs it locally.

The planned demo runs on Render (two Docker services) + Neon in demo mode: 40 conversations per day, per-IP rate limits,
nightly reset of order data, and a read-only staff account. Setup guide: [docs/deploy-render-neon.md](docs/deploy-render-neon.md).
_Link and demo staff credentials are added here after deployment (see docs/PROGRESS.md)._

### From docs/case-study.md: Limits and next steps

Not deployed publicly yet; one company per deployment; the chat is web-only (the agent is channel-independent, so Microsoft Teams is the next step).
