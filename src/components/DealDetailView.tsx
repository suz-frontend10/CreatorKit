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

interface DealDetailViewProps {
  threadId: string;
  onBack: () => void;
  onOpenInInbox: (threadId: string) => void;
  onRefreshGlobal: () => Promise<void>;
}

type DetailTab =
  | "overview"
  | "conversation"
  | "deliverables"
  | "commercial"
  | "payments"
  | "activity";

export function DealDetailView({
  threadId,
  onBack,
  onOpenInInbox,
  onRefreshGlobal,
}: DealDetailViewProps) {
  const [tab, setTab] = useState<DetailTab>("overview");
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
      if (!res.ok) throw new Error(data.error || "Unable to load deal.");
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
      setError(err instanceof Error ? err.message : "Could not load deal.");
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
      <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-8 text-sm text-[#68716B]">
        Loading collaboration details...
      </div>
    );
  }

  if (!thread) {
    return (
      <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-8 text-sm text-[#8C3B3B]">
        {error || "Collaboration not found."}
      </div>
    );
  }

  const paidSum = payments
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Deals
          </button>
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight text-[#202522]">
              {thread.brandName || thread.senderName}
            </h1>
            <p className="text-xs text-[#68716B]">
              {thread.senderHandle}
              {thread.contactEmail ? ` · ${thread.contactEmail}` : ""}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenInInbox(thread.id)}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#365B4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#29483C]"
        >
          <MessageSquare className="h-4 w-4" />
          Open in Inbox
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-[#EBD2D2] bg-[#F9ECEC] px-4 py-2.5 text-xs text-[#8C3B3B]">
          {error}
        </div>
      )}

      {/* Separated Lifecycle Strip */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4 sm:grid-cols-3">
        <div>
          <p className="text-xs text-[#68716B]">Negotiation status</p>
          <span
            className={`mt-1.5 inline-block rounded-md border px-2.5 py-1 text-xs font-medium ${STAGE_META[thread.stage].badgeClass}`}
          >
            {STAGE_META[thread.stage].label}
          </span>
        </div>
        <div>
          <p className="text-xs text-[#68716B]">Delivery status</p>
          <select
            value={thread.deliveryStatus}
            onChange={(e) =>
              updateDeliveryStatus(e.target.value as DeliveryStatus)
            }
            className="mt-1 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-1 text-xs font-medium text-[#202522]"
          >
            {Object.entries(DELIVERY_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <p className="text-xs text-[#68716B]">Payment status</p>
          <span
            className={`mt-1.5 inline-block rounded-md border px-2.5 py-1 text-xs font-medium ${PAYMENT_STATUS_META[thread.paymentStatus].badgeClass}`}
          >
            {PAYMENT_STATUS_META[thread.paymentStatus].label}
          </span>
        </div>
      </div>

      {/* Progressive Disclosure Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E2E6E1] pb-2">
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "conversation", label: "Conversation" },
            { id: "deliverables", label: `Deliverables (${tasks.length})` },
            { id: "commercial", label: "Commercial terms" },
            { id: "payments", label: `Payments (${payments.length})` },
            { id: "activity", label: "Activity history" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === item.id
                ? "bg-[#E7EDE8] text-[#365B4D] border border-[#CDD9CF]"
                : "text-[#68716B] hover:text-[#202522]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3 lg:col-span-7">
            <h2 className="text-[16px] font-semibold text-[#202522]">
              Collaboration summary
            </h2>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <SummaryCell
                label="Brand contact"
                value={thread.senderName}
              />
              <SummaryCell
                label="Collaboration type"
                value={thread.collaborationType || "Sponsored collaboration"}
              />
              <SummaryCell
                label="Campaign objective"
                value={thread.campaignObjective || "Not specified"}
              />
              <SummaryCell
                label="Timeline"
                value={thread.timeline || "Pending confirmation"}
              />
              <SummaryCell
                label="Deliverables"
                value={thread.deliverables.join(", ") || "Pending scope"}
              />
              <SummaryCell
                label={thread.stage === "agreed" ? "Agreed amount" : "Quoted amount"}
                value={formatMoney(
                  thread.agreedTotal ?? thread.quotedTotal ?? thread.proposedBudget,
                  thread.currency
                )}
              />
            </div>

            {thread.stage !== "agreed" && thread.stage !== "declined" && (
              <div className="mt-4 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-4 space-y-3">
                <p className="text-xs font-semibold text-[#202522]">
                  Ready to confirm this agreement?
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={agreeAmount}
                    onChange={(e) => setAgreeAmount(Number(e.target.value))}
                    className="w-40 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-2 text-sm text-[#202522]"
                  />
                  <button
                    type="button"
                    onClick={confirmAgreement}
                    className="min-h-[40px] rounded-lg bg-[#365B4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#29483C]"
                  >
                    Confirm Agreement &amp; Generate Checklist
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3 lg:col-span-5">
            <h2 className="text-[16px] font-semibold text-[#202522]">
              Progress &amp; outstanding actions
            </h2>
            <p className="text-xs text-[#68716B]">
              {tasks.filter((t) => t.completed).length} of {tasks.length}{" "}
              checklist items completed · Paid{" "}
              {formatMoney(paidSum, thread.currency)}
            </p>
            {thread.missingRequirements.length > 0 && (
              <div className="rounded-lg border border-[#EADCC2] bg-[#F7F1E5] p-3 text-xs text-[#7C5D26]">
                Missing details: {thread.missingRequirements.join(", ")}
              </div>
            )}
            <div className="space-y-2">
              {tasks
                .filter((t) => !t.completed)
                .slice(0, 4)
                .map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => toggleTask(task)}
                    className="flex w-full items-start gap-2 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-left text-xs"
                  >
                    <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#68716B]" />
                    <span className="text-[#202522]">{task.title}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {tab === "conversation" && (
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3">
          {thread.messages
            .filter((m) => m.status !== "rejected")
            .map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3.5"
              >
                <div className="flex justify-between text-xs text-[#68716B]">
                  <span className="font-medium text-[#202522]">
                    {m.sender === "brand"
                      ? thread.senderName
                      : m.sender === "ai_auto"
                        ? "Assistant (Automatic)"
                        : "Creator / Approved"}
                  </span>
                  <span>{formatRelativeTime(m.createdAt)}</span>
                </div>
                <p className="mt-1.5 text-sm text-[#202522]">{m.body}</p>
              </div>
            ))}
        </div>
      )}

      {tab === "deliverables" && (
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#202522]">
              Deliverables &amp; milestones
            </h2>
            {tasks.length === 0 && (
              <button
                type="button"
                onClick={generateChecklist}
                className="min-h-[38px] rounded-lg bg-[#365B4D] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#29483C]"
              >
                Generate Checklist
              </button>
            )}
          </div>
          {tasks.length === 0 ? (
            <p className="text-sm text-[#68716B]">
              No deliverable tasks yet.
            </p>
          ) : (
            <div className="space-y-2">
              {tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => toggleTask(task)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3.5 py-2.5 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    {task.completed ? (
                      <CheckCircle2 className="h-4 w-4 text-[#477A59]" />
                    ) : (
                      <Circle className="h-4 w-4 text-[#68716B]" />
                    )}
                    <span
                      className={`text-sm ${
                        task.completed
                          ? "line-through text-[#68716B]"
                          : "text-[#202522]"
                      }`}
                    >
                      {task.title}
                    </span>
                  </div>
                  <span className="text-xs text-[#68716B]">
                    {task.dueDate || "No date"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "commercial" && (
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
          <SummaryCell
            label="Brand offer"
            value={formatMoney(thread.proposedBudget, thread.currency)}
          />
          <SummaryCell
            label="Target quotation"
            value={formatMoney(thread.quotedTotal, thread.currency)}
          />
          <SummaryCell
            label="Private floor (creator only)"
            value={formatMoney(thread.floorTotal, thread.currency)}
          />
          <SummaryCell
            label="Confirmed agreed total"
            value={formatMoney(thread.agreedTotal, thread.currency)}
          />
          <SummaryCell
            label="Usage rights"
            value={thread.usageRightsRequested || "Not specified"}
          />
          <SummaryCell
            label="Exclusivity"
            value={thread.exclusivityRequested || "None"}
          />
          <SummaryCell
            label="Payment terms"
            value={thread.paymentTerms || "Standard creator terms"}
          />
        </div>
      )}

      {tab === "payments" && (
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3">
          {payments.length === 0 ? (
            <p className="text-sm text-[#68716B]">
              No payment records logged for this collaboration yet. Use the
              Payments workspace to add a deposit or invoice record.
            </p>
          ) : (
            payments.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3 text-sm"
              >
                <div>
                  <p className="font-medium text-[#202522]">
                    {p.kind.toUpperCase()} · {formatMoney(p.amount, p.currency)}
                  </p>
                  <p className="text-xs text-[#68716B]">
                    {p.invoiceReference || "No invoice ref"} · Due{" "}
                    {p.dueDate || "TBD"} · Creator-recorded
                  </p>
                </div>
                <span className="rounded-md border border-[#E2E6E1] bg-[#FFFFFF] px-2.5 py-1 text-xs font-medium text-[#202522]">
                  {p.status}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "activity" && (
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-2.5">
          {activity.length === 0 ? (
            <p className="text-sm text-[#68716B]">No activity recorded yet.</p>
          ) : (
            activity.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between border-b border-[#E2E6E1] pb-2 text-xs last:border-none"
              >
                <span className="text-[#202522]">{ev.summary}</span>
                <span className="text-[#68716B]">
                  {formatRelativeTime(ev.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function SummaryCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3">
      <p className="text-xs text-[#68716B]">{label}</p>
      <p className="mt-1 font-medium text-[#202522]">{value}</p>
    </div>
  );
}
