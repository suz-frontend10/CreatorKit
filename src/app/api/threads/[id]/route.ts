import { NextRequest, NextResponse } from "next/server";
import { getCreatorSession } from "@/lib/auth";
import {
  addActivityEvent,
  getThread,
  getThreadWithMessages,
  listActivityEvents,
  listDealTasks,
  listPayments,
  rejectPendingMessagesForThread,
  updateThread,
} from "@/lib/db";
import {
  validateDeliveryTransition,
  validateNegotiationTransition,
  validatePaymentTransition,
} from "@/lib/policy";
import { confirmDealAgreement } from "@/lib/workflow";
import type { DealStage, DeliveryStatus, PaymentStatus } from "@/lib/types";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { id } = await context.params;
  const thread = getThreadWithMessages(id);
  if (!thread) {
    return NextResponse.json({ error: "Collaboration not found." }, { status: 404 });
  }
  return NextResponse.json({
    thread,
    tasks: listDealTasks(id),
    payments: listPayments(id),
    activity: listActivityEvents(id),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const current = getThread(id);
    if (!current) {
      return NextResponse.json({ error: "Collaboration not found." }, { status: 404 });
    }

    const body = (await req.json()) as Partial<{
      stage: DealStage;
      creatorConfirmedAgreement: boolean;
      deliveryStatus: DeliveryStatus;
      paymentStatus: PaymentStatus;
      brandName: string | null;
      contactEmail: string | null;
      collaborationType: string | null;
      campaignObjective: string | null;
      agreedTotal: number | null;
      quotedTotal: number | null;
      timeline: string | null;
      usageRightsRequested: string | null;
      exclusivityRequested: string | null;
      paymentTerms: string | null;
      requiresApproval: boolean;
      aiPaused: boolean;
      archived: boolean;
      confirmedPostDate: string | null;
    }>;

    if (body.stage && body.stage !== current.stage) {
      const check = validateNegotiationTransition(current.stage, body.stage, {
        creatorConfirmed: body.creatorConfirmedAgreement,
      });
      if (!check.valid) {
        return NextResponse.json({ error: check.reason }, { status: 400 });
      }
      if (body.stage === "agreed") {
        const confirmed = await confirmDealAgreement({
          threadId: id,
          agreedTotal:
            body.agreedTotal ??
            current.agreedTotal ??
            current.quotedTotal ??
            current.proposedBudget ??
            0,
          confirmedPostDate: body.confirmedPostDate,
        });
        return NextResponse.json({ thread: confirmed });
      }
      addActivityEvent(
        id,
        "creator",
        `Updated negotiation stage from ${current.stage} to ${body.stage}`
      );
    }

    if (body.deliveryStatus && body.deliveryStatus !== current.deliveryStatus) {
      const check = validateDeliveryTransition(
        current.deliveryStatus,
        body.deliveryStatus
      );
      if (!check.valid) {
        return NextResponse.json({ error: check.reason }, { status: 400 });
      }
      addActivityEvent(
        id,
        "creator",
        `Updated delivery status to ${body.deliveryStatus.replace(/_/g, " ")}`
      );
    }

    if (body.paymentStatus && body.paymentStatus !== current.paymentStatus) {
      const check = validatePaymentTransition(
        current.paymentStatus,
        body.paymentStatus
      );
      if (!check.valid) {
        return NextResponse.json({ error: check.reason }, { status: 400 });
      }
    }

    if (body.requiresApproval === false) {
      rejectPendingMessagesForThread(id);
    }

    const {
      creatorConfirmedAgreement: _confirmFlag,
      confirmedPostDate: _postDate,
      ...patchFields
    } = body;
    void _confirmFlag;
    void _postDate;

    updateThread(id, patchFields);
    const thread = getThreadWithMessages(id);
    return NextResponse.json({ thread });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update collaboration.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
