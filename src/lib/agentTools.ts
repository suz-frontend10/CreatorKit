import { Type, type FunctionDeclaration } from "@google/genai";
import { listDealTasks, listPayments, listThreads } from "./db";
import { calculateDeterministicPricing } from "./pricing";
import type {
  BrandSummary,
  CreatorProfile,
  Message,
  RateCardItem,
  Thread,
} from "./types";

export interface AgentToolContext {
  profile: CreatorProfile;
  rateCard: RateCardItem[];
  thread: Thread;
  history: Message[];
  inboundText: string;
  brandHistory?: BrandSummary | null;
}

export const READ_ONLY_TOOL_NAMES = [
  "get_conversation_context",
  "get_creator_preferences",
  "get_brand_history",
  "evaluate_offer_against_rate_card",
  "check_creator_availability",
  "check_usage_exclusivity_conflicts",
  "get_outstanding_payments",
] as const;

export type AllowlistedToolName = (typeof READ_ONLY_TOOL_NAMES)[number];

export function isAllowlistedTool(name: string): name is AllowlistedToolName {
  return (READ_ONLY_TOOL_NAMES as readonly string[]).includes(name);
}

export const AGENT_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_conversation_context",
    description:
      "Retrieve known collaboration metadata and recent conversation messages without confidential minimum prices.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        messageLimit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "get_creator_preferences",
    description:
      "Retrieve creator communication tone, preferred language, negotiation preferences, and restricted categories.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "get_brand_history",
    description:
      "Retrieve recorded past agreements, rates, deliverables, and creator notes for this brand.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "evaluate_offer_against_rate_card",
    description:
      "Deterministically evaluate deliverables, add-ons, and a brand offer against the creator rate card without exposing private floor numbers.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        scopeText: { type: Type.STRING },
        proposedOffer: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "check_creator_availability",
    description:
      "Check creator active collaboration capacity, working days, unavailable dates, and confirmed schedule load for a target YYYY-MM-DD date.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetDate: { type: Type.STRING },
      },
    },
  },
  {
    name: "check_usage_exclusivity_conflicts",
    description:
      "Check confirmed collaborations for active category exclusivity or usage-rights overlap.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        requestedCategory: { type: Type.STRING },
      },
    },
  },
  {
    name: "get_outstanding_payments",
    description:
      "Retrieve pending and overdue payment totals recorded for this brand or creator studio.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

export async function executeAllowlistedTool(
  name: string,
  args: Record<string, unknown>,
  ctx: AgentToolContext
): Promise<Record<string, unknown>> {
  if (!isAllowlistedTool(name)) {
    return { error: `Tool "${name}" is not allowlisted.` };
  }

  switch (name) {
    case "get_conversation_context": {
      const limit =
        typeof args.messageLimit === "number"
          ? Math.min(12, Math.max(1, Math.round(args.messageLimit)))
          : 6;
      return {
        threadId: ctx.thread.id,
        brandName: ctx.thread.brandName,
        stage: ctx.thread.stage,
        knownDeliverables: ctx.thread.deliverables,
        knownBudget: ctx.thread.proposedBudget,
        quotedTotal: ctx.thread.quotedTotal,
        knownTimeline: ctx.thread.timeline,
        knownUsageRights: ctx.thread.usageRightsRequested,
        knownExclusivity: ctx.thread.exclusivityRequested,
        missingRequirements: ctx.thread.missingRequirements,
        recentMessages: ctx.history
          .filter((m) => m.status !== "rejected")
          .slice(-limit)
          .map((m) => ({ sender: m.sender, body: m.body })),
      };
    }

    case "get_creator_preferences": {
      return {
        displayName: ctx.profile.displayName,
        handle: ctx.profile.handle,
        currency: ctx.profile.currency,
        timezone: ctx.profile.timezone,
        preferredLanguage: ctx.profile.preferredLanguage,
        formality: ctx.profile.formality,
        greetingStyle: ctx.profile.greetingStyle,
        voiceTone: ctx.profile.voiceTone,
        negotiationStyle: ctx.profile.negotiationStyle,
        paymentTerms: ctx.profile.paymentTerms,
        preferredCategories: ctx.profile.preferredCategories,
        disallowedCategories: ctx.profile.disallowedCategories,
        acceptGiftedCollabs: ctx.profile.acceptGiftedCollabs,
        barterMinValue: ctx.profile.barterMinValue,
      };
    }

    case "get_brand_history": {
      if (!ctx.brandHistory) {
        return { hasHistory: false };
      }
      return {
        hasHistory: true,
        brandName: ctx.brandHistory.name,
        dealCount: ctx.brandHistory.dealCount,
        agreedDealCount: ctx.brandHistory.agreedDealCount,
        lastAgreedRate: ctx.brandHistory.lastAgreedRate,
        lastDeliverables: ctx.brandHistory.lastDeliverables,
        paidCount: ctx.brandHistory.paidCount,
        overdueCount: ctx.brandHistory.overdueCount,
        notes: ctx.brandHistory.notes,
      };
    }

    case "evaluate_offer_against_rate_card": {
      const scopeText =
        typeof args.scopeText === "string" && args.scopeText.trim()
          ? args.scopeText
          : `${ctx.thread.deliverables.join(" ")} ${ctx.inboundText}`;
      const proposedOffer =
        typeof args.proposedOffer === "number" && Number.isFinite(args.proposedOffer)
          ? args.proposedOffer
          : ctx.thread.proposedBudget;

      const breakdown = calculateDeterministicPricing({
        text: scopeText,
        rateCard: ctx.rateCard,
        currency: ctx.profile.currency,
        brandOffer: proposedOffer,
      });

      // Security rule: NEVER return private floor numbers to the LLM
      let floorComparison:
        | "no_offer"
        | "meets_or_exceeds_target"
        | "between_floor_and_target"
        | "below_floor" = "no_offer";
      if (proposedOffer !== null && breakdown.floorTotal > 0) {
        if (proposedOffer >= breakdown.targetTotal) {
          floorComparison = "meets_or_exceeds_target";
        } else if (proposedOffer >= breakdown.floorTotal) {
          floorComparison = "between_floor_and_target";
        } else {
          floorComparison = "below_floor";
        }
      }

      return {
        currency: breakdown.currency,
        targetTotal: breakdown.targetTotal,
        brandOffer: breakdown.brandOffer,
        gapFromTarget: breakdown.gapFromTarget,
        floorComparison,
        lineItems: breakdown.lineItems.map((l) => ({
          label: l.label,
          quantity: l.quantity,
          targetAmount: l.targetAmount,
        })),
      };
    }

    case "check_creator_availability": {
      let activeAgreed = 0;
      let scheduledOnTargetDate = 0;
      const targetDate =
        typeof args.targetDate === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(args.targetDate.trim())
          ? args.targetDate.trim()
          : null;

      try {
        const allThreads = await listThreads(ctx.profile.id);
        activeAgreed = allThreads.filter(
          (t) =>
            t.id !== ctx.thread.id &&
            !t.archived &&
            t.stage === "agreed" &&
            t.deliveryStatus !== "completed"
        ).length;
        if (targetDate) {
          const allTasks = await listDealTasks(undefined, ctx.profile.id);
          scheduledOnTargetDate = allTasks.filter(
            (t) => !t.completed && t.dueDate === targetDate
          ).length;
        }
      } catch {
        // ignore in synthetic environments without initialized DB
      }

      const isUnavailableDate = targetDate
        ? ctx.profile.availability.unavailableDates.includes(targetDate)
        : false;
      const isWorkingDay = targetDate
        ? ctx.profile.availability.workingDays.includes(
            new Date(`${targetDate}T00:00:00Z`).getUTCDay()
          )
        : true;

      return {
        activeConfirmedCollaborations: activeAgreed,
        maxActiveCollabs: ctx.profile.availability.maxActiveCollabs,
        bufferDays: ctx.profile.availability.bufferDays,
        targetDate,
        isUnavailableDate,
        isWorkingDay,
        scheduledTasksOnTargetDate: scheduledOnTargetDate,
        atCapacity: activeAgreed >= ctx.profile.availability.maxActiveCollabs,
      };
    }

    case "check_usage_exclusivity_conflicts": {
      const requestedCategory =
        typeof args.requestedCategory === "string"
          ? args.requestedCategory.toLowerCase()
          : "";
      let activeExclusivities: Array<{
        brandName: string;
        exclusivity: string;
        endDate: string | null;
      }> = [];

      try {
        const today = new Date().toISOString().slice(0, 10);
        activeExclusivities = (await listThreads(ctx.profile.id))
          .filter(
            (t) =>
              t.id !== ctx.thread.id &&
              !t.archived &&
              t.stage === "agreed" &&
              (t.exclusivityRequested || t.exclusivityCategory) &&
              (!t.exclusivityEndDate || t.exclusivityEndDate >= today)
          )
          .map((t) => ({
            brandName: t.brandName || t.senderName,
            exclusivity:
              t.exclusivityCategory || t.exclusivityRequested || "Active exclusivity",
            endDate: t.exclusivityEndDate,
          }));
      } catch {
        // ignore in synthetic tests
      }

      const potentialOverlap = requestedCategory
        ? activeExclusivities.some((e) =>
            e.exclusivity.toLowerCase().includes(requestedCategory)
          )
        : activeExclusivities.length > 0;

      return {
        activeExclusivities,
        potentialOverlap,
      };
    }

    case "get_outstanding_payments": {
      try {
        const all = await listPayments(undefined, ctx.profile.id);
        const brandPayments = all.filter((p) => p.threadId === ctx.thread.id);
        const overdue = all.filter((p) => p.status === "overdue");
        return {
          brandPendingAmount: brandPayments
            .filter((p) => p.status !== "paid")
            .reduce((s, p) => s + p.amount, 0),
          brandOverdueCount: brandPayments.filter((p) => p.status === "overdue")
            .length,
          studioOverdueTotal: overdue.reduce((s, p) => s + p.amount, 0),
        };
      } catch {
        return { brandPendingAmount: 0, brandOverdueCount: 0, studioOverdueTotal: 0 };
      }
    }
  }
}
