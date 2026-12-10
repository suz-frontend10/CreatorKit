import { NextRequest, NextResponse } from "next/server";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/db";
import { ensureRecurringStudioJobs, runDueBackgroundJobs } from "@/lib/jobs";
import { getValidatedSession } from "@/lib/session";

export async function GET(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  if (searchParams.get("sync") === "1") {
    await ensureRecurringStudioJobs(session.creatorId);
    await runDueBackgroundJobs(session.creatorId);
  }
  return NextResponse.json({
    notifications: await listNotifications(session.creatorId),
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const body = (await req.json()) as {
    action?: "mark_read" | "mark_all_read";
    id?: string;
  };
  if (body.action === "mark_all_read") {
    await markAllNotificationsRead(session.creatorId);
  } else if (body.id) {
    await markNotificationRead(body.id, session.creatorId);
  }
  return NextResponse.json({
    notifications: await listNotifications(session.creatorId),
  });
}
