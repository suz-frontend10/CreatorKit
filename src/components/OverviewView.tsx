"use client";

import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
} from "lucide-react";
import type {
  CreatorProfile,
  DealTask,
  PaymentRecord,
  Thread,
} from "@/lib/types";
import { STAGE_META, formatMoney, formatRelativeTime } from "./shared";

interface OverviewViewProps {
  profile: CreatorProfile;
  threads: Thread[];
  tasks: DealTask[];
  payments: PaymentRecord[];
  onOpenThread: (threadId: string) => void;
  onOpenDeal: (threadId: string) => void;
  onNavigate: (
    tab:
      | "inbox"
      | "deals"
      | "calendar"
      | "payments"
      | "ratecard"
      | "integrations"
  ) => void;
}

export function OverviewView({
  profile,
  threads,
  tasks,
  payments,
  onOpenThread,
  onOpenDeal,
  onNavigate,
}: OverviewViewProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const nextWeekIso = new Date(Date.now() + 7 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const activeCollaborations = threads.filter(
    (t) =>
      !t.archived &&
      t.intent !== "fan_dm" &&
      t.intent !== "spam" &&
      t.stage !== "declined" &&
      t.deliveryStatus !== "completed"
  );
  const awaitingApproval = threads.filter(
    (t) => !t.archived && t.requiresApproval
  );

  // Compute financial totals strictly from real payment records & agreed deals
  const agreedDeals = threads.filter((t) => t.stage === "agreed");
  const totalAgreed = agreedDeals.reduce(
    (sum, t) => sum + (t.agreedTotal ?? 0),
    0
  );
  const revenueReceived = payments
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.amount, 0);

  const recordedUnpaid = payments
    .filter((p) => p.status !== "paid")
    .reduce((sum, p) => sum + p.amount, 0);
  const outstandingPayments =
    payments.length > 0
      ? Math.max(recordedUnpaid, Math.max(0, totalAgreed - revenueReceived))
      : Math.max(0, totalAgreed - revenueReceived);

  const overduePayments = payments.filter((p) => p.status === "overdue");
  const upcomingTasks = tasks.filter(
    (t) =>
      !t.completed &&
      t.dueDate &&
      t.dueDate <= nextWeekIso
  );
  const missingInfoThreads = activeCollaborations.filter(
    (t) =>
      !t.requiresApproval &&
      t.stage !== "agreed" &&
      t.missingRequirements.length > 0
  );

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = profile.displayName.split(" ")[0] || profile.displayName;

  const hasAnyDeals = activeCollaborations.length > 0 || agreedDeals.length > 0;

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-[#202522]">
            {greeting}, {firstName}
          </h1>
          <p className="mt-1 text-sm text-[#68716B]">
            Here is what needs your attention across inquiries, deadlines, and
            payments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("inbox")}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#365B4D] px-4 py-2 text-sm font-medium text-white hover:bg-[#29483C]"
        >
          Open Inbox
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Empty state if brand new */}
      {!hasAnyDeals && (
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-6">
          <p className="text-[15px] font-medium text-[#202522]">
            No collaborations yet.
          </p>
          <p className="mt-1 text-sm text-[#68716B]">
            Connect Instagram or add your first brand inquiry in the test
            sandbox to get started.
          </p>
          <button
            type="button"
            onClick={() => onNavigate("integrations")}
            className="mt-4 min-h-[40px] rounded-lg bg-[#365B4D] px-4 py-2 text-sm font-medium text-white hover:bg-[#29483C]"
          >
            Set up Instagram or test an inquiry
          </button>
        </div>
      )}

      {/* Max 4 primary summary metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Active collaborations"
          value={String(activeCollaborations.length)}
          subtext="Open inquiries & live deals"
          onClick={() => onNavigate("deals")}
        />
        <MetricCard
          label="Awaiting approval"
          value={String(awaitingApproval.length)}
          subtext="Drafts held for your review"
          highlight={awaitingApproval.length > 0 ? "warning" : undefined}
          onClick={() => onNavigate("inbox")}
        />
        <MetricCard
          label="Revenue received"
          value={formatMoney(revenueReceived, profile.currency)}
          subtext="Marked paid in records"
          highlight={revenueReceived > 0 ? "success" : undefined}
          onClick={() => onNavigate("payments")}
        />
        <MetricCard
          label="Outstanding payments"
          value={formatMoney(outstandingPayments, profile.currency)}
          subtext={
            overduePayments.length > 0
              ? `${overduePayments.length} overdue`
              : "Pending & scheduled"
          }
          highlight={overduePayments.length > 0 ? "error" : undefined}
          onClick={() => onNavigate("payments")}
        />
      </div>

      {/* Main 2-column focus area */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Needs Your Attention */}
        <section className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[18px] font-semibold text-[#202522]">
              Needs your attention
            </h2>
            <span className="text-xs text-[#68716B]">
              {awaitingApproval.length +
                overduePayments.length +
                upcomingTasks.length +
                missingInfoThreads.length}{" "}
              items
            </span>
          </div>

          {awaitingApproval.length === 0 &&
          overduePayments.length === 0 &&
          upcomingTasks.length === 0 &&
          missingInfoThreads.length === 0 ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-4 text-sm text-[#68716B]">
              <CheckCircle2 className="h-4 w-4 text-[#477A59]" />
              <span>You are all caught up right now.</span>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E6E1]">
              {awaitingApproval.map((t) => (
                <button
                  key={`apr-${t.id}`}
                  type="button"
                  onClick={() => onOpenThread(t.id)}
                  className="flex w-full items-start justify-between gap-3 py-3 text-left transition-colors hover:bg-[#FAFAF7] px-2 rounded-lg"
                >
                  <div className="flex items-start gap-3">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#B18A48]" />
                    <div>
                      <p className="text-sm font-medium text-[#202522]">
                        Approval needed: {t.brandName || t.senderName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#68716B] line-clamp-1">
                        {t.proposedBudget !== null
                          ? `Brand offered ${formatMoney(t.proposedBudget, t.currency)} · `
                          : ""}
                        {t.lastMessagePreview}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-[#EADCC2] bg-[#F7F1E5] px-2 py-0.5 text-xs font-medium text-[#7C5D26]">
                    Review
                  </span>
                </button>
              ))}

              {overduePayments.map((p) => (
                <button
                  key={`pay-${p.id}`}
                  type="button"
                  onClick={() => onNavigate("payments")}
                  className="flex w-full items-start justify-between gap-3 py-3 text-left transition-colors hover:bg-[#FAFAF7] px-2 rounded-lg"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B85C5C]" />
                    <div>
                      <p className="text-sm font-medium text-[#202522]">
                        Overdue payment: {p.brandName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#68716B]">
                        {formatMoney(p.amount, p.currency)} due {p.dueDate}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md border border-[#EBD2D2] bg-[#F9ECEC] px-2 py-0.5 text-xs font-medium text-[#8C3B3B]">
                    Overdue
                  </span>
                </button>
              ))}

              {upcomingTasks.map((task) => {
                const isOverdue = Boolean(
                  task.dueDate && task.dueDate < todayIso
                );
                return (
                  <button
                    key={`tsk-${task.id}`}
                    type="button"
                    onClick={() => onNavigate("calendar")}
                    className="flex w-full items-start justify-between gap-3 py-3 text-left transition-colors hover:bg-[#FAFAF7] px-2 rounded-lg"
                  >
                    <div className="flex items-start gap-3">
                      <CalendarClock
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isOverdue ? "text-[#B85C5C]" : "text-[#365B4D]"
                        }`}
                      />
                      <div>
                        <p className="text-sm font-medium text-[#202522]">
                          {task.brandName}: {task.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[#68716B]">
                          Due {task.dueDate}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium ${
                        isOverdue
                          ? "border-[#EBD2D2] bg-[#F9ECEC] text-[#8C3B3B]"
                          : "border-[#E2E6E1] bg-[#F0E9DE] text-[#202522]"
                      }`}
                    >
                      {isOverdue ? "Overdue" : "Upcoming"}
                    </span>
                  </button>
                );
              })}

              {missingInfoThreads.map((t) => (
                <button
                  key={`miss-${t.id}`}
                  type="button"
                  onClick={() => onOpenDeal(t.id)}
                  className="flex w-full items-start justify-between gap-3 py-3 text-left transition-colors hover:bg-[#FAFAF7] px-2 rounded-lg"
                >
                  <div>
                    <p className="text-sm font-medium text-[#202522]">
                      Missing details: {t.brandName || t.senderName}
                    </p>
                    <p className="mt-0.5 text-xs text-[#68716B]">
                      Waiting for: {t.missingRequirements.join(", ")} ·{" "}
                      {formatRelativeTime(t.updatedAt)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium ${STAGE_META[t.stage].badgeClass}`}
                  >
                    {STAGE_META[t.stage].label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Right: Upcoming Schedule + Compact Revenue Summary */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold text-[#202522]">
                Upcoming schedule
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("calendar")}
                className="text-xs font-medium text-[#365B4D] hover:underline"
              >
                View calendar
              </button>
            </div>
            {tasks.filter((t) => !t.completed && t.dueDate).length === 0 ? (
              <p className="text-sm text-[#68716B]">
                No scheduled deliverable deadlines yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {tasks
                  .filter((t) => !t.completed && t.dueDate)
                  .slice(0, 5)
                  .map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#202522]">
                          {task.title}
                        </p>
                        <p className="text-xs text-[#68716B]">
                          {task.brandName}
                          {task.isContractual ? " · Confirmed deadline" : ""}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-medium text-[#202522]">
                        {task.dueDate}
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </section>

          {(payments.length > 0 || agreedDeals.length > 0) && (
            <section className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[18px] font-semibold text-[#202522]">
                  Revenue summary
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate("payments")}
                  className="text-xs font-medium text-[#365B4D] hover:underline"
                >
                  Open payments
                </button>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#68716B]">Agreed collaborations</span>
                  <span className="font-medium text-[#202522]">
                    {formatMoney(totalAgreed, profile.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#68716B]">Received (creator-marked)</span>
                  <span className="font-medium text-[#477A59]">
                    {formatMoney(revenueReceived, profile.currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E2E6E1] pt-2">
                  <span className="text-[#68716B]">Remaining balance</span>
                  <span className="font-semibold text-[#202522]">
                    {formatMoney(outstandingPayments, profile.currency)}
                  </span>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  subtext,
  highlight,
  onClick,
}: {
  label: string;
  value: string;
  subtext: string;
  highlight?: "success" | "warning" | "error";
  onClick: () => void;
}) {
  const accentClass =
    highlight === "success"
      ? "text-[#477A59]"
      : highlight === "warning"
        ? "text-[#7C5D26]"
        : highlight === "error"
          ? "text-[#8C3B3B]"
          : "text-[#202522]";

  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 text-left transition-colors hover:border-[#365B4D]/50"
    >
      <p className="text-xs font-medium text-[#68716B]">{label}</p>
      <p
        className={`mt-2 text-[28px] font-semibold tracking-tight ${accentClass}`}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-[#68716B]">{subtext}</p>
    </button>
  );
}
