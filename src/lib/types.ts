export type DealStage =
  | "lead"
  | "qualifying"
  | "quoted"
  | "negotiating"
  | "agreed"
  | "declined";

export type DeliveryStatus =
  | "not_started"
  | "in_progress"
  | "draft_submitted"
  | "revision_requested"
  | "approved"
  | "published"
  | "completed";

export type PaymentStatus =
  | "not_invoiced"
  | "pending"
  | "awaiting_deposit"
  | "partially_paid"
  | "awaiting_payment"
  | "paid"
  | "overdue";

export type ApprovalStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "expired"
  | "superseded"
  | "sending"
  | "sent"
  | "failed";

export type RoundingRule = "nearest_integer" | "round_up_10" | "round_down_10";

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

export type OutboundDeliveryStatus =
  | "pending"
  | "approved"
  | "queued"
  | "sending"
  | "sent"
  | "failed"
  | "delivery_uncertain"
  | "expired"
  | "cancelled";

export type PricingType = "fixed" | "percent";

export type RateItemKind = "deliverable" | "addon";

export type AutomationMode = "manual" | "draft_only" | "safe_auto";

export type SuitabilityCategory =
  | "suitable"
  | "needs_clarification"
  | "requires_negotiation"
  | "potential_conflict"
  | "not_aligned";

export interface SuitabilityAssessment {
  category: SuitabilityCategory;
  label: string;
  reasons: string[];
}

export interface CreatorAvailability {
  workingDays: number[]; // 0=Sun..6=Sat
  maxActiveCollabs: number;
  bufferDays: number;
  unavailableDates: string[]; // YYYY-MM-DD
}

export interface CreatorProfile {
  id: number;
  handle: string;
  displayName: string;
  email: string;
  niche: string;
  followers: number;
  avgReelViews: number;
  engagementRate: number;
  currency: string;
  timezone: string;
  preferredLanguage: string;
  formality: "casual" | "balanced" | "formal";
  greetingStyle: string;
  voiceTone: string;
  negotiationStyle: string;
  paymentTerms: string;
  preferredCategories: string[];
  disallowedCategories: string[];
  customPrompt: string;
  automationMode: AutomationMode;
  globalAiPaused: boolean;
  onboardingCompleted: boolean;
  autoReplyInitialQualification: boolean;
  autoReplyNonDeals: boolean;
  acceptGiftedCollabs: boolean;
  barterMinValue: number;
  sharePricingInTelegram: boolean;
  telegramChatId?: string | null;
  digestEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string; // HH:MM
  quietHoursEnabled: boolean;
  availability: CreatorAvailability;
  rateCardVersion: number;
  isDemoAccount?: boolean;
  updatedAt: string;
}

export interface RateCardItem {
  id: string;
  creatorId: number;
  name: string;
  code: string;
  kind: RateItemKind;
  pricingType: PricingType;
  targetPrice: number;
  floorPrice: number;
  currency: string;
  unit: string;
  description: string;
  enabled: boolean;
}

export interface ExtractedDealInfo {
  brandName: string | null;
  contactEmail: string | null;
  collaborationType: string | null;
  campaignObjective: string | null;
  deliverables: string[];
  proposedBudget: number | null;
  usageRightsRequested: string | null;
  usageStartDate: string | null;
  usageEndDate: string | null;
  exclusivityRequested: string | null;
  exclusivityCategory: string | null;
  exclusivityEndDate: string | null;
  timeline: string | null;
  confirmedDeadlineDate: string | null;
  revisionsRequested: number | null;
  rushRequested: boolean;
  rawFootageRequested: boolean;
  missingRequirements: string[];
  stage: DealStage;
}

export interface PricingBreakdown {
  currency: string;
  baseMinor: number;
  addonMinor: number;
  discountMinor?: number;
  discountAmount?: number;
  roundingRule?: RoundingRule;
  targetTotal: number;
  floorTotal: number;
  brandOffer: number | null;
  gapFromTarget: number | null;
  gapFromFloor: number | null;
  rateCardVersion?: number;
  snapshotAt?: string;
  warnings?: string[];
  lineItems: Array<{
    label: string;
    quantity: number;
    targetAmount: number;
    floorAmount: number;
  }>;
}

export interface ApprovalRecord {
  id: string;
  token: string;
  creatorId: number;
  threadId: string;
  messageId: string;
  messageHash: string;
  dealRevision: number;
  brandOfferVersion?: number;
  rateCardVersion: number;
  proposedBudget?: number | null;
  quotedTotal?: number | null;
  deliverables?: string[];
  usageRightsRequested?: string | null;
  paymentTerms?: string | null;
  pricingSnapshot?: PricingBreakdown | null;
  status: ApprovalStatus | "pending" | "invalidated";
  expiresAt: string;
  approvedAt?: string | null;
  approvedBy?: string | null;
  consumedAt: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface CommercialAuditLog {
  id: string;
  creatorId: number;
  threadId: string | null;
  entityType: "approval" | "pricing" | "payment" | "deal" | "auth" | "brand";
  entityId: string;
  action: string;
  actor: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface OutboundDeliveryRecord {
  id: string;
  creatorId: number;
  threadId: string;
  messageId: string;
  approvalId: string | null;
  channel: "instagram" | "simulator";
  recipientId: string;
  body: string;
  status: OutboundDeliveryStatus;
  externalMessageId: string | null;
  errorMessage: string | null;
  idempotencyKey: string;
  attempts: number;
  createdAt: string;
  updatedAt: string;
}

export interface Thread {
  id: string;
  creatorId: number;
  brandId: string | null;
  igSenderId: string;
  senderHandle: string;
  senderName: string;
  brandName: string | null;
  contactEmail: string | null;
  collaborationType: string | null;
  campaignObjective: string | null;
  intent: MessageIntent;
  stage: DealStage;
  deliveryStatus: DeliveryStatus;
  paymentStatus: PaymentStatus;
  deliverables: string[];
  proposedBudget: number | null;
  quotedTotal: number | null;
  floorTotal: number | null;
  agreedTotal: number | null;
  currency: string;
  usageRightsRequested: string | null;
  usageStartDate: string | null;
  usageEndDate: string | null;
  exclusivityRequested: string | null;
  exclusivityCategory: string | null;
  exclusivityEndDate: string | null;
  timeline: string | null;
  paymentTerms: string | null;
  missingRequirements: string[];
  suitability: SuitabilityAssessment | null;
  pricingSnapshot?: PricingBreakdown | null;
  dealRevision: number;
  requiresApproval: boolean;
  latestApproval?: ApprovalRecord | null;
  aiPaused: boolean;
  archived: boolean;
  isDemo: boolean;
  lastBrandMessageAt: string | null;
  lastMessagePreview: string;
  source: "instagram" | "simulator";
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  threadId: string;
  sender: MessageSender;
  body: string;
  status: MessageStatus;
  deliveryStatus?: OutboundDeliveryStatus | null;
  strategyNotes: string | null;
  approvalReason: string | null;
  confidence: number | null;
  deliveryChannel: "instagram" | "simulator";
  externalMessageId: string | null;
  createdAt: string;
}

export interface ThreadWithMessages extends Thread {
  messages: Message[];
  activeApproval: ApprovalRecord | null;
  latestApproval?: ApprovalRecord | null;
  latestDelivery: OutboundDeliveryRecord | null;
}

export type DealTaskCategory =
  | "contract"
  | "brief"
  | "draft_due"
  | "brand_review"
  | "post_live"
  | "invoice"
  | "payment"
  | "rights_end"
  | "custom";

export interface DealTask {
  id: string;
  creatorId: number;
  threadId: string;
  brandName: string;
  title: string;
  category: DealTaskCategory;
  dueDate: string | null;
  isContractual: boolean;
  completed: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  creatorId: number;
  threadId: string;
  brandName: string;
  kind: "deposit" | "partial" | "final" | "full" | "refund" | "correction";
  amount: number;
  currency: string;
  invoiceReference: string | null;
  dueDate: string | null;
  paidAt: string | null;
  status: "pending" | "paid" | "overdue";
  verificationSource: "creator_marked";
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BrandRecord {
  id: string;
  creatorId: number;
  name: string;
  handle: string;
  contactName: string | null;
  contactEmail: string | null;
  category: string | null;
  communicationPreferences: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BrandSummary extends BrandRecord {
  dealCount: number;
  agreedDealCount: number;
  totalAgreedValue: number;
  lastAgreedRate: number | null;
  lastDeliverables: string[];
  paidCount: number;
  overdueCount: number;
  activeThreadIds: string[];
}

export interface ActivityEvent {
  id: string;
  threadId: string;
  actor: "creator" | "assistant" | "brand" | "system";
  summary: string;
  createdAt: string;
}

export type NotificationCategory =
  | "approvals"
  | "deadlines"
  | "payments"
  | "collaboration_updates"
  | "integration_issues";

export interface NotificationItem {
  id: string;
  creatorId: number;
  category: NotificationCategory;
  title: string;
  body: string;
  threadId: string | null;
  dedupeKey: string;
  read: boolean;
  createdAt: string;
}

export type BackgroundJobType =
  | "deadline_check"
  | "overdue_payment_check"
  | "rights_expiry_check"
  | "unanswered_followup_prep"
  | "weekly_digest";

export interface BackgroundJob {
  id: string;
  creatorId: number;
  type: BackgroundJobType;
  scheduledFor: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  attempts: number;
  idempotencyKey: string;
  lastError: string | null;
  payloadJson: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentDecision {
  intent: MessageIntent;
  confidence: number;
  requiresApproval: boolean;
  approvalReason: string | null;
  suggestedReply: string;
  strategyNotes: string;
  quotedTotal: number | null;
  floorTotal: number | null;
  pricingBreakdown: PricingBreakdown | null;
  suitability: SuitabilityAssessment;
  toolsUsed: string[];
  extractedDeal: ExtractedDealInfo;
  provider: "gemini" | "fallback";
}

export interface IntegrationItemStatus {
  status:
    | "connected"
    | "not_connected"
    | "action_required"
    | "permission_restricted"
    | "connection_expired";
  label: string;
  detail: string;
  actionHint?: string;
}

export interface InstagramConnectionRecord {
  creatorId: number;
  igUserId: string;
  igUsername: string | null;
  accessToken: string;
  authKind: "instagram_login" | "page_graph";
  expiresAt: string | null;
  scopes: string[];
  status: "connected" | "connection_expired" | "permission_restricted";
  updatedAt: string;
}

export interface IntegrationStatus {
  geminiConfigured: boolean;
  geminiModel: string;
  instagramConfigured: boolean;
  instagramOAuthConfigured?: boolean;
  instagramUsername?: string | null;
  metaVerifyTokenSet: boolean;
  metaAppSecretSet: boolean;
  telegramConfigured: boolean;
  instagram: IntegrationItemStatus;
  telegram: IntegrationItemStatus;
  gemini: IntegrationItemStatus;
}

export interface CreatorSession {
  creatorId: number;
  handle: string;
  displayName: string;
  email: string;
  sessionVersion: number;
  isDemoWorkspace: boolean;
}
