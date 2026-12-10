"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { SectionLabel, StudioButton } from "./ui";

interface NewInquiryModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (threadId: string) => Promise<void>;
}

export function NewInquiryModal({
  open,
  onClose,
  onCreated,
}: NewInquiryModalProps) {
  const [senderName, setSenderName] = useState("");
  const [senderHandle, setSenderHandle] = useState("");
  const [text, setText] = useState("");
  const [isDemo, setIsDemo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function loadDemoTemplate() {
    setSenderName("Solace Botanicals");
    setSenderHandle("@solace.botanicals");
    setText(
      "Hi! We're launching a skincare serum next month and would love 1 Instagram Reel + 1 Story Set with 30-day whitelisting. Our budget is ₹22,000 — can we move forward?"
    );
    setIsDemo(true);
  }

  async function submit() {
    if (!text.trim()) {
      setError("Please paste or write the brand inquiry message.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderName: senderName.trim() || "Brand Inquiry",
          senderHandle: senderHandle.trim() || "@brand.inquiry",
          text: text.trim(),
          isDemo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create brand inquiry.");
        return;
      }
      setSenderName("");
      setSenderHandle("");
      setText("");
      setIsDemo(false);
      await onCreated(data.thread.id);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New Brand Inquiry"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#292824]/40 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[14px] border border-[#DED8CD] bg-[#FFFDF9] p-5 sm:rounded-[12px] sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DED8CD] pb-3">
          <div>
            <SectionLabel>Manual inquiry entry</SectionLabel>
            <h2 className="mt-1 font-editorial text-[22px] text-[#292824]">
              Add a brand inquiry
            </h2>
            <p className="mt-0.5 text-[12px] text-[#77736C]">
              Works immediately without connecting Instagram. Your assistant will extract terms and prepare a draft.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new inquiry dialog"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[7px] border border-[#DED8CD] text-[#77736C] hover:text-[#292824]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-[13px]">
          <label className="block space-y-1">
            <span className="font-medium text-[#292824]">Brand or contact name</span>
            <input
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="e.g. Aroma Coffee Co."
              className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-medium text-[#292824]">Instagram handle</span>
            <input
              value={senderHandle}
              onChange={(e) => setSenderHandle(e.target.value)}
              placeholder="@aromacoffee"
              className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
            />
          </label>
        </div>

        <label className="block space-y-1 text-[13px]">
          <span className="font-medium text-[#292824]">DM or proposal text</span>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the brand's DM here (deliverables, budget, usage rights, dates)..."
            className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-[#292824]"
          />
        </label>

        {isDemo && (
          <p className="rounded-[6px] border border-[#DED8CD] bg-[#EAE4D8] px-3 py-1.5 text-[12px] text-[#292824]">
            Marked as a demonstration scenario so it stays clearly labeled in your studio.
          </p>
        )}

        {error && (
          <p className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-3 py-2 text-[12px] text-[#822C2F]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DED8CD] pt-3">
          <StudioButton variant="secondary" onClick={loadDemoTemplate}>
            Fill demo example
          </StudioButton>
          <div className="flex items-center gap-2">
            <StudioButton variant="ghost" onClick={onClose}>
              Cancel
            </StudioButton>
            <StudioButton onClick={submit} disabled={busy || !text.trim()}>
              <Plus className="h-4 w-4" />
              {busy ? "Analyzing..." : "Analyze inquiry"}
            </StudioButton>
          </div>
        </div>
      </div>
    </div>
  );
}
