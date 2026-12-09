import type {
  CreatorProfile,
  PricingBreakdown,
  RateCardItem,
} from "./types";

const SUPPORTED_CURRENCIES = new Set(["INR", "USD", "EUR", "GBP"]);

export function validateRateItemInput(
  item: Pick<
    RateCardItem,
    "name" | "code" | "targetPrice" | "floorPrice" | "pricingType" | "currency"
  >
): string | null {
  if (!item.name.trim()) return "Deliverable or add-on name is required.";
  if (!item.code.trim()) return "Code is required.";
  if (!SUPPORTED_CURRENCIES.has(item.currency.toUpperCase())) {
    return `Unsupported currency: ${item.currency}`;
  }
  if (!Number.isFinite(item.targetPrice) || item.targetPrice < 0) {
    return "Target rate must be zero or positive.";
  }
  if (!Number.isFinite(item.floorPrice) || item.floorPrice < 0) {
    return "Private floor rate must be zero or positive.";
  }
  if (item.floorPrice > item.targetPrice) {
    return "Private floor rate cannot exceed target rate.";
  }
  if (item.pricingType === "percent" && item.targetPrice > 500) {
    return "Percentage add-on cannot exceed 500%.";
  }
  return null;
}

function toMinorUnits(majorAmount: number): number {
  return Math.round(majorAmount * 100);
}

function toMajorUnits(minorAmount: number): number {
  return Math.round(minorAmount / 100);
}

function parseMonthsMultiplier(text: string): number {
  const match = text.match(/(\d+)\s*(day|days|week|weeks|month|months)/i);
  if (!match) return 1;
  const val = Math.max(1, Number(match[1]));
  const unit = match[2].toLowerCase();
  if (unit.startsWith("month")) return Math.min(12, val);
  if (unit.startsWith("week")) return Math.min(12, Math.max(1, Math.ceil(val / 4)));
  return Math.min(12, Math.max(1, Math.ceil(val / 30)));
}

export function calculateDeterministicPricing(params: {
  text: string;
  rateCard: RateCardItem[];
  currency: string;
  brandOffer?: number | null;
  revisionsRequested?: number | null;
  rushRequested?: boolean;
  rawFootageRequested?: boolean;
}): PricingBreakdown {
  const {
    text,
    rateCard,
    currency,
    brandOffer = null,
    revisionsRequested = null,
    rushRequested = false,
    rawFootageRequested = false,
  } = params;

  const lower = text.toLowerCase();
  const enabled = rateCard.filter((r) => r.enabled);
  const byCode = new Map(enabled.map((r) => [r.code.toUpperCase(), r]));

  let baseTargetMinor = 0;
  let baseFloorMinor = 0;
  const lineItems: PricingBreakdown["lineItems"] = [];

  // 1. Deliverables
  const reelQtyMatch = lower.match(/(\d+)\s*(?:x\s*)?(?:ig\s*|instagram\s*)?reels?\b/);
  const reelCount = reelQtyMatch
    ? Math.min(10, Math.max(1, Number(reelQtyMatch[1])))
    : /\breels?\b/.test(lower)
      ? 1
      : 0;
  const reelItem = byCode.get("IG_REEL");
  if (reelCount > 0 && reelItem) {
    const tMinor = toMinorUnits(reelItem.targetPrice) * reelCount;
    const fMinor = toMinorUnits(reelItem.floorPrice) * reelCount;
    baseTargetMinor += tMinor;
    baseFloorMinor += fMinor;
    lineItems.push({
      label: reelItem.name,
      quantity: reelCount,
      targetAmount: toMajorUnits(tMinor),
      floorAmount: toMajorUnits(fMinor),
    });
  }

  const storySetMatch = lower.match(/(\d+)\s*(?:x\s*)?story\s*sets?/);
  const singleStoryMatch = lower.match(/(\d+)\s*(?:x\s*)?(?:ig\s*)?stor(?:y|ies)\b/);
  const storySetItem = byCode.get("IG_STORY_SET");
  const singleStoryItem = byCode.get("IG_STORY");
  if (/\bstor(?:y|ies)\b/.test(lower)) {
    if (storySetItem && (storySetMatch || !singleStoryItem || Number(singleStoryMatch?.[1] ?? 3) >= 2)) {
      const qty = storySetMatch ? Math.min(5, Math.max(1, Number(storySetMatch[1]))) : 1;
      const tMinor = toMinorUnits(storySetItem.targetPrice) * qty;
      const fMinor = toMinorUnits(storySetItem.floorPrice) * qty;
      baseTargetMinor += tMinor;
      baseFloorMinor += fMinor;
      lineItems.push({
        label: storySetItem.name,
        quantity: qty,
        targetAmount: toMajorUnits(tMinor),
        floorAmount: toMajorUnits(fMinor),
      });
    } else if (singleStoryItem) {
      const qty = singleStoryMatch ? Math.min(10, Math.max(1, Number(singleStoryMatch[1]))) : 1;
      const tMinor = toMinorUnits(singleStoryItem.targetPrice) * qty;
      const fMinor = toMinorUnits(singleStoryItem.floorPrice) * qty;
      baseTargetMinor += tMinor;
      baseFloorMinor += fMinor;
      lineItems.push({
        label: singleStoryItem.name,
        quantity: qty,
        targetAmount: toMajorUnits(tMinor),
        floorAmount: toMajorUnits(fMinor),
      });
    }
  }

  const carouselQtyMatch = lower.match(/(\d+)\s*(?:x\s*)?carousels?\b/);
  const carouselItem = byCode.get("IG_CAROUSEL");
  if (/\bcarousels?\b/.test(lower) && carouselItem) {
    const qty = carouselQtyMatch ? Math.min(5, Math.max(1, Number(carouselQtyMatch[1]))) : 1;
    const tMinor = toMinorUnits(carouselItem.targetPrice) * qty;
    const fMinor = toMinorUnits(carouselItem.floorPrice) * qty;
    baseTargetMinor += tMinor;
    baseFloorMinor += fMinor;
    lineItems.push({
      label: carouselItem.name,
      quantity: qty,
      targetAmount: toMajorUnits(tMinor),
      floorAmount: toMajorUnits(fMinor),
    });
  }

  const staticItem = byCode.get("IG_STATIC");
  if (/\b(static\s*post|feed\s*post|ig\s*post|photo\s*post)\b/.test(lower) && staticItem) {
    const tMinor = toMinorUnits(staticItem.targetPrice);
    const fMinor = toMinorUnits(staticItem.floorPrice);
    baseTargetMinor += tMinor;
    baseFloorMinor += fMinor;
    lineItems.push({
      label: staticItem.name,
      quantity: 1,
      targetAmount: toMajorUnits(tMinor),
      floorAmount: toMajorUnits(fMinor),
    });
  }

  const ugcQtyMatch = lower.match(/(\d+)\s*(?:x\s*)?ugc\b/);
  const ugcItem = byCode.get("UGC_VIDEO");
  if (/\bugc\b/.test(lower) && ugcItem) {
    const qty = ugcQtyMatch ? Math.min(10, Math.max(1, Number(ugcQtyMatch[1]))) : 1;
    const tMinor = toMinorUnits(ugcItem.targetPrice) * qty;
    const fMinor = toMinorUnits(ugcItem.floorPrice) * qty;
    baseTargetMinor += tMinor;
    baseFloorMinor += fMinor;
    lineItems.push({
      label: ugcItem.name,
      quantity: qty,
      targetAmount: toMajorUnits(tMinor),
      floorAmount: toMajorUnits(fMinor),
    });
  }

  // 2. Add-ons (fixed or percentage of base deliverable cost)
  let addonTargetMinor = 0;
  let addonFloorMinor = 0;

  function applyAddon(item: RateCardItem | undefined, qty: number, labelOverride?: string) {
    if (!item || qty <= 0) return;
    let tMinor: number;
    let fMinor: number;
    if (item.pricingType === "percent") {
      const effectiveBaseTarget = baseTargetMinor > 0 ? baseTargetMinor : toMinorUnits(reelItem?.targetPrice ?? 0);
      const effectiveBaseFloor = baseFloorMinor > 0 ? baseFloorMinor : toMinorUnits(reelItem?.floorPrice ?? 0);
      tMinor = Math.round((effectiveBaseTarget * item.targetPrice * qty) / 100);
      fMinor = Math.round((effectiveBaseFloor * item.floorPrice * qty) / 100);
    } else {
      tMinor = toMinorUnits(item.targetPrice) * qty;
      fMinor = toMinorUnits(item.floorPrice) * qty;
    }
    addonTargetMinor += tMinor;
    addonFloorMinor += fMinor;
    lineItems.push({
      label: labelOverride ?? item.name,
      quantity: qty,
      targetAmount: toMajorUnits(tMinor),
      floorAmount: toMajorUnits(fMinor),
    });
  }

  if (/\b(usage|whitelist|whitelisting|spark\s*ads?|paid\s*ads?|boost|ad\s*rights|licensing)\b/.test(lower)) {
    const months = parseMonthsMultiplier(lower);
    const whitelistItem = byCode.get("WHITELISTING_30D");
    const usageItem = byCode.get("USAGE_30D");
    if (/\b(whitelist|whitelisting|partnership\s*ad)\b/.test(lower) && whitelistItem) {
      applyAddon(whitelistItem, months, `${whitelistItem.name} (${months * 30}d)`);
    } else if (usageItem) {
      applyAddon(usageItem, months, `${usageItem.name} (${months * 30}d)`);
    }
  }

  if (/\b(exclusiv|non-?compete|category\s*lock)\b/.test(lower)) {
    const months = parseMonthsMultiplier(lower);
    applyAddon(byCode.get("EXCLUSIVITY_30D"), months, `Category Exclusivity (${months * 30}d)`);
  }

  const revMatch = lower.match(/(\d+)\s*revisions?/);
  const revCount = revisionsRequested ?? (revMatch ? Number(revMatch[1]) : 0);
  if (revCount > 1) {
    applyAddon(byCode.get("EXTRA_REVISION"), revCount - 1);
  }

  if (rushRequested || /\b(rush|urgent|asap|48\s*hours?|within\s*[1-3]\s*days?)\b/.test(lower)) {
    applyAddon(byCode.get("RUSH_DELIVERY"), 1);
  }

  if (rawFootageRequested || /\b(raw\s*footage|raw\s*files?|uncompressed)\b/.test(lower)) {
    applyAddon(byCode.get("RAW_FOOTAGE"), 1);
  }

  const targetTotal = toMajorUnits(baseTargetMinor + addonTargetMinor);
  const floorTotal = toMajorUnits(baseFloorMinor + addonFloorMinor);

  return {
    currency,
    baseMinor: baseTargetMinor,
    addonMinor: addonTargetMinor,
    targetTotal,
    floorTotal,
    brandOffer,
    gapFromTarget: brandOffer !== null ? brandOffer - targetTotal : null,
    gapFromFloor: brandOffer !== null ? brandOffer - floorTotal : null,
    lineItems,
  };
}

export function getPublicRateCard(
  profile: CreatorProfile,
  rateCard: RateCardItem[]
) {
  return {
    handle: profile.handle,
    displayName: profile.displayName,
    niche: profile.niche,
    followers: profile.followers,
    avgReelViews: profile.avgReelViews,
    engagementRate: profile.engagementRate,
    currency: profile.currency,
    paymentTerms: profile.paymentTerms,
    items: rateCard
      .filter((r) => r.enabled)
      .map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        kind: r.kind,
        pricingType: r.pricingType,
        rate: r.targetPrice,
        currency: r.currency,
        unit: r.unit,
        description: r.description,
      })),
  };
}
