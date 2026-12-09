export type DealStage =
  | "lead"
  | "qualifying"
  | "quoted"
  | "negotiating"
  | "agreed"
  | "declined";

export type MessageIntent =
  | "brand_deal"
  | "collab_gifted"
  | "negotiation"
  | "follow_up"
  | "fan_dm"
  | "spam";

export type MessageSender = "brand" | "ai_auto" | "ai_approved" | "creator";

export type MessageStatus =
  | "received"
  | "pending_approval"
  | "sent"
  | "rejected";

export interface CreatorProfile {
  id: number;
  handle: string;
  displayName: string;
  niche: string;
  followers: number;
  avgReelViews: number;
  engagementRate: number;
  currency: string;
  voiceTone: string;
  paymentTerms: string;
  disallowedCategories: string[];
  autoReplyInitialQualification: boolean;
  autoReplyNonDeals: boolean;
  acceptGiftedCollabs: boolean;
  barterMinValue: number;
  updatedAt: string;
}

export interface RateCardItem {
  id: string;
  name: string;
  code: string;
  targetPrice: number;
  floorPrice: number;
  unit: string;
  description: string;
  enabled: boolean;
}

export interface ExtractedDealInfo {
  brandName: string | null;
  contactEmail: string | null;
  deliverables: string[];
  proposedBudget: number | null;
  usageRightsRequested: string | null;
  exclusivityRequested: string | null;
  timeline: string | null;
  stage: DealStage;
}

export interface Thread {
  id: string;
  igSenderId: string;
  senderHandle: string;
  senderName: string;
  brandName: string | null;
  contactEmail: string | null;
  intent: MessageIntent;
  stage: DealStage;
  deliverables: string[];
  proposedBudget: number | null;
  quotedTotal: number | null;
  agreedTotal: number | null;
  usageRightsRequested: string | null;
  exclusivityRequested: string | null;
  timeline: string | null;
  requiresApproval: boolean;
  aiPaused: boolean;
  lastMessagePreview: string;
  source: "instagram" | "simulator";
  createdAt: string;
  updatedAt: string;
}

export type DealTaskCategory =
  | "contract"
  | "brief"
  | "draft_due"
  | "post_live"
  | "payment"
  | "rights_end"
  | "custom";

export interface DealTask {
  id: string;
  threadId: string;
  brandName: string;
  title: string;
  category: DealTaskCategory;
  dueDate: string | null; // YYYY-MM-DD
  completed: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  threadId: string;
  sender: MessageSender;
  body: string;
  status: MessageStatus;
  strategyNotes: string | null;
  approvalReason: string | null;
  confidence: number | null;
  deliveryChannel: "instagram" | "simulator";
  externalMessageId: string | null;
  createdAt: string;
}

export interface ThreadWithMessages extends Thread {
  messages: Message[];
}

export interface AgentDecision {
  intent: MessageIntent;
  confidence: number;
  requiresApproval: boolean;
  approvalReason: string | null;
  suggestedReply: string;
  strategyNotes: string;
  quotedTotal: number | null;
  extractedDeal: ExtractedDealInfo;
  provider: "gemini" | "demo";
}

export interface IntegrationStatus {
  geminiConfigured: boolean;
  geminiModel: string;
  instagramConfigured: boolean;
  metaVerifyTokenSet: boolean;
  metaAppSecretSet: boolean;
  telegramConfigured: boolean;
}
