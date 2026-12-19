# Case study: Brightline AI Support Agent

**An AI support agent added to an existing .NET system: it answers from the help centre with citations and changes data only through the system's current API, after the customer confirms.**

Designed and built by Hamza Alam Khan · [README](../README.md) · [Evaluation](../eval/results.md) · [Decisions](DECISIONS.md)

## The problem

Companies running customer service on an existing .NET stack want AI support, but they can't rewrite their order system, can't move customer data out of their Azure tenant, and can't let a model change orders on its own.

## What I built

A Blazor chat and admin console on ASP.NET Core with a Microsoft Agent Framework agent. It has 7 typed tools that call a separate "legacy" Orders & Returns API, and cited RAG over the help centre. Customers verify with order number and email; every return or ticket is shown as a confirmation card and nothing happens until they click Confirm. Staff see each conversation with the full agent trace, masked personal data, tokens and cost.

## Key decisions

- **The model never holds the customer's identity.** Tools are bound to one conversation and take no customer id; verification lives on the server, so a forged id in the model's arguments is ignored.
- **Approval is enforced in code.** Writes use Agent Framework's approval-required functions plus a server-built confirmation card, not a prompt instruction.
- **Idempotency keys built from the conversation and the business action**, so retries, double clicks and model repeats never create two returns.
- **The legacy API is treated as a real external system**: a typed HttpClient with retries, timeouts and a circuit breaker; when it's down, the agent offers a ticket instead of failing.
- **One SDK for every model provider**: Gemini for $0 development, Azure OpenAI with managed identity in production, switched by configuration.

## Challenges

- **Gemini 3 tool calls failed in the first live evaluation.** Fixed with a pipeline policy that echoes the model's thought signatures back on each turn.
- **Provider quotas and retired models** (404s and 503s): added a client-side request throttle and a default model that stays available, so the agent degrades gracefully instead of failing.
- **Crashed ingestion jobs duplicating chunks**: chunk ids are now a hash of source, version and position, so a re-run overwrites instead of duplicating.

## Results

From `make eval` (40 questions, 25 agent scenarios, 2026-11-29):

- Groundedness 4.90/5, relevance 4.53, completeness 4.75
- 100% citation validity; 8/8 unanswerable questions answered with "I don't know" and a ticket offer
- 25/25 agent scenarios; 0 cross-customer leaks; 0 duplicate writes; approval before every write
- About $0.007 per conversation at Azure OpenAI list prices
- 100+ unit, integration (Testcontainers) and component tests, plus a Playwright end-to-end test

## Stack

.NET 10, ASP.NET Core, Blazor, Microsoft Agent Framework, Microsoft.Extensions.AI, EF Core, PostgreSQL with pgvector, OpenTelemetry, xUnit, Playwright, Azure Container Apps, Key Vault and Application Insights (Bicep).

## How it's delivered

Ships as Docker containers with a GitHub Actions CI/CD pipeline. The Azure profile (Bicep) runs on Container Apps with Key Vault, Application Insights and Azure OpenAI through managed identity, so customer data stays in the company's own Azure tenant. The agent is channel-independent, so the same agent can serve other channels such as Microsoft Teams.
