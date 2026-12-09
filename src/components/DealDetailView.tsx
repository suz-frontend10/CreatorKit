"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Circle, MessageSquare } from "lucide-react";
import type {
  ActivityEvent,
  DealTask,
  DeliveryStatus,
  PaymentRecord,
  ThreadWithMessages,
} from "@/lib/types";
import {
  DELIVERY_META,
  PAYMENT_STATUS_META,
  STAGE_META,
  formatMoney,
  formatRelativeTime,
} from "./shared";
import { SectionLabel, StudioButton } from "./ui";

interface DealDetailViewProps {
  threadId: string;
  onBack: () => void;
  onOpenInInbox: (threadId: string) => void;
  onRefreshGlobal: () => Promise<void>;
}

export function DealDetailView({
  threadId,
  onBack,
  onOpenInInbox,
  onRefreshGlobal,
}: DealDetailViewProps) {
  const [thread, setThread] = useState<ThreadWithMessages | null>(null);
  const [tasks, setTasks] = useState<DealTask[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [agreeAmount, setAgreeAmount] = useState<number>(0);

  async function loadDetail() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/threads/${threadId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load dossier.");
      setThread(data.thread);
      setTasks(data.tasks ?? []);
      setPayments(data.payments ?? []);
      setActivity(data.activity ?? []);
      setAgreeAmount(
        data.thread.agreedTotal ??
          data.thread.quotedTotal ??
          data.thread.proposedBudget ??
          0
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dossier.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId]);

  async function updateDeliveryStatus(next: DeliveryStatus) {
    if (!thread) return;
    const res = await fetch(`/api/threads/${thread.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deliveryStatus: next }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Invalid delivery status transition.");
      return;
    }
    await loadDetail();
    await onRefreshGlobal();
  }

  async function confirmAgreement() {
    if (!thread) return;
    const res = await fetch(`/api/threads/${thread.id}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "confirm_agreement",
        agreedTotal: Number(agreeAmount),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not confirm agreement.");
      return;
    }
    await loadDetail();
    await onRefreshGlobal();
  }

  async function toggleTask(task: DealTask) {
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: task.id, completed: !task.completed }),
    });
    await loadDetail();
    await onRefreshGlobal();
  }

  async function generateChecklist() {
    if (!thread) return;
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "generate_checklist",
        threadId: thread.id,
      }),
    });
    await loadDetail();
    await onRefreshGlobal();
  }

  if (loading) {
    return (
      <div className="py-12 text-sm text-[#77736C]">
        Opening collaboration dossier...
      </div>
    );
  }

  if (!thread) {
    return (
      <div className="rounded-[10px] border border-[#E5C8C9] bg-[#F7E8E8] p-6 text-sm text-[#822C2F]">
        {error || "Collaboration not found."}
      </div>
    );
  }

  const paidSum = payments
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + p.amount, 0);

  const nextTask = tasks.find((t) => !t.completed);
  const nextRequiredAction = thread.requiresApproval
    ? "Review and approve pending reply in Inbox"
    : thread.stage !== "agreed" && thread.stage !== "declined"
      ? thread.missingRequirements.length > 0
        ? `Gather missing details (${thread.missingRequirements.join(", ")})`
        : "Confirm agreement when terms are finalized"
      : nextTask
        ? nextTask.title
        : "All checklist items completed";

  return (
    <div className="space-y-8">
      {/* Dossier Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DED8CD] pb-6">
        <div className="space-y-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#77736C] hover:text-[#292824]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Deals
          </button>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#77736C]">
            Collaboration dossier
          </p>
          <h1
            className="font-editorial font-normal tracking-[-0.02em] text-[#292824]"
            style={{ fontSize: "clamp(2rem, 3.5vw, 2.75rem)", lineHeight: 1.1 }}
          >
            {thread.brandName || thread.senderName}
          </h1>
          <p className="text-[14px] text-[#77736C]">
            {thread.collaborationType || "Sponsored collaboration"} ·{" "}
            {thread.senderHandle}
            {thread.contactEmail ? ` · ${thread.contactEmail}` : ""}
          </p>
        </div>

        <div className="flex flex-col items-start gap-2 sm:items-end">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#77736C]">
            {thread.stage === "agreed" ? "Agreed value" : "Proposed / Quoted"}
          </p>
          <p className="font-editorial text-[34px] leading-none text-[#292824]">
            {formatMoney(
              thread.agreedTotal ?? thread.quotedTotal ?? thread.proposedBudget,
              thread.currency
            )}
          </p>
          <StudioButton
            onClick={() => onOpenInInbox(thread.id)}
            className="mt-2"
          >
            <MessageSquare className="h-4 w-4" />
            Open conversation
          </StudioButton>
        </div>
      </div>

      {error && (
        <div className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-4 py-2.5 text-xs text-[#822C2F]">
          {error}
        </div>
      )}

      {/* Next Required Action + Separated Statuses */}
      <div className="grid grid-cols-1 gap-6 rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-1">
          <SectionLabel>Next required action</SectionLabel>
          <p className="font-editorial text-[20px] text-[#843C48]">
            {nextRequiredAction}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 lg:col-span-6 text-xs">
          <div>
            <p className="text-[#77736C]">Negotiation</p>
            <span
              className={`mt-1.5 inline-block rounded-[6px] border px-2 py-0.5 font-medium ${STAGE_META[thread.stage].badgeClass}`}
            >
              {STAGE_META[thread.stage].label}
            </span>
          </div>
          <div>
            <p className="text-[#77736C]">Delivery</p>
            <select
              aria-label="Delivery status"
              value={thread.deliveryStatus}
              onChange={(e) =>
                updateDeliveryStatus(e.target.value as DeliveryStatus)
              }
              className="mt-1 w-full rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] px-2 py-1 font-medium text-[#292824]"
            >
              {Object.entries(DELIVERY_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <p className="text-[#77736C]">Payment</p>
            <span
              className={`mt-1.5 inline-block rounded-[6px] border px-2 py-0.5 font-medium ${PAYMENT_STATUS_META[thread.paymentStatus].badgeClass}`}
            >
              {PAYMENT_STATUS_META[thread.paymentStatus].label}
            </span>
          </div>
        </div>
      </div>

      {/* Main Dossier Body: Asymmetric 2-Column Editorial Layout */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Left Column: Overview + Deliverables Checklist + Conversation */}
        <div className="space-y-8 lg:col-span-7">
          <section className="space-y-3">
            <SectionLabel>Collaboration overview</SectionLabel>
            <div className="grid grid-cols-1 gap-4 border-t border-[#DED8CD] pt-3 sm:grid-cols-2 text-sm">
              <div>
                <p className="text-[12px] text-[#77736C]">Deliverables</p>
                <p className="mt-0.5 font-medium text-[#292824]">
                  {thread.deliverables.join(", ") || "Pending qualification"}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-[#77736C]">Campaign objective</p>
                <p className="mt-0.5 font-medium text-[#292824]">
                  {thread.campaignObjective || "Not specified"}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-[#77736C]">Timeline</p>
                <p className="mt-0.5 font-medium text-[#292824]">
                  {thread.timeline || "Not confirmed"}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-[#77736C]">Contact</p>
                <p className="mt-0.5 font-medium text-[#292824]">
                  {thread.senderName}
                </p>
              </div>
            </div>

            {thread.stage !== "agreed" && thread.stage !== "declined" && (
              <div className="mt-3 rounded-[8px] border border-[#DED8CD] bg-[#EAE4D8]/60 p-4 space-y-2.5">
                <p className="text-[13px] font-medium text-[#292824]">
                  Explicitly confirm this collaboration agreement
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={agreeAmount}
                    onChange={(e) => setAgreeAmount(Number(e.target.value))}
                    className="w-40 rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-3 py-2 text-sm text-[#292824]"
                  />
                  <StudioButton onClick={confirmAgreement}>
                    Confirm Agreement
                  </StudioButton>
                </div>
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#DED8CD] pb-2">
              <SectionLabel>Deliverables &amp; milestones</SectionLabel>
              {tasks.length === 0 && (
                <button
                  type="button"
                  onClick={generateChecklist}
                  className="text-[12px] font-medium text-[#843C48] hover:underline"
                >
                  Generate checklist
                </button>
              )}
            </div>

            {tasks.length === 0 ? (
              <p className="text-sm text-[#77736C]">
                No deliverable milestones yet. Confirm the agreement or generate
                a checklist.
              </p>
            ) : (
              <div className="divide-y divide-[#DED8CD]">
                {tasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => toggleTask(task)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[#FFFDF9]/60 px-1"
                  >
                    <div className="flex items-center gap-3">
                      {task.completed ? (
                        <CheckCircle2 className="h-4 w-4 text-[#527052]" />
                      ) : (
                        <Circle className="h-4 w-4 text-[#77736C]" />
                      )}
                      <span
                        className={`text-[14px] ${
                          task.completed
                            ? "line-through text-[#77736C]"
                            : "text-[#292824]"
                        }`}
                      >
                        {task.title}
                      </span>
                    </div>
                    <span className="text-[12px] text-[#77736C]">
                      {task.dueDate || "Undated"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <SectionLabel className="border-b border-[#DED8CD] pb-2">
              Conversation history
            </SectionLabel>
            <div className="divide-y divide-[#DED8CD]">
              {thread.messages
                .filter((m) => m.status !== "rejected")
                .map((m) => (
                  <div key={m.id} className="py-3 text-sm">
                    <div className="flex justify-between text-[12px] text-[#77736C]">
                      <span className="font-medium text-[#292824]">
                        {m.sender === "brand" ? thread.senderName : "You / Assistant"}
                      </span>
                      <span>{formatRelativeTime(m.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-[14px] text-[#292824]">{m.body}</p>
                  </div>
                ))}
            </div>
          </section>
        </div>

        {/* Right Column: Commercial Terms + Payments + Expandable Activity */}
        <div className="space-y-8 lg:col-span-5">
          <section className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5 space-y-3">
            <SectionLabel>Commercial terms</SectionLabel>
            <div className="divide-y divide-[#DED8CD] text-sm">
              <TermRow
                label="Brand offer"
                value={formatMoney(thread.proposedBudget, thread.currency)}
              />
              <TermRow
                label="Target quotation"
                value={formatMoney(thread.quotedTotal, thread.currency)}
              />
              <TermRow
                label="Private floor (creator only)"
                value={formatMoney(thread.floorTotal, thread.currency)}
                confidential
              />
              <TermRow
                label="Usage rights"
                value={thread.usageRightsRequested || "Not specified"}
              />
              <TermRow
                label="Exclusivity"
                value={thread.exclusivityRequested || "None"}
              />
            </div>

            <details className="border-t border-[#DED8CD] pt-3">
              <summary className="cursor-pointer text-[12px] font-medium text-[#77736C] hover:text-[#292824]">
                Payment terms &amp; revision metadata
              </summary>
              <div className="mt-2 space-y-1.5 text-[12px] text-[#77736C]">
                <p>{thread.paymentTerms || "Standard creator payment terms"}</p>
                <p>Deal revision #{thread.dealRevision}</p>
              </div>
            </details>
          </section>

          <section className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5 space-y-3">
            <div className="flex items-baseline justify-between">
              <SectionLabel>Payments</SectionLabel>
              <span className="text-[12px] font-medium text-[#3A543A]">
                Received: {formatMoney(paidSum, thread.currency)}
              </span>
            </div>
            {payments.length === 0 ? (
              <p className="text-[13px] text-[#77736C]">
                No payment records entered yet.
              </p>
            ) : (
              <div className="divide-y divide-[#DED8CD]">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between py-2.5 text-[13px]"
                  >
                    <div>
                      <p className="font-medium capitalize text-[#292824]">
                        {p.kind} · {formatMoney(p.amount, p.currency)}
                      </p>
                      <p className="text-[11px] text-[#77736C]">
                        {p.invoiceReference || "No invoice ref"} ·{" "}
                        {p.dueDate ? `Due ${p.dueDate}` : "No due date"}
                      </p>
                    </div>
                    <span className="text-[12px] font-medium text-[#77736C]">
                      {p.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <details className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5">
            <summary className="cursor-pointer text-[11px] font-medium uppercase tracking-[0.12em] text-[#77736C]">
              Activity history ({activity.length})
            </summary>
            <div className="mt-3 divide-y divide-[#DED8CD]">
              {activity.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-baseline justify-between gap-2 py-2 text-[12px]"
                >
                  <span className="text-[#292824]">{ev.summary}</span>
                  <span className="shrink-0 text-[#77736C]">
                    {formatRelativeTime(ev.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}

function TermRow({
  label,
  value,
  confidential,
}: {
  label: string;
  value: string;
  confidential?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2.5">
      <span className={confidential ? "text-[#73521D]" : "text-[#77736C]"}>
        {label}
      </span>
      <span
        className={`text-right font-medium ${
          confidential ? "text-[#73521D]" : "text-[#292824]"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
