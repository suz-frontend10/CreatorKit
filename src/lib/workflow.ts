import crypto from "node:crypto";
import { generateNegotiationDecision } from "./agent";
import {
  addActivityEvent,
  addMessage,
  addNotification,
  appendAuditLog,
  claimApprovalAndCreateOutbox,
  createApprovalRecord,
  createOutboundDelivery,
  createThread,
  ensureDefaultChecklistForThread,
  finalizeApprovalStatus,
  findMessageByExternalId,
  findOutboundDeliveryByExternalId,
  findThreadByIgSenderId,
  getActiveApprovalForThread,
  getBrandHistoryForThread,
  getCreatorProfile,
  getInstagramConnectionForCreator,
  getThread,
  getThreadWithMessages,
  invalidatePendingApprovals,
  listPayments,
  listRateCardItems,
  markInstagramConnectionStatus,
  markWebhookProcessedIfNew,
  rejectPendingMessagesForThread,
  updateMessage,
  updateOutboundDeliveryStatus,
  updateThread,
} from "./db";
import { sendInstagramDm } from "./instagram";
import { logStructuredEvent } from "./logger";

async function sendDmForCreator(
  creatorId: number,
  recipientId: string,
  text: string
) {
  const conn = await getInstagramConnectionForCreator(creatorId);
  const res = await sendInstagramDm(
    recipientId,
    text,
    conn && conn.status === "connected"
      ? {
          accessToken: conn.accessToken,
          accountId: conn.igUserId,
          authKind: conn.authKind,
        }
      : undefined
  );
  if (res.tokenExpired && conn) {
    await markInstagramConnectionStatus(creatorId, "connection_expired");
  }
  return res;
}
import {
  isInstagramMessagingWindowOpen,
  validateNegotiationTransition,
} from "./policy";
import { sendTelegramApprovalAlert } from "./telegram";
import type { AgentDecision, Message, ThreadWithMessages } from "./types";

export interface InboundDmInput {
  creatorId?: number;
  igSenderId: string;
  senderHandle?: string;
  senderName?: string;
  text: string;
  externalMessageId?: string | null;
  source: "instagram" | "simulator";
  threadId?: string;
  isDemo?: boolean;
}

export interface InboundDmResult {
  thread: ThreadWithMessages;
  inboundMessage: Message | null;
  outboundMessage: Message | null;
  decision: AgentDecision | null;
  paused?: boolean;
  duplicate?: boolean;
  deliveryWarning?: string;
}

export async function handleInboundDm(
  input: InboundDmInput
): Promise<InboundDmResult> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("Inbound message text cannot be empty.");
  }

  // Duplicate webhook protection
  if (input.externalMessageId) {
    const isNew = await markWebhookProcessedIfNew(
      input.externalMessageId,
      "instagram"
    );
    if (!isNew) {
      const existing = input.threadId
        ? await getThread(input.threadId)
        : await findThreadByIgSenderId(input.igSenderId);
      if (existing) {
        return {
          thread: (await getThreadWithMessages(existing.id))!,
          inboundMessage: null,
          outboundMessage: null,
          decision: null,
          duplicate: true,
        };
      }
    }
  }

  let existingThread = input.threadId
    ? await getThread(input.threadId, input.creatorId)
    : await findThreadByIgSenderId(input.igSenderId, input.creatorId ?? 1);

  if (!existingThread) {
    const cleanHandle = input.senderHandle?.trim()
      ? input.senderHandle.startsWith("@")
        ? input.senderHandle.trim()
        : `@${input.senderHandle.trim()}`
      : `@ig_${input.igSenderId.slice(-6)}`;
    existingThread = await createThread({
      creatorId: input.creatorId ?? 1,
      igSenderId: input.igSenderId,
      senderHandle: cleanHandle,
      senderName: input.senderName?.trim() || cleanHandle,
      source: input.source,
      isDemo: input.isDemo ?? false,
    });
  }

  // Invalidate any stale pending drafts/approvals on new brand message
  await rejectPendingMessagesForThread(existingThread.id);
  const nowIso = new Date().toISOString();

  const inboundMessage = await addMessage({
    threadId: existingThread.id,
    sender: "brand",
    body: cleanText,
    status: "received",
    deliveryChannel: input.source,
    externalMessageId: input.externalMessageId ?? null,
  });

  await addActivityEvent(
    existingThread.id,
    "brand",
    `Received message: "${cleanText.slice(0, 72)}${cleanText.length > 72 ? "..." : ""}"`
  );

  const profile = await getCreatorProfile(existingThread.creatorId);

  // Respect manual creator takeover, global pause, or manual-only automation mode
  if (
    existingThread.aiPaused ||
    profile.globalAiPaused ||
    profile.automationMode === "manual"
  ) {
    await updateThread(existingThread.id, {
      requiresApproval: false,
      lastBrandMessageAt: nowIso,
      lastMessagePreview: cleanText,
    });
    return {
      thread: (await getThreadWithMessages(existingThread.id))!,
      inboundMessage,
      outboundMessage: null,
      decision: null,
      paused: true,
    };
  }

  const rateCard = await listRateCardItems(profile.id);
  const brandHistory = await getBrandHistoryForThread(existingThread);
  const fullBefore = (await getThreadWithMessages(existingThread.id))!;

  const decision = await generateNegotiationDecision({
    profile,
    rateCard,
    thread: fullBefore,
    history: fullBefore.messages,
    inboundText: cleanText,
    brandHistory,
  });

  const droppedPaidUsage =
    /\b(organic\s*only|without\s*(?:paid\s*)?(?:usage|whitelisting)|no\s*(?:paid\s*)?(?:usage|whitelisting))\b/i.test(
      cleanText
    );
  const basePriorDeliverables = droppedPaidUsage
    ? existingThread.deliverables.filter((d) => !/usage|whitelist/i.test(d))
    : existingThread.deliverables;

  const mergedDeliverables = Array.from(
    new Set([
      ...basePriorDeliverables,
      ...decision.extractedDeal.deliverables,
    ])
  );

  let deliveryWarning: string | undefined;
  let outboundMessage: Message;
  let requiresApproval = decision.requiresApproval;
  let approvalReason = decision.approvalReason;

  if (profile.automationMode === "draft_only" && !requiresApproval) {
    requiresApproval = true;
    approvalReason =
      "Draft-only assistance mode is active — review before sending.";
  }

  const isSandbox = Boolean(profile.isDemoAccount || existingThread.isDemo);

  // Enforce 24-hour Instagram messaging window even for automatic replies
  if (!requiresApproval && input.source === "instagram" && !isSandbox) {
    const windowCheck = isInstagramMessagingWindowOpen(
      existingThread.lastBrandMessageAt ?? nowIso
    );
    if (!windowCheck.open) {
      requiresApproval = true;
      approvalReason =
        "Instagram 24-hour messaging window has expired; automatic reply was blocked and draft was saved.";
    }
  }

  const nextRevision =
    decision.extractedDeal.proposedBudget !== existingThread.proposedBudget ||
    decision.quotedTotal !== existingThread.quotedTotal
      ? existingThread.dealRevision + 1
      : existingThread.dealRevision;

  if (!requiresApproval) {
    const delivery =
      input.source === "instagram" && !isSandbox
        ? await sendDmForCreator(
            existingThread.creatorId,
            existingThread.igSenderId,
            decision.suggestedReply
          )
        : {
            delivered: true,
            uncertain: false,
            channel: "simulator" as const,
            externalMessageId: `sim_auto_${Date.now()}`,
          };

    if (!delivery.delivered && delivery.warning) {
      deliveryWarning = delivery.warning;
    }

    outboundMessage = await addMessage({
      threadId: existingThread.id,
      sender: "ai_auto",
      body: decision.suggestedReply,
      status: "sent",
      strategyNotes: decision.strategyNotes,
      approvalReason: null,
      confidence: decision.confidence,
      deliveryChannel: delivery.channel,
      externalMessageId: delivery.externalMessageId,
    });

    const outbox = await createOutboundDelivery({
      creatorId: profile.id,
      threadId: existingThread.id,
      messageId: outboundMessage.id,
      approvalId: null,
      channel: delivery.channel,
      recipientId: existingThread.igSenderId,
      body: decision.suggestedReply,
      status: delivery.delivered
        ? "sent"
        : delivery.uncertain
          ? "delivery_uncertain"
          : "failed",
      idempotencyKey: `auto:${outboundMessage.id}`,
    });
    await updateOutboundDeliveryStatus(outbox.id, {
      externalMessageId: delivery.externalMessageId,
      errorMessage: delivery.warning ?? null,
      incrementAttempt: true,
    });

    await addActivityEvent(
      existingThread.id,
      "assistant",
      "Sent automatic qualification reply"
    );
  } else {
    outboundMessage = await addMessage({
      threadId: existingThread.id,
      sender: "ai_approved",
      body: decision.suggestedReply,
      status: "pending_approval",
      strategyNotes: decision.strategyNotes,
      approvalReason,
      confidence: decision.confidence,
      deliveryChannel: input.source,
      externalMessageId: null,
    });

    await addActivityEvent(
      existingThread.id,
      "assistant",
      `Prepared draft awaiting creator approval (${approvalReason ?? "Commercial review"})`
    );
  }

  // Ensure negotiation stage never jumps directly to "agreed" without creator confirmation
  let nextStage = existingThread.stage;
  if (decision.extractedDeal.stage !== existingThread.stage) {
    const check = validateNegotiationTransition(
      existingThread.stage,
      decision.extractedDeal.stage,
      { creatorConfirmed: false }
    );
    if (check.valid) {
      nextStage = decision.extractedDeal.stage;
    }
  }

  const updated = await updateThread(existingThread.id, {
    brandName: decision.extractedDeal.brandName ?? existingThread.brandName,
    contactEmail:
      decision.extractedDeal.contactEmail ?? existingThread.contactEmail,
    collaborationType:
      decision.extractedDeal.collaborationType ??
      existingThread.collaborationType,
    campaignObjective:
      decision.extractedDeal.campaignObjective ??
      existingThread.campaignObjective,
    intent: decision.intent,
    stage: nextStage,
    deliverables: mergedDeliverables,
    proposedBudget:
      decision.extractedDeal.proposedBudget ?? existingThread.proposedBudget,
    quotedTotal: decision.quotedTotal ?? existingThread.quotedTotal,
    floorTotal: decision.floorTotal ?? existingThread.floorTotal,
    usageRightsRequested:
      decision.extractedDeal.usageRightsRequested ??
      existingThread.usageRightsRequested,
    usageStartDate:
      decision.extractedDeal.usageStartDate ?? existingThread.usageStartDate,
    usageEndDate:
      decision.extractedDeal.usageEndDate ?? existingThread.usageEndDate,
    exclusivityRequested:
      decision.extractedDeal.exclusivityRequested ??
      existingThread.exclusivityRequested,
    exclusivityCategory:
      decision.extractedDeal.exclusivityCategory ??
      existingThread.exclusivityCategory,
    exclusivityEndDate:
      decision.extractedDeal.exclusivityEndDate ??
      existingThread.exclusivityEndDate,
    timeline: decision.extractedDeal.timeline ?? existingThread.timeline,
    missingRequirements: decision.extractedDeal.missingRequirements,
    suitability: decision.suitability,
    pricingSnapshot: decision.pricingBreakdown,
    dealRevision: nextRevision,
    requiresApproval,
    lastBrandMessageAt: nowIso,
    lastMessagePreview: cleanText,
  });

  if (requiresApproval) {
    const approval = await createApprovalRecord({
      creatorId: profile.id,
      threadId: updated.id,
      messageId: outboundMessage.id,
      messageBody: outboundMessage.body,
      dealRevision: updated.dealRevision,
      rateCardVersion: profile.rateCardVersion,
      proposedBudget: updated.proposedBudget,
      quotedTotal: updated.quotedTotal,
      deliverables: updated.deliverables,
      usageRightsRequested: updated.usageRightsRequested,
      paymentTerms: updated.paymentTerms,
      pricingSnapshot: decision.pricingBreakdown,
    });

    await addNotification({
      creatorId: profile.id,
      category: "approvals",
      title: `Approval needed: ${updated.brandName || updated.senderName}`,
      body: approvalReason || "Prepared commercial draft awaits your review.",
      threadId: updated.id,
      dedupeKey: `approval:${approval.id}`,
    });

    if (!isSandbox) {
      await sendTelegramApprovalAlert({
        thread: updated,
        pendingMessage: outboundMessage,
        approval,
        profile,
      }).catch(() => undefined);
    }
  }

  return {
    thread: (await getThreadWithMessages(existingThread.id))!,
    inboundMessage,
    outboundMessage,
    decision: {
      ...decision,
      requiresApproval,
      approvalReason,
    },
    deliveryWarning,
  };
}

export async function handleCreatorInstagramEcho(input: {
  recipientIgId: string;
  text: string;
  externalMessageId: string;
}): Promise<{ pausedThreadId: string | null }> {
  // Distinguish assistant-originated echo events from genuine manual replies
  if (
    (await findMessageByExternalId(input.externalMessageId)) ||
    (await findOutboundDeliveryByExternalId(input.externalMessageId))
  ) {
    return { pausedThreadId: null };
  }

  const existing = await findThreadByIgSenderId(input.recipientIgId);
  if (!existing) {
    return { pausedThreadId: null };
  }

  const full = await getThreadWithMessages(existing.id);
  const normalizedEcho = input.text.trim();
  const recentAssistantMatch = full?.messages.some(
    (m) =>
      (m.sender === "ai_auto" || m.sender === "ai_approved") &&
      m.status === "sent" &&
      m.body.trim() === normalizedEcho &&
      Date.now() - Date.parse(m.createdAt) < 30_000
  );
  if (recentAssistantMatch) {
    return { pausedThreadId: null };
  }

  await rejectPendingMessagesForThread(existing.id);
  await invalidatePendingApprovals(existing.id);

  await addMessage({
    threadId: existing.id,
    sender: "creator",
    body: input.text,
    status: "sent",
    deliveryChannel: "instagram",
    externalMessageId: input.externalMessageId,
  });

  await updateThread(existing.id, {
    aiPaused: true,
    requiresApproval: false,
    lastMessagePreview: input.text,
  });

  await addActivityEvent(
    existing.id,
    "creator",
    "Manual Instagram reply detected — assistant paused automatically"
  );

  await addNotification({
    creatorId: existing.creatorId,
    category: "collaboration_updates",
    title: `Manual takeover: ${existing.brandName || existing.senderName}`,
    body: "You replied directly on Instagram, so CreatorKit paused the assistant for this conversation.",
    threadId: existing.id,
    dedupeKey: `takeover:${existing.id}:${input.externalMessageId}`,
  });

  return { pausedThreadId: existing.id };
}

export async function approvePendingReply(input: {
  threadId: string;
  messageId?: string;
  editedBody?: string;
  approvalToken?: string;
  approvedBy?: string;
}): Promise<{
  thread: ThreadWithMessages;
  sentMessage: Message;
  blockedByWindow?: boolean;
  alreadyProcessed?: boolean;
  deliveryWarning?: string;
}> {
  const full = await getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Conversation not found.");
  }

  const profile = await getCreatorProfile(full.creatorId);
  const isSandbox = Boolean(profile.isDemoAccount || full.isDemo);
  const pending = input.messageId
    ? full.messages.find(
        (m) => m.id === input.messageId && m.status === "pending_approval"
      )
    : [...full.messages].reverse().find((m) => m.status === "pending_approval");

  if (!pending) {
    return {
      thread: full,
      sentMessage: full.messages[full.messages.length - 1],
      alreadyProcessed: true,
    };
  }

  const activeApproval = await getActiveApprovalForThread(full.id);
  if (input.approvalToken && (!activeApproval || activeApproval.token !== input.approvalToken)) {
    return {
      thread: full,
      sentMessage: pending,
      alreadyProcessed: true,
      deliveryWarning: "This approval request was already processed or invalidated.",
    };
  }

  if (!activeApproval && full.latestApproval) {
    const staleStatus = full.latestApproval.status;
    if (
      staleStatus === "expired" ||
      staleStatus === "superseded" ||
      staleStatus === "rejected" ||
      staleStatus === "failed"
    ) {
      throw new Error(
        `This approval is ${staleStatus} and can no longer be sent. Please redraft a fresh response.`
      );
    }
  }

  if (activeApproval) {
    if (Date.parse(activeApproval.expiresAt) <= Date.now()) {
      await invalidatePendingApprovals(full.id, "superseded");
      throw new Error("This approval expired. Please regenerate a fresh draft.");
    }
    if (
      activeApproval.dealRevision !== full.dealRevision ||
      activeApproval.rateCardVersion !== profile.rateCardVersion
    ) {
      await invalidatePendingApprovals(full.id, "superseded");
      throw new Error(
        "Deal terms or rate card changed since this draft was created. Please regenerate the draft."
      );
    }
    const edited = input.editedBody?.trim();
    if (input.approvalToken && edited && edited !== pending.body) {
      throw new Error("External approval tokens cannot modify outgoing message text.");
    }
    if (!edited || edited === pending.body) {
      const currentHash = crypto
        .createHash("sha256")
        .update(pending.body)
        .digest("hex");
      if (currentHash !== activeApproval.messageHash) {
        await invalidatePendingApprovals(full.id, "superseded");
        throw new Error("Draft integrity check failed. Please regenerate.");
      }
    }
  }

  // Enforce 24-hour Instagram messaging window before execution (Scenario G)
  if (full.source === "instagram" && !isSandbox) {
    const windowCheck = isInstagramMessagingWindowOpen(full.lastBrandMessageAt);
    if (!windowCheck.open) {
      return {
        thread: full,
        sentMessage: pending,
        blockedByWindow: true,
        deliveryWarning:
          "Instagram 24-hour messaging window has expired. Automated send was blocked and your draft was preserved so you can copy and reply manually.",
      };
    }
  }

  const finalBody = input.editedBody?.trim() || pending.body;
  const wasEdited = Boolean(
    input.editedBody?.trim() && input.editedBody.trim() !== pending.body
  );

  // Single-use atomic approval claim + transactional outbox entry (Scenario I)
  let outboxId: string | null = null;
  const deliveryChannel: "instagram" | "simulator" = isSandbox ? "simulator" : full.source;
  if (activeApproval) {
    const claim = await claimApprovalAndCreateOutbox({
      approvalId: activeApproval.id,
      creatorId: profile.id,
      threadId: full.id,
      messageId: pending.id,
      channel: deliveryChannel,
      recipientId: full.igSenderId,
      body: finalBody,
      idempotencyKey: `apr_claim:${activeApproval.id}`,
      approvedBy: input.approvedBy ?? profile.email,
    });
    if (!claim.claimed) {
      if (claim.reason === "expired") {
        throw new Error("This approval expired. Please regenerate a fresh draft.");
      }
      if (
        claim.reason === "superseded" ||
        claim.reason === "terms_changed" ||
        claim.reason === "deliverables_changed"
      ) {
        throw new Error(
          "Commercial terms or rate card changed since this draft was created. Please redraft before sending."
        );
      }
      return {
        thread: (await getThreadWithMessages(full.id))!,
        sentMessage: pending,
        alreadyProcessed: true,
        deliveryWarning: "This approval request was already processed or invalidated.",
      };
    }
    outboxId = claim.delivery?.id ?? null;
  } else {
    const outbox = await createOutboundDelivery({
      creatorId: profile.id,
      threadId: full.id,
      messageId: pending.id,
      approvalId: null,
      channel: deliveryChannel,
      recipientId: full.igSenderId,
      body: finalBody,
      status: "approved",
      idempotencyKey: `msg_claim:${pending.id}`,
    });
    outboxId = outbox.id;
  }

  if (outboxId) {
    await updateOutboundDeliveryStatus(outboxId, { status: "sending" });
  }

  const delivery =
    deliveryChannel === "instagram"
      ? await sendDmForCreator(full.creatorId, full.igSenderId, finalBody)
      : {
          delivered: true,
          uncertain: false,
          channel: "simulator" as const,
          externalMessageId: `sim_app_${Date.now()}`,
        };

  if (outboxId) {
    await updateOutboundDeliveryStatus(outboxId, {
      status: delivery.delivered
        ? "sent"
        : delivery.uncertain
          ? "delivery_uncertain"
          : "failed",
      externalMessageId: delivery.externalMessageId,
      errorMessage: delivery.warning ?? null,
      incrementAttempt: true,
    });
  }

  if (activeApproval) {
    await finalizeApprovalStatus(
      activeApproval.id,
      delivery.delivered ? "sent" : "failed"
    );
  }

  const sentMessage = await updateMessage(pending.id, {
    body: finalBody,
    status: "sent",
    sender: wasEdited ? "creator" : "ai_approved",
    externalMessageId: delivery.externalMessageId,
  });

  await updateThread(full.id, {
    requiresApproval: false,
    lastMessagePreview: finalBody,
  });

  await appendAuditLog({
    creatorId: profile.id,
    threadId: full.id,
    entityType: "approval",
    entityId: activeApproval?.id ?? pending.id,
    action: delivery.delivered
      ? wasEdited
        ? "edited_and_sent"
        : "approved_and_sent"
      : "send_failed",
    actor: input.approvedBy ?? profile.email,
    details: { channel: deliveryChannel, uncertain: Boolean(delivery.uncertain) },
  });

  logStructuredEvent({
    event: "approval_executed",
    creatorId: profile.id,
    threadId: full.id,
    details: { delivered: delivery.delivered, channel: deliveryChannel },
  });

  await addActivityEvent(
    full.id,
    "creator",
    wasEdited
      ? "Edited and sent collaboration reply"
      : "Approved and sent assistant reply"
  );

  if (delivery.uncertain) {
    await addNotification({
      creatorId: profile.id,
      category: "integration_issues",
      title: `Delivery check needed: ${full.brandName || full.senderName}`,
      body: delivery.warning || "Instagram confirmation was interrupted. Verify before resending.",
      threadId: full.id,
      dedupeKey: `uncertain:${outboxId ?? pending.id}`,
    });
  }

  return {
    thread: (await getThreadWithMessages(full.id))!,
    sentMessage,
    deliveryWarning: delivery.delivered ? undefined : delivery.warning,
  };
}

export async function confirmDealAgreement(input: {
  threadId: string;
  agreedTotal: number;
  confirmedPostDate?: string | null;
}): Promise<ThreadWithMessages> {
  const full = await getThread(input.threadId);
  if (!full) {
    throw new Error("Collaboration not found.");
  }
  const check = validateNegotiationTransition(full.stage, "agreed", {
    creatorConfirmed: true,
  });
  if (!check.valid) {
    throw new Error(check.reason);
  }

  await updateThread(full.id, {
    stage: "agreed",
    agreedTotal: Math.max(0, Math.round(input.agreedTotal)),
    requiresApproval: false,
    deliveryStatus:
      full.deliveryStatus === "not_started"
        ? "in_progress"
        : full.deliveryStatus,
    paymentStatus:
      full.paymentStatus === "not_invoiced"
        ? "awaiting_deposit"
        : full.paymentStatus,
  });

  await rejectPendingMessagesForThread(full.id);
  await ensureDefaultChecklistForThread(full.id, input.confirmedPostDate);
  await addActivityEvent(
    full.id,
    "creator",
    `Confirmed collaboration agreement (${full.currency} ${Math.round(input.agreedTotal).toLocaleString()})`
  );
  await appendAuditLog({
    creatorId: full.creatorId,
    threadId: full.id,
    entityType: "deal",
    entityId: full.id,
    action: "deal_confirmed_agreed",
    actor: "creator",
    details: {
      agreedTotal: Math.max(0, Math.round(input.agreedTotal)),
      confirmedPostDate: input.confirmedPostDate ?? null,
    },
  });

  return (await getThreadWithMessages(full.id))!;
}

export async function regenerateDraftReply(input: {
  threadId: string;
  creatorGuidance: string;
}): Promise<{
  thread: ThreadWithMessages;
  draftMessage: Message;
  decision: AgentDecision;
}> {
  const full = await getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Conversation not found.");
  }

  const latestBrandMessage = [...full.messages]
    .reverse()
    .find((m) => m.sender === "brand");

  if (!latestBrandMessage) {
    throw new Error("No incoming brand message found to draft against.");
  }

  await rejectPendingMessagesForThread(full.id);

  const profile = await getCreatorProfile(full.creatorId);
  const rateCard = await listRateCardItems(full.creatorId);
  const brandHistory = await getBrandHistoryForThread(full);

  const decision = await generateNegotiationDecision({
    profile,
    rateCard,
    thread: full,
    history: full.messages,
    inboundText: latestBrandMessage.body,
    brandHistory,
    creatorGuidance: input.creatorGuidance,
  });

  const draftMessage = await addMessage({
    threadId: full.id,
    sender: "ai_approved",
    body: decision.suggestedReply,
    status: "pending_approval",
    strategyNotes: decision.strategyNotes,
    approvalReason:
      decision.approvalReason ?? "Draft updated with creator instructions.",
    confidence: decision.confidence,
    deliveryChannel: full.source,
    externalMessageId: null,
  });

  const updated = await updateThread(full.id, {
    quotedTotal: decision.quotedTotal ?? full.quotedTotal,
    floorTotal: decision.floorTotal ?? full.floorTotal,
    pricingSnapshot: decision.pricingBreakdown ?? full.pricingSnapshot,
    dealRevision: full.dealRevision + 1,
    requiresApproval: true,
    aiPaused: false,
  });

  await createApprovalRecord({
    creatorId: profile.id,
    threadId: updated.id,
    messageId: draftMessage.id,
    messageBody: draftMessage.body,
    dealRevision: updated.dealRevision,
    rateCardVersion: profile.rateCardVersion,
    proposedBudget: updated.proposedBudget,
    quotedTotal: updated.quotedTotal,
    deliverables: updated.deliverables,
    usageRightsRequested: updated.usageRightsRequested,
    paymentTerms: updated.paymentTerms,
    pricingSnapshot: decision.pricingBreakdown,
  });

  await addActivityEvent(
    full.id,
    "creator",
    `Regenerated draft with instruction: "${input.creatorGuidance}"`
  );

  return {
    thread: (await getThreadWithMessages(full.id))!,
    draftMessage,
    decision,
  };
}

export async function sendManualReply(input: {
  threadId: string;
  body: string;
  pauseAi?: boolean;
}): Promise<{
  thread: ThreadWithMessages;
  sentMessage: Message;
  blockedByWindow?: boolean;
  deliveryWarning?: string;
}> {
  const full = await getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Conversation not found.");
  }

  const cleanBody = input.body.trim();
  if (!cleanBody) {
    throw new Error("Reply body cannot be empty.");
  }

  const profile = await getCreatorProfile(full.creatorId);
  const isSandbox = Boolean(profile.isDemoAccount || full.isDemo);

  if (full.source === "instagram" && !isSandbox) {
    const windowCheck = isInstagramMessagingWindowOpen(full.lastBrandMessageAt);
    if (!windowCheck.open) {
      return {
        thread: full,
        sentMessage: full.messages[full.messages.length - 1],
        blockedByWindow: true,
        deliveryWarning:
          "Instagram 24-hour messaging window has expired. Please reply directly in Instagram or email.",
      };
    }
  }

  await rejectPendingMessagesForThread(full.id);
  await invalidatePendingApprovals(full.id, "superseded");

  const delivery =
    full.source === "instagram" && !isSandbox
      ? await sendDmForCreator(full.creatorId, full.igSenderId, cleanBody)
      : {
          delivered: true,
          channel: "simulator" as const,
          externalMessageId: `sim_man_${Date.now()}`,
        };

  const sentMessage = await addMessage({
    threadId: full.id,
    sender: "creator",
    body: cleanBody,
    status: "sent",
    deliveryChannel: delivery.channel,
    externalMessageId: delivery.externalMessageId,
  });

  await updateThread(full.id, {
    requiresApproval: false,
    aiPaused: input.pauseAi ?? true,
    lastMessagePreview: cleanBody,
  });

  await addActivityEvent(full.id, "creator", "Sent manual reply");

  return {
    thread: (await getThreadWithMessages(full.id))!,
    sentMessage,
    deliveryWarning: delivery.delivered ? undefined : delivery.warning,
  };
}

export async function declineDealThread(input: {
  threadId: string;
  sendPoliteDecline?: boolean;
}): Promise<{ thread: ThreadWithMessages; deliveryWarning?: string }> {
  const full = await getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Conversation not found.");
  }

  await rejectPendingMessagesForThread(full.id);
  await invalidatePendingApprovals(full.id, "superseded");
  const profile = await getCreatorProfile(full.creatorId);
  const isSandbox = Boolean(profile.isDemoAccount || full.isDemo);

  let deliveryWarning: string | undefined;
  let preview = full.lastMessagePreview;

  if (input.sendPoliteDecline) {
    const politeBody =
      "Thank you for thinking of me for this campaign. Unfortunately it isn't the right fit for my schedule right now, so I will have to pass — wishing your team a smooth launch.";
    const windowOpen =
      isSandbox ||
      full.source !== "instagram" ||
      isInstagramMessagingWindowOpen(full.lastBrandMessageAt).open;

    if (!windowOpen) {
      deliveryWarning =
        "Instagram 24-hour messaging window expired; marked declined locally without auto-sending.";
    } else {
      const delivery =
        full.source === "instagram" && !isSandbox
          ? await sendDmForCreator(full.creatorId, full.igSenderId, politeBody)
          : {
              delivered: true,
              channel: "simulator" as const,
              externalMessageId: `sim_dec_${Date.now()}`,
            };
      if (!delivery.delivered && delivery.warning) {
        deliveryWarning = delivery.warning;
      }
      await addMessage({
        threadId: full.id,
        sender: "creator",
        body: politeBody,
        status: "sent",
        deliveryChannel: delivery.channel,
        externalMessageId: delivery.externalMessageId,
      });
      preview = politeBody;
    }
  }

  await updateThread(full.id, {
    stage: "declined",
    requiresApproval: false,
    lastMessagePreview: preview,
  });

  await addActivityEvent(
    full.id,
    "creator",
    input.sendPoliteDecline
      ? "Declined collaboration with polite pass"
      : "Marked collaboration as declined"
  );

  return {
    thread: (await getThreadWithMessages(full.id))!,
    deliveryWarning,
  };
}

export async function draftPaymentFollowUp(input: {
  threadId: string;
  paymentId?: string;
}): Promise<{
  thread: ThreadWithMessages;
  draftMessage: Message;
}> {
  const full = await getThreadWithMessages(input.threadId);
  if (!full) throw new Error("Collaboration not found.");
  const profile = await getCreatorProfile(full.creatorId);
  const payments = await listPayments(full.id);
  const targetPayment = input.paymentId
    ? payments.find((p) => p.id === input.paymentId)
    : payments.find((p) => p.status === "overdue" || p.status === "pending");

  if (!targetPayment) {
    throw new Error("No pending or overdue payment found for this collaboration.");
  }

  const sym =
    targetPayment.currency === "INR"
      ? "₹"
      : targetPayment.currency === "EUR"
        ? "€"
        : targetPayment.currency === "GBP"
          ? "£"
          : "$";

  const invoicePart = targetPayment.invoiceReference
    ? ` (${targetPayment.invoiceReference})`
    : "";
  const duePart = targetPayment.dueDate
    ? ` which was due on ${targetPayment.dueDate}`
    : "";

  const body = `Hi ${full.senderName.split(" ")[0] || "there"}, hope your week is going smoothly! Following up gently on the ${targetPayment.kind} payment of ${sym}${targetPayment.amount.toLocaleString()}${invoicePart}${duePart}. Could you share an update on the settlement timeline? Thank you!`;

  await rejectPendingMessagesForThread(full.id);

  const draftMessage = await addMessage({
    threadId: full.id,
    sender: "ai_approved",
    body,
    status: "pending_approval",
    strategyNotes: `Prepared polite payment follow-up for ${sym}${targetPayment.amount.toLocaleString()} (${targetPayment.status}).`,
    approvalReason: "Payment follow-up draft requires creator review before sending.",
    confidence: 0.96,
    deliveryChannel: full.source,
    externalMessageId: null,
  });

  const updated = await updateThread(full.id, {
    requiresApproval: true,
    dealRevision: full.dealRevision + 1,
  });

  await createApprovalRecord({
    creatorId: profile.id,
    threadId: updated.id,
    messageId: draftMessage.id,
    messageBody: draftMessage.body,
    dealRevision: updated.dealRevision,
    rateCardVersion: profile.rateCardVersion,
  });

  await addActivityEvent(
    full.id,
    "assistant",
    "Prepared polite payment follow-up draft for review"
  );

  return {
    thread: (await getThreadWithMessages(full.id))!,
    draftMessage,
  };
}
