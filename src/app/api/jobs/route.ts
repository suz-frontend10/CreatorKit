import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { listBackgroundJobs, listNotifications } from "@/lib/db";
import { ensureRecurringStudioJobs, runDueBackgroundJobs } from "@/lib/jobs";
import { getValidatedSession } from "@/lib/session";

function hasValidCronSecret(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const authHeader = req.headers.get("authorization") || "";
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) return false;
  const supplied = authHeader.slice(prefix.length).trim();
  if (supplied.length !== secret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(secret));
}

export async function GET(req: NextRequest) {
  if (hasValidCronSecret(req)) {
    const creatorId = 1;
    await ensureRecurringStudioJobs(creatorId);
    const result = await runDueBackgroundJobs(creatorId);
    return NextResponse.json({
      ...result,
      notifications: await listNotifications(creatorId),
    });
  }

  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  return NextResponse.json({
    jobs: await listBackgroundJobs(session.creatorId),
  });
}

export async function POST(req: NextRequest) {
  const cronAuthorized = hasValidCronSecret(req);
  const session = cronAuthorized ? null : await getValidatedSession();
  if (!cronAuthorized && !session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const creatorId = session?.creatorId ?? 1;
  await ensureRecurringStudioJobs(creatorId);
  const result = await runDueBackgroundJobs(creatorId);
  return NextResponse.json({
    ...result,
    notifications: await listNotifications(creatorId),
  });
}
