"use client";

import { useState } from "react";
import { Eye, Lock, Plus, Trash2 } from "lucide-react";
import type {
  CreatorProfile,
  PricingType,
  RateCardItem,
  RateItemKind,
} from "@/lib/types";
import { formatMoney } from "./shared";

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
  const [error, setError] = useState<string | null>(null);
  const [showPublicPreview, setShowPublicPreview] = useState(false);
  const [publicData, setPublicData] = useState<{
    items: Array<{
      id: string;
      name: string;
      rate: number;
      pricingType: string;
      currency: string;
      unit: string;
      description: string;
    }>;
  } | null>(null);

  const [newItem, setNewItem] = useState({
    name: "",
    code: "",
    kind: "deliverable" as RateItemKind,
    pricingType: "fixed" as PricingType,
    targetPrice: 10000,
    floorPrice: 7500,
    currency: profile.currency,
    unit: "per deliverable",
    description: "",
  });

  async function saveRateItem(item: RateCardItem) {
    setError(null);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ upsertRateItem: item }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not save rate item.");
      return;
    }
    await onRefresh();
  }

  async function addRateItem(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        upsertRateItem: {
          ...newItem,
          enabled: true,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not add rate card item.");
      return;
    }
    setNewItem({
      name: "",
      code: "",
      kind: "deliverable",
      pricingType: "fixed",
      targetPrice: 10000,
      floorPrice: 7500,
      currency: profile.currency,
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

  async function openPublicPreview() {
    const res = await fetch("/api/rate-card/public");
    if (res.ok) {
      const data = await res.json();
      setPublicData(data.rateCard);
      setShowPublicPreview(true);
    }
  }

  const deliverables = rateCard.filter((r) => r.kind === "deliverable");
  const addons = rateCard.filter((r) => r.kind === "addon");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-[#202522]">
            Rate Card
          </h1>
          <p className="text-sm text-[#68716B]">
            Deterministic pricing anchors for deliverables and commercial
            add-ons. Private floors are visible only to you.
          </p>
        </div>

        <button
          type="button"
          onClick={openPublicPreview}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#202522] hover:bg-[#F0E9DE]"
        >
          <Eye className="h-4 w-4 text-[#365B4D]" />
          Preview Brand-Facing Rate Card
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-[#EBD2D2] bg-[#F9ECEC] px-4 py-2.5 text-xs text-[#8C3B3B]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3">
            <h2 className="text-[18px] font-semibold text-[#202522]">
              Deliverables
            </h2>
            <div className="space-y-3">
              {deliverables.map((item) => (
                <RateRow
                  key={item.id}
                  item={item}
                  onSave={saveRateItem}
                  onDelete={deleteRateItem}
                />
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3">
            <h2 className="text-[18px] font-semibold text-[#202522]">
              Commercial add-ons
            </h2>
            <div className="space-y-3">
              {addons.map((item) => (
                <RateRow
                  key={item.id}
                  item={item}
                  onSave={saveRateItem}
                  onDelete={deleteRateItem}
                />
              ))}
            </div>
          </section>
        </div>

        {/* Add Custom Item */}
        <div className="space-y-4 lg:col-span-4">
          <form
            onSubmit={addRateItem}
            className="rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-5 space-y-3 text-xs"
          >
            <h2 className="text-[16px] font-semibold text-[#202522]">
              Add deliverable or add-on
            </h2>
            <label className="block space-y-1">
              <span className="text-[#68716B]">Name</span>
              <input
                required
                placeholder="e.g. Extended Licensing (90d)"
                value={newItem.name}
                onChange={(e) =>
                  setNewItem({ ...newItem, name: e.target.value })
                }
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-[#68716B]">Category</span>
                <select
                  value={newItem.kind}
                  onChange={(e) =>
                    setNewItem({
                      ...newItem,
                      kind: e.target.value as RateItemKind,
                    })
                  }
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-2 text-sm text-[#202522]"
                >
                  <option value="deliverable">Deliverable</option>
                  <option value="addon">Commercial add-on</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#68716B]">Pricing type</span>
                <select
                  value={newItem.pricingType}
                  onChange={(e) =>
                    setNewItem({
                      ...newItem,
                      pricingType: e.target.value as PricingType,
                    })
                  }
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-2 text-sm text-[#202522]"
                >
                  <option value="fixed">Fixed amount</option>
                  <option value="percent">% of base rate</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-[#68716B]">Code</span>
                <input
                  required
                  placeholder="EXT_LICENSE"
                  value={newItem.code}
                  onChange={(e) =>
                    setNewItem({ ...newItem, code: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#68716B]">Currency</span>
                <select
                  value={newItem.currency}
                  onChange={(e) =>
                    setNewItem({ ...newItem, currency: e.target.value })
                  }
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-2.5 py-2 text-sm text-[#202522]"
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="text-[#68716B]">
                  Target ({newItem.pricingType === "percent" ? "%" : newItem.currency})
                </span>
                <input
                  type="number"
                  min={0}
                  value={newItem.targetPrice}
                  onChange={(e) =>
                    setNewItem({
                      ...newItem,
                      targetPrice: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#68716B]">Private floor</span>
                <input
                  type="number"
                  min={0}
                  value={newItem.floorPrice}
                  onChange={(e) =>
                    setNewItem({
                      ...newItem,
                      floorPrice: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#7C5D26]"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-[#68716B]">Unit label</span>
              <input
                value={newItem.unit}
                onChange={(e) =>
                  setNewItem({ ...newItem, unit: e.target.value })
                }
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[#68716B]">Notes</span>
              <input
                value={newItem.description}
                onChange={(e) =>
                  setNewItem({ ...newItem, description: e.target.value })
                }
                className="w-full rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] px-3 py-2 text-sm text-[#202522]"
              />
            </label>
            <button
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#365B4D] px-4 py-2 text-sm font-medium text-white hover:bg-[#29483C]"
            >
              <Plus className="h-4 w-4" />
              Add to Rate Card
            </button>
          </form>

          <div className="rounded-xl border border-[#EADCC2] bg-[#F7F1E5] p-4 text-xs text-[#7C5D26] space-y-1">
            <p className="flex items-center gap-1.5 font-semibold">
              <Lock className="h-3.5 w-3.5" />
              Private Floor Protection
            </p>
            <p>
              Private floor rates are excluded from public rate-card endpoints,
              outbound drafts, and AI prompts.
            </p>
          </div>
        </div>
      </div>

      {/* Public Rate Card Preview Modal */}
      {showPublicPreview && publicData && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#202522]/40 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-[#E2E6E1] bg-[#FFFFFF] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E6E1] pb-3">
              <div>
                <h2 className="text-[18px] font-semibold text-[#202522]">
                  Brand-facing rate card preview
                </h2>
                <p className="text-xs text-[#68716B]">
                  Only approved public target rates are included. Private floors
                  are omitted.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPublicPreview(false)}
                className="rounded-lg border border-[#E2E6E1] px-3 py-1.5 text-xs font-medium text-[#202522]"
              >
                Close
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#E2E6E1]">
              {publicData.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-[#202522]">{item.name}</p>
                    <p className="text-xs text-[#68716B]">{item.unit}</p>
                  </div>
                  <span className="font-semibold text-[#365B4D]">
                    {item.pricingType === "percent"
                      ? `+${item.rate}%`
                      : formatMoney(item.rate, item.currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RateRow({
  item,
  onSave,
  onDelete,
}: {
  item: RateCardItem;
  onSave: (item: RateCardItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(item);
  const [saving, setSaving] = useState(false);

  const dirty =
    draft.targetPrice !== item.targetPrice ||
    draft.floorPrice !== item.floorPrice ||
    draft.enabled !== item.enabled;

  return (
    <div className="rounded-lg border border-[#E2E6E1] bg-[#FAFAF7] p-3.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
            className="h-4 w-4 accent-[#365B4D]"
          />
          <div>
            <p className="text-sm font-medium text-[#202522]">{draft.name}</p>
            <p className="text-xs text-[#68716B]">
              {draft.unit}
              {draft.pricingType === "percent" ? " · Percentage add-on" : ""}
            </p>
          </div>
        </label>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-[#68716B]">
            Target ({draft.pricingType === "percent" ? "%" : draft.currency})
            <input
              type="number"
              min={0}
              value={draft.targetPrice}
              onChange={(e) =>
                setDraft({ ...draft, targetPrice: Number(e.target.value) })
              }
              className="w-24 rounded-lg border border-[#E2E6E1] bg-[#FFFFFF] px-2.5 py-1.5 text-right text-sm text-[#202522]"
            />
          </label>
          <label className="flex items-center gap-1.5 text-[#7C5D26]">
            Floor (private)
            <input
              type="number"
              min={0}
              value={draft.floorPrice}
              onChange={(e) =>
                setDraft({ ...draft, floorPrice: Number(e.target.value) })
              }
              className="w-24 rounded-lg border border-[#EADCC2] bg-[#F7F1E5] px-2.5 py-1.5 text-right text-sm text-[#7C5D26]"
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
              className="min-h-[34px] rounded-lg bg-[#365B4D] px-3 py-1 text-xs font-medium text-white hover:bg-[#29483C]"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            aria-label={`Remove ${item.name}`}
            className="rounded p-1.5 text-[#68716B] hover:text-[#8C3B3B]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {draft.description && (
        <p className="pl-6 text-xs text-[#68716B]">{draft.description}</p>
      )}
    </div>
  );
}
