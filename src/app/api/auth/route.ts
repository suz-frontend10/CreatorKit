import { NextRequest, NextResponse } from "next/server";
import {
  checkRateLimit,
  getClearedSessionCookieConfig,
  getSessionCookieConfig,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import {
  createCreatorAccount,
  createIsolatedDemoWorkspace,
  getCreatorAccount,
  getCreatorAccountByEmail,
  getCreatorProfile,
  resetDemoWorkspace,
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
      action?:
        | "login"
        | "register"
        | "demo"
        | "reset_demo"
        | "logout"
        | "update_password"
        | "revoke_sessions";
      email?: string;
      password?: string;
      newPassword?: string;
      displayName?: string;
      handle?: string;
      niche?: string;
      currency?: string;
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

    if (body.action === "reset_demo") {
      const session = await getValidatedSession();
      if (!session || !session.isDemoWorkspace) {
        return NextResponse.json(
          { error: "Reset is only available inside a demo sandbox." },
          { status: 403 }
        );
      }
      await resetDemoWorkspace(session.creatorId);
      return NextResponse.json({ ok: true });
    }

    if (body.action === "update_password") {
      const session = await getValidatedSession();
      if (!session) {
        return NextResponse.json(
          { error: "Please sign in first." },
          { status: 401 }
        );
      }
      if (session.isDemoWorkspace) {
        return NextResponse.json(
          { error: "Demo workspace credentials cannot be changed. Create a free account for your own studio." },
          { status: 403 }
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

    if (body.action === "register") {
      const registerRate = checkRateLimit(`register:${clientIp}`, 15, 15 * 60_000);
      if (!registerRate.allowed) {
        return NextResponse.json(
          { error: "Too many sign-up attempts. Please wait a few minutes and try again." },
          { status: 429 }
        );
      }

      const cleanEmail = body.email?.trim().toLowerCase() ?? "";
      const cleanPassword = body.password ?? "";
      const cleanName = body.displayName?.trim() ?? "";
      const cleanHandle = body.handle?.trim() ?? "";

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        );
      }
      if (cleanName.length < 2) {
        return NextResponse.json(
          { error: "Please enter your creator or studio name." },
          { status: 400 }
        );
      }
      if (cleanHandle.replace(/^@+/, "").length < 2) {
        return NextResponse.json(
          { error: "Please enter your Instagram handle." },
          { status: 400 }
        );
      }
      if (cleanPassword.length < 8) {
        return NextResponse.json(
          { error: "Password must be at least 8 characters." },
          { status: 400 }
        );
      }

      try {
        const created = await createCreatorAccount({
          email: cleanEmail,
          password: cleanPassword,
          displayName: cleanName,
          handle: cleanHandle,
          niche: body.niche,
          currency: body.currency,
        });

        const token = signSessionToken({
          creatorId: created.account.id,
          handle: created.profile.handle,
          displayName: created.profile.displayName,
          email: created.account.email,
          sessionVersion: created.account.sessionVersion,
          isDemoWorkspace: false,
        });

        const res = NextResponse.json(
          {
            ok: true,
            session: {
              creatorId: created.account.id,
              handle: created.profile.handle,
              displayName: created.profile.displayName,
              email: created.account.email,
              sessionVersion: created.account.sessionVersion,
              isDemoWorkspace: false,
            },
          },
          { status: 201 }
        );
        res.cookies.set(getSessionCookieConfig(token));
        return res;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Could not create account.";
        const status = message.toLowerCase().includes("already exists") ? 409 : 400;
        return NextResponse.json({ error: message }, { status });
      }
    }

    if (body.action === "demo") {
      const demo = await createIsolatedDemoWorkspace();
      const token = signSessionToken({
        creatorId: demo.account.id,
        handle: demo.profile.handle,
        displayName: demo.profile.displayName,
        email: demo.account.email,
        sessionVersion: demo.account.sessionVersion,
        isDemoWorkspace: true,
      });
      const res = NextResponse.json({
        ok: true,
        session: {
          creatorId: demo.account.id,
          handle: demo.profile.handle,
          displayName: demo.profile.displayName,
          email: demo.account.email,
          sessionVersion: demo.account.sessionVersion,
          isDemoWorkspace: true,
        },
      });
      res.cookies.set(getSessionCookieConfig(token));
      return res;
    }

    // Standard email + password sign-in across all creator accounts
    const emailInput = body.email?.trim().toLowerCase() ?? "";
    const passwordInput = body.password ?? "";
    const account = await getCreatorAccountByEmail(emailInput);
    if (!account || !verifyPassword(passwordInput, account.passwordHash)) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const profile = await getCreatorProfile(account.id);
    const token = signSessionToken({
      creatorId: account.id,
      handle: profile.handle,
      displayName: profile.displayName,
      email: account.email,
      sessionVersion: account.sessionVersion,
      isDemoWorkspace: false,
    });
    const res = NextResponse.json({
      ok: true,
      session: {
        creatorId: account.id,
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
