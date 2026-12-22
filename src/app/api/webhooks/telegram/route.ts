import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/auth";
import {
  getApprovalByToken,
  getCreatorProfile,
  markWebhookProcessedIfNew,
  updateThread,
} from "@/lib/db";
import {
  answerTelegramCallback,
  isAuthorizedTelegramChat,
  sendTelegramApprovalAlert,
  sendTelegramMessage,
} from "@/lib/telegram";
import {
  approvePendingReply,
  declineDealThread,
  regenerateDraftReply,
} from "@/lib/workflow";

export async function POST(req: NextRequest) {
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "tg";
  if (!checkRateLimit(`wh:tg:${clientIp}`, 120, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const mustVerifySecret =
    process.env.NODE_ENV === "production" ||
    Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
  if (mustVerifySecret && !expectedSecret) {
    return NextResponse.json(
      { error: "Telegram webhook secret is not configured" },
      { status: 503 }
    );
  }
  if (expectedSecret) {
    const headerSecret = req.headers.get("x-telegram-bot-api-secret-token");
    if (headerSecret !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let update: Record<string, unknown>;
  try {
    update = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Deduplicate Telegram update deliveries
  if (typeof update.update_id === "number") {
    const isNew = await markWebhookProcessedIfNew(
      `tg_upd_${update.update_id}`,
      "telegram"
    );
    if (!isNew) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
  }

  // 1. Handle inline button callbacks with verified chat & single-use approval token
  const callback = update.callback_query as
    | {
        id?: string;
        data?: string;
        message?: { chat?: { id?: number | string } };
      }
    | undefined;

  if (callback?.id && callback.data) {
    const [action, token] = callback.data.split(":");
    if (!token) {
      if (!isAuthorizedTelegramChat(callback.message?.chat?.id)) {
        await answerTelegramCallback(callback.id, "Unauthorized Telegram account.");
        return NextResponse.json({ error: "Unauthorized chat" }, { status: 403 });
      }
      await answerTelegramCallback(callback.id, "Invalid approval token.");
      return NextResponse.json({ ok: true });
    }

    const approval = await getApprovalByToken(token);
    if (!approval) {
      if (!isAuthorizedTelegramChat(callback.message?.chat?.id)) {
        await answerTelegramCallback(callback.id, "Unauthorized Telegram account.");
        return NextResponse.json({ error: "Unauthorized chat" }, { status: 403 });
      }
      await answerTelegramCallback(
        callback.id,
        "This approval link is no longer valid."
      );
      return NextResponse.json({ ok: true });
    }

    const creatorProfile = await getCreatorProfile(approval.creatorId);
    if (!isAuthorizedTelegramChat(callback.message?.chat?.id, creatorProfile.telegramChatId)) {
      await answerTelegramCallback(callback.id, "Unauthorized Telegram account.");
      return NextResponse.json({ error: "Unauthorized chat" }, { status: 403 });
    }

    if (approval.status !== "pending_approval") {
      await answerTelegramCallback(
        callback.id,
        `Already ${approval.status.replace(/_/g, " ")}. No duplicate action taken.`
      );
      return NextResponse.json({ ok: true, alreadyProcessed: true });
    }

    try {
      if (action === "approve") {
        const res = await approvePendingReply({
          threadId: approval.threadId,
          messageId: approval.messageId,
          approvalToken: token,
        });
        if (res.blockedByWindow) {
          await answerTelegramCallback(
            callback.id,
            "24h Instagram window expired — draft preserved in CreatorKit."
          );
          await sendTelegramMessage(
            `<b>Action Required</b>: Instagram 24h window expired for <b>${res.thread.brandName || res.thread.senderName}</b>. Open CreatorKit to copy the draft.`
          );
        } else {
          await answerTelegramCallback(callback.id, "Approved and sent.");
          await sendTelegramMessage(
            `Sent reply to <b>${res.thread.brandName || res.thread.senderName}</b> (${res.thread.senderHandle}).`,
            undefined,
            creatorProfile.telegramChatId
          );
        }
      } else if (action === "pause") {
        const updated = await updateThread(approval.threadId, {
          aiPaused: true,
          requiresApproval: false,
        });
        await answerTelegramCallback(callback.id, "Assistant paused.");
        await sendTelegramMessage(
          `Assistant paused for <b>${updated.brandName || updated.senderName}</b>.`,
          undefined,
          creatorProfile.telegramChatId
        );
      } else if (action === "decline") {
        const res = await declineDealThread({
          threadId: approval.threadId,
          sendPoliteDecline: true,
        });
        await answerTelegramCallback(callback.id, "Collaboration declined.");
        await sendTelegramMessage(
          `Declined collaboration with <b>${res.thread.brandName || res.thread.senderName}</b>.`,
          undefined,
          creatorProfile.telegramChatId
        );
      }
    } catch (err) {
      await answerTelegramCallback(
        callback.id,
        err instanceof Error ? err.message : "Could not complete action."
      );
    }

    return NextResponse.json({ ok: true });
  }

  // 2. Natural-language edit instructions regenerate a fresh draft (never auto-sends)
  const message = update.message as
    | {
        text?: string;
        chat?: { id?: number | string };
        reply_to_message?: { text?: string };
      }
    | undefined;

  if (message?.text && message.reply_to_message?.text) {
    const match = message.reply_to_message.text.match(
      /\[thread:(thr_[a-zA-Z0-9_-]+)\]/
    );
    if (!match?.[1]) {
      if (!isAuthorizedTelegramChat(message.chat?.id)) {
        return NextResponse.json({ error: "Unauthorized chat" }, { status: 403 });
      }
      return NextResponse.json({ ok: true });
    }
    const threadId = match[1];
    try {
      const regen = await regenerateDraftReply({
        threadId,
        creatorGuidance: message.text.trim(),
      });
      const creatorProfile = await getCreatorProfile(regen.thread.creatorId);
      if (!isAuthorizedTelegramChat(message.chat?.id, creatorProfile.telegramChatId)) {
        return NextResponse.json({ error: "Unauthorized chat" }, { status: 403 });
      }
      const approval = regen.thread.activeApproval;
      if (approval) {
        await sendTelegramApprovalAlert({
          thread: regen.thread,
          pendingMessage: regen.draftMessage,
          approval,
          profile: creatorProfile,
        });
      }
    } catch (err) {
      if (!isAuthorizedTelegramChat(message.chat?.id)) {
        return NextResponse.json({ error: "Unauthorized chat" }, { status: 403 });
      }
      await sendTelegramMessage(
        `Could not update draft: ${err instanceof Error ? err.message : "error"}`
      );
    }
  }

  return NextResponse.json({ ok: true });
}
