import crypto from "node:crypto";
import type { InstagramConnectionRecord, IntegrationStatus } from "./types";

export interface ParsedInstagramDm {
  senderId: string;
  recipientId: string;
  messageId: string;
  text: string;
  timestamp: number;
  isEcho?: boolean;
}

export function getIntegrationStatus(
  dbConnection?: InstagramConnectionRecord | null
): IntegrationStatus {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const geminiModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const instagramToken = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  const instagramOAuthConfigured = Boolean(
    process.env.META_APP_ID?.trim() && process.env.META_APP_SECRET?.trim()
  );
  const metaVerifyTokenSet = Boolean(process.env.META_VERIFY_TOKEN?.trim());
  const metaAppSecretSet = Boolean(process.env.META_APP_SECRET?.trim());
  const tgToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const tgChat = process.env.TELEGRAM_CHAT_ID?.trim();
  const telegramConfigured = Boolean(tgToken && tgChat);

  const hasValidDbIg =
    dbConnection && dbConnection.status === "connected";

  const instagram = dbConnection
    ? dbConnection.status === "connection_expired"
      ? {
          status: "connection_expired" as const,
          label: "Reconnect required",
          detail: `Instagram connection${dbConnection.igUsername ? ` (@${dbConnection.igUsername})` : ""} expired or was revoked. Reauthorize to resume live DM sending.`,
          actionHint:
            "Click Reconnect Instagram to issue a fresh long-lived Meta OAuth token.",
        }
      : dbConnection.status === "permission_restricted"
        ? {
            status: "permission_restricted" as const,
            label: "Permission restricted",
            detail:
              "Instagram Messaging permission is restricted (Meta App Review required for external accounts in Live mode).",
            actionHint:
              "Verify instagram_business_manage_messages Advanced Access in Meta App Dashboard.",
          }
        : metaAppSecretSet
          ? {
              status: "connected" as const,
              label: "Connected",
              detail: `Connected via Official Instagram Login${dbConnection.igUsername ? ` (@${dbConnection.igUsername})` : ""}. Encrypted OAuth token and webhook signatures active.`,
            }
          : {
              status: "action_required" as const,
              label: "Action required",
              detail: `Instagram account connected${dbConnection.igUsername ? ` (@${dbConnection.igUsername})` : ""}, but META_APP_SECRET is missing so incoming webhook signatures are not enforced.`,
              actionHint:
                "Add META_APP_SECRET in environment settings to enforce Meta HMAC webhook verification.",
            }
    : instagramToken
      ? metaAppSecretSet
        ? {
            status: "connected" as const,
            label: "Connected",
            detail:
              "Instagram Graph API token and webhook signature verification are configured. Meta App Review is required for external brand accounts in production.",
          }
        : {
            status: "action_required" as const,
            label: "Action required",
            detail:
              "Instagram token is set, but META_APP_SECRET is missing so incoming webhook signatures are not enforced.",
            actionHint:
              "Add META_APP_SECRET from your Meta App Dashboard before enabling live production traffic.",
          }
      : {
          status: "not_connected" as const,
          label: "Not connected",
          detail:
            "Official Instagram Professional account credentials are not configured. Inbound testing runs in local demonstration mode.",
          actionHint: instagramOAuthConfigured
            ? "Click Connect Instagram to link your Instagram Professional account."
            : "Set META_APP_ID and META_APP_SECRET (with instagram_business_basic & instagram_business_manage_messages) to connect via OAuth.",
        };

  const telegram = telegramConfigured
    ? {
        status: "connected" as const,
        label: "Connected",
        detail:
          "Telegram bot token and creator chat ID are configured for mobile approval notifications.",
      }
    : tgToken || tgChat
      ? {
          status: "action_required" as const,
          label: "Action required",
          detail:
            "Telegram configuration is incomplete. Both TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are required.",
          actionHint:
            "Provide both your Telegram bot token and verified creator chat ID.",
        }
      : {
          status: "not_connected" as const,
          label: "Not connected",
          detail:
            "Mobile Telegram approvals are optional and currently disabled. All approvals remain available in the Inbox.",
          actionHint:
            "Create a bot with @BotFather and add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to enable phone approvals.",
        };

  const gemini = geminiConfigured
    ? {
        status: "connected" as const,
        label: "Connected",
        detail: `Configured to use ${geminiModel} for requirement extraction and reply drafting. Pricing remains deterministic.`,
      }
    : {
        status: "not_connected" as const,
        label: "Not connected",
        detail:
          "No Gemini API key configured. The assistant uses deterministic fallback drafting and extraction without external AI calls.",
        actionHint:
          "Add GEMINI_API_KEY in server environment variables to enable live Gemini drafting.",
      };

  return {
    geminiConfigured,
    geminiModel,
    instagramConfigured: Boolean(hasValidDbIg || instagramToken),
    instagramOAuthConfigured,
    instagramUsername: dbConnection?.igUsername ?? null,
    metaVerifyTokenSet,
    metaAppSecretSet,
    telegramConfigured,
    instagram,
    telegram,
    gemini,
  };
}

export function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret = process.env.META_APP_SECRET
): boolean {
  const secret = appSecret?.trim();
  if (!secret) {
    // Fail closed when live Instagram traffic is enabled or in production
    if (
      process.env.NODE_ENV === "production" ||
      Boolean(process.env.INSTAGRAM_ACCESS_TOKEN?.trim())
    ) {
      return false;
    }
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
  text: string,
  overrideAuth?: {
    accessToken: string;
    accountId?: string;
    authKind?: "instagram_login" | "page_graph";
  }
): Promise<{
  delivered: boolean;
  uncertain?: boolean;
  tokenExpired?: boolean;
  channel: "instagram" | "simulator";
  externalMessageId: string | null;
  warning?: string;
}> {
  const token =
    overrideAuth?.accessToken?.trim() ||
    process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!token) {
    return {
      delivered: false,
      channel: "simulator",
      externalMessageId: null,
      warning:
        "Instagram account is not connected. Reply was saved locally — copy and send manually or connect Instagram in Integrations.",
    };
  }

  const accountId =
    overrideAuth?.accountId?.trim() ||
    process.env.INSTAGRAM_ACCOUNT_ID?.trim() ||
    "me";
  const graphHost =
    overrideAuth?.authKind === "instagram_login"
      ? "graph.instagram.com"
      : "graph.facebook.com";
  const url = `https://${graphHost}/v21.0/${encodeURIComponent(accountId)}/messages`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipient: { id: recipientId },
        message: { text },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    return {
      delivered: false,
      uncertain: true,
      channel: "instagram",
      externalMessageId: null,
      warning: `Instagram delivery status is uncertain (${err instanceof Error ? err.message : "network error"}). Please check your Instagram inbox before resending.`,
    };
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const errorText = await response.text();
    const isTransient = response.status >= 500 || response.status === 429;
    const isTokenExpired =
      response.status === 401 ||
      (response.status === 400 && /\"code\"\s*:\s*190\b/i.test(errorText));
    return {
      delivered: false,
      uncertain: isTransient,
      tokenExpired: isTokenExpired,
      channel: "instagram",
      externalMessageId: null,
      warning: isTokenExpired
        ? "Instagram OAuth session expired or was revoked. Reconnect your account in Integrations; reply preserved locally."
        : `Could not send through Instagram (${response.status}). Please send manually or reconnect your account. (${errorText.slice(0, 120)})`,
    };
  }

  const data = (await response.json()) as { message_id?: string };
  return {
    delivered: true,
    channel: "instagram",
    externalMessageId: data.message_id ?? null,
  };
}
