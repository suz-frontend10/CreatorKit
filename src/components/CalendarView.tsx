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
  List,
  Plus,
  Trash2,
} from "lucide-react";
import type { DealTask, DealTaskCategory, Thread } from "@/lib/types";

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
  { label: string; badgeClass: string }
> = {
  contract: {
    label: "Contract",
    badgeClass: "bg-[#ECF1F5] text-[#355166] border-[#D5E1EA]",
  },
  brief: {
    label: "Brief / Product",
    badgeClass: "bg-[#F0E9DE] text-[#202522] border-[#E2E6E1]",
  },
  draft_due: {
    label: "Draft submission",
    badgeClass: "bg-[#F7F1E5] text-[#7C5D26] border-[#EADCC2]",
  },
  brand_review: {
    label: "Brand review",
    badgeClass: "bg-[#F7F1E5] text-[#7C5D26] border-[#EADCC2]",
  },
  post_live: {
    label: "Posting date",
    badgeClass: "bg-[#E7EDE8] text-[#365B4D] border-[#CDD9CF]",
  },
  invoice: {
    label: "Invoice",
    badgeClass: "bg-[#ECF1F5] text-[#355166] border-[#D5E1EA]",
  },
  payment: {
    label: "Payment due",
    badgeClass: "bg-[#E8F1EB] text-[#2E573D] border-[#C9DEC9]",
  },
  rights_end: {
    label: "Rights / Exclusivity end",
    badgeClass: "bg-[#F0E9DE] text-[#202522] border-[#E2E6E1]",
  },
  custom: {
    label: "Task",
    badgeClass: "bg-[#FAFAF7] text-[#68716B] border-[#E2E6E1]",
  },
};

export function CalendarView({
  tasks,
  threads,
  timezone,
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
  const [viewMode, setViewMode] = useState<"calendar" | "agenda">("calendar");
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-[#202522]">
            Calendar &amp; Checklist
          </h1>
          <p className="text-sm text-[#68716B]">
            Confirmed deadlines and planning tasks across collaborations ({timezone}).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] p-1">
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                viewMode === "calendar"
                  ? "bg-[#E7EDE8] text-[#365B4D]"
                  : "text-[#68716B]"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode("agenda")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                viewMode === "agenda"
                  ? "bg-[#E7EDE8] text-[#365B4D]"
                  : "text-[#68716B]"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Agenda
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={sendDeadlineReminders}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
          >
            <Bell className="h-3.5 w-3.5 text-[#365B4D]" />
            {telegramConfigured ? "Send Telegram reminders" : "Reminder check"}
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#68716B]">Upcoming &amp; open</p>
          <p className="mt-1 text-[26px] font-semibold text-[#202522]">
            {counts.open}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#68716B]">Due soon (3 days)</p>
          <p className="mt-1 text-[26px] font-semibold text-[#7C5D26]">
            {counts.dueSoon}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#68716B]">Overdue</p>
          <p className="mt-1 text-[26px] font-semibold text-[#8C3B3B]">
            {counts.overdue}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#68716B]">Completed</p>
          <p className="mt-1 text-[26px] font-semibold text-[#477A59]">
            {counts.completed}
          </p>
        </div>
      </div>

      {reminderNotice && (
        <div className="rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-4 py-2.5 text-xs text-[#202522]">
          {reminderNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Month Calendar or Agenda */}
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 lg:col-span-7 space-y-4">
          {viewMode === "calendar" ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-[16px] font-semibold text-[#202522]">
                    {monthLabel}
                  </h2>
                  {selectedDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(null)}
                      className="rounded-md border border-[#CDD9CF] bg-[#E7EDE8] px-2 py-0.5 text-xs font-medium text-[#365B4D]"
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
                    className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-1.5 text-[#202522] hover:bg-[#F0E9DE]"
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
                    className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-1 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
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
                    className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-1.5 text-[#202522] hover:bg-[#F0E9DE]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-[#68716B]">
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
                        className="min-h-[78px] rounded-lg border border-[#E2E6E1]/40 bg-[#FAFAF7]/50"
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
                      className={`flex min-h-[78px] flex-col items-start rounded-lg border p-1.5 text-left transition-colors ${
                        isSelected
                          ? "border-[#365B4D] bg-[#E7EDE8]/70"
                          : isToday
                            ? "border-[#627C91] bg-[#ECF1F5]/50"
                            : "border-[#E2E6E1] bg-[#FAFAF7] hover:bg-[#F0E9DE]/40"
                      }`}
                    >
                      <span
                        className={`text-xs font-medium ${
                          isToday ? "text-[#355166]" : "text-[#68716B]"
                        }`}
                      >
                        {cell.day}
                      </span>
                      <div className="mt-1 w-full space-y-1 overflow-hidden">
                        {dayTasks.slice(0, 2).map((t) => (
                          <div
                            key={t.id}
                            className={`truncate rounded border px-1 py-0.5 text-[10px] ${
                              t.completed
                                ? "border-[#E2E6E1] bg-[#FFFFFF] text-[#68716B] line-through"
                                : CATEGORY_META[t.category].badgeClass
                            }`}
                          >
                            {t.brandName}: {t.title}
                          </div>
                        ))}
                        {dayTasks.length > 2 && (
                          <p className="text-[10px] text-[#68716B]">
                            +{dayTasks.length - 2} more
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <h2 className="text-[16px] font-semibold text-[#202522]">
                Chronological agenda
              </h2>
              {tasks.filter((t) => !t.completed && t.dueDate).length === 0 ? (
                <p className="text-sm text-[#68716B]">
                  No dated deliverables scheduled yet.
                </p>
              ) : (
                tasks
                  .filter((t) => !t.completed && t.dueDate)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-sm font-medium text-[#202522]">
                          {t.brandName} — {t.title}
                        </p>
                        <p className="text-xs text-[#68716B]">
                          {CATEGORY_META[t.category].label} ·{" "}
                          {t.isContractual
                            ? "Confirmed deadline"
                            : "Planning target"}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-[#202522]">
                        {t.dueDate}
                      </span>
                    </div>
                  ))
              )}
            </div>
          )}
        </div>

        {/* Right: Checklist + Add Task */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-[#202522]">
                Deliverable checklist
              </h2>
              <select
                value={threadFilter}
                onChange={(e) => setThreadFilter(e.target.value)}
                aria-label="Filter tasks by brand"
                className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#202522]"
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
                  { id: "open", label: "Open" },
                  { id: "urgent", label: "Due soon & overdue" },
                  { id: "completed", label: "Completed" },
                  { id: "all", label: "All" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                    statusFilter === tab.id
                      ? "border-[#CDD9CF] bg-[#E7EDE8] text-[#365B4D]"
                      : "border-[#E2E6E1] bg-[#FAFAF7] text-[#68716B]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}

              {threadFilter !== "all" && (
                <button
                  type="button"
                  onClick={generateChecklistForSelected}
                  className="ml-auto rounded-lg border border-[#CDD9CF] bg-[#E7EDE8] px-2.5 py-1 text-xs font-medium text-[#365B4D]"
                >
                  + Generate checklist
                </button>
              )}
            </div>

            <div className="space-y-2">
              {filteredTasks.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E2E6E1] p-5 text-center text-xs text-[#68716B]">
                  No tasks match this filter.
                </p>
              ) : (
                filteredTasks.map((task) => {
                  const isOverdue =
                    !task.completed && task.dueDate && task.dueDate < todayIso;
                  const meta = CATEGORY_META[task.category];
                  return (
                    <div
                      key={task.id}
                      className={`rounded-lg border p-3 ${
                        task.completed
                          ? "border-[#E2E6E1] bg-[#FAFAF7] opacity-75"
                          : isOverdue
                            ? "border-[#EBD2D2] bg-[#F9ECEC]/60"
                            : "border-[#E2E6E1] bg-[#FAFAF7]"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          aria-label={`Toggle ${task.title}`}
                          onClick={() => toggleTask(task)}
                          className="mt-0.5 shrink-0 text-[#68716B] hover:text-[#477A59]"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="h-4 w-4 text-[#477A59]" />
                          ) : (
                            <Circle className="h-4 w-4" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={`text-xs font-medium ${
                                task.completed
                                  ? "line-through text-[#68716B]"
                                  : "text-[#202522]"
                              }`}
                            >
                              {task.title}
                            </p>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onOpenThread(task.threadId)}
                                title="Open brand conversation"
                                className="rounded p-1 text-[#68716B] hover:bg-[#FFFFFF] hover:text-[#202522]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTask(task.id)}
                                title="Delete task"
                                className="rounded p-1 text-[#68716B] hover:bg-[#FFFFFF] hover:text-[#8C3B3B]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="font-medium text-[#202522]">
                              {task.brandName}
                            </span>
                            <span
                              className={`rounded-md border px-2 py-0.5 ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="text-[#68716B]">
                              {task.isContractual ? "Confirmed" : "Planning"}
                            </span>
                            <input
                              type="date"
                              aria-label={`Due date for ${task.title}`}
                              value={task.dueDate ?? ""}
                              onChange={(e) =>
                                updateDueDate(task.id, e.target.value)
                              }
                              className="rounded border border-[#E2E6E1] bg-[#FFFFFF] px-1.5 py-0.5 text-[11px] text-[#202522]"
                            />
                          </div>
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
            className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3 text-xs"
          >
            <p className="text-[14px] font-semibold text-[#202522]">
              Add deliverable or deadline
            </p>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newTask.threadId}
                onChange={(e) =>
                  setNewTask({ ...newTask, threadId: e.target.value })
                }
                className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-2 text-[#202522]"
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
                className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-2 text-[#202522]"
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
                placeholder="Task title (e.g. Submit draft Reel)"
                value={newTask.title}
                onChange={(e) =>
                  setNewTask({ ...newTask, title: e.target.value })
                }
                className="col-span-2 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-[#202522]"
              />
              <input
                type="date"
                value={newTask.dueDate}
                onChange={(e) =>
                  setNewTask({ ...newTask, dueDate: e.target.value })
                }
                className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2 py-2 text-[#202522]"
              />
            </div>
            <label className="flex items-center gap-2 text-[#68716B]">
              <input
                type="checkbox"
                checked={newTask.isContractual}
                onChange={(e) =>
                  setNewTask({ ...newTask, isContractual: e.target.checked })
                }
                className="h-4 w-4 accent-[#365B4D]"
              />
              Confirmed contractual deadline
            </label>
            <button
              type="submit"
              disabled={busy || !newTask.title.trim() || !newTask.threadId}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#365B4D] px-4 py-2 font-medium text-white hover:bg-[#29483C] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add task
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
