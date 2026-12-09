import { NextRequest, NextResponse } from "next/server";
import { getCreatorProfile, updateThread } from "@/lib/db";
import {
  answerTelegramCallback,
  sendTelegramApprovalAlert,
  sendTelegramMessage,
} from "@/lib/telegram";
import {
  approvePendingReply,
  declineDealThread,
  regenerateDraftReply,
} from "@/lib/workflow";

export async function POST(req: NextRequest) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (expectedSecret) {
    const headerSecret = req.headers.get("x-telegram-bot-api-secret-token");
    if (headerSecret && headerSecret !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let update: Record<string, unknown>;
  try {
    update = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // 1. Handle inline button clicks
  const callback = update.callback_query as
    | { id?: string; data?: string }
    | undefined;
  if (callback?.id && callback.data) {
    const [action, threadId] = callback.data.split(":");
    if (!threadId) {
      await answerTelegramCallback(callback.id, "Missing thread ID.");
      return NextResponse.json({ ok: true });
    }

    try {
      if (action === "approve") {
        const res = await approvePendingReply({ threadId });
        await answerTelegramCallback(callback.id, "Reply sent!");
        await sendTelegramMessage(
          `✅ Sent to <b>${res.thread.brandName || res.thread.senderName}</b> (${res.thread.senderHandle}).`
        );
      } else if (action === "pause") {
        const updated = updateThread(threadId, {
          aiPaused: true,
          requiresApproval: false,
        });
        await answerTelegramCallback(callback.id, "AI paused for this chat.");
        await sendTelegramMessage(
          `⏸ AI paused for <b>${updated.brandName || updated.senderName}</b>.`
        );
      } else if (action === "decline") {
        const res = await declineDealThread({
          threadId,
          sendPoliteDecline: true,
        });
        await answerTelegramCallback(callback.id, "Collab declined politely.");
        await sendTelegramMessage(
          `❌ Sent polite pass to <b>${res.thread.brandName || res.thread.senderName}</b>.`
        );
      }
    } catch (err) {
      await answerTelegramCallback(
        callback.id,
        err instanceof Error ? err.message : "Action failed"
      );
    }

    return NextResponse.json({ ok: true });
  }

  // 2. Handle reply-to-message instructions for re-drafting
  const message = update.message as
    | {
        text?: string;
        reply_to_message?: { text?: string };
      }
    | undefined;

  if (message?.text && message.reply_to_message?.text) {
    const match = message.reply_to_message.text.match(/\[thread:(thr_[a-zA-Z0-9_-]+)\]/);
    if (match?.[1]) {
      const threadId = match[1];
      try {
        const regen = await regenerateDraftReply({
          threadId,
          creatorGuidance: message.text.trim(),
        });
        await sendTelegramApprovalAlert({
          thread: regen.thread,
          pendingMessage: regen.draftMessage,
          profile: getCreatorProfile(),
        });
      } catch (err) {
        await sendTelegramMessage(
          `⚠️ Could not regenerate draft: ${err instanceof Error ? err.message : "error"}`
        );
      }
    }
  }

  return NextResponse.json({ ok: true });
}
