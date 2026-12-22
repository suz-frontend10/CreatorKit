import { NextRequest, NextResponse } from "next/server";
import {
  addActivityEvent,
  getThread,
  getThreadWithMessages,
  invalidatePendingApprovals,
  rejectPendingMessagesForThread,
  updateThread,
} from "@/lib/db";
import { getValidatedSession } from "@/lib/session";
import {
  approvePendingReply,
  confirmDealAgreement,
  declineDealThread,
  regenerateDraftReply,
  sendManualReply,
} from "@/lib/workflow";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const owned = await getThread(id, session.creatorId);
    if (!owned) {
      return NextResponse.json({ error: "Collaboration not found." }, { status: 404 });
    }
    const body = (await req.json()) as {
      action:
        | "approve"
        | "regenerate"
        | "manual_reply"
        | "reject_draft"
        | "decline"
        | "toggle_pause"
        | "confirm_agreement"
        | "archive";
      messageId?: string;
      editedBody?: string;
      creatorGuidance?: string;
      body?: string;
      sendPoliteDecline?: boolean;
      aiPaused?: boolean;
      archived?: boolean;
      agreedTotal?: number;
      confirmedPostDate?: string | null;
    };

    if (body.action === "approve") {
      const res = await approvePendingReply({
        threadId: id,
        messageId: body.messageId,
        editedBody: body.editedBody,
        approvedBy: session.email,
      });
      return NextResponse.json(res);
    }

    if (body.action === "regenerate") {
      const res = await regenerateDraftReply({
        threadId: id,
        creatorGuidance:
          body.creatorGuidance || "Keep polite and aligned with rate card.",
      });
      return NextResponse.json(res);
    }

    if (body.action === "manual_reply") {
      const res = await sendManualReply({
        threadId: id,
        body: body.body || "",
      });
      return NextResponse.json(res);
    }

    if (body.action === "reject_draft") {
      await invalidatePendingApprovals(id, "rejected");
      await rejectPendingMessagesForThread(id);
      await updateThread(id, { requiresApproval: false });
      await addActivityEvent(id, "creator", "Rejected assistant draft");
      return NextResponse.json({ thread: await getThreadWithMessages(id, session.creatorId) });
    }

    if (body.action === "decline") {
      const res = await declineDealThread({
        threadId: id,
        sendPoliteDecline: body.sendPoliteDecline ?? false,
      });
      return NextResponse.json(res);
    }

    if (body.action === "toggle_pause") {
      const paused = Boolean(body.aiPaused);
      await updateThread(id, { aiPaused: paused });
      await addActivityEvent(
        id,
        "creator",
        paused ? "Paused assistant for this conversation" : "Resumed assistant"
      );
      return NextResponse.json({ thread: await getThreadWithMessages(id) });
    }

    if (body.action === "archive") {
      await updateThread(id, { archived: Boolean(body.archived) });
      return NextResponse.json({ thread: await getThreadWithMessages(id) });
    }

    if (body.action === "confirm_agreement") {
      const thread = await confirmDealAgreement({
        threadId: id,
        agreedTotal: body.agreedTotal ?? 0,
        confirmedPostDate: body.confirmedPostDate,
      });
      return NextResponse.json({ thread });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
