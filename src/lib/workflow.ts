import { generateNegotiationDecision } from "./agent";
import {
  addMessage,
  createThread,
  ensureDefaultChecklistForThread,
  findMessageByExternalId,
  findThreadByIgSenderId,
  getCreatorProfile,
  getThread,
  getThreadWithMessages,
  listRateCardItems,
  rejectPendingMessagesForThread,
  updateMessage,
  updateThread,
} from "./db";
import { sendInstagramDm } from "./instagram";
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
  inboundMessage: Message;
  outboundMessage: Message | null;
  decision: AgentDecision | null;
  paused?: boolean;
  deliveryWarning?: string;
}

export async function handleInboundDm(
  input: InboundDmInput
): Promise<InboundDmResult> {
  const cleanText = input.text.trim();
  if (!cleanText) {
    throw new Error("Inbound DM text cannot be empty.");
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

  // Cancel stale pending drafts if the brand sent another message
  rejectPendingMessagesForThread(existingThread.id);

  const inboundMessage = addMessage({
    threadId: existingThread.id,
    sender: "brand",
    body: cleanText,
    status: "received",
    deliveryChannel: input.source,
    externalMessageId: input.externalMessageId ?? null,
  });

  // Respect manual creator takeover: when AI is paused, record message only
  if (existingThread.aiPaused) {
    updateThread(existingThread.id, {
      requiresApproval: false,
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
  const fullBefore = getThreadWithMessages(existingThread.id)!;

  const decision = await generateNegotiationDecision({
    profile,
    rateCard,
    thread: fullBefore,
    history: fullBefore.messages,
    inboundText: cleanText,
  });

  const mergedDeliverables = Array.from(
    new Set([
      ...existingThread.deliverables,
      ...decision.extractedDeal.deliverables,
    ])
  );

  let deliveryWarning: string | undefined;
  let outboundMessage: Message;

  if (!decision.requiresApproval) {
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
  } else {
    outboundMessage = addMessage({
      threadId: existingThread.id,
      sender: "ai_approved",
      body: decision.suggestedReply,
      status: "pending_approval",
      strategyNotes: decision.strategyNotes,
      approvalReason: decision.approvalReason,
      confidence: decision.confidence,
      deliveryChannel: input.source,
      externalMessageId: null,
    });
  }

  const updated = updateThread(existingThread.id, {
    brandName: decision.extractedDeal.brandName ?? existingThread.brandName,
    contactEmail:
      decision.extractedDeal.contactEmail ?? existingThread.contactEmail,
    intent: decision.intent,
    stage: decision.extractedDeal.stage,
    deliverables: mergedDeliverables,
    proposedBudget:
      decision.extractedDeal.proposedBudget ?? existingThread.proposedBudget,
    quotedTotal: decision.quotedTotal ?? existingThread.quotedTotal,
    usageRightsRequested:
      decision.extractedDeal.usageRightsRequested ??
      existingThread.usageRightsRequested,
    exclusivityRequested:
      decision.extractedDeal.exclusivityRequested ??
      existingThread.exclusivityRequested,
    timeline: decision.extractedDeal.timeline ?? existingThread.timeline,
    requiresApproval: decision.requiresApproval,
    lastMessagePreview: cleanText,
  });

  if (decision.requiresApproval) {
    await sendTelegramApprovalAlert({
      thread: updated,
      pendingMessage: outboundMessage,
      profile,
    }).catch(() => undefined);
  }

  return {
    thread: getThreadWithMessages(existingThread.id)!,
    inboundMessage,
    outboundMessage,
    decision,
    deliveryWarning,
  };
}

export async function handleCreatorInstagramEcho(input: {
  recipientIgId: string;
  text: string;
  externalMessageId: string;
}): Promise<{ pausedThreadId: string | null }> {
  // Ignore messages sent by CreatorKit itself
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

  return { pausedThreadId: existing.id };
}

export async function approvePendingReply(input: {
  threadId: string;
  messageId?: string;
  editedBody?: string;
}): Promise<{
  thread: ThreadWithMessages;
  sentMessage: Message;
  deliveryWarning?: string;
}> {
  const full = getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Thread not found");
  }

  const pending = input.messageId
    ? full.messages.find((m) => m.id === input.messageId)
    : [...full.messages].reverse().find((m) => m.status === "pending_approval");

  if (!pending) {
    throw new Error("No pending draft found for this thread");
  }

  const finalBody = input.editedBody?.trim() || pending.body;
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
    sender:
      input.editedBody?.trim() && input.editedBody.trim() !== pending.body
        ? "creator"
        : "ai_approved",
    externalMessageId: delivery.externalMessageId,
  });

  const updated = updateThread(full.id, {
    requiresApproval: false,
    agreedTotal:
      full.stage === "agreed"
        ? full.agreedTotal ?? full.quotedTotal ?? full.proposedBudget
        : full.agreedTotal,
    lastMessagePreview: finalBody,
  });

  if (updated.stage === "agreed") {
    ensureDefaultChecklistForThread(full.id);
  }

  return {
    thread: getThreadWithMessages(full.id)!,
    sentMessage,
    deliveryWarning: delivery.delivered ? undefined : delivery.warning,
  };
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
    throw new Error("Thread not found");
  }

  const latestBrandMessage = [...full.messages]
    .reverse()
    .find((m) => m.sender === "brand");

  if (!latestBrandMessage) {
    throw new Error("No inbound brand message to regenerate against");
  }

  rejectPendingMessagesForThread(full.id);

  const profile = getCreatorProfile();
  const rateCard = listRateCardItems();

  const decision = await generateNegotiationDecision({
    profile,
    rateCard,
    thread: full,
    history: full.messages,
    inboundText: latestBrandMessage.body,
    creatorGuidance: input.creatorGuidance,
  });

  const draftMessage = addMessage({
    threadId: full.id,
    sender: "ai_approved",
    body: decision.suggestedReply,
    status: "pending_approval",
    strategyNotes: decision.strategyNotes,
    approvalReason:
      decision.approvalReason ?? "Regenerated with creator guidance.",
    confidence: decision.confidence,
    deliveryChannel: full.source,
    externalMessageId: null,
  });

  updateThread(full.id, {
    quotedTotal: decision.quotedTotal ?? full.quotedTotal,
    stage: decision.extractedDeal.stage,
    requiresApproval: true,
    aiPaused: false,
  });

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
  deliveryWarning?: string;
}> {
  const full = getThreadWithMessages(input.threadId);
  if (!full) {
    throw new Error("Thread not found");
  }

  const cleanBody = input.body.trim();
  if (!cleanBody) {
    throw new Error("Reply body cannot be empty");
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
    throw new Error("Thread not found");
  }

  rejectPendingMessagesForThread(full.id);

  let deliveryWarning: string | undefined;
  let preview = full.lastMessagePreview;

  if (input.sendPoliteDecline) {
    const politeBody =
      "Thanks so much for thinking of me! Unfortunately this campaign isn't the right fit for my schedule/content right now, so I'll have to pass — wishing your team a great launch!";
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

  updateThread(full.id, {
    stage: "declined",
    requiresApproval: false,
    lastMessagePreview: preview,
  });

  return {
    thread: getThreadWithMessages(full.id)!,
    deliveryWarning,
  };
}
