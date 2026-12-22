"use client";

import { useState } from "react";
import { Check, FileText, X } from "lucide-react";
import type { ImportedBriefPreview } from "@/lib/importer";
import { SectionLabel, StudioButton } from "./ui";

interface ImportBriefModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (threadId: string) => Promise<void>;
}

export function ImportBriefModal({
  open,
  onClose,
  onImported,
}: ImportBriefModalProps) {
  const [rawText, setRawText] = useState("");
  const [preview, setPreview] = useState<ImportedBriefPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function extract() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "extract", rawText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not parse brief.");
        return;
      }
      setPreview(data.preview);
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "commit", preview }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save imported collaboration.");
        return;
      }
      setRawText("");
      setPreview(null);
      await onImported(data.thread.id);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import Brief or Email"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#292824]/40 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-[14px] border border-[#DED8CD] bg-[#FFFDF9] p-5 sm:rounded-[12px] sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#DED8CD] pb-3">
          <div>
            <SectionLabel>Brief &amp; email import</SectionLabel>
            <h2 className="mt-1 font-editorial text-[22px] text-[#292824]">
              Extract collaboration terms
            </h2>
            <p className="mt-0.5 text-[12px] text-[#77736C]">
              Paste an agency email or brief for review. CreatorKit never auto-confirms a deal from imported text.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[7px] border border-[#DED8CD] text-[#77736C] hover:text-[#292824]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!preview ? (
          <div className="space-y-3 text-[13px]">
            <textarea
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste brand email, campaign brief, deliverables, usage rights, exclusivity window, budget, or dates..."
              className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-[#292824]"
            />
            {error && (
              <p className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-3 py-2 text-[12px] text-[#822C2F]">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <StudioButton variant="ghost" onClick={onClose}>
                Cancel
              </StudioButton>
              <StudioButton onClick={extract} disabled={busy || !rawText.trim()}>
                <FileText className="h-4 w-4" />
                {busy ? "Extracting..." : "Extract for review"}
              </StudioButton>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-[13px]">
            <div className="rounded-[8px] border border-[#DED8CD] bg-[#F7F4ED] p-3.5 space-y-2">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#77736C]">
                Suitability &amp; conflict check
              </p>
              <p className="font-medium text-[#292824]">
                {preview.suitability.label}
              </p>
              {preview.suitability.reasons.map((r, i) => (
                <p key={i} className="text-[12px] text-[#77736C]">
                  • {r}
                </p>
              ))}
              {preview.warnings.map((w, i) => (
                <p key={i} className="text-[12px] text-[#73521D]">
                  Note: {w}
                </p>
              ))}
              {preview.duplicateMatch && (
                <p className="rounded-[6px] border border-[#E5C8C9] bg-[#F7E8E8] px-2.5 py-1.5 text-[12px] text-[#822C2F]">
                  Possible duplicate of existing thread with{" "}
                  <strong>{preview.duplicateMatch.brandName}</strong>:{" "}
                  {preview.duplicateMatch.reason}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                {Object.entries(preview.provenance).map(([field, source]) => (
                  <span
                    key={field}
                    className={`rounded-[5px] border px-2 py-0.5 ${
                      source === "brand_stated"
                        ? "border-[#C9D8C9] bg-[#EAF0EA] text-[#3A543A]"
                        : source === "inferred"
                          ? "border-[#E4D5BC] bg-[#F5EEE2] text-[#73521D]"
                          : "border-[#DED8CD] bg-[#FFFDF9] text-[#77736C]"
                    }`}
                  >
                    {field}: {source.replace("_", " ")}
                  </span>
                ))}
              </div>
              {preview.clarifyingQuestions.length > 0 && (
                <div className="border-t border-[#DED8CD] pt-2">
                  <p className="text-[11px] font-medium text-[#292824]">
                    Suggested clarification questions:
                  </p>
                  {preview.clarifyingQuestions.map((q, i) => (
                    <p key={i} className="text-[11px] text-[#77736C]">
                      – {q}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Brand name</span>
                <input
                  value={preview.brandName ?? ""}
                  onChange={(e) =>
                    setPreview({ ...preview, brandName: e.target.value || null })
                  }
                  className="min-h-[42px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Contact email</span>
                <input
                  value={preview.contactEmail ?? ""}
                  onChange={(e) =>
                    setPreview({
                      ...preview,
                      contactEmail: e.target.value || null,
                    })
                  }
                  className="min-h-[42px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">
                  Proposed budget
                </span>
                <input
                  type="number"
                  value={preview.proposedBudget ?? ""}
                  onChange={(e) =>
                    setPreview({
                      ...preview,
                      proposedBudget: e.target.value
                        ? Number(e.target.value)
                        : null,
                    })
                  }
                  className="min-h-[42px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Timeline</span>
                <input
                  value={preview.timeline ?? ""}
                  onChange={(e) =>
                    setPreview({ ...preview, timeline: e.target.value || null })
                  }
                  className="min-h-[42px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Usage rights</span>
                <input
                  value={preview.usageRightsRequested ?? ""}
                  onChange={(e) =>
                    setPreview({
                      ...preview,
                      usageRightsRequested: e.target.value || null,
                    })
                  }
                  className="min-h-[42px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">
                  Exclusivity window
                </span>
                <input
                  value={preview.exclusivityRequested ?? ""}
                  onChange={(e) =>
                    setPreview({
                      ...preview,
                      exclusivityRequested: e.target.value || null,
                    })
                  }
                  className="min-h-[42px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
            </div>

            {error && (
              <p className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-3 py-2 text-[12px] text-[#822C2F]">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DED8CD] pt-3">
              <StudioButton
                variant="secondary"
                onClick={() => setPreview(null)}
              >
                Back to text
              </StudioButton>
              <StudioButton onClick={commit} disabled={busy}>
                <Check className="h-4 w-4" />
                {busy ? "Saving..." : "Save for review"}
              </StudioButton>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
