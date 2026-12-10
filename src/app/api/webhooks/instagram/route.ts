import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/auth";
import {
  parseInstagramWebhookEvents,
  verifyMetaSignature,
} from "@/lib/instagram";
import { handleCreatorInstagramEcho, handleInboundDm } from "@/lib/workflow";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken =
    process.env.META_VERIFY_TOKEN?.trim() ||
    (process.env.NODE_ENV === "production" ? "" : "creatorkit_verify_token");

  if (expectedToken && mode === "subscribe" && token === expectedToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    { error: "Webhook verification failed" },
    { status: 403 }
  );
}

export async function POST(req: NextRequest) {
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "meta";
  if (!checkRateLimit(`wh:ig:${clientIp}`, 120, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const events = parseInstagramWebhookEvents(payload, { includeEcho: true });
  const results = [];

  for (const event of events) {
    if (event.isEcho) {
      const echoRes = await handleCreatorInstagramEcho({
        recipientIgId: event.recipientId,
        text: event.text,
        externalMessageId: event.messageId,
      });
      results.push({
        type: "creator_echo",
        pausedThreadId: echoRes.pausedThreadId,
      });
      continue;
    }

    const res = await handleInboundDm({
      igSenderId: event.senderId,
      text: event.text,
      externalMessageId: event.messageId,
      source: "instagram",
    });
    results.push({
      type: "inbound",
      threadId: res.thread.id,
      requiresApproval: res.decision?.requiresApproval ?? false,
      paused: Boolean(res.paused),
      intent: res.decision?.intent ?? res.thread.intent,
      stage: res.thread.stage,
    });
  }

  return NextResponse.json({
    received: events.length,
    processed: results,
  });
}
