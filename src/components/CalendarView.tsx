"use client";

import { useMemo, useState } from "react";
import {
  Bell,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ExternalLink,
  ListChecks,
  Plus,
  Trash2,
} from "lucide-react";
import type { DealTask, DealTaskCategory, Thread } from "@/lib/types";

interface CalendarViewProps {
  tasks: DealTask[];
  threads: Thread[];
  telegramConfigured: boolean;
  onRefresh: () => Promise<void>;
  onOpenThread: (threadId: string) => void;
}

const CATEGORY_META: Record<
  DealTaskCategory,
  { label: string; badgeClass: string }
> = {
  contract: {
    label: "Contract / Deposit",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  brief: {
    label: "Brief / Product",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  draft_due: {
    label: "Draft Due",
    badgeClass: "bg-amber-500/20 text-amber-200 border-amber-500/40",
  },
  post_live: {
    label: "Go-Live Post",
    badgeClass: "bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/40",
  },
  payment: {
    label: "Payment",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  rights_end: {
    label: "Rights / Exclusivity End",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
  custom: {
    label: "Checklist Item",
    badgeClass: "bg-zinc-800 text-zinc-300 border-zinc-700",
  },
};

export function CalendarView({
  tasks,
  threads,
  telegramConfigured,
  onRefresh,
  onOpenThread,
}: CalendarViewProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const soonCutoff = new Date(Date.now() + 3 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const [monthCursor, setMonthCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "open" | "urgent" | "completed" | "all"
  >("open");
  const [threadFilter, setThreadFilter] = useState<string>("all");

  const dealThreads = threads.filter(
    (t) => t.intent !== "fan_dm" && t.intent !== "spam"
  );

  const [newTask, setNewTask] = useState({
    threadId: dealThreads[0]?.id ?? "",
    title: "",
    category: "draft_due" as DealTaskCategory,
    dueDate: todayIso,
    notes: "",
  });
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const counts = useMemo(() => {
    const open = tasks.filter((t) => !t.completed);
    const overdue = open.filter((t) => t.dueDate && t.dueDate < todayIso);
    const dueSoon = open.filter(
      (t) => t.dueDate && t.dueDate >= todayIso && t.dueDate <= soonCutoff
    );
    const completed = tasks.filter((t) => t.completed);
    return {
      open: open.length,
      overdue: overdue.length,
      dueSoon: dueSoon.length,
      completed: completed.length,
    };
  }, [tasks, todayIso, soonCutoff]);

  const calendarDays = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ iso: null, day: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const mm = String(month + 1).padStart(2, "0");
      const dd = String(day).padStart(2, "0");
      cells.push({ iso: `${year}-${mm}-${dd}`, day });
    }
    return cells;
  }, [monthCursor]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, DealTask[]>();
    for (const t of tasks) {
      if (!t.dueDate) continue;
      const list = map.get(t.dueDate) ?? [];
      list.push(t);
      map.set(t.dueDate, list);
    }
    return map;
  }, [tasks]);

  const filteredTasks = tasks.filter((t) => {
    if (selectedDate && t.dueDate !== selectedDate) return false;
    if (threadFilter !== "all" && t.threadId !== threadFilter) return false;
    if (statusFilter === "open" && t.completed) return false;
    if (statusFilter === "completed" && !t.completed) return false;
    if (
      statusFilter === "urgent" &&
      (t.completed || !t.dueDate || t.dueDate > soonCutoff)
    ) {
      return false;
    }
    return true;
  });

  async function toggleTask(task: DealTask) {
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: task.id, completed: !task.completed }),
    });
    await onRefresh();
  }

  async function updateDueDate(taskId: string, dueDate: string) {
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: taskId, dueDate: dueDate || null }),
    });
    await onRefresh();
  }

  async function deleteTask(id: string) {
    await fetch(`/api/tasks?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTask.threadId || !newTask.title.trim()) return;
    setBusy(true);
    try {
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          ...newTask,
        }),
      });
      setNewTask({ ...newTask, title: "", notes: "" });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function generateChecklistForSelected() {
    if (threadFilter === "all") return;
    setBusy(true);
    try {
      await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_checklist",
          threadId: threadFilter,
        }),
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function sendDeadlineReminders() {
    setBusy(true);
    setReminderNotice(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_reminders" }),
      });
      const data = await res.json();
      if (data.sent) {
        setReminderNotice(`Sent ${data.count} deadline reminder(s) to Telegram.`);
      } else {
        setReminderNotice(
          data.error || "Configure TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID to send reminders."
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const monthLabel = monthCursor.toLocaleString("en-US", {
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-4">
      {/* KPI Summary + Reminder Button */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Open Deliverables</p>
          <p className="mt-1 text-2xl font-bold text-zinc-100">{counts.open}</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Due Within 3 Days</p>
          <p className="mt-1 text-2xl font-bold text-amber-300">
            {counts.dueSoon}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Overdue</p>
          <p className="mt-1 text-2xl font-bold text-rose-400">
            {counts.overdue}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Completed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300">
            {counts.completed}
          </p>
        </div>
        <div className="col-span-2 flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 lg:col-span-1">
          <p className="text-xs text-zinc-400">Deadline Alerts</p>
          <button
            type="button"
            disabled={busy}
            onClick={sendDeadlineReminders}
            className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
          >
            <Bell className="h-3.5 w-3.5" />
            {telegramConfigured ? "Ping Telegram" : "Test Reminder"}
          </button>
        </div>
      </div>

      {reminderNotice && (
        <div className="rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs text-zinc-200">
          {reminderNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Monthly Content & Deadline Calendar */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-fuchsia-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                {monthLabel}
              </h2>
              {selectedDate && (
                <button
                  onClick={() => setSelectedDate(null)}
                  className="rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2.5 py-0.5 text-[11px] text-fuchsia-200"
                >
                  Showing {selectedDate} ✕
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  setMonthCursor(
                    new Date(
                      monthCursor.getFullYear(),
                      monthCursor.getMonth() - 1,
                      1
                    )
                  )
                }
                className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  const d = new Date();
                  setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1));
                  setSelectedDate(null);
                }}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Today
              </button>
              <button
                onClick={() =>
                  setMonthCursor(
                    new Date(
                      monthCursor.getFullYear(),
                      monthCursor.getMonth() + 1,
                      1
                    )
                  )
                }
                className="rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-zinc-300 hover:bg-zinc-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-zinc-500">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell, idx) => {
              if (!cell.iso) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-[82px] rounded-xl border border-zinc-900/40 bg-zinc-950/20"
                  />
                );
              }
              const dayTasks = tasksByDate.get(cell.iso) ?? [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDate;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() =>
                    setSelectedDate(isSelected ? null : cell.iso)
                  }
                  className={`flex min-h-[82px] flex-col items-start rounded-xl border p-1.5 text-left transition ${
                    isSelected
                      ? "border-fuchsia-500 bg-fuchsia-500/10"
                      : isToday
                        ? "border-sky-500/50 bg-sky-500/5"
                        : "border-zinc-800/80 bg-zinc-950/60 hover:border-zinc-700"
                  }`}
                >
                  <span
                    className={`text-[11px] font-semibold ${
                      isToday ? "text-sky-300" : "text-zinc-400"
                    }`}
                  >
                    {cell.day}
                  </span>
                  <div className="mt-1 w-full space-y-1 overflow-hidden">
                    {dayTasks.slice(0, 2).map((t) => (
                      <div
                        key={t.id}
                        className={`truncate rounded px-1 py-0.5 text-[10px] border ${
                          t.completed
                            ? "border-zinc-800 bg-zinc-900 text-zinc-500 line-through"
                            : CATEGORY_META[t.category].badgeClass
                        }`}
                      >
                        {t.brandName}: {t.title}
                      </div>
                    ))}
                    {dayTasks.length > 2 && (
                      <p className="text-[10px] text-zinc-400 pl-0.5">
                        +{dayTasks.length - 2} more
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Deliverable Checklist & Add Deadline */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Deliverable Checklist
                </h2>
              </div>
              <select
                value={threadFilter}
                onChange={(e) => setThreadFilter(e.target.value)}
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200"
              >
                <option value="all">All Brands</option>
                {dealThreads.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.brandName || t.senderName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "open", label: "Open" },
                  { id: "urgent", label: "Overdue / Due Soon" },
                  { id: "completed", label: "Done" },
                  { id: "all", label: "All" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium border ${
                    statusFilter === tab.id
                      ? "border-fuchsia-500/40 bg-fuchsia-500/20 text-fuchsia-200"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}

              {threadFilter !== "all" && (
                <button
                  type="button"
                  onClick={generateChecklistForSelected}
                  className="ml-auto rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  + Auto-Generate 6-Step Checklist
                </button>
              )}
            </div>

            <div className="max-h-[380px] overflow-y-auto space-y-2 pr-1">
              {filteredTasks.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-800 p-5 text-center text-xs text-zinc-500">
                  No checklist items match this filter.
                </p>
              ) : (
                filteredTasks.map((task) => {
                  const isOverdue =
                    !task.completed && task.dueDate && task.dueDate < todayIso;
                  const meta = CATEGORY_META[task.category];
                  return (
                    <div
                      key={task.id}
                      className={`rounded-xl border p-3 transition ${
                        task.completed
                          ? "border-zinc-800/70 bg-zinc-950/40 opacity-75"
                          : isOverdue
                            ? "border-rose-500/40 bg-rose-500/5"
                            : "border-zinc-800 bg-zinc-950/80"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => toggleTask(task)}
                          className="mt-0.5 shrink-0 text-zinc-400 hover:text-emerald-400"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={`text-xs font-medium ${
                                task.completed
                                  ? "line-through text-zinc-500"
                                  : "text-zinc-100"
                              }`}
                            >
                              {task.title}
                            </p>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onOpenThread(task.threadId)}
                                title="Open brand DM thread"
                                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTask(task.id)}
                                title="Delete task"
                                className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="font-semibold text-zinc-300">
                              {task.brandName}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <input
                              type="date"
                              value={task.dueDate ?? ""}
                              onChange={(e) =>
                                updateDueDate(task.id, e.target.value)
                              }
                              className={`rounded border bg-zinc-900 px-1.5 py-0.5 text-[10px] ${
                                isOverdue
                                  ? "border-rose-500/50 text-rose-300"
                                  : "border-zinc-800 text-zinc-300"
                              }`}
                            />
                          </div>

                          {task.notes && (
                            <p className="text-[11px] text-zinc-400">
                              {task.notes}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Add Custom Deliverable Deadline */}
          <form
            onSubmit={addTask}
            className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-2.5 text-xs"
          >
            <p className="font-semibold text-zinc-200">
              Add Deliverable / Video Deadline
            </p>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newTask.threadId}
                onChange={(e) =>
                  setNewTask({ ...newTask, threadId: e.target.value })
                }
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
              >
                {dealThreads.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.brandName || t.senderName}
                  </option>
                ))}
              </select>
              <select
                value={newTask.category}
                onChange={(e) =>
                  setNewTask({
                    ...newTask,
                    category: e.target.value as DealTaskCategory,
                  })
                }
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-zinc-100"
              >
                {Object.entries(CATEGORY_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                placeholder="e.g. Submit Reel draft v1"
                value={newTask.title}
                onChange={(e) =>
                  setNewTask({ ...newTask, title: e.target.value })
                }
                className="col-span-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
              />
              <input
                type="date"
                value={newTask.dueDate}
                onChange={(e) =>
                  setNewTask({ ...newTask, dueDate: e.target.value })
                }
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-2 py-2 text-zinc-100"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !newTask.title.trim() || !newTask.threadId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-3.5 py-1.5 font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to Checklist & Calendar
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
