# CreatorKit Architecture Reference

CreatorKit is designed as a **modular monolith** using Next.js 15 App Router API routes backed by an async dual-driver SQL persistence layer (`src/lib/dbClient.ts` + `src/lib/db.ts`) supporting hosted PostgreSQL (`pg`) in serverless production and `node:sqlite` locally.

---

## Architectural Boundaries

1. **Presentation Layer (`src/components/*`)**:
   - Editorial Studio components (`OverviewView`, `InboxView`, `PipelineView`, `DealDetailView`, `CalendarView`, `PaymentsView`, `RateCardView`, `BrandsView`, `SettingsViews`, `ApprovalCentreModal`, `OnboardingModal`, `NewInquiryModal`, `ImportBriefModal`).
   - Holds no pricing math, authorization logic, or private rate-card defaults.
2. **Authentication & Ownership Layer (`src/lib/auth.ts`, `src/lib/session.ts`)**:
   - Passwords hashed with Node `crypto.scryptSync` (`N: 16384, r: 8, p: 1`) + timing-safe comparison.
   - Sessions stored in `HttpOnly`, `SameSite=Lax`, HMAC-SHA256 cookies embedding `sessionVersion`, verified server-side against `creator_accounts.session_version` on every request via `getValidatedSession()`.
   - `assertResourceOwnership` and `creator_id` SQL filters isolate creator data across API routes.
3. **Orchestration & Domain Services (`src/lib/workflow.ts`, `src/lib/agent.ts`, `src/lib/agentTools.ts`, `src/lib/pricing.ts`, `src/lib/policy.ts`, `src/lib/suitability.ts`, `src/lib/importer.ts`, `src/lib/jobs.ts`)**:
   - Separated deterministic logic vs. LLM reasoning so AI errors, timeouts, or prompt injections can never corrupt deal stages, pricing math, or approval requirements.

---

## Database Schema Overview (PostgreSQL / SQLite WAL)

| Table | Responsibility |
| --- | --- |
| `creator_accounts` | Login credentials (`email`, `password_hash`), `is_demo_account` sandbox isolation flag, and `session_version` revocation counter |
| `creator_profile` | Handle, niche metrics, currency, timezone, language, custom prompt, `automation_mode`, `global_ai_paused`, `telegram_chat_id`, `quiet_hours_*`, `availability_json`, `rate_card_version` |
| `instagram_connections` | Per-creator AES-256-GCM encrypted Instagram OAuth access tokens, `auth_kind`, `expires_at`, scopes, and token status (`connected` / `connection_expired` / `permission_restricted`) |
| `rate_card_items` | Deliverable and add-on rates (`fixed` or `percent`) with separated `target_price` and confidential `floor_price` |
| `brands` | Persistent relationship memory keyed by handle/name and `creator_id` with duplicate merge support |
| `threads` | Collaboration lifecycle (`stage`, `delivery_status`, `payment_status`), extracted terms, `pricing_snapshot_json`, usage/exclusivity end dates, categorical `suitability_json`, `deal_revision`, `ai_paused`, `is_demo` |
| `messages` | Chronological correspondence (`brand`, `ai_auto`, `ai_approved`, `creator`), statuses, strategy notes, and `external_message_id` |
| `approvals` | Single-use expiring (`72h`) approval tokens SHA-256 bound to `message_hash`, `deal_revision`, `rate_card_version`, commercial snapshots, and explicit lifecycle (`draft` -> `pending_approval` -> `approved` / `sending` / `sent` / `failed` / `rejected` / `expired` / `superseded`) |
| `outbound_deliveries` | Transactional outbox (`approved` -> `sending` -> `sent` / `failed` / `delivery_uncertain`) with unique `idempotency_key` and `external_message_id` for `is_echo` disambiguation |
| `deal_tasks` | Calendar milestones & idempotent checklists with contractual deadline flags (`is_contractual`) and timezone-aware conflict detection |
| `payments` | Creator-recorded settlement entries (`deposit`, `partial`, `final`, `full`, `refund`, `correction`), overpayment guards, printable invoices, and auto-synced `threads.payment_status` |
| `audit_logs` | Commercial audit log tracking approvals, stage confirmations, payment mutations, task rescheduling, brand merges, and OAuth state transitions |
| `notifications` & `background_jobs` | Deduplicated notifications (`dedupe_key`) and durable SQL job queue with exponential backoff (`deadline_check`, `overdue_payment_check`, `rights_expiry_check`, `unanswered_followup_prep`, `weekly_digest`) |
| `ai_usage_logs` & `processed_webhooks` | Daily Gemini/fallback usage counters and webhook replay deduplication |

---

## Lifecycle State Separation

Keeping negotiation, content production, and payment tracking independent prevents premature revenue attribution:

- **Negotiation (`DealStage`)**: `lead` -> `qualifying` -> `quoted` -> `negotiating` -> `agreed` | `declined` (never skips confirmation to `agreed`).
- **Delivery (`DeliveryStatus`)**: `not_started` -> `in_progress` -> `draft_submitted` -> `revision_requested` -> `approved` -> `published` -> `completed`.
- **Payment (`PaymentStatus`)**: `not_invoiced` -> `pending` -> `awaiting_deposit` -> `partially_paid` -> `awaiting_payment` -> `paid` | `overdue` (`syncThreadPaymentStatus` keeps partial deposits at `partially_paid` whenever `agreedTotal > paidSum` and enforces overpayment checks unless explicitly overridden).

---

## Design Trade-Offs

- **Single Modular Monolith vs. Microservices**: Keeps transactional approval claims (`FOR UPDATE` in Postgres / `BEGIN IMMEDIATE` in SQLite) simple and low-latency inside Next.js API routes.
- **Dual Persistence Adapter (`pg` + `node:sqlite`)**: Setting `DATABASE_URL` connects CreatorKit to hosted PostgreSQL (Neon, Supabase, Vercel Postgres) for stateless Vercel serverless functions, while omitting `DATABASE_URL` falls back automatically to zero-config local SQLite WAL (`data/creatorkit.db`) for offline studio development and automated tests.
- **Playwright/Live External Credentials Separation**: All business logic is verifiable offline via `vitest` deterministic fallback without burning Gemini quota or messaging real Instagram users.
