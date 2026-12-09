"use client";

import { useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import type { CreatorProfile, RateCardItem } from "@/lib/types";

interface RateCardViewProps {
  profile: CreatorProfile;
  rateCard: RateCardItem[];
  onRefresh: () => Promise<void>;
}

export function RateCardView({
  profile,
  rateCard,
  onRefresh,
}: RateCardViewProps) {
  const [form, setForm] = useState<CreatorProfile>(profile);
  const [disallowedText, setDisallowedText] = useState(
    profile.disallowedCategories.join(", ")
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [newRate, setNewRate] = useState({
    name: "",
    code: "",
    targetPrice: 500,
    floorPrice: 350,
    unit: "per deliverable",
    description: "",
  });

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setSaveNotice(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: {
            handle: form.handle,
            displayName: form.displayName,
            niche: form.niche,
            followers: Number(form.followers),
            avgReelViews: Number(form.avgReelViews),
            engagementRate: Number(form.engagementRate),
            currency: form.currency,
            voiceTone: form.voiceTone,
            paymentTerms: form.paymentTerms,
            disallowedCategories: disallowedText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            autoReplyInitialQualification: form.autoReplyInitialQualification,
            autoReplyNonDeals: form.autoReplyNonDeals,
            acceptGiftedCollabs: form.acceptGiftedCollabs,
            barterMinValue: Number(form.barterMinValue),
          },
        }),
      });
      if (!res.ok) throw new Error("Failed to save creator profile");
      await onRefresh();
      setSaveNotice("Creator profile & guardrails saved.");
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : "Error saving");
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveRateItem(item: RateCardItem) {
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ upsertRateItem: item }),
    });
    await onRefresh();
  }

  async function addRateItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newRate.name.trim() || !newRate.code.trim()) return;
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        upsertRateItem: {
          ...newRate,
          enabled: true,
        },
      }),
    });
    setNewRate({
      name: "",
      code: "",
      targetPrice: 500,
      floorPrice: 350,
      unit: "per deliverable",
      description: "",
    });
    await onRefresh();
  }

  async function deleteRateItem(id: string) {
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deleteRateItemId: id }),
    });
    await onRefresh();
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Creator Persona & Hybrid Guardrails */}
      <form
        onSubmit={saveProfile}
        className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 lg:col-span-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-100">
            Creator Persona & Hybrid Guardrails
          </h2>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {savingProfile ? "Saving..." : "Save Settings"}
          </button>
        </div>

        {saveNotice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {saveNotice}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-zinc-400">Display Name</span>
            <input
              value={form.displayName}
              onChange={(e) =>
                setForm({ ...form, displayName: e.target.value })
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-400">Instagram Handle</span>
            <input
              value={form.handle}
              onChange={(e) => setForm({ ...form, handle: e.target.value })}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="col-span-2 space-y-1">
            <span className="text-zinc-400">Content Niche</span>
            <input
              value={form.niche}
              onChange={(e) => setForm({ ...form, niche: e.target.value })}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-400">Followers</span>
            <input
              type="number"
              value={form.followers}
              onChange={(e) =>
                setForm({ ...form, followers: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-400">Avg Reel Views</span>
            <input
              type="number"
              value={form.avgReelViews}
              onChange={(e) =>
                setForm({ ...form, avgReelViews: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-400">Engagement Rate (%)</span>
            <input
              type="number"
              step="0.1"
              value={form.engagementRate}
              onChange={(e) =>
                setForm({ ...form, engagementRate: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-400">Currency</span>
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
            >
              <option value="USD">USD ($)</option>
              <option value="INR">INR (₹)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-zinc-400">Creator Voice & Tone</span>
          <textarea
            rows={2}
            value={form.voiceTone}
            onChange={(e) => setForm({ ...form, voiceTone: e.target.value })}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-zinc-100"
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-zinc-400">Standard Payment Terms</span>
          <input
            value={form.paymentTerms}
            onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-zinc-400">
            Disallowed Brand Categories (comma-separated)
          </span>
          <input
            value={disallowedText}
            onChange={(e) => setDisallowedText(e.target.value)}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100"
          />
        </label>

        <div className="space-y-2.5 border-t border-zinc-800 pt-3 text-xs">
          <p className="font-semibold text-zinc-300">Hybrid Automation Rules</p>
          <label className="flex items-center justify-between gap-3">
            <span className="text-zinc-300">
              Auto-reply to initial brand qualification (no pricing quoted)
            </span>
            <input
              type="checkbox"
              checked={form.autoReplyInitialQualification}
              onChange={(e) =>
                setForm({
                  ...form,
                  autoReplyInitialQualification: e.target.checked,
                })
              }
              className="h-4 w-4 accent-fuchsia-500"
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-zinc-300">
              Auto-reply to friendly fan / non-deal DMs
            </span>
            <input
              type="checkbox"
              checked={form.autoReplyNonDeals}
              onChange={(e) =>
                setForm({ ...form, autoReplyNonDeals: e.target.checked })
              }
              className="h-4 w-4 accent-fuchsia-500"
            />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-zinc-300">
              Min product value for gifted-only collabs ({form.currency})
            </span>
            <input
              type="number"
              value={form.barterMinValue}
              onChange={(e) =>
                setForm({ ...form, barterMinValue: Number(e.target.value) })
              }
              className="w-24 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-right text-zinc-100"
            />
          </label>
        </div>
      </form>

      {/* Right: Deliverable Rate Card */}
      <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 lg:col-span-7">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100">
            Deliverable Rate Card (Target vs Private Floor)
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            The AI agent anchors quotes to your Target Rate and never accepts or
            reveals your private Floor Price.
          </p>
        </div>

        <div className="space-y-3">
          {rateCard.map((item) => (
            <RateRow
              key={item.id}
              item={item}
              currency={profile.currency}
              onSave={saveRateItem}
              onDelete={deleteRateItem}
            />
          ))}
        </div>

        <form
          onSubmit={addRateItem}
          className="rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 p-4 space-y-3"
        >
          <p className="text-xs font-semibold text-zinc-300">
            Add Deliverable / Add-on
          </p>
          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <input
              placeholder="Name (e.g. Link in Bio)"
              value={newRate.name}
              onChange={(e) => setNewRate({ ...newRate, name: e.target.value })}
              className="col-span-2 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
            />
            <input
              placeholder="Code (e.g. LINK_BIO)"
              value={newRate.code}
              onChange={(e) => setNewRate({ ...newRate, code: e.target.value })}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
            />
            <input
              placeholder="Unit (e.g. per 30d)"
              value={newRate.unit}
              onChange={(e) => setNewRate({ ...newRate, unit: e.target.value })}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
            />
            <input
              type="number"
              placeholder="Target"
              value={newRate.targetPrice}
              onChange={(e) =>
                setNewRate({ ...newRate, targetPrice: Number(e.target.value) })
              }
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
            />
            <input
              type="number"
              placeholder="Floor"
              value={newRate.floorPrice}
              onChange={(e) =>
                setNewRate({ ...newRate, floorPrice: Number(e.target.value) })
              }
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
            />
            <input
              placeholder="Short description"
              value={newRate.description}
              onChange={(e) =>
                setNewRate({ ...newRate, description: e.target.value })
              }
              className="col-span-2 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-zinc-100"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Add to Rate Card
          </button>
        </form>
      </div>
    </div>
  );
}

function RateRow({
  item,
  currency,
  onSave,
  onDelete,
}: {
  item: RateCardItem;
  currency: string;
  onSave: (item: RateCardItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(item);
  const [saving, setSaving] = useState(false);

  const dirty =
    draft.targetPrice !== item.targetPrice ||
    draft.floorPrice !== item.floorPrice ||
    draft.enabled !== item.enabled ||
    draft.name !== item.name;

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
            className="h-4 w-4 accent-fuchsia-500"
          />
          <div>
            <p className="text-xs font-semibold text-zinc-100">{draft.name}</p>
            <p className="text-[11px] text-zinc-500">
              {draft.code} · {draft.unit}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label className="flex items-center gap-1 text-zinc-400">
            Target ({currency})
            <input
              type="number"
              value={draft.targetPrice}
              onChange={(e) =>
                setDraft({ ...draft, targetPrice: Number(e.target.value) })
              }
              className="w-20 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-right text-zinc-100"
            />
          </label>
          <label className="flex items-center gap-1 text-zinc-400">
            Floor
            <input
              type="number"
              value={draft.floorPrice}
              onChange={(e) =>
                setDraft({ ...draft, floorPrice: Number(e.target.value) })
              }
              className="w-20 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-right text-amber-200"
            />
          </label>
          {dirty && (
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                await onSave(draft);
                setSaving(false);
              }}
              className="rounded-lg bg-fuchsia-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-fuchsia-500"
            >
              {saving ? "..." : "Save"}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            title="Remove rate item"
            className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-800 hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {draft.description && (
        <p className="text-[11px] text-zinc-400 pl-6">{draft.description}</p>
      )}
    </div>
  );
}
