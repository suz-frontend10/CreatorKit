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
    badgeClass: "bg-[#F0E9DE] text-[#202522] border-[#E2E6E1]",
    dotClass: "bg-[#879681]",
  },
  qualifying: {
    label: "Qualifying",
    badgeClass: "bg-[#ECF1F5] text-[#355166] border-[#D5E1EA]",
    dotClass: "bg-[#627C91]",
  },
  quoted: {
    label: "Quoted",
    badgeClass: "bg-[#F7F1E5] text-[#7C5D26] border-[#EADCC2]",
    dotClass: "bg-[#B18A48]",
  },
  negotiating: {
    label: "Negotiating",
    badgeClass: "bg-[#F7F1E5] text-[#7C5D26] border-[#E6D4B2]",
    dotClass: "bg-[#B18A48]",
  },
  agreed: {
    label: "Agreed",
    badgeClass: "bg-[#E8F1EB] text-[#2E573D] border-[#C9DEC9]",
    dotClass: "bg-[#477A59]",
  },
  declined: {
    label: "Declined",
    badgeClass: "bg-[#F9ECEC] text-[#8C3B3B] border-[#EBD2D2]",
    dotClass: "bg-[#B85C5C]",
  },
};

export const DELIVERY_META: Record<
  DeliveryStatus,
  { label: string; badgeClass: string }
> = {
  not_started: {
    label: "Not started",
    badgeClass: "bg-[#FAFAF7] text-[#68716B] border-[#E2E6E1]",
  },
  in_progress: {
    label: "In progress",
    badgeClass: "bg-[#ECF1F5] text-[#355166] border-[#D5E1EA]",
  },
  draft_submitted: {
    label: "Draft submitted",
    badgeClass: "bg-[#F7F1E5] text-[#7C5D26] border-[#EADCC2]",
  },
  revision_requested: {
    label: "Revision requested",
    badgeClass: "bg-[#F7F1E5] text-[#7C5D26] border-[#EADCC2]",
  },
  approved: {
    label: "Approved",
    badgeClass: "bg-[#E7EDE8] text-[#365B4D] border-[#CDD9CF]",
  },
  published: {
    label: "Published",
    badgeClass: "bg-[#E8F1EB] text-[#2E573D] border-[#C9DEC9]",
  },
  completed: {
    label: "Completed",
    badgeClass: "bg-[#E8F1EB] text-[#2E573D] border-[#C9DEC9]",
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; badgeClass: string }
> = {
  not_invoiced: {
    label: "Not invoiced",
    badgeClass: "bg-[#FAFAF7] text-[#68716B] border-[#E2E6E1]",
  },
  awaiting_deposit: {
    label: "Awaiting deposit",
    badgeClass: "bg-[#F7F1E5] text-[#7C5D26] border-[#EADCC2]",
  },
  partially_paid: {
    label: "Partially paid",
    badgeClass: "bg-[#ECF1F5] text-[#355166] border-[#D5E1EA]",
  },
  awaiting_payment: {
    label: "Awaiting payment",
    badgeClass: "bg-[#F7F1E5] text-[#7C5D26] border-[#EADCC2]",
  },
  paid: {
    label: "Paid",
    badgeClass: "bg-[#E8F1EB] text-[#2E573D] border-[#C9DEC9]",
  },
  overdue: {
    label: "Overdue",
    badgeClass: "bg-[#F9ECEC] text-[#8C3B3B] border-[#EBD2D2]",
  },
};

export const INTENT_LABELS: Record<MessageIntent, string> = {
  brand_deal: "Brand Inquiry",
  collab_gifted: "Gifted / Barter",
  negotiation: "Commercial Negotiation",
  follow_up: "Follow-up",
  fan_dm: "Follower Message",
  spam: "Low-Fit Outreach",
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
