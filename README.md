# CreatorKit

CreatorKit is a creator-first personal business manager for Instagram content creators. It manages inbound brand inquiries, deterministic rate-card quotations, approval-gated commercial negotiations, collaboration checklists, deliverable calendars, payment tracking, and brand relationship history in one calm workspace.

## Core Capabilities

- **Overview**: Displays active collaborations, pending approvals, creator-marked revenue received, outstanding payments, attention items, and upcoming deadlines.
- **Inbox & Negotiation Review**: Unified conversation workspace with filters (`All`, `Needs review`, `Active negotiations`, `Paused`, `Archived`), contextual actions (`Approve and Send`, `Edit Draft`, `Pause Assistant` / `Resume Assistant`, `Decline Collaboration`), and a commercial review panel comparing the brand offer, target quotation, and creator-only private minimum.
- **Deals & Collaboration Detail**: Six-stage negotiation pipeline (`Lead` → `Qualifying` → `Quoted` → `Negotiating` → `Agreed` → `Declined`) with separated `deliveryStatus` and `paymentStatus`, valid state transitions, explicit confirmation before moving to `Agreed`, and a dedicated detail view (`Overview`, `Conversation`, `Deliverables`, `Commercial terms`, `Payments`, `Activity history`).
- **Calendar & Checklist**: Monthly calendar and chronological agenda tracking contractual vs. planning dates, plus context-aware checklist generation after explicit deal confirmation.
- **Payments**: Creator-recorded invoice/deposit/partial/final ledger with overdue detection and approval-gated payment follow-up drafts.
- **Rate Card**: INR-default (multi-currency configurable) deliverable and fixed/percentage add-on pricing with non-negative and `floor <= target` validation, plus a brand-facing public preview that strips private floor rates.
- **Brands**: Persistent brand relationship memory recording past agreed rates, deliverables, payment status, and creator notes.
- **Settings**: Assistant tone/language (including Telugu-English mixed) & custom instructions with live preview, honest integration status cards + sandbox tester, and creator account/session settings.

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure any optional external credentials:
   - `GEMINI_API_KEY`, `GEMINI_MODEL` (optional; falls back to deterministic local extraction & drafting when unset)
   - `META_VERIFY_TOKEN`, `META_APP_SECRET`, `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_ACCOUNT_ID` (required for live Meta Instagram Graph API DM send/receive)
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET` (optional; enables mobile approval alerts)
   - `CREATORKIT_SESSION_SECRET` (optional; generated locally in `data/.session_secret` if omitted)
3. Run tests, typecheck, and build:
   ```bash
   npm test
   npx tsc --noEmit
   npm run build
   ```
4. Start locally:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`. On the landing page, click **Get started** for the demonstration workspace, or sign in with the seeded local account (`ananya@creatorkit.local` / `creatorkit-demo`).

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture, data model, lifecycle separation, and security controls.
- [DESIGN_PATTERNS.md](DESIGN_PATTERNS.md) — Applied pragmatic patterns and rationale.
- [PRODUCT_READINESS_REPORT.md](PRODUCT_READINESS_REPORT.md) — Feature audit, verification results, external blockers, and pilot readiness assessment.
