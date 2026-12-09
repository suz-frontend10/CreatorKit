"use client";

import { useState } from "react";
import { Building2, ExternalLink, Save } from "lucide-react";
import type { BrandSummary, CreatorProfile } from "@/lib/types";
import { formatMoney } from "./shared";

interface BrandsViewProps {
  brands: BrandSummary[];
  profile: CreatorProfile;
  onRefresh: () => Promise<void>;
  onOpenThread: (threadId: string) => void;
}

export function BrandsView({
  brands,
  profile,
  onRefresh,
  onOpenThread,
}: BrandsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(brands[0]?.id ?? "");
  const selected = brands.find((b) => b.id === selectedId) ?? brands[0] ?? null;

  const [notes, setNotes] = useState(selected?.notes ?? "");
  const [prefs, setPrefs] = useState(
    selected?.communicationPreferences ?? ""
  );
  const [contactEmail, setContactEmail] = useState(
    selected?.contactEmail ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  function selectBrand(brand: BrandSummary) {
    setSelectedId(brand.id);
    setNotes(brand.notes ?? "");
    setPrefs(brand.communicationPreferences ?? "");
    setContactEmail(brand.contactEmail ?? "");
    setSavedNotice(null);
  }

  async function saveBrand(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      const res = await fetch("/api/brands", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selected.id,
          contactEmail: contactEmail || null,
          communicationPreferences: prefs || null,
          notes: notes || null,
        }),
      });
      if (!res.ok) throw new Error("Could not update brand record.");
      await onRefresh();
      setSavedNotice("Brand notes saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[28px] font-semibold tracking-tight text-[#202522]">
          Brands
        </h1>
        <p className="text-sm text-[#68716B]">
          Persistent relationship history, past agreed rates, and notes used as
          reference during future negotiations.
        </p>
      </div>

      {brands.length === 0 ? (
        <div className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-8 text-center text-sm text-[#68716B]">
          No brand relationships recorded yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-5">
            {brands.map((brand) => {
              const active = selected?.id === brand.id;
              return (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => selectBrand(brand)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    active
                      ? "border-[#365B4D] bg-[#E7EDE8]/60"
                      : "border-[#E2E6E1] bg-[#FFFFFF] hover:bg-[#FAFAF7]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#F0E9DE]">
                        <Building2 className="h-4 w-4 text-[#365B4D]" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#202522]">
                          {brand.name}
                        </p>
                        <p className="text-xs text-[#68716B]">{brand.handle}</p>
                      </div>
                    </div>
                    {brand.lastAgreedRate !== null && (
                      <span className="rounded-md border border-[#C9DEC9] bg-[#E8F1EB] px-2 py-0.5 text-xs font-medium text-[#2E573D]">
                        Last: {formatMoney(brand.lastAgreedRate, profile.currency)}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-[#68716B]">
                    {brand.dealCount} conversation(s) ·{" "}
                    {brand.agreedDealCount} agreed · {brand.paidCount} paid
                    {brand.overdueCount > 0
                      ? ` · ${brand.overdueCount} overdue`
                      : ""}
                  </p>
                </button>
              );
            })}
          </div>

          {selected && (
            <form
              onSubmit={saveBrand}
              className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-6 space-y-4 lg:col-span-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E2E6E1] pb-3">
                <div>
                  <h2 className="text-[18px] font-semibold text-[#202522]">
                    {selected.name}
                  </h2>
                  <p className="text-xs text-[#68716B]">
                    {selected.handle}
                    {selected.category ? ` · ${selected.category}` : ""}
                  </p>
                </div>
                {selected.activeThreadIds[0] && (
                  <button
                    type="button"
                    onClick={() => onOpenThread(selected.activeThreadIds[0])}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-1.5 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
                  >
                    Open latest conversation
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3">
                  <p className="text-[#68716B]">Total agreed value</p>
                  <p className="mt-1 text-base font-semibold text-[#202522]">
                    {formatMoney(selected.totalAgreedValue, profile.currency)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3">
                  <p className="text-[#68716B]">Last agreed rate</p>
                  <p className="mt-1 text-base font-semibold text-[#365B4D]">
                    {formatMoney(selected.lastAgreedRate, profile.currency)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3">
                  <p className="text-[#68716B]">Deliverables history</p>
                  <p className="mt-1 font-medium text-[#202522]">
                    {selected.lastDeliverables.join(", ") || "None recorded"}
                  </p>
                </div>
              </div>

              {savedNotice && (
                <div className="rounded-lg border border-[#C9DEC9] bg-[#E8F1EB] px-3 py-2 text-xs text-[#2E573D]">
                  {savedNotice}
                </div>
              )}

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[#202522]">Contact email</span>
                <input
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[#202522]">
                  Communication preferences
                </span>
                <input
                  value={prefs}
                  onChange={(e) => setPrefs(e.target.value)}
                  placeholder="e.g. Prefers email for briefs after DM alignment"
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[#202522]">
                  Creator relationship notes
                </span>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Record payment reliability, revision expectations, or past context..."
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3 text-sm text-[#202522]"
                />
              </label>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#365B4D] px-4 py-2 text-sm font-medium text-white hover:bg-[#29483C]"
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save brand notes"}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
