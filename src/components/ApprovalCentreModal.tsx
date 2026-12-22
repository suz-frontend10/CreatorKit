"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, ShieldAlert, X } from "lucide-react";
import type {
  ApprovalRecord,
  OutboundDeliveryRecord,
  Thread,
} from "@/lib/types";
import { formatMoney, formatRelativeTime } from "./shared";
import { SectionLabel, StudioButton } from "./ui";

interface ApprovalCentreModalProps {
  open: boolean;
  threads: Thread[];
  approvals: ApprovalRecord[];
  deliveries: OutboundDeliveryRecord[];
  onClose: () => void;
  onOpenInboxThread: (threadId: string) => void;
  onDeclineThread: (threadId: string) => Promise<void>;
}

export function ApprovalCentreModal({
  open,
  threads,
  approvals,
  deliveries,
  onClose,
  onOpenInboxThread,
  onDeclineThread,
}: ApprovalCentreModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!open) return null;

  const pendingThreads = threads.filter((t) => !t.archived && t.requiresApproval);
  const threadById = new Map(threads.map((t) => [t.id, t]));
  const latestApprovalByThread = new Map<string, ApprovalRecord>();
  for (const a of approvals) {
    if (!latestApprovalByThread.has(a.threadId)) {
      latestApprovalByThread.set(a.threadId, a);
    }
  }

  const attentionDeliveries = deliveries.filter(
    (d) =>
      d.status === "failed" ||
      d.status === "delivery_uncertain" ||
      d.status === "expired"
  );
  const expiredApprovals = approvals.filter((a) => a.status === "expired").slice(0, 5);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Approval Centre"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#292824]/40 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-t-[14px] border border-[#DED8CD] bg-[#FFFDF9] p-5 sm:rounded-[12px] sm:p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DED8CD] pb-4">
          <div>
            <SectionLabel>Approval queue</SectionLabel>
            <h2 className="mt-1 font-editorial text-[24px] leading-snug text-[#292824]">
              Commercial decisions awaiting you
            </h2>
            <p className="mt-1 text-[13px] text-[#77736C]">
              Every rate quote, counter-offer, usage right, and commitment requires individual review before sending.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close approval queue"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[7px] border border-[#DED8CD] text-[#77736C] hover:text-[#292824]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {pendingThreads.length === 0 ? (
          <div className="rounded-[10px] border border-[#DED8CD] bg-[#F7F4ED] p-5 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-5 w-5 text-[#527052]" />
            <p className="text-[14px] font-medium text-[#292824]">
              All clear — zero drafts waiting for your sign-off.
            </p>
            <p className="text-[12px] text-[#77736C]">
              New commercial proposals or below-minimum offers will appear here and in your Inbox.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#DED8CD]">
            {pendingThreads.map((t) => {
              const apr = latestApprovalByThread.get(t.id);
              const isExpired = Boolean(
                apr &&
                  (apr.status === "expired" ||
                    apr.status === "superseded" ||
                    apr.status === "rejected" ||
                    apr.status === "failed" ||
                    Date.parse(apr.expiresAt) <= Date.now())
              );
              const statusLabel =
                apr?.status === "superseded"
                  ? "Superseded — redraft needed"
                  : apr?.status === "failed"
                    ? "Send failed — review draft"
                    : "Expired — redraft needed";
              return (
                <div key={t.id} className="py-4 first:pt-1 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[15px] font-medium text-[#292824]">
                          {t.brandName || t.senderName}
                        </h3>
                        <span className="text-[12px] text-[#77736C]">
                          {t.senderHandle}
                        </span>
                        {t.suitability && (
                          <span className="rounded-[5px] border border-[#DED8CD] bg-[#F7F4ED] px-2 py-0.5 text-[11px] font-medium text-[#292824]">
                            {t.suitability.label}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[13px] text-[#77736C] line-clamp-2">
                        {t.lastMessagePreview}
                      </p>
                    </div>
                    <div className="text-right text-[12px]">
                      {isExpired ? (
                        <span className="inline-flex items-center gap-1 rounded-[5px] border border-[#E5C8C9] bg-[#F7E8E8] px-2 py-0.5 text-[11px] font-medium text-[#822C2F]">
                          <AlertTriangle className="h-3 w-3" />
                          {statusLabel}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-[5px] border border-[#D8BEC3] bg-[#EADADD] px-2 py-0.5 text-[11px] font-medium text-[#6B303A]">
                          <Clock className="h-3 w-3" />
                          Pending approval
                        </span>
                      )}
                      <p className="mt-1 text-[#77736C]">
                        {formatRelativeTime(t.updatedAt)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-[8px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-[12px] sm:grid-cols-3">
                    <div>
                      <span className="text-[#77736C]">Brand offer</span>
                      <p className="mt-0.5 font-medium text-[#292824]">
                        {formatMoney(t.proposedBudget, t.currency)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#77736C]">Suggested quote</span>
                      <p className="mt-0.5 font-medium text-[#843C48]">
                        {formatMoney(t.quotedTotal, t.currency)}
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <span className="text-[#77736C]">Deliverables</span>
                      <p className="mt-0.5 truncate font-medium text-[#292824]">
                        {t.deliverables.length ? t.deliverables.join(", ") : "Qualifying scope"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StudioButton
                      onClick={() => {
                        onClose();
                        onOpenInboxThread(t.id);
                      }}
                    >
                      {isExpired ? "Open Inbox to redraft" : "Review & edit draft"}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </StudioButton>
                    <StudioButton
                      variant="danger"
                      disabled={busyId === t.id}
                      onClick={async () => {
                        setBusyId(t.id);
                        try {
                          await onDeclineThread(t.id);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      {busyId === t.id ? "Declining..." : "Decline offer"}
                    </StudioButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(attentionDeliveries.length > 0 || expiredApprovals.length > 0) && (
          <div className="border-t border-[#DED8CD] pt-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#73521D]">
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Delivery &amp; expiration log</span>
            </div>
            <div className="space-y-2">
              {attentionDeliveries.slice(0, 4).map((d) => {
                const th = threadById.get(d.threadId);
                return (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-3 rounded-[7px] border border-[#E4D5BC] bg-[#F5EEE2] px-3 py-2 text-[12px]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#292824]">
                        {th?.brandName || th?.senderName || d.threadId} ·{" "}
                        {d.status.replace(/_/g, " ")}
                      </p>
                      <p className="truncate text-[#73521D]">
                        {d.errorMessage || "Verification needed before retrying."}
                      </p>
                    </div>
                    {th && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenInboxThread(th.id);
                        }}
                        className="shrink-0 font-medium text-[#843C48] hover:underline"
                      >
                        Open
                      </button>
                    )}
                  </div>
                );
              })}
              {expiredApprovals.map((a) => {
                const th = threadById.get(a.threadId);
                return (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-[12px]"
                  >
                    <p className="text-[#77736C]">
                      Expired approval for{" "}
                      <span className="font-medium text-[#292824]">
                        {th?.brandName || th?.senderName || a.threadId}
                      </span>{" "}
                      ({formatRelativeTime(a.expiresAt)})
                    </p>
                    {th && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenInboxThread(th.id);
                        }}
                        className="shrink-0 font-medium text-[#843C48] hover:underline"
                      >
                        Redraft
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
