import type {
  CreatorProfile,
  DealStage,
  ExtractedDealInfo,
  MessageIntent,
  RateCardItem,
} from "./types";

export interface PolicyEvaluation {
  requiresApproval: boolean;
  approvalReason: string | null;
}

export interface PackageEstimate {
  targetTotal: number;
  floorTotal: number;
  matchedItems: string[];
}

const PRICE_OR_TERMS_REGEX =
  /(\$[\d,]+|₹[\d,]+|\b\d{3,6}\s?(usd|inr|eur|gbp)\b|\b(rate\s*card|quote|quoted|counter|discount|fee|pricing|package|deposit|net-?\d+|contract|agreement|invoice)\b)/i;

const AGREEMENT_REGEX =
  /\b(accept|agreed|deal\s*is\s*confirmed|lock\s*it\s*in|send\s*the\s*contract|sign\s*right\s*away|confirmed\s*on\s*my\s*end)\b/i;

export function calculatePackageEstimate(
  text: string,
  rateCard: RateCardItem[]
): PackageEstimate {
  const lower = text.toLowerCase();
  const enabled = rateCard.filter((r) => r.enabled);
  const byCode = new Map(enabled.map((r) => [r.code.toUpperCase(), r]));

  let targetTotal = 0;
  let floorTotal = 0;
  const matchedItems: string[] = [];

  const reelQtyMatch = lower.match(/(\d+)\s*(x\s*)?(ig\s*)?reels?\b/);
  const reelCount = reelQtyMatch
    ? Math.min(10, Math.max(1, Number(reelQtyMatch[1])))
    : /\breels?\b/.test(lower)
      ? 1
      : 0;
  const reelItem = byCode.get("IG_REEL");
  if (reelCount > 0 && reelItem) {
    targetTotal += reelItem.targetPrice * reelCount;
    floorTotal += reelItem.floorPrice * reelCount;
    matchedItems.push(`${reelCount}x ${reelItem.name}`);
  }

  const storyItem = byCode.get("IG_STORY_SET");
  if (/\bstor(y|ies)\b/.test(lower) && storyItem) {
    const storySetMatch = lower.match(/(\d+)\s*story\s*sets?/);
    const setCount = storySetMatch ? Math.min(5, Math.max(1, Number(storySetMatch[1]))) : 1;
    targetTotal += storyItem.targetPrice * setCount;
    floorTotal += storyItem.floorPrice * setCount;
    matchedItems.push(`${setCount}x ${storyItem.name}`);
  }

  const carouselItem = byCode.get("IG_CAROUSEL");
  if (/\b(carousel|static\s*post|feed\s*post|ig\s*post)\b/.test(lower) && carouselItem) {
    targetTotal += carouselItem.targetPrice;
    floorTotal += carouselItem.floorPrice;
    matchedItems.push(`1x ${carouselItem.name}`);
  }

  const usageItem = byCode.get("USAGE_30D");
  if (
    /\b(usage|whitelist|whitelisting|spark\s*ads?|paid\s*ads?|boost|ad\s*rights)\b/.test(lower) &&
    usageItem
  ) {
    const monthsMatch = lower.match(/(\d+)\s*(day|month)/);
    let multiplier = 1;
    if (monthsMatch) {
      const val = Number(monthsMatch[1]);
      multiplier = monthsMatch[2].startsWith("month")
        ? Math.max(1, Math.min(12, val))
        : Math.max(1, Math.min(12, Math.ceil(val / 30)));
    }
    targetTotal += usageItem.targetPrice * multiplier;
    floorTotal += usageItem.floorPrice * multiplier;
    matchedItems.push(`${multiplier * 30}d ${usageItem.name}`);
  }

  const exclItem = byCode.get("EXCLUSIVITY_30D");
  if (/\b(exclusiv|non-?compete|category\s*lock)\b/.test(lower) && exclItem) {
    targetTotal += exclItem.targetPrice;
    floorTotal += exclItem.floorPrice;
    matchedItems.push(`30d ${exclItem.name}`);
  }

  return { targetTotal, floorTotal, matchedItems };
}

export function evaluateApprovalPolicy(params: {
  profile: CreatorProfile;
  intent: MessageIntent;
  confidence: number;
  suggestedReply: string;
  quotedTotal: number | null;
  extractedDeal: ExtractedDealInfo;
  inboundText: string;
}): PolicyEvaluation {
  const {
    profile,
    intent,
    confidence,
    suggestedReply,
    quotedTotal,
    extractedDeal,
    inboundText,
  } = params;

  const reasons: string[] = [];

  if (intent === "spam") {
    return {
      requiresApproval: true,
      approvalReason: "Flagged as low-value/spam; held for creator review instead of auto-replying.",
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
    reasons.push(`Low agent confidence (${Math.round(confidence * 100)}%)`);
  }

  if (quotedTotal !== null && quotedTotal > 0) {
    reasons.push(`Quotes pricing (${profile.currency} ${quotedTotal.toLocaleString()})`);
  }

  if (PRICE_OR_TERMS_REGEX.test(suggestedReply)) {
    reasons.push("Reply mentions pricing, rate card, or commercial terms");
  }

  if (AGREEMENT_REGEX.test(suggestedReply)) {
    reasons.push("Reply confirms or accepts deal terms");
  }

  const sensitiveStage: DealStage[] = ["quoted", "negotiating", "agreed", "declined"];
  if (sensitiveStage.includes(extractedDeal.stage)) {
    reasons.push(`Deal stage is "${extractedDeal.stage}"`);
  }

  if (intent === "negotiation" || intent === "collab_gifted") {
    reasons.push(`Intent "${intent}" requires creator sign-off`);
  }

  if (extractedDeal.proposedBudget !== null && extractedDeal.proposedBudget > 0) {
    reasons.push("Brand proposed a specific budget");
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

  // Non-deals (fan DM)
  if (intent === "fan_dm") {
    if (!profile.autoReplyNonDeals) {
      return {
        requiresApproval: true,
        approvalReason: "Auto-reply for non-deal DMs is turned off in settings.",
      };
    }
    return { requiresApproval: false, approvalReason: null };
  }

  // Initial qualification / follow-up
  if (!profile.autoReplyInitialQualification) {
    return {
      requiresApproval: true,
      approvalReason: "Auto-reply for initial lead qualification is turned off in settings.",
    };
  }

  return { requiresApproval: false, approvalReason: null };
}
