"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";

interface LandingViewProps {
  onAuthenticated: () => void;
}

export function LandingView({ onAuthenticated }: LandingViewProps) {
  const [authMode, setAuthMode] = useState<"none" | "login" | "register">("none");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [currency, setCurrency] = useState("INR");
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

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register",
          email,
          password,
          displayName,
          handle,
          currency,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create account.");
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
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
    <div className="min-h-screen bg-[#F7F4ED] text-[#292824]">
      {/* Minimal Editorial Masthead */}
      <header className="border-b border-[#DED8CD] bg-[#FFFDF9]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <span className="font-editorial text-[22px] font-medium tracking-[-0.02em] text-[#292824]">
            CreatorKit
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuthMode((m) => (m === "login" ? "none" : "login"));
              }}
              className="min-h-[40px] rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-3.5 py-2 text-[13px] font-medium text-[#292824] transition-colors hover:bg-[#EAE4D8]/60"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setAuthMode("register");
              }}
              className="min-h-[40px] rounded-[7px] bg-[#843C48] px-4 py-2 text-[13px] font-medium text-[#FFFDF9] transition-colors hover:bg-[#6B303A]"
            >
              Create account
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
        {/* Asymmetric Editorial Hero */}
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-7">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#77736C]">
              The Creator&rsquo;s Editorial Studio
            </p>
            <h1
              className="font-editorial font-normal tracking-[-0.03em] text-[#292824]"
              style={{
                fontSize: "clamp(2.5rem, 5.2vw, 4.5rem)",
                lineHeight: 1.03,
              }}
            >
              Your creativity deserves a business manager.
            </h1>
            <p className="max-w-lg text-[16px] leading-relaxed text-[#77736C]">
              Create more. Manage less. Qualify brand inquiries, protect your
              rate card, approve commercial replies, and keep every deliverable
              and invoice in one quiet place.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setAuthMode("register");
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[7px] bg-[#843C48] px-5 py-2.5 text-[14px] font-medium text-[#FFFDF9] transition-colors hover:bg-[#6B303A]"
              >
                Create your studio
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleDemoWorkspace}
                disabled={busy}
                className="inline-flex min-h-[44px] items-center rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-5 py-2.5 text-[14px] font-medium text-[#292824] transition-colors hover:bg-[#EAE4D8]/60 disabled:opacity-60"
              >
                Try demo workspace
              </button>
              {authMode !== "none" && (
                <button
                  type="button"
                  onClick={() => setAuthMode("none")}
                  className="min-h-[44px] px-2 text-[13px] font-medium text-[#77736C] hover:text-[#292824]"
                >
                  View studio preview
                </button>
              )}
            </div>

            <p className="text-[12px] text-[#77736C]">
              Independent workspace for creators. Not affiliated with or
              endorsed by Instagram or Meta.
            </p>
          </div>

          {/* Authentic Workspace Excerpt or Sign-In / Sign-Up Sheet */}
          <div className="lg:col-span-5">
            {authMode !== "none" ? (
              <form
                onSubmit={authMode === "register" ? handleRegister : handleLogin}
                className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#DED8CD] pb-3">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#77736C]">
                      Studio access
                    </p>
                    <h2 className="mt-1 font-editorial text-[24px] text-[#292824]">
                      {authMode === "register" ? "Create account" : "Sign in"}
                    </h2>
                  </div>
                  <div className="flex rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setAuthMode("register");
                      }}
                      className={`rounded-[5px] px-2.5 py-1.5 font-medium transition-colors ${
                        authMode === "register"
                          ? "bg-[#FFFDF9] text-[#292824]"
                          : "text-[#77736C] hover:text-[#292824]"
                      }`}
                    >
                      Sign up
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setAuthMode("login");
                      }}
                      className={`rounded-[5px] px-2.5 py-1.5 font-medium transition-colors ${
                        authMode === "login"
                          ? "bg-[#FFFDF9] text-[#292824]"
                          : "text-[#77736C] hover:text-[#292824]"
                      }`}
                    >
                      Sign in
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-3 py-2 text-xs text-[#822C2F]">
                    {error}
                  </div>
                )}

                {authMode === "register" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-[#292824]">
                        Your name
                      </span>
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Susanna"
                        className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2.5 text-sm text-[#292824]"
                      />
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-[#292824]">
                        Instagram handle
                      </span>
                      <input
                        type="text"
                        required
                        value={handle}
                        onChange={(e) => setHandle(e.target.value)}
                        placeholder="@susanna.creates"
                        className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2.5 text-sm text-[#292824]"
                      />
                    </label>
                  </div>
                )}

                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-[#292824]">Email</span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2.5 text-sm text-[#292824]"
                  />
                </label>

                <div
                  className={
                    authMode === "register"
                      ? "grid grid-cols-1 gap-3 sm:grid-cols-3"
                      : ""
                  }
                >
                  <label
                    className={`block space-y-1 text-xs ${
                      authMode === "register" ? "sm:col-span-2" : ""
                    }`}
                  >
                    <span className="font-medium text-[#292824]">Password</span>
                    <input
                      type="password"
                      required
                      minLength={authMode === "register" ? 8 : undefined}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        authMode === "register"
                          ? "At least 8 characters"
                          : "Enter password"
                      }
                      className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2.5 text-sm text-[#292824]"
                    />
                  </label>
                  {authMode === "register" && (
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-[#292824]">
                        Currency
                      </span>
                      <select
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2.5 text-sm text-[#292824]"
                      >
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                      </select>
                    </label>
                  )}
                </div>

                {authMode === "login" && (
                  <p className="text-[11px] text-[#77736C]">
                    Or explore with the seeded demo studio button below.
                  </p>
                )}

                <div className="space-y-2 pt-1">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[44px] w-full rounded-[7px] bg-[#843C48] px-4 py-2 text-sm font-medium text-[#FFFDF9] hover:bg-[#6B303A] disabled:opacity-60"
                  >
                    {busy
                      ? authMode === "register"
                        ? "Creating studio..."
                        : "Signing in..."
                      : authMode === "register"
                        ? "Create private studio"
                        : "Sign in"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDemoWorkspace}
                    disabled={busy}
                    className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#FFFDF9] px-4 py-2 text-sm font-medium text-[#292824] hover:bg-[#EAE4D8]/60"
                  >
                    Open demonstration workspace
                  </button>
                </div>
              </form>
            ) : (
              <div className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-6 space-y-5">
                <div className="flex items-baseline justify-between border-b border-[#DED8CD] pb-3">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#77736C]">
                      Your next move
                    </p>
                    <p className="mt-1 font-editorial text-[22px] text-[#292824]">
                      Lumina Desk
                    </p>
                  </div>
                  <span className="rounded-[6px] border border-[#D8BEC3] bg-[#EADADD] px-2.5 py-0.5 text-[11px] font-medium text-[#6B303A]">
                    Needs review
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 border-b border-[#DED8CD] pb-4 text-sm">
                  <div>
                    <p className="text-[12px] text-[#77736C]">Brand offer</p>
                    <p className="mt-0.5 font-editorial text-[22px] text-[#292824]">
                      ₹22,000
                    </p>
                  </div>
                  <div>
                    <p className="text-[12px] text-[#77736C]">Target quote</p>
                    <p className="mt-0.5 font-editorial text-[22px] text-[#843C48]">
                      ₹46,000
                    </p>
                  </div>
                </div>

                <p className="text-[13px] leading-relaxed text-[#77736C]">
                  The offer is below your private minimum and includes 30-day
                  paid ad whitelisting. CreatorKit prepares a counter-offer or
                  organic-only option and pauses for your approval.
                </p>

                <div className="border-t border-[#DED8CD] pt-3 text-[12px] text-[#77736C]">
                  Private floor rates remain visible only to you.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Three Editorial Benefits — Thin Horizontal Rules, No Feature-Card Grid */}
        <section className="mt-16 border-t border-[#DED8CD] pt-10">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#843C48]">
                01 · Commercial clarity
              </p>
              <h2 className="font-editorial text-[22px] text-[#292824]">
                Negotiate confidently.
              </h2>
              <p className="text-[14px] leading-relaxed text-[#77736C]">
                Every quote is computed deterministically from your rate card.
                Your assistant never shares floor rates or confirms terms
                without your explicit approval.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#843C48]">
                02 · Quiet organization
              </p>
              <h2 className="font-editorial text-[22px] text-[#292824]">
                Stay on top of every collaboration.
              </h2>
              <p className="text-[14px] leading-relaxed text-[#77736C]">
                Separate negotiation, content delivery, and payment progress into
                one calm dossier, paired with confirmed deadlines and checklists.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#843C48]">
                03 · Independent ledger
              </p>
              <h2 className="font-editorial text-[22px] text-[#292824]">
                Take control of your creator business.
              </h2>
              <p className="text-[14px] leading-relaxed text-[#77736C]">
                Track agreed revenue, deposits, overdue balances, and brand
                history in one private ledger built for creators.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
