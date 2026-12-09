# CreatorKit Design Patterns

CreatorKit applies ordinary TypeScript functions and lightweight structural patterns only where justified by reliability, security, or maintainability:

1. **Adapter Pattern (`src/lib/instagram.ts`, `src/lib/telegram.ts`, `src/lib/agent.ts`)**
   - Encapsulates external HTTP/SDK integrations behind narrow functions (`sendInstagramDm`, `sendTelegramApprovalAlert`, `runGeminiAgent`) with explicit configuration status reporting (`getIntegrationStatus`).
   - Allows local development and testing without fabricating live external delivery.

2. **Strategy Pattern (`src/lib/agent.ts`)**
   - Selects between live Gemini structured extraction/drafting (`runGeminiAgent`) and deterministic local fallback (`runFallbackAgent`) transparently when `GEMINI_API_KEY` is absent or unavailable, while applying identical deterministic pricing and policy checks to both.

3. **Explicit State Machine (`src/lib/policy.ts`)**
   - `validateNegotiationTransition`, `validateDeliveryTransition`, and `validatePaymentTransition` enforce legal lifecycle transitions and prevent unconfirmed deals from jumping to `agreed`.

4. **Chain of Composable Policy Checks (`src/lib/policy.ts`)**
   - `evaluateApprovalPolicy` composes deterministic checks (prompt-injection check, private data leak check, spam/restricted category filter, confidence threshold, pricing/terms detection, agreement wording, stage/intent rules, and automatic-reply toggles) independently of LLM output.

5. **Command / Bound Execution (`src/lib/workflow.ts`)**
   - Outbound actions (`approvePendingReply`, `confirmDealAgreement`, `declineDealThread`, `sendManualReply`) validate preconditions (approval token integrity, 24-hour messaging window, single-use consumption) before executing side effects and recording `activity_events`.

6. **Repository Module (`src/lib/db.ts`)**
   - Centralizes all SQLite queries, schema migrations (`ensureColumn`), and row-to-domain mappers, keeping SQL isolated from API routes and UI components.
