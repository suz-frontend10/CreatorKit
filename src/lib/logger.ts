const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|apiKey|api_key|floor|barterMin|authorization|cookie|database_url|private|notes)/i;

function sanitizeValue(key: string, val: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (SENSITIVE_KEY_PATTERN.test(key)) {
    return "[REDACTED]";
  }
  if (typeof val === "string") {
    if (val.startsWith("postgresql://") || val.startsWith("postgres://")) {
      return "[REDACTED_DB_URL]";
    }
    if (/^(Bearer\s+|AIza|EAA|xoxb-)/i.test(val)) {
      return "[REDACTED_CREDENTIAL]";
    }
    return val.length > 400 ? `${val.slice(0, 400)}…` : val;
  }
  if (Array.isArray(val)) {
    return val.slice(0, 20).map((item) => sanitizeValue(key, item, depth + 1));
  }
  if (val && typeof val === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      clean[k] = sanitizeValue(k, v, depth + 1);
    }
    return clean;
  }
  return val;
}

export function redactSensitiveForLog<T>(payload: T): T {
  return sanitizeValue("", payload, 0) as T;
}

export function logStructuredEvent(params: {
  level?: "info" | "warn" | "error";
  event: string;
  creatorId?: number;
  threadId?: string;
  details?: Record<string, unknown>;
}): void {
  const entry = {
    ts: new Date().toISOString(),
    level: params.level ?? "info",
    event: params.event,
    ...(params.creatorId !== undefined ? { creatorId: params.creatorId } : {}),
    ...(params.threadId ? { threadId: params.threadId } : {}),
    ...(params.details ? { details: redactSensitiveForLog(params.details) } : {}),
  };

  if (entry.level === "error") {
    console.error(JSON.stringify(entry));
  } else if (entry.level === "warn") {
    console.warn(JSON.stringify(entry));
  } else if (process.env.CREATORKIT_DEBUG_LOGS === "true") {
    console.info(JSON.stringify(entry));
  }
}
