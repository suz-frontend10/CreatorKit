import { formatDateInTimezone } from "./timezone";
import type {
  BrandSummary,
  CreatorProfile,
  ExtractedDealInfo,
  MessageIntent,
  PricingBreakdown,
  SuitabilityAssessment,
  Thread,
} from "./types";

const LABELS: Record<SuitabilityAssessment["category"], string> = {
  suitable: "Suitable",
  needs_clarification: "Needs clarification",
  requires_negotiation: "Requires negotiation",
  potential_conflict: "Potential conflict",
  not_aligned: "Not aligned with preferences",
};

export function evaluateOpportunitySuitability(input: {
  profile: CreatorProfile;
  intent: MessageIntent;
  inboundText: string;
  extractedDeal: ExtractedDealInfo;
  pricingBreakdown: PricingBreakdown | null;
  thread: Thread;
  activeThreads?: Thread[];
  brandHistory?: BrandSummary | null;
}): SuitabilityAssessment {
  const reasons: string[] = [];
  const lower = input.inboundText.toLowerCase();

  // 1. Restricted / disallowed category check
  const matchedRestricted = input.profile.disallowedCategories.find((cat) =>
    cat.trim() ? lower.includes(cat.trim().toLowerCase()) : false
  );
  if (matchedRestricted || input.intent === "spam") {
    reasons.push(
      matchedRestricted
        ? `Mentions restricted category "${matchedRestricted}".`
        : "Identified as mass solicitation or off-niche outreach."
    );
    return {
      category: "not_aligned",
      label: LABELS.not_aligned,
      reasons,
    };
  }

  // 2. Exclusivity & scheduling / workload conflict checks
  let hasConflict = false;
  const active = (input.activeThreads ?? []).filter(
    (t) => t.id !== input.thread.id && !t.archived && t.stage !== "declined"
  );

  // Check active exclusivity on confirmed collaborations using creator timezone
  const todayInTz = formatDateInTimezone(new Date(), input.profile.timezone);
  const exclusiveDeals = active.filter(
    (t) =>
      t.stage === "agreed" &&
      (t.exclusivityRequested || t.exclusivityCategory) &&
      (!t.exclusivityEndDate || t.exclusivityEndDate >= todayInTz)
  );
  if (exclusiveDeals.length > 0 && input.extractedDeal.exclusivityRequested) {
    hasConflict = true;
    reasons.push(
      `Active exclusivity clause exists on confirmed deal (${exclusiveDeals
        .map((d) => d.brandName || d.senderName)
        .join(", ")}).`
    );
  } else if (exclusiveDeals.length > 0) {
    const overlap = exclusiveDeals.find((d) => {
      const cat = (d.exclusivityCategory || d.exclusivityRequested || "").toLowerCase();
      const categoryOverlap =
        Boolean(cat) &&
        cat.split(/\s+/).some((w) => w.length > 4 && lower.includes(w));
      const deadlineOverlap =
        Boolean(input.extractedDeal.confirmedDeadlineDate) &&
        Boolean(d.exclusivityEndDate) &&
        (input.extractedDeal.confirmedDeadlineDate ?? "") <=
          (d.exclusivityEndDate ?? "");
      return categoryOverlap || deadlineOverlap;
    });
    if (overlap) {
      hasConflict = true;
      reasons.push(
        `Potential exclusivity overlap with confirmed deal for ${overlap.brandName || overlap.senderName}${
          overlap.exclusivityEndDate ? ` (active through ${overlap.exclusivityEndDate})` : ""
        }.`
      );
    }
  }

  // Check creator unavailability dates & max concurrent active collaborations
  const agreedCount = active.filter((t) => t.stage === "agreed").length;
  if (agreedCount >= input.profile.availability.maxActiveCollabs) {
    hasConflict = true;
    reasons.push(
      `Already managing ${agreedCount} confirmed collaborations (target capacity: ${input.profile.availability.maxActiveCollabs}).`
    );
  }
  if (
    input.extractedDeal.confirmedDeadlineDate &&
    input.profile.availability.unavailableDates.includes(
      input.extractedDeal.confirmedDeadlineDate
    )
  ) {
    hasConflict = true;
    reasons.push(
      `Requested date (${input.extractedDeal.confirmedDeadlineDate}) falls on a marked unavailable date.`
    );
  }
  if (
    input.extractedDeal.confirmedDeadlineDate &&
    !input.profile.availability.workingDays.includes(
      new Date(`${input.extractedDeal.confirmedDeadlineDate}T00:00:00Z`).getUTCDay()
    )
  ) {
    reasons.push(
      `Target date (${input.extractedDeal.confirmedDeadlineDate}) falls outside your usual working days.`
    );
  }

  // Check overdue payment history with repeat brand
  if (input.brandHistory && input.brandHistory.overdueCount > 0) {
    hasConflict = true;
    reasons.push(
      `Brand has ${input.brandHistory.overdueCount} overdue payment record(s) in CreatorKit.`
    );
  }

  if (hasConflict) {
    return {
      category: "potential_conflict",
      label: LABELS.potential_conflict,
      reasons,
    };
  }

  // 3. Pricing & gifted negotiation check
  const offer = input.extractedDeal.proposedBudget;
  const pricing = input.pricingBreakdown;
  if (input.intent === "collab_gifted") {
    reasons.push(
      input.profile.acceptGiftedCollabs
        ? "Gifted/barter collaboration — requires creator verification against minimum product value."
        : "Gifted/barter offer does not match creator preference for paid collaborations."
    );
    return {
      category: input.profile.acceptGiftedCollabs
        ? "requires_negotiation"
        : "not_aligned",
      label: input.profile.acceptGiftedCollabs
        ? LABELS.requires_negotiation
        : LABELS.not_aligned,
      reasons,
    };
  }

  if (offer !== null && pricing && pricing.floorTotal > 0) {
    if (offer < pricing.floorTotal) {
      reasons.push(
        "Proposed budget is below your private minimum rate for the requested deliverables and add-ons."
      );
      return {
        category: "requires_negotiation",
        label: LABELS.requires_negotiation,
        reasons,
      };
    }
    if (offer < pricing.targetTotal) {
      reasons.push(
        "Offer is within an acceptable negotiating range, below your target quotation."
      );
      return {
        category: "requires_negotiation",
        label: LABELS.requires_negotiation,
        reasons,
      };
    }
    reasons.push("Proposed budget meets or exceeds your target rate card.");
  }

  // 4. Missing requirements check
  if (input.extractedDeal.missingRequirements.length > 0) {
    reasons.push(
      `Missing details: ${input.extractedDeal.missingRequirements.join(", ")}.`
    );
    return {
      category: "needs_clarification",
      label: LABELS.needs_clarification,
      reasons,
    };
  }

  if (reasons.length === 0) {
    reasons.push("Scope, timeline, and commercial terms align with your studio settings.");
  }
  return {
    category: "suitable",
    label: LABELS.suitable,
    reasons,
  };
}
