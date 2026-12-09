import { NextRequest, NextResponse } from "next/server";
import {
  getClearedSessionCookieConfig,
  getCreatorSession,
  getSessionCookieConfig,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import {
  getCreatorAccount,
  getCreatorProfile,
  updateCreatorAccountPassword,
} from "@/lib/db";

export async function GET() {
  const session = await getCreatorSession();
  return NextResponse.json({ session });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "login" | "demo" | "logout" | "update_password";
      email?: string;
      password?: string;
      newPassword?: string;
    };

    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true });
      res.cookies.set(getClearedSessionCookieConfig());
      return res;
    }

    if (body.action === "update_password") {
      const session = await getCreatorSession();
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
      updateCreatorAccountPassword(nextEmail, body.newPassword);
      const token = signSessionToken({
        ...session,
        email: nextEmail,
        isDemoWorkspace: false,
      });
      const res = NextResponse.json({ ok: true });
      res.cookies.set(getSessionCookieConfig(token));
      return res;
    }

    const profile = getCreatorProfile();

    if (body.action === "demo") {
      const token = signSessionToken({
        creatorId: profile.id,
        handle: profile.handle,
        displayName: profile.displayName,
        email: profile.email,
        isDemoWorkspace: true,
      });
      const res = NextResponse.json({
        ok: true,
        session: {
          creatorId: profile.id,
          handle: profile.handle,
          displayName: profile.displayName,
          email: profile.email,
          isDemoWorkspace: true,
        },
      });
      res.cookies.set(getSessionCookieConfig(token));
      return res;
    }

    // Standard email + password sign-in
    const account = getCreatorAccount();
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
      isDemoWorkspace: false,
    });
    const res = NextResponse.json({
      ok: true,
      session: {
        creatorId: profile.id,
        handle: profile.handle,
        displayName: profile.displayName,
        email: account.email,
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
