# CreatorKit — Personal AI Business Manager for Content Creators

CreatorKit is an editorial-grade business workspace built for independent Instagram content creators who need reliable help managing inbound sponsorship inquiries, commercial negotiations, deliverable checklists, payment tracking, and brand relationships without sacrificing human control or exposing confidential pricing.

---

## The Problem It Solves

Independent creators handle sponsorship offers, usage-rights requests, barter pitches, deadlines, and invoices inside casual Instagram DMs. Manually negotiating every DM wastes hours and risks underpricing paid usage/exclusivity, missing contractual deadlines, or losing track of unpaid balances — yet blind full-automation chatbots can easily agree to unfavorable terms or leak minimum rates.

CreatorKit combines **deterministic financial guardrails** with a **bounded hybrid AI assistant**: it handles repetitive qualification and negotiation drafting, while locking every consequential commercial decision behind single-use human approvals.

---

## Core Features

| Workspace | Capabilities | Source |
| --- | --- | --- |
| **Today** | Daily business journal, agreed/received/outstanding balance snapshot, global AI pause/resume toggle, prioritized *On your desk* list, and weekly agenda | [`OverviewView.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/OverviewView.tsx) |
| **Inbox & Approval Centre** | Brand correspondence workspace, editable drafts, confidential minimum isolation, suitability fit panel, manual inquiry entry, brief/email import, and unified Approval Queue | [`InboxView.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/InboxView.tsx), [`ApprovalCentreModal.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/ApprovalCentreModal.tsx) |
| **Deals & Dossiers** | Separate **Negotiation** (`Lead -> Qualifying -> Quoted -> Negotiating -> Agreed -> Declined`), **Delivery**, and **Payment** lifecycles with explicit transition guards | [`PipelineView.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/PipelineView.tsx), [`DealDetailView.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/DealDetailView.tsx) |
| **Calendar & Contextual Checklists** | Monthly grid & mobile agenda synced from confirmed deal terms and idempotent checklists (never inventing missing dates) | [`CalendarView.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/CalendarView.tsx) |
| **Payments Ledger** | Creator-recorded deposits, partial/final settlements, duplicate payment prevention, inline entry corrections, overdue alerts, and approval-gated follow-up drafts | [`PaymentsView.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/PaymentsView.tsx) |
| **Rate Card Studio** | Deliverable & percentage/fixed add-on rates (INR default, configurable currencies), plus a stripped public card API (`/api/rate-card/public`) | [`RateCardView.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/RateCardView.tsx) |
| **Brand Relationships** | Collaboration history memory surfacing past agreed rates, deliverables, settlement history, and notes | [`BrandsView.tsx`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/components/BrandsView.tsx) |

---

## Architecture & Agentic Workflow

```mermaid
flowchart LR
  UI["Creator Web Studio (Next.js App Router)"]
  IG["Meta Instagram Webhook (/api/webhooks/instagram)"]
  TG["Telegram Callback Webhook (/api/webhooks/telegram)"]

  Auth["Session & Ownership Guard (auth.ts / session.ts)"]
  Workflow["Workflow Orchestrator (workflow.ts)"]
  Agent["Bounded Hybrid Agent (agent.ts)"]
  Tools["Read-Only Allowlisted Tools (agentTools.ts)"]
  Pricing["Deterministic Pricing (pricing.ts)"]
  Policy["Deterministic Guardrails (policy.ts)"]
  Suitability["Opportunity Fit Engine (suitability.ts)"]
  Jobs["Durable Studio Jobs (jobs.ts)"]
  DB["Dual SQL Adapter: PostgreSQL (pg) / SQLite WAL (dbClient.ts + db.ts)"]

  UI --> Auth --> Workflow
  IG --> Workflow
  TG --> Auth --> Workflow
  Workflow --> Agent
  Agent --> Tools --> DB
  Agent --> Pricing
  Agent --> Suitability
  Agent --> Policy
  Workflow --> DB
  Jobs --> DB
```

### How the Hybrid Agent Works ([`agent.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/agent.ts))

1. Untrusted brand DM text is wrapped in `<untrusted_brand_message>` delimiters and screened for prompt injection.
2. When `GEMINI_API_KEY` is configured and daily usage (`ai_usage_logs`) is under limit (`200/day`), Gemini runs a bounded read-only tool-calling loop (`MAX_TOOL_ROUNDS = 4`, `12s` timeout) using [`agentTools.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/agentTools.ts), then outputs structured JSON. When `GEMINI_API_KEY` is absent or requests time out, the deterministic fallback engine takes over seamlessly without dropping business state.
3. [`pricing.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/pricing.ts) computes target and minimum package totals in deterministic integer units. Private floor rates are withheld from LLM tool outputs (`evaluate_offer_against_rate_card` returns categorical comparisons such as `below_floor`).
4. [`policy.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/policy.ts) requires explicit single-use creator approval for every message mentioning rates, budgets, discounts, barter, paid usage, exclusivity, contracts, ambiguous terms, or deal acceptance, and prevents AI from transitioning directly to `agreed`.

---

## Design Patterns Implemented

- **Adapter**: External HTTP transports isolated in [`instagram.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/instagram.ts), [`telegram.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/telegram.ts), and Gemini SDK integration in [`agent.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/agent.ts).
- **Strategy**: Transparent fallback between live Gemini bounded reasoning and deterministic negotiation drafting.
- **Explicit State Machines**: Validated transitions across `DealStage`, `DeliveryStatus`, and `PaymentStatus` in [`policy.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/policy.ts).
- **Transactional Outbox & Single-Use Command Claim**: `claimApprovalAndCreateOutbox` (`FOR UPDATE` in Postgres / `BEGIN IMMEDIATE` in SQLite) in [`db.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/db.ts) ensures concurrent web/Telegram clicks claim once and track `sent` vs `delivery_uncertain`.
- **Repository & Durable Job Queue**: `creator_id`-scoped persistence and SQL-backed `background_jobs` + `notifications` ([`jobs.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/jobs.ts)), triggerable via Vercel Cron (`GET /api/jobs`) or `POST /api/jobs`.

---

## Technology Stack

- **Frontend / App Router**: Next.js `15.5.x`, React `19.1`, TypeScript `5.8`, Tailwind CSS `4.1`, `lucide-react`
- **Database**: Dual-driver persistence ([`dbClient.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/dbClient.ts)) — hosted **PostgreSQL** (`pg`) when `DATABASE_URL` is set (Vercel / Neon / Supabase) with automatic **local SQLite WAL** fallback (`node:sqlite`, Node.js `>= 22.5`, tested on `24.12.0`) when `DATABASE_URL` is unset
- **AI SDK**: `@google/genai` (`1.0.0`, default `gemini-2.5-flash`)
- **Test Runner**: `vitest` (`46` automated tests across 2 suites)

---

## Local Setup & Testing

```bash
# 1. Install dependencies (Node.js 22.5+ / 24+ required for node:sqlite)
npm install

# 2. Configure optional environment variables
cp .env.example .env.local

# 3. Verify types, run all 46 unit/evaluation/security tests, and build
npx tsc --noEmit
npm test
npm run build

# 4. Start production server locally
npx next start -p 3005
```

Demo sign-in uses the **Enter demo studio** button on `/`, or `ananya@creatorkit.local` / `creatorkit-demo` (overrideable via `CREATORKIT_INITIAL_EMAIL` and `CREATORKIT_INITIAL_PASSWORD` before first DB seed).

---

## Deployment Summary & Known Limitations

- **Hosting & Vercel Support**: CreatorKit supports both **Vercel + hosted PostgreSQL** (via `DATABASE_URL` + [`vercel.json`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/vercel.json) daily cron at `09:00 UTC`) and **single-node VPS/container hosting** using local SQLite WAL. See [`DEPLOYMENT_GUIDE.md`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/DEPLOYMENT_GUIDE.md).
- **External Integrations**: Live Instagram DMs require Meta App Review (`instagram_basic`, `instagram_manage_messages`) and `META_APP_SECRET`; Telegram requires `@BotFather` credentials and `TELEGRAM_WEBHOOK_SECRET`; Gemini requires `GEMINI_API_KEY`. When omitted, CreatorKit runs honestly in deterministic demonstration mode without claiming live connectivity.
- **ESLint**: `eslint` and `eslint-config-next` are not included in `devDependencies`, so `npm run lint` prompts interactively until configured.
- **Audited Transitive Warning**: `npm audit --omit=dev` flags 2 transitive findings (`postcss` via `next@15.5.x`, fixable only via breaking upgrade to `next@16.5.1`).
