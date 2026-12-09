"use client";

import { useEffect, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RefreshCw,
  Send,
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

interface InboxViewProps {
  threads: Thread[];
  selectedThread: ThreadWithMessages | null;
  profile: CreatorProfile;
  rateCard: RateCardItem[];
  onSelectThread: (threadId: string) => void;
  onOpenDeal: (threadId: string) => void;
  onRefresh: (keepThreadId?: string) => Promise<void>;
}

type InboxFilter = "all" | "review" | "negotiations" | "paused" | "archived";

export function InboxView({
  threads,
  selectedThread,
  profile,
  onSelectThread,
  onOpenDeal,
  onRefresh,
}: InboxViewProps) {
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [search, setSearch] = useState("");
  const [showDetails, setShowDetails] = useState(true);
  const [mobilePane, setMobilePane] = useState<"list" | "chat">("list");
  const [draftEdit, setDraftEdit] = useState("");
  const [isEditingDraft, setIsEditingDraft] = useState(false);
  const [guidance, setGuidance] = useState("");
  const [manualText, setManualText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const pendingDraft = selectedThread?.messages.find(
    (m) => m.status === "pending_approval"
  );

  useEffect(() => {
    setDraftEdit(pendingDraft?.body ?? "");
    setIsEditingDraft(false);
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
        setFeedback("Reply approved and recorded.");
      } else if (action === "decline") {
        setFeedback("Collaboration declined.");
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-[#202522]">
            Inbox
          </h1>
          <p className="text-sm text-[#68716B]">
            Review brand conversations, check pricing recommendations, and
            approve outgoing replies.
          </p>
        </div>
        {selectedThread && (
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="hidden min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE] lg:inline-flex"
          >
            {showDetails ? (
              <>
                <PanelRightClose className="h-4 w-4" />
                Hide details
              </>
            ) : (
              <>
                <PanelRightOpen className="h-4 w-4" />
                Show details
              </>
            )}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Conversation List */}
        <section
          className={`flex flex-col rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] lg:col-span-4 xl:col-span-3 lg:h-[calc(100vh-13.5rem)] ${
            mobilePane === "chat" ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="border-b border-[#E2E6E1] p-3 space-y-2.5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand, handle, or message..."
              aria-label="Search conversations"
              className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522] placeholder:text-[#68716B]"
            />
            <div className="flex flex-wrap gap-1.5">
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
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    filter === tab.id
                      ? "bg-[#E7EDE8] text-[#365B4D] border border-[#CDD9CF]"
                      : "bg-[#FAFAF7] text-[#68716B] border border-[#E2E6E1] hover:text-[#202522]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#E2E6E1]">
            {filteredThreads.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#68716B]">
                No conversations match this filter.
              </div>
            ) : (
              filteredThreads.map((t) => {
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
                    className={`w-full p-3.5 text-left transition-colors ${
                      active ? "bg-[#E7EDE8]/70" : "hover:bg-[#FAFAF7]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {t.requiresApproval && (
                            <span
                              title="Needs your approval"
                              className="h-2 w-2 shrink-0 rounded-full bg-[#B18A48]"
                            />
                          )}
                          <span className="truncate text-[14px] font-semibold text-[#202522]">
                            {t.brandName || t.senderName}
                          </span>
                        </div>
                        <p className="truncate text-xs text-[#68716B]">
                          {t.senderHandle}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-[#68716B]">
                        {formatRelativeTime(t.updatedAt)}
                      </span>
                    </div>

                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#68716B]">
                      {t.lastMessagePreview}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${stage.badgeClass}`}
                      >
                        {stage.label}
                      </span>
                      {t.aiPaused && (
                        <span className="rounded-md border border-[#D5E1EA] bg-[#ECF1F5] px-2 py-0.5 text-[11px] font-medium text-[#355166]">
                          Paused
                        </span>
                      )}
                      {t.quotedTotal ? (
                        <span className="rounded-md border border-[#E2E6E1] bg-[#FAFAF7] px-2 py-0.5 text-[11px] font-medium text-[#202522]">
                          Quote {formatMoney(t.quotedTotal, t.currency)}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Conversation View */}
        <section
          className={`flex flex-col rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] ${
            showDetails
              ? "lg:col-span-5 xl:col-span-6"
              : "lg:col-span-8 xl:col-span-9"
          } lg:h-[calc(100vh-13.5rem)] ${
            mobilePane === "list" ? "hidden lg:flex" : "flex"
          }`}
        >
          {!selectedThread ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-[#68716B]">
              Select a conversation to view messages and review drafts.
            </div>
          ) : (
            <>
              {/* Header with contextual actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6E1] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobilePane("list")}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-[#E2E6E1] px-2.5 text-xs font-medium text-[#202522] lg:hidden"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[16px] font-semibold text-[#202522]">
                        {selectedThread.brandName || selectedThread.senderName}
                      </h2>
                      <span className="text-xs text-[#68716B]">
                        {selectedThread.senderHandle}
                      </span>
                    </div>
                    <p className="text-xs text-[#68716B]">
                      {INTENT_LABELS[selectedThread.intent]} ·{" "}
                      {selectedThread.aiPaused
                        ? "Assistant paused (manual mode)"
                        : "Assistant active"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      handleAction("toggle_pause", {
                        aiPaused: !selectedThread.aiPaused,
                      })
                    }
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
                  >
                    {selectedThread.aiPaused ? (
                      <>
                        <Play className="h-3.5 w-3.5 text-[#365B4D]" />
                        Resume Assistant
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5 text-[#68716B]" />
                        Pause Assistant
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
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#EBD2D2] bg-[#F9ECEC] px-3 py-1.5 text-xs font-medium text-[#8C3B3B] hover:bg-[#f4dfdf]"
                      >
                        <X className="h-3.5 w-3.5" />
                        Decline Collaboration
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={() => onOpenDeal(selectedThread.id)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-1.5 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
                  >
                    View Deal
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
                    title={
                      selectedThread.archived ? "Unarchive" : "Archive conversation"
                    }
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-[#E2E6E1] px-2.5 text-xs text-[#68716B] hover:bg-[#FAFAF7] hover:text-[#202522]"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Message Transcript */}
              <div className="flex-1 overflow-y-auto space-y-4 p-4">
                {selectedThread.messages
                  .filter((m) => m.status !== "rejected")
                  .map((m) => {
                    const isBrand = m.sender === "brand";
                    const isPending = m.status === "pending_approval";
                    const senderLabel = isBrand
                      ? selectedThread.senderName
                      : m.sender === "ai_auto"
                        ? "Assistant (Automatic)"
                        : m.sender === "ai_approved"
                          ? isPending
                            ? "Assistant Draft (Pending Approval)"
                            : "Assistant (Creator Approved)"
                          : "You (Manual Reply)";

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${
                          isBrand ? "items-start" : "items-end"
                        }`}
                      >
                        <div className="mb-1 flex items-center gap-2 text-xs text-[#68716B]">
                          <span className="font-medium text-[#202522]">
                            {senderLabel}
                          </span>
                          <span>·</span>
                          <span>{formatRelativeTime(m.createdAt)}</span>
                        </div>
                        <div
                          className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                            isBrand
                              ? "border border-[#E2E6E1] bg-[#FAFAF7] text-[#202522]"
                              : isPending
                                ? "border border-[#EADCC2] bg-[#F7F1E5] text-[#202522]"
                                : m.sender === "ai_auto"
                                  ? "border border-[#D5E1EA] bg-[#ECF1F5] text-[#202522]"
                                  : "bg-[#E7EDE8] border border-[#CDD9CF] text-[#202522]"
                          }`}
                        >
                          {m.body}
                        </div>
                      </div>
                    );
                  })}
              </div>

              {/* Bottom: Negotiation Review Panel OR Manual Reply */}
              <div className="border-t border-[#E2E6E1] bg-[#FAFAF7] p-4 space-y-3">
                {feedback && (
                  <div className="rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-2 text-xs text-[#202522]">
                    {feedback}
                  </div>
                )}

                {pendingDraft ? (
                  <div className="rounded-xl border border-[#EADCC2] bg-[#FFFFFF] p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#202522]">
                          Negotiation review required
                        </p>
                        {pendingDraft.strategyNotes && (
                          <p className="mt-0.5 text-xs text-[#7C5D26]">
                            {pendingDraft.strategyNotes}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(draftEdit);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1500);
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2E6E1] px-2.5 text-xs text-[#68716B] hover:text-[#202522]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copied ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingDraft((v) => !v)}
                          className="min-h-[34px] rounded-lg border border-[#E2E6E1] px-2.5 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
                        >
                          {isEditingDraft ? "Done editing" : "Edit Draft"}
                        </button>
                      </div>
                    </div>

                    {/* Concise Commercial Comparison */}
                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-2.5 text-xs">
                      <div>
                        <p className="text-[#68716B]">Brand offer</p>
                        <p className="font-semibold text-[#202522]">
                          {formatMoney(
                            selectedThread.proposedBudget,
                            selectedThread.currency
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#68716B]">Target quote</p>
                        <p className="font-semibold text-[#365B4D]">
                          {formatMoney(
                            selectedThread.quotedTotal,
                            selectedThread.currency
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#68716B]">
                          Private minimum (creator only)
                        </p>
                        <p className="font-semibold text-[#7C5D26]">
                          {formatMoney(
                            selectedThread.floorTotal,
                            selectedThread.currency
                          )}
                        </p>
                      </div>
                    </div>

                    {isEditingDraft ? (
                      <textarea
                        rows={4}
                        value={draftEdit}
                        onChange={(e) => setDraftEdit(e.target.value)}
                        className="w-full rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] p-3 text-sm text-[#202522]"
                      />
                    ) : (
                      <div className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3 text-sm leading-relaxed text-[#202522]">
                        {draftEdit}
                      </div>
                    )}

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={guidance}
                        onChange={(e) => setGuidance(e.target.value)}
                        placeholder="Optional instruction (e.g. Counter at ₹35,000 without usage)"
                        className="flex-1 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-2 text-xs text-[#202522] placeholder:text-[#68716B]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAction("regenerate")}
                        disabled={busy !== null}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            busy === "regenerate" ? "animate-spin" : ""
                          }`}
                        />
                        Regenerate
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction("approve")}
                        disabled={busy !== null || !draftEdit.trim()}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#365B4D] px-4 py-2 text-xs font-medium text-white hover:bg-[#29483C] disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {busy === "approve" ? "Sending..." : "Approve and Send"}
                      </button>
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
                      placeholder="Write a manual reply..."
                      className="flex-1 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-2.5 text-sm text-[#202522] placeholder:text-[#68716B]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAction("manual_reply")}
                      disabled={busy !== null || !manualText.trim()}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#365B4D] px-4 py-2 text-sm font-medium text-white hover:bg-[#29483C] disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      Send
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* Collapsible Deal Details Panel */}
        {showDetails && selectedThread && (
          <aside className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4 space-y-4 lg:col-span-3 lg:h-[calc(100vh-13.5rem)] lg:overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E2E6E1] pb-2.5">
              <h3 className="text-[14px] font-semibold text-[#202522]">
                Collaboration details
              </h3>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${STAGE_META[selectedThread.stage].badgeClass}`}
              >
                {STAGE_META[selectedThread.stage].label}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <p className="text-[#68716B]">Requested deliverables</p>
                {selectedThread.deliverables.length > 0 ? (
                  <ul className="mt-1 space-y-1 text-[#202522]">
                    {selectedThread.deliverables.map((d) => (
                      <li key={d} className="rounded-md bg-[#FAFAF7] border border-[#E2E6E1] px-2.5 py-1">
                        {d}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-[#68716B]">Not specified yet</p>
                )}
              </div>

              <DetailRow
                label="Usage rights"
                value={selectedThread.usageRightsRequested || "Not specified"}
              />
              <DetailRow
                label="Exclusivity"
                value={selectedThread.exclusivityRequested || "None"}
              />
              <DetailRow
                label="Timeline"
                value={selectedThread.timeline || "Not specified"}
              />
              <DetailRow
                label="Payment terms"
                value={selectedThread.paymentTerms || profile.paymentTerms}
              />

              {selectedThread.missingRequirements.length > 0 && (
                <div className="rounded-lg border border-[#EADCC2] bg-[#F7F1E5] p-2.5">
                  <p className="font-medium text-[#7C5D26]">
                    Missing information
                  </p>
                  <p className="mt-1 text-[#202522]">
                    {selectedThread.missingRequirements.join(", ")}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => onOpenDeal(selectedThread.id)}
                className="min-h-[40px] w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
              >
                Open full collaboration view
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-t border-[#E2E6E1] pt-2">
      <p className="text-[#68716B]">{label}</p>
      <p className="mt-0.5 font-medium text-[#202522]">{value}</p>
    </div>
  );
}
