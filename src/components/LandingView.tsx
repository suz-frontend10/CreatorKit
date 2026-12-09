"use client";

import { useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  IndianRupee,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";

interface LandingViewProps {
  onAuthenticated: () => void;
}

export function LandingView({ onAuthenticated }: LandingViewProps) {
  const [showAuth, setShowAuth] = useState(false);
  const [email, setEmail] = useState("ananya@creatorkit.local");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sign in failed.");
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoWorkspace() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "demo" }),
      });
      if (!res.ok) throw new Error("Unable to open workspace.");
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open workspace.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-[#202522]">
      {/* Header */}
      <header className="border-b border-[#E2E6E1] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#365B4D] text-sm font-semibold text-white">
              C
            </div>
            <span className="text-[16px] font-semibold tracking-tight text-[#202522]">
              CreatorKit
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowAuth(true)}
              className="min-h-[40px] rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#202522] transition-colors hover:bg-[#F0E9DE]"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={handleDemoWorkspace}
              disabled={busy}
              className="min-h-[40px] rounded-lg bg-[#365B4D] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#29483C] disabled:opacity-60"
            >
              Get started
            </button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-7">
            <p className="inline-block rounded-lg border border-[#E2E6E1] bg-[#F0E9DE] px-3 py-1 text-xs font-medium text-[#202522]">
              Personal business studio for independent creators
            </p>
            <h1 className="text-[30px] font-semibold leading-tight tracking-tight text-[#202522] sm:text-[36px]">
              Your creativity deserves a better business manager.
            </h1>
            <p className="max-w-xl text-[15px] leading-relaxed text-[#68716B]">
              Manage brand inquiries, negotiate confidently, track collaborations
              and stay on top of every deadline — all in one intelligent
              workspace.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleDemoWorkspace}
                disabled={busy}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#365B4D] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#29483C] disabled:opacity-60"
              >
                Get started
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#how-it-works"
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-5 py-2.5 text-sm font-medium text-[#202522] transition-colors hover:bg-[#F0E9DE]"
              >
                See how it works
              </a>
            </div>
            <p className="text-xs text-[#68716B]">
              Independent tool for creators. Not affiliated with or endorsed by
              Instagram or Meta.
            </p>
          </div>

          {/* Auth / Preview Card */}
          <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-6 lg:col-span-5">
            {showAuth ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="text-[18px] font-semibold text-[#202522]">
                    Sign in to your studio
                  </h2>
                  <p className="mt-1 text-xs text-[#68716B]">
                    Demo credentials: ananya@creatorkit.local / creatorkit-demo
                  </p>
                </div>
                {error && (
                  <div className="rounded-lg border border-[#EBD2D2] bg-[#F9ECEC] px-3 py-2 text-xs text-[#8C3B3B]">
                    {error}
                  </div>
                )}
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-[#202522]">Email</span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2.5 text-sm text-[#202522]"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-[#202522]">Password</span>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2.5 text-sm text-[#202522]"
                  />
                </label>
                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[44px] w-full rounded-lg bg-[#365B4D] px-4 py-2 text-sm font-medium text-white hover:bg-[#29483C] disabled:opacity-60"
                  >
                    {busy ? "Signing in..." : "Sign in"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDemoWorkspace}
                    disabled={busy}
                    className="min-h-[44px] w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-4 py-2 text-sm font-medium text-[#202522] hover:bg-[#F0E9DE]"
                  >
                    Open demonstration workspace
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#E2E6E1] pb-3">
                  <span className="text-sm font-semibold text-[#202522]">
                    How approvals protect your rate card
                  </span>
                  <span className="rounded-md bg-[#E7EDE8] px-2.5 py-1 text-xs font-medium text-[#365B4D]">
                    Creator in control
                  </span>
                </div>
                <div className="space-y-3 text-sm">
                  <div className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3">
                    <p className="text-xs font-medium text-[#68716B]">
                      1. Brand inquiry arrives
                    </p>
                    <p className="mt-1 text-[#202522]">
                      &ldquo;Our budget is ₹22,000 for 1 Reel, Story Set &amp; 30-day
                      ad whitelisting.&rdquo;
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#EADCC2] bg-[#F7F1E5] p-3">
                    <p className="text-xs font-medium text-[#7C5D26]">
                      2. Paused for your review
                    </p>
                    <p className="mt-1 text-xs text-[#202522]">
                      Offer is below your private minimum and includes paid
                      whitelisting. Your assistant prepares a ₹39,500 counter or an
                      organic-only option and waits for your sign-off.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#477A59]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Private floor rates are never shared with brands.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAuth(true)}
                  className="min-h-[44px] w-full rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#202522] hover:bg-[#F0E9DE]"
                >
                  Sign in with account
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Four Capabilities */}
        <section
          id="how-it-works"
          className="mt-16 border-t border-[#E2E6E1] pt-12"
        >
          <h2 className="text-[20px] font-semibold text-[#202522]">
            Designed for every stage of a brand collaboration
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <CapabilityCard
              icon={<MessageSquare className="h-5 w-5 text-[#365B4D]" />}
              title="Manage brand inquiries"
              body="Keep incoming sponsorship messages organized, ask for missing scope details, and step in directly whenever you choose."
            />
            <CapabilityCard
              icon={<ShieldCheck className="h-5 w-5 text-[#365B4D]" />}
              title="Negotiate with confidence"
              body="Calculate quotes deterministically from your rate card and require explicit approval before sharing prices or confirming terms."
            />
            <CapabilityCard
              icon={<CalendarDays className="h-5 w-5 text-[#365B4D]" />}
              title="Stay organized"
              body="Track confirmed draft deadlines, posting dates, and exclusivity windows in one calm calendar and checklist."
            />
            <CapabilityCard
              icon={<IndianRupee className="h-5 w-5 text-[#365B4D]" />}
              title="Track earnings"
              body="Separate agreed deals from invoiced and paid amounts, log deposits, and prepare polite payment follow-ups."
            />
          </div>
        </section>
      </main>
    </div>
  );
}

function CapabilityCard({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#E7EDE8]">
        {icon}
      </div>
      <h3 className="text-[15px] font-semibold text-[#202522]">{title}</h3>
      <p className="text-sm leading-relaxed text-[#68716B]">{body}</p>
    </div>
  );
}
