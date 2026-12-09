import { NextRequest, NextResponse } from "next/server";
import { getCreatorSession } from "@/lib/auth";
import {
  createDealTask,
  deleteDealTask,
  ensureDefaultChecklistForThread,
  listDealTasks,
  updateDealTask,
} from "@/lib/db";
import { sendTelegramDeadlineReminders } from "@/lib/telegram";
import type { DealTaskCategory } from "@/lib/types";

export async function GET(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const threadId = searchParams.get("threadId") || undefined;
  return NextResponse.json({ tasks: listDealTasks(threadId) });
}

export async function POST(req: NextRequest) {
  const session = await getCreatorSession();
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
      const tasks = listDealTasks();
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
      const tasks = ensureDefaultChecklistForThread(body.threadId);
      return NextResponse.json({ tasks });
    }

    if (!body.threadId || !body.title?.trim()) {
      return NextResponse.json(
        { error: "Collaboration and task title are required." },
        { status: 400 }
      );
    }

    const task = createDealTask({
      threadId: body.threadId,
      brandName: body.brandName,
      title: body.title,
      category: body.category ?? "custom",
      dueDate: body.dueDate ?? null,
      isContractual: body.isContractual ?? false,
      notes: body.notes ?? null,
    });

    return NextResponse.json({ task, tasks: listDealTasks() }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create task." },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getCreatorSession();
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
    const task = updateDealTask(body.id, body);
    return NextResponse.json({ task, tasks: listDealTasks() });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not update task." },
      { status: 404 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const session = await getCreatorSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Task ID is required." }, { status: 400 });
  }
  deleteDealTask(id);
  return NextResponse.json({ tasks: listDealTasks() });
}
