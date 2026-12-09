import type { CreatorProfile, DealTask, Message, Thread } from "./types";

function getTelegramConfig(): { botToken: string; chatId: string } | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) return null;
  return { botToken, chatId };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function sendTelegramMessage(
  htmlText: string,
  replyMarkup?: Record<string, unknown>
): Promise<{ sent: boolean; messageId?: number; error?: string }> {
  const cfg = getTelegramConfig();
  if (!cfg) {
    return { sent: false, error: "Telegram not configured" };
  }

  const url = `https://api.telegram.org/bot${cfg.botToken}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: cfg.chatId,
      text: htmlText,
      parse_mode: "HTML",
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    return { sent: false, error: `Telegram API (${res.status}): ${err}` };
  }

  const data = (await res.json()) as { result?: { message_id?: number } };
  return { sent: true, messageId: data.result?.message_id };
}

export async function answerTelegramCallback(
  callbackQueryId: string,
  text: string
): Promise<void> {
  const cfg = getTelegramConfig();
  if (!cfg) return;
  await fetch(`https://api.telegram.org/bot${cfg.botToken}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      callback_query_id: callbackQueryId,
      text,
    }),
  }).catch(() => undefined);
}

export async function sendTelegramApprovalAlert(params: {
  thread: Thread;
  pendingMessage: Message;
  profile: CreatorProfile;
}): Promise<{ sent: boolean; error?: string }> {
  const { thread, pendingMessage, profile } = params;
  const brand = thread.brandName || thread.senderName;
  const sym = profile.currency === "INR" ? "₹" : "$";
  const offerText =
    thread.proposedBudget !== null
      ? `${sym}${thread.proposedBudget.toLocaleString()}`
      : "Not specified";
  const quoteText =
    thread.quotedTotal !== null
      ? `${sym}${thread.quotedTotal.toLocaleString()}`
      : "—";

  const text = [
    `🔔 <b>Approval Needed — ${escapeHtml(brand)}</b> (${escapeHtml(thread.senderHandle)})`,
    `<b>Offer:</b> ${escapeHtml(offerText)} | <b>AI Quote:</b> ${escapeHtml(quoteText)}`,
    thread.deliverables.length
      ? `<b>Scope:</b> ${escapeHtml(thread.deliverables.join(", "))}`
      : null,
    pendingMessage.approvalReason
      ? `<b>Why paused:</b> ${escapeHtml(pendingMessage.approvalReason)}`
      : null,
    "",
    `<b>Drafted DM Reply:</b>`,
    `<i>${escapeHtml(pendingMessage.body)}</i>`,
    "",
    `Reply to this message with changes (e.g. "Counter at ${sym}2,100") to re-draft. [thread:${thread.id}]`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return sendTelegramMessage(text, {
    inline_keyboard: [
      [
        {
          text: "✅ Approve & Send",
          callback_data: `approve:${thread.id}`,
        },
        {
          text: "⏸ Pause AI",
          callback_data: `pause:${thread.id}`,
        },
      ],
      [
        {
          text: "❌ Decline Collab",
          callback_data: `decline:${thread.id}`,
        },
      ],
    ],
  });
}

export async function sendTelegramDeadlineReminders(
  tasks: DealTask[]
): Promise<{ sent: boolean; count: number; error?: string }> {
  const openWithDate = tasks.filter((t) => !t.completed && t.dueDate);
  if (openWithDate.length === 0) {
    return { sent: false, count: 0, error: "No open tasks with due dates." };
  }

  const today = new Date().toISOString().slice(0, 10);
  const soonCutoff = new Date(Date.now() + 3 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const urgent = openWithDate.filter((t) => (t.dueDate ?? "") <= soonCutoff);
  if (urgent.length === 0) {
    return {
      sent: false,
      count: 0,
      error: "No deadlines due within the next 3 days.",
    };
  }

  const lines = urgent.map((t) => {
    const tag = (t.dueDate ?? "") < today ? "🚨 OVERDUE" : "📅 Due " + t.dueDate;
    return `• <b>${escapeHtml(t.brandName)}</b>: ${escapeHtml(t.title)} (${escapeHtml(tag)})`;
  });

  const res = await sendTelegramMessage(
    `⏰ <b>CreatorKit Deliverable Deadlines</b>\n\n${lines.join("\n")}`
  );
  return { sent: res.sent, count: urgent.length, error: res.error };
}
