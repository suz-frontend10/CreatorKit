import type { DealStage, MessageIntent } from "@/lib/types";

export const STAGE_META: Record<
  DealStage,
  { label: string; badgeClass: string; dotClass: string }
> = {
  lead: {
    label: "Lead",
    badgeClass: "bg-zinc-800 text-zinc-300 border-zinc-700",
    dotClass: "bg-zinc-400",
  },
  qualifying: {
    label: "Qualifying",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    dotClass: "bg-sky-400",
  },
  quoted: {
    label: "Quoted",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    dotClass: "bg-violet-400",
  },
  negotiating: {
    label: "Negotiating",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    dotClass: "bg-amber-400",
  },
  agreed: {
    label: "Agreed",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    dotClass: "bg-emerald-400",
  },
  declined: {
    label: "Declined",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    dotClass: "bg-rose-400",
  },
};

export const INTENT_LABELS: Record<MessageIntent, string> = {
  brand_deal: "Brand Deal",
  collab_gifted: "Gifted Collab",
  negotiation: "Negotiation",
  follow_up: "Follow-up",
  fan_dm: "Fan DM",
  spam: "Spam / Low Fit",
};

export function formatMoney(amount: number | null | undefined, currency = "USD"): string {
  if (amount === null || amount === undefined) return "—";
  const symbol = currency === "INR" ? "₹" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "$";
  return `${symbol}${amount.toLocaleString()}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
