import {
  addNotification,
  claimDueBackgroundJobs,
  completeBackgroundJob,
  enqueueBackgroundJob,
  failBackgroundJob,
  getCreatorProfile,
  listBackgroundJobs,
  listDealTasks,
  listPayments,
  listThreads,
} from "./db";
import { sendTelegramMessage } from "./telegram";
import type { BackgroundJob, CreatorProfile } from "./types";

function isWithinQuietHours(profile: CreatorProfile, now = new Date()): boolean {
  if (!profile.quietHoursEnabled) return false;
  const hhmm = now.toTimeString().slice(0, 5);
  const start = profile.quietHoursStart;
  const end = profile.quietHoursEnd;
  if (start <= end) {
    return hhmm >= start && hhmm < end;
  }
  return hhmm >= start || hhmm < end;
}

function isoDateDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export async function ensureRecurringStudioJobs(creatorId = 1): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const weekKey = today.slice(0, 8) + String(Math.ceil(Number(today.slice(8, 10)) / 7));

  await enqueueBackgroundJob({
    creatorId,
    type: "deadline_check",
    idempotencyKey: `deadline_check:${creatorId}:${today}`,
  });
  await enqueueBackgroundJob({
    creatorId,
    type: "overdue_payment_check",
    idempotencyKey: `overdue_payment_check:${creatorId}:${today}`,
  });
  await enqueueBackgroundJob({
    creatorId,
    type: "rights_expiry_check",
    idempotencyKey: `rights_expiry_check:${creatorId}:${today}`,
  });
  await enqueueBackgroundJob({
    creatorId,
    type: "unanswered_followup_prep",
    idempotencyKey: `unanswered_followup_prep:${creatorId}:${today}`,
  });
  await enqueueBackgroundJob({
    creatorId,
    type: "weekly_digest",
    idempotencyKey: `weekly_digest:${creatorId}:${weekKey}`,
  });
}

export async function processSingleBackgroundJob(
  job: BackgroundJob
): Promise<{ notificationsCreated: number; summary: string }> {
  const creatorId = job.creatorId;
  const profile = await getCreatorProfile(creatorId);
  const today = new Date().toISOString().slice(0, 10);
  let notificationsCreated = 0;

  switch (job.type) {
    case "deadline_check": {
      const dueWindow = isoDateDaysFromNow(2);
      const tasks = await listDealTasks(undefined, creatorId);
      for (const task of tasks) {
        if (task.completed || !task.dueDate) continue;
        if (task.dueDate <= dueWindow) {
          const isOverdue = task.dueDate < today;
          const created = await addNotification({
            creatorId,
            category: "deadlines",
            title: isOverdue
              ? `Overdue deliverable: ${task.brandName}`
              : `Due soon: ${task.brandName}`,
            body: `${task.title} (${task.dueDate})`,
            threadId: task.threadId,
            dedupeKey: `task:${task.id}:${task.dueDate}:${isOverdue ? "overdue" : "soon"}`,
          });
          if (created) notificationsCreated += 1;
        }
      }
      return {
        notificationsCreated,
        summary: `Checked deliverable deadlines (${notificationsCreated} new alert(s)).`,
      };
    }

    case "overdue_payment_check": {
      const payments = await listPayments(undefined, creatorId);
      for (const p of payments) {
        if (p.status === "overdue") {
          const created = await addNotification({
            creatorId,
            category: "payments",
            title: `Overdue payment: ${p.brandName}`,
            body: `${p.currency} ${p.amount.toLocaleString()} was due on ${p.dueDate ?? "recorded date"}. Prepare a polite follow-up in Payments.`,
            threadId: p.threadId,
            dedupeKey: `payment_overdue:${p.id}:${p.dueDate ?? "none"}`,
          });
          if (created) notificationsCreated += 1;
        }
      }
      return {
        notificationsCreated,
        summary: `Checked overdue payments (${notificationsCreated} new alert(s)).`,
      };
    }

    case "rights_expiry_check": {
      const soonWindow = isoDateDaysFromNow(7);
      const threads = await listThreads(creatorId);
      for (const t of threads) {
        if (t.stage !== "agreed" || t.archived) continue;
        if (t.usageEndDate && t.usageEndDate >= today && t.usageEndDate <= soonWindow) {
          const created = await addNotification({
            creatorId,
            category: "deadlines",
            title: `Usage rights ending soon: ${t.brandName || t.senderName}`,
            body: `Paid usage period ends on ${t.usageEndDate}.`,
            threadId: t.id,
            dedupeKey: `usage_end:${t.id}:${t.usageEndDate}`,
          });
          if (created) notificationsCreated += 1;
        }
        if (
          t.exclusivityEndDate &&
          t.exclusivityEndDate >= today &&
          t.exclusivityEndDate <= soonWindow
        ) {
          const created = await addNotification({
            creatorId,
            category: "deadlines",
            title: `Exclusivity window ending: ${t.brandName || t.senderName}`,
            body: `${t.exclusivityCategory || "Category exclusivity"} ends on ${t.exclusivityEndDate}.`,
            threadId: t.id,
            dedupeKey: `excl_end:${t.id}:${t.exclusivityEndDate}`,
          });
          if (created) notificationsCreated += 1;
        }
      }
      return {
        notificationsCreated,
        summary: `Checked usage & exclusivity expirations (${notificationsCreated} new alert(s)).`,
      };
    }

    case "unanswered_followup_prep": {
      const staleCutoff = Date.now() - 72 * 3_600_000;
      const threads = await listThreads(creatorId);
      for (const t of threads) {
        if (
          t.archived ||
          t.requiresApproval ||
          (t.stage !== "quoted" && t.stage !== "negotiating")
        ) {
          continue;
        }
        if (Date.parse(t.updatedAt) < staleCutoff) {
          const created = await addNotification({
            creatorId,
            category: "collaboration_updates",
            title: `Quiet thread follow-up suggestion: ${t.brandName || t.senderName}`,
            body: `No brand reply for 3+ days since stage "${t.stage}". Open Inbox to review or send a polite check-in.`,
            threadId: t.id,
            dedupeKey: `stale:${t.id}:${today}`,
          });
          if (created) notificationsCreated += 1;
        }
      }
      return {
        notificationsCreated,
        summary: `Checked unanswered quotations (${notificationsCreated} follow-up prompt(s)).`,
      };
    }

    case "weekly_digest": {
      if (!profile.digestEnabled) {
        return { notificationsCreated: 0, summary: "Weekly digest disabled by creator." };
      }
      const threads = await listThreads(creatorId);
      const tasks = await listDealTasks(undefined, creatorId);
      const payments = await listPayments(undefined, creatorId);
      const sevenDaysAgo = Date.now() - 7 * 86_400_000;

      const newInquiries = threads.filter(
        (t) =>
          t.intent !== "fan_dm" &&
          t.intent !== "spam" &&
          Date.parse(t.createdAt) >= sevenDaysAgo
      ).length;
      const pendingApprovals = threads.filter(
        (t) => !t.archived && t.requiresApproval
      ).length;
      const confirmedCollabs = threads.filter((t) => t.stage === "agreed").length;
      const upcomingTasks = tasks.filter(
        (t) => !t.completed && t.dueDate && t.dueDate <= isoDateDaysFromNow(7)
      ).length;
      const receivedTotal = payments
        .filter((p) => p.status === "paid")
        .reduce((s, p) => s + p.amount, 0);
      const outstandingTotal = payments
        .filter((p) => p.status !== "paid")
        .reduce((s, p) => s + p.amount, 0);

      const digestText = `${newInquiries} new inquiries · ${pendingApprovals} pending decisions · ${confirmedCollabs} confirmed deals · ${upcomingTasks} due this week · ${profile.currency} ${receivedTotal.toLocaleString()} received / ${profile.currency} ${outstandingTotal.toLocaleString()} outstanding.`;

      const created = await addNotification({
        creatorId,
        category: "collaboration_updates",
        title: "Weekly Studio Digest",
        body: digestText,
        threadId: null,
        dedupeKey: `digest:${creatorId}:${today}`,
      });
      if (created) notificationsCreated += 1;

      if (!isWithinQuietHours(profile)) {
        await sendTelegramMessage(
          `<b>CreatorKit Weekly Digest</b>\n${digestText}`
        ).catch(() => undefined);
      }
      return { notificationsCreated, summary: digestText };
    }
  }
}

export async function runDueBackgroundJobs(creatorId = 1): Promise<{
  processed: number;
  failed: number;
  notificationsCreated: number;
  jobs: BackgroundJob[];
}> {
  const claimed = await claimDueBackgroundJobs(creatorId, 12);
  let processed = 0;
  let failed = 0;
  let notificationsCreated = 0;

  for (const job of claimed) {
    try {
      const res = await processSingleBackgroundJob(job);
      notificationsCreated += res.notificationsCreated;
      await completeBackgroundJob(job.id);
      processed += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Job execution error";
      await failBackgroundJob(job.id, msg, true);
      failed += 1;
    }
  }

  return {
    processed,
    failed,
    notificationsCreated,
    jobs: await listBackgroundJobs(creatorId),
  };
}
