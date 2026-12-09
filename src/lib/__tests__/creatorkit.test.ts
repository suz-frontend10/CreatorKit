import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  closeDb,
  createDealTask,
  ensureDefaultChecklistForThread,
  getCreatorProfile,
  listDealTasks,
  listRateCardItems,
  updateDealTask,
} from "../db";
import {
  parseInstagramWebhookEvents,
  verifyMetaSignature,
} from "../instagram";
import { calculatePackageEstimate, evaluateApprovalPolicy } from "../policy";
import {
  approvePendingReply,
  declineDealThread,
  handleCreatorInstagramEcho,
  handleInboundDm,
  regenerateDraftReply,
} from "../workflow";

let tempDir: string;

beforeEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.INSTAGRAM_ACCESS_TOKEN;
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "creatorkit-test-"));
  process.env.CREATORKIT_DB_PATH = path.join(tempDir, "test.db");
});

afterEach(() => {
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("CreatorKit Hybrid Policy & Rate Card", () => {
  it("calculates package target and floor totals accurately", () => {
    const rateCard = listRateCardItems();
    const est = calculatePackageEstimate(
      "1 Instagram Reel + 1 Story Set + 30-day paid whitelisting",
      rateCard
    );
    expect(est.targetTotal).toBe(1800 + 550 + 600);
    expect(est.floorTotal).toBe(1400 + 400 + 400);
    expect(est.matchedItems.length).toBe(3);
  });

  it("allows auto-reply for initial qualification with no pricing", () => {
    const profile = getCreatorProfile();
    const policy = evaluateApprovalPolicy({
      profile,
      intent: "brand_deal",
      confidence: 0.94,
      suggestedReply:
        "Hey! Thanks for reaching out. Could you share your target timeline, deliverables, and campaign budget?",
      quotedTotal: null,
      extractedDeal: {
        brandName: "Solace",
        contactEmail: null,
        deliverables: [],
        proposedBudget: null,
        usageRightsRequested: null,
        exclusivityRequested: null,
        timeline: null,
        stage: "qualifying",
      },
      inboundText: "Hi! Are you open to a paid collab next month?",
    });
    expect(policy.requiresApproval).toBe(false);
  });

  it("forces creator approval when reply quotes pricing or mentions usage rights", () => {
    const profile = getCreatorProfile();
    const policy = evaluateApprovalPolicy({
      profile,
      intent: "negotiation",
      confidence: 0.95,
      suggestedReply:
        "My package rate for 1 Reel + 30-day whitelisting is $2,200.",
      quotedTotal: 2200,
      extractedDeal: {
        brandName: "Lumina",
        contactEmail: null,
        deliverables: ["1x Dedicated Instagram Reel"],
        proposedBudget: 1200,
        usageRightsRequested: "30 days",
        exclusivityRequested: null,
        timeline: "Jan",
        stage: "negotiating",
      },
      inboundText: "Can you do $1,200 with 30-day whitelisting?",
    });
    expect(policy.requiresApproval).toBe(true);
    expect(policy.approvalReason).toBeTruthy();
  });
});

describe("Meta Instagram Webhook Helpers", () => {
  it("verifies HMAC-SHA256 signatures with timingSafeEqual", () => {
    const secret = "test_meta_secret";
    const body = JSON.stringify({ object: "instagram", entry: [] });
    const sig =
      "sha256=" +
      crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");

    expect(verifyMetaSignature(body, sig, secret)).toBe(true);
    expect(verifyMetaSignature(body, "sha256=deadbeef", secret)).toBe(false);
    expect(verifyMetaSignature(body, null, secret)).toBe(false);
  });

  it("parses inbound messages and skips echo events", () => {
    const events = parseInstagramWebhookEvents({
      object: "instagram",
      entry: [
        {
          messaging: [
            {
              sender: { id: "brand_123" },
              recipient: { id: "creator_1" },
              timestamp: 1700000000,
              message: { mid: "m1", text: "Hello, collab?" },
            },
            {
              sender: { id: "creator_1" },
              recipient: { id: "brand_123" },
              timestamp: 1700000001,
              message: { mid: "m2", is_echo: true, text: "Auto echo" },
            },
          ],
        },
      ],
    });
    expect(events).toHaveLength(1);
    expect(events[0].senderId).toBe("brand_123");
    expect(events[0].text).toBe("Hello, collab?");
  });
});

describe("End-to-End Hybrid Negotiation Workflow", () => {
  it("auto-qualifies initial outreach, queues counter-offer for approval, regenerates, and approves", async () => {
    // 1. Initial outreach without budget -> Auto-replied
    const step1 = await handleInboundDm({
      igSenderId: "ig_test_brand_42",
      senderHandle: "@peakbrew",
      senderName: "PeakBrew",
      text: "Hey Maya! We're PeakBrew and love your morning Reels. Open to partnering next month?",
      source: "simulator",
    });

    expect(step1.decision?.requiresApproval).toBe(false);
    expect(step1.outboundMessage?.sender).toBe("ai_auto");
    expect(step1.outboundMessage?.status).toBe("sent");
    expect(step1.thread.stage).toBe("qualifying");

    // 2. Brand replies with lowball offer + whitelisting -> Held for approval
    const step2 = await handleInboundDm({
      igSenderId: "ig_test_brand_42",
      text: "We want 1 Instagram Reel + 1 Story Set + 30-day whitelisting for $900 total.",
      source: "simulator",
    });

    expect(step2.decision?.requiresApproval).toBe(true);
    expect(step2.outboundMessage?.status).toBe("pending_approval");
    expect(step2.thread.requiresApproval).toBe(true);
    expect(step2.thread.proposedBudget).toBe(900);
    // Floor for Reel (1400) + Story (400) + Usage (400) = 2200; counter must not drop below floor
    expect(step2.decision?.quotedTotal).toBeGreaterThanOrEqual(2200);

    // 3. Creator regenerates with custom guidance
    const regen = await regenerateDraftReply({
      threadId: step2.thread.id,
      creatorGuidance: "Offer $2,300 all-in for Jan launch",
    });
    expect(regen.draftMessage.status).toBe("pending_approval");
    expect(regen.draftMessage.body).toContain("2,300");

    // 4. Creator approves & sends
    const approved = await approvePendingReply({
      threadId: step2.thread.id,
    });
    expect(approved.sentMessage.status).toBe("sent");
    expect(approved.thread.requiresApproval).toBe(false);
  });

  it("classifies fan compliments mentioning Reels as fan_dm and auto-replies", async () => {
    const res = await handleInboundDm({
      igSenderId: "ig_fan_999",
      senderHandle: "@alex.desksetup",
      senderName: "Alex",
      text: "Your latest desk makeover Reel was insane!! Which monitor light bar are you using?",
      source: "simulator",
    });
    expect(res.decision?.intent).toBe("fan_dm");
    expect(res.decision?.requiresApproval).toBe(false);
    expect(res.outboundMessage?.status).toBe("sent");
  });

  it("auto-pauses AI when creator replies manually in Instagram and ignores own echo", async () => {
    const first = await handleInboundDm({
      igSenderId: "ig_brand_echo_1",
      senderHandle: "@solace",
      senderName: "Solace",
      text: "Hey! Open to a paid Reel collab?",
      source: "instagram",
    });
    expect(first.outboundMessage?.externalMessageId).toBeTruthy();

    // Own CreatorKit echo should NOT pause AI
    const ownEcho = await handleCreatorInstagramEcho({
      recipientIgId: "ig_brand_echo_1",
      text: first.outboundMessage!.body,
      externalMessageId: first.outboundMessage!.externalMessageId!,
    });
    expect(ownEcho.pausedThreadId).toBeNull();

    // Manual reply sent by creator from IG app -> pauses AI
    const manualEcho = await handleCreatorInstagramEcho({
      recipientIgId: "ig_brand_echo_1",
      text: "Hey, jumping in directly — let's hop on a call!",
      externalMessageId: "ig_manual_app_msg_99",
    });
    expect(manualEcho.pausedThreadId).toBe(first.thread.id);

    // Subsequent brand DM is logged without AI auto-reply
    const followUp = await handleInboundDm({
      igSenderId: "ig_brand_echo_1",
      text: "Sounds great, Tuesday at 2pm?",
      source: "instagram",
    });
    expect(followUp.paused).toBe(true);
    expect(followUp.outboundMessage).toBeNull();
    expect(followUp.thread.aiPaused).toBe(true);
  });

  it("generates default deliverable checklist and supports custom deadlines & decline", async () => {
    const deal = await handleInboundDm({
      igSenderId: "ig_brand_chk_77",
      senderHandle: "@brightlamp",
      senderName: "BrightLamp",
      text: "Hi! BrightLamp here, we have $2,000 for 1 Reel + 30-day usage rights.",
      source: "simulator",
    });

    const checklist = ensureDefaultChecklistForThread(deal.thread.id);
    expect(checklist.length).toBe(6);
    expect(checklist.some((t) => t.category === "draft_due")).toBe(true);
    expect(checklist.some((t) => t.category === "post_live")).toBe(true);

    const custom = createDealTask({
      threadId: deal.thread.id,
      title: "Upload raw B-roll to Google Drive",
      dueDate: "2026-12-20",
    });
    const updated = updateDealTask(custom.id, { completed: true });
    expect(updated.completed).toBe(true);
    expect(listDealTasks(deal.thread.id).length).toBe(7);

    const declined = await declineDealThread({
      threadId: deal.thread.id,
      sendPoliteDecline: true,
    });
    expect(declined.thread.stage).toBe("declined");
    expect(declined.thread.requiresApproval).toBe(false);
  });
});
