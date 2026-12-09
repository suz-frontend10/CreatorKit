# CreatorKit — Instagram Creator AI Reply & Brand Deal Negotiation Agent

CreatorKit is a full-stack Next.js (TypeScript) web application that automates Instagram DM lead qualification and negotiates brand deals & collaborations using a **hybrid human-in-the-loop** workflow powered by **Google Gemini** and the **Meta Instagram Graph API**.

## Key Features

- **Hybrid Negotiation Policy**:
  - **Auto-Reply** to initial brand outreach (qualifying deliverables, timeline, usage rights, and budget) and friendly fan DMs.
  - **Creator Approval Gate** before sending any message that quotes pricing, counters an offer, discusses paid usage/whitelisting or exclusivity, responds to gifted/barter offers, or confirms a deal.
- **Rate Card & Guardrails**:
  - Configure Target Rates and private Floor Prices per deliverable (`IG_REEL`, `IG_STORY_SET`, `IG_CAROUSEL`, `USAGE_30D`, `EXCLUSIVITY_30D`, or custom items).
  - Set creator persona, voice/tone, payment terms, disallowed brand categories, and barter minimum value.
- **Deal Pipeline & Inbox**:
  - Unified DM inbox with private AI strategy notes, extracted deal sheet, inline draft editing, **Regenerate with Instruction**, and a 6-stage Deal Pipeline (`Lead` → `Qualifying` → `Quoted` → `Negotiating` → `Agreed` → `Declined`).
- **Built-in DM Simulator & Meta Webhook Endpoint**:
  - Works out of the box in **Offline Demo Mode** even without API keys.
  - Ready-to-connect Meta Instagram Graph API webhook at `/api/webhooks/instagram` (`GET` challenge verification + `POST` HMAC-SHA256 signature verification & outbound DM delivery).

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and optionally add your keys:
   - `GEMINI_API_KEY` — Enables live Google Gemini negotiation reasoning (defaults to Offline Demo Mode if omitted).
   - `META_VERIFY_TOKEN`, `META_APP_SECRET`, `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_ACCOUNT_ID` — Enables live Instagram DM receive/send via Meta Graph API.
3. Run tests and start the app:
   ```bash
   npm test
   npm run dev
   ```
4. Open `http://localhost:3000` in your browser.
