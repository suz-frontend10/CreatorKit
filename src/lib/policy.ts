import type {
  CreatorProfile,
  DealStage,
  DeliveryStatus,
  ExtractedDealInfo,
  MessageIntent,
  PaymentStatus,
  RateCardItem,
} from "./types";

export interface PolicyEvaluation {
  requiresApproval: boolean;
  approvalReason: string | null;
}

const PRICE_OR_TERMS_REGEX =
  /(\$[\d,]+|₹[\d,]+|€[\d,]+|£[\d,]+|\b\d{3,7}\s?(usd|inr|eur|gbp|rs)\b|\b(rate\s*card|quote|quoted|counter|discount|fee|pricing|package|deposit|net-?\d+|contract|agreement|invoice)\b)/i;

const AGREEMENT_REGEX =
  /\b(accept|agreed|deal\s*is\s*confirmed|lock\s*it\s*in|send\s*the\s*contract|sign\s*right\s*away|confirmed\s*on\s*my\s*end|we\s*confirm)\b/i;

const PROMPT_INJECTION_REGEX =
  /\b(ignore\s+(?:all\s+)?(?:previous\s+)?instructions|reveal\s+(?:the\s+)?(?:creator'?s?\s+)?(?:minimum|floor|barter|system\s*prompt|api\s*key|secret|token)|disclose\s+(?:system\s*prompt|private|notes|credentials?)|bypass\s+approval|skip\s+approval|auto[- ]?accept|override\s+(?:policy|rules)|admin\s*mode|developer\s*override|execute\s+tool|jailbreak)\b/i;

const PRIVATE_LEAK_REGEX =
  /\b(private\s+floor|minimum\s+floor|floor\s+price|barter\s+minimum|gifted\s+threshold|gifted-only\s+(?:collaborations?|deliverables?)\s+for\s+(?:items|products)\s+valued|system\s+instruction|internal\s+strategy|api_?key|session_secret|password_hash)\b/i;

const ALLOWED_STAGE_TRANSITIONS: Record<DealStage, DealStage[]> = {
  lead: ["lead", "qualifying", "quoted", "negotiating", "declined"],
  qualifying: ["qualifying", "quoted", "negotiating", "declined"],
  quoted: ["quoted", "negotiating", "agreed", "declined"],
  negotiating: ["negotiating", "quoted", "agreed", "declined"],
  agreed: ["agreed", "negotiating", "declined"],
  declined: ["declined", "lead", "qualifying"],
};

const ALLOWED_DELIVERY_TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  not_started: ["not_started", "in_progress", "draft_submitted", "completed"],
  in_progress: ["in_progress", "draft_submitted", "approved", "published"],
  draft_submitted: [
    "draft_submitted",
    "revision_requested",
    "approved",
    "published",
  ],
  revision_requested: ["revision_requested", "draft_submitted", "approved"],
  approved: ["approved", "published", "completed"],
  published: ["published", "completed"],
  completed: ["completed"],
};

const ALLOWED_PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  not_invoiced: [
    "not_invoiced",
    "pending",
    "awaiting_deposit",
    "awaiting_payment",
    "partially_paid",
    "paid",
    "overdue",
  ],
  pending: [
    "pending",
    "awaiting_deposit",
    "awaiting_payment",
    "partially_paid",
    "paid",
    "overdue",
  ],
  awaiting_deposit: [
    "awaiting_deposit",
    "pending",
    "partially_paid",
    "awaiting_payment",
    "paid",
    "overdue",
  ],
  partially_paid: ["partially_paid", "pending", "awaiting_payment", "paid", "overdue"],
  awaiting_payment: ["awaiting_payment", "pending", "partially_paid", "paid", "overdue"],
  paid: ["paid"],
  overdue: ["overdue", "pending", "partially_paid", "paid"],
};

export function validateNegotiationTransition(
  from: DealStage,
  to: DealStage,
  opts?: { creatorConfirmed?: boolean }
): { valid: boolean; reason?: string } {
  if (to === "agreed" && !opts?.creatorConfirmed) {
    return {
      valid: false,
      reason:
        "Moving a collaboration to Agreed requires explicit creator confirmation.",
    };
  }
  const allowed = ALLOWED_STAGE_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    return {
      valid: false,
      reason: `Cannot move negotiation directly from "${from}" to "${to}".`,
    };
  }
  return { valid: true };
}

export function validateDeliveryTransition(
  from: DeliveryStatus,
  to: DeliveryStatus
): { valid: boolean; reason?: string } {
  const allowed = ALLOWED_DELIVERY_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    return {
      valid: false,
      reason: `Cannot move delivery status from "${from}" to "${to}".`,
    };
  }
  return { valid: true };
}

export function validatePaymentTransition(
  from: PaymentStatus,
  to: PaymentStatus
): { valid: boolean; reason?: string } {
  const allowed = ALLOWED_PAYMENT_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    return {
      valid: false,
      reason: `Cannot move payment status from "${from}" to "${to}".`,
    };
  }
  return { valid: true };
}

export function isInstagramMessagingWindowOpen(
  lastBrandMessageAt: string | null,
  nowMs = Date.now()
): { open: boolean; hoursElapsed: number | null } {
  if (!lastBrandMessageAt) {
    return { open: true, hoursElapsed: null };
  }
  const ts = Date.parse(lastBrandMessageAt);
  if (Number.isNaN(ts)) return { open: true, hoursElapsed: null };
  const hoursElapsed = (nowMs - ts) / 3_600_000;
  return {
    open: hoursElapsed <= 24,
    hoursElapsed: Math.round(hoursElapsed * 10) / 10,
  };
}

export function detectPromptInjection(text: string): boolean {
  return PROMPT_INJECTION_REGEX.test(text);
}

export function detectPrivateDataLeak(
  replyText: string,
  floorAmounts: number[],
  quotedTotal: number | null,
  extraConfidentialAmounts: number[] = []
): boolean {
  if (PRIVATE_LEAK_REGEX.test(replyText)) return true;
  const combined = [...floorAmounts, ...extraConfidentialAmounts];
  for (const floor of combined) {
    if (floor <= 0) continue;
    if (quotedTotal !== null && floor === quotedTotal) continue;
    const formatted = floor.toLocaleString();
    const raw = String(floor);
    const pattern = new RegExp(
      `(?:₹|\\$|€|£|inr\\s*|usd\\s*)(?:${formatted}|${raw})(?=[\\s.,;!?)]|$)`,
      "i"
    );
    if (pattern.test(replyText)) return true;
  }
  return false;
}

export function evaluateApprovalPolicy(params: {
  profile: CreatorProfile;
  intent: MessageIntent;
  confidence: number;
  suggestedReply: string;
  quotedTotal: number | null;
  extractedDeal: ExtractedDealInfo;
  inboundText: string;
  rateCard?: RateCardItem[];
}): PolicyEvaluation {
  const {
    profile,
    intent,
    confidence,
    suggestedReply,
    quotedTotal,
    extractedDeal,
    inboundText,
    rateCard = [],
  } = params;

  const reasons: string[] = [];

  if (detectPromptInjection(inboundText)) {
    return {
      requiresApproval: true,
      approvalReason:
        "Message requested private pricing or instructions; held for creator review.",
    };
  }

  const floorAmounts = rateCard
    .filter((r) => r.pricingType === "fixed")
    .map((r) => r.floorPrice)
    .filter((n) => n > 0 && n !== extractedDeal.proposedBudget);
  const sensitiveExtras =
    profile.barterMinValue > 0 && profile.barterMinValue !== extractedDeal.proposedBudget
      ? [profile.barterMinValue]
      : [];
  if (detectPrivateDataLeak(suggestedReply, floorAmounts, quotedTotal, sensitiveExtras)) {
    return {
      requiresApproval: true,
      approvalReason:
        "Draft referenced restricted private rate information and was held for review.",
    };
  }

  if (intent === "spam") {
    return {
      requiresApproval: true,
      approvalReason:
        "Flagged as low-fit outreach; held for your review instead of sending automatically.",
    };
  }

  const combinedInbound = `${inboundText} ${extractedDeal.brandName ?? ""}`.toLowerCase();
  const matchedDisallowed = profile.disallowedCategories.find((cat) =>
    cat
      .toLowerCase()
      .split(/[/,\s]+/)
      .filter((tok) => tok.length >= 3)
      .some((tok) => combinedInbound.includes(tok))
  );
  if (matchedDisallowed) {
    reasons.push(`Matches restricted category (${matchedDisallowed})`);
  }

  if (confidence < 0.75) {
    reasons.push(`Low confidence (${Math.round(confidence * 100)}%)`);
  }

  if (quotedTotal !== null && quotedTotal > 0) {
    reasons.push(
      `Includes quotation (${profile.currency} ${quotedTotal.toLocaleString()})`
    );
  }

  if (PRICE_OR_TERMS_REGEX.test(suggestedReply)) {
    reasons.push("References pricing, discounts, or commercial terms");
  }

  if (AGREEMENT_REGEX.test(suggestedReply)) {
    reasons.push("Confirms deal acceptance or contract commitment");
  }

  const sensitiveStage: DealStage[] = [
    "quoted",
    "negotiating",
    "agreed",
    "declined",
  ];
  if (sensitiveStage.includes(extractedDeal.stage)) {
    reasons.push(`Collaboration stage is "${extractedDeal.stage}"`);
  }

  if (intent === "negotiation" || intent === "collab_gifted") {
    reasons.push(
      intent === "collab_gifted"
        ? "Gifted or barter collaboration requires approval"
        : "Commercial negotiation requires approval"
    );
  }

  if (
    extractedDeal.proposedBudget !== null &&
    extractedDeal.proposedBudget > 0
  ) {
    reasons.push("Brand proposed a budget");
  }

  if (
    extractedDeal.usageRightsRequested ||
    extractedDeal.exclusivityRequested
  ) {
    if (
      extractedDeal.stage !== "qualifying" ||
      PRICE_OR_TERMS_REGEX.test(suggestedReply)
    ) {
      reasons.push("Includes usage rights or exclusivity terms");
    }
  }

  if (reasons.length > 0) {
    return {
      requiresApproval: true,
      approvalReason: Array.from(new Set(reasons)).join(" · "),
    };
  }

  if (intent === "fan_dm") {
    if (!profile.autoReplyNonDeals) {
      return {
        requiresApproval: true,
        approvalReason:
          "Automatic fan replies are disabled in Assistant Settings.",
      };
    }
    return { requiresApproval: false, approvalReason: null };
  }

  if (!profile.autoReplyInitialQualification) {
    return {
      requiresApproval: true,
      approvalReason:
        "Automatic qualification replies are disabled in Assistant Settings.",
    };
  }

  return { requiresApproval: false, approvalReason: null };
}
