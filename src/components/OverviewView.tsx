"use client";

import { ArrowRight } from "lucide-react";
import type {
  CreatorProfile,
  DealTask,
  PaymentRecord,
  Thread,
} from "@/lib/types";
import { formatMoney, formatRelativeTime } from "./shared";
import { SectionLabel, StudioButton } from "./ui";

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

interface DeskItem {
  id: string;
  title: string;
  detail: string;
  tag: string;
  tagClass: string;
  action: () => void;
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
  const outstandingBalance =
    payments.length > 0
      ? Math.max(recordedUnpaid, Math.max(0, totalAgreed - revenueReceived))
      : Math.max(0, totalAgreed - revenueReceived);

  const overduePayments = payments.filter((p) => p.status === "overdue");
  const upcomingTasks = tasks.filter(
    (t) => !t.completed && t.dueDate && t.dueDate <= nextWeekIso
  );
  const missingInfoThreads = activeCollaborations.filter(
    (t) =>
      !t.requiresApproval &&
      t.stage !== "agreed" &&
      t.missingRequirements.length > 0
  );

  const deskItems: DeskItem[] = [
    ...awaitingApproval.map((t) => ({
      id: `apr-${t.id}`,
      title: `Review response for ${t.brandName || t.senderName}`,
      detail: `${
        t.proposedBudget !== null
          ? `Offered ${formatMoney(t.proposedBudget, t.currency)} · `
          : ""
      }${t.lastMessagePreview}`,
      tag: "Needs approval",
      tagClass: "border-[#D8BEC3] bg-[#EADADD] text-[#6B303A]",
      action: () => onOpenThread(t.id),
    })),
    ...overduePayments.map((p) => ({
      id: `pay-${p.id}`,
      title: `Overdue payment from ${p.brandName}`,
      detail: `${formatMoney(p.amount, p.currency)} due on ${p.dueDate}`,
      tag: "Overdue",
      tagClass: "border-[#E5C8C9] bg-[#F7E8E8] text-[#822C2F]",
      action: () => onNavigate("payments"),
    })),
    ...upcomingTasks.map((task) => {
      const isOverdue = Boolean(task.dueDate && task.dueDate < todayIso);
      return {
        id: `tsk-${task.id}`,
        title: `${task.brandName} — ${task.title}`,
        detail: `${task.isContractual ? "Confirmed deadline" : "Scheduled"} · ${task.dueDate}`,
        tag: isOverdue ? "Overdue" : "Due soon",
        tagClass: isOverdue
          ? "border-[#E5C8C9] bg-[#F7E8E8] text-[#822C2F]"
          : "border-[#E4D5BC] bg-[#F5EEE2] text-[#73521D]",
        action: () => onNavigate("calendar"),
      };
    }),
    ...missingInfoThreads.map((t) => ({
      id: `miss-${t.id}`,
      title: `Awaiting campaign details from ${t.brandName || t.senderName}`,
      detail: `Missing: ${t.missingRequirements.join(", ")} · ${formatRelativeTime(t.updatedAt)}`,
      tag: "Qualifying",
      tagClass: "border-[#D0DCE3] bg-[#EAF0F3] text-[#395060]",
      action: () => onOpenDeal(t.id),
    })),
  ];

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = profile.displayName.split(" ")[0] || profile.displayName;
  const formattedDate = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const attentionCount = deskItems.length;
  const weeklySchedule = tasks
    .filter((t) => !t.completed && t.dueDate)
    .slice(0, 6);

  return (
    <div className="space-y-10">
      {/* Editorial Journal Header */}
      <header className="border-b border-[#DED8CD] pb-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#77736C]">
          {formattedDate}
        </p>
        <h1
          className="mt-2 font-editorial font-normal tracking-[-0.025em] text-[#292824]"
          style={{ fontSize: "clamp(2.1rem, 4vw, 3rem)", lineHeight: 1.08 }}
        >
          {greeting}, {firstName}.
        </h1>
        <p className="mt-2 text-[15px] text-[#77736C]">
          {attentionCount === 0
            ? "Your collaborations are in order. Nothing requires urgent review today."
            : `${attentionCount} ${attentionCount === 1 ? "item needs" : "items need"} your attention today across ${activeCollaborations.length} active ${activeCollaborations.length === 1 ? "collaboration" : "collaborations"}.`}
        </p>
      </header>

      {/* Asymmetric Main Section: Typography-led Financial Summary + Assistant Brief */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left: Financial Summary (no 4-card grid) */}
        <div className="lg:col-span-7 space-y-6">
          <div className="flex items-baseline justify-between border-b border-[#DED8CD] pb-2">
            <SectionLabel>Business snapshot</SectionLabel>
            <button
              type="button"
              onClick={() => onNavigate("payments")}
              className="text-[12px] font-medium text-[#843C48] hover:underline"
            >
              Open ledger
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            <div className="border-l-2 border-[#843C48] pl-4">
              <p className="text-[12px] text-[#77736C]">
                Agreed collaboration value
              </p>
              <p className="mt-1 font-editorial text-[30px] font-normal tracking-tight text-[#292824]">
                {formatMoney(totalAgreed, profile.currency)}
              </p>
              <p className="mt-1 text-[12px] text-[#77736C]">
                {agreedDeals.length} confirmed{" "}
                {agreedDeals.length === 1 ? "deal" : "deals"}
              </p>
            </div>

            <div className="border-l border-[#DED8CD] pl-4">
              <p className="text-[12px] text-[#77736C]">Received payments</p>
              <p className="mt-1 font-editorial text-[30px] font-normal tracking-tight text-[#3A543A]">
                {formatMoney(revenueReceived, profile.currency)}
              </p>
              <p className="mt-1 text-[12px] text-[#77736C]">
                Recorded as paid
              </p>
            </div>

            <div className="border-l border-[#DED8CD] pl-4">
              <p className="text-[12px] text-[#77736C]">Outstanding balance</p>
              <p className="mt-1 font-editorial text-[30px] font-normal tracking-tight text-[#292824]">
                {formatMoney(outstandingBalance, profile.currency)}
              </p>
              <p className="mt-1 text-[12px] text-[#77736C]">
                {overduePayments.length > 0
                  ? `${overduePayments.length} overdue`
                  : "Scheduled"}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Assistant Summary Panel */}
        <aside className="rounded-[10px] border border-[#DED8CD] bg-[#EAE4D8]/65 p-6 lg:col-span-5 space-y-4">
          <SectionLabel>Assistant summary</SectionLabel>
          {awaitingApproval.length > 0 ? (
            <>
              <h2 className="font-editorial text-[24px] leading-snug text-[#292824]">
                {awaitingApproval.length}{" "}
                {awaitingApproval.length === 1
                  ? "decision needs you."
                  : "decisions need you."}
              </h2>
              <p className="text-[14px] leading-relaxed text-[#77736C]">
                I&rsquo;ve prepared responses for your latest brand inquiries
                using your rate card. Nothing will be sent without your sign-off.
              </p>
              <StudioButton onClick={() => onNavigate("inbox")}>
                Review offers
                <ArrowRight className="h-4 w-4" />
              </StudioButton>
            </>
          ) : (
            <>
              <h2 className="font-editorial text-[24px] leading-snug text-[#292824]">
                Your inbox is calm.
              </h2>
              <p className="text-[14px] leading-relaxed text-[#77736C]">
                No drafts are waiting for review. You can inspect ongoing
                collaborations or test a new inquiry in Integrations.
              </p>
              <StudioButton
                variant="secondary"
                onClick={() => onNavigate("deals")}
              >
                View collaborations
              </StudioButton>
            </>
          )}
        </aside>
      </section>

      {/* Bottom Split: Numbered "On your desk." List + Compact Weekly Agenda */}
      <section className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-baseline justify-between border-b border-[#DED8CD] pb-2">
            <h2 className="font-editorial text-[22px] text-[#292824]">
              On your desk.
            </h2>
            <span className="text-[12px] text-[#77736C]">
              {deskItems.length} prioritized
            </span>
          </div>

          {deskItems.length === 0 ? (
            <p className="py-6 text-[14px] text-[#77736C]">
              No pending approvals, overdue payments, or upcoming deadlines this
              week.
            </p>
          ) : (
            <ol className="divide-y divide-[#DED8CD]">
              {deskItems.map((item, idx) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={item.action}
                    className="group flex w-full items-start justify-between gap-4 py-3.5 text-left transition-colors hover:bg-[#FFFDF9]/80 px-1"
                  >
                    <div className="flex items-baseline gap-3.5 min-w-0">
                      <span className="font-editorial text-[15px] text-[#77736C] tabular-nums">
                        {String(idx + 1).padStart(2, "0")}.
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium text-[#292824] group-hover:text-[#843C48]">
                          {item.title}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] text-[#77736C]">
                          {item.detail}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-[6px] border px-2 py-0.5 text-[11px] font-medium ${item.tagClass}`}
                    >
                      {item.tag}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Compact Weekly Agenda */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-baseline justify-between border-b border-[#DED8CD] pb-2">
            <h2 className="font-editorial text-[22px] text-[#292824]">
              Weekly agenda
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("calendar")}
              className="text-[12px] font-medium text-[#843C48] hover:underline"
            >
              Full calendar
            </button>
          </div>

          {weeklySchedule.length === 0 ? (
            <p className="py-6 text-[14px] text-[#77736C]">
              No confirmed dates scheduled.
            </p>
          ) : (
            <div className="divide-y divide-[#DED8CD]">
              {weeklySchedule.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onNavigate("calendar")}
                  className="flex w-full items-baseline justify-between gap-3 py-3 text-left hover:bg-[#FFFDF9]/70 px-1"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-[#292824]">
                      {task.title}
                    </p>
                    <p className="text-[12px] text-[#77736C]">
                      {task.brandName}
                      {task.isContractual ? " · Confirmed" : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-[12px] font-medium tabular-nums text-[#77736C]">
                    {task.dueDate}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
