import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, upsertInstagramConnection } from "@/lib/db";
import { getValidatedSession } from "@/lib/session";

const OAUTH_STATE_COOKIE = "creatorkit_ig_oauth_state";

function verifyOAuthState(
  stateParam: string | null,
  cookieState: string | undefined,
  expectedCreatorId: number
): boolean {
  if (!stateParam || !cookieState || stateParam !== cookieState) return false;
  const parts = stateParam.split(":");
  if (parts.length !== 3) return false;
  const [creatorStr, nonce, sig] = parts;
  if (Number(creatorStr) !== expectedCreatorId || !nonce || !sig) return false;
  const secret =
    process.env.CREATORKIT_SESSION_SECRET?.trim() || "creatorkit-dev-secret";
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${creatorStr}:${nonce}`)
    .digest("hex");
  if (expectedSig.length !== sig.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(expectedSig, "hex"),
    Buffer.from(sig, "hex")
  );
}

export async function GET(req: NextRequest) {
  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/$/, "") ||
    req.nextUrl.origin;

  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.redirect(`${appOrigin}/?ig_error=unauthorized`);
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const oauthError = req.nextUrl.searchParams.get("error");
  const cookieState = req.cookies.get(OAUTH_STATE_COOKIE)?.value;

  if (oauthError) {
    const res = NextResponse.redirect(
      `${appOrigin}/?ig_error=${encodeURIComponent(oauthError)}`
    );
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  }

  if (!verifyOAuthState(state, cookieState, session.creatorId) || !code) {
    const res = NextResponse.redirect(`${appOrigin}/?ig_error=invalid_state`);
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  }

  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    const res = NextResponse.redirect(`${appOrigin}/?ig_error=missing_config`);
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  }

  const redirectUri = `${appOrigin}/api/integrations/instagram/callback`;
  const form = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    grant_type: "authorization_code",
    redirect_uri: redirectUri,
    code,
  });

  const tokenRes = await fetch("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    body: form,
  });
  if (!tokenRes.ok) {
    const res = NextResponse.redirect(`${appOrigin}/?ig_error=token_exchange`);
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  }

  const shortTokenData = (await tokenRes.json()) as {
    access_token?: string;
    user_id?: string | number;
  };
  let finalToken = shortTokenData.access_token?.trim() || "";
  let expiresAt: string | null = null;
  const igUserId = shortTokenData.user_id ? String(shortTokenData.user_id) : "me";

  if (!finalToken) {
    const res = NextResponse.redirect(`${appOrigin}/?ig_error=empty_token`);
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  }

  // Upgrade short-lived token to a 60-day long-lived Instagram user token when supported
  try {
    const longUrl = new URL("https://graph.instagram.com/access_token");
    longUrl.searchParams.set("grant_type", "ig_exchange_token");
    longUrl.searchParams.set("client_secret", appSecret);
    longUrl.searchParams.set("access_token", finalToken);
    const longRes = await fetch(longUrl.toString());
    if (longRes.ok) {
      const longJson = (await longRes.json()) as {
        access_token?: string;
        expires_in?: number;
      };
      if (longJson.access_token) finalToken = longJson.access_token;
      if (longJson.expires_in) {
        expiresAt = new Date(
          Date.now() + longJson.expires_in * 1000
        ).toISOString();
      }
    }
  } catch {
    // retain short-lived token cleanly if long-lived exchange fails
  }

  // Fetch authenticated Instagram handle for UI display
  let igUsername: string | null = null;
  try {
    const meRes = await fetch(
      `https://graph.instagram.com/me?fields=id,username&access_token=${encodeURIComponent(finalToken)}`
    );
    if (meRes.ok) {
      const meJson = (await meRes.json()) as { username?: string };
      igUsername = meJson.username ?? null;
    }
  } catch {
    igUsername = null;
  }

  await upsertInstagramConnection({
    creatorId: session.creatorId,
    igUserId,
    igUsername,
    accessToken: finalToken,
    authKind: "instagram_login",
    expiresAt,
    scopes: ["instagram_business_basic", "instagram_business_manage_messages"],
  });

  await appendAuditLog({
    creatorId: session.creatorId,
    entityType: "auth",
    entityId: igUserId,
    action: "instagram_connected_oauth",
    actor: session.email,
    details: { igUsername, expiresAt },
  });

  const okRes = NextResponse.redirect(`${appOrigin}/?ig=connected`);
  okRes.cookies.delete(OAUTH_STATE_COOKIE);
  return okRes;
}
