import crypto from "node:crypto";
import { generateNegotiationDecision } from "./agent";
import {
  addActivityEvent,
  addMessage,
  consumeApprovalRecord,
  createApprovalRecord,
  createThread,
  ensureDefaultChecklistForThread,
  findMessageByExternalId,
  findThreadByIgSenderId,
  getActiveApprovalForThread,
  getBrandHistoryForThread,
  getCreatorProfile,
  getThread,
  getThreadWithMessages,
  invalidatePendingApprovals,
  listPayments,
  listRateCardItems,
  markWebhookProcessedIfNew,
  rejectPendingMessagesForThread,
  updateMessage,
  updateThread,
} from "./db";
import { sendInstagramDm } from "./instagram";
import {
  isInstagramMessagingWindowOpen,
  validateNegotiationTransition,
} from "./policy";
import { sendTelegramApprovalAlert } from "./telegram";
import type { AgentDecision, Message, ThreadWithMessages } from "./types";

export interface InboundDmInput {
  igSenderId: string;
  senderHandle?: string;
  senderName?: string;
  text: string;
  externalMessageId?: string | null;
  source: "instagram" | "simulator";
  threadId?: string;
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
    const isNew = markWebhookProcessedIfNew(
      input.externalMessageId,
      "instagram"
    );
    if (!isNew) {
      const existing = input.threadId
        ? getThread(input.threadId)
        : findThreadByIgSenderId(input.igSenderId);
      if (existing) {
        return {
          thread: getThreadWithMessages(existing.id)!,
          inboundMessage: null,
          outboundMessage: null,
          decision: null,
          duplicate: true,
        };
      }
    }
  }

  let existingThread = input.threadId
    ? getThread(input.threadId)
    : findThreadByIgSenderId(input.igSenderId);

  if (!existingThread) {
    const cleanHandle = input.senderHandle?.trim()
      ? input.senderHandle.startsWith("@")
        ? input.senderHandle.trim()
        : `@${input.senderHandle.trim()}`
      : `@ig_${input.igSenderId.slice(-6)}`;
    existingThread = createThread({
      igSenderId: input.igSenderId,
      senderHandle: cleanHandle,
      senderName: input.senderName?.trim() || cleanHandle,
      source: input.source,
    });
  }

  // Invalidate any stale pending drafts/approvals on new brand message
  rejectPendingMessagesForThread(existingThread.id);
  const nowIso = new Date().toISOString();

  const inboundMessage = addMessage({
    threadId: existingThread.id,
    sender: "brand",
    body: cleanText,
    status: "received",
    deliveryChannel: input.source,
    externalMessageId: input.externalMessageId ?? null,
  });

  addActivityEvent(
    existingThread.id,
    "brand",
    `Received message: "${cleanText.slice(0, 72)}${cleanText.length > 72 ? "..." : ""}"`
  );

  // Respect manual creator takeover: when AI is paused, record message only
  if (existingThread.aiPaused) {
    updateThread(existingThread.id, {
      requiresApproval: false,
      lastBrandMessageAt: nowIso,
      lastMessagePreview: cleanText,
    });
    return {
      thread: getThreadWithMessages(existingThread.id)!,
      inboundMessage,
      outboundMessage: null,
      decision: null,
      paused: true,
    };
  }

  const profile = getCreatorProfile();
  const rateCard = listRateCardItems();
  const brandHistory = getBrandHistoryForThread(existingThread);
  const fullBefore = getThreadWithMessages(existingThread.id)!;

  const decision = await generateNegotiationDecision({
    profile,
    rateCard,
    thread: fullBefore,
    history: fullBefore.messages,
    inboundText: cleanText,
    brandHistory,
  });

  const mergedDeliverables = Array.from(
    new Set([
      ...existingThread.deliverables,
      ...decision.extractedDeal.deliverables,
    ])
  );

  let deliveryWarning: string | undefined;
  let outboundMessage: Message;
  let requiresApproval = decision.requiresApproval;
  let approvalReason = decision.approvalReason;

  // Enforce 24-hour Instagram messaging window even for automatic replies
  if (!requiresApproval && input.source === "instagram") {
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
      input.source === "instagram"
        ? await sendInstagramDm(existingThread.igSenderId, decision.suggestedReply)
        : {
            delivered: true,
            channel: "simulator" as const,
            externalMessageId: `sim_auto_${Date.now()}`,
          };

    if (!delivery.delivered && delivery.warning) {
      deliveryWarning = delivery.warning;
    }

    outboundMessage = addMessage({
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

    addActivityEvent(
      existingThread.id,
      "assistant",
      "Sent automatic qualification reply"
    );
  } else {
    outboundMessage = addMessage({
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

    addActivityEvent(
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

  const updated = updateThread(existingThread.id, {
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
    exclusivityRequested:
      decision.extractedDeal.exclusivityRequested ??
      existingThread.exclusivityRequested,
    timeline: decision.extractedDeal.timeline ?? existingThread.timeline,
    missingRequirements: decision.extractedDeal.missingRequirements,
    dealRevision: nextRevision,
    requiresApproval,
    lastBrandMessageAt: nowIso,
    lastMessagePreview: cleanText,
  });

  if (requiresApproval) {
    const approval = createApprovalRecord({
      creatorId: profile.id,
      threadId: updated.id,
      messageId: outboundMessage.id,
      messageBody: outboundMessage.body,
      dealRevision: updated.dealRevision,
      rateCardVersion: profile.rateCardVersion,
    });

    await sendTelegramApprovalAlert({
      thread: updated,
      pendingMessage: outboundMessage,
      approval,
      profile,
    }).catch(() => undefined);
  }

  return {
    thread: getThreadWithMessages(existingThread.id)!,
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
  if (findMessageByExternalId(input.externalMessageId)) {
    return { pausedThreadId: null };
  }

  const existing = findThreadByIgSenderId(input.recipientIgId);
  if (!existing) {
    return { pausedThreadId: null };
  }

  rejectPendingMessagesForThread(existing.id);

  addMessage({
    threadId: existing.id,
    sender: "creator",
    body: input.text,
    status: "sent",
    deliveryChannel: "instagram",
    externalMessageId: input.externalMessageId,
  });

  updateThread(existing.id, {
    aiPaused: true,
    requiresApproval: false,
    lastMessagePreview: input.text,
  });

  addActivityEvent(
    existing.id,
    "creator",
    "Manual Instagram reply detected — assistant paused automatically"
  );

  return { pausedThreadId: existing.id };
}

export async function approvePendingReply(input: {
  threadId: string;
  messageId?: string;
  editedBody?: string;
  approvalToken?: string;
}): Promise<{
  thread: ThreadWithMessages;
  sentMessage: Message;
  blockedByWindow?: boolean;
  alreadyProcessed?: boolean;
  deliveryWarning?: string;
}> {
  const full = getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Conversation not found.");
  }

  const profile = getCreatorProfile();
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

  const activeApproval = getActiveApprovalForThread(full.id);
  if (input.approvalToken && (!activeApproval || activeApproval.token !== input.approvalToken)) {
    return {
      thread: full,
      sentMessage: pending,
      alreadyProcessed: true,
      deliveryWarning: "This approval request was already processed or invalidated.",
    };
  }

  if (activeApproval) {
    if (Date.parse(activeApproval.expiresAt) < Date.now()) {
      invalidatePendingApprovals(full.id);
      throw new Error("This approval expired. Please regenerate a fresh draft.");
    }
    if (
      activeApproval.dealRevision !== full.dealRevision ||
      activeApproval.rateCardVersion !== profile.rateCardVersion
    ) {
      invalidatePendingApprovals(full.id);
      throw new Error(
        "Deal terms or rate card changed since this draft was created. Please regenerate the draft."
      );
    }
    const edited = input.editedBody?.trim();
    if (!edited || edited === pending.body) {
      const currentHash = crypto
        .createHash("sha256")
        .update(pending.body)
        .digest("hex");
      if (currentHash !== activeApproval.messageHash) {
        invalidatePendingApprovals(full.id);
        throw new Error("Draft integrity check failed. Please regenerate.");
      }
    }
  }

  // Enforce 24-hour Instagram messaging window before execution (Scenario G)
  if (full.source === "instagram") {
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

  // Single-use atomic approval consumption (Scenario I)
  if (activeApproval) {
    const consumed = consumeApprovalRecord(activeApproval.id);
    if (!consumed) {
      return {
        thread: getThreadWithMessages(full.id)!,
        sentMessage: pending,
        alreadyProcessed: true,
      };
    }
  }

  const finalBody = input.editedBody?.trim() || pending.body;
  const wasEdited = Boolean(
    input.editedBody?.trim() && input.editedBody.trim() !== pending.body
  );

  const delivery =
    full.source === "instagram"
      ? await sendInstagramDm(full.igSenderId, finalBody)
      : {
          delivered: true,
          channel: "simulator" as const,
          externalMessageId: `sim_app_${Date.now()}`,
        };

  const sentMessage = updateMessage(pending.id, {
    body: finalBody,
    status: "sent",
    sender: wasEdited ? "creator" : "ai_approved",
    externalMessageId: delivery.externalMessageId,
  });

  updateThread(full.id, {
    requiresApproval: false,
    lastMessagePreview: finalBody,
  });

  addActivityEvent(
    full.id,
    "creator",
    wasEdited
      ? "Edited and sent collaboration reply"
      : "Approved and sent assistant reply"
  );

  return {
    thread: getThreadWithMessages(full.id)!,
    sentMessage,
    deliveryWarning: delivery.delivered ? undefined : delivery.warning,
  };
}

export async function confirmDealAgreement(input: {
  threadId: string;
  agreedTotal: number;
  confirmedPostDate?: string | null;
}): Promise<ThreadWithMessages> {
  const full = getThread(input.threadId);
  if (!full) {
    throw new Error("Collaboration not found.");
  }
  const check = validateNegotiationTransition(full.stage, "agreed", {
    creatorConfirmed: true,
  });
  if (!check.valid) {
    throw new Error(check.reason);
  }

  updateThread(full.id, {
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

  rejectPendingMessagesForThread(full.id);
  ensureDefaultChecklistForThread(full.id, input.confirmedPostDate);
  addActivityEvent(
    full.id,
    "creator",
    `Confirmed collaboration agreement (${full.currency} ${Math.round(input.agreedTotal).toLocaleString()})`
  );

  return getThreadWithMessages(full.id)!;
}

export async function regenerateDraftReply(input: {
  threadId: string;
  creatorGuidance: string;
}): Promise<{
  thread: ThreadWithMessages;
  draftMessage: Message;
  decision: AgentDecision;
}> {
  const full = getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Conversation not found.");
  }

  const latestBrandMessage = [...full.messages]
    .reverse()
    .find((m) => m.sender === "brand");

  if (!latestBrandMessage) {
    throw new Error("No incoming brand message found to draft against.");
  }

  rejectPendingMessagesForThread(full.id);

  const profile = getCreatorProfile();
  const rateCard = listRateCardItems();
  const brandHistory = getBrandHistoryForThread(full);

  const decision = await generateNegotiationDecision({
    profile,
    rateCard,
    thread: full,
    history: full.messages,
    inboundText: latestBrandMessage.body,
    brandHistory,
    creatorGuidance: input.creatorGuidance,
  });

  const draftMessage = addMessage({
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

  const updated = updateThread(full.id, {
    quotedTotal: decision.quotedTotal ?? full.quotedTotal,
    floorTotal: decision.floorTotal ?? full.floorTotal,
    dealRevision: full.dealRevision + 1,
    requiresApproval: true,
    aiPaused: false,
  });

  createApprovalRecord({
    creatorId: profile.id,
    threadId: updated.id,
    messageId: draftMessage.id,
    messageBody: draftMessage.body,
    dealRevision: updated.dealRevision,
    rateCardVersion: profile.rateCardVersion,
  });

  addActivityEvent(
    full.id,
    "creator",
    `Regenerated draft with instruction: "${input.creatorGuidance}"`
  );

  return {
    thread: getThreadWithMessages(full.id)!,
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
  const full = getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Conversation not found.");
  }

  const cleanBody = input.body.trim();
  if (!cleanBody) {
    throw new Error("Reply body cannot be empty.");
  }

  if (full.source === "instagram") {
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

  rejectPendingMessagesForThread(full.id);

  const delivery =
    full.source === "instagram"
      ? await sendInstagramDm(full.igSenderId, cleanBody)
      : {
          delivered: true,
          channel: "simulator" as const,
          externalMessageId: `sim_man_${Date.now()}`,
        };

  const sentMessage = addMessage({
    threadId: full.id,
    sender: "creator",
    body: cleanBody,
    status: "sent",
    deliveryChannel: delivery.channel,
    externalMessageId: delivery.externalMessageId,
  });

  updateThread(full.id, {
    requiresApproval: false,
    aiPaused: input.pauseAi ?? true,
    lastMessagePreview: cleanBody,
  });

  addActivityEvent(full.id, "creator", "Sent manual reply");

  return {
    thread: getThreadWithMessages(full.id)!,
    sentMessage,
    deliveryWarning: delivery.delivered ? undefined : delivery.warning,
  };
}

export async function declineDealThread(input: {
  threadId: string;
  sendPoliteDecline?: boolean;
}): Promise<{ thread: ThreadWithMessages; deliveryWarning?: string }> {
  const full = getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Conversation not found.");
  }

  rejectPendingMessagesForThread(full.id);

  let deliveryWarning: string | undefined;
  let preview = full.lastMessagePreview;

  if (input.sendPoliteDecline) {
    const politeBody =
      "Thank you for thinking of me for this campaign. Unfortunately it isn't the right fit for my schedule right now, so I will have to pass — wishing your team a smooth launch.";
    const windowOpen =
      full.source !== "instagram" ||
      isInstagramMessagingWindowOpen(full.lastBrandMessageAt).open;

    if (!windowOpen) {
      deliveryWarning =
        "Instagram 24-hour messaging window expired; marked declined locally without auto-sending.";
    } else {
      const delivery =
        full.source === "instagram"
          ? await sendInstagramDm(full.igSenderId, politeBody)
          : {
              delivered: true,
              channel: "simulator" as const,
              externalMessageId: `sim_dec_${Date.now()}`,
            };
      if (!delivery.delivered && delivery.warning) {
        deliveryWarning = delivery.warning;
      }
      addMessage({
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

  updateThread(full.id, {
    stage: "declined",
    requiresApproval: false,
    lastMessagePreview: preview,
  });

  addActivityEvent(
    full.id,
    "creator",
    input.sendPoliteDecline
      ? "Declined collaboration with polite pass"
      : "Marked collaboration as declined"
  );

  return {
    thread: getThreadWithMessages(full.id)!,
    deliveryWarning,
  };
}

export function draftPaymentFollowUp(input: {
  threadId: string;
  paymentId?: string;
}): {
  thread: ThreadWithMessages;
  draftMessage: Message;
} {
  const full = getThreadWithMessages(input.threadId);
  if (!full) throw new Error("Collaboration not found.");
  const profile = getCreatorProfile();
  const payments = listPayments(full.id);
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

  rejectPendingMessagesForThread(full.id);

  const draftMessage = addMessage({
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

  const updated = updateThread(full.id, {
    requiresApproval: true,
    dealRevision: full.dealRevision + 1,
  });

  createApprovalRecord({
    creatorId: profile.id,
    threadId: updated.id,
    messageId: draftMessage.id,
    messageBody: draftMessage.body,
    dealRevision: updated.dealRevision,
    rateCardVersion: profile.rateCardVersion,
  });

  addActivityEvent(
    full.id,
    "assistant",
    "Prepared polite payment follow-up draft for review"
  );

  return {
    thread: getThreadWithMessages(full.id)!,
    draftMessage,
  };
}
