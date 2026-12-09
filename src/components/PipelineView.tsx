"use client";

import type { CreatorProfile, DealStage, Thread } from "@/lib/types";
import { STAGE_META, formatMoney, formatRelativeTime } from "./shared";

interface PipelineViewProps {
  threads: Thread[];
  profile: CreatorProfile;
  onOpenThread: (threadId: string) => void;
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
  onOpenThread,
}: PipelineViewProps) {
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
    .reduce(
      (sum, t) =>
        sum + (t.agreedTotal ?? t.quotedTotal ?? t.proposedBudget ?? 0),
      0
    );

  const pendingApprovals = dealThreads.filter((t) => t.requiresApproval).length;

  return (
    <div className="space-y-4">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Active Deal Threads</p>
          <p className="mt-1 text-2xl font-bold text-zinc-100">
            {dealThreads.length}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Needs Your Approval</p>
          <p className="mt-1 text-2xl font-bold text-amber-300">
            {pendingApprovals}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Open Pipeline</p>
          <p className="mt-1 text-2xl font-bold text-fuchsia-300">
            {formatMoney(openPipelineValue, profile.currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
          <p className="text-xs text-zinc-400">Closed / Agreed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300">
            {formatMoney(agreedValue, profile.currency)}
          </p>
        </div>
      </div>

      {/* Kanban Columns */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
        {PIPELINE_STAGES.map((stageKey) => {
          const meta = STAGE_META[stageKey];
          const items = dealThreads.filter((t) => t.stage === stageKey);
          return (
            <div
              key={stageKey}
              className="flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3 min-h-[260px]"
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                  <span className="text-xs font-semibold text-zinc-200">
                    {meta.label}
                  </span>
                </div>
                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                  {items.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-[11px] text-zinc-600">
                    No deals
                  </div>
                ) : (
                  items.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => onOpenThread(t.id)}
                      className="w-full text-left rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 transition hover:border-fuchsia-500/50 hover:bg-zinc-900"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <p className="text-xs font-semibold text-zinc-100 truncate">
                          {t.brandName || t.senderName}
                        </p>
                        {t.requiresApproval && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400 mt-1" />
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {t.senderHandle}
                      </p>

                      {t.deliverables.length > 0 && (
                        <p className="mt-2 line-clamp-2 text-[11px] text-zinc-300">
                          {t.deliverables.join(" · ")}
                        </p>
                      )}

                      <div className="mt-2.5 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-emerald-300">
                          {formatMoney(
                            t.agreedTotal ?? t.quotedTotal ?? t.proposedBudget,
                            profile.currency
                          )}
                        </span>
                        <span className="text-zinc-500">
                          {formatRelativeTime(t.updatedAt)}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
