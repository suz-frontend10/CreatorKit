# CreatorKit — Technical & Interview Preparation Guide

Accurate, codebase-grounded talking points for defending CreatorKit in technical interviews, portfolio walkthroughs, and academic reviews.

---

## 1. Elevator Pitch & Real-World Problem

CreatorKit is an AI-assisted business workspace for independent Instagram content creators. Creators receive brand sponsorship inquiries, barter pitches, usage-rights requests, and revision follow-ups directly in Instagram DMs, where pricing mistakes and missed deadlines cost real income. CreatorKit pairs deterministic pricing and human-in-the-loop approvals with bounded Gemini tool calling so creators save time on qualification and drafting without ever delegating pricing floors, licensing, or deal sign-off to an LLM.

---

## 2. Core Technical Highlights to Walk Through

- **Hybrid Agent vs. Pure Chatbot ([`agent.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/agent.ts), [`agentTools.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/agentTools.ts))**:
  - Gemini performs intent classification, term extraction, and conversational phrasing using an allowlisted set of 7 **read-only** tools (`MAX_TOOL_ROUNDS = 4`, `12s` timeout, daily usage tracking in `ai_usage_logs`).
  - Financial arithmetic (`targetTotal`, `floorTotal`, fixed & percentage add-ons) is executed deterministically in [`pricing.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/pricing.ts) — never by the LLM.
  - Private minimum (`floorPrice`) numbers are withheld from LLM tool outputs (`evaluate_offer_against_rate_card` returns only a categorical fit flag like `below_floor`), stripped from `/api/rate-card/public`, and checked again via `detectPrivateDataLeak` before any reply is stored.
- **Transactional Outbox & Concurrency Safety ([`db.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/db.ts), [`workflow.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/workflow.ts))**:
  - Web and Telegram buttons can race on the same pending approval. `claimApprovalAndCreateOutbox` uses a SQLite `BEGIN IMMEDIATE` transaction checking `creator_id`, `expires_at`, and unique `idempotency_key` before writing to `outbound_deliveries`.
  - Network failures or HTTP `429`/`5xx` responses from Meta's Graph API mark the outbox delivery as `delivery_uncertain` rather than blindly resending a brand DM.
- **Separated Deal Lifecycles ([`policy.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/policy.ts))**:
  - Separate state machines govern **Negotiation** (`lead -> qualifying -> quoted -> negotiating -> agreed | declined`), **Delivery**, and **Payment**. Accepting a deal in chat holds the stage at `negotiating` until the creator explicitly triggers `confirmDealAgreement()`, which also idempotently creates contractual tasks without inventing missing dates.
- **Security Boundaries ([`auth.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/auth.ts), [`session.ts`](file:///c:/Users/susanna/OneDrive/Desktop/CreatorKit/src/lib/session.ts))**:
  - Explicit `scryptSync` parameters (`N=16384, r=8, p=1`), HMAC-SHA256 `HttpOnly` session tokens verified against DB `session_version` (instant session revocation), `creatorId`-scoped DB queries, fail-closed webhook HMAC/secret checks in production, and `<untrusted_brand_message>` prompt delimiters.

---

## 3. Resume Bullet Points (Verified & Grounded)

- Built **CreatorKit**, a full-stack Next.js 15 / TypeScript / SQLite business manager for Instagram creators managing sponsorship negotiations, deliverable checklists, calendar deadlines, and invoice settlements.
- Designed a **bounded hybrid AI agent** (`@google/genai`) with 7 allowlisted read-only tools, deterministic integer rate-card pricing, categorical opportunity suitability scoring, and multi-language fallback (English, Tenglish, Hinglish).
- Engineered **commercial safety & concurrency controls** including atomic SQLite `BEGIN IMMEDIATE` single-use approval claims, transactional outbox tracking (`delivery_uncertain` recovery), prompt-injection/floor-leak sanitization, and Instagram 24-hour messaging window enforcement.
- Implemented **durable background automation** (`background_jobs` + `notifications`) with webhook replay deduplication, manual creator takeover detection, and responsive mobile-first workflows verified across `320px–1440px` viewports and `46` automated Vitest scenarios.

---

## 4. Likely Technical Interview Questions & Grounded Answers

1. **"How do you prevent the LLM from hallucinating prices or leaking the creator's minimum acceptable rate?"**
   - *Answer*: Pricing never runs inside the model (`pricing.ts` computes deterministic target/floor totals). `agentTools.ts` omits raw floor prices from `evaluate_offer_against_rate_card`, `/api/rate-card/public` omits `floorPrice`, and `detectPrivateDataLeak` + `evaluateApprovalPolicy` in `policy.ts` sanitize and force human approval if restricted tokens appear.
2. **"What happens if the creator clicks Approve in the web app and Telegram at the exact same millisecond?"**
   - *Answer*: `approvePendingReply` delegates approval consumption to `claimApprovalAndCreateOutbox` (`db.ts`), which opens a SQLite `BEGIN IMMEDIATE` write lock, checks `status = 'pending'`, `expires_at`, and unique `idempotency_key`, updates the row once, and returns `claimed: false` (`alreadyProcessed: true`) to the second caller.
3. **"How do you detect when a creator replies manually in the Instagram app instead of through CreatorKit?"**
   - *Answer*: Meta sends `is_echo` webhook events for outgoing messages. Since assistant-originated sends also produce echoes, `handleCreatorInstagramEcho` cross-checks `findMessageByExternalId`, `findOutboundDeliveryByExternalId`, and recent (`30s`) exact assistant messages before concluding it was a manual creator reply, pausing AI automation and invalidating pending approvals.
4. **"Why use `node:sqlite` instead of PostgreSQL or Prisma, and when would you migrate?"**
   - *Answer*: For single-node studio deployments and controlled pilots, built-in `node:sqlite` in WAL mode eliminates external DB dependencies while giving strict ACID `BEGIN IMMEDIATE` transactions. For multi-region or serverless scaling, all SQL is isolated inside `db.ts`, making a Postgres repository swap clean without changing business services.
