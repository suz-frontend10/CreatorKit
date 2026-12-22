"use client";

import { useState } from "react";
import { Check, Edit3, FileText, MessageSquarePlus, Plus, Trash2 } from "lucide-react";
import type { CreatorProfile, PaymentRecord, Thread } from "@/lib/types";
import { PAYMENT_STATUS_META, formatMoney } from "./shared";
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
  const [pendingOverpaymentConfirm, setPendingOverpaymentConfirm] = useState(false);
  const [visibleCount, setVisibleCount] = useState(25);
  const [invoicePayment, setInvoicePayment] = useState<PaymentRecord | null>(null);
  const [invoiceTaxLine, setInvoiceTaxLine] = useState("GST / Tax: Not added (creator self-declared ledger)");
  const [editingPayment, setEditingPayment] = useState<{
    id: string;
    amount: string;
    invoiceReference: string;
    dueDate: string;
  } | null>(null);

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

  async function addPayment(e: React.FormEvent, allowOverpayment = false) {
    e.preventDefault();
    if (!form.threadId || form.amount <= 0) return;
    setBusy(true);
    setNotice(null);
    setPendingOverpaymentConfirm(false);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          ...form,
          allowOverpayment,
          invoiceReference: form.invoiceReference || null,
          dueDate: form.dueDate || null,
          notes: form.notes || null,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        const errMsg = d.error || "Could not add payment record.";
        if (errMsg.toLowerCase().includes("allowoverpayment")) {
          setPendingOverpaymentConfirm(true);
        }
        throw new Error(errMsg);
      }
      setForm({
        ...form,
        amount: 0,
        invoiceReference: "",
        dueDate: "",
        notes: "",
      });
      setNotice("Ledger entry recorded.");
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

  async function saveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPayment) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/payments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingPayment.id,
          amount: Math.max(0, Number(editingPayment.amount) || 0),
          invoiceReference: editingPayment.invoiceReference.trim() || null,
          dueDate: editingPayment.dueDate.trim() || null,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Could not update payment entry.");
      }
      setEditingPayment(null);
      setNotice("Payment entry updated.");
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Error updating payment.");
    } finally {
      setBusy(false);
    }
  }

  async function deletePayment(id: string) {
    await fetch(`/api/payments?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefresh();
  }

  function openPrintableInvoice(p: PaymentRecord) {
    const deal = threads.find((t) => t.id === p.threadId);
    const escape = (s: string) =>
      s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const invRef = p.invoiceReference || `INV-${p.id.slice(0, 8).toUpperCase()}`;
    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escape(invRef)} — ${escape(p.brandName)}</title>
<style>
  body { font-family: Inter, -apple-system, sans-serif; color: #292824; background: #FFFDF9; padding: 40px; max-width: 720px; margin: 0 auto; line-height: 1.5; }
  h1 { font-family: Georgia, serif; font-weight: 400; font-size: 30px; margin: 0 0 4px 0; }
  .meta { color: #77736C; font-size: 13px; margin-bottom: 24px; border-bottom: 1px solid #DED8CD; padding-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; margin: 20px 0; }
  th, td { border-bottom: 1px solid #DED8CD; padding: 10px 6px; text-align: left; font-size: 14px; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #77736C; }
  .total { font-family: Georgia, serif; font-size: 24px; color: #843C48; text-align: right; margin-top: 12px; }
  .note { margin-top: 24px; padding: 12px; background: #F7F4ED; border: 1px solid #DED8CD; font-size: 12px; color: #77736C; }
</style>
</head>
<body>
  <h1>${escape(profile.displayName)} (${escape(profile.handle)})</h1>
  <div class="meta">
    Invoice Reference: <strong>${escape(invRef)}</strong> · Issued via CreatorKit<br/>
    Creator Email: ${escape(profile.email)} · Billing Currency: ${escape(p.currency)}
  </div>
  <p><strong>Bill To:</strong> ${escape(p.brandName)}${deal?.contactEmail ? ` (${escape(deal.contactEmail)})` : ""}</p>
  <table>
    <thead>
      <tr><th>Description</th><th>Type</th><th>Due / Settlement</th><th style="text-align:right">Amount</th></tr>
    </thead>
    <tbody>
      <tr>
        <td>${escape(deal?.deliverables.join(", ") || deal?.collaborationType || "Creator Collaboration Deliverables")}</td>
        <td style="text-transform:capitalize">${escape(p.kind)}</td>
        <td>${escape(p.status === "paid" ? `Settled ${p.paidAt || ""}` : p.dueDate || "Upon receipt")}</td>
        <td style="text-align:right">${escape(formatMoney(p.amount, p.currency))}</td>
      </tr>
    </tbody>
  </table>
  <p class="total">Total: ${escape(formatMoney(p.amount, p.currency))}</p>
  <p style="font-size:13px; color:#292824;"><strong>Payment Terms:</strong> ${escape(deal?.paymentTerms || profile.paymentTerms)}</p>
  <p style="font-size:12px; color:#77736C;">${escape(invoiceTaxLine)}</p>
  <div class="note">Creator-recorded invoice summary generated in CreatorKit. This document reflects creator-entered ledger entries and is not an automated bank settlement feed.</div>
  <script>window.print();</script>
</body>
</html>`;
    const win = window.open("", "_blank", "width=820,height=900");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    }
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-4 py-2.5 text-xs text-[#292824]">
          <span>{notice}</span>
          {pendingOverpaymentConfirm && (
            <button
              type="button"
              onClick={(e) => addPayment(e, true)}
              disabled={busy}
              className="rounded-[6px] border border-[#843C48] bg-[#843C48] px-3 py-1 font-medium text-[#FFFDF9] hover:bg-[#6B303A]"
            >
              Confirm intentional overpayment
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Transaction / Invoice Ledger */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <SectionLabel>Invoice &amp; settlement ledger</SectionLabel>
            <span className="text-[11px] text-[#77736C]">
              Creator-entered ledger records (not verified bank transfers)
            </span>
          </div>
          {payments.length === 0 ? (
            <div className="border-t border-b border-[#DED8CD] py-8 text-center text-sm text-[#77736C]">
              No payment entries recorded yet.
            </div>
          ) : (
            <>
              {/* Mobile & Tablet Stacked Payment Cards (< lg) */}
              <div className="divide-y divide-[#DED8CD] rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] lg:hidden">
                {payments.slice(0, visibleCount).map((p) => (
                  <div key={p.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[14px] font-medium text-[#292824]">
                          {p.brandName}
                        </p>
                        <p className="text-[12px] text-[#77736C] capitalize">
                          {p.kind}
                          {p.invoiceReference ? ` · ${p.invoiceReference}` : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-[6px] border px-2 py-0.5 text-[11px] font-medium ${PAYMENT_STATUS_META[p.status]?.badgeClass ?? "border-[#E4D5BC] bg-[#F5EEE2] text-[#73521D]"}`}
                      >
                        {PAYMENT_STATUS_META[p.status]?.label ?? p.status}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-editorial text-[20px] text-[#292824]">
                        {formatMoney(p.amount, p.currency)}
                      </span>
                      <span className="text-[#77736C]">
                        {p.status === "paid"
                          ? `Paid ${p.paidAt || ""}`
                          : p.dueDate
                            ? `Due ${p.dueDate}`
                            : "No due date"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => markPaid(p)}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-xs font-medium text-[#292824]"
                      >
                        <Check className="h-3.5 w-3.5 text-[#527052]" />
                        {p.status === "paid" ? "Unmark" : "Mark paid"}
                      </button>
                      {p.status !== "paid" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => prepareFollowUp(p)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-3 text-xs font-medium text-[#843C48]"
                        >
                          <MessageSquarePlus className="h-3.5 w-3.5" />
                          Follow-up
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setInvoicePayment(p)}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-3 text-xs text-[#292824]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Invoice
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPayment({
                            id: p.id,
                            amount: String(p.amount),
                            invoiceReference: p.invoiceReference ?? "",
                            dueDate: p.dueDate ?? "",
                          })
                        }
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-3 text-xs text-[#77736C]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Ledger Table (lg+, fits cleanly inside col-span-8 without horizontal overflow) */}
              <div className="hidden rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] lg:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#DED8CD] text-[11px] uppercase tracking-[0.08em] text-[#77736C]">
                      <th className="px-4 py-3 font-medium">Brand &amp; invoice</th>
                      <th className="px-3 py-3 font-medium">Amount</th>
                      <th className="px-3 py-3 font-medium">Status &amp; date</th>
                      <th className="px-4 py-3 text-right font-medium">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DED8CD]">
                    {payments.slice(0, visibleCount).map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#292824]">
                            {p.brandName}
                          </p>
                          <p className="mt-0.5 text-xs text-[#77736C]">
                            <span className="capitalize">{p.kind}</span>
                            {p.invoiceReference ? ` · ${p.invoiceReference}` : ""}
                          </p>
                        </td>
                        <td className="px-3 py-3.5 font-editorial text-[17px] text-[#292824] whitespace-nowrap">
                          {formatMoney(p.amount, p.currency)}
                        </td>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-block rounded-[6px] border px-2 py-0.5 text-[11px] font-medium ${PAYMENT_STATUS_META[p.status]?.badgeClass ?? "border-[#E4D5BC] bg-[#F5EEE2] text-[#73521D]"}`}
                          >
                            {PAYMENT_STATUS_META[p.status]?.label ?? p.status}
                          </span>
                          <p className="mt-1 text-[11px] text-[#77736C]">
                            {p.status === "paid"
                              ? `Paid ${p.paidAt || ""}`
                              : p.dueDate
                                ? `Due ${p.dueDate}`
                                : "No due date"}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => markPaid(p)}
                              className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 text-xs font-medium text-[#292824] hover:bg-[#EAE4D8]"
                            >
                              <Check className="h-3.5 w-3.5 text-[#527052]" />
                              {p.status === "paid" ? "Unmark" : "Mark paid"}
                            </button>
                            {p.status !== "paid" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => prepareFollowUp(p)}
                                className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-2.5 text-xs font-medium text-[#843C48] hover:bg-[#EADADD]/50"
                              >
                                <MessageSquarePlus className="h-3.5 w-3.5" />
                                Follow-up
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setInvoicePayment(p)}
                              aria-label="Printable invoice"
                              className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-2 text-xs text-[#292824] hover:bg-[#EAE4D8]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Invoice
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingPayment({
                                  id: p.id,
                                  amount: String(p.amount),
                                  invoiceReference: p.invoiceReference ?? "",
                                  dueDate: p.dueDate ?? "",
                                })
                              }
                              aria-label="Correct payment entry"
                              className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-2 text-xs text-[#77736C] hover:text-[#292824]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </button>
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
              {payments.length > visibleCount && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + 25)}
                    className="rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#292824] hover:bg-[#EAE4D8]"
                  >
                    Show more ({payments.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}

          {invoicePayment && (
            <div className="rounded-[10px] border border-[#843C48]/35 bg-[#FFFDF9] p-5 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <SectionLabel>Printable Invoice Preview (PDF)</SectionLabel>
                  <p className="mt-1 font-editorial text-[19px] text-[#292824]">
                    {invoicePayment.brandName} ·{" "}
                    {formatMoney(invoicePayment.amount, invoicePayment.currency)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInvoicePayment(null)}
                  className="rounded border border-[#DED8CD] px-2 py-1 text-[11px] text-[#77736C] hover:text-[#292824]"
                >
                  Close
                </button>
              </div>
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">
                  Tax / GST or jurisdiction note (shown on invoice PDF)
                </span>
                <input
                  value={invoiceTaxLine}
                  onChange={(e) => setInvoiceTaxLine(e.target.value)}
                  className="min-h-[38px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-xs text-[#292824]"
                />
              </label>
              <div className="flex justify-end gap-2">
                <StudioButton
                  type="button"
                  onClick={() => openPrintableInvoice(invoicePayment)}
                >
                  <FileText className="h-3.5 w-3.5" />
                  Print / Save as PDF
                </StudioButton>
              </div>
            </div>
          )}

          {editingPayment && (
            <form
              onSubmit={saveCorrection}
              className="rounded-[10px] border border-[#843C48]/35 bg-[#FFFDF9] p-4 space-y-3 text-xs"
            >
              <SectionLabel>Correct payment entry</SectionLabel>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="font-medium text-[#292824]">Amount</span>
                  <input
                    type="number"
                    min={0}
                    value={editingPayment.amount}
                    onChange={(e) =>
                      setEditingPayment({
                        ...editingPayment,
                        amount: e.target.value,
                      })
                    }
                    className="min-h-[40px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-sm text-[#292824]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-[#292824]">Invoice ref</span>
                  <input
                    value={editingPayment.invoiceReference}
                    onChange={(e) =>
                      setEditingPayment({
                        ...editingPayment,
                        invoiceReference: e.target.value,
                      })
                    }
                    className="min-h-[40px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-sm text-[#292824]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-[#292824]">Due date</span>
                  <input
                    type="date"
                    value={editingPayment.dueDate}
                    onChange={(e) =>
                      setEditingPayment({
                        ...editingPayment,
                        dueDate: e.target.value,
                      })
                    }
                    className="min-h-[40px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-sm text-[#292824]"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <StudioButton
                  type="button"
                  variant="ghost"
                  onClick={() => setEditingPayment(null)}
                >
                  Cancel
                </StudioButton>
                <StudioButton type="submit" disabled={busy}>
                  Save correction
                </StudioButton>
              </div>
            </form>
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
                <option value="refund">Refund / credit</option>
                <option value="correction">Adjustment / correction</option>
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
