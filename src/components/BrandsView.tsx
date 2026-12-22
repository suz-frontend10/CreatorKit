"use client";

import { useState } from "react";
import { ExternalLink, Save } from "lucide-react";
import type { BrandSummary, CreatorProfile } from "@/lib/types";
import { formatMoney } from "./shared";
import { EditorialPageHeader, SectionLabel, StudioButton } from "./ui";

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

  // Detect potential duplicate brand profiles (matching normalized name or email domain)
  const potentialDuplicate = selected
    ? brands.find((b) => {
        if (b.id === selected.id) return false;
        const n1 = b.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        const n2 = selected.name.toLowerCase().replace(/[^a-z0-9]/g, "");
        return Boolean(n1 && n2 && (n1 === n2 || n1.includes(n2) || n2.includes(n1)));
      })
    : undefined;

  async function mergeWithDuplicate(sourceId: string) {
    if (!selected) return;
    setSaving(true);
    setSavedNotice(null);
    try {
      const res = await fetch("/api/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "merge",
          sourceBrandId: sourceId,
          targetBrandId: selected.id,
        }),
      });
      if (!res.ok) throw new Error("Could not merge brand records.");
      await onRefresh();
      setSavedNotice("Duplicate brand history merged.");
    } finally {
      setSaving(false);
    }
  }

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
      setSavedNotice("Relationship notes saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      <EditorialPageHeader
        eyebrow="Business address book"
        title="Brand Relationships"
        subtitle="Recorded contacts, past agreed rates, payment history, and personal notes referenced during future negotiations."
      />

      {brands.length === 0 ? (
        <div className="border-t border-b border-[#DED8CD] py-10 text-center text-sm text-[#77736C]">
          No brand relationships recorded yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Editorial Address Index */}
          <div className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] divide-y divide-[#DED8CD] lg:col-span-5 self-start">
            {brands.map((brand) => {
              const active = selected?.id === brand.id;
              return (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => selectBrand(brand)}
                  className={`w-full p-4 text-left transition-colors ${
                    active ? "bg-[#EADADD]/45" : "hover:bg-[#F7F4ED]"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="font-editorial text-[19px] text-[#292824]">
                        {brand.name}
                      </p>
                      <p className="text-[12px] text-[#77736C]">
                        {brand.handle}
                        {brand.category ? ` · ${brand.category}` : ""}
                      </p>
                    </div>
                    {brand.lastAgreedRate !== null && (
                      <span className="font-editorial text-[16px] text-[#3A543A]">
                        {formatMoney(brand.lastAgreedRate, profile.currency)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[12px] text-[#77736C]">
                    {brand.dealCount} thread(s) · {brand.agreedDealCount} agreed
                    · {brand.paidCount} paid
                    {brand.overdueCount > 0
                      ? ` · ${brand.overdueCount} overdue`
                      : ""}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Brand Dossier */}
          {selected && (
            <form
              onSubmit={saveBrand}
              className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-6 space-y-6 lg:col-span-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DED8CD] pb-4">
                <div>
                  <SectionLabel>Brand profile</SectionLabel>
                  <h2 className="mt-1 font-editorial text-[26px] text-[#292824]">
                    {selected.name}
                  </h2>
                  <p className="text-[13px] text-[#77736C]">
                    {selected.handle}
                    {selected.contactName ? ` · ${selected.contactName}` : ""}
                    {selected.category ? ` · ${selected.category}` : ""}
                  </p>
                </div>
                {selected.activeThreadIds[0] && (
                  <StudioButton
                    type="button"
                    variant="secondary"
                    onClick={() => onOpenThread(selected.activeThreadIds[0])}
                  >
                    Open correspondence
                    <ExternalLink className="h-3.5 w-3.5" />
                  </StudioButton>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 border-b border-[#DED8CD] pb-5 sm:grid-cols-3 text-sm">
                <div>
                  <p className="text-[12px] text-[#77736C]">
                    Recorded agreed value
                  </p>
                  <p className="mt-1 font-editorial text-[22px] text-[#292824]">
                    {formatMoney(selected.totalAgreedValue, profile.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-[#77736C]">Last agreed rate</p>
                  <p className="mt-1 font-editorial text-[22px] text-[#843C48]">
                    {formatMoney(selected.lastAgreedRate, profile.currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-[#77736C]">
                    Recent deliverables
                  </p>
                  <p className="mt-1 text-[13px] font-medium text-[#292824]">
                    {selected.lastDeliverables.join(", ") || "None recorded"}
                  </p>
                </div>
              </div>

              {savedNotice && (
                <div className="rounded-[7px] border border-[#C9D8C9] bg-[#EAF0EA] px-3 py-2 text-xs text-[#3A543A]">
                  {savedNotice}
                </div>
              )}

              {potentialDuplicate && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-[#E4D5BC] bg-[#F5EEE2] px-3 py-2 text-xs text-[#73521D]">
                  <span>
                    Possible duplicate record detected: <strong>{potentialDuplicate.name}</strong> ({potentialDuplicate.handle})
                  </span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => mergeWithDuplicate(potentialDuplicate.id)}
                    className="rounded-[6px] border border-[#73521D]/40 bg-[#FFFDF9] px-2.5 py-1 font-medium text-[#6B303A] hover:bg-[#EADADD]/40"
                  >
                    Merge into {selected.name}
                  </button>
                </div>
              )}

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[#292824]">Contact email</span>
                <input
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[#292824]">
                  Communication preferences
                </span>
                <input
                  value={prefs}
                  onChange={(e) => setPrefs(e.target.value)}
                  placeholder="e.g. Prefers email for briefs after DM alignment"
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[#292824]">
                  Creator relationship notes
                </span>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Record payment timeliness, revision style, or campaign notes..."
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-sm text-[#292824]"
                />
              </label>

              <StudioButton type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save notes"}
              </StudioButton>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
