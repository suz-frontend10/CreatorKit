"use client";

import { useState } from "react";
import {
  BadgeDollarSign,
  CalendarDays,
  FlaskConical,
  Inbox,
  Kanban,
  Sparkles,
} from "lucide-react";
import type {
  CreatorProfile,
  DealTask,
  IntegrationStatus,
  RateCardItem,
  Thread,
  ThreadWithMessages,
} from "@/lib/types";
import { CalendarView } from "./CalendarView";
import { InboxView } from "./InboxView";
import { PipelineView } from "./PipelineView";
import { RateCardView } from "./RateCardView";
import { SimulatorView } from "./SimulatorView";

interface CreatorKitAppProps {
  initialProfile: CreatorProfile;
  initialRateCard: RateCardItem[];
  initialThreads: Thread[];
  initialTasks: DealTask[];
  initialSelectedThread: ThreadWithMessages | null;
  initialIntegrationStatus: IntegrationStatus;
}

type ActiveTab = "inbox" | "pipeline" | "calendar" | "ratecard" | "simulator";

export function CreatorKitApp({
  initialProfile,
  initialRateCard,
  initialThreads,
  initialTasks,
  initialSelectedThread,
  initialIntegrationStatus,
}: CreatorKitAppProps) {
  const [tab, setTab] = useState<ActiveTab>("inbox");
  const [profile, setProfile] = useState(initialProfile);
  const [rateCard, setRateCard] = useState(initialRateCard);
  const [threads, setThreads] = useState(initialThreads);
  const [tasks, setTasks] = useState(initialTasks);
  const [selectedThread, setSelectedThread] = useState<ThreadWithMessages | null>(
    initialSelectedThread
  );
  const [integrationStatus, setIntegrationStatus] = useState(
    initialIntegrationStatus
  );

  const pendingCount = threads.filter((t) => t.requiresApproval).length;
  const openTasksCount = tasks.filter((t) => !t.completed).length;

  async function selectThread(threadId: string) {
    const res = await fetch(`/api/threads/${threadId}`);
    if (res.ok) {
      const data = await res.json();
      setSelectedThread(data.thread);
    }
  }

  async function refreshAll(keepThreadId?: string) {
    const [threadsRes, settingsRes, tasksRes] = await Promise.all([
      fetch("/api/threads"),
      fetch("/api/settings"),
      fetch("/api/tasks"),
    ]);

    let nextThreads = threads;
    if (threadsRes.ok) {
      const tData = await threadsRes.json();
      nextThreads = tData.threads;
      setThreads(tData.threads);
      setIntegrationStatus(tData.integrationStatus);
    }

    if (settingsRes.ok) {
      const sData = await settingsRes.json();
      setProfile(sData.profile);
      setRateCard(sData.rateCard);
      setIntegrationStatus(sData.integrationStatus);
    }

    if (tasksRes.ok) {
      const taskData = await tasksRes.json();
      setTasks(taskData.tasks);
    }

    const targetId = keepThreadId ?? selectedThread?.id ?? nextThreads[0]?.id;
    if (targetId) {
      await selectThread(targetId);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 to-violet-600 shadow-lg shadow-fuchsia-500/20">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  CreatorKit
                </h1>
                <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                  {profile.handle}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Hybrid Instagram DM & Brand Deal Negotiation Agent
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: "inbox",
                  label: "Inbox & Approvals",
                  icon: Inbox,
                  badge: pendingCount > 0 ? pendingCount : undefined,
                  badgeClass: "bg-amber-500 text-zinc-950",
                },
                { id: "pipeline", label: "Deal Pipeline", icon: Kanban },
                {
                  id: "calendar",
                  label: "Calendar & Checklist",
                  icon: CalendarDays,
                  badge: openTasksCount > 0 ? openTasksCount : undefined,
                  badgeClass: "bg-sky-500/25 text-sky-200 border border-sky-500/40",
                },
                {
                  id: "ratecard",
                  label: "Rate Card & Rules",
                  icon: BadgeDollarSign,
                },
                {
                  id: "simulator",
                  label: "Simulator & Setup",
                  icon: FlaskConical,
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-zinc-800 text-white border border-zinc-700"
                      : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 border border-transparent"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {"badge" in item && item.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${item.badgeClass}`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="hidden items-center gap-2 xl:flex">
            <span
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                integrationStatus.geminiConfigured
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-200"
              }`}
            >
              {integrationStatus.geminiConfigured
                ? `Gemini (${integrationStatus.geminiModel})`
                : "Demo AI Mode"}
            </span>
            <span
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                integrationStatus.telegramConfigured
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                  : "border-zinc-700 bg-zinc-900 text-zinc-400"
              }`}
            >
              {integrationStatus.telegramConfigured
                ? "Telegram Alerts On"
                : "Dashboard Alerts"}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-5">
        {tab === "inbox" && (
          <InboxView
            threads={threads}
            selectedThread={selectedThread}
            profile={profile}
            rateCard={rateCard}
            tasks={tasks}
            onSelectThread={selectThread}
            onRefresh={refreshAll}
          />
        )}

        {tab === "pipeline" && (
          <PipelineView
            threads={threads}
            profile={profile}
            onOpenThread={async (threadId) => {
              await selectThread(threadId);
              setTab("inbox");
            }}
          />
        )}

        {tab === "calendar" && (
          <CalendarView
            tasks={tasks}
            threads={threads}
            telegramConfigured={integrationStatus.telegramConfigured}
            onRefresh={() => refreshAll()}
            onOpenThread={async (threadId) => {
              await selectThread(threadId);
              setTab("inbox");
            }}
          />
        )}

        {tab === "ratecard" && (
          <RateCardView
            profile={profile}
            rateCard={rateCard}
            onRefresh={() => refreshAll()}
          />
        )}

        {tab === "simulator" && (
          <SimulatorView
            threads={threads}
            integrationStatus={integrationStatus}
            onSimulated={async (threadId) => {
              await refreshAll(threadId);
            }}
          />
        )}
      </main>
    </div>
  );
}
