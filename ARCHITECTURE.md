# CreatorKit Architecture

## Technology Stack

- **Frontend & API**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, `lucide-react`.
- **Database**: Node built-in `node:sqlite` (`DatabaseSync`) stored locally at `./data/creatorkit.db` (configurable via `CREATORKIT_DB_PATH`).
- **AI Drafting**: `@google/genai` (`gemini-2.5-flash` default) with deterministic fallback (`src/lib/agent.ts`).
- **Messaging Integrations**: Official Meta Instagram Graph API webhooks (`src/app/api/webhooks/instagram/route.ts`) and Telegram Bot API (`src/app/api/webhooks/telegram/route.ts`).

## Key Architectural Principles

### 1. Separation of Deal Lifecycle Concerns
A single collaboration tracks three independent lifecycles in `threads`:
- **Negotiation Status** (`stage`): `lead` → `qualifying` → `quoted` → `negotiating` → `agreed` | `declined`
- **Delivery Status** (`delivery_status`): `not_started` → `in_progress` → `draft_submitted` → `revision_requested` → `approved` → `published` → `completed`
- **Payment Status** (`payment_status`): `not_invoiced` → `awaiting_deposit` → `partially_paid` → `awaiting_payment` → `paid` | `overdue`

State transitions are validated deterministically in `src/lib/policy.ts`. Transitioning a deal to `agreed` requires explicit creator confirmation (`confirmDealAgreement` or `creatorConfirmedAgreement: true`).

### 2. Deterministic Pricing vs. LLM Reasoning
- `src/lib/pricing.ts` calculates all deliverable totals, fixed/percentage add-ons, target quotations, private minimums, and offer gaps using integer minor currency units (`amount * 100`).
- Private floor prices are **excluded** from Gemini system prompts (`buildSystemInstruction`) and stripped from `/api/rate-card/public` (`getPublicRateCard`).
- `src/lib/policy.ts` validates outgoing drafts against `detectPromptInjection` and `detectPrivateDataLeak` before policy evaluation.

### 3. Bound Single-Use Human Approvals
- Any message mentioning pricing, discounts, barter, paid usage, whitelisting, exclusivity, contract/payment terms, deal acceptance, restricted categories, or low-confidence classifications creates a pending `Message` and a bound `ApprovalRecord` in `approvals` (`creator_id`, `thread_id`, `message_id`, `message_hash`, `deal_revision`, `rate_card_version`, `expires_at`, single-use `token`).
- Approvals are invalidated automatically when a new brand message arrives, the rate card changes, the draft is edited, the creator takes over manually, or the approval expires.
- Before sending to Instagram, `approvePendingReply` atomically consumes the approval (`consumeApprovalRecord`) and verifies the 24-hour Instagram messaging window (`isInstagramMessagingWindowOpen`).

### 4. Authentication & Webhook Security
- Creator workspace routes and APIs verify an HMAC-SHA256 signed HTTP-only cookie (`src/lib/auth.ts`), using `scrypt` password hashing (`creator_accounts`).
- Meta webhooks validate `X-Hub-Signature-256` with `crypto.timingSafeEqual` when `META_APP_SECRET` is configured and deduplicate event IDs in `processed_webhooks`.
- Telegram webhooks verify `X-Telegram-Bot-Api-Secret-Token` (when set), verify the sender `chat.id` matches `TELEGRAM_CHAT_ID`, and execute callbacks strictly via single-use approval tokens.
