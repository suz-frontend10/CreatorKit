import { NextRequest, NextResponse } from "next/server";
import { listThreads } from "@/lib/db";
import { getIntegrationStatus } from "@/lib/instagram";
import { handleInboundDm } from "@/lib/workflow";

export async function GET() {
  const threads = listThreads();
  return NextResponse.json({
    threads,
    integrationStatus: getIntegrationStatus(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      igSenderId?: string;
      senderHandle?: string;
      senderName?: string;
      text?: string;
      threadId?: string;
      source?: "simulator" | "instagram";
    };

    if (!body.text || !body.text.trim()) {
      return NextResponse.json(
        { error: "Message text is required" },
        { status: 400 }
      );
    }

    const senderId =
      body.igSenderId?.trim() ||
      `sim_${(body.senderHandle || body.senderName || "brand")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .slice(0, 16)}_${Date.now().toString(36).slice(-4)}`;

    const result = await handleInboundDm({
      igSenderId: senderId,
      senderHandle: body.senderHandle,
      senderName: body.senderName,
      text: body.text,
      threadId: body.threadId,
      source: body.source ?? "simulator",
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to process inbound DM";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
