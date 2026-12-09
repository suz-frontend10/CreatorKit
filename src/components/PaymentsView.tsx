"use client";

import { useState } from "react";
import { Check, MessageSquarePlus, Plus, Trash2 } from "lucide-react";
import type { CreatorProfile, PaymentRecord, Thread } from "@/lib/types";
import { formatMoney } from "./shared";
import { EditorialPageHeader, SectionLabel, StudioButton } from "./ui";

interface PaymentsViewProps {
  profile: CreatorProfile;
  threads: Thread[];
  payments: PaymentRecord[];
  onRefresh: () => Promise<void>;
  onOpenThread: (threadId: string) => void;
}

export function PaymentsView({
  profile,
  threads,
  payments,
  onRefresh,
  onOpenThread,
}: PaymentsViewProps) {
  const agreedThreads = threads.filter((t) => t.stage === "agreed");
  const eligibleThreads = threads.filter(
    (t) => t.intent !== "fan_dm" && t.intent !== "spam" && t.stage !== "declined"
  );

  const [form, setForm] = useState({
    threadId: agreedThreads[0]?.id ?? eligibleThreads[0]?.id ?? "",
    kind: "deposit" as PaymentRecord["kind"],
    amount: 0,
    invoiceReference: "",
    dueDate: "",
    status: "pending" as "pending" | "paid",
    notes: "",
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const totalAgreedValue = agreedThreads.reduce(
    (s, t) => s + (t.agreedTotal ?? 0),
    0
  );
  const estimatedPipelineValue = threads
    .filter((t) => t.stage === "quoted" || t.stage === "negotiating")
    .reduce((s, t) => s + (t.quotedTotal ?? t.proposedBudget ?? 0), 0);
  const receivedTotal = payments
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + p.amount, 0);
  const overdueTotal = payments
    .filter((p) => p.status === "overdue")
    .reduce((s, p) => s + p.amount, 0);
  const pendingRecordsTotal = payments
    .filter((p) => p.status !== "paid")
    .reduce((s, p) => s + p.amount, 0);
  const outstandingTotal = Math.max(
    pendingRecordsTotal,
    Math.max(0, totalAgreedValue - receivedTotal)
  );

  async function addPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!form.threadId || form.amount <= 0) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          ...form,
          invoiceReference: form.invoiceReference || null,
          dueDate: form.dueDate || null,
          notes: form.notes || null,
        }),
      });
      if (!res.ok) throw new Error("Could not add payment record.");
      setForm({
        ...form,
        amount: 0,
        invoiceReference: "",
        dueDate: "",
        notes: "",
      });
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error adding payment.");
    } finally {
      setBusy(false);
    }
  }

  async function markPaid(payment: PaymentRecord) {
    await fetch("/api/payments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: payment.id,
        status: payment.status === "paid" ? "pending" : "paid",
      }),
    });
    await onRefresh();
  }

  async function deletePayment(id: string) {
    await fetch(`/api/payments?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  async function prepareFollowUp(payment: PaymentRecord) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "draft_followup",
          threadId: payment.threadId,
          paymentId: payment.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not prepare draft.");
      await onRefresh();
      onOpenThread(payment.threadId);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error creating draft.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <EditorialPageHeader
        eyebrow="Personal business ledger"
        title="Payments"
        subtitle="Track agreed collaboration fees, creator-recorded settlements, and outstanding balances separately from estimated pipeline quotes."
      />

      {/* Typography-led Financial Ledger Summary */}
      <div className="grid grid-cols-2 gap-6 border-b border-[#DED8CD] pb-6 lg:grid-cols-5">
        <div className="border-l-2 border-[#843C48] pl-4">
          <p className="text-[12px] text-[#77736C]">
            Agreed collaboration value
          </p>
          <p className="mt-1 font-editorial text-[28px] text-[#292824]">
            {formatMoney(totalAgreedValue, profile.currency)}
          </p>
        </div>
        <div className="border-l border-[#DED8CD] pl-4">
          <p className="text-[12px] text-[#77736C]">
            Payments received
          </p>
          <p className="mt-1 font-editorial text-[28px] text-[#3A543A]">
            {formatMoney(receivedTotal, profile.currency)}
          </p>
          <p className="text-[11px] text-[#77736C]">Creator-recorded</p>
        </div>
        <div className="border-l border-[#DED8CD] pl-4">
          <p className="text-[12px] text-[#77736C]">Outstanding payments</p>
          <p className="mt-1 font-editorial text-[28px] text-[#292824]">
            {formatMoney(outstandingTotal, profile.currency)}
          </p>
        </div>
        <div className="border-l border-[#DED8CD] pl-4">
          <p className="text-[12px] text-[#77736C]">Overdue payments</p>
          <p
            className={`mt-1 font-editorial text-[28px] ${
              overdueTotal > 0 ? "text-[#A33F42]" : "text-[#292824]"
            }`}
          >
            {formatMoney(overdueTotal, profile.currency)}
          </p>
        </div>
        <div className="border-l border-[#DED8CD] pl-4 col-span-2 lg:col-span-1">
          <p className="text-[12px] text-[#77736C]">
            Estimated pipeline (unconfirmed)
          </p>
          <p className="mt-1 font-editorial text-[24px] text-[#77736C]">
            {formatMoney(estimatedPipelineValue, profile.currency)}
          </p>
        </div>
      </div>

      {notice && (
        <div className="rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-4 py-2.5 text-xs text-[#292824]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Transaction / Invoice Ledger */}
        <section className="lg:col-span-8 space-y-4">
          <SectionLabel>Invoice &amp; settlement ledger</SectionLabel>
          {payments.length === 0 ? (
            <div className="border-t border-b border-[#DED8CD] py-8 text-center text-sm text-[#77736C]">
              No payment entries recorded yet.
            </div>
          ) : (
            <div className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DED8CD] text-[11px] uppercase tracking-[0.08em] text-[#77736C]">
                    <th className="px-4 py-3 font-medium">Brand</th>
                    <th className="px-4 py-3 font-medium">Entry</th>
                    <th className="px-4 py-3 font-medium">Amount</th>
                    <th className="px-4 py-3 font-medium">Dates</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DED8CD]">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3.5 font-medium text-[#292824]">
                        {p.brandName}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#77736C]">
                        <span className="capitalize text-[#292824]">
                          {p.kind}
                        </span>
                        {p.invoiceReference ? ` · ${p.invoiceReference}` : ""}
                      </td>
                      <td className="px-4 py-3.5 font-editorial text-[17px] text-[#292824]">
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#77736C]">
                        {p.status === "paid"
                          ? `Paid ${p.paidAt || ""}`
                          : p.dueDate
                            ? `Due ${p.dueDate}`
                            : "No due date"}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block rounded-[6px] border px-2 py-0.5 text-[11px] font-medium ${
                            p.status === "paid"
                              ? "border-[#C9D8C9] bg-[#EAF0EA] text-[#3A543A]"
                              : p.status === "overdue"
                                ? "border-[#E5C8C9] bg-[#F7E8E8] text-[#822C2F]"
                                : "border-[#E4D5BC] bg-[#F5EEE2] text-[#73521D]"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => markPaid(p)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 text-xs font-medium text-[#292824] hover:bg-[#EAE4D8]"
                          >
                            <Check className="h-3.5 w-3.5 text-[#527052]" />
                            {p.status === "paid" ? "Unmark" : "Mark paid"}
                          </button>
                          {p.status !== "paid" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => prepareFollowUp(p)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-2.5 text-xs font-medium text-[#843C48] hover:bg-[#EADADD]/50"
                            >
                              <MessageSquarePlus className="h-3.5 w-3.5" />
                              Follow-up
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deletePayment(p.id)}
                            aria-label="Delete payment entry"
                            className="rounded p-1.5 text-[#77736C] hover:text-[#A33F42]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Record Entry Form */}
        <form
          onSubmit={addPayment}
          className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5 lg:col-span-4 space-y-3 text-xs self-start"
        >
          <SectionLabel>Record invoice or settlement</SectionLabel>
          <label className="block space-y-1">
            <span className="font-medium text-[#292824]">Collaboration</span>
            <select
              value={form.threadId}
              onChange={(e) => setForm({ ...form, threadId: e.target.value })}
              className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
            >
              {eligibleThreads.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.brandName || t.senderName}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="font-medium text-[#292824]">Entry type</span>
              <select
                value={form.kind}
                onChange={(e) =>
                  setForm({
                    ...form,
                    kind: e.target.value as PaymentRecord["kind"],
                  })
                }
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 py-2 text-sm text-[#292824]"
              >
                <option value="deposit">Deposit</option>
                <option value="partial">Partial</option>
                <option value="final">Final</option>
                <option value="full">Full</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#292824]">
                Amount ({profile.currency})
              </span>
              <input
                type="number"
                min={1}
                required
                value={form.amount || ""}
                onChange={(e) =>
                  setForm({ ...form, amount: Number(e.target.value) })
                }
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="font-medium text-[#292824]">
                Invoice reference
              </span>
              <input
                placeholder="INV-2026-015"
                value={form.invoiceReference}
                onChange={(e) =>
                  setForm({ ...form, invoiceReference: e.target.value })
                }
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#292824]">Due date</span>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 py-2 text-sm text-[#292824]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-medium text-[#292824]">Status</span>
            <select
              value={form.status}
              onChange={(e) =>
                setForm({
                  ...form,
                  status: e.target.value as "pending" | "paid",
                })
              }
              className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
            >
              <option value="pending">Pending settlement</option>
              <option value="paid">Paid (creator-recorded)</option>
            </select>
          </label>
          <StudioButton
            type="submit"
            disabled={busy || !form.threadId || form.amount <= 0}
            className="w-full"
          >
            <Plus className="h-4 w-4" />
            Save ledger entry
          </StudioButton>
        </form>
      </div>
    </div>
  );
}
