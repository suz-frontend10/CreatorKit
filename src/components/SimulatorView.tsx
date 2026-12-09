"use client";

import { useState } from "react";
import { Bot, Copy, FlaskConical, Send, Webhook } from "lucide-react";
import type { IntegrationStatus, Thread } from "@/lib/types";

interface SimulatorViewProps {
  threads: Thread[];
  integrationStatus: IntegrationStatus;
  onSimulated: (threadId: string) => Promise<void>;
}

const PRESETS = [
  {
    label: "1. Initial Brand Outreach (Auto-Qualify)",
    senderHandle: "@solace.botanicals",
    senderName: "Clara — Solace Botanicals",
    text: "Hi Maya! We're launching a new morning hydration mist at Solace Botanicals and love your routine Reels. Are you open to a paid partnership next month?",
  },
  {
    label: "2. Lowball Offer + 60d Whitelisting (Needs Approval)",
    senderHandle: "@kinetix.gear",
    senderName: "Devon — Kinetix",
    text: "Hey! We're from Kinetix and would love 1 Instagram Reel + 1 Story Set with 60-day paid ad whitelisting for our smart desk lamp. Our budget is $800 all-in.",
  },
  {
    label: "3. Gifted / Barter Collab (Needs Approval)",
    senderHandle: "@glowritual.skin",
    senderName: "Glow Ritual",
    text: "Hey babe! We'd love to gift you our $75 Vitamin C PR package in exchange for 1 Reel + 3 Stories!",
  },
  {
    label: "4. Fair Budget Offer (Needs Approval)",
    senderHandle: "@pulsefit.app",
    senderName: "Jordan — PulseFit",
    text: "Hi Maya! Jordan from PulseFit here. We have $2,400 allocated for 1 Dedicated Reel + 1 Story Set launching Feb 10 (organic only). Let me know at jordan@pulsefit.app!",
  },
  {
    label: "5. Fan DM (Auto-Replied Warmly)",
    senderHandle: "@alex.desksetup",
    senderName: "Alex",
    text: "Your latest desk makeover Reel was insane!! Which monitor light bar are you using?",
  },
];

export function SimulatorView({
  threads,
  integrationStatus,
  onSimulated,
}: SimulatorViewProps) {
  const [targetThreadId, setTargetThreadId] = useState<string>("new");
  const [senderHandle, setSenderHandle] = useState("@solace.botanicals");
  const [senderName, setSenderName] = useState("Clara — Solace Botanicals");
  const [messageText, setMessageText] = useState(PRESETS[0].text);
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<{
    threadId: string;
    intent: string;
    stage: string;
    requiresApproval: boolean;
    approvalReason: string | null;
    reply: string;
    provider: string;
  } | null>(null);
  const [webhookStatus, setWebhookStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const webhookUrl = `${origin}/api/webhooks/instagram`;

  async function runSimulation(e: React.FormEvent) {
    e.preventDefault();
    if (!messageText.trim()) return;
    setBusy(true);
    setLastResult(null);
    try {
      const existing = threads.find((t) => t.id === targetThreadId);
      const res = await fetch("/api/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: existing?.id,
          igSenderId: existing?.igSenderId,
          senderHandle,
          senderName,
          text: messageText,
          source: "simulator",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Simulation failed");

      setLastResult({
        threadId: data.thread.id,
        intent: data.decision?.intent ?? data.thread.intent,
        stage: data.thread.stage,
        requiresApproval: data.decision?.requiresApproval ?? false,
        approvalReason: data.decision?.approvalReason ?? null,
        reply:
          data.outboundMessage?.body ??
          "(AI is paused on this thread — message logged without auto-reply.)",
        provider: data.decision?.provider ?? "paused",
      });
      await onSimulated(data.thread.id);
    } finally {
      setBusy(false);
    }
  }

  async function testMetaWebhookEndpoint() {
    setWebhookStatus("Sending Meta-formatted webhook payload...");
    const payload = {
      object: "instagram",
      entry: [
        {
          id: "17841400000000000",
          time: Math.floor(Date.now() / 1000),
          messaging: [
            {
              sender: { id: "ig_webhook_test_brand_99" },
              recipient: { id: "17841400000000000" },
              timestamp: Date.now(),
              message: {
                mid: `mid.test.${Date.now()}`,
                text: "Hi! We are PeakBrew Coffee and have a $1,900 budget for 1 Reel in Jan. Interested?",
              },
            },
          ],
        },
      ],
    };

    const res = await fetch("/api/webhooks/instagram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok) {
      setWebhookStatus(
        `Webhook processed ${data.received} event(s). Thread ${data.processed?.[0]?.threadId ?? ""} queued with approval=${data.processed?.[0]?.requiresApproval}.`
      );
      if (data.processed?.[0]?.threadId) {
        await onSimulated(data.processed[0].threadId);
      }
    } else {
      setWebhookStatus(`Webhook error (${res.status}): ${data.error}`);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: DM Simulator */}
      <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 lg:col-span-7">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-fuchsia-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Instagram DM Negotiation Simulator
          </h2>
        </div>
        <p className="text-xs text-zinc-400">
          Test how the hybrid agent classifies DMs, auto-replies to qualify
          leads, and holds pricing/usage negotiations for your approval.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setTargetThreadId("new");
                setSenderHandle(p.senderHandle);
                setSenderName(p.senderName);
                setMessageText(p.text);
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:border-fuchsia-500/50 hover:text-white"
            >
              {p.label}
            </button>
          ))}
        </div>

        <form onSubmit={runSimulation} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-zinc-400">
              Send as New Brand or Continue Existing Thread
            </span>
            <select
              value={targetThreadId}
              onChange={(e) => setTargetThreadId(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="new">+ New Inbound DM Sender</option>
              {threads.map((t) => (
                <option key={t.id} value={t.id}>
                  Continue thread: {t.brandName || t.senderName} ({t.senderHandle})
                </option>
              ))}
            </select>
          </label>

          {targetThreadId === "new" && (
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-zinc-400">Brand / Sender Handle</span>
                <input
                  value={senderHandle}
                  onChange={(e) => setSenderHandle(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-400">Brand / Contact Name</span>
                <input
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
                />
              </label>
            </div>
          )}

          <label className="block space-y-1">
            <span className="text-zinc-400">Inbound Instagram DM Text</span>
            <textarea
              rows={4}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-zinc-100 leading-relaxed"
            />
          </label>

          <button
            type="submit"
            disabled={busy || !messageText.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white hover:from-fuchsia-500 hover:to-violet-500 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {busy ? "Running Hybrid Agent..." : "Simulate Inbound DM"}
          </button>
        </form>

        {lastResult && (
          <div className="rounded-xl border border-zinc-700 bg-zinc-950 p-4 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-fuchsia-400" />
                <span className="font-semibold text-zinc-100">
                  Agent Decision ({lastResult.provider === "gemini" ? "Gemini Live" : "Offline Demo"})
                </span>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  lastResult.requiresApproval
                    ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                    : "bg-sky-500/20 text-sky-200 border border-sky-500/40"
                }`}
              >
                {lastResult.requiresApproval
                  ? "Queued for Your Approval"
                  : "Auto-Replied Instantly"}
              </span>
            </div>
            <p className="text-zinc-400">
              Intent: <strong className="text-zinc-200">{lastResult.intent}</strong> · Stage:{" "}
              <strong className="text-zinc-200">{lastResult.stage}</strong>
            </p>
            {lastResult.approvalReason && (
              <p className="text-amber-300/90">
                Guardrail: {lastResult.approvalReason}
              </p>
            )}
            <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-zinc-200 leading-relaxed">
              {lastResult.reply}
            </div>
          </div>
        )}
      </div>

      {/* Right: Meta Instagram Graph API Setup */}
      <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 lg:col-span-5">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Meta Instagram Graph API Connection
          </h2>
        </div>

        <div className="space-y-2 text-xs">
          <StatusRow
            label="Google Gemini API"
            ok={integrationStatus.geminiConfigured}
            okText={`Connected (${integrationStatus.geminiModel})`}
            offText="Offline Demo Mode (set GEMINI_API_KEY in .env)"
          />
          <StatusRow
            label="Instagram Access Token"
            ok={integrationStatus.instagramConfigured}
            okText="Live Send Enabled"
            offText="Simulator Only (set INSTAGRAM_ACCESS_TOKEN)"
          />
          <StatusRow
            label="Meta App Secret (HMAC)"
            ok={integrationStatus.metaAppSecretSet}
            okText="Signature Verification Active"
            offText="Optional (set META_APP_SECRET for prod)"
          />
          <StatusRow
            label="Telegram Bot Alerts"
            ok={integrationStatus.telegramConfigured}
            okText="Mobile Approvals Active"
            offText="Optional (set TELEGRAM_BOT_TOKEN + CHAT_ID)"
          />
        </div>

        <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs">
          <p className="font-semibold text-zinc-200">Instagram Webhook URL</p>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] text-fuchsia-300">
              {webhookUrl}
            </code>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(webhookUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-zinc-800"
            >
              <Copy className="h-3 w-3" />
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="text-[11px] text-zinc-400 pt-1">
            Subscribe to <code className="text-zinc-200">messages</code> in Meta
            App Dashboard (Instagram API with Instagram Login) using{" "}
            <code className="text-zinc-200">META_VERIFY_TOKEN</code>.
          </p>
          <p className="text-[11px] text-zinc-400">
            Telegram Bot Webhook:{" "}
            <code className="text-sky-300">{origin}/api/webhooks/telegram</code>
          </p>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={testMetaWebhookEndpoint}
            className="w-full rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/20"
          >
            Test Real Meta Webhook JSON Payload →
          </button>
          {webhookStatus && (
            <p className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-[11px] text-zinc-300">
              {webhookStatus}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusRow({
  label,
  ok,
  okText,
  offText,
}: {
  label: string;
  ok: boolean;
  okText: string;
  offText: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2">
      <span className="text-zinc-400">{label}</span>
      <span
        className={`text-right font-medium ${
          ok ? "text-emerald-300" : "text-amber-300"
        }`}
      >
        {ok ? okText : offText}
      </span>
    </div>
  );
}
