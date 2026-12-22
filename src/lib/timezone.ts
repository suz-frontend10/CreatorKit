import type { DealTask, Thread } from "./types";

export function formatDateInTimezone(date: Date, timeZone?: string): string {
  const tz = timeZone && timeZone.trim() ? timeZone.trim() : "UTC";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getHourInTimezone(date: Date, timeZone?: string): number {
  const tz = timeZone && timeZone.trim() ? timeZone.trim() : "UTC";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour: "numeric",
      hour12: false,
    }).formatToParts(date);
    const hourPart = parts.find((p) => p.type === "hour")?.value;
    const parsed = Number(hourPart);
    return Number.isFinite(parsed) ? parsed % 24 : date.getHours();
  } catch {
    return date.getHours();
  }
}

export function formatDisplayDateInTimezone(
  date: Date,
  timeZone?: string
): string {
  const tz = timeZone && timeZone.trim() ? timeZone.trim() : "UTC";
  try {
    return date.toLocaleDateString("en-IN", {
      timeZone: tz,
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return date.toLocaleDateString("en-IN", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map((n) => Number(n));
  if (!y || !m || !d) {
    return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  }
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export interface ScheduleConflict {
  id: string;
  kind: "deadline_overlap" | "exclusivity_overlap";
  title: string;
  detail: string;
  threadIds: string[];
}

export function detectCalendarConflicts(
  tasks: DealTask[],
  threads: Thread[],
  todayIso: string
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];

  // 1. Overlapping deliverable / publishing deadlines on the same calendar date across distinct deals
  const byDate = new Map<string, DealTask[]>();
  for (const t of tasks) {
    if (
      t.completed ||
      !t.dueDate ||
      (t.category !== "post_live" &&
        t.category !== "draft_due" &&
        !t.isContractual)
    ) {
      continue;
    }
    const bucket = byDate.get(t.dueDate) ?? [];
    bucket.push(t);
    byDate.set(t.dueDate, bucket);
  }
  for (const [dueDate, list] of byDate.entries()) {
    const distinctThreads = Array.from(new Set(list.map((t) => t.threadId)));
    if (distinctThreads.length > 1) {
      const brands = Array.from(new Set(list.map((t) => t.brandName)));
      conflicts.push({
        id: `overlap-${dueDate}`,
        kind: "deadline_overlap",
        title: `Multiple deadlines on ${dueDate}`,
        detail: `${brands.join(" & ")} share scheduled milestones on this date.`,
        threadIds: distinctThreads,
      });
    }
  }

  // 2. Exclusivity period conflicts against open / upcoming collaborations
  const activeExclusivity = threads.filter(
    (t) =>
      t.stage === "agreed" &&
      !t.archived &&
      (t.exclusivityCategory || t.exclusivityRequested) &&
      (!t.exclusivityEndDate || t.exclusivityEndDate >= todayIso)
  );
  const openDeals = threads.filter(
    (t) =>
      !t.archived &&
      t.stage !== "declined" &&
      t.stage !== "agreed" &&
      t.intent !== "fan_dm" &&
      t.intent !== "spam"
  );
  for (const ex of activeExclusivity) {
    const exCat = (ex.exclusivityCategory || ex.exclusivityRequested || "").toLowerCase();
    const keywords = exCat
      .split(/[\s,/+-]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 4 && !["days", "day", "month", "months", "category", "exclusivity"].includes(w));

    for (const candidate of openDeals) {
      const candText = [
        candidate.brandName,
        candidate.collaborationType,
        candidate.campaignObjective,
        candidate.exclusivityCategory,
        candidate.exclusivityRequested,
        candidate.lastMessagePreview,
        candidate.deliverables.join(" "),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesKeyword =
        keywords.length > 0 && keywords.some((kw) => candText.includes(kw));
      const bothExclusive = Boolean(
        candidate.exclusivityCategory || candidate.exclusivityRequested
      );
      if (matchesKeyword || bothExclusive) {
        conflicts.push({
          id: `excl-${ex.id}-${candidate.id}`,
          kind: "exclusivity_overlap",
          title: `Exclusivity conflict: ${candidate.brandName || candidate.senderName}`,
          detail: `${ex.brandName || ex.senderName} holds active exclusivity${
            ex.exclusivityEndDate ? ` until ${ex.exclusivityEndDate}` : ""
          } (${ex.exclusivityCategory || ex.exclusivityRequested}).`,
          threadIds: [ex.id, candidate.id],
        });
      }
    }
  }

  return conflicts;
}
