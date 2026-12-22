"use client";

import { useState } from "react";
import { ArrowRight, Check, X } from "lucide-react";
import type { AutomationMode, CreatorProfile, RateCardItem } from "@/lib/types";
import { SectionLabel, StudioButton } from "./ui";

interface OnboardingModalProps {
  open: boolean;
  profile: CreatorProfile;
  rateCard: RateCardItem[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onOpenNewInquiry: () => void;
}

export function OnboardingModal({
  open,
  profile,
  rateCard,
  onClose,
  onSaved,
  onOpenNewInquiry,
}: OnboardingModalProps) {
  const reel = rateCard.find((r) => r.code === "IG_REEL") ?? rateCard[0];
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [niche, setNiche] = useState(profile.niche);
  const [followers, setFollowers] = useState(String(profile.followers));
  const [currency, setCurrency] = useState(profile.currency);
  const [timezone, setTimezone] = useState(profile.timezone);
  const [preferredLanguage, setPreferredLanguage] = useState(
    profile.preferredLanguage
  );
  const [reelTarget, setReelTarget] = useState(String(reel?.targetPrice ?? 25000));
  const [reelFloor, setReelFloor] = useState(String(reel?.floorPrice ?? 18000));
  const [acceptGiftedCollabs, setAcceptGiftedCollabs] = useState(
    profile.acceptGiftedCollabs
  );
  const [disallowedText, setDisallowedText] = useState(
    profile.disallowedCategories.join(", ")
  );
  const [automationMode, setAutomationMode] = useState<AutomationMode>(
    profile.automationMode
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function saveOnboarding(completeOnly = false) {
    setSaving(true);
    setError(null);
    try {
      const targetNum = Math.max(0, Number(reelTarget) || 0);
      const floorNum = Math.min(targetNum, Math.max(0, Number(reelFloor) || 0));

      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: completeOnly
            ? { onboardingCompleted: true }
            : {
                displayName: displayName.trim() || profile.displayName,
                handle: handle.trim() || profile.handle,
                niche: niche.trim() || profile.niche,
                followers: Math.max(0, Number(followers) || profile.followers),
                currency,
                timezone,
                preferredLanguage,
                acceptGiftedCollabs,
                disallowedCategories: disallowedText
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
                automationMode,
                autoReplyInitialQualification: automationMode === "safe_auto",
                onboardingCompleted: true,
              },
          upsertRateItem:
            !completeOnly && reel
              ? {
                  ...reel,
                  targetPrice: targetNum,
                  floorPrice: floorNum,
                  currency,
                }
              : undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Could not save studio preferences.");
        return;
      }
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Creator Studio Onboarding"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#292824]/45 sm:items-center sm:p-4"
    >
      <div className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-[14px] border border-[#DED8CD] bg-[#FFFDF9] p-5 sm:rounded-[12px] sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[#DED8CD] pb-4">
          <div>
            <SectionLabel>Studio setup · Step {step} of 3</SectionLabel>
            <h2 className="mt-1 font-editorial text-[24px] text-[#292824]">
              Personalize your creator studio
            </h2>
            <p className="mt-1 text-[13px] text-[#77736C]">
              Configure your baseline pricing and assistant boundaries. External integrations remain optional.
            </p>
          </div>
          <button
            type="button"
            onClick={() => saveOnboarding(true)}
            aria-label="Skip setup"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[7px] border border-[#DED8CD] text-[#77736C] hover:text-[#292824]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {step === 1 && (
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Your name</span>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Instagram handle</span>
                <input
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-medium text-[#292824]">Content niche</span>
              <input
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
              />
            </label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Followers</span>
                <input
                  type="number"
                  value={followers}
                  onChange={(e) => setFollowers(e.target.value)}
                  className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Currency</span>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">Reply language</span>
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                >
                  <option value="English">English</option>
                  <option value="Telugu-English (Tenglish)">
                    Telugu-English (Tenglish)
                  </option>
                  <option value="Hindi-English (Hinglish)">
                    Hindi-English (Hinglish)
                  </option>
                </select>
              </label>
            </div>
            <label className="block space-y-1">
              <span className="font-medium text-[#292824]">Timezone</span>
              <input
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
              />
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-medium text-[#292824]">
                  Target Reel rate ({currency})
                </span>
                <input
                  type="number"
                  value={reelTarget}
                  onChange={(e) => setReelTarget(e.target.value)}
                  className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-[#73521D]">
                  Private floor rate ({currency})
                </span>
                <input
                  type="number"
                  value={reelFloor}
                  onChange={(e) => setReelFloor(e.target.value)}
                  className="min-h-[44px] w-full rounded-[7px] border border-[#E4D5BC] bg-[#F5EEE2] px-3 text-[#292824]"
                />
              </label>
            </div>
            <p className="rounded-[7px] border border-[#E4D5BC] bg-[#F5EEE2]/70 px-3 py-2 text-[12px] text-[#73521D]">
              Privacy safeguard: Private floor rates are never shared with brands, public rate cards, or AI prompts.
            </p>
            <label className="flex min-h-[44px] items-center gap-3 rounded-[8px] border border-[#DED8CD] bg-[#F7F4ED] px-3.5 py-2">
              <input
                type="checkbox"
                checked={acceptGiftedCollabs}
                onChange={(e) => setAcceptGiftedCollabs(e.target.checked)}
                className="h-4 w-4 accent-[#843C48]"
              />
              <span className="text-[#292824]">
                Consider high-value gifted collaborations
              </span>
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-[#292824]">
                Restricted categories (comma separated)
              </span>
              <input
                value={disallowedText}
                onChange={(e) => setDisallowedText(e.target.value)}
                placeholder="Crypto / Gambling, Real-money Gaming"
                className="min-h-[44px] w-full rounded-[7px] border border-[#DED8CD] bg-[#F7F4ED] px-3 text-[#292824]"
              />
            </label>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3 text-[13px]">
            <p className="font-medium text-[#292824]">
              Choose how your assistant operates
            </p>
            {(
              [
                {
                  id: "draft_only",
                  title: "Draft-only assistance (safest for new setups)",
                  desc: "Prepares replies and pricing recommendations for every message; nothing sends until you approve.",
                },
                {
                  id: "safe_auto",
                  title: "Safe automatic qualification",
                  desc: "Auto-acknowledges vague inquiries to ask for scope, timeline, and budget; pauses for your approval on any rate, barter, or commitment.",
                },
                {
                  id: "manual",
                  title: "Manual tracking only",
                  desc: "Records inquiries, deliverables, calendar, and payments with zero automated DM drafting.",
                },
              ] as const
            ).map((opt) => (
              <label
                key={opt.id}
                className={`block cursor-pointer rounded-[9px] border p-3.5 transition-colors ${
                  automationMode === opt.id
                    ? "border-[#843C48] bg-[#EADADD]/45"
                    : "border-[#DED8CD] bg-[#F7F4ED]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="automation_mode"
                    checked={automationMode === opt.id}
                    onChange={() => setAutomationMode(opt.id)}
                    className="mt-1 h-4 w-4 accent-[#843C48]"
                  />
                  <div>
                    <p className="font-medium text-[#292824]">{opt.title}</p>
                    <p className="mt-0.5 text-[12px] text-[#77736C]">{opt.desc}</p>
                  </div>
                </div>
              </label>
            ))}
          </div>
        )}

        {error && (
          <p className="rounded-[7px] border border-[#E5C8C9] bg-[#F7E8E8] px-3 py-2 text-[12px] text-[#822C2F]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DED8CD] pt-4">
          <div className="flex items-center gap-2">
            {step > 1 ? (
              <StudioButton
                variant="secondary"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              >
                Back
              </StudioButton>
            ) : (
              <StudioButton
                variant="ghost"
                onClick={() => saveOnboarding(true)}
                disabled={saving}
              >
                Skip for now
              </StudioButton>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {step < 3 ? (
              <StudioButton onClick={() => setStep((s) => (s === 1 ? 2 : 3))}>
                Continue
                <ArrowRight className="h-4 w-4" />
              </StudioButton>
            ) : (
              <>
                <StudioButton
                  variant="secondary"
                  disabled={saving}
                  onClick={async () => {
                    await saveOnboarding(false);
                    onOpenNewInquiry();
                  }}
                >
                  Save &amp; add real inquiry
                </StudioButton>
                <StudioButton
                  disabled={saving}
                  onClick={() => saveOnboarding(false)}
                >
                  <Check className="h-4 w-4" />
                  {saving ? "Saving..." : "Finish setup"}
                </StudioButton>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
