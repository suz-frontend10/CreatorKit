import type {
  DealStage,
  DeliveryStatus,
  MessageIntent,
  PaymentStatus,
} from "@/lib/types";

export const STAGE_META: Record<
  DealStage,
  { label: string; badgeClass: string; dotClass: string }
> = {
  lead: {
    label: "Lead",
    badgeClass: "bg-[#EAE4D8] text-[#292824] border-[#DED8CD]",
    dotClass: "bg-[#727D64]",
  },
  qualifying: {
    label: "Qualifying",
    badgeClass: "bg-[#EAF0F3] text-[#395060] border-[#D0DCE3]",
    dotClass: "bg-[#526D80]",
  },
  quoted: {
    label: "Quoted",
    badgeClass: "bg-[#F5EEE2] text-[#73521D] border-[#E4D5BC]",
    dotClass: "bg-[#9A712F]",
  },
  negotiating: {
    label: "Negotiating",
    badgeClass: "bg-[#EADADD] text-[#6B303A] border-[#D8BEC3]",
    dotClass: "bg-[#843C48]",
  },
  agreed: {
    label: "Agreed",
    badgeClass: "bg-[#EAF0EA] text-[#3A543A] border-[#C9D8C9]",
    dotClass: "bg-[#527052]",
  },
  declined: {
    label: "Declined",
    badgeClass: "bg-[#F7E8E8] text-[#822C2F] border-[#E5C8C9]",
    dotClass: "bg-[#A33F42]",
  },
};

export const DELIVERY_META: Record<
  DeliveryStatus,
  { label: string; badgeClass: string }
> = {
  not_started: {
    label: "Not started",
    badgeClass: "bg-[#F7F4ED] text-[#77736C] border-[#DED8CD]",
  },
  in_progress: {
    label: "In progress",
    badgeClass: "bg-[#EAF0F3] text-[#395060] border-[#D0DCE3]",
  },
  draft_submitted: {
    label: "Draft submitted",
    badgeClass: "bg-[#F5EEE2] text-[#73521D] border-[#E4D5BC]",
  },
  revision_requested: {
    label: "Revision requested",
    badgeClass: "bg-[#F5EEE2] text-[#73521D] border-[#E4D5BC]",
  },
  approved: {
    label: "Approved",
    badgeClass: "bg-[#EAF0EA] text-[#3A543A] border-[#C9D8C9]",
  },
  published: {
    label: "Published",
    badgeClass: "bg-[#EAF0EA] text-[#3A543A] border-[#C9D8C9]",
  },
  completed: {
    label: "Completed",
    badgeClass: "bg-[#EAF0EA] text-[#3A543A] border-[#C9D8C9]",
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; badgeClass: string }
> = {
  not_invoiced: {
    label: "Not invoiced",
    badgeClass: "bg-[#F7F4ED] text-[#77736C] border-[#DED8CD]",
  },
  pending: {
    label: "Pending",
    badgeClass: "bg-[#F5EEE2] text-[#73521D] border-[#E4D5BC]",
  },
  awaiting_deposit: {
    label: "Awaiting deposit",
    badgeClass: "bg-[#F5EEE2] text-[#73521D] border-[#E4D5BC]",
  },
  partially_paid: {
    label: "Partially paid",
    badgeClass: "bg-[#EAF0F3] text-[#395060] border-[#D0DCE3]",
  },
  awaiting_payment: {
    label: "Awaiting payment",
    badgeClass: "bg-[#F5EEE2] text-[#73521D] border-[#E4D5BC]",
  },
  paid: {
    label: "Paid",
    badgeClass: "bg-[#EAF0EA] text-[#3A543A] border-[#C9D8C9]",
  },
  overdue: {
    label: "Overdue",
    badgeClass: "bg-[#F7E8E8] text-[#822C2F] border-[#E5C8C9]",
  },
};

export const INTENT_LABELS: Record<MessageIntent, string> = {
  brand_deal: "Brand inquiry",
  collab_gifted: "Gifted / barter",
  negotiation: "Commercial negotiation",
  follow_up: "Follow-up",
  fan_dm: "Follower message",
  spam: "Low-fit outreach",
};

export function currencySymbol(currency = "INR"): string {
  if (currency === "INR") return "₹";
  if (currency === "EUR") return "€";
  if (currency === "GBP") return "£";
  return "$";
}

export function formatMoney(
  amount: number | null | undefined,
  currency = "INR"
): string {
  if (amount === null || amount === undefined) return "—";
  return `${currencySymbol(currency)}${amount.toLocaleString("en-IN")}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60_000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
