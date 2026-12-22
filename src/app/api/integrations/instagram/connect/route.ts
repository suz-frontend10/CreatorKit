import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  disconnectInstagramForCreator,
  getCreatorProfile,
} from "@/lib/db";
import { getValidatedSession } from "@/lib/session";

const OAUTH_STATE_COOKIE = "creatorkit_ig_oauth_state";

function signOAuthState(creatorId: number, nonce: string): string {
  const secret =
    process.env.CREATORKIT_SESSION_SECRET?.trim() || "creatorkit-dev-secret";
  const payload = `${creatorId}:${nonce}`;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");
  return `${payload}:${sig}`;
}

export async function GET(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json(
      { error: "Please sign in to connect Instagram." },
      { status: 401 }
    );
  }

  const profile = await getCreatorProfile(session.creatorId);
  if (profile.isDemoAccount) {
    return NextResponse.json(
      { error: "External Instagram connections are disabled inside the Demo Sandbox." },
      { status: 403 }
    );
  }

  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appId || !appSecret) {
    return NextResponse.json(
      {
        error:
          "META_APP_ID and META_APP_SECRET are required on the server before connecting Instagram via Official Meta OAuth.",
      },
      { status: 400 }
    );
  }

  const appOrigin =
    process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/$/, "") ||
    req.nextUrl.origin;
  const redirectUri = `${appOrigin}/api/integrations/instagram/callback`;
  const nonce = crypto.randomBytes(16).toString("hex");
  const signedState = signOAuthState(session.creatorId, nonce);

  const authUrl = new URL("https://www.instagram.com/oauth/authorize");
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set(
    "scope",
    "instagram_business_basic,instagram_business_manage_messages"
  );
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("state", signedState);

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set(OAUTH_STATE_COOKIE, signedState, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}

export async function DELETE() {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  await disconnectInstagramForCreator(session.creatorId);
  await appendAuditLog({
    creatorId: session.creatorId,
    entityType: "auth",
    entityId: String(session.creatorId),
    action: "instagram_disconnected",
    actor: session.email,
  });
  return NextResponse.json({ disconnected: true });
}
