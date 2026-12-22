import { NextRequest, NextResponse } from "next/server";
import {
  getInstagramConnectionForCreator,
  listApprovalsForCreator,
  listOutboundDeliveriesForCreator,
  listThreads,
} from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";
import { getValidatedSession } from "@/lib/session";
import { handleInboundDm } from "@/lib/workflow";

export async function GET() {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const threads = await listThreads(session.creatorId);
  return NextResponse.json({
    threads,
    approvals: await listApprovalsForCreator(session.creatorId),
    deliveries: await listOutboundDeliveriesForCreator(session.creatorId),
    integrationStatus: getIntegrationStatus(
      await getInstagramConnectionForCreator(session.creatorId)
    ),
  });
}

export async function POST(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      igSenderId?: string;
      senderHandle?: string;
      senderName?: string;
      text?: string;
      threadId?: string;
      isDemo?: boolean;
    };

    if (!body.text || !body.text.trim()) {
      return NextResponse.json(
        { error: "Message text is required." },
        { status: 400 }
      );
    }

    const senderId =
      body.igSenderId?.trim() ||
      `sim_${(body.senderHandle || body.senderName || "brand")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 16)}_${Date.now().toString(36).slice(-4)}`;

    // Simulator / manual submissions remain marked as simulator source
    const result = await handleInboundDm({
      creatorId: session.creatorId,
      igSenderId: senderId,
      senderHandle: body.senderHandle,
      senderName: body.senderName,
      text: body.text,
      threadId: body.threadId,
      source: "simulator",
      isDemo: body.isDemo ?? false,
    });

    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json(
      {
        error:
          "Your assistant couldn't prepare a reply right now. You can try again or write your own response.",
      },
      { status: 500 }
    );
  }
}
