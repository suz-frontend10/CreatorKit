"use client";

import { useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import type { CreatorProfile, DealStage, Thread } from "@/lib/types";
import {
  DELIVERY_META,
  PAYMENT_STATUS_META,
  STAGE_META,
  formatMoney,
} from "./shared";

interface PipelineViewProps {
  threads: Thread[];
  profile: CreatorProfile;
  onOpenDeal: (threadId: string) => void;
  onRefresh: () => Promise<void>;
}

const PIPELINE_STAGES: DealStage[] = [
  "lead",
  "qualifying",
  "quoted",
  "negotiating",
  "agreed",
  "declined",
];

export function PipelineView({
  threads,
  profile,
  onOpenDeal,
  onRefresh,
}: PipelineViewProps) {
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [stageFilter, setStageFilter] = useState<DealStage | "all">("all");
  const [confirmModal, setConfirmModal] = useState<{
    thread: Thread;
    agreedTotal: number;
    postDate: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const dealThreads = threads.filter(
    (t) => t.intent !== "fan_dm" && t.intent !== "spam"
  );

  // Separate active pipeline (excluding declined & agreed) from confirmed agreed deals
  const openPipelineValue = dealThreads
    .filter((t) => t.stage !== "declined" && t.stage !== "agreed")
    .reduce(
      (sum, t) => sum + (t.quotedTotal ?? t.proposedBudget ?? 0),
      0
    );

  const agreedValue = dealThreads
    .filter((t) => t.stage === "agreed")
    .reduce((sum, t) => sum + (t.agreedTotal ?? 0), 0);

  async function requestStageChange(thread: Thread, nextStage: DealStage) {
    setError(null);
    if (nextStage === thread.stage) return;
    if (nextStage === "agreed") {
      setConfirmModal({
        thread,
        agreedTotal:
          thread.agreedTotal ??
          thread.quotedTotal ??
          thread.proposedBudget ??
          0,
        postDate: "",
      });
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/threads/${thread.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: nextStage }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid status transition.");
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update negotiation stage."
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitConfirmedAgreement(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmModal) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/threads/${confirmModal.thread.id}/actions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "confirm_agreement",
            agreedTotal: Number(confirmModal.agreedTotal),
            confirmedPostDate: confirmModal.postDate || null,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not confirm deal.");
      setConfirmModal(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm deal.");
    } finally {
      setBusy(false);
    }
  }

  const listItems = dealThreads.filter((t) =>
    stageFilter === "all" ? true : t.stage === stageFilter
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-[#202522]">
            Deals
          </h1>
          <p className="text-sm text-[#68716B]">
            Track negotiations separately from active pipeline quotes and
            confirmed agreements.
          </p>
        </div>

        <div className="hidden items-center gap-1 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] p-1 md:flex">
          <button
            type="button"
            onClick={() => setViewMode("board")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              viewMode === "board"
                ? "bg-[#E7EDE8] text-[#365B4D]"
                : "text-[#68716B] hover:text-[#202522]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Board
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              viewMode === "list"
                ? "bg-[#E7EDE8] text-[#365B4D]"
                : "text-[#68716B] hover:text-[#202522]"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List
          </button>
        </div>
      </div>

      {/* Pipeline vs Agreed Summary (never conflates quoted with agreed/received) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#68716B]">
            Active pipeline (quoted &amp; negotiating)
          </p>
          <p className="mt-1 text-[26px] font-semibold text-[#202522]">
            {formatMoney(openPipelineValue, profile.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#68716B]">Confirmed agreed value</p>
          <p className="mt-1 text-[26px] font-semibold text-[#477A59]">
            {formatMoney(agreedValue, profile.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4">
          <p className="text-xs text-[#68716B]">Awaiting creator review</p>
          <p className="mt-1 text-[26px] font-semibold text-[#7C5D26]">
            {dealThreads.filter((t) => t.requiresApproval).length}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-[#EBD2D2] bg-[#F9ECEC] px-4 py-2.5 text-xs text-[#8C3B3B]">
          {error}
        </div>
      )}

      {/* Mobile always gets List with stage filters; Desktop gets Board or List */}
      <div className={viewMode === "list" ? "block" : "block md:hidden"}>
        <div className="mb-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
              stageFilter === "all"
                ? "border-[#CDD9CF] bg-[#E7EDE8] text-[#365B4D]"
                : "border-[#E2E6E1] bg-[#FFFFFF] text-[#68716B]"
            }`}
          >
            All ({dealThreads.length})
          </button>
          {PIPELINE_STAGES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                stageFilter === st
                  ? "border-[#CDD9CF] bg-[#E7EDE8] text-[#365B4D]"
                  : "border-[#E2E6E1] bg-[#FFFFFF] text-[#68716B]"
              }`}
            >
              {STAGE_META[st].label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {listItems.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4"
            >
              <button
                type="button"
                onClick={() => onOpenDeal(t.id)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-semibold text-[#202522]">
                    {t.brandName || t.senderName}
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${STAGE_META[t.stage].badgeClass}`}
                  >
                    {STAGE_META[t.stage].label}
                  </span>
                  {t.stage === "agreed" && (
                    <>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] ${DELIVERY_META[t.deliveryStatus].badgeClass}`}
                      >
                        {DELIVERY_META[t.deliveryStatus].label}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] ${PAYMENT_STATUS_META[t.paymentStatus].badgeClass}`}
                      >
                        {PAYMENT_STATUS_META[t.paymentStatus].label}
                      </span>
                    </>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#68716B]">
                  {t.collaborationType || "Collaboration"} ·{" "}
                  {t.deliverables.join(", ") || "Scope pending"}
                </p>
              </button>

              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-[#202522]">
                  {formatMoney(
                    t.agreedTotal ?? t.quotedTotal ?? t.proposedBudget,
                    t.currency
                  )}
                </span>
                <select
                  aria-label={`Change stage for ${t.brandName || t.senderName}`}
                  disabled={busy}
                  value={t.stage}
                  onChange={(e) =>
                    requestStageChange(t, e.target.value as DealStage)
                  }
                  className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-1.5 text-xs text-[#202522]"
                >
                  {PIPELINE_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {STAGE_META[st].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Desktop 6-Column Kanban */}
      {viewMode === "board" && (
        <div className="hidden grid-cols-6 gap-3 md:grid">
          {PIPELINE_STAGES.map((stageKey) => {
            const meta = STAGE_META[stageKey];
            const items = dealThreads.filter((t) => t.stage === stageKey);
            return (
              <div
                key={stageKey}
                className="flex min-h-[320px] flex-col rounded-xl border border-[#E2E6E1] bg-[#F0E9DE]/40 p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                    <span className="text-xs font-semibold text-[#202522]">
                      {meta.label}
                    </span>
                  </div>
                  <span className="rounded-md bg-[#FFFFFF] border border-[#E2E6E1] px-2 py-0.5 text-[11px] text-[#68716B]">
                    {items.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {items.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#E2E6E1] p-4 text-center text-xs text-[#68716B]">
                      None
                    </div>
                  ) : (
                    items.map((t) => {
                      const nextAction = t.requiresApproval
                        ? "Approve reply"
                        : t.stage === "agreed"
                          ? DELIVERY_META[t.deliveryStatus].label
                          : t.missingRequirements[0]
                            ? `Need ${t.missingRequirements[0].toLowerCase()}`
                            : "Review thread";

                      return (
                        <div
                          key={t.id}
                          className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-3 space-y-2 transition-colors hover:border-[#365B4D]/50"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenDeal(t.id)}
                            className="w-full text-left space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-1">
                              <p className="truncate text-xs font-semibold text-[#202522]">
                                {t.brandName || t.senderName}
                              </p>
                              {t.requiresApproval && (
                                <span className="h-2 w-2 shrink-0 rounded-full bg-[#B18A48] mt-1" />
                              )}
                            </div>
                            <p className="truncate text-[11px] text-[#68716B]">
                              {t.collaborationType || "Brand Collaboration"}
                            </p>
                            {t.deliverables.length > 0 && (
                              <p className="line-clamp-2 text-[11px] text-[#202522]">
                                {t.deliverables.join(" · ")}
                              </p>
                            )}
                            <div className="flex items-center justify-between pt-1 text-[11px]">
                              <span className="font-semibold text-[#365B4D]">
                                {formatMoney(
                                  t.agreedTotal ??
                                    t.quotedTotal ??
                                    t.proposedBudget,
                                  t.currency
                                )}
                              </span>
                              <span className="text-[#68716B]">
                                {t.timeline || "No date"}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#68716B]">
                              Next: {nextAction}
                            </p>
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Explicit Agreement Confirmation Dialog */}
      {confirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#202522]/40 p-4"
        >
          <form
            onSubmit={submitConfirmedAgreement}
            className="w-full max-w-md rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-6 space-y-4"
          >
            <h2 className="text-[18px] font-semibold text-[#202522]">
              Confirm collaboration agreement
            </h2>
            <p className="text-sm text-[#68716B]">
              Moving{" "}
              <strong className="text-[#202522]">
                {confirmModal.thread.brandName || confirmModal.thread.senderName}
              </strong>{" "}
              to Agreed records a confirmed commercial commitment and prepares
              the collaboration checklist.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#202522]">
                Agreed total ({confirmModal.thread.currency})
              </span>
              <input
                type="number"
                min={0}
                required
                value={confirmModal.agreedTotal}
                onChange={(e) =>
                  setConfirmModal({
                    ...confirmModal,
                    agreedTotal: Number(e.target.value),
                  })
                }
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#202522]">
                Confirmed posting date (optional)
              </span>
              <input
                type="date"
                value={confirmModal.postDate}
                onChange={(e) =>
                  setConfirmModal({
                    ...confirmModal,
                    postDate: e.target.value,
                  })
                }
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="min-h-[40px] rounded-lg border border-[#E2E6E1] px-4 py-2 text-xs font-medium text-[#202522]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] rounded-lg bg-[#365B4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#29483C]"
              >
                {busy ? "Confirming..." : "Confirm Agreement"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
