"use client";

import { useState } from "react";
import { Check, MessageSquarePlus, Plus, Trash2 } from "lucide-react";
import type { CreatorProfile, PaymentRecord, Thread } from "@/lib/types";
import { formatMoney } from "./shared";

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
      setForm({ ...form, amount: 0, invoiceReference: "", dueDate: "", notes: "" });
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
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-[#202522]">
          Payments
        </h1>
        <p className="text-sm text-[#68716B]">
          Creator-entered invoice and payment ledger calculated from recorded
          collaborations. (No external bank gateway connected.)
        </p>
      </div>

      {/* 4 Financial Summary Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5">
          <p className="text-xs text-[#68716B]">Total agreed deal value</p>
          <p className="mt-2 text-[28px] font-semibold text-[#202522]">
            {formatMoney(totalAgreedValue, profile.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5">
          <p className="text-xs text-[#68716B]">Payments received</p>
          <p className="mt-2 text-[28px] font-semibold text-[#477A59]">
            {formatMoney(receivedTotal, profile.currency)}
          </p>
          <p className="mt-1 text-xs text-[#68716B]">Creator-marked</p>
        </div>
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5">
          <p className="text-xs text-[#68716B]">Outstanding payments</p>
          <p className="mt-2 text-[28px] font-semibold text-[#202522]">
            {formatMoney(outstandingTotal, profile.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5">
          <p className="text-xs text-[#68716B]">Overdue payments</p>
          <p className="mt-2 text-[28px] font-semibold text-[#8C3B3B]">
            {formatMoney(overdueTotal, profile.currency)}
          </p>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-4 py-2.5 text-xs text-[#202522]">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Payment Ledger */}
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 lg:col-span-8 space-y-4">
          <h2 className="text-[18px] font-semibold text-[#202522]">
            Payment records
          </h2>
          {payments.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E2E6E1] bg-[#FAFAF7] p-6 text-center text-sm text-[#68716B]">
              No payment records yet. Add a deposit, partial, or final invoice
              entry to track settlements.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E2E6E1] text-xs text-[#68716B]">
                    <th className="py-2.5 pr-3 font-medium">Brand</th>
                    <th className="py-2.5 pr-3 font-medium">Type &amp; Ref</th>
                    <th className="py-2.5 pr-3 font-medium">Amount</th>
                    <th className="py-2.5 pr-3 font-medium">Due / Paid</th>
                    <th className="py-2.5 pr-3 font-medium">Status</th>
                    <th className="py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6E1]">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-3 font-medium text-[#202522]">
                        {p.brandName}
                      </td>
                      <td className="py-3 pr-3 text-xs text-[#68716B]">
                        <span className="capitalize text-[#202522]">
                          {p.kind}
                        </span>
                        {p.invoiceReference ? ` · ${p.invoiceReference}` : ""}
                      </td>
                      <td className="py-3 pr-3 font-semibold text-[#202522]">
                        {formatMoney(p.amount, p.currency)}
                      </td>
                      <td className="py-3 pr-3 text-xs text-[#68716B]">
                        {p.status === "paid"
                          ? `Paid ${p.paidAt || ""} (Creator-marked)`
                          : p.dueDate
                            ? `Due ${p.dueDate}`
                            : "No due date"}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${
                            p.status === "paid"
                              ? "border-[#C9DEC9] bg-[#E8F1EB] text-[#2E573D]"
                              : p.status === "overdue"
                                ? "border-[#EBD2D2] bg-[#F9ECEC] text-[#8C3B3B]"
                                : "border-[#EADCC2] bg-[#F7F1E5] text-[#7C5D26]"
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => markPaid(p)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 text-xs font-medium text-[#202522] hover:bg-[#E7EDE8]"
                          >
                            <Check className="h-3.5 w-3.5 text-[#477A59]" />
                            {p.status === "paid" ? "Mark unpaid" : "Mark paid"}
                          </button>
                          {p.status !== "paid" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => prepareFollowUp(p)}
                              title="Prepare polite payment follow-up draft"
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#365B4D] hover:bg-[#F0E9DE]"
                            >
                              <MessageSquarePlus className="h-3.5 w-3.5" />
                              Follow-up draft
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deletePayment(p.id)}
                            aria-label="Delete payment record"
                            className="rounded p-1.5 text-[#68716B] hover:text-[#8C3B3B]"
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
        </div>

        {/* Add Payment Form */}
        <form
          onSubmit={addPayment}
          className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 lg:col-span-4 space-y-3 text-xs"
        >
          <h2 className="text-[16px] font-semibold text-[#202522]">
            Record invoice or payment
          </h2>
          <label className="block space-y-1">
            <span className="text-[#68716B]">Collaboration</span>
            <select
              value={form.threadId}
              onChange={(e) => setForm({ ...form, threadId: e.target.value })}
              className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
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
              <span className="text-[#68716B]">Payment type</span>
              <select
                value={form.kind}
                onChange={(e) =>
                  setForm({
                    ...form,
                    kind: e.target.value as PaymentRecord["kind"],
                  })
                }
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-2 text-sm text-[#202522]"
              >
                <option value="deposit">Deposit</option>
                <option value="partial">Partial</option>
                <option value="final">Final</option>
                <option value="full">Full</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#68716B]">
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
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-[#68716B]">Invoice reference</span>
              <input
                placeholder="INV-2026-015"
                value={form.invoiceReference}
                onChange={(e) =>
                  setForm({ ...form, invoiceReference: e.target.value })
                }
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#68716B]">Due date</span>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-2 text-sm text-[#202522]"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-[#68716B]">Status</span>
            <select
              value={form.status}
              onChange={(e) =>
                setForm({
                  ...form,
                  status: e.target.value as "pending" | "paid",
                })
              }
              className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
            >
              <option value="pending">Pending / awaiting payment</option>
              <option value="paid">Paid (creator-marked)</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={busy || !form.threadId || form.amount <= 0}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#365B4D] px-4 py-2 text-sm font-medium text-white hover:bg-[#29483C] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Save payment record
          </button>
        </form>
      </div>
    </div>
  );
}
