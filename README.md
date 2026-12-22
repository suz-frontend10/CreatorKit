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
| **Today** | Daily business journal, agreed/received/outstanding balance snapshot, global AI pause/resume toggle, prioritized *On your desk* alerts, and strictly 7-day timezone-aware agenda | [`OverviewView.tsx`](src/components/OverviewView.tsx) |
| **Inbox & Approval Centre** | Brand correspondence workspace, editable drafts, explicit send confirmation, confidential minimum & barter threshold isolation, suitability fit panel, brief/email import with duplicate/provenance detection, and unified Approval Queue | [`InboxView.tsx`](src/components/InboxView.tsx), [`ApprovalCentreModal.tsx`](src/components/ApprovalCentreModal.tsx) |
| **Deals & Dossiers** | Separate **Negotiation** (`Lead -> Qualifying -> Quoted -> Negotiating -> Agreed -> Declined`), **Delivery**, and **Payment** lifecycles with explicit transition guards and commercial audit trail | [`PipelineView.tsx`](src/components/PipelineView.tsx), [`DealDetailView.tsx`](src/components/DealDetailView.tsx) |
| **Calendar & Contextual Checklists** | Monthly grid & mobile agenda synced from confirmed deal terms, timezone-aware deadline/exclusivity conflict alerts, and audited task rescheduling | [`CalendarView.tsx`](src/components/CalendarView.tsx), [`timezone.ts`](src/lib/timezone.ts) |
| **Payments Ledger** | Creator-recorded deposits, partial/final settlements, refunds/adjustments, overpayment guards, printable PDF invoice generator, overdue alerts, and approval-gated follow-up drafts | [`PaymentsView.tsx`](src/components/PaymentsView.tsx) |
| **Rate Card Studio** | Deliverable & percentage/fixed add-on rates (INR default, configurable currencies), configurable package discounts (floor-clamped) & rounding rules, plus creator-scoped public rate card API (`/api/rate-card/public?handle=...`) | [`RateCardView.tsx`](src/components/RateCardView.tsx) |
| **Brand Relationships** | Collaboration history memory surfacing past agreed rates, deliverables, settlement history, duplicate merge support, and notes | [`BrandsView.tsx`](src/components/BrandsView.tsx) |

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

### How the Hybrid Agent Works ([`agent.ts`](src/lib/agent.ts))

1. Untrusted brand DM text is wrapped in `<untrusted_brand_message>` delimiters and screened for prompt injection.
2. When `GEMINI_API_KEY` is configured and daily usage (`ai_usage_logs`) is under limit (`GEMINI_DAILY_LIMIT`, default `200/day`), Gemini runs a bounded read-only tool-calling loop (`MAX_TOOL_ROUNDS = 4`, configurable timeout & transient retry) using [`agentTools.ts`](src/lib/agentTools.ts), then outputs structured JSON. When `GEMINI_API_KEY` is absent or requests time out, the deterministic fallback engine takes over seamlessly without dropping business state.
3. [`pricing.ts`](src/lib/pricing.ts) computes target and minimum package totals in deterministic integer minor units. Private floor rates and gifted barter thresholds are withheld from LLM prompts, LLM tool outputs, and outgoing brand drafts.
4. [`policy.ts`](src/lib/policy.ts) enforces an explicit approval lifecycle (`draft` -> `pending_approval` -> `approved` / `sending` / `sent` / `failed` / `rejected` / `expired` / `superseded`) bound to message content hash, offer version, and rate-card version.

---

## Design Patterns Implemented

- **Adapter**: External HTTP transports & OAuth isolated in [`instagram.ts`](src/lib/instagram.ts), [`telegram.ts`](src/lib/telegram.ts), [`cryptoTokens.ts`](src/lib/cryptoTokens.ts), and Gemini SDK integration in [`agent.ts`](src/lib/agent.ts).
- **Strategy**: Transparent fallback between live Gemini bounded reasoning and deterministic negotiation drafting.
- **Explicit State Machines**: Validated transitions across `DealStage`, `DeliveryStatus`, and `PaymentStatus` in [`policy.ts`](src/lib/policy.ts).
- **Transactional Outbox & Single-Use Command Claim**: `claimApprovalAndCreateOutbox` (`FOR UPDATE` in Postgres / `BEGIN IMMEDIATE` in SQLite) in [`db.ts`](src/lib/db.ts) validates revision, rate-card version, budget, and deliverables atomically before sending.
- **Repository & Durable Job Queue**: Isolated multi-creator and sandbox persistence (`is_demo_account`), commercial `audit_logs`, and SQL-backed `background_jobs` ([`jobs.ts`](src/lib/jobs.ts)).

---

## Technology Stack

- **Frontend / App Router**: Next.js `15.5.x`, React `19.1`, TypeScript `5.8`, Tailwind CSS `4.1`, `lucide-react`
- **Database**: Dual-driver persistence ([`dbClient.ts`](src/lib/dbClient.ts)) — hosted **PostgreSQL** (`pg`) when `DATABASE_URL` is set with automatic **local SQLite WAL** fallback (`node:sqlite`, Node.js `>= 22.5`) when `DATABASE_URL` is unset
- **AI SDK**: `@google/genai` (`^1.0.0`, default `gemini-2.5-flash`)
- **Test Runner**: `vitest` (`52` automated tests across 2 suites)

---

## Local Setup & Testing

```bash
# 1. Install dependencies (Node.js 22.5+ / 24+ required for node:sqlite)
npm install

# 2. Configure optional environment variables
cp .env.example .env.local

# 3. Verify types, run all 52 unit/evaluation/security tests, and build
npx tsc --noEmit
npm test
npm run build

# 4. Start production server locally
npx next start -p 3005
```

Demo sign-in uses an isolated sandbox via the **Open demonstration workspace** button on `/` (seeded with a resettable sample creator workspace separate from real creator accounts), or email/password registration.

---

## Deployment Summary & Known Limitations

- **Hosting & Vercel Support**: CreatorKit supports both **Vercel + hosted PostgreSQL** (via `DATABASE_URL` + [`vercel.json`](vercel.json) daily cron at `09:00 UTC`) and **single-node VPS/container hosting** using local SQLite WAL. See [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md).
- **External Integrations**: Official Meta OAuth (`/api/integrations/instagram/connect`) and Graph DMs require `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, and Meta App Review (`instagram_business_basic`, `instagram_business_manage_messages`) for external creator/brand production traffic; Telegram mobile approvals require `@BotFather` credentials and `TELEGRAM_WEBHOOK_SECRET`; Gemini requires `GEMINI_API_KEY`. When omitted, CreatorKit runs honestly in deterministic demonstration mode without claiming live connectivity.
- **ESLint**: `eslint` and `eslint-config-next` are not included in `devDependencies`, so `npm run lint` prompts interactively until configured.
- **Audited Transitive Warning**: `npm audit --omit=dev` flags 2 transitive findings (`postcss` via `next@15.5.x`, fixable only via breaking upgrade to `next@16.5.1`).
