import { GoogleGenAI, Type } from "@google/genai";
import { calculatePackageEstimate, evaluateApprovalPolicy } from "./policy";
import type {
  AgentDecision,
  CreatorProfile,
  DealStage,
  ExtractedDealInfo,
  Message,
  MessageIntent,
  RateCardItem,
  Thread,
} from "./types";

interface GenerateReplyInput {
  profile: CreatorProfile;
  rateCard: RateCardItem[];
  thread: Thread;
  history: Message[];
  inboundText: string;
  creatorGuidance?: string;
}

const VALID_INTENTS: MessageIntent[] = [
  "brand_deal",
  "collab_gifted",
  "negotiation",
  "follow_up",
  "fan_dm",
  "spam",
];

const VALID_STAGES: DealStage[] = [
  "lead",
  "qualifying",
  "quoted",
  "negotiating",
  "agreed",
  "declined",
];

function sanitizeIntent(value: unknown): MessageIntent {
  return VALID_INTENTS.includes(value as MessageIntent)
    ? (value as MessageIntent)
    : "brand_deal";
}

function sanitizeStage(value: unknown): DealStage {
  return VALID_STAGES.includes(value as DealStage)
    ? (value as DealStage)
    : "qualifying";
}

function buildSystemPrompt(
  profile: CreatorProfile,
  rateCard: RateCardItem[]
): string {
  const rateLines = rateCard
    .filter((r) => r.enabled)
    .map(
      (r) =>
        `- ${r.name} (${r.code}): Target ${profile.currency} ${r.targetPrice} | Floor ${profile.currency} ${r.floorPrice} (${r.unit}) — ${r.description}`
    )
    .join("\n");

  return `You are the AI Business & Brand Deal Manager for Instagram creator ${profile.displayName} (${profile.handle}).

CREATOR PROFILE:
- Niche: ${profile.niche}
- Audience: ${profile.followers.toLocaleString()} followers, ~${profile.avgReelViews.toLocaleString()} avg Reel views, ${profile.engagementRate}% engagement rate
- Currency: ${profile.currency}
- Voice & Tone: ${profile.voiceTone}
- Payment Terms: ${profile.paymentTerms}
- Disallowed Categories: ${profile.disallowedCategories.join(", ") || "None"}
- Gifted/Barter Policy: ${profile.acceptGiftedCollabs ? `Open to gifted only if value >= ${profile.currency} ${profile.barterMinValue}` : `Decline gifted-only offers below ${profile.currency} ${profile.barterMinValue} value and politely pitch paid partnership`}

RATE CARD (INTERNAL ONLY — NEVER reveal floor prices to brands!):
${rateLines}

NEGOTIATION & HYBRID REPLY RULES:
1. Sound like a real creator replying in Instagram DMs: concise (2-5 sentences), warm, confident, no bullet spam or markdown formatting.
2. If this is an initial brand outreach WITHOUT budget or full scope (deliverables, usage rights, timeline), do NOT quote prices yet — thank them warmly and ask qualifying questions (deliverables, timeline, usage/whitelisting needs, and campaign budget).
3. If the brand proposes a budget or asks for a quote:
   - Anchor to Target Price first, justify using audience reach (${profile.avgReelViews.toLocaleString()} avg Reel views, ${profile.engagementRate}% engagement), and never drop below Floor Price.
   - If the offer is below Floor Price, offer a creative scope adjustment (e.g., removing paid usage rights or switching Reel -> Story Set) OR counter halfway between their offer and target (above floor).
4. Always extract structured deal info (brandName, contactEmail, deliverables, proposedBudget, usageRightsRequested, exclusivityRequested, timeline, stage).
5. In strategyNotes (internal for the creator only), explain the math against the rate card and why this reply moves the deal forward.`;
}

async function runGeminiAgent(
  input: GenerateReplyInput
): Promise<Omit<AgentDecision, "requiresApproval" | "approvalReason" | "provider"> | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const ai = new GoogleGenAI({ apiKey });

  const transcript = input.history
    .filter((m) => m.status !== "rejected")
    .slice(-10)
    .map((m) => `[${m.sender.toUpperCase()}]: ${m.body}`)
    .join("\n");

  const prompt = `EXISTING THREAD CONTEXT:
- Sender: ${input.thread.senderName} (${input.thread.senderHandle})
- Known Brand: ${input.thread.brandName ?? "Unknown"}
- Current Stage: ${input.thread.stage}
- Known Deliverables: ${input.thread.deliverables.join(", ") || "None yet"}
- Known Proposed Budget: ${input.thread.proposedBudget ?? "Unknown"}
- Previous Quoted Total: ${input.thread.quotedTotal ?? "None"}

RECENT CONVERSATION:
${transcript || "(First message)"}

LATEST INBOUND MESSAGE FROM BRAND/USER:
"${input.inboundText}"
${input.creatorGuidance ? `\nCREATOR INSTRUCTION FOR THIS DRAFT:\n${input.creatorGuidance}` : ""}

Analyze the latest message and produce the JSON response.`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: buildSystemPrompt(input.profile, input.rateCard),
      temperature: 0.4,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          intent: {
            type: Type.STRING,
            enum: VALID_INTENTS,
          },
          confidence: { type: Type.NUMBER },
          suggestedReply: { type: Type.STRING },
          strategyNotes: { type: Type.STRING },
          quotedTotal: { type: Type.NUMBER, nullable: true },
          extractedDeal: {
            type: Type.OBJECT,
            properties: {
              brandName: { type: Type.STRING, nullable: true },
              contactEmail: { type: Type.STRING, nullable: true },
              deliverables: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              proposedBudget: { type: Type.NUMBER, nullable: true },
              usageRightsRequested: { type: Type.STRING, nullable: true },
              exclusivityRequested: { type: Type.STRING, nullable: true },
              timeline: { type: Type.STRING, nullable: true },
              stage: {
                type: Type.STRING,
                enum: VALID_STAGES,
              },
            },
            required: ["deliverables", "stage"],
          },
        },
        required: [
          "intent",
          "confidence",
          "suggestedReply",
          "strategyNotes",
          "extractedDeal",
        ],
      },
    },
  });

  const rawText = response.text?.trim();
  if (!rawText) return null;

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const rawDeal = (parsed.extractedDeal ?? {}) as Record<string, unknown>;

  const extractedDeal: ExtractedDealInfo = {
    brandName:
      typeof rawDeal.brandName === "string" && rawDeal.brandName.trim()
        ? rawDeal.brandName.trim()
        : input.thread.brandName,
    contactEmail:
      typeof rawDeal.contactEmail === "string" && rawDeal.contactEmail.trim()
        ? rawDeal.contactEmail.trim()
        : input.thread.contactEmail,
    deliverables: Array.isArray(rawDeal.deliverables)
      ? rawDeal.deliverables.map(String).filter(Boolean)
      : input.thread.deliverables,
    proposedBudget:
      typeof rawDeal.proposedBudget === "number"
        ? rawDeal.proposedBudget
        : input.thread.proposedBudget,
    usageRightsRequested:
      typeof rawDeal.usageRightsRequested === "string" &&
      rawDeal.usageRightsRequested.trim()
        ? rawDeal.usageRightsRequested.trim()
        : input.thread.usageRightsRequested,
    exclusivityRequested:
      typeof rawDeal.exclusivityRequested === "string" &&
      rawDeal.exclusivityRequested.trim()
        ? rawDeal.exclusivityRequested.trim()
        : input.thread.exclusivityRequested,
    timeline:
      typeof rawDeal.timeline === "string" && rawDeal.timeline.trim()
        ? rawDeal.timeline.trim()
        : input.thread.timeline,
    stage: sanitizeStage(rawDeal.stage),
  };

  return {
    intent: sanitizeIntent(parsed.intent),
    confidence:
      typeof parsed.confidence === "number"
        ? Math.min(1, Math.max(0, parsed.confidence))
        : 0.85,
    suggestedReply: String(parsed.suggestedReply || "").trim(),
    strategyNotes: String(parsed.strategyNotes || "").trim(),
    quotedTotal:
      typeof parsed.quotedTotal === "number" ? Math.round(parsed.quotedTotal) : null,
    extractedDeal,
  };
}

function extractBudgetFromText(text: string): number | null {
  const match = text.match(/(?:\$|usd\s*|inr\s*|₹\s*)([\d,]+(?:\.\d+)?)/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(num) ? Math.round(num) : null;
}

function extractEmailFromText(text: string): string | null {
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0] : null;
}

function extractBrandFromText(text: string, fallbackName: string): string | null {
  const patterns = [
    /(?:we(?:'re| are)|from|at|with)\s+([A-Z][A-Za-z0-9&.\- ]{2,28}?)(?:[,!.\n]| and | looking | launching | wanting )/i,
    /([A-Z][A-Za-z0-9&.-]{2,20})\s+(?:team|brand|here)/i,
  ];
  for (const pat of patterns) {
    const m = text.match(pat);
    if (m && m[1]) {
      return m[1].trim();
    }
  }
  if (fallbackName && !fallbackName.startsWith("@")) {
    return fallbackName;
  }
  return null;
}

function runDemoAgent(
  input: GenerateReplyInput
): Omit<AgentDecision, "requiresApproval" | "approvalReason" | "provider"> {
  const { profile, rateCard, thread, inboundText, creatorGuidance } = input;
  const lower = inboundText.toLowerCase();
  const sym = profile.currency === "INR" ? "₹" : "$";
  const firstName =
    thread.senderName.split(/[\s—-]+/)[0]?.replace(/^@/, "") || "there";

  const combinedScopeText = `${thread.deliverables.join(" ")} ${inboundText}`;
  const estimate = calculatePackageEstimate(combinedScopeText, rateCard);
  const extractedBudget = extractBudgetFromText(inboundText) ?? thread.proposedBudget;
  const extractedEmail = extractEmailFromText(inboundText) ?? thread.contactEmail;
  const extractedBrand =
    thread.brandName ?? extractBrandFromText(inboundText, thread.senderName);

  const deliverables =
    estimate.matchedItems.length > 0
      ? estimate.matchedItems
      : thread.deliverables.length > 0
        ? thread.deliverables
        : [];

  const usageMatch = /\b(usage|whitelist|whitelisting|spark\s*ads?|paid\s*ads?)\b/i.test(
    lower
  );
  const exclusivityMatch = /\b(exclusiv|non-?compete)\b/i.test(lower);
  const timelineMatch = inboundText.match(
    /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d{1,2}|\bnext\s+(?:week|month)\b|\bq[1-4]\b/i
  );

  const usageRightsRequested =
    thread.usageRightsRequested ??
    (usageMatch ? "Paid usage / whitelisting requested" : null);
  const exclusivityRequested =
    thread.exclusivityRequested ??
    (exclusivityMatch ? "Category exclusivity requested" : null);
  const timeline = thread.timeline ?? (timelineMatch ? timelineMatch[0] : null);

  // 1. Spam / scam filter
  if (
    /\b(ambassador\s*program|dm\s*our\s*main|pay\s*for\s*shipping|crypto\s*signal|forex|guaranteed\s*roi)\b/i.test(
      lower
    )
  ) {
    return {
      intent: "spam",
      confidence: 0.94,
      quotedTotal: null,
      suggestedReply:
        "Thanks for reaching out, though I only partner on paid sponsorships with a clear campaign brief and budget.",
      strategyNotes:
        "Detected common mass-outreach/spam pattern. Held for creator review instead of auto-replying.",
      extractedDeal: {
        brandName: extractedBrand,
        contactEmail: extractedEmail,
        deliverables,
        proposedBudget: extractedBudget,
        usageRightsRequested,
        exclusivityRequested,
        timeline,
        stage: "declined",
      },
    };
  }

  // 2. Gifted / barter collab
  if (
    /\b(gift|gifted|gifting|pr\s*package|in\s*exchange\s*for|barter|free\s*product|send\s*you\s*our)\b/i.test(
      lower
    ) &&
    !/\b(paid|budget|fee|compensation)\b/i.test(lower)
  ) {
    const fallbackTarget =
      estimate.targetTotal > 0 ? estimate.targetTotal : rateCard[0]?.targetPrice ?? 1800;
    return {
      intent: "collab_gifted",
      confidence: 0.92,
      quotedTotal: fallbackTarget,
      suggestedReply: `Hey ${firstName}! Thanks so much for reaching out — ${extractedBrand ?? "your brand"} looks awesome. Right now I only take on gifted-only posts for items over ${sym}${profile.barterMinValue}, so for dedicated deliverables it would be a paid partnership starting around ${sym}${fallbackTarget.toLocaleString()} (backed by ~${profile.avgReelViews.toLocaleString()} avg Reel views). Let me know if you have Q1/Q2 creator budget open!`,
      strategyNotes: `Gifted/barter offer detected (barter floor is ${sym}${profile.barterMinValue}). Pitching paid partnership anchored at ${sym}${fallbackTarget.toLocaleString()}.`,
      extractedDeal: {
        brandName: extractedBrand,
        contactEmail: extractedEmail,
        deliverables: deliverables.length ? deliverables : ["1x Dedicated Instagram Reel"],
        proposedBudget: 0,
        usageRightsRequested,
        exclusivityRequested,
        timeline,
        stage: "quoted",
      },
    };
  }

  // 3. Fan DM / non-deal (only if neither existing thread nor message has business intent signals)
  const hasBusinessSignal =
    /\b(brands?|sponsors?\w*|collabs?|collaborat\w*|partner\w*|campaigns?|budgets?|rates?|deliverables?|promot\w*|launch\w*|paid|whitelisting|usage\s*rights|exclusiv\w*|media\s*kit|work\s*together|quote|pricing)\b/i.test(
      lower
    ) ||
    /[$₹]/.test(lower) ||
    thread.stage === "qualifying" ||
    thread.stage === "quoted" ||
    thread.stage === "negotiating";

  if (!hasBusinessSignal) {
    return {
      intent: "fan_dm",
      confidence: 0.89,
      quotedTotal: null,
      suggestedReply: `Thank you so much for the kind message, ${firstName}! Really appreciate you following along — hope you're having an awesome week!`,
      strategyNotes: "Classified as non-deal/fan DM. Safe to auto-reply warmly.",
      extractedDeal: {
        brandName: extractedBrand,
        contactEmail: extractedEmail,
        deliverables: [],
        proposedBudget: extractedBudget,
        usageRightsRequested,
        exclusivityRequested,
        timeline,
        stage: thread.stage,
      },
    };
  }

  // 4. Brand agrees / confirms deal
  if (
    /\b(deal|works\s*for\s*us|approved|send\s*the\s*invoice|sending\s*contract|let'?s\s*lock\s*it\s*in|we\s*accept)\b/i.test(
      lower
    ) &&
    (extractedBudget !== null || thread.quotedTotal !== null)
  ) {
    const agreedAmt = extractedBudget ?? thread.quotedTotal ?? estimate.targetTotal;
    return {
      intent: "negotiation",
      confidence: 0.93,
      quotedTotal: agreedAmt,
      suggestedReply: `Amazing, ${firstName}! Confirmed on my end at ${sym}${agreedAmt.toLocaleString()}${deliverables.length ? ` for ${deliverables.join(" + ")}` : ""}. My standard terms are ${profile.paymentTerms} — feel free to send the agreement over and I'll review & sign right away!`,
      strategyNotes: `Brand signaled agreement around ${sym}${agreedAmt.toLocaleString()}. Requires creator sign-off before confirming contract & payment terms.`,
      extractedDeal: {
        brandName: extractedBrand,
        contactEmail: extractedEmail,
        deliverables,
        proposedBudget: extractedBudget,
        usageRightsRequested,
        exclusivityRequested,
        timeline,
        stage: "agreed",
      },
    };
  }

  // 5. Budget proposed or explicit rate inquiry -> Negotiation (Requires Creator Approval)
  const asksForRates = /\b(rate|rates|rate\s*card|pricing|how\s*much|quote|fee|budget\s*is)\b/i.test(
    lower
  );

  if (extractedBudget !== null || asksForRates || creatorGuidance) {
    const pkgTarget =
      estimate.targetTotal > 0 ? estimate.targetTotal : rateCard[0]?.targetPrice ?? 1800;
    const pkgFloor =
      estimate.floorTotal > 0 ? estimate.floorTotal : rateCard[0]?.floorPrice ?? 1400;

    let counterQuote = pkgTarget;
    let replyBody = "";
    let notes = "";

    if (creatorGuidance) {
      const guidanceBudget = extractBudgetFromText(creatorGuidance);
      counterQuote = guidanceBudget ?? Math.round((pkgTarget + pkgFloor) / 2);
      replyBody = `Hey ${firstName}! Thanks for working with me on this. Following up on the ${deliverables.join(" + ") || "campaign package"}, I can make ${sym}${counterQuote.toLocaleString()} work${timeline ? ` for your ${timeline} timeline` : ""}. Let me know if we're aligned so we can get the brief & agreement rolling!`;
      notes = `Drafted with creator instruction: "${creatorGuidance}". Counter set to ${sym}${counterQuote.toLocaleString()} (Rate card target: ${sym}${pkgTarget.toLocaleString()}, floor: ${sym}${pkgFloor.toLocaleString()}).`;
    } else if (extractedBudget !== null && extractedBudget < pkgFloor) {
      // Below floor: counter above floor and suggest scope option
      counterQuote = Math.max(pkgFloor, Math.round((pkgTarget + pkgFloor) / 2));
      const organicOnly = Math.max(
        rateCard[0]?.floorPrice ?? 1400,
        pkgFloor - (usageRightsRequested ? 450 : 250)
      );
      replyBody = `Thanks for sharing your budget, ${firstName}! Based on my metrics (~${profile.avgReelViews.toLocaleString()} avg Reel views & ${profile.engagementRate}% engagement), my standard package for ${deliverables.join(" + ") || "these deliverables"} is ${sym}${pkgTarget.toLocaleString()}. To help bridge the gap, I could meet at ${sym}${counterQuote.toLocaleString()} for the full scope, or we can trim to an organic-only package at ${sym}${organicOnly.toLocaleString()}. Would either option work for ${extractedBrand ?? "your team"}?`;
      notes = `Brand offered ${sym}${extractedBudget.toLocaleString()}, which is below floor (${sym}${pkgFloor.toLocaleString()}). Target is ${sym}${pkgTarget.toLocaleString()}. Countering at ${sym}${counterQuote.toLocaleString()} (above floor) with a ${sym}${organicOnly.toLocaleString()} organic down-sell option.`;
    } else if (extractedBudget !== null && extractedBudget >= pkgFloor && extractedBudget < pkgTarget) {
      counterQuote = Math.round((extractedBudget + pkgTarget) / 2);
      replyBody = `Appreciate the offer, ${firstName}! We're super close — for ${deliverables.join(" + ") || "this campaign"}, my standard rate is ${sym}${pkgTarget.toLocaleString()}, though I can meet you in the middle at ${sym}${counterQuote.toLocaleString()}${timeline ? ` for ${timeline}` : ""}. How does that sound?`;
      notes = `Brand offer (${sym}${extractedBudget.toLocaleString()}) is between floor (${sym}${pkgFloor.toLocaleString()}) and target (${sym}${pkgTarget.toLocaleString()}). Countering halfway at ${sym}${counterQuote.toLocaleString()}.`;
    } else if (extractedBudget !== null && extractedBudget >= pkgTarget) {
      counterQuote = extractedBudget;
      replyBody = `Hey ${firstName}! ${sym}${extractedBudget.toLocaleString()} works well within my rate card for ${deliverables.join(" + ") || "the campaign"}. Could you send over the creative brief and confirm whether you need any paid usage or exclusivity rights so I can lock in the dates?`;
      notes = `Brand budget (${sym}${extractedBudget.toLocaleString()}) meets/exceeds target (${sym}${pkgTarget.toLocaleString()}). Confirming scope before locking deal.`;
    } else {
      // Brand asked for rate card directly
      replyBody = `Thanks for reaching out, ${firstName}! For ${deliverables.join(" + ") || "a dedicated Instagram Reel"}, my standard rate is ${sym}${pkgTarget.toLocaleString()} (with ~${profile.avgReelViews.toLocaleString()} avg Reel views & ${profile.engagementRate}% engagement). Does that align with your campaign budget, and will you need paid usage/whitelisting?`;
      notes = `Brand asked for rates directly. Quoting target rate ${sym}${pkgTarget.toLocaleString()} (floor ${sym}${pkgFloor.toLocaleString()} kept private).`;
    }

    return {
      intent: "negotiation",
      confidence: 0.91,
      quotedTotal: counterQuote,
      suggestedReply: replyBody,
      strategyNotes: notes,
      extractedDeal: {
        brandName: extractedBrand,
        contactEmail: extractedEmail,
        deliverables:
          deliverables.length > 0 ? deliverables : ["1x Dedicated Instagram Reel"],
        proposedBudget: extractedBudget,
        usageRightsRequested,
        exclusivityRequested,
        timeline,
        stage: extractedBudget !== null ? "negotiating" : "quoted",
      },
    };
  }

  // 6. Initial brand inquiry without budget/rates yet -> Auto-qualify!
  return {
    intent: "brand_deal",
    confidence: 0.95,
    quotedTotal: null,
    suggestedReply: `Hey ${firstName}! Thanks so much for reaching out — I'd love to learn more about partnering with ${extractedBrand ?? "your team"}. Could you share the deliverables you have in mind, your target posting timeline, whether you'll need paid usage/whitelisting rights, and the budget range allocated for this campaign?`,
    strategyNotes:
      "Initial brand inquiry without budget or full scope. Qualifying lead automatically without quoting rates yet.",
    extractedDeal: {
      brandName: extractedBrand,
      contactEmail: extractedEmail,
      deliverables,
      proposedBudget: null,
      usageRightsRequested,
      exclusivityRequested,
      timeline,
      stage: "qualifying",
    },
  };
}

export async function generateNegotiationDecision(
  input: GenerateReplyInput
): Promise<AgentDecision> {
  let core: Omit<
    AgentDecision,
    "requiresApproval" | "approvalReason" | "provider"
  > | null = null;
  let provider: "gemini" | "demo" = "demo";

  if (process.env.GEMINI_API_KEY?.trim()) {
    try {
      core = await runGeminiAgent(input);
      if (core && core.suggestedReply) {
        provider = "gemini";
      }
    } catch (err) {
      console.warn("Gemini agent fallback to demo mode:", err);
      core = null;
    }
  }

  if (!core) {
    core = runDemoAgent(input);
    provider = "demo";
  }

  const policy = evaluateApprovalPolicy({
    profile: input.profile,
    intent: core.intent,
    confidence: core.confidence,
    suggestedReply: core.suggestedReply,
    quotedTotal: core.quotedTotal,
    extractedDeal: core.extractedDeal,
    inboundText: input.inboundText,
  });

  return {
    ...core,
    requiresApproval: policy.requiresApproval,
    approvalReason: policy.approvalReason,
    provider,
  };
}
