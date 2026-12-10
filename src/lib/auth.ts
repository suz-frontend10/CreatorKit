import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import type { CreatorSession } from "./types";

const SESSION_COOKIE_NAME = "creatorkit_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

let cachedSecret: string | null = null;

function getSessionSecret(): string {
  const envSecret = process.env.CREATORKIT_SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  if (cachedSecret) return cachedSecret;

  const secretFile = path.join(process.cwd(), "data", ".session_secret");
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, "utf8").trim();
      if (saved.length >= 32) {
        cachedSecret = saved;
        return saved;
      }
    }
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    cachedSecret = generated;
    return generated;
  } catch {
    cachedSecret = crypto.randomBytes(32).toString("hex");
    return cachedSecret;
  }
}

// Scrypt with explicit cost parameters (N=16384, r=8, p=1)
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 })
    .toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface SessionPayload {
  creatorId: number;
  handle: string;
  displayName: string;
  email: string;
  sessionVersion: number;
  isDemoWorkspace: boolean;
  exp: number;
}

export function signSessionToken(session: CreatorSession): string {
  const payload: SessionPayload = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded, "utf8")
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string,
  expectedVersion?: number
): CreatorSession | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded, "utf8")
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    const version = Number(parsed.sessionVersion ?? 1);
    if (expectedVersion !== undefined && version !== expectedVersion) {
      return null;
    }
    return {
      creatorId: parsed.creatorId,
      handle: parsed.handle,
      displayName: parsed.displayName,
      email: parsed.email,
      sessionVersion: version,
      isDemoWorkspace: Boolean(parsed.isDemoWorkspace),
    };
  } catch {
    return null;
  }
}

export async function getCreatorSession(
  expectedVersionLookup?: (creatorId: number) => Promise<number | null> | number | null
): Promise<CreatorSession | null> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!raw) return null;
    const unverified = verifySessionToken(raw);
    if (!unverified) return null;
    if (expectedVersionLookup) {
      const expectedVersion = await expectedVersionLookup(unverified.creatorId);
      if (
        expectedVersion === null ||
        unverified.sessionVersion !== expectedVersion
      ) {
        return null;
      }
    }
    return unverified;
  } catch {
    return null;
  }
}

export function assertResourceOwnership(
  sessionCreatorId: number,
  resourceCreatorId: number
): boolean {
  return sessionCreatorId === resourceCreatorId;
}

// Lightweight sliding-window rate limiter for auth & webhook endpoints
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests = 30,
  windowMs = 60_000
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [k, timestamps] of rateBuckets.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        rateBuckets.delete(k);
      } else {
        rateBuckets.set(k, fresh);
      }
    }
  }
  const hits = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (hits.length >= maxRequests) {
    rateBuckets.set(key, hits);
    return { allowed: false, remaining: 0 };
  }
  hits.push(now);
  rateBuckets.set(key, hits);
  return { allowed: true, remaining: maxRequests - hits.length };
}

function shouldUseSecureCookie(): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  return Boolean(appUrl && appUrl.startsWith("https://"));
}

export function getSessionCookieConfig(token: string) {
  return {
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: shouldUseSecureCookie(),
  };
}

export function getClearedSessionCookieConfig() {
  return {
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
    secure: shouldUseSecureCookie(),
  };
}
