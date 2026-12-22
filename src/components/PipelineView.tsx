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
import { EditorialPageHeader, StudioButton } from "./ui";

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

function getNextActionLabel(t: Thread): string {
  if (t.requiresApproval) return "Approve response";
  if (t.stage === "agreed") return DELIVERY_META[t.deliveryStatus].label;
  if (t.stage === "declined") return "Closed";
  if (t.missingRequirements[0]) {
    return `Clarify ${t.missingRequirements[0].toLowerCase()}`;
  }
  return "Review thread";
}

export function PipelineView({
  threads,
  profile,
  onOpenDeal,
  onRefresh,
}: PipelineViewProps) {
  const [viewMode, setViewMode] = useState<"list" | "board">("list");
  const [stageFilter, setStageFilter] = useState<DealStage | "all">("all");
  const [visibleListCount, setVisibleListCount] = useState(25);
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
      if (!res.ok) throw new Error(data.error || "Invalid stage transition.");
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
      if (!res.ok) throw new Error(data.error || "Could not confirm agreement.");
      setConfirmModal(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm agreement.");
    } finally {
      setBusy(false);
    }
  }

  const listItems = dealThreads.filter((t) =>
    stageFilter === "all" ? true : t.stage === stageFilter
  );

  return (
    <div className="space-y-6">
      <EditorialPageHeader
        eyebrow="Studio portfolio"
        title="Deals"
        subtitle="Manage every collaboration from initial inquiry through agreement, content delivery, and settlement."
        action={
          <div className="hidden items-center gap-1 rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] p-1 md:flex">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-[12px] font-medium transition-colors ${
                viewMode === "list"
                  ? "bg-[#EADADD] text-[#6B303A]"
                  : "text-[#77736C] hover:text-[#292824]"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Editorial list
            </button>
            <button
              type="button"
              onClick={() => setViewMode("board")}
              className={`inline-flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-[12px] font-medium transition-colors ${
                viewMode === "board"
                  ? "bg-[#EADADD] text-[#6B303A]"
                  : "text-[#77736C] hover:text-[#292824]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Pipeline
            </button>
          </div>
        }
      />

      {/* Typography-led Pipeline vs Agreed Summary */}
      <div className="grid grid-cols-1 gap-6 border-b border-[#DED8CD] pb-5 sm:grid-cols-3">
        <div>
          <p className="text-[12px] text-[#77736C]">
            Active pipeline (quoted &amp; negotiating)
          </p>
          <p className="mt-1 font-editorial text-[28px] text-[#292824]">
            {formatMoney(openPipelineValue, profile.currency)}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[#77736C]">Confirmed agreed value</p>
          <p className="mt-1 font-editorial text-[28px] text-[#3A543A]">
            {formatMoney(agreedValue, profile.currency)}
          </p>
        </div>
        <div>
          <p className="text-[12px] text-[#77736C]">Awaiting your review</p>
          <p className="mt-1 font-editorial text-[28px] text-[#843C48]">
            {dealThreads.filter((t) => t.requiresApproval).length}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-4 py-2.5 text-xs text-[#822C2F]">
          {error}
        </div>
      )}

      {/* Editorial List View (Default on Desktop and Always on Mobile) */}
      <div className={viewMode === "list" ? "block" : "block md:hidden"}>
        <div className="mb-4 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`rounded-[6px] border px-3 py-1 text-[12px] font-medium ${
              stageFilter === "all"
                ? "border-[#D8BEC3] bg-[#EADADD] text-[#6B303A]"
                : "border-[#DED8CD] bg-[#FFFDF9] text-[#77736C]"
            }`}
          >
            All ({dealThreads.length})
          </button>
          {PIPELINE_STAGES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`rounded-[6px] border px-3 py-1 text-[12px] font-medium ${
                stageFilter === st
                  ? "border-[#D8BEC3] bg-[#EADADD] text-[#6B303A]"
                  : "border-[#DED8CD] bg-[#FFFDF9] text-[#77736C]"
              }`}
            >
              {STAGE_META[st].label}
            </button>
          ))}
        </div>

        <div className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] divide-y divide-[#DED8CD]">
          {listItems.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#77736C]">
              No collaborations in this stage.
            </p>
          ) : (
            <>
              {listItems.slice(0, visibleListCount).map((t) => {
              const stage = STAGE_META[t.stage];
              return (
                <div
                  key={t.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDeal(t.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="font-editorial text-[19px] text-[#292824] hover:text-[#843C48]">
                        {t.brandName || t.senderName}
                      </span>
                      <span className="text-[12px] text-[#77736C]">
                        {t.collaborationType || "Collaboration"}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-[#77736C]">
                      {t.deliverables.join(" · ") || "Deliverables pending"} ·{" "}
                      <span className="text-[#292824]">
                        Next: {getNextActionLabel(t)}
                      </span>
                    </p>
                    {t.stage === "agreed" && (
                      <p className="mt-1 text-[11px] text-[#77736C]">
                        Delivery: {DELIVERY_META[t.deliveryStatus].label} ·
                        Payment: {PAYMENT_STATUS_META[t.paymentStatus].label}
                      </p>
                    )}
                  </button>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <span className="font-editorial text-[20px] text-[#292824]">
                      {formatMoney(
                        t.agreedTotal ?? t.quotedTotal ?? t.proposedBudget,
                        t.currency
                      )}
                    </span>

                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-[11px] font-medium ${stage.badgeClass}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${stage.dotClass}`}
                        />
                        {stage.label}
                      </span>
                      <select
                        aria-label={`Change stage for ${t.brandName || t.senderName}`}
                        disabled={busy}
                        value={t.stage}
                        onChange={(e) =>
                          requestStageChange(t, e.target.value as DealStage)
                        }
                        className="rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] px-2 py-1 text-[12px] text-[#292824]"
                      >
                        {PIPELINE_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {STAGE_META[st].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              );
            })
              }
              {listItems.length > visibleListCount && (
                <div className="p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleListCount((c) => c + 25)}
                    className="rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-1.5 text-[12px] font-medium text-[#292824] hover:bg-[#EAE4D8]"
                  >
                    Load more ({listItems.length - visibleListCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Lightweight Editorial Kanban Pipeline (Desktop Only) */}
      {viewMode === "board" && (
        <div className="hidden grid-cols-6 gap-3 md:grid">
          {PIPELINE_STAGES.map((stageKey) => {
            const meta = STAGE_META[stageKey];
            const items = dealThreads.filter((t) => t.stage === stageKey);
            return (
              <div
                key={stageKey}
                className="flex min-h-[340px] flex-col rounded-[10px] border border-[#DED8CD] bg-[#EAE4D8]/45 p-3"
              >
                <div className="mb-3 flex items-center justify-between border-b border-[#DED8CD] pb-2">
                  <div className="flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                    <span className="text-[12px] font-medium text-[#292824]">
                      {meta.label}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#77736C]">
                    {items.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {items.length === 0 ? (
                    <p className="py-6 text-center text-[11px] text-[#77736C]">
                      Empty
                    </p>
                  ) : (
                    items.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onOpenDeal(t.id)}
                        className="w-full rounded-[8px] border border-[#DED8CD] bg-[#FFFDF9] p-3 text-left space-y-1.5 transition-colors hover:border-[#843C48]/60"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <p className="truncate text-[13px] font-semibold text-[#292824]">
                            {t.brandName || t.senderName}
                          </p>
                          {t.requiresApproval && (
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#843C48]" />
                          )}
                        </div>
                        <p className="truncate text-[11px] text-[#77736C]">
                          {t.deliverables.join(", ") || "Scope pending"}
                        </p>
                        <div className="flex items-baseline justify-between pt-1">
                          <span className="font-editorial text-[16px] text-[#292824]">
                            {formatMoney(
                              t.agreedTotal ??
                                t.quotedTotal ??
                                t.proposedBudget,
                              t.currency
                            )}
                          </span>
                          <span className="text-[11px] text-[#77736C]">
                            {t.timeline || ""}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#77736C]">
                          {getNextActionLabel(t)}
                        </p>
                      </button>
                    ))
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#292824]/35 p-4"
        >
          <form
            onSubmit={submitConfirmedAgreement}
            className="w-full max-w-md rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-6 space-y-4"
          >
            <h2 className="font-editorial text-[24px] text-[#292824]">
              Confirm collaboration agreement
            </h2>
            <p className="text-[14px] leading-relaxed text-[#77736C]">
              Confirming{" "}
              <strong className="text-[#292824]">
                {confirmModal.thread.brandName || confirmModal.thread.senderName}
              </strong>{" "}
              moves the collaboration to Agreed and prepares its deliverable
              checklist.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#292824]">
                Agreed amount ({confirmModal.thread.currency})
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
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-[#292824]">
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
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <StudioButton
                type="button"
                variant="secondary"
                onClick={() => setConfirmModal(null)}
              >
                Cancel
              </StudioButton>
              <StudioButton type="submit" disabled={busy}>
                {busy ? "Confirming..." : "Confirm agreement"}
              </StudioButton>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
