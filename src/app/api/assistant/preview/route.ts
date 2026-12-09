import { NextRequest, NextResponse } from "next/server";
import { generateNegotiationDecision } from "@/lib/agent";
import { getCreatorSession } from "@/lib/auth";
import { getCreatorProfile, listRateCardItems } from "@/lib/db";
import type { Thread } from "@/lib/types";

export async function POST(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      sampleMessage?: string;
      senderName?: string;
    };
    const sample =
      body.sampleMessage?.trim() ||
      "Hi! We are Sunlit Skincare and would love to partner on 1 Reel + 1 Story Set. Our budget is ₹15,000.";

    const profile = getCreatorProfile();
    const rateCard = listRateCardItems();
    const syntheticThread: Thread = {
      id: "preview_thread",
      creatorId: profile.id,
      brandId: null,
      igSenderId: "preview_sender",
      senderHandle: "@preview.brand",
      senderName: body.senderName?.trim() || "Brand Contact",
      brandName: null,
      contactEmail: null,
      collaborationType: null,
      campaignObjective: null,
      intent: "brand_deal",
      stage: "lead",
      deliveryStatus: "not_started",
      paymentStatus: "not_invoiced",
      deliverables: [],
      proposedBudget: null,
      quotedTotal: null,
      floorTotal: null,
      agreedTotal: null,
      currency: profile.currency,
      usageRightsRequested: null,
      exclusivityRequested: null,
      timeline: null,
      paymentTerms: null,
      missingRequirements: [],
      dealRevision: 1,
      requiresApproval: false,
      aiPaused: false,
      archived: false,
      lastBrandMessageAt: null,
      lastMessagePreview: sample,
      source: "simulator",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const decision = await generateNegotiationDecision({
      profile,
      rateCard,
      thread: syntheticThread,
      history: [],
      inboundText: sample,
    });

    return NextResponse.json({ decision });
  } catch {
    return NextResponse.json(
      {
        error:
          "Your assistant couldn't prepare a preview right now. Please try again.",
      },
      { status: 500 }
    );
  }
}
