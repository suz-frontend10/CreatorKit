import { NextRequest, NextResponse } from "next/server";
import {
  createDealTask,
  deleteDealTask,
  ensureDefaultChecklistForThread,
  listDealTasks,
  updateDealTask,
} from "@/lib/db";
import { getValidatedSession } from "@/lib/session";
import { sendTelegramDeadlineReminders } from "@/lib/telegram";
import type { DealTaskCategory } from "@/lib/types";

export async function GET(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const threadId = searchParams.get("threadId") || undefined;
  return NextResponse.json({ tasks: await listDealTasks(threadId, session.creatorId) });
}

export async function POST(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      action?: "create" | "generate_checklist" | "send_reminders";
      threadId?: string;
      brandName?: string;
      title?: string;
      category?: DealTaskCategory;
      dueDate?: string | null;
      isContractual?: boolean;
      notes?: string | null;
    };

    if (body.action === "send_reminders") {
      const tasks = await listDealTasks(undefined, session.creatorId);
      const res = await sendTelegramDeadlineReminders(tasks);
      return NextResponse.json(res);
    }

    if (body.action === "generate_checklist") {
      if (!body.threadId) {
        return NextResponse.json(
          { error: "Collaboration ID is required." },
          { status: 400 }
        );
      }
      const tasks = await ensureDefaultChecklistForThread(body.threadId);
      return NextResponse.json({ tasks });
    }

    if (!body.threadId || !body.title?.trim()) {
      return NextResponse.json(
        { error: "Collaboration and task title are required." },
        { status: 400 }
      );
    }

    const task = await createDealTask({
      threadId: body.threadId,
      creatorId: session.creatorId,
      brandName: body.brandName,
      title: body.title,
      category: body.category ?? "custom",
      dueDate: body.dueDate ?? null,
      isContractual: body.isContractual ?? false,
      notes: body.notes ?? null,
    });

    return NextResponse.json({ task, tasks: await listDealTasks(undefined, session.creatorId) }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create task." },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      id: string;
      title?: string;
      category?: DealTaskCategory;
      dueDate?: string | null;
      isContractual?: boolean;
      completed?: boolean;
      notes?: string | null;
    };
    if (!body.id) {
      return NextResponse.json({ error: "Task ID is required." }, { status: 400 });
    }
    const task = await updateDealTask(body.id, body, session.creatorId);
    return NextResponse.json({ task, tasks: await listDealTasks(undefined, session.creatorId) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update task." },
      { status: 404 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getValidatedSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Task ID is required." }, { status: 400 });
  }
  const owned = (await listDealTasks(undefined, session.creatorId)).some((t) => t.id === id);
  if (!owned) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }
  await deleteDealTask(id, session.creatorId);
  return NextResponse.json({ tasks: await listDealTasks(undefined, session.creatorId) });
}
