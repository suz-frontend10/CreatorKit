import { NextRequest, NextResponse } from "next/server";
import {
  getThreadWithMessages,
  rejectPendingMessagesForThread,
  updateThread,
} from "@/lib/db";
import {
  approvePendingReply,
  declineDealThread,
  regenerateDraftReply,
  sendManualReply,
} from "@/lib/workflow";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      action:
        | "approve"
        | "regenerate"
        | "manual_reply"
        | "reject_draft"
        | "decline"
        | "toggle_pause";
      messageId?: string;
      editedBody?: string;
      creatorGuidance?: string;
      body?: string;
      sendPoliteDecline?: boolean;
      aiPaused?: boolean;
    };

    if (body.action === "approve") {
      const res = await approvePendingReply({
        threadId: id,
        messageId: body.messageId,
        editedBody: body.editedBody,
      });
      return NextResponse.json(res);
    }

    if (body.action === "regenerate") {
      const res = await regenerateDraftReply({
        threadId: id,
        creatorGuidance:
          body.creatorGuidance || "Keep polite and firm on rate card.",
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
      rejectPendingMessagesForThread(id);
      updateThread(id, { requiresApproval: false });
      return NextResponse.json({ thread: getThreadWithMessages(id) });
    }

    if (body.action === "decline") {
      const res = await declineDealThread({
        threadId: id,
        sendPoliteDecline: body.sendPoliteDecline ?? false,
      });
      return NextResponse.json(res);
    }

    if (body.action === "toggle_pause") {
      updateThread(id, { aiPaused: Boolean(body.aiPaused) });
      return NextResponse.json({ thread: getThreadWithMessages(id) });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
