import { NextRequest, NextResponse } from "next/server";
import {
  addActivityEvent,
  appendAuditLog,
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
import { getValidatedSession } from "@/lib/session";
import { confirmDealAgreement } from "@/lib/workflow";
import type { DealStage, DeliveryStatus, PaymentStatus } from "@/lib/types";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { id } = await context.params;
  const thread = await getThreadWithMessages(id, session.creatorId);
  if (!thread) {
    return NextResponse.json({ error: "Collaboration not found." }, { status: 404 });
  }
  return NextResponse.json({
    thread,
    tasks: await listDealTasks(id, session.creatorId),
    payments: await listPayments(id, session.creatorId),
    activity: await listActivityEvents(id),
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const { id } = await context.params;
    const current = await getThread(id, session.creatorId);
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
      usageStartDate: string | null;
      usageEndDate: string | null;
      exclusivityRequested: string | null;
      exclusivityCategory: string | null;
      exclusivityEndDate: string | null;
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
        await appendAuditLog({
          creatorId: session.creatorId,
          threadId: id,
          entityType: "deal",
          entityId: id,
          action: "stage_confirmed_agreed",
          actor: session.email,
          details: {
            before: { stage: current.stage, agreedTotal: current.agreedTotal },
            after: {
              stage: confirmed.stage,
              agreedTotal: confirmed.agreedTotal,
            },
          },
        });
        return NextResponse.json({ thread: confirmed });
      }
      await addActivityEvent(
        id,
        "creator",
        `Updated negotiation stage from ${current.stage} to ${body.stage}`
      );
      await appendAuditLog({
        creatorId: session.creatorId,
        threadId: id,
        entityType: "deal",
        entityId: id,
        action: "stage_updated",
        actor: session.email,
        details: { before: { stage: current.stage }, after: { stage: body.stage } },
      });
    }

    if (body.deliveryStatus && body.deliveryStatus !== current.deliveryStatus) {
      const check = validateDeliveryTransition(
        current.deliveryStatus,
        body.deliveryStatus
      );
      if (!check.valid) {
        return NextResponse.json({ error: check.reason }, { status: 400 });
      }
      await addActivityEvent(
        id,
        "creator",
        `Updated delivery status to ${body.deliveryStatus.replace(/_/g, " ")}`
      );
      await appendAuditLog({
        creatorId: session.creatorId,
        threadId: id,
        entityType: "deal",
        entityId: id,
        action: "delivery_status_updated",
        actor: session.email,
        details: {
          before: { deliveryStatus: current.deliveryStatus },
          after: { deliveryStatus: body.deliveryStatus },
        },
      });
    }

    if (body.paymentStatus && body.paymentStatus !== current.paymentStatus) {
      const check = validatePaymentTransition(
        current.paymentStatus,
        body.paymentStatus
      );
      if (!check.valid) {
        return NextResponse.json({ error: check.reason }, { status: 400 });
      }
      await appendAuditLog({
        creatorId: session.creatorId,
        threadId: id,
        entityType: "deal",
        entityId: id,
        action: "payment_status_updated",
        actor: session.email,
        details: {
          before: { paymentStatus: current.paymentStatus },
          after: { paymentStatus: body.paymentStatus },
        },
      });
    }

    if (body.requiresApproval === false) {
      await rejectPendingMessagesForThread(id);
    }

    const {
      creatorConfirmedAgreement: _confirmFlag,
      confirmedPostDate: _postDate,
      ...patchFields
    } = body;
    void _confirmFlag;
    void _postDate;

    await updateThread(id, patchFields);
    const thread = await getThreadWithMessages(id, session.creatorId);
    return NextResponse.json({ thread });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update collaboration.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
