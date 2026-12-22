import type {
  ApprovalRecord,
  CreatorProfile,
  DealTask,
  Message,
  Thread,
} from "./types";

function getTelegramConfig(overrideChatId?: string | null): {
  botToken: string;
  chatId: string;
} | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId =
    overrideChatId?.trim() || process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) return null;
  return { botToken, chatId };
}

export function isAuthorizedTelegramChat(
  incomingChatId: unknown,
  creatorChatId?: string | null
): boolean {
  if (incomingChatId === undefined || incomingChatId === null) return false;
  const incoming = String(incomingChatId).trim();
  if (!incoming) return false;
  const creatorChat = creatorChatId?.trim();
  const envChat = process.env.TELEGRAM_CHAT_ID?.trim();
  if (creatorChat && incoming === creatorChat) return true;
  if (envChat && incoming === envChat) return true;
  return false;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function sendTelegramMessage(
  htmlText: string,
  replyMarkup?: Record<string, unknown>,
  overrideChatId?: string | null
): Promise<{ sent: boolean; messageId?: number; error?: string }> {
  const cfg = getTelegramConfig(overrideChatId);
  if (!cfg) {
    return { sent: false, error: "Telegram is not configured." };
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
  await fetch(
    `https://api.telegram.org/bot${cfg.botToken}/answerCallbackQuery`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
      }),
    }
  ).catch(() => undefined);
}

export async function sendTelegramApprovalAlert(params: {
  thread: Thread;
  pendingMessage: Message;
  approval: ApprovalRecord;
  profile: CreatorProfile;
}): Promise<{ sent: boolean; error?: string }> {
  const { thread, pendingMessage, approval, profile } = params;
  const brand = thread.brandName || thread.senderName;
  const sym =
    profile.currency === "INR"
      ? "₹"
      : profile.currency === "EUR"
        ? "€"
        : profile.currency === "GBP"
          ? "£"
          : "$";

  const offerText =
    thread.proposedBudget !== null
      ? `${sym}${thread.proposedBudget.toLocaleString()}`
      : "Not specified";
  const quoteText =
    thread.quotedTotal !== null
      ? `${sym}${thread.quotedTotal.toLocaleString()}`
      : "—";

  const pricingLine = profile.sharePricingInTelegram
    ? `<b>Offer:</b> ${escapeHtml(offerText)} | <b>Target Quote:</b> ${escapeHtml(quoteText)} (private floor hidden in CreatorKit)`
    : `<b>Commercial pricing:</b> Hidden from Telegram alerts (open CreatorKit to review)`;

  const expiresFormatted = (() => {
    try {
      return new Date(approval.expiresAt).toLocaleString("en-IN", {
        timeZone: profile.timezone || "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch {
      return approval.expiresAt;
    }
  })();

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();

  const text = [
    `<b>Approval Required — ${escapeHtml(brand)}</b> (${escapeHtml(thread.senderHandle)})`,
    pricingLine,
    thread.deliverables.length
      ? `<b>Deliverables:</b> ${escapeHtml(thread.deliverables.join(", "))}`
      : null,
    pendingMessage.approvalReason
      ? `<b>Reason:</b> ${escapeHtml(pendingMessage.approvalReason)}`
      : null,
    `<b>Approval expires:</b> ${escapeHtml(expiresFormatted)}`,
    "",
    `<b>Suggested Response:</b>`,
    `<i>${escapeHtml(pendingMessage.body)}</i>`,
    "",
    `Reply to this message with an edit instruction to regenerate a fresh draft (never auto-sends). [thread:${thread.id}]`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const keyboardRows: Array<Array<Record<string, string>>> = [
    [
      {
        text: "Approve & Send",
        callback_data: `approve:${approval.token}`,
      },
      {
        text: "Pause Assistant",
        callback_data: `pause:${approval.token}`,
      },
    ],
    [
      {
        text: "Decline Collaboration",
        callback_data: `decline:${approval.token}`,
      },
    ],
  ];

  if (appUrl && /^https?:\/\//i.test(appUrl)) {
    keyboardRows[1].push({
      text: "Open in CreatorKit",
      url: appUrl,
    });
  }

  return sendTelegramMessage(
    text,
    {
      inline_keyboard: keyboardRows,
    },
    profile.telegramChatId
  );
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
    const tag =
      (t.dueDate ?? "") < today ? "OVERDUE" : `Due ${t.dueDate}`;
    return `• <b>${escapeHtml(t.brandName)}</b>: ${escapeHtml(t.title)} (${escapeHtml(tag)})`;
  });

  const res = await sendTelegramMessage(
    `<b>CreatorKit Upcoming Deadlines</b>\n\n${lines.join("\n")}`
  );
  return { sent: res.sent, count: urgent.length, error: res.error };
}
