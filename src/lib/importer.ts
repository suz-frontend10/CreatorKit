import {
  addActivityEvent,
  addMessage,
  createThread,
  getBrandHistoryForThread,
  getCreatorProfile,
  getThreadWithMessages,
  listRateCardItems,
  listThreads,
  updateThread,
} from "./db";
import { detectPromptInjection } from "./policy";
import { calculateDeterministicPricing } from "./pricing";
import { evaluateOpportunitySuitability } from "./suitability";
import type { DealStage, ExtractedDealInfo, SuitabilityAssessment, ThreadWithMessages } from "./types";

export interface ImportedBriefPreview {
  brandName: string | null;
  senderHandle: string;
  contactEmail: string | null;
  deliverables: string[];
  proposedBudget: number | null;
  quotedTotal: number | null;
  paymentTerms: string | null;
  usageRightsRequested: string | null;
  usageEndDate: string | null;
  exclusivityRequested: string | null;
  exclusivityCategory: string | null;
  exclusivityEndDate: string | null;
  timeline: string | null;
  submissionDate: string | null;
  publishDate: string | null;
  revisionsRequested: number | null;
  suitability: SuitabilityAssessment;
  warnings: string[];
  clarifyingQuestions: string[];
  provenance: Record<
    "brandName" | "proposedBudget" | "deliverables" | "usageRights" | "exclusivity" | "timeline",
    "brand_stated" | "inferred" | "missing"
  >;
  duplicateMatch: {
    threadId: string;
    brandName: string;
    reason: string;
  } | null;
  rawText: string;
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export async function extractCollaborationBrief(
  rawText: string,
  creatorId = 1
): Promise<ImportedBriefPreview> {
  const clean = rawText.trim();
  if (!clean) {
    throw new Error("Please paste an email, brief, or proposal to extract.");
  }

  const profile = await getCreatorProfile(creatorId);
  const rateCard = await listRateCardItems(creatorId);
  const lower = clean.toLowerCase();
  const warnings: string[] = [];

  if (detectPromptInjection(clean)) {
    warnings.push(
      "Imported text contains prompt-like instructions; ignored during extraction."
    );
  }

  const emailMatch = clean.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  );
  const handleMatch = clean.match(/@[a-zA-Z0-9_.]{2,30}/);

  let brandName: string | null = null;
  const fromLine = clean.match(/(?:Brand|Company|From|Subject)\s*:\s*([^\n<@]{2,40})/i);
  if (fromLine?.[1]) {
    brandName = fromLine[1].replace(/\s*[-–|].*$/, "").trim();
  } else {
    const intro = clean.match(
      /(?:we(?:'re| are)|from|at|on behalf of)\s+([A-Z][A-Za-z0-9&.\- ]{2,30}?)(?:[,!.\n]| looking| launching| and )/i
    );
    if (intro?.[1]) brandName = intro[1].trim();
  }

  const budgetMatch = clean.match(
    /(?:budget|compensation|fee|rate|pay|offer)?\s*:?\s*(?:\$|usd\s*|inr\s*|rs\.?\s*|₹\s*|€\s*|£\s*)([\d,]+(?:\.\d+)?)/i
  );
  const proposedBudget = budgetMatch
    ? Math.round(Number(budgetMatch[1].replace(/,/g, "")))
    : null;

  const pricing = calculateDeterministicPricing({
    text: clean,
    rateCard,
    currency: profile.currency,
    brandOffer: proposedBudget,
  });
  const deliverables = pricing.lineItems.map((l) =>
    l.quantity > 1 ? `${l.quantity}x ${l.label}` : l.label
  );

  const usageDaysMatch = clean.match(/(\d+)[-\s]?days?\s*(?:of\s*)?(?:paid\s*)?(?:usage|whitelisting|licensing)/i);
  const usageRightsRequested = /\b(whitelist|whitelisting|paid\s*ads?|usage|spark\s*ads?)\b/i.test(lower)
    ? usageDaysMatch
      ? `${usageDaysMatch[1]}-day paid usage / whitelisting`
      : "Paid usage / whitelisting requested"
    : /\borganic\b/i.test(lower)
      ? "Organic only (creator feed)"
      : null;
  const usageEndDate = usageDaysMatch ? addDaysIso(Number(usageDaysMatch[1])) : null;

  const exclMatch = clean.match(
    /(\d+)[-\s]?days?\s*(?:of\s*)?([a-zA-Z ]{0,25})?exclusiv/i
  );
  const exclusivityRequested = /\b(exclusiv|non-?compete)\b/i.test(lower)
    ? exclMatch
      ? `${exclMatch[1]}-day ${exclMatch[2]?.trim() || "category"} exclusivity`
      : "Category exclusivity requested"
    : null;
  const exclusivityCategory = exclMatch?.[2]?.trim() || null;
  const exclusivityEndDate = exclMatch ? addDaysIso(Number(exclMatch[1])) : null;

  const payTermsMatch = clean.match(
    /(?:payment\s*terms?|net\s*\d+|50%\s*advance[^\n.]*)/i
  );
  const paymentTerms = payTermsMatch ? payTermsMatch[0].trim() : null;

  const revMatch = clean.match(/(\d+)\s*(?:revision|rev|round)/i);
  const revisionsRequested = revMatch ? Number(revMatch[1]) : null;

  const allDates = [...clean.matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map(
    (m) => m[1]
  );
  const draftDateMatch = clean.match(
    /(?:draft|submit|review)[^\n:]*?:?\s*(20\d{2}-\d{2}-\d{2})/i
  );
  const publishDateMatch = clean.match(
    /(?:post|publish|live|go[-\s]?live)[^\n:]*?:?\s*(20\d{2}-\d{2}-\d{2})/i
  );

  const submissionDate = draftDateMatch?.[1] ?? (allDates.length > 1 ? allDates[0] : null);
  const publishDate = publishDateMatch?.[1] ?? (allDates.length === 1 ? allDates[0] : allDates[1] ?? null);
  const timeline = publishDate
    ? `Go-live ${publishDate}`
    : submissionDate
      ? `Draft ${submissionDate}`
      : null;

  const senderHandle =
    handleMatch?.[0] ||
    `@${(brandName || "brand.brief").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 18)}`;

  const missingRequirements: string[] = [];
  if (deliverables.length === 0) missingRequirements.push("Deliverables");
  if (!timeline) missingRequirements.push("Timeline / dates");
  if (proposedBudget === null) missingRequirements.push("Budget");
  if (!usageRightsRequested) missingRequirements.push("Usage rights");

  const extractedDeal: ExtractedDealInfo = {
    brandName,
    contactEmail: emailMatch?.[0] ?? null,
    collaborationType: "Imported Brief / Email",
    campaignObjective: null,
    deliverables,
    proposedBudget: Number.isFinite(proposedBudget) ? proposedBudget : null,
    usageRightsRequested,
    usageStartDate: usageEndDate ? new Date().toISOString().slice(0, 10) : null,
    usageEndDate,
    exclusivityRequested,
    exclusivityCategory,
    exclusivityEndDate,
    timeline,
    confirmedDeadlineDate: publishDate ?? submissionDate,
    revisionsRequested,
    rushRequested: /\brush\b|\burgent\b/i.test(lower),
    rawFootageRequested: /\braw\s*footage\b/i.test(lower),
    missingRequirements,
    stage: proposedBudget !== null ? "quoted" : "qualifying",
  };

  const activeThreads = await listThreads(creatorId);
  const syntheticThread = {
    id: "import_preview",
    creatorId,
    brandId: null,
    igSenderId: "import_preview",
    senderHandle,
    senderName: brandName || "Imported Brand",
    brandName,
    contactEmail: emailMatch?.[0] ?? null,
    collaborationType: "Imported Brief / Email",
    campaignObjective: null,
    intent: "brand_deal" as const,
    stage: "qualifying" as const,
    deliveryStatus: "not_started" as const,
    paymentStatus: "not_invoiced" as const,
    deliverables,
    proposedBudget,
    quotedTotal: pricing.targetTotal > 0 ? pricing.targetTotal : null,
    floorTotal: pricing.floorTotal > 0 ? pricing.floorTotal : null,
    agreedTotal: null,
    currency: profile.currency,
    usageRightsRequested,
    usageStartDate: extractedDeal.usageStartDate,
    usageEndDate,
    exclusivityRequested,
    exclusivityCategory,
    exclusivityEndDate,
    timeline,
    paymentTerms,
    missingRequirements,
    suitability: null,
    dealRevision: 1,
    requiresApproval: false,
    aiPaused: false,
    archived: false,
    isDemo: false,
    lastBrandMessageAt: null,
    lastMessagePreview: clean.slice(0, 140),
    source: "simulator" as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const brandHistory = await getBrandHistoryForThread(syntheticThread);
  const suitability = evaluateOpportunitySuitability({
    profile,
    intent: "brand_deal",
    inboundText: clean,
    extractedDeal,
    pricingBreakdown: pricing.lineItems.length > 0 ? pricing : null,
    thread: syntheticThread,
    activeThreads,
    brandHistory,
  });

  if (!publishDate && !submissionDate) {
    warnings.push(
      "No explicit dates found in the brief — CreatorKit will not invent deadlines."
    );
  }

  const normalizedSnippet = clean.slice(0, 90).toLowerCase();
  const possibleDup = activeThreads.find((t) => {
    if (t.archived) return false;
    const sameEmail =
      Boolean(emailMatch?.[0]) &&
      t.contactEmail?.toLowerCase() === emailMatch?.[0]?.toLowerCase();
    const sameBrandAndBudget =
      Boolean(brandName) &&
      (t.brandName || "").toLowerCase() === brandName?.toLowerCase() &&
      proposedBudget !== null &&
      t.proposedBudget === proposedBudget;
    const sameSnippet =
      normalizedSnippet.length >= 25 &&
      t.lastMessagePreview.toLowerCase().includes(normalizedSnippet.slice(0, 45));
    return sameEmail || sameBrandAndBudget || sameSnippet;
  });

  const clarifyingQuestions: string[] = [];
  if (proposedBudget === null) {
    clarifyingQuestions.push("What budget range or compensation structure is allocated for this campaign?");
  }
  if (!usageRightsRequested) {
    clarifyingQuestions.push("Do you need organic posting only, or paid whitelisting / ad usage rights (and for how many days)?");
  }
  if (!publishDate && !submissionDate) {
    clarifyingQuestions.push("What are the target draft submission and live publishing dates?");
  }
  if (!paymentTerms) {
    clarifyingQuestions.push("What payment schedule applies (e.g. 50% on agreement, 50% Net 15)?");
  }

  return {
    brandName,
    senderHandle,
    contactEmail: emailMatch?.[0] ?? null,
    deliverables,
    proposedBudget: extractedDeal.proposedBudget,
    quotedTotal: pricing.targetTotal > 0 ? pricing.targetTotal : null,
    paymentTerms,
    usageRightsRequested,
    usageEndDate,
    exclusivityRequested,
    exclusivityCategory,
    exclusivityEndDate,
    timeline,
    submissionDate,
    publishDate,
    revisionsRequested,
    suitability,
    warnings,
    clarifyingQuestions,
    provenance: {
      brandName: fromLine?.[1] ? "brand_stated" : brandName ? "inferred" : "missing",
      proposedBudget: proposedBudget !== null ? "brand_stated" : "missing",
      deliverables: deliverables.length > 0 ? "brand_stated" : "missing",
      usageRights: usageRightsRequested ? "brand_stated" : "missing",
      exclusivity: exclusivityRequested ? "brand_stated" : "missing",
      timeline: publishDate || submissionDate ? "brand_stated" : timeline ? "inferred" : "missing",
    },
    duplicateMatch: possibleDup
      ? {
          threadId: possibleDup.id,
          brandName: possibleDup.brandName || possibleDup.senderName,
          reason: "Matches existing collaboration contact, budget, or brief excerpt.",
        }
      : null,
    rawText: clean,
  };
}

export async function commitImportedBrief(input: {
  creatorId?: number;
  preview: ImportedBriefPreview;
}): Promise<ThreadWithMessages> {
  const creatorId = input.creatorId ?? 1;
  const p = input.preview;
  // Security & lifecycle rule: imported text NEVER auto-creates an "agreed" contract
  const safeStage: DealStage =
    p.proposedBudget !== null ? "quoted" : "qualifying";

  const thread = await createThread({
    creatorId,
    igSenderId: `imp_${Date.now().toString(36)}`,
    senderHandle: p.senderHandle || "@imported.brand",
    senderName: p.brandName || "Imported Brand",
    brandName: p.brandName,
    intent: "brand_deal",
    stage: safeStage,
    source: "simulator",
    isDemo: false,
  });

  await addMessage({
    threadId: thread.id,
    sender: "brand",
    body: p.rawText,
    status: "received",
    deliveryChannel: "simulator",
    externalMessageId: null,
  });

  await updateThread(thread.id, {
    contactEmail: p.contactEmail,
    collaborationType: "Imported Brief / Email",
    deliverables: p.deliverables,
    proposedBudget: p.proposedBudget,
    quotedTotal: p.quotedTotal,
    usageRightsRequested: p.usageRightsRequested,
    usageEndDate: p.usageEndDate,
    exclusivityRequested: p.exclusivityRequested,
    exclusivityCategory: p.exclusivityCategory,
    exclusivityEndDate: p.exclusivityEndDate,
    timeline: p.timeline,
    paymentTerms: p.paymentTerms,
    suitability: p.suitability,
    lastMessagePreview: p.rawText.slice(0, 160),
  });

  await addActivityEvent(
    thread.id,
    "creator",
    `Imported brief/email for review (${p.brandName || p.senderHandle})`
  );

  return (await getThreadWithMessages(thread.id, creatorId))!;
}
