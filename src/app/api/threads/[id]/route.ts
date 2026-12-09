import { NextRequest, NextResponse } from "next/server";
import {
  ensureDefaultChecklistForThread,
  getThreadWithMessages,
  rejectPendingMessagesForThread,
  updateThread,
} from "@/lib/db";
import type { DealStage } from "@/lib/types";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const thread = getThreadWithMessages(id);
  if (!thread) {
    return NextResponse.json({ error: "Thread not found" }, { status: 404 });
  }
  return NextResponse.json({ thread });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as Partial<{
      stage: DealStage;
      brandName: string | null;
      contactEmail: string | null;
      agreedTotal: number | null;
      quotedTotal: number | null;
      requiresApproval: boolean;
      aiPaused: boolean;
    }>;

    if (body.requiresApproval === false) {
      rejectPendingMessagesForThread(id);
    }

    const updated = updateThread(id, body);
    if (updated.stage === "agreed") {
      ensureDefaultChecklistForThread(id);
    }

    const thread = getThreadWithMessages(id);
    return NextResponse.json({ thread });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update thread";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}
