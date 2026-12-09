"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeIndianRupee,
  Bell,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Home,
  Inbox,
  Kanban,
  MoreHorizontal,
  Plug,
  Settings,
  Sliders,
  UserCog,
  Wallet,
} from "lucide-react";
import type {
  BrandSummary,
  CreatorProfile,
  CreatorSession,
  DealTask,
  IntegrationStatus,
  PaymentRecord,
  RateCardItem,
  Thread,
  ThreadWithMessages,
} from "@/lib/types";
import { BrandsView } from "./BrandsView";
import { CalendarView } from "./CalendarView";
import { DealDetailView } from "./DealDetailView";
import { InboxView } from "./InboxView";
import { OverviewView } from "./OverviewView";
import { PaymentsView } from "./PaymentsView";
import { PipelineView } from "./PipelineView";
import { RateCardView } from "./RateCardView";
import {
  AccountSettingsView,
  AssistantSettingsView,
  IntegrationsView,
} from "./SettingsViews";

type NavSection =
  | "overview"
  | "inbox"
  | "deals"
  | "calendar"
  | "payments"
  | "ratecard"
  | "brands"
  | "assistant"
  | "integrations"
  | "account";

interface CreatorKitAppProps {
  initialSession: CreatorSession;
  initialProfile: CreatorProfile;
  initialRateCard: RateCardItem[];
  initialThreads: Thread[];
  initialTasks: DealTask[];
  initialPayments: PaymentRecord[];
  initialBrands: BrandSummary[];
  initialSelectedThread: ThreadWithMessages | null;
  initialIntegrationStatus: IntegrationStatus;
}

export function CreatorKitApp({
  initialSession,
  initialProfile,
  initialRateCard,
  initialThreads,
  initialTasks,
  initialPayments,
  initialBrands,
  initialSelectedThread,
  initialIntegrationStatus,
}: CreatorKitAppProps) {
  const router = useRouter();
  const [nav, setNav] = useState<NavSection>("overview");
  const [dealDetailId, setDealDetailId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showMoreDrawer, setShowMoreDrawer] = useState(false);

  const [profile, setProfile] = useState(initialProfile);
  const [rateCard, setRateCard] = useState(initialRateCard);
  const [threads, setThreads] = useState(initialThreads);
  const [tasks, setTasks] = useState(initialTasks);
  const [payments, setPayments] = useState(initialPayments);
  const [brands, setBrands] = useState(initialBrands);
  const [selectedThread, setSelectedThread] =
    useState<ThreadWithMessages | null>(initialSelectedThread);
  const [integrationStatus, setIntegrationStatus] = useState(
    initialIntegrationStatus
  );

  const pendingApprovals = threads.filter((t) => !t.archived && t.requiresApproval);
  const overduePayments = payments.filter((p) => p.status === "overdue");
  const notificationCount = pendingApprovals.length + overduePayments.length;

  async function selectThread(threadId: string) {
    const res = await fetch(`/api/threads/${threadId}`);
    if (res.ok) {
      const data = await res.json();
      setSelectedThread(data.thread);
    }
  }

  async function refreshAll(keepThreadId?: string) {
    const [threadsRes, settingsRes, tasksRes, paymentsRes, brandsRes] =
      await Promise.all([
        fetch("/api/threads"),
        fetch("/api/settings"),
        fetch("/api/tasks"),
        fetch("/api/payments"),
        fetch("/api/brands"),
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
    if (paymentsRes.ok) {
      const payData = await paymentsRes.json();
      setPayments(payData.payments);
    }
    if (brandsRes.ok) {
      const brData = await brandsRes.json();
      setBrands(brData.brands);
    }

    const targetId = keepThreadId ?? selectedThread?.id ?? nextThreads[0]?.id;
    if (targetId) {
      await selectThread(targetId);
    }
  }

  function navigateTo(section: NavSection) {
    setDealDetailId(null);
    setNav(section);
    setShowMoreDrawer(false);
    setShowNotifications(false);
  }

  async function openInboxThread(threadId: string) {
    await selectThread(threadId);
    navigateTo("inbox");
  }

  function openDealDetail(threadId: string) {
    setNav("deals");
    setDealDetailId(threadId);
    setShowMoreDrawer(false);
  }

  const primaryNav: Array<{
    id: NavSection;
    label: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { id: "overview", label: "Overview", icon: Home },
    {
      id: "inbox",
      label: "Inbox",
      icon: Inbox,
      badge: pendingApprovals.length > 0 ? pendingApprovals.length : undefined,
    },
    { id: "deals", label: "Deals", icon: Kanban },
    { id: "calendar", label: "Calendar", icon: CalendarDays },
    { id: "payments", label: "Payments", icon: Wallet },
    { id: "ratecard", label: "Rate Card", icon: BadgeIndianRupee },
    { id: "brands", label: "Brands", icon: Building2 },
  ];

  const secondaryNav: Array<{
    id: NavSection;
    label: string;
    icon: typeof Settings;
  }> = [
    { id: "assistant", label: "Assistant Settings", icon: Sliders },
    { id: "integrations", label: "Integrations", icon: Plug },
    { id: "account", label: "Account Settings", icon: UserCog },
  ];

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#202522] flex">
      {/* Desktop Collapsible Left Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-[#E2E6E1] bg-[#FFFFFF] transition-all duration-150 ${
          sidebarCollapsed ? "w-[72px]" : "w-[236px]"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#E2E6E1] px-4">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#365B4D] text-sm font-semibold text-white">
              C
            </div>
            {!sidebarCollapsed && (
              <span className="truncate text-[15px] font-semibold tracking-tight text-[#202522]">
                CreatorKit
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-[#68716B] hover:bg-[#FAFAF7] hover:text-[#202522]"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-6 p-3">
          <div className="space-y-1">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`flex min-h-[40px] w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#E7EDE8] text-[#365B4D]"
                      : "text-[#68716B] hover:bg-[#FAFAF7] hover:text-[#202522]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span>{item.label}</span>}
                  </span>
                  {!sidebarCollapsed && item.badge !== undefined && (
                    <span className="rounded-md bg-[#F7F1E5] border border-[#EADCC2] px-1.5 py-0.5 text-[11px] font-semibold text-[#7C5D26]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="border-t border-[#E2E6E1] pt-4 space-y-1">
            {!sidebarCollapsed && (
              <p className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-[#68716B]">
                Settings
              </p>
            )}
            {secondaryNav.map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#E7EDE8] text-[#365B4D]"
                      : "text-[#68716B] hover:bg-[#FAFAF7] hover:text-[#202522]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </button>
              );
            })}
          </div>
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex flex-1 flex-col min-w-0 pb-20 md:pb-0">
        {/* Compact Top Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E2E6E1] bg-[#FFFFFF]/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#365B4D] text-xs font-semibold text-white md:hidden">
              C
            </div>
            <span className="text-sm font-semibold text-[#202522]">
              {profile.displayName}
            </span>
            <span className="text-xs text-[#68716B]">{profile.handle}</span>
            {initialSession.isDemoWorkspace && (
              <span className="rounded-md border border-[#E2E6E1] bg-[#F0E9DE] px-2 py-0.5 text-[11px] text-[#202522]">
                Demo workspace
              </span>
            )}
          </div>

          <div className="relative flex items-center gap-2">
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setShowNotifications((v) => !v)}
              className="relative inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] text-[#202522] hover:bg-[#F0E9DE]"
            >
              <Bell className="h-4 w-4" />
              {notificationCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#365B4D] px-1 text-[10px] font-semibold text-white">
                  {notificationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigateTo("account")}
              className="hidden min-h-[40px] items-center rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#202522] hover:bg-[#FAFAF7] sm:inline-flex"
            >
              Account
            </button>

            {showNotifications && (
              <div className="absolute right-0 top-12 z-30 w-80 rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-4 space-y-3 shadow-sm">
                <p className="text-xs font-semibold text-[#202522]">
                  Attention needed ({notificationCount})
                </p>
                {notificationCount === 0 ? (
                  <p className="text-xs text-[#68716B]">
                    No pending approvals or overdue payments.
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {pendingApprovals.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => openInboxThread(t.id)}
                        className="block w-full rounded-lg border border-[#EADCC2] bg-[#F7F1E5] p-2.5 text-left text-[#202522]"
                      >
                        Approval needed: {t.brandName || t.senderName}
                      </button>
                    ))}
                    {overduePayments.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => navigateTo("payments")}
                        className="block w-full rounded-lg border border-[#EBD2D2] bg-[#F9ECEC] p-2.5 text-left text-[#8C3B3B]"
                      >
                        Overdue payment: {p.brandName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          {nav === "overview" && (
            <OverviewView
              profile={profile}
              threads={threads}
              tasks={tasks}
              payments={payments}
              onOpenThread={openInboxThread}
              onOpenDeal={openDealDetail}
              onNavigate={(target) => navigateTo(target)}
            />
          )}

          {nav === "inbox" && (
            <InboxView
              threads={threads}
              selectedThread={selectedThread}
              profile={profile}
              rateCard={rateCard}
              onSelectThread={selectThread}
              onOpenDeal={openDealDetail}
              onRefresh={refreshAll}
            />
          )}

          {nav === "deals" &&
            (dealDetailId ? (
              <DealDetailView
                threadId={dealDetailId}
                onBack={() => setDealDetailId(null)}
                onOpenInInbox={openInboxThread}
                onRefreshGlobal={() => refreshAll()}
              />
            ) : (
              <PipelineView
                threads={threads}
                profile={profile}
                onOpenDeal={openDealDetail}
                onRefresh={() => refreshAll()}
              />
            ))}

          {nav === "calendar" && (
            <CalendarView
              tasks={tasks}
              threads={threads}
              timezone={profile.timezone}
              telegramConfigured={integrationStatus.telegramConfigured}
              onRefresh={() => refreshAll()}
              onOpenThread={openInboxThread}
            />
          )}

          {nav === "payments" && (
            <PaymentsView
              profile={profile}
              threads={threads}
              payments={payments}
              onRefresh={() => refreshAll()}
              onOpenThread={openInboxThread}
            />
          )}

          {nav === "ratecard" && (
            <RateCardView
              profile={profile}
              rateCard={rateCard}
              onRefresh={() => refreshAll()}
            />
          )}

          {nav === "brands" && (
            <BrandsView
              brands={brands}
              profile={profile}
              onRefresh={() => refreshAll()}
              onOpenThread={openInboxThread}
            />
          )}

          {nav === "assistant" && (
            <AssistantSettingsView
              profile={profile}
              onRefresh={() => refreshAll()}
            />
          )}

          {nav === "integrations" && (
            <IntegrationsView
              integrationStatus={integrationStatus}
              onSimulated={async (threadId) => {
                await refreshAll(threadId);
                await openInboxThread(threadId);
              }}
            />
          )}

          {nav === "account" && (
            <AccountSettingsView
              profile={profile}
              onRefresh={() => refreshAll()}
              onLoggedOut={() => router.refresh()}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-[#E2E6E1] bg-[#FFFFFF] md:hidden"
      >
        {(
          [
            { id: "overview", label: "Home", icon: Home },
            { id: "inbox", label: "Inbox", icon: Inbox },
            { id: "deals", label: "Deals", icon: Kanban },
            { id: "calendar", label: "Calendar", icon: CalendarDays },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = nav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                active ? "text-[#365B4D]" : "text-[#68716B]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowMoreDrawer((v) => !v)}
          className={`flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            showMoreDrawer ? "text-[#365B4D]" : "text-[#68716B]"
          }`}
        >
          <MoreHorizontal className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {showMoreDrawer && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-40 flex flex-col justify-end bg-[#202522]/40 md:hidden"
          onClick={() => setShowMoreDrawer(false)}
        >
          <div
            className="rounded-t-2xl border-t border-[#E2E6E1] bg-[#FFFFFF] p-4 space-y-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="px-2 pb-1 text-xs font-semibold text-[#68716B]">
              More workspaces
            </p>
            {(
              [
                { id: "payments", label: "Payments" },
                { id: "ratecard", label: "Rate Card" },
                { id: "brands", label: "Brands" },
                { id: "assistant", label: "Assistant Settings" },
                { id: "integrations", label: "Integrations" },
                { id: "account", label: "Account Settings" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-sm font-medium text-[#202522] hover:bg-[#E7EDE8]"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
