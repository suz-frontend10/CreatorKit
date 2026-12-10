import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  getClearedSessionCookieConfig,
  getSessionCookieConfig,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import {
  getCreatorAccount,
  getCreatorProfile,
  revokeCreatorSessions,
  updateCreatorAccountPassword,
} from "@/lib/db";
import { getValidatedSession } from "@/lib/session";

export async function GET() {
  const session = await getValidatedSession();
  return NextResponse.json({ session });
}

export async function POST(req: NextRequest) {
  try {
    const clientIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    const rate = checkRateLimit(`auth:${clientIp}`, 30, 10 * 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Please wait a few minutes and try again." },
        { status: 429 }
      );
    }

    const body = (await req.json()) as {
      action?: "login" | "demo" | "logout" | "update_password" | "revoke_sessions";
      email?: string;
      password?: string;
      newPassword?: string;
    };

    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(getClearedSessionCookieConfig());
      return res;
    }

    if (body.action === "revoke_sessions") {
      const session = await getValidatedSession();
      if (!session) {
        return NextResponse.json(
          { error: "Please sign in first." },
          { status: 401 }
        );
      }
      const nextVersion = await revokeCreatorSessions(session.creatorId);
      const token = signSessionToken({
        ...session,
        sessionVersion: nextVersion,
      });
      const res = NextResponse.json({ ok: true, sessionVersion: nextVersion });
      res.cookies.set(getSessionCookieConfig(token));
      return res;
    }

    if (body.action === "update_password") {
      const session = await getValidatedSession();
      if (!session) {
        return NextResponse.json(
          { error: "Please sign in first." },
          { status: 401 }
        );
      }
      if (!body.newPassword || body.newPassword.length < 8) {
        return NextResponse.json(
          { error: "Password must be at least 8 characters." },
          { status: 400 }
        );
      }
      const nextEmail = body.email?.trim() || session.email;
      await updateCreatorAccountPassword(nextEmail, body.newPassword, session.creatorId);
      const updatedAccount = await getCreatorAccount(session.creatorId);
      const token = signSessionToken({
        ...session,
        email: nextEmail,
        sessionVersion: updatedAccount.sessionVersion,
        isDemoWorkspace: false,
      });
      const res = NextResponse.json({ ok: true });
      res.cookies.set(getSessionCookieConfig(token));
      return res;
    }

    const profile = await getCreatorProfile();
    const account = await getCreatorAccount(profile.id);

    if (body.action === "demo") {
      const token = signSessionToken({
        creatorId: profile.id,
        handle: profile.handle,
        displayName: profile.displayName,
        email: profile.email,
        sessionVersion: account.sessionVersion,
        isDemoWorkspace: true,
      });
      const res = NextResponse.json({
        ok: true,
        session: {
          creatorId: profile.id,
          handle: profile.handle,
          displayName: profile.displayName,
          email: profile.email,
          sessionVersion: account.sessionVersion,
          isDemoWorkspace: true,
        },
      });
      res.cookies.set(getSessionCookieConfig(token));
      return res;
    }

    // Standard email + password sign-in
    const emailInput = body.email?.trim().toLowerCase() ?? "";
    const passwordInput = body.password ?? "";
    if (
      emailInput !== account.email.toLowerCase() ||
      !verifyPassword(passwordInput, account.passwordHash)
    ) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const token = signSessionToken({
      creatorId: profile.id,
      handle: profile.handle,
      displayName: profile.displayName,
      email: account.email,
      sessionVersion: account.sessionVersion,
      isDemoWorkspace: false,
    });
    const res = NextResponse.json({
      ok: true,
      session: {
        creatorId: profile.id,
        handle: profile.handle,
        displayName: profile.displayName,
        email: account.email,
        sessionVersion: account.sessionVersion,
        isDemoWorkspace: false,
      },
    });
    res.cookies.set(getSessionCookieConfig(token));
    return res;
  } catch {
    return NextResponse.json(
      { error: "Unable to complete authentication request." },
      { status: 500 }
    );
  }
}
