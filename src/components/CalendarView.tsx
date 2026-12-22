"use client";

import { useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ExternalLink,
  Plus,
  Trash2,
} from "lucide-react";
import type { DealTask, DealTaskCategory, Thread } from "@/lib/types";
import {
  addDaysIso,
  detectCalendarConflicts,
  formatDateInTimezone,
} from "@/lib/timezone";
import { EditorialPageHeader, SectionLabel, StudioButton } from "./ui";

interface CalendarViewProps {
  tasks: DealTask[];
  threads: Thread[];
  timezone: string;
  telegramConfigured: boolean;
  onRefresh: () => Promise<void>;
  onOpenThread: (threadId: string) => void;
}

const CATEGORY_META: Record<
  DealTaskCategory,
  { label: string; dotClass: string }
> = {
  contract: { label: "Contract", dotClass: "bg-[#526D80]" },
  brief: { label: "Brief / Product", dotClass: "bg-[#727D64]" },
  draft_due: { label: "Draft submission", dotClass: "bg-[#9A712F]" },
  brand_review: { label: "Brand review", dotClass: "bg-[#727D64]" },
  post_live: { label: "Publishing date", dotClass: "bg-[#843C48]" },
  invoice: { label: "Invoice", dotClass: "bg-[#526D80]" },
  payment: { label: "Payment deadline", dotClass: "bg-[#527052]" },
  rights_end: { label: "Usage-rights expiration", dotClass: "bg-[#77736C]" },
  custom: { label: "Task", dotClass: "bg-[#77736C]" },
};

export function CalendarView({
  tasks,
  threads,
  timezone,
  telegramConfigured,
  onRefresh,
  onOpenThread,
}: CalendarViewProps) {
  const todayIso = formatDateInTimezone(new Date(), timezone);
  const soonCutoff = addDaysIso(todayIso, 3);
  const conflicts = useMemo(
    () => detectCalendarConflicts(tasks, threads, todayIso),
    [tasks, threads, todayIso]
  );

  const [monthCursor, setMonthCursor] = useState(() => {
    const [y, m] = todayIso.split("-").map(Number);
    return new Date(y, (m || 1) - 1, 1);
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
    dueDate: "",
    isContractual: false,
  });
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    const res = await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: taskId, dueDate: dueDate || null }),
    });
    if (res.ok) {
      setReminderNotice(
        `Updated deadline to ${dueDate || "unscheduled"} and recorded change in dossier history.`
      );
    }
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
          dueDate: newTask.dueDate || null,
        }),
      });
      setNewTask({ ...newTask, title: "", dueDate: "" });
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
        setReminderNotice(
          `Sent ${data.count} deadline reminder(s) to Telegram.`
        );
      } else {
        setReminderNotice(
          data.error ||
            "Connect Telegram in Integrations to send mobile deadline reminders."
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
    <div className="space-y-8">
      <EditorialPageHeader
        eyebrow="Creative planning journal"
        title="Calendar"
        subtitle={`Confirmed submission dates, publishing schedules, payment deadlines, and usage-rights expirations (${timezone}).`}
        action={
          <StudioButton
            variant="secondary"
            disabled={busy}
            onClick={sendDeadlineReminders}
          >
            <Bell className="h-4 w-4 text-[#843C48]" />
            {telegramConfigured ? "Send reminders" : "Check reminders"}
          </StudioButton>
        }
      />

      {reminderNotice && (
        <div className="rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-4 py-2.5 text-xs text-[#292824]">
          {reminderNotice}
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="rounded-[10px] border border-[#E4D5BC] bg-[#F5EEE2] p-4 space-y-2">
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-[#73521D]">
            Schedule &amp; exclusivity conflicts detected ({conflicts.length})
          </p>
          <div className="divide-y divide-[#E4D5BC]/70">
            {conflicts.map((conflict) => (
              <div
                key={conflict.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs text-[#292824]"
              >
                <div>
                  <p className="font-medium">{conflict.title}</p>
                  <p className="text-[#73521D]">{conflict.detail}</p>
                </div>
                {conflict.threadIds[0] && (
                  <button
                    type="button"
                    onClick={() => onOpenThread(conflict.threadIds[0])}
                    className="rounded-[6px] border border-[#E4D5BC] bg-[#FFFDF9] px-2.5 py-1 font-medium text-[#6B303A] hover:bg-[#EADADD]/40"
                  >
                    Review thread
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Monthly Planner (Hidden on narrow screens in favor of clean mobile agenda) */}
        <section className="hidden rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5 md:block lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <h2 className="font-editorial text-[22px] text-[#292824]">
                {monthLabel}
              </h2>
              {selectedDate && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="rounded-[6px] bg-[#EADADD] px-2 py-0.5 text-xs font-medium text-[#6B303A]"
                >
                  {selectedDate} ✕
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setMonthCursor(
                    new Date(
                      monthCursor.getFullYear(),
                      monthCursor.getMonth() - 1,
                      1
                    )
                  )
                }
                className="rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] p-1.5 text-[#292824] hover:bg-[#EAE4D8]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const d = new Date();
                  setMonthCursor(new Date(d.getFullYear(), d.getMonth(), 1));
                  setSelectedDate(null);
                }}
                className="rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 py-1 text-xs font-medium text-[#292824] hover:bg-[#EAE4D8]"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  setMonthCursor(
                    new Date(
                      monthCursor.getFullYear(),
                      monthCursor.getMonth() + 1,
                      1
                    )
                  )
                }
                className="rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] p-1.5 text-[#292824] hover:bg-[#EAE4D8]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium uppercase tracking-[0.08em] text-[#77736C]">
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
                    className="min-h-[82px] rounded-[7px] bg-[#F7F4ED]/45"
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
                  className={`flex min-h-[82px] flex-col items-start rounded-[7px] border p-2 text-left transition-colors ${
                    isSelected
                      ? "border-[#843C48] bg-[#EADADD]/35"
                      : isToday
                        ? "border-[#843C48] bg-[#FFFDF9]"
                        : "border-[#DED8CD]/75 bg-[#F7F4ED]/60 hover:bg-[#EAE4D8]/45"
                  }`}
                >
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium ${
                      isToday
                        ? "bg-[#843C48] text-[#FFFDF9]"
                        : "text-[#77736C]"
                    }`}
                  >
                    {cell.day}
                  </span>
                  <div className="mt-1.5 w-full space-y-1 overflow-hidden">
                    {dayTasks.slice(0, 2).map((t) => (
                      <div
                        key={t.id}
                        className={`flex items-center gap-1.5 truncate text-[10px] ${
                          t.completed
                            ? "text-[#77736C] line-through"
                            : "text-[#292824]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_META[t.category].dotClass}`}
                        />
                        <span className="truncate">{t.brandName}</span>
                      </div>
                    ))}
                    {dayTasks.length > 2 && (
                      <p className="text-[10px] text-[#77736C]">
                        +{dayTasks.length - 2}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Agenda & Deliverable Checklist */}
        <div className="space-y-6 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DED8CD] pb-2">
              <SectionLabel>Agenda &amp; checklist</SectionLabel>
              <select
                value={threadFilter}
                onChange={(e) => setThreadFilter(e.target.value)}
                aria-label="Filter by collaboration"
                className="rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-2.5 py-1 text-xs text-[#292824]"
              >
                <option value="all">All collaborations</option>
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
                  { id: "open", label: "Upcoming" },
                  { id: "urgent", label: "Due soon & overdue" },
                  { id: "completed", label: "Completed" },
                  { id: "all", label: "All" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium ${
                    statusFilter === tab.id
                      ? "bg-[#EADADD] text-[#6B303A]"
                      : "border border-[#DED8CD] bg-[#FFFDF9] text-[#77736C]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}

              {threadFilter !== "all" && (
                <button
                  type="button"
                  onClick={generateChecklistForSelected}
                  className="ml-auto text-[12px] font-medium text-[#843C48] hover:underline"
                >
                  + Generate checklist
                </button>
              )}
            </div>

            <div className="divide-y divide-[#DED8CD] border-t border-b border-[#DED8CD]">
              {filteredTasks.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#77736C]">
                  No tasks match this filter.
                </p>
              ) : (
                filteredTasks.map((task) => {
                  const isOverdue =
                    !task.completed && task.dueDate && task.dueDate < todayIso;
                  const meta = CATEGORY_META[task.category];
                  return (
                    <div key={task.id} className="flex items-start gap-3 py-3">
                      <button
                        type="button"
                        aria-label={`Toggle ${task.title}`}
                        onClick={() => toggleTask(task)}
                        className="mt-0.5 shrink-0 text-[#77736C] hover:text-[#527052]"
                      >
                        {task.completed ? (
                          <CheckCircle2 className="h-4 w-4 text-[#527052]" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={`text-[13px] font-medium ${
                              task.completed
                                ? "line-through text-[#77736C]"
                                : "text-[#292824]"
                            }`}
                          >
                            {task.title}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenThread(task.threadId)}
                              title="Open conversation"
                              className="rounded p-1 text-[#77736C] hover:text-[#292824]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteTask(task.id)}
                              title="Delete"
                              className="rounded p-1 text-[#77736C] hover:text-[#A33F42]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#77736C]">
                          <span className="font-medium text-[#292824]">
                            {task.brandName}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`}
                            />
                            {meta.label}
                          </span>
                          {isOverdue && (
                            <span className="font-medium text-[#A33F42]">
                              Overdue
                            </span>
                          )}
                          <input
                            type="date"
                            aria-label={`Due date for ${task.title}`}
                            value={task.dueDate ?? ""}
                            onChange={(e) =>
                              updateDueDate(task.id, e.target.value)
                            }
                            className="rounded border border-[#DED8CD] bg-[#FFFDF9] px-1.5 py-0.5 text-[11px] text-[#292824]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <form
            onSubmit={addTask}
            className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5 space-y-3 text-xs"
          >
            <SectionLabel>Schedule task or deadline</SectionLabel>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newTask.threadId}
                onChange={(e) =>
                  setNewTask({ ...newTask, threadId: e.target.value })
                }
                className="rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 py-2 text-[#292824]"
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
                className="rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 py-2 text-[#292824]"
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
                placeholder="Task title"
                value={newTask.title}
                onChange={(e) =>
                  setNewTask({ ...newTask, title: e.target.value })
                }
                className="col-span-2 rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-[#292824]"
              />
              <input
                type="date"
                value={newTask.dueDate}
                onChange={(e) =>
                  setNewTask({ ...newTask, dueDate: e.target.value })
                }
                className="rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-2 py-2 text-[#292824]"
              />
            </div>
            <label className="flex items-center gap-2 text-[#77736C]">
              <input
                type="checkbox"
                checked={newTask.isContractual}
                onChange={(e) =>
                  setNewTask({ ...newTask, isContractual: e.target.checked })
                }
                className="h-4 w-4 accent-[#843C48]"
              />
              Confirmed contractual deadline
            </label>
            <StudioButton
              type="submit"
              disabled={busy || !newTask.title.trim() || !newTask.threadId}
            >
              <Plus className="h-3.5 w-3.5" />
              Add to calendar
            </StudioButton>
          </form>
        </div>
      </div>
    </div>
  );
}
