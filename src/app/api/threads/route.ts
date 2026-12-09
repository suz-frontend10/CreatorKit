import { NextRequest, NextResponse } from "next/server";
import { getCreatorSession } from "@/lib/auth";
import { listThreads } from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";
import { handleInboundDm } from "@/lib/workflow";

export async function GET() {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const threads = listThreads();
  return NextResponse.json({
    threads,
    integrationStatus: getIntegrationStatus(),
  });
}

export async function POST(req: NextRequest) {
  const session = await getCreatorSession();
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

    // Simulator submissions always remain explicitly marked as simulator source
    const result = await handleInboundDm({
      igSenderId: senderId,
      senderHandle: body.senderHandle,
      senderName: body.senderName,
      text: body.text,
      threadId: body.threadId,
      source: "simulator",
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
