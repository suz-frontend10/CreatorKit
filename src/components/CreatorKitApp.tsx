"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  CalendarDays,
  ChevronDown,
  Inbox,
  Kanban,
  Layers,
  MoreHorizontal,
  Sun,
} from "lucide-react";
import type {
  ApprovalRecord,
  BrandSummary,
  CreatorProfile,
  CreatorSession,
  DealTask,
  IntegrationStatus,
  NotificationItem,
  OutboundDeliveryRecord,
  PaymentRecord,
  RateCardItem,
  Thread,
  ThreadWithMessages,
} from "@/lib/types";
import { ApprovalCentreModal } from "./ApprovalCentreModal";
import { BrandsView } from "./BrandsView";
import { CalendarView } from "./CalendarView";
import { DealDetailView } from "./DealDetailView";
import { ImportBriefModal } from "./ImportBriefModal";
import { InboxView } from "./InboxView";
import { NewInquiryModal } from "./NewInquiryModal";
import { OnboardingModal } from "./OnboardingModal";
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
  | "today"
  | "inbox"
  | "deals"
  | "ratecard"
  | "payments"
  | "brands"
  | "calendar"
  | "assistant"
  | "integrations"
  | "account";

const STUDIO_SECTIONS = new Set<NavSection>([
  "deals",
  "ratecard",
  "payments",
  "brands",
]);

interface CreatorKitAppProps {
  initialSession: CreatorSession;
  initialProfile: CreatorProfile;
  initialRateCard: RateCardItem[];
  initialThreads: Thread[];
  initialTasks: DealTask[];
  initialPayments: PaymentRecord[];
  initialBrands: BrandSummary[];
  initialApprovals?: ApprovalRecord[];
  initialDeliveries?: OutboundDeliveryRecord[];
  initialNotifications?: NotificationItem[];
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
  initialApprovals = [],
  initialDeliveries = [],
  initialNotifications = [],
  initialSelectedThread,
  initialIntegrationStatus,
}: CreatorKitAppProps) {
  const router = useRouter();
  const [nav, setNav] = useState<NavSection>("today");
  const [dealDetailId, setDealDetailId] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showMoreDrawer, setShowMoreDrawer] = useState(false);
  const [showApprovalCentre, setShowApprovalCentre] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(
    !initialProfile.onboardingCompleted
  );
  const [showNewInquiry, setShowNewInquiry] = useState(false);
  const [showImportBrief, setShowImportBrief] = useState(false);

  const [profile, setProfile] = useState(initialProfile);
  const [rateCard, setRateCard] = useState(initialRateCard);
  const [threads, setThreads] = useState(initialThreads);
  const [tasks, setTasks] = useState(initialTasks);
  const [payments, setPayments] = useState(initialPayments);
  const [brands, setBrands] = useState(initialBrands);
  const [approvals, setApprovals] = useState(initialApprovals);
  const [deliveries, setDeliveries] = useState(initialDeliveries);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [selectedThread, setSelectedThread] =
    useState<ThreadWithMessages | null>(initialSelectedThread);
  const [integrationStatus, setIntegrationStatus] = useState(
    initialIntegrationStatus
  );

  const pendingApprovals = threads.filter(
    (t) => !t.archived && t.requiresApproval
  );
  const overduePayments = payments.filter((p) => p.status === "overdue");
  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const notificationCount = Math.max(
    pendingApprovals.length + overduePayments.length,
    unreadNotifCount
  );

  async function selectThread(threadId: string) {
    const res = await fetch(`/api/threads/${threadId}`);
    if (res.ok) {
      const data = await res.json();
      setSelectedThread(data.thread);
    }
  }

  async function refreshAll(keepThreadId?: string) {
    const [threadsRes, settingsRes, tasksRes, paymentsRes, brandsRes, notifRes] =
      await Promise.all([
        fetch("/api/threads"),
        fetch("/api/settings"),
        fetch("/api/tasks"),
        fetch("/api/payments"),
        fetch("/api/brands"),
        fetch("/api/notifications"),
      ]);

    let nextThreads = threads;
    if (threadsRes.ok) {
      const tData = await threadsRes.json();
      nextThreads = tData.threads;
      setThreads(tData.threads);
      if (Array.isArray(tData.approvals)) setApprovals(tData.approvals);
      if (Array.isArray(tData.deliveries)) setDeliveries(tData.deliveries);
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
    if (notifRes.ok) {
      const nData = await notifRes.json();
      if (Array.isArray(nData.notifications)) {
        setNotifications(nData.notifications);
      }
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
    setShowSettingsMenu(false);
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

  const inStudio = STUDIO_SECTIONS.has(nav);

  return (
    <div className="min-h-screen bg-[#F7F4ED] text-[#292824] pb-20 md:pb-8">
      {/* Refined Horizontal Editorial Header */}
      <header className="sticky top-0 z-30 border-b border-[#DED8CD] bg-[#FFFDF9]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-8">
            <button
              type="button"
              onClick={() => navigateTo("today")}
              className="flex items-baseline gap-2.5 text-left"
            >
              <span className="font-editorial text-[21px] font-medium tracking-[-0.02em] text-[#292824]">
                CreatorKit
              </span>
              <span className="hidden text-[12px] text-[#77736C] sm:inline">
                {profile.handle}
              </span>
            </button>

            {/* Primary Horizontal Desktop Navigation */}
            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-1 md:flex"
            >
              {(
                [
                  { id: "today", label: "Today" },
                  {
                    id: "inbox",
                    label: "Inbox",
                    badge:
                      pendingApprovals.length > 0
                        ? pendingApprovals.length
                        : undefined,
                  },
                  { id: "deals", label: "Studio", group: true },
                  { id: "calendar", label: "Calendar" },
                ] as const
              ).map((item) => {
                const active =
                  "group" in item && item.group ? inStudio : nav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[14px] font-medium transition-colors duration-150 ${
                      active
                        ? "bg-[#EADADD] text-[#6B303A]"
                        : "text-[#77736C] hover:bg-[#EAE4D8]/60 hover:text-[#292824]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {"badge" in item && item.badge !== undefined && (
                      <span className="rounded-[5px] bg-[#843C48] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#FFFDF9]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right Utilities: Notifications + Profile/Settings Menu */}
          <div className="relative flex items-center gap-2 shrink-0">
            {initialSession.isDemoWorkspace && (
              <span className="hidden whitespace-nowrap rounded-[6px] border border-[#DED8CD] bg-[#EAE4D8] px-2.5 py-1 text-[11px] font-medium text-[#292824] lg:inline-block">
                Demo studio
              </span>
            )}

            <button
              type="button"
              aria-label="Notifications"
              onClick={() => {
                setShowNotifications((v) => !v);
                setShowSettingsMenu(false);
              }}
              className="relative inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] text-[#292824] transition-colors hover:bg-[#EAE4D8]/60"
            >
              <Bell className="h-4 w-4" />
              {notificationCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#843C48] px-1 text-[10px] font-semibold text-[#FFFDF9]">
                  {notificationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowSettingsMenu((v) => !v);
                setShowNotifications(false);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-3 py-1.5 text-[13px] font-medium text-[#292824] transition-colors hover:bg-[#EAE4D8]/60"
            >
              <span className="hidden sm:inline">{profile.displayName}</span>
              <span className="sm:hidden">Settings</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#77736C]" />
            </button>

            {showNotifications && (
              <div className="absolute right-0 top-12 z-40 w-80 sm:w-96 max-h-[75dvh] overflow-y-auto rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b border-[#DED8CD] pb-2">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#77736C]">
                    Notifications ({notificationCount})
                  </p>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch("/api/jobs", { method: "POST" });
                        if (res.ok) {
                          const data = await res.json();
                          if (Array.isArray(data.notifications)) {
                            setNotifications(data.notifications);
                          }
                        }
                      }}
                      className="font-medium text-[#843C48] hover:underline"
                    >
                      Run checks
                    </button>
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch("/api/notifications", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "mark_all_read" }),
                          });
                          if (res.ok) {
                            const data = await res.json();
                            if (Array.isArray(data.notifications)) {
                              setNotifications(data.notifications);
                            }
                          }
                        }}
                        className="text-[#77736C] hover:text-[#292824]"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                </div>

                {notificationCount === 0 && notifications.length === 0 ? (
                  <p className="text-xs text-[#77736C]">
                    No pending approvals, deadlines, or overdue invoices.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {pendingApprovals.length > 0 && (
                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-[#843C48]">
                          Approvals
                        </p>
                        <div className="divide-y divide-[#DED8CD]">
                          {pendingApprovals.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => openInboxThread(t.id)}
                              className="block w-full py-2 text-left text-xs text-[#292824] hover:text-[#843C48]"
                            >
                              <span className="font-medium">
                                {t.brandName || t.senderName}:
                              </span>{" "}
                              Draft awaits your review
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {overduePayments.length > 0 && (
                      <div>
                        <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-[#822C2F]">
                          Overdue payments
                        </p>
                        <div className="divide-y divide-[#DED8CD]">
                          {overduePayments.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => navigateTo("payments")}
                              className="block w-full py-2 text-left text-xs text-[#822C2F]"
                            >
                              <span className="font-medium">{p.brandName}:</span>{" "}
                              {p.currency} {p.amount.toLocaleString()} overdue
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {notifications.slice(0, 8).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={async () => {
                          if (!n.read) {
                            await fetch("/api/notifications", {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "mark_read", id: n.id }),
                            });
                            setNotifications((prev) =>
                              prev.map((x) => (x.id === n.id ? { ...x, read: true } : x))
                            );
                          }
                          if (n.threadId) {
                            await openInboxThread(n.threadId);
                          } else if (n.category === "payments") {
                            navigateTo("payments");
                          } else if (n.category === "deadlines") {
                            navigateTo("calendar");
                          }
                        }}
                        className={`block w-full rounded-[6px] border p-2.5 text-left text-xs transition-colors ${
                          n.read
                            ? "border-[#DED8CD] bg-[#F7F4ED]/60 text-[#77736C]"
                            : "border-[#D8BEC3] bg-[#EADADD]/35 text-[#292824]"
                        }`}
                      >
                        <p className="font-medium">{n.title}</p>
                        <p className="mt-0.5 text-[11px] opacity-90">{n.body}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {showSettingsMenu && (
              <div className="absolute right-0 top-12 z-40 w-56 rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-1.5 shadow-sm">
                {(
                  [
                    { id: "assistant", label: "Assistant settings" },
                    { id: "integrations", label: "Integrations & sandbox" },
                    { id: "account", label: "Account settings" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`flex min-h-[42px] w-full items-center rounded-[6px] px-3 text-left text-[13px] font-medium transition-colors ${
                      nav === item.id
                        ? "bg-[#EADADD] text-[#6B303A]"
                        : "text-[#292824] hover:bg-[#EAE4D8]/60"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsMenu(false);
                    setShowOnboarding(true);
                  }}
                  className="flex min-h-[42px] w-full items-center rounded-[6px] px-3 text-left text-[13px] font-medium text-[#77736C] hover:bg-[#EAE4D8]/60 hover:text-[#292824]"
                >
                  Guided studio setup
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Contextual Secondary Studio Sub-Navigation */}
        {inStudio && (
          <div className="border-t border-[#DED8CD] bg-[#F7F4ED]/80">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-1 px-4 py-2 sm:px-6 lg:px-8">
              <span className="mr-2 hidden text-[11px] font-medium uppercase tracking-[0.12em] text-[#77736C] sm:inline">
                Studio
              </span>
              {(
                [
                  { id: "deals", label: "Deals" },
                  { id: "ratecard", label: "Rate Card" },
                  { id: "payments", label: "Payments" },
                  { id: "brands", label: "Brand Relationships" },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => navigateTo(sub.id)}
                  className={`shrink-0 rounded-[6px] px-3 py-1.5 text-[13px] font-medium transition-colors ${
                    nav === sub.id
                      ? "bg-[#FFFDF9] text-[#843C48] border border-[#DED8CD]"
                      : "text-[#77736C] hover:text-[#292824]"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {(initialSession.isDemoWorkspace || profile.isDemoAccount) && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[9px] border border-[#DED8CD] bg-[#EAE4D8]/75 px-4 py-2.5 text-[12px] text-[#292824]">
            <p>
              <span className="font-semibold">Demo Sandbox:</span> Isolated fictional workspace. Real Instagram, Telegram, and payment transfers are disabled.
            </p>
            <button
              type="button"
              onClick={async () => {
                const res = await fetch("/api/auth", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "reset_demo" }),
                });
                if (res.ok) {
                  await refreshAll();
                }
              }}
              className="rounded-[6px] border border-[#DED8CD] bg-[#FFFDF9] px-3 py-1.5 text-[11px] font-medium text-[#292824] hover:border-[#843C48]/60"
            >
              Reset demo data
            </button>
          </div>
        )}
        {nav === "today" && (
          <OverviewView
            profile={profile}
            threads={threads}
            tasks={tasks}
            payments={payments}
            onOpenThread={openInboxThread}
            onOpenDeal={openDealDetail}
            onOpenApprovalCentre={() => setShowApprovalCentre(true)}
            onOpenNewInquiry={() => setShowNewInquiry(true)}
            onToggleGlobalPause={async (paused) => {
              await fetch("/api/settings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ profile: { globalAiPaused: paused } }),
              });
              await refreshAll();
            }}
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
            onOpenNewInquiry={() => setShowNewInquiry(true)}
            onOpenBriefImport={() => setShowImportBrief(true)}
            onOpenApprovalCentre={() => setShowApprovalCentre(true)}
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

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-[#DED8CD] bg-[#FFFDF9] pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {(
          [
            { id: "today", label: "Today", icon: Sun },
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
                active ? "text-[#843C48]" : "text-[#77736C]"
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
            showMoreDrawer ||
            nav === "ratecard" ||
            nav === "payments" ||
            nav === "brands" ||
            nav === "assistant" ||
            nav === "integrations" ||
            nav === "account"
              ? "text-[#843C48]"
              : "text-[#77736C]"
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
          className="fixed inset-0 z-40 flex flex-col justify-end bg-[#292824]/35 md:hidden"
          onClick={() => setShowMoreDrawer(false)}
        >
          <div
            className="rounded-t-[14px] border-t border-[#DED8CD] bg-[#FFFDF9] p-5 space-y-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-2 pb-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[#77736C]">
              <Layers className="h-3.5 w-3.5" />
              <span>Studio &amp; Settings</span>
            </div>
            {(
              [
                { id: "ratecard", label: "Rate Card" },
                { id: "payments", label: "Payments" },
                { id: "brands", label: "Brand Relationships" },
                { id: "assistant", label: "Assistant settings" },
                { id: "integrations", label: "Integrations" },
                { id: "account", label: "Account settings" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex min-h-[44px] w-full items-center rounded-[7px] px-3 text-sm font-medium ${
                  nav === item.id
                    ? "bg-[#EADADD] text-[#6B303A]"
                    : "text-[#292824] hover:bg-[#EAE4D8]/60"
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setShowMoreDrawer(false);
                setShowApprovalCentre(true);
              }}
              className="flex min-h-[44px] w-full items-center justify-between rounded-[7px] px-3 text-sm font-medium text-[#292824] hover:bg-[#EAE4D8]/60"
            >
              <span>Approval queue</span>
              {pendingApprovals.length > 0 && (
                <span className="rounded-[5px] bg-[#843C48] px-2 py-0.5 text-[11px] font-semibold text-[#FFFDF9]">
                  {pendingApprovals.length}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      <ApprovalCentreModal
        open={showApprovalCentre}
        threads={threads}
        approvals={approvals}
        deliveries={deliveries}
        onClose={() => setShowApprovalCentre(false)}
        onOpenInboxThread={openInboxThread}
        onDeclineThread={async (threadId) => {
          await fetch(`/api/threads/${threadId}/actions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "decline", sendPoliteDecline: false }),
          });
          await refreshAll(threadId);
        }}
      />

      <OnboardingModal
        open={showOnboarding}
        profile={profile}
        rateCard={rateCard}
        onClose={() => setShowOnboarding(false)}
        onSaved={() => refreshAll()}
        onOpenNewInquiry={() => setShowNewInquiry(true)}
      />

      <NewInquiryModal
        open={showNewInquiry}
        onClose={() => setShowNewInquiry(false)}
        onCreated={async (threadId) => {
          await refreshAll(threadId);
          await openInboxThread(threadId);
        }}
      />

      <ImportBriefModal
        open={showImportBrief}
        onClose={() => setShowImportBrief(false)}
        onImported={async (threadId) => {
          await refreshAll(threadId);
          await openInboxThread(threadId);
        }}
      />
    </div>
  );
}
