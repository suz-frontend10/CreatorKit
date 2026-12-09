"use client";

import { useMemo, useState } from "react";
import { Eye, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { calculateDeterministicPricing } from "@/lib/pricing";
import type {
  CreatorProfile,
  PricingType,
  RateCardItem,
  RateItemKind,
} from "@/lib/types";
import { formatMoney } from "./shared";
import { EditorialPageHeader, SectionLabel, StudioButton } from "./ui";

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
  const [editingItem, setEditingItem] = useState<RateCardItem | null>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);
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

  // Compact deterministic pricing preview
  const [previewScope, setPreviewScope] = useState(
    "1 Instagram Reel + 1 Story Set + 30-day whitelisting"
  );
  const previewCalc = useMemo(
    () =>
      calculateDeterministicPricing({
        text: previewScope,
        rateCard,
        currency: profile.currency,
      }),
    [previewScope, rateCard, profile.currency]
  );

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
      return false;
    }
    await onRefresh();
    return true;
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
      setError(data.error || "Could not add item.");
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
    setShowAddDialog(false);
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

  // Editorial section grouping
  const contentCreation = rateCard.filter(
    (r) =>
      r.kind === "deliverable" &&
      ["IG_REEL", "IG_STORY_SET", "IG_STORY", "IG_CAROUSEL", "IG_STATIC"].includes(
        r.code
      )
  );
  const additionalDeliverables = rateCard.filter(
    (r) =>
      r.kind === "deliverable" &&
      !["IG_REEL", "IG_STORY_SET", "IG_STORY", "IG_CAROUSEL", "IG_STATIC"].includes(
        r.code
      )
  );
  const usageRights = rateCard.filter(
    (r) =>
      r.kind === "addon" &&
      (r.code.includes("USAGE") || r.code.includes("WHITELIST"))
  );
  const exclusivity = rateCard.filter(
    (r) => r.kind === "addon" && r.code.includes("EXCLUSIVITY")
  );
  const additionalServices = rateCard.filter(
    (r) =>
      r.kind === "addon" &&
      !r.code.includes("USAGE") &&
      !r.code.includes("WHITELIST") &&
      !r.code.includes("EXCLUSIVITY")
  );

  return (
    <div className="space-y-8">
      <EditorialPageHeader
        eyebrow="Personal pricing studio"
        title="Rate Card"
        subtitle={`Prepared for ${profile.displayName} (${profile.handle}) · ${profile.followers.toLocaleString()} followers · ~${profile.avgReelViews.toLocaleString()} avg Reel views.`}
        action={
          <div className="flex flex-wrap gap-2">
            <StudioButton variant="secondary" onClick={openPublicPreview}>
              <Eye className="h-4 w-4" />
              Public preview
            </StudioButton>
            <StudioButton onClick={() => setShowAddDialog(true)}>
              <Plus className="h-4 w-4" />
              Add item
            </StudioButton>
          </div>
        }
      />

      {error && (
        <div className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-4 py-2.5 text-xs text-[#822C2F]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Left: Editorial Pricing Document */}
        <div className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-6 sm:p-8 space-y-8 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DED8CD] pb-4 text-[12px]">
            <span className="text-[#77736C]">
              Target rates are anchored in negotiations.
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#73521D]">
              <Lock className="h-3.5 w-3.5" />
              Minimum floors are confidential — visible only to you
            </span>
          </div>

          <PricingSection
            title="Content creation"
            items={contentCreation}
            onEdit={setEditingItem}
            onDelete={deleteRateItem}
          />

          {additionalDeliverables.length > 0 && (
            <PricingSection
              title="Additional deliverables"
              items={additionalDeliverables}
              onEdit={setEditingItem}
              onDelete={deleteRateItem}
            />
          )}

          {usageRights.length > 0 && (
            <PricingSection
              title="Usage rights"
              items={usageRights}
              onEdit={setEditingItem}
              onDelete={deleteRateItem}
            />
          )}

          {exclusivity.length > 0 && (
            <PricingSection
              title="Exclusivity"
              items={exclusivity}
              onEdit={setEditingItem}
              onDelete={deleteRateItem}
            />
          )}

          {additionalServices.length > 0 && (
            <PricingSection
              title="Additional services"
              items={additionalServices}
              onEdit={setEditingItem}
              onDelete={deleteRateItem}
            />
          )}
        </div>

        {/* Right: Deterministic Pricing Preview */}
        <aside className="space-y-6 lg:col-span-4">
          <div className="rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-5 space-y-4">
            <SectionLabel>Deterministic quote estimator</SectionLabel>
            <p className="text-[13px] leading-relaxed text-[#77736C]">
              Preview how package totals are calculated directly from your rate
              card.
            </p>
            <textarea
              rows={3}
              aria-label="Scope to estimate"
              value={previewScope}
              onChange={(e) => setPreviewScope(e.target.value)}
              className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] p-3 text-[13px] text-[#292824]"
            />

            <div className="divide-y divide-[#DED8CD] text-[13px]">
              {previewCalc.lineItems.map((line) => (
                <div
                  key={line.label}
                  className="flex items-baseline justify-between py-2"
                >
                  <span className="text-[#77736C]">
                    {line.quantity > 1
                      ? `${line.quantity}x ${line.label}`
                      : line.label}
                  </span>
                  <span className="font-medium text-[#292824]">
                    {formatMoney(line.targetAmount, profile.currency)}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-[#DED8CD] pt-3 space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-[12px] text-[#77736C]">
                  Target quotation
                </span>
                <span className="font-editorial text-[24px] text-[#843C48]">
                  {formatMoney(previewCalc.targetTotal, profile.currency)}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[12px] text-[#73521D]">
                  Confidential minimum
                </span>
                <span className="font-editorial text-[18px] text-[#73521D]">
                  {formatMoney(previewCalc.floorTotal, profile.currency)}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Focused Edit Dialog */}
      {editingItem && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#292824]/35 p-4"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await saveRateItem(editingItem);
              if (ok) setEditingItem(null);
            }}
            className="w-full max-w-md rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-6 space-y-4 text-xs"
          >
            <h2 className="font-editorial text-[22px] text-[#292824]">
              Edit {editingItem.name}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="font-medium text-[#292824]">
                  Target (
                  {editingItem.pricingType === "percent"
                    ? "%"
                    : editingItem.currency}
                  )
                </span>
                <input
                  type="number"
                  min={0}
                  value={editingItem.targetPrice}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      targetPrice: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#73521D]">
                  Confidential floor
                </span>
                <input
                  type="number"
                  min={0}
                  value={editingItem.floorPrice}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      floorPrice: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-[7px] border border-[#E4D5BC] bg-[#F5EEE2] px-3 py-2 text-sm text-[#73521D]"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-medium text-[#292824]">Unit</span>
              <input
                value={editingItem.unit}
                onChange={(e) =>
                  setEditingItem({ ...editingItem, unit: e.target.value })
                }
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-[#292824]">Description</span>
              <input
                value={editingItem.description}
                onChange={(e) =>
                  setEditingItem({
                    ...editingItem,
                    description: e.target.value,
                  })
                }
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
              />
            </label>
            <label className="flex items-center gap-2 text-[#292824]">
              <input
                type="checkbox"
                checked={editingItem.enabled}
                onChange={(e) =>
                  setEditingItem({
                    ...editingItem,
                    enabled: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[#843C48]"
              />
              Include in active rate card
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <StudioButton
                type="button"
                variant="secondary"
                onClick={() => setEditingItem(null)}
              >
                Cancel
              </StudioButton>
              <StudioButton type="submit">Save changes</StudioButton>
            </div>
          </form>
        </div>
      )}

      {/* Add Item Dialog */}
      {showAddDialog && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#292824]/35 p-4"
        >
          <form
            onSubmit={addRateItem}
            className="w-full max-w-md rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-6 space-y-3 text-xs"
          >
            <h2 className="font-editorial text-[22px] text-[#292824]">
              Add pricing item
            </h2>
            <label className="block space-y-1">
              <span className="font-medium text-[#292824]">Name</span>
              <input
                required
                placeholder="e.g. Extended Licensing (90d)"
                value={newItem.name}
                onChange={(e) =>
                  setNewItem({ ...newItem, name: e.target.value })
                }
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-medium text-[#292824]">Category</span>
                <select
                  value={newItem.kind}
                  onChange={(e) =>
                    setNewItem({
                      ...newItem,
                      kind: e.target.value as RateItemKind,
                    })
                  }
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 py-2 text-sm text-[#292824]"
                >
                  <option value="deliverable">Deliverable</option>
                  <option value="addon">Commercial add-on</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#292824]">Pricing type</span>
                <select
                  value={newItem.pricingType}
                  onChange={(e) =>
                    setNewItem({
                      ...newItem,
                      pricingType: e.target.value as PricingType,
                    })
                  }
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 py-2 text-sm text-[#292824]"
                >
                  <option value="fixed">Fixed amount</option>
                  <option value="percent">% of base rate</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-medium text-[#292824]">Code</span>
                <input
                  required
                  placeholder="EXT_LICENSE"
                  value={newItem.code}
                  onChange={(e) =>
                    setNewItem({ ...newItem, code: e.target.value })
                  }
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#292824]">Currency</span>
                <select
                  value={newItem.currency}
                  onChange={(e) =>
                    setNewItem({ ...newItem, currency: e.target.value })
                  }
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-2.5 py-2 text-sm text-[#292824]"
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
                <span className="font-medium text-[#292824]">Target</span>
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
                  className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-[#73521D]">
                  Confidential floor
                </span>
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
                  className="w-full rounded-[7px] border border-[#E4D5BC] bg-[#F5EEE2] px-3 py-2 text-sm text-[#73521D]"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-medium text-[#292824]">Unit</span>
              <input
                value={newItem.unit}
                onChange={(e) =>
                  setNewItem({ ...newItem, unit: e.target.value })
                }
                className="w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 py-2 text-sm text-[#292824]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <StudioButton
                type="button"
                variant="secondary"
                onClick={() => setShowAddDialog(false)}
              >
                Cancel
              </StudioButton>
              <StudioButton type="submit">Add item</StudioButton>
            </div>
          </form>
        </div>
      )}

      {/* Public Preview Modal */}
      {showPublicPreview && publicData && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#292824]/35 p-4"
        >
          <div className="w-full max-w-lg rounded-[10px] border border-[#DED8CD] bg-[#FFFDF9] p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-[#DED8CD] pb-3">
              <div>
                <SectionLabel>Brand-facing preview</SectionLabel>
                <h2 className="mt-1 font-editorial text-[22px] text-[#292824]">
                  {profile.displayName} · Rate Card
                </h2>
                <p className="text-[12px] text-[#77736C]">
                  Confidential floor rates are excluded from this view.
                </p>
              </div>
              <StudioButton
                variant="secondary"
                onClick={() => setShowPublicPreview(false)}
              >
                Close
              </StudioButton>
            </div>
            <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#DED8CD]">
              {publicData.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-baseline justify-between py-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-[#292824]">{item.name}</p>
                    <p className="text-xs text-[#77736C]">{item.unit}</p>
                  </div>
                  <span className="font-editorial text-[19px] text-[#843C48]">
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

function PricingSection({
  title,
  items,
  onEdit,
  onDelete,
}: {
  title: string;
  items: RateCardItem[];
  onEdit: (item: RateCardItem) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-editorial text-[22px] text-[#292824]">{title}</h2>
      <div className="divide-y divide-[#DED8CD] border-t border-[#DED8CD]">
        {items.map((item) => (
          <div
            key={item.id}
            className={`flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
              !item.enabled ? "opacity-55" : ""
            }`}
          >
            <div className="min-w-0 pr-4">
              <p className="text-[14px] font-medium text-[#292824]">
                {item.name}
                {!item.enabled && (
                  <span className="ml-2 text-[11px] text-[#77736C]">
                    (Paused)
                  </span>
                )}
              </p>
              <p className="text-[12px] text-[#77736C]">
                {item.unit}
                {item.description ? ` — ${item.description}` : ""}
              </p>
            </div>

            <div className="flex items-center justify-between gap-5 sm:justify-end">
              <div className="text-right">
                <p className="font-editorial text-[20px] text-[#292824]">
                  {item.pricingType === "percent"
                    ? `+${item.targetPrice}%`
                    : formatMoney(item.targetPrice, item.currency)}
                </p>
                <p className="text-[11px] text-[#73521D]">
                  Confidential floor:{" "}
                  {item.pricingType === "percent"
                    ? `+${item.floorPrice}%`
                    : formatMoney(item.floorPrice, item.currency)}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  aria-label={`Edit ${item.name}`}
                  className="rounded-[6px] p-1.5 text-[#77736C] hover:bg-[#EAE4D8] hover:text-[#292824]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  aria-label={`Remove ${item.name}`}
                  className="rounded-[6px] p-1.5 text-[#77736C] hover:bg-[#F7E8E8] hover:text-[#822C2F]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
