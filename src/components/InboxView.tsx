"use client";

import { useEffect, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  FileText,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  CreatorProfile,
  RateCardItem,
  Thread,
  ThreadWithMessages,
} from "@/lib/types";
import {
  INTENT_LABELS,
  STAGE_META,
  formatMoney,
  formatRelativeTime,
} from "./shared";
import { EditorialPageHeader, SectionLabel, StudioButton } from "./ui";

interface InboxViewProps {
  threads: Thread[];
  selectedThread: ThreadWithMessages | null;
  profile: CreatorProfile;
  rateCard: RateCardItem[];
  onSelectThread: (threadId: string) => void;
  onOpenDeal: (threadId: string) => void;
  onOpenNewInquiry?: () => void;
  onOpenBriefImport?: () => void;
  onOpenApprovalCentre?: () => void;
  onRefresh: (keepThreadId?: string) => Promise<void>;
}

type InboxFilter = "all" | "review" | "negotiations" | "paused" | "archived";

export function InboxView({
  threads,
  selectedThread,
  profile,
  onSelectThread,
  onOpenDeal,
  onOpenNewInquiry,
  onOpenBriefImport,
  onOpenApprovalCentre,
  onRefresh,
}: InboxViewProps) {
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [search, setSearch] = useState("");
  const [showDetails, setShowDetails] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<"list" | "chat">("list");
  const [draftEdit, setDraftEdit] = useState("");
  const [isEditingDraft, setIsEditingDraft] = useState(false);
  const [guidance, setGuidance] = useState("");
  const [manualText, setManualText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [visibleThreads, setVisibleThreads] = useState(25);

  const pendingDraft = selectedThread?.messages.find(
    (m) => m.status === "pending_approval"
  );
  const activeApproval = selectedThread?.activeApproval ?? null;
  const latestApproval = selectedThread?.latestApproval ?? null;
  const approvalUnavailableReason =
    pendingDraft && !activeApproval && latestApproval
      ? latestApproval.status === "expired"
        ? "This approval expired — click Redraft to create a fresh approval before sending."
        : latestApproval.status === "superseded" || latestApproval.status === "rejected"
          ? `Previous approval was ${latestApproval.status} — click Redraft to prepare a fresh reply.`
          : latestApproval.status === "failed"
            ? "Previous send failed — review and Redraft before trying again."
            : null
      : activeApproval && Date.parse(activeApproval.expiresAt) <= Date.now()
        ? "This approval expired — click Redraft to create a fresh approval before sending."
        : null;

  useEffect(() => {
    setDraftEdit(pendingDraft?.body ?? "");
    setIsEditingDraft(false);
    setConfirmSendOpen(false);
    setGuidance("");
    setFeedback(null);
  }, [pendingDraft?.id, pendingDraft?.body, selectedThread?.id]);

  const filteredThreads = threads.filter((t) => {
    if (filter === "archived") {
      if (!t.archived) return false;
    } else if (t.archived) {
      return false;
    }
    if (filter === "review" && !t.requiresApproval) return false;
    if (
      filter === "negotiations" &&
      t.stage !== "quoted" &&
      t.stage !== "negotiating"
    ) {
      return false;
    }
    if (filter === "paused" && !t.aiPaused) return false;

    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        t.senderName.toLowerCase().includes(q) ||
        t.senderHandle.toLowerCase().includes(q) ||
        (t.brandName ?? "").toLowerCase().includes(q) ||
        t.lastMessagePreview.toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function handleAction(
    action:
      | "approve"
      | "regenerate"
      | "manual_reply"
      | "reject_draft"
      | "decline"
      | "toggle_pause"
      | "archive",
    extra?: {
      sendPoliteDecline?: boolean;
      aiPaused?: boolean;
      archived?: boolean;
    }
  ) {
    if (!selectedThread) return;
    setBusy(action);
    setFeedback(null);
    try {
      const res = await fetch(`/api/threads/${selectedThread.id}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          messageId: pendingDraft?.id,
          editedBody: draftEdit,
          creatorGuidance: guidance,
          body: manualText,
          ...extra,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not complete that action.");
      }
      if (action === "manual_reply") setManualText("");
      if (action === "regenerate") setGuidance("");
      if (data.deliveryWarning) {
        setFeedback(data.deliveryWarning);
      } else if (action === "approve") {
        setFeedback("Response approved and sent.");
      } else if (action === "decline") {
        setFeedback("Collaboration marked as declined.");
      }
      await onRefresh(selectedThread.id);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Could not complete that action."
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <EditorialPageHeader
        eyebrow="Conversation studio"
        title="Inbox"
        subtitle="Read brand correspondence in context, inspect your rate-card alignment, and sign off before any commercial reply is sent."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {onOpenApprovalCentre && (
              <StudioButton variant="secondary" onClick={onOpenApprovalCentre}>
                <ShieldCheck className="h-4 w-4 text-[#843C48]" />
                Approval queue
              </StudioButton>
            )}
            {onOpenNewInquiry && (
              <StudioButton variant="secondary" onClick={onOpenNewInquiry}>
                <Plus className="h-4 w-4" />
                New inquiry
              </StudioButton>
            )}
            {onOpenBriefImport && (
              <StudioButton variant="secondary" onClick={onOpenBriefImport}>
                <FileText className="h-4 w-4" />
                Import brief
              </StudioButton>
            )}
            {selectedThread && (
              <div className="hidden xl:block">
                <StudioButton
                  variant="secondary"
                  onClick={() => setShowDetails((v) => !v)}
                >
                  {showDetails ? (
                    <>
                      <PanelRightClose className="h-4 w-4" />
                      Hide commercial brief
                    </>
                  ) : (
                    <>
                      <PanelRightOpen className="h-4 w-4" />
                      Show commercial brief
                    </>
                  )}
                </StudioButton>
              </div>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Conversation Index */}
        <section
          className={`flex flex-col rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] lg:col-span-4 xl:col-span-3 lg:max-h-[760px] ${
            mobilePane === "chat" ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="border-b border-[#DED8CD] p-3.5 space-y-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by brand or handle..."
              aria-label="Search conversations"
              className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-[13px] text-[#292824] placeholder:text-[#77736C]"
            />
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "review", label: "Needs review" },
                  { id: "negotiations", label: "Negotiations" },
                  { id: "paused", label: "Paused" },
                  { id: "archived", label: "Archived" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                    filter === tab.id
                      ? "bg-[#EADADD] text-[#6B303A]"
                      : "text-[#77736C] hover:bg-[#EAE4D8]/60 hover:text-[#292824]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#DED8CD]">
            {filteredThreads.length === 0 ? (
              <div className="p-6 text-center text-[13px] text-[#77736C]">
                No conversations match this filter.
              </div>
            ) : (
              <>
                {filteredThreads.slice(0, visibleThreads).map((t) => {
                const active = selectedThread?.id === t.id;
                const stage = STAGE_META[t.stage];
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onSelectThread(t.id);
                      setMobilePane("chat");
                    }}
                    className={`w-full p-4 text-left transition-colors duration-150 ${
                      active ? "bg-[#EADADD]/45" : "hover:bg-[#F7F4ED]/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {t.requiresApproval && (
                            <span
                              title="Needs your approval"
                              className="h-2 w-2 shrink-0 rounded-full bg-[#843C48]"
                            />
                          )}
                          <span className="truncate text-[14px] font-semibold text-[#292824]">
                            {t.brandName || t.senderName}
                          </span>
                        </div>
                        <p className="truncate text-[12px] text-[#77736C]">
                          {t.senderHandle}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] text-[#77736C]">
                        {formatRelativeTime(t.updatedAt)}
                      </span>
                    </div>

                    <p className="mt-2 line-clamp-2 text-[13px] leading-snug text-[#77736C]">
                      {t.lastMessagePreview}
                    </p>

                    <div className="mt-2.5 flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#292824]">
                        {stage.label}
                        {t.aiPaused ? " · Paused" : ""}
                        {t.isDemo ? " · Demo" : ""}
                      </span>
                      {t.quotedTotal ? (
                        <span className="font-medium text-[#843C48]">
                          {formatMoney(t.quotedTotal, t.currency)}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })
                }
                {filteredThreads.length > visibleThreads && (
                  <div className="p-3 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleThreads((c) => c + 25)}
                      className="rounded-[6px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-1.5 text-[12px] font-medium text-[#292824] hover:bg-[#EAE4D8]"
                    >
                      Load more ({filteredThreads.length - visibleThreads} remaining)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Spacious Conversation Reading Canvas */}
        <section
          className={`flex flex-col rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] ${
            showDetails
              ? "lg:col-span-8 xl:col-span-6"
              : "lg:col-span-8 xl:col-span-9"
          } ${
            mobilePane === "list" ? "hidden lg:flex" : "flex"
          }`}
        >
          {!selectedThread ? (
            <div className="flex flex-1 items-center justify-center p-8 text-[14px] text-[#77736C]">
              Select a conversation to read the correspondence.
            </div>
          ) : (
            <>
              {/* Conversation Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DED8CD] px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Back to conversation list"
                    onClick={() => setMobilePane("list")}
                    className="inline-flex min-h-[38px] items-center rounded-[7px] border border-[#DED8CD] px-2.5 text-xs text-[#292824] lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div>
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="font-editorial text-[21px] text-[#292824]">
                        {selectedThread.brandName || selectedThread.senderName}
                      </h2>
                      <span className="text-[12px] text-[#77736C]">
                        {selectedThread.senderHandle}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#77736C]">
                      {INTENT_LABELS[selectedThread.intent]} ·{" "}
                      {selectedThread.aiPaused
                        ? "Assistant paused"
                        : "Assistant active"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(true)}
                    className="inline-flex min-h-[36px] items-center rounded-[7px] border border-[#DED8CD] px-2.5 text-[12px] font-medium text-[#292824] xl:hidden"
                  >
                    Details
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      handleAction("toggle_pause", {
                        aiPaused: !selectedThread.aiPaused,
                      })
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-3 py-1.5 text-[12px] font-medium text-[#292824] hover:bg-[#EAE4D8]/60"
                  >
                    {selectedThread.aiPaused ? (
                      <>
                        <Play className="h-3.5 w-3.5 text-[#527052]" />
                        Resume assistant
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5 text-[#77736C]" />
                        Pause assistant
                      </>
                    )}
                  </button>

                  {selectedThread.stage !== "declined" &&
                    selectedThread.stage !== "agreed" && (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() =>
                          handleAction("decline", { sendPoliteDecline: true })
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-3 py-1.5 text-[12px] font-medium text-[#822C2F] hover:bg-[#efe0e0]"
                      >
                        <X className="h-3.5 w-3.5" />
                        Decline opportunity
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => onOpenDeal(selectedThread.id)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-[7px] border border-[#DED8CD] px-3 py-1.5 text-[12px] font-medium text-[#292824] hover:bg-[#EAE4D8]/60"
                  >
                    Dossier
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      handleAction("archive", {
                        archived: !selectedThread.archived,
                      })
                    }
                    title={selectedThread.archived ? "Unarchive" : "Archive"}
                    className="inline-flex min-h-[36px] items-center rounded-[7px] border border-[#DED8CD] px-2.5 text-[#77736C] hover:text-[#292824]"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Editorial Correspondence Stream (no oversized colorful chat bubbles) */}
              <div className="min-h-[180px] max-h-[380px] overflow-y-auto divide-y divide-[#DED8CD]/70 px-5 py-2">
                {selectedThread.messages
                  .filter((m) => m.status !== "rejected")
                  .map((m) => {
                    const isBrand = m.sender === "brand";
                    const isPending = m.status === "pending_approval";
                    const roleLabel = isBrand
                      ? selectedThread.senderName
                      : m.sender === "ai_auto"
                        ? "Assistant · Sent automatically"
                        : m.sender === "ai_approved"
                          ? isPending
                            ? "Assistant Draft · Pending your approval"
                            : "Assistant · Approved by you"
                          : "You · Manual reply";

                    const accentBorder = isBrand
                      ? "border-l-2 border-[#DED8CD]"
                      : isPending
                        ? "border-l-2 border-[#843C48] bg-[#EADADD]/25"
                        : m.sender === "ai_auto"
                          ? "border-l-2 border-[#727D64] bg-[#F7F4ED]/70"
                          : "border-l-2 border-[#527052] bg-[#F7F4ED]/70";

                    return (
                      <article
                        key={m.id}
                        className={`my-3 pl-4 pr-3 py-2.5 rounded-r-[8px] ${accentBorder}`}
                      >
                        <div className="flex items-baseline justify-between gap-2 text-[12px]">
                          <span className="font-medium text-[#292824]">
                            {roleLabel}
                          </span>
                          <span className="text-[#77736C]">
                            {formatRelativeTime(m.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-[14px] leading-relaxed text-[#292824]">
                          {m.body}
                        </p>
                      </article>
                    );
                  })}
              </div>

              {/* Footer: "Your next move." Review Panel OR Manual Reply */}
              <div className="border-t border-[#DED8CD] bg-[#F7F4ED]/80 p-4 space-y-3">
                {feedback && (
                  <div className="rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-3 py-2 text-xs text-[#292824]">
                    {feedback}
                  </div>
                )}

                {pendingDraft ? (
                  <div className="rounded-[10px] border border-[#D8BEC3] bg-[#FFFDF9] p-4 space-y-3.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#DED8CD] pb-2.5">
                      <div>
                        <SectionLabel>Commercial review</SectionLabel>
                        <h3 className="mt-0.5 font-editorial text-[20px] text-[#292824]">
                          Your next move.
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(draftEdit);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1500);
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-[6px] border border-[#DED8CD] px-2.5 text-xs text-[#77736C] hover:text-[#292824]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copied ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingDraft((v) => !v)}
                          className="min-h-[34px] rounded-[6px] border border-[#DED8CD] px-2.5 text-xs font-medium text-[#292824] hover:bg-[#EAE4D8]/60"
                        >
                          {isEditingDraft ? "Done editing" : "Edit response"}
                        </button>
                      </div>
                    </div>

                    {/* Offer vs Quotation vs Private Floor */}
                    <div className="grid grid-cols-3 gap-3 border-b border-[#DED8CD] pb-3 text-xs">
                      <div>
                        <p className="text-[#77736C]">Brand offer</p>
                        <p className="mt-0.5 font-editorial text-[18px] text-[#292824]">
                          {formatMoney(
                            selectedThread.proposedBudget,
                            selectedThread.currency
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#77736C]">Suggested quotation</p>
                        <p className="mt-0.5 font-editorial text-[18px] text-[#843C48]">
                          {formatMoney(
                            selectedThread.quotedTotal,
                            selectedThread.currency
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#73521D]">
                          Private minimum (only you)
                        </p>
                        <p className="mt-0.5 font-editorial text-[18px] text-[#73521D]">
                          {formatMoney(
                            selectedThread.floorTotal,
                            selectedThread.currency
                          )}
                        </p>
                      </div>
                    </div>

                    {approvalUnavailableReason && (
                      <div
                        role="alert"
                        className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-3 py-2 text-[12px] font-medium text-[#822C2F]"
                      >
                        {approvalUnavailableReason}
                      </div>
                    )}

                    {pendingDraft.strategyNotes && (
                      <p className="text-[13px] leading-relaxed text-[#73521D] bg-[#F5EEE2] border border-[#E4D5BC] rounded-[7px] px-3 py-2">
                        {pendingDraft.strategyNotes}
                      </p>
                    )}

                    {selectedThread.pricingSnapshot?.lineItems &&
                      selectedThread.pricingSnapshot.lineItems.length > 0 && (
                        <details className="rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED]/60 px-3 py-2 text-[12px]">
                          <summary className="cursor-pointer font-medium text-[#292824]">
                            Itemized rate calculation ({selectedThread.pricingSnapshot.lineItems.length} items)
                          </summary>
                          <ul className="mt-2 space-y-1 border-t border-[#DED8CD] pt-2 text-[#77736C]">
                            {selectedThread.pricingSnapshot.lineItems.map((line, i) => (
                              <li key={i} className="flex justify-between gap-2">
                                <span>
                                  {line.quantity > 1 ? `${line.quantity}x ` : ""}
                                  {line.label}
                                </span>
                                <span className="font-medium text-[#292824] tabular-nums">
                                  {formatMoney(
                                    line.targetAmount,
                                    selectedThread.pricingSnapshot?.currency ??
                                      selectedThread.currency
                                  )}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}

                    {isEditingDraft ? (
                      <textarea
                        rows={4}
                        value={draftEdit}
                        onChange={(e) => setDraftEdit(e.target.value)}
                        className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-[14px] text-[#292824]"
                      />
                    ) : (
                      <div className="rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED]/70 p-3.5 text-[14px] leading-relaxed text-[#292824]">
                        {draftEdit}
                      </div>
                    )}

                    <div className="space-y-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={guidance}
                          onChange={(e) => setGuidance(e.target.value)}
                          placeholder="Adjust draft (e.g. Offer organic-only scope or adjust quotation)"
                          className="min-w-0 flex-1 rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-3 py-2 text-[13px] text-[#292824] placeholder:text-[#77736C]"
                        />
                        <StudioButton
                          variant="secondary"
                          onClick={() => handleAction("regenerate")}
                          disabled={busy !== null}
                          className="shrink-0 whitespace-nowrap"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              busy === "regenerate" ? "animate-spin" : ""
                            }`}
                          />
                          Redraft
                        </StudioButton>
                      </div>
                      <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#DED8CD] bg-[#FFFDF9]/95 p-2 backdrop-blur-sm sm:static sm:border-0 sm:bg-transparent sm:p-0">
                        <StudioButton
                          variant="danger"
                          onClick={() => handleAction("reject_draft")}
                          disabled={busy !== null}
                          className="min-h-[44px]"
                        >
                          Reject draft
                        </StudioButton>
                        {!approvalUnavailableReason && (
                          <StudioButton
                            onClick={() => setConfirmSendOpen(true)}
                            disabled={busy !== null || !draftEdit.trim()}
                            className="w-full sm:w-auto shrink-0 whitespace-nowrap min-h-[44px]"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {busy === "approve" ? "Sending..." : "Approve & Send"}
                          </StudioButton>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={manualText}
                      onChange={(e) => setManualText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && manualText.trim()) {
                          handleAction("manual_reply");
                        }
                      }}
                      placeholder="Write a personal response..."
                      className="flex-1 rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-3.5 py-2.5 text-[14px] text-[#292824] placeholder:text-[#77736C]"
                    />
                    <StudioButton
                      onClick={() => handleAction("manual_reply")}
                      disabled={busy !== null || !manualText.trim()}
                    >
                      <Send className="h-4 w-4" />
                      Send
                    </StudioButton>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* Contextual Commercial Details Panel (Progressive Disclosure) */}
        {showDetails && selectedThread && (
          <aside className="hidden xl:block rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5 space-y-4 xl:col-span-3 xl:max-h-[760px] xl:overflow-y-auto">
            <CommercialDetailsBody
              thread={selectedThread}
              profile={profile}
              onOpenDeal={() => onOpenDeal(selectedThread.id)}
            />
          </aside>
        )}
      </div>

      {/* Explicit Send Confirmation Dialog */}
      {confirmSendOpen && selectedThread && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm commercial response"
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#292824]/45 sm:items-center sm:p-4"
          onClick={() => setConfirmSendOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-[14px] border border-[#DED8CD] bg-[#FFFDF9] p-5 sm:rounded-[12px] sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-[#DED8CD] pb-3">
              <SectionLabel>Final confirmation</SectionLabel>
              <h3 className="mt-1 font-editorial text-[22px] text-[#292824]">
                Confirm message before sending
              </h3>
              <p className="mt-1 text-[12px] text-[#77736C]">
                Recipient: {selectedThread.brandName || selectedThread.senderName} ({selectedThread.senderHandle}) ·{" "}
                {selectedThread.source === "instagram" && !selectedThread.isDemo
                  ? "Instagram DM"
                  : "Demo Sandbox (simulated locally)"}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-[8px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-[12px]">
              <div>
                <span className="text-[#77736C]">Brand offer</span>
                <p className="font-medium text-[#292824]">
                  {formatMoney(selectedThread.proposedBudget, selectedThread.currency)}
                </p>
              </div>
              <div>
                <span className="text-[#77736C]">Your target quotation</span>
                <p className="font-medium text-[#843C48]">
                  {formatMoney(selectedThread.quotedTotal, selectedThread.currency)}
                </p>
              </div>
              <div className="col-span-2">
                <span className="text-[#77736C]">Scope &amp; Terms</span>
                <p className="font-medium text-[#292824]">
                  {selectedThread.deliverables.join(", ") || "Pending qualification"}
                  {selectedThread.usageRightsRequested ? ` · ${selectedThread.usageRightsRequested}` : ""}
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <SectionLabel>Exact outgoing message</SectionLabel>
              <div className="max-h-40 overflow-y-auto rounded-[8px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-[13px] leading-relaxed text-[#292824]">
                {draftEdit}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <StudioButton
                variant="secondary"
                onClick={() => setConfirmSendOpen(false)}
                className="min-h-[44px]"
              >
                Cancel
              </StudioButton>
              <StudioButton
                disabled={busy !== null}
                onClick={async () => {
                  setConfirmSendOpen(false);
                  await handleAction("approve");
                }}
                className="min-h-[44px]"
              >
                <Check className="h-3.5 w-3.5" />
                Confirm &amp; Send
              </StudioButton>
            </div>
          </div>
        </div>
      )}

      {/* Responsive Commercial Details Drawer (< xl) */}
      {mobileDrawerOpen && selectedThread && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex flex-col justify-end bg-[#292824]/35 xl:hidden"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="max-h-[80vh] overflow-y-auto rounded-t-[14px] border-t border-[#DED8CD] bg-[#FFFDF9] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#DED8CD] pb-2">
              <SectionLabel>Commercial details</SectionLabel>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="text-xs font-medium text-[#843C48]"
              >
                Close
              </button>
            </div>
            <CommercialDetailsBody
              thread={selectedThread}
              profile={profile}
              onOpenDeal={() => {
                setMobileDrawerOpen(false);
                onOpenDeal(selectedThread.id);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function CommercialDetailsBody({
  thread,
  profile,
  onOpenDeal,
}: {
  thread: ThreadWithMessages;
  profile: CreatorProfile;
  onOpenDeal: () => void;
}) {
  const stage = STAGE_META[thread.stage];
  return (
    <div className="space-y-4 text-[13px]">
      <div className="flex items-center justify-between border-b border-[#DED8CD] pb-3">
        <SectionLabel>Commercial brief</SectionLabel>
        <span
          className={`rounded-[6px] border px-2 py-0.5 text-[11px] font-medium ${stage.badgeClass}`}
        >
          {stage.label}
        </span>
      </div>

      <div>
        <p className="text-[12px] text-[#77736C]">Requested deliverables</p>
        {thread.deliverables.length > 0 ? (
          <ul className="mt-1.5 space-y-1 text-[#292824]">
            {thread.deliverables.map((d) => (
              <li
                key={d}
                className="border-l-2 border-[#DED8CD] pl-2.5 text-[13px]"
              >
                {d}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[#77736C]">Pending qualification</p>
        )}
      </div>

      <div className="border-t border-[#DED8CD] pt-3">
        <p className="text-[12px] text-[#77736C]">Usage rights</p>
        <p className="mt-0.5 font-medium text-[#292824]">
          {thread.usageRightsRequested || "Not specified"}
        </p>
      </div>

      <div className="border-t border-[#DED8CD] pt-3">
        <p className="text-[12px] text-[#77736C]">Exclusivity</p>
        <p className="mt-0.5 font-medium text-[#292824]">
          {thread.exclusivityRequested || "None"}
        </p>
      </div>

      <div className="border-t border-[#DED8CD] pt-3">
        <p className="text-[12px] text-[#77736C]">Timeline</p>
        <p className="mt-0.5 font-medium text-[#292824]">
          {thread.timeline || "Not specified"}
        </p>
      </div>

      <details className="border-t border-[#DED8CD] pt-3">
        <summary className="cursor-pointer text-[12px] font-medium text-[#77736C] hover:text-[#292824]">
          Additional commercial terms
        </summary>
        <div className="mt-2.5 space-y-2 text-[12px]">
          <p className="text-[#77736C]">
            Payment terms:{" "}
            <span className="text-[#292824]">
              {thread.paymentTerms || profile.paymentTerms}
            </span>
          </p>
          {thread.contactEmail && (
            <p className="text-[#77736C]">
              Contact:{" "}
              <span className="text-[#292824]">{thread.contactEmail}</span>
            </p>
          )}
        </div>
      </details>

      {thread.suitability && (
        <div className="rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-[12px] space-y-1">
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#77736C]">
            Opportunity suitability
          </p>
          <p className="font-medium text-[#292824]">
            {thread.suitability.label}
          </p>
          {thread.suitability.reasons.length > 0 && (
            <p className="text-[#77736C] leading-snug">
              {thread.suitability.reasons[0]}
            </p>
          )}
        </div>
      )}

      {thread.latestDelivery &&
        (thread.latestDelivery.status === "delivery_uncertain" ||
          thread.latestDelivery.status === "failed") && (
          <div className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] p-3 text-[12px] text-[#822C2F]">
            <p className="font-medium">
              Delivery {thread.latestDelivery.status.replace(/_/g, " ")}
            </p>
            <p className="mt-0.5 leading-snug">
              {thread.latestDelivery.errorMessage ||
                "Verify your Instagram inbox before resending."}
            </p>
          </div>
        )}

      {thread.missingRequirements.length > 0 && (
        <div className="rounded-[7px] border border-[#E4D5BC] bg-[#F5EEE2] p-3 text-[12px]">
          <p className="font-medium text-[#73521D]">Missing requirements</p>
          <p className="mt-1 text-[#292824]">
            {thread.missingRequirements.join(", ")}
          </p>
        </div>
      )}

      <StudioButton variant="secondary" onClick={onOpenDeal} className="w-full">
        Open collaboration dossier
      </StudioButton>
    </div>
  );
}
