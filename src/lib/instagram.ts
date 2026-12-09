import crypto from "node:crypto";
import type { IntegrationStatus } from "./types";

export interface ParsedInstagramDm {
  senderId: string;
  recipientId: string;
  messageId: string;
  text: string;
  timestamp: number;
  isEcho?: boolean;
}

export function getIntegrationStatus(): IntegrationStatus {
  return {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    instagramConfigured: Boolean(process.env.INSTAGRAM_ACCESS_TOKEN?.trim()),
    metaVerifyTokenSet: Boolean(process.env.META_VERIFY_TOKEN?.trim()),
    metaAppSecretSet: Boolean(process.env.META_APP_SECRET?.trim()),
    telegramConfigured: Boolean(
      process.env.TELEGRAM_BOT_TOKEN?.trim() &&
        process.env.TELEGRAM_CHAT_ID?.trim()
    ),
  };
}

export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret = process.env.META_APP_SECRET
): boolean {
  const secret = appSecret?.trim();
  if (!secret) {
    // Signature verification is optional when META_APP_SECRET is not configured.
    return true;
  }
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const received = signatureHeader.slice("sha256=".length);
  if (expected.length !== received.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(received, "hex")
  );
}

export function parseInstagramWebhookEvents(
  payload: unknown,
  options?: { includeEcho?: boolean }
): ParsedInstagramDm[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  const entries = Array.isArray(root.entry) ? root.entry : [];
  const events: ParsedInstagramDm[] = [];

  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const messaging = Array.isArray((entry as Record<string, unknown>).messaging)
      ? ((entry as Record<string, unknown>).messaging as unknown[])
      : [];

    for (const item of messaging) {
      if (!item || typeof item !== "object") continue;
      const msgEvent = item as Record<string, unknown>;
      const sender = msgEvent.sender as Record<string, unknown> | undefined;
      const recipient = msgEvent.recipient as Record<string, unknown> | undefined;
      const message = msgEvent.message as Record<string, unknown> | undefined;

      if (!sender?.id || !message) continue;
      const isEcho = message.is_echo === true;
      if (isEcho && !options?.includeEcho) continue;

      const text = typeof message.text === "string" ? message.text.trim() : "";
      if (!text) continue;

      events.push({
        senderId: String(sender.id),
        recipientId: recipient?.id ? String(recipient.id) : "me",
        messageId: message.mid ? String(message.mid) : `ig_${Date.now()}`,
        text,
        timestamp:
          typeof msgEvent.timestamp === "number" ? msgEvent.timestamp : Date.now(),
        isEcho,
      });
    }
  }

  return events;
}

export async function sendInstagramDm(
  recipientId: string,
  text: string
): Promise<{
  delivered: boolean;
  channel: "instagram" | "simulator";
  externalMessageId: string | null;
  warning?: string;
}> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!token) {
    return {
      delivered: true,
      channel: "simulator",
      externalMessageId: `sim_out_${crypto.randomUUID().slice(0, 8)}`,
    };
  }

  const accountId = process.env.INSTAGRAM_ACCOUNT_ID?.trim() || "me";
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(accountId)}/messages`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    return {
      delivered: false,
      channel: "instagram",
      externalMessageId: null,
      warning: `Meta Graph API error (${response.status}): ${errorText}`,
    };
  }

  const data = (await response.json()) as { message_id?: string };
  return {
    delivered: true,
    channel: "instagram",
    externalMessageId: data.message_id ?? null,
  };
}
