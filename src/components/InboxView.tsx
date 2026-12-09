"use client";

import { useEffect, useState } from "react";
import {
  Ban,
  Bot,
  CheckCircle2,
  Circle,
  Clock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  User,
  XCircle,
} from "lucide-react";
import type {
  CreatorProfile,
  DealStage,
  DealTask,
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
  tasks: DealTask[];
  onSelectThread: (threadId: string) => void;
  onRefresh: (keepThreadId?: string) => Promise<void>;
}

export function InboxView({
  threads,
  selectedThread,
  profile,
  rateCard,
  tasks,
  onSelectThread,
  onRefresh,
}: InboxViewProps) {
  const [filter, setFilter] = useState<"all" | "pending" | "deals">("all");
  const [search, setSearch] = useState("");
  const [draftEdit, setDraftEdit] = useState("");
  const [guidance, setGuidance] = useState("");
  const [manualText, setManualText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const pendingDraft = selectedThread?.messages.find(
    (m) => m.status === "pending_approval"
  );

  useEffect(() => {
    setDraftEdit(pendingDraft?.body ?? "");
    setGuidance("");
    setFeedback(null);
  }, [pendingDraft?.id, pendingDraft?.body, selectedThread?.id]);

  const filteredThreads = threads.filter((t) => {
    if (filter === "pending" && !t.requiresApproval) return false;
    if (
      filter === "deals" &&
      (t.intent === "fan_dm" || t.intent === "spam")
    ) {
      return false;
    }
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
      | "toggle_pause",
    extra?: { sendPoliteDecline?: boolean; aiPaused?: boolean }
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
        throw new Error(data.error || "Action failed");
      }
      if (action === "manual_reply") setManualText("");
      if (action === "regenerate") setGuidance("");
      if (data.deliveryWarning) {
        setFeedback(`Saved locally — ${data.deliveryWarning}`);
      } else if (action === "approve") {
        setFeedback("Reply approved and sent!");
      } else if (action === "decline") {
        setFeedback("Deal marked as declined.");
      }
      await onRefresh(selectedThread.id);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  async function toggleChecklistTask(task: DealTask) {
    await fetch("/api/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: task.id, completed: !task.completed }),
    });
    await onRefresh(selectedThread?.id);
  }

  async function generateThreadChecklist() {
    if (!selectedThread) return;
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "generate_checklist",
        threadId: selectedThread.id,
      }),
    });
    await onRefresh(selectedThread.id);
  }

  async function handleStageChange(nextStage: DealStage) {
    if (!selectedThread) return;
    setBusy("stage");
    try {
      await fetch(`/api/threads/${selectedThread.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: nextStage }),
      });
      await onRefresh(selectedThread.id);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Thread List */}
      <div className="flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/70 lg:col-span-3 lg:h-[calc(100vh-12rem)]">
        <div className="border-b border-zinc-800 p-3 space-y-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search brand, @handle, message..."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
          />
          <div className="flex gap-1.5">
            {(
              [
                { id: "all", label: `All (${threads.length})` },
                {
                  id: "pending",
                  label: `Needs Approval (${threads.filter((t) => t.requiresApproval).length})`,
                },
                { id: "deals", label: "Deals" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition ${
                  filter === tab.id
                    ? "bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-500/40"
                    : "bg-zinc-950/60 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/70">
          {filteredThreads.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              No DM threads match this filter. Try the Simulator tab to test new brand inquiries.
            </div>
          ) : (
            filteredThreads.map((t) => {
              const active = selectedThread?.id === t.id;
              const stage = STAGE_META[t.stage];
              return (
                <button
                  key={t.id}
                  onClick={() => onSelectThread(t.id)}
                  className={`w-full text-left p-3.5 transition ${
                    active ? "bg-zinc-800/80" : "hover:bg-zinc-800/40"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {t.requiresApproval && (
                          <span
                            title="Pending Creator Approval"
                            className="h-2 w-2 shrink-0 rounded-full bg-amber-400"
                          />
                        )}
                        <span className="truncate text-sm font-semibold text-zinc-100">
                          {t.brandName || t.senderName}
                        </span>
                      </div>
                      <p className="truncate text-xs text-zinc-400">
                        {t.senderHandle}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-zinc-500">
                      {formatRelativeTime(t.updatedAt)}
                    </span>
                  </div>

                  <p className="mt-1.5 line-clamp-2 text-xs text-zinc-300">
                    {t.lastMessagePreview}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${stage.badgeClass}`}
                    >
                      {stage.label}
                    </span>
                    {t.quotedTotal ? (
                      <span className="rounded-full bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-emerald-300 border border-zinc-800">
                        Quote {formatMoney(t.quotedTotal, profile.currency)}
                      </span>
                    ) : t.proposedBudget !== null ? (
                      <span className="rounded-full bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300 border border-zinc-800">
                        Offer {formatMoney(t.proposedBudget, profile.currency)}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Center: Conversation + Hybrid Approval Composer */}
      <div className="flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/70 lg:col-span-6 lg:h-[calc(100vh-12rem)]">
        {!selectedThread ? (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-zinc-500">
            Select a thread to inspect the AI negotiation transcript.
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-zinc-100">
                    {selectedThread.brandName || selectedThread.senderName}
                  </h2>
                  <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                    {selectedThread.senderHandle}
                  </span>
                  <span className="rounded-full bg-zinc-950 border border-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                    {selectedThread.source === "instagram"
                      ? "Instagram DM"
                      : "Simulator"}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Intent: {INTENT_LABELS[selectedThread.intent]}
                  {selectedThread.contactEmail
                    ? ` · ${selectedThread.contactEmail}`
                    : ""}
                </p>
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
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    selectedThread.aiPaused
                      ? "border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                      : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800"
                  }`}
                >
                  {selectedThread.aiPaused ? (
                    <>
                      <PlayCircle className="h-3.5 w-3.5" />
                      AI Paused (Resume)
                    </>
                  ) : (
                    <>
                      <PauseCircle className="h-3.5 w-3.5" />
                      Pause AI
                    </>
                  )}
                </button>

                {selectedThread.stage !== "declined" && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() =>
                      handleAction("decline", { sendPoliteDecline: true })
                    }
                    title="Send polite pass & mark declined"
                    className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Pass
                  </button>
                )}

                {selectedThread.requiresApproval ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200">
                    <Clock className="h-3.5 w-3.5" />
                    Awaiting Your Approval
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Synced
                  </span>
                )}
              </div>
            </div>

            {/* Messages Transcript */}
            <div className="flex-1 overflow-y-auto space-y-3 p-4">
              {selectedThread.messages
                .filter((m) => m.status !== "rejected")
                .map((m) => {
                  const isBrand = m.sender === "brand";
                  const isPending = m.status === "pending_approval";
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        isBrand ? "items-start" : "items-end"
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-1.5 text-[11px] text-zinc-400">
                        {isBrand ? (
                          <>
                            <User className="h-3 w-3" />
                            <span>{selectedThread.senderName}</span>
                          </>
                        ) : m.sender === "ai_auto" ? (
                          <>
                            <Bot className="h-3 w-3 text-sky-400" />
                            <span className="text-sky-300">
                              AI Auto-Replied
                            </span>
                          </>
                        ) : m.sender === "ai_approved" ? (
                          <>
                            <Sparkles className="h-3 w-3 text-fuchsia-400" />
                            <span
                              className={
                                isPending
                                  ? "text-amber-300 font-medium"
                                  : "text-fuchsia-300"
                              }
                            >
                              {isPending
                                ? "AI Draft (Needs Approval)"
                                : "AI Approved & Sent"}
                            </span>
                          </>
                        ) : (
                          <>
                            <User className="h-3 w-3 text-emerald-400" />
                            <span className="text-emerald-300">
                              You (Creator)
                            </span>
                          </>
                        )}
                        <span className="text-zinc-600">·</span>
                        <span>{formatRelativeTime(m.createdAt)}</span>
                      </div>

                      <div
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                          isBrand
                            ? "bg-zinc-800 text-zinc-100 rounded-tl-sm"
                            : isPending
                              ? "border border-amber-500/40 bg-amber-500/10 text-amber-50 rounded-tr-sm"
                              : m.sender === "ai_auto"
                                ? "border border-sky-500/30 bg-sky-500/15 text-zinc-100 rounded-tr-sm"
                                : "bg-fuchsia-600/25 border border-fuchsia-500/30 text-zinc-100 rounded-tr-sm"
                        }`}
                      >
                        {m.body}
                      </div>

                      {m.strategyNotes && (
                        <div className="mt-1.5 max-w-[85%] rounded-xl border border-zinc-800 bg-zinc-950/80 px-3 py-2 text-[11px] text-zinc-400">
                          <span className="font-semibold text-zinc-300">
                            Private AI Strategy:{" "}
                          </span>
                          {m.strategyNotes}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>

            {/* Approval Panel OR Manual Reply Composer */}
            <div className="border-t border-zinc-800 bg-zinc-950/70 p-3.5 space-y-3">
              {feedback && (
                <div className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-200">
                  {feedback}
                </div>
              )}

              {pendingDraft ? (
                <div className="space-y-2.5 rounded-xl border border-amber-500/35 bg-amber-500/5 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-amber-200">
                          Hybrid Guardrail Triggered — Review Before Sending
                        </p>
                        {pendingDraft.approvalReason && (
                          <p className="text-[11px] text-amber-300/80">
                            {pendingDraft.approvalReason}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => handleAction("reject_draft")}
                      disabled={busy !== null}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss
                    </button>
                  </div>

                  <textarea
                    rows={4}
                    value={draftEdit}
                    onChange={(e) => setDraftEdit(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-xs text-zinc-100 leading-relaxed focus:border-fuchsia-500 focus:outline-none"
                  />

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={guidance}
                      onChange={(e) => setGuidance(e.target.value)}
                      placeholder="Optional instruction (e.g. 'Counter at $2,100 without usage')"
                      className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
                    />
                    <button
                      onClick={() => handleAction("regenerate")}
                      disabled={busy !== null}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          busy === "regenerate" ? "animate-spin" : ""
                        }`}
                      />
                      Regenerate
                    </button>
                    <button
                      onClick={() => handleAction("approve")}
                      disabled={busy !== null || !draftEdit.trim()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:from-fuchsia-500 hover:to-violet-500 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {busy === "approve" ? "Sending..." : "Approve & Send"}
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
                    placeholder="Send a manual DM reply as creator..."
                    className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-500 focus:outline-none"
                  />
                  <button
                    onClick={() => handleAction("manual_reply")}
                    disabled={busy !== null || !manualText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Right: Extracted Deal Terms + Rate Card Reference */}
      <div className="space-y-4 lg:col-span-3">
        {selectedThread && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Extracted Deal Sheet
              </h3>
              <select
                value={selectedThread.stage}
                disabled={busy === "stage"}
                onChange={(e) => handleStageChange(e.target.value as DealStage)}
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 focus:border-fuchsia-500 focus:outline-none"
              >
                {Object.entries(STAGE_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
                <p className="text-[10px] uppercase text-zinc-500">
                  Brand Offer
                </p>
                <p className="mt-0.5 text-sm font-semibold text-zinc-100">
                  {formatMoney(selectedThread.proposedBudget, profile.currency)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
                <p className="text-[10px] uppercase text-zinc-500">
                  {selectedThread.agreedTotal ? "Agreed" : "AI Quoted"}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-emerald-300">
                  {formatMoney(
                    selectedThread.agreedTotal ?? selectedThread.quotedTotal,
                    profile.currency
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <p className="text-zinc-500">Deliverables</p>
                {selectedThread.deliverables.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {selectedThread.deliverables.map((d) => (
                      <span
                        key={d}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-200"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-zinc-400">Pending qualification</p>
                )}
              </div>

              <div className="flex justify-between gap-2 pt-1 border-t border-zinc-800/70">
                <span className="text-zinc-500">Usage Rights</span>
                <span className="text-right text-zinc-200">
                  {selectedThread.usageRightsRequested || "Not specified"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Exclusivity</span>
                <span className="text-right text-zinc-200">
                  {selectedThread.exclusivityRequested || "None"}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Timeline</span>
                <span className="text-right text-zinc-200">
                  {selectedThread.timeline || "TBD"}
                </span>
              </div>
            </div>
          </div>
        )}

        {selectedThread && (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Deliverable Checklist
              </h3>
              {tasks.filter((t) => t.threadId === selectedThread.id).length ===
                0 && (
                <button
                  type="button"
                  onClick={generateThreadChecklist}
                  className="rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 text-[11px] font-medium text-fuchsia-200 hover:bg-fuchsia-500/25"
                >
                  + Generate
                </button>
              )}
            </div>
            {tasks.filter((t) => t.threadId === selectedThread.id).length ===
            0 ? (
              <p className="text-xs text-zinc-500">
                No deadlines yet. Auto-generated when a deal is marked Agreed,
                or click + Generate.
              </p>
            ) : (
              <div className="space-y-1.5">
                {tasks
                  .filter((t) => t.threadId === selectedThread.id)
                  .map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => toggleChecklistTask(task)}
                      className="flex w-full items-start gap-2 rounded-lg p-1.5 text-left text-xs hover:bg-zinc-800/60"
                    >
                      {task.completed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400 mt-0.5" />
                      ) : (
                        <Circle className="h-3.5 w-3.5 shrink-0 text-zinc-500 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate ${
                            task.completed
                              ? "line-through text-zinc-500"
                              : "text-zinc-200"
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.dueDate && (
                          <p className="text-[10px] text-zinc-500">
                            Due {task.dueDate}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Rate Card Quick Reference
          </h3>
          <div className="space-y-2">
            {rateCard
              .filter((r) => r.enabled)
              .map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-xs border-b border-zinc-800/60 pb-1.5 last:border-none last:pb-0"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-medium text-zinc-200">
                      {item.name}
                    </p>
                    <p className="truncate text-[10px] text-zinc-500">
                      Floor: {formatMoney(item.floorPrice, profile.currency)}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-zinc-100">
                    {formatMoney(item.targetPrice, profile.currency)}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
