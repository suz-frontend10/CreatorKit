import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type {
  CreatorProfile,
  DealStage,
  DealTask,
  DealTaskCategory,
  Message,
  MessageIntent,
  MessageSender,
  MessageStatus,
  RateCardItem,
  Thread,
  ThreadWithMessages,
} from "./types";

let cachedDb: DatabaseSync | null = null;
let cachedDbPath: string | null = null;

function resolveDbPath(): string {
  const custom = process.env.CREATORKIT_DB_PATH?.trim();
  if (custom) return custom;
  return path.join(process.cwd(), "data", "creatorkit.db");
}

export function getDb(): DatabaseSync {
  const dbPath = resolveDbPath();
  if (cachedDb && cachedDbPath === dbPath) {
    return cachedDb;
  }
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // ignore close errors on rebind
    }
  }
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  initSchema(db);
  seedIfEmpty(db);
  cachedDb = db;
  cachedDbPath = dbPath;
  return db;
}

export function closeDb(): void {
  if (cachedDb) {
    cachedDb.close();
    cachedDb = null;
    cachedDbPath = null;
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS creator_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      handle TEXT NOT NULL,
      display_name TEXT NOT NULL,
      niche TEXT NOT NULL,
      followers INTEGER NOT NULL,
      avg_reel_views INTEGER NOT NULL,
      engagement_rate REAL NOT NULL,
      currency TEXT NOT NULL,
      voice_tone TEXT NOT NULL,
      payment_terms TEXT NOT NULL,
      disallowed_categories TEXT NOT NULL,
      auto_reply_initial_qualification INTEGER NOT NULL DEFAULT 1,
      auto_reply_non_deals INTEGER NOT NULL DEFAULT 1,
      accept_gifted_collabs INTEGER NOT NULL DEFAULT 0,
      barter_min_value INTEGER NOT NULL DEFAULT 500,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_card_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      target_price INTEGER NOT NULL,
      floor_price INTEGER NOT NULL,
      unit TEXT NOT NULL,
      description TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      ig_sender_id TEXT NOT NULL,
      sender_handle TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      brand_name TEXT,
      contact_email TEXT,
      intent TEXT NOT NULL,
      stage TEXT NOT NULL,
      deliverables_json TEXT NOT NULL DEFAULT '[]',
      proposed_budget INTEGER,
      quoted_total INTEGER,
      agreed_total INTEGER,
      usage_rights_requested TEXT,
      exclusivity_requested TEXT,
      timeline TEXT,
      requires_approval INTEGER NOT NULL DEFAULT 0,
      ai_paused INTEGER NOT NULL DEFAULT 0,
      last_message_preview TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'simulator',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_threads_ig_sender ON threads(ig_sender_id);
    CREATE INDEX IF NOT EXISTS idx_threads_updated_at ON threads(updated_at DESC);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL,
      strategy_notes TEXT,
      approval_reason TEXT,
      confidence REAL,
      delivery_channel TEXT NOT NULL DEFAULT 'simulator',
      external_message_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_thread_created ON messages(thread_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS deal_tasks (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      brand_name TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      due_date TEXT,
      completed INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_deal_tasks_due ON deal_tasks(due_date ASC);
  `);

  // Safe migration for existing databases created prior to ai_paused column
  const cols = db.prepare("PRAGMA table_info(threads)").all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === "ai_paused")) {
    db.exec("ALTER TABLE threads ADD COLUMN ai_paused INTEGER NOT NULL DEFAULT 0;");
  }
}

function seedIfEmpty(db: DatabaseSync): void {
  const profileRow = db
    .prepare("SELECT COUNT(*) as cnt FROM creator_profile")
    .get() as { cnt: number };

  const now = new Date().toISOString();

  if (profileRow.cnt === 0) {
    db.prepare(
      `INSERT INTO creator_profile (
        id, handle, display_name, niche, followers, avg_reel_views, engagement_rate,
        currency, voice_tone, payment_terms, disallowed_categories,
        auto_reply_initial_qualification, auto_reply_non_deals, accept_gifted_collabs,
        barter_min_value, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      1,
      "@maya.creates",
      "Maya Lin",
      "Tech, Productivity & Everyday Lifestyle",
      148000,
      54000,
      4.8,
      "USD",
      "Warm, concise, confident creator voice. Friendly but business-savvy; never needy.",
      "50% deposit upon signing, 50% Net-15 after live post. Written agreement required.",
      JSON.stringify(["Crypto / Gambling", "Unverified Supplements", "MLM"]),
      1,
      1,
      0,
      600,
      now
    );
  }

  const rateRow = db
    .prepare("SELECT COUNT(*) as cnt FROM rate_card_items")
    .get() as { cnt: number };

  if (rateRow.cnt === 0) {
    const defaultRates: RateCardItem[] = [
      {
        id: "rc_reel",
        name: "Dedicated Instagram Reel",
        code: "IG_REEL",
        targetPrice: 1800,
        floorPrice: 1400,
        unit: "per Reel (up to 60s)",
        description: "Concept, scripting, filming, editing, caption & 1 round of revisions.",
        enabled: true,
      },
      {
        id: "rc_stories",
        name: "Instagram Story Set",
        code: "IG_STORY_SET",
        targetPrice: 550,
        floorPrice: 400,
        unit: "per 3-5 frames w/ link sticker",
        description: "Organic story sequence with brand tag and tracked CTA link.",
        enabled: true,
      },
      {
        id: "rc_carousel",
        name: "Feed Carousel / Static Post",
        code: "IG_CAROUSEL",
        targetPrice: 1100,
        floorPrice: 850,
        unit: "per post",
        description: "Multi-slide editorial photography or educational carousel.",
        enabled: true,
      },
      {
        id: "rc_usage",
        name: "Paid Usage / Whitelisting",
        code: "USAGE_30D",
        targetPrice: 600,
        floorPrice: 400,
        unit: "per 30 days",
        description: "Permission for brand to boost post or run Spark/Partnership Ads.",
        enabled: true,
      },
      {
        id: "rc_exclusivity",
        name: "Category Exclusivity",
        code: "EXCLUSIVITY_30D",
        targetPrice: 500,
        floorPrice: 350,
        unit: "per 30 days",
        description: "No competing category sponsors during exclusivity window.",
        enabled: true,
      },
    ];

    const insertRate = db.prepare(
      `INSERT INTO rate_card_items (id, name, code, target_price, floor_price, unit, description, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of defaultRates) {
      insertRate.run(
        item.id,
        item.name,
        item.code,
        item.targetPrice,
        item.floorPrice,
        item.unit,
        item.description,
        item.enabled ? 1 : 0
      );
    }
  }

  const threadRow = db
    .prepare("SELECT COUNT(*) as cnt FROM threads")
    .get() as { cnt: number };

  if (threadRow.cnt === 0) {
    seedSampleThreads(db);
  }

  const taskRow = db
    .prepare("SELECT COUNT(*) as cnt FROM deal_tasks")
    .get() as { cnt: number };

  if (taskRow.cnt === 0) {
    seedSampleTasks(db);
  }
}

function isoDateOffset(daysFromToday: number): string {
  const d = new Date(Date.now() + daysFromToday * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function seedSampleTasks(db: DatabaseSync): void {
  const nordicExists = db
    .prepare("SELECT id FROM threads WHERE id = 'thr_nordic_key'")
    .get();
  if (!nordicExists) return;

  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO deal_tasks (id, thread_id, brand_name, title, category, due_date, completed, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const sampleTasks: Array<[string, string, string, string, DealTaskCategory, string | null, number, string | null]> = [
    ["tsk_nk_1", "thr_nordic_key", "NordicKey", "Contract signed & 50% deposit paid", "contract", isoDateOffset(-1), 1, "Signed & deposit received"],
    ["tsk_nk_2", "thr_nordic_key", "NordicKey", "Keyboard sample & creative brief received", "brief", isoDateOffset(1), 1, "Tracking delivered"],
    ["tsk_nk_3", "thr_nordic_key", "NordicKey", "Submit draft Reel + Story frames for brand review", "draft_due", isoDateOffset(3), 0, "Send unlisted preview link to partnerships@nordickey.io"],
    ["tsk_nk_4", "thr_nordic_key", "NordicKey", "Go-Live: Publish Reel + 3-5 Story frames", "post_live", isoDateOffset(7), 0, "Use tracked link sticker"],
    ["tsk_nk_5", "thr_nordic_key", "NordicKey", "Send remaining 50% Net-15 invoice", "payment", isoDateOffset(8), 0, null],
    ["tsk_nk_6", "thr_nordic_key", "NordicKey", "30-day mechanical keyboard exclusivity ends", "rights_end", isoDateOffset(37), 0, "Can accept competing keyboard sponsors after this date"],
  ];

  for (const t of sampleTasks) {
    insert.run(t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], now, now);
  }
}

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

function seedSampleThreads(db: DatabaseSync): void {
  const insertThread = db.prepare(`
    INSERT INTO threads (
      id, ig_sender_id, sender_handle, sender_name, brand_name, contact_email,
      intent, stage, deliverables_json, proposed_budget, quoted_total, agreed_total,
      usage_rights_requested, exclusivity_requested, timeline, requires_approval,
      last_message_preview, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertMsg = db.prepare(`
    INSERT INTO messages (
      id, thread_id, sender, body, status, strategy_notes, approval_reason,
      confidence, delivery_channel, external_message_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Thread 1: Active negotiation needing creator approval
  const t1 = "thr_lumina_desk";
  insertThread.run(
    t1,
    "ig_brand_lumina_01",
    "@luminadesk.co",
    "Elena — Lumina Desk",
    "Lumina Desk",
    "elena@luminadesk.co",
    "negotiation",
    "negotiating",
    JSON.stringify(["1 Dedicated Instagram Reel", "1 Story Set (3-5 frames)", "30-day Paid Usage"]),
    1400,
    2650,
    null,
    "30 days paid ads whitelisting",
    null,
    "Launch week of Jan 15",
    1,
    "We can stretch our budget to $1,400 total if we include 30-day ad whitelisting.",
    "instagram",
    minutesAgo(140),
    minutesAgo(8)
  );
  insertMsg.run(
    "msg_t1_1",
    t1,
    "brand",
    "Hi Maya! Love your desk setup videos. We're launching our Lumina MagCharge Desk Mat next month and would love to partner on 1 Reel + Stories.",
    "received",
    null,
    null,
    null,
    "instagram",
    "ig_mid_101",
    minutesAgo(140)
  );
  insertMsg.run(
    "msg_t1_2",
    t1,
    "ai_auto",
    "Hey Elena! Thanks so much — the MagCharge Desk Mat looks super clean. I'd love to learn more! Could you share your target launch timeline, whether you'll need paid usage/whitelisting rights, and the budget range you have allocated for this campaign?",
    "sent",
    "Initial qualification reply auto-sent: brand did not specify budget, timeline, or usage rights yet. No rate quoted.",
    null,
    0.95,
    "instagram",
    "ig_mid_102",
    minutesAgo(138)
  );
  insertMsg.run(
    "msg_t1_3",
    t1,
    "brand",
    "Awesome! Launch is week of Jan 15. We can stretch our budget to $1,400 total if we include 30-day ad whitelisting. Let us know if that works! (elena@luminadesk.co)",
    "received",
    null,
    null,
    null,
    "instagram",
    "ig_mid_103",
    minutesAgo(10)
  );
  insertMsg.run(
    "msg_t1_4",
    t1,
    "ai_approved",
    "Thanks for sharing the details, Elena! Based on my rate card for 1 Dedicated Reel + Story Set + 30-day whitelisting, my standard package is $2,950 (floor is $2,200). Since I really like the product fit, I can meet at $2,450 for the full bundle with 30-day usage, or we can keep it at $1,650 for the organic Reel + Stories without paid whitelisting. Would either option fit your Jan 15 launch?",
    "pending_approval",
    "Brand offered $1,400 including 30-day paid usage. Standard target = $1,800 Reel + $550 Stories + $600 Usage = $2,950 (combined floor = $2,200). Countering at $2,450 (full bundle) or $1,650 (organic-only anchor) protects floor while giving brand a path to say yes.",
    "Quotes specific pricing ($2,450 / $1,650) and negotiates 30-day paid usage rights.",
    0.93,
    "instagram",
    null,
    minutesAgo(8)
  );

  // Thread 2: Auto-replied qualification lead
  const t2 = "thr_aeropulse";
  insertThread.run(
    t2,
    "ig_brand_aeropulse_02",
    "@aeropulse.audio",
    "Marcus (AeroPulse)",
    "AeroPulse Audio",
    null,
    "brand_deal",
    "qualifying",
    JSON.stringify(["1 Dedicated Instagram Reel"]),
    null,
    null,
    null,
    null,
    null,
    null,
    0,
    "Hey! Are you open to a paid Reel collaboration for our new Studio ANC earbuds?",
    "instagram",
    minutesAgo(45),
    minutesAgo(43)
  );
  insertMsg.run(
    "msg_t2_1",
    t2,
    "brand",
    "Hey Maya! Are you open to a paid Reel collaboration for our new Studio ANC earbuds?",
    "received",
    null,
    null,
    null,
    "instagram",
    "ig_mid_201",
    minutesAgo(45)
  );
  insertMsg.run(
    "msg_t2_2",
    t2,
    "ai_auto",
    "Hi Marcus! Yes, I'm open to paid collaborations that fit my tech & productivity audience. Could you share a bit more about the deliverables you had in mind, your target posting window, any usage/exclusivity needs, and your campaign budget?",
    "sent",
    "Auto-replied to qualify inbound paid Reel lead without quoting pricing yet.",
    null,
    0.96,
    "instagram",
    "ig_mid_202",
    minutesAgo(43)
  );

  // Thread 3: Gifted collab needing approval to counter/decline
  const t3 = "thr_velvet_brew";
  insertThread.run(
    t3,
    "ig_brand_velvet_03",
    "@velvetbrew.matcha",
    "Velvet Brew",
    "Velvet Brew Matcha",
    null,
    "collab_gifted",
    "lead",
    JSON.stringify(["1 Dedicated Instagram Reel", "1 Story Set"]),
    0,
    1800,
    null,
    null,
    null,
    null,
    1,
    "We'd love to gift you our $65 ceremonial matcha starter kit in exchange for 1 Reel + 3 Stories!",
    "instagram",
    minutesAgo(240),
    minutesAgo(238)
  );
  insertMsg.run(
    "msg_t3_1",
    t3,
    "brand",
    "Hey gorgeous! We'd love to gift you our $65 ceremonial matcha starter kit in exchange for 1 Reel + 3 Stories!",
    "received",
    null,
    null,
    null,
    "instagram",
    "ig_mid_301",
    minutesAgo(240)
  );
  insertMsg.run(
    "msg_t3_2",
    t3,
    "ai_approved",
    "Thanks so much for reaching out! Your ceremonial kit looks lovely. Right now I only take on gifted-only deliverables for products valued over $600, so for a dedicated Reel + Story set it would need to be a paid partnership starting around $2,100. If you have Q1 creator budget available, I'd love to send over media kit details!",
    "pending_approval",
    "Gifted offer ($65 value) is below creator barter minimum ($600). Countering politely with paid bundle rate.",
    "Mentions paid partnership pricing ($2,100) and converts gifted collab inquiry into a paid pitch.",
    0.91,
    "instagram",
    null,
    minutesAgo(238)
  );

  // Thread 4: Agreed deal
  const t4 = "thr_nordic_key";
  insertThread.run(
    t4,
    "ig_brand_nordic_04",
    "@nordickey.tech",
    "Soren — NordicKey",
    "NordicKey",
    "partnerships@nordickey.io",
    "negotiation",
    "agreed",
    JSON.stringify(["1 Dedicated Instagram Reel", "1 Story Set (3-5 frames)"]),
    2200,
    2350,
    2200,
    "Organic only",
    "30-day mechanical keyboard exclusivity",
    "Dec 18",
    0,
    "Deal confirmed! Sending the contract and 50% deposit invoice today.",
    "instagram",
    minutesAgo(1440),
    minutesAgo(600)
  );
  insertMsg.run(
    "msg_t4_1",
    t4,
    "brand",
    "We're aligned on $2,200 for 1 Reel + Story set with organic-only rights and 30-day keyboard exclusivity for Dec 18. Sending the contract and 50% deposit invoice today!",
    "received",
    null,
    null,
    null,
    "instagram",
    "ig_mid_401",
    minutesAgo(620)
  );
  insertMsg.run(
    "msg_t4_2",
    t4,
    "ai_approved",
    "Amazing, Soren! Confirmed on my end at $2,200 for the Dec 18 Reel + Story set (organic rights + 30-day keyboard exclusivity). Send the agreement over to partnerships and I'll sign right away!",
    "sent",
    "Creator approved final confirmation message.",
    null,
    0.98,
    "instagram",
    "ig_mid_402",
    minutesAgo(600)
  );
}

// --- Mappers ---

function mapProfile(row: Record<string, unknown>): CreatorProfile {
  return {
    id: Number(row.id),
    handle: String(row.handle),
    displayName: String(row.display_name),
    niche: String(row.niche),
    followers: Number(row.followers),
    avgReelViews: Number(row.avg_reel_views),
    engagementRate: Number(row.engagement_rate),
    currency: String(row.currency),
    voiceTone: String(row.voice_tone),
    paymentTerms: String(row.payment_terms),
    disallowedCategories: JSON.parse(String(row.disallowed_categories || "[]")),
    autoReplyInitialQualification: Boolean(row.auto_reply_initial_qualification),
    autoReplyNonDeals: Boolean(row.auto_reply_non_deals),
    acceptGiftedCollabs: Boolean(row.accept_gifted_collabs),
    barterMinValue: Number(row.barter_min_value),
    updatedAt: String(row.updated_at),
  };
}

function mapRateItem(row: Record<string, unknown>): RateCardItem {
  return {
    id: String(row.id),
    name: String(row.name),
    code: String(row.code),
    targetPrice: Number(row.target_price),
    floorPrice: Number(row.floor_price),
    unit: String(row.unit),
    description: String(row.description),
    enabled: Boolean(row.enabled),
  };
}

function mapThread(row: Record<string, unknown>): Thread {
  return {
    id: String(row.id),
    igSenderId: String(row.ig_sender_id),
    senderHandle: String(row.sender_handle),
    senderName: String(row.sender_name),
    brandName: row.brand_name ? String(row.brand_name) : null,
    contactEmail: row.contact_email ? String(row.contact_email) : null,
    intent: String(row.intent) as MessageIntent,
    stage: String(row.stage) as DealStage,
    deliverables: JSON.parse(String(row.deliverables_json || "[]")),
    proposedBudget: row.proposed_budget !== null ? Number(row.proposed_budget) : null,
    quotedTotal: row.quoted_total !== null ? Number(row.quoted_total) : null,
    agreedTotal: row.agreed_total !== null ? Number(row.agreed_total) : null,
    usageRightsRequested: row.usage_rights_requested
      ? String(row.usage_rights_requested)
      : null,
    exclusivityRequested: row.exclusivity_requested
      ? String(row.exclusivity_requested)
      : null,
    timeline: row.timeline ? String(row.timeline) : null,
    requiresApproval: Boolean(row.requires_approval),
    aiPaused: Boolean(row.ai_paused),
    lastMessagePreview: String(row.last_message_preview || ""),
    source: (row.source === "instagram" ? "instagram" : "simulator") as
      | "instagram"
      | "simulator",
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapMessage(row: Record<string, unknown>): Message {
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    sender: String(row.sender) as MessageSender,
    body: String(row.body),
    status: String(row.status) as MessageStatus,
    strategyNotes: row.strategy_notes ? String(row.strategy_notes) : null,
    approvalReason: row.approval_reason ? String(row.approval_reason) : null,
    confidence: row.confidence !== null ? Number(row.confidence) : null,
    deliveryChannel: (row.delivery_channel === "instagram" ? "instagram" : "simulator") as
      | "instagram"
      | "simulator",
    externalMessageId: row.external_message_id ? String(row.external_message_id) : null,
    createdAt: String(row.created_at),
  };
}

// --- Public Repository API ---

export function getCreatorProfile(): CreatorProfile {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM creator_profile WHERE id = 1")
    .get() as Record<string, unknown>;
  return mapProfile(row);
}

export function updateCreatorProfile(
  patch: Partial<Omit<CreatorProfile, "id" | "updatedAt">>
): CreatorProfile {
  const db = getDb();
  const current = getCreatorProfile();
  const next: CreatorProfile = {
    ...current,
    ...patch,
    id: 1,
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `UPDATE creator_profile SET
      handle = ?, display_name = ?, niche = ?, followers = ?, avg_reel_views = ?,
      engagement_rate = ?, currency = ?, voice_tone = ?, payment_terms = ?,
      disallowed_categories = ?, auto_reply_initial_qualification = ?,
      auto_reply_non_deals = ?, accept_gifted_collabs = ?, barter_min_value = ?,
      updated_at = ?
    WHERE id = 1`
  ).run(
    next.handle,
    next.displayName,
    next.niche,
    next.followers,
    next.avgReelViews,
    next.engagementRate,
    next.currency,
    next.voiceTone,
    next.paymentTerms,
    JSON.stringify(next.disallowedCategories),
    next.autoReplyInitialQualification ? 1 : 0,
    next.autoReplyNonDeals ? 1 : 0,
    next.acceptGiftedCollabs ? 1 : 0,
    next.barterMinValue,
    next.updatedAt
  );
  return getCreatorProfile();
}

export function listRateCardItems(): RateCardItem[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM rate_card_items ORDER BY target_price DESC")
    .all() as Record<string, unknown>[];
  return rows.map(mapRateItem);
}

export function upsertRateCardItem(
  item: Omit<RateCardItem, "id"> & { id?: string }
): RateCardItem {
  const db = getDb();
  const id = item.id || `rc_${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO rate_card_items (id, name, code, target_price, floor_price, unit, description, enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       code = excluded.code,
       target_price = excluded.target_price,
       floor_price = excluded.floor_price,
       unit = excluded.unit,
       description = excluded.description,
       enabled = excluded.enabled`
  ).run(
    id,
    item.name,
    item.code.toUpperCase().replace(/\s+/g, "_"),
    Math.max(0, Math.round(item.targetPrice)),
    Math.max(0, Math.round(item.floorPrice)),
    item.unit,
    item.description,
    item.enabled ? 1 : 0
  );
  const row = db
    .prepare("SELECT * FROM rate_card_items WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapRateItem(row);
}

export function deleteRateCardItem(id: string): void {
  const db = getDb();
  db.prepare("DELETE FROM rate_card_items WHERE id = ?").run(id);
}

export function listThreads(): Thread[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM threads ORDER BY requires_approval DESC, updated_at DESC")
    .all() as Record<string, unknown>[];
  return rows.map(mapThread);
}

export function getThread(threadId: string): Thread | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM threads WHERE id = ?")
    .get(threadId) as Record<string, unknown> | undefined;
  return row ? mapThread(row) : null;
}

export function findThreadByIgSenderId(igSenderId: string): Thread | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM threads WHERE ig_sender_id = ? ORDER BY updated_at DESC LIMIT 1")
    .get(igSenderId) as Record<string, unknown> | undefined;
  return row ? mapThread(row) : null;
}

export function getThreadWithMessages(threadId: string): ThreadWithMessages | null {
  const db = getDb();
  const thread = getThread(threadId);
  if (!thread) return null;
  const rows = db
    .prepare("SELECT * FROM messages WHERE thread_id = ? ORDER BY created_at ASC, rowid ASC")
    .all(threadId) as Record<string, unknown>[];
  return {
    ...thread,
    messages: rows.map(mapMessage),
  };
}

export function createThread(input: {
  igSenderId: string;
  senderHandle: string;
  senderName: string;
  brandName?: string | null;
  intent?: MessageIntent;
  stage?: DealStage;
  source?: "instagram" | "simulator";
}): Thread {
  const db = getDb();
  const id = `thr_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO threads (
      id, ig_sender_id, sender_handle, sender_name, brand_name, intent, stage,
      deliverables_json, requires_approval, last_message_preview, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, '[]', 0, '', ?, ?, ?)`
  ).run(
    id,
    input.igSenderId,
    input.senderHandle,
    input.senderName,
    input.brandName ?? null,
    input.intent ?? "brand_deal",
    input.stage ?? "lead",
    input.source ?? "simulator",
    now,
    now
  );
  return getThread(id)!;
}

export function updateThread(
  threadId: string,
  patch: Partial<{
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
  }>
): Thread {
  const db = getDb();
  const current = getThread(threadId);
  if (!current) {
    throw new Error(`Thread not found: ${threadId}`);
  }
  const next = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `UPDATE threads SET
      brand_name = ?, contact_email = ?, intent = ?, stage = ?,
      deliverables_json = ?, proposed_budget = ?, quoted_total = ?, agreed_total = ?,
      usage_rights_requested = ?, exclusivity_requested = ?, timeline = ?,
      requires_approval = ?, ai_paused = ?, last_message_preview = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    next.brandName,
    next.contactEmail,
    next.intent,
    next.stage,
    JSON.stringify(next.deliverables),
    next.proposedBudget,
    next.quotedTotal,
    next.agreedTotal,
    next.usageRightsRequested,
    next.exclusivityRequested,
    next.timeline,
    next.requiresApproval ? 1 : 0,
    next.aiPaused ? 1 : 0,
    next.lastMessagePreview,
    next.updatedAt,
    threadId
  );
  return getThread(threadId)!;
}

export function addMessage(input: {
  threadId: string;
  sender: MessageSender;
  body: string;
  status: MessageStatus;
  strategyNotes?: string | null;
  approvalReason?: string | null;
  confidence?: number | null;
  deliveryChannel?: "instagram" | "simulator";
  externalMessageId?: string | null;
}): Message {
  const db = getDb();
  const id = `msg_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO messages (
      id, thread_id, sender, body, status, strategy_notes, approval_reason,
      confidence, delivery_channel, external_message_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.threadId,
    input.sender,
    input.body,
    input.status,
    input.strategyNotes ?? null,
    input.approvalReason ?? null,
    input.confidence ?? null,
    input.deliveryChannel ?? "simulator",
    input.externalMessageId ?? null,
    now
  );
  const row = db
    .prepare("SELECT * FROM messages WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapMessage(row);
}

export function updateMessage(
  messageId: string,
  patch: Partial<{
    body: string;
    status: MessageStatus;
    sender: MessageSender;
    externalMessageId: string | null;
  }>
): Message {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM messages WHERE id = ?")
    .get(messageId) as Record<string, unknown> | undefined;
  if (!existing) {
    throw new Error(`Message not found: ${messageId}`);
  }
  const current = mapMessage(existing);
  const next = { ...current, ...patch };
  db.prepare(
    `UPDATE messages SET body = ?, status = ?, sender = ?, external_message_id = ? WHERE id = ?`
  ).run(next.body, next.status, next.sender, next.externalMessageId, messageId);
  const row = db
    .prepare("SELECT * FROM messages WHERE id = ?")
    .get(messageId) as Record<string, unknown>;
  return mapMessage(row);
}

export function rejectPendingMessagesForThread(threadId: string): void {
  const db = getDb();
  db.prepare(
    `UPDATE messages SET status = 'rejected' WHERE thread_id = ? AND status = 'pending_approval'`
  ).run(threadId);
}

export function findMessageByExternalId(externalMessageId: string): Message | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM messages WHERE external_message_id = ? LIMIT 1")
    .get(externalMessageId) as Record<string, unknown> | undefined;
  return row ? mapMessage(row) : null;
}

function mapDealTask(row: Record<string, unknown>): DealTask {
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    brandName: String(row.brand_name),
    title: String(row.title),
    category: String(row.category) as DealTaskCategory,
    dueDate: row.due_date ? String(row.due_date) : null,
    completed: Boolean(row.completed),
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listDealTasks(threadId?: string): DealTask[] {
  const db = getDb();
  const rows = threadId
    ? (db
        .prepare(
          "SELECT * FROM deal_tasks WHERE thread_id = ? ORDER BY completed ASC, COALESCE(due_date, '9999-12-31') ASC, created_at ASC"
        )
        .all(threadId) as Record<string, unknown>[])
    : (db
        .prepare(
          "SELECT * FROM deal_tasks ORDER BY completed ASC, COALESCE(due_date, '9999-12-31') ASC, created_at ASC"
        )
        .all() as Record<string, unknown>[]);
  return rows.map(mapDealTask);
}

export function createDealTask(input: {
  threadId: string;
  brandName?: string;
  title: string;
  category?: DealTaskCategory;
  dueDate?: string | null;
  notes?: string | null;
}): DealTask {
  const db = getDb();
  const thread = getThread(input.threadId);
  if (!thread) {
    throw new Error(`Thread not found: ${input.threadId}`);
  }
  const id = `tsk_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const brandName =
    input.brandName?.trim() || thread.brandName || thread.senderName;
  db.prepare(
    `INSERT INTO deal_tasks (id, thread_id, brand_name, title, category, due_date, completed, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
  ).run(
    id,
    input.threadId,
    brandName,
    input.title.trim(),
    input.category ?? "custom",
    input.dueDate ?? null,
    input.notes ?? null,
    now,
    now
  );
  const row = db
    .prepare("SELECT * FROM deal_tasks WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapDealTask(row);
}

export function updateDealTask(
  taskId: string,
  patch: Partial<{
    title: string;
    category: DealTaskCategory;
    dueDate: string | null;
    completed: boolean;
    notes: string | null;
  }>
): DealTask {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM deal_tasks WHERE id = ?")
    .get(taskId) as Record<string, unknown> | undefined;
  if (!existing) {
    throw new Error(`Task not found: ${taskId}`);
  }
  const current = mapDealTask(existing);
  const next = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `UPDATE deal_tasks SET title = ?, category = ?, due_date = ?, completed = ?, notes = ?, updated_at = ? WHERE id = ?`
  ).run(
    next.title,
    next.category,
    next.dueDate,
    next.completed ? 1 : 0,
    next.notes,
    next.updatedAt,
    taskId
  );
  const row = db
    .prepare("SELECT * FROM deal_tasks WHERE id = ?")
    .get(taskId) as Record<string, unknown>;
  return mapDealTask(row);
}

export function deleteDealTask(taskId: string): void {
  const db = getDb();
  db.prepare("DELETE FROM deal_tasks WHERE id = ?").run(taskId);
}

export function ensureDefaultChecklistForThread(threadId: string): DealTask[] {
  const existing = listDealTasks(threadId);
  if (existing.length > 0) return existing;

  const thread = getThread(threadId);
  if (!thread) {
    throw new Error(`Thread not found: ${threadId}`);
  }
  const brand = thread.brandName || thread.senderName;
  const deliverablesLabel =
    thread.deliverables.length > 0
      ? thread.deliverables.join(" + ")
      : "Campaign deliverables";

  const templates: Array<{
    title: string;
    category: DealTaskCategory;
    offsetDays: number;
    notes?: string;
  }> = [
    {
      title: "Contract signed & deposit paid",
      category: "contract",
      offsetDays: 2,
      notes: "Confirm usage rights, exclusivity & payment schedule",
    },
    {
      title: "Product & creative brief received",
      category: "brief",
      offsetDays: 5,
    },
    {
      title: `Submit draft video for ${brand} review`,
      category: "draft_due",
      offsetDays: 10,
      notes: deliverablesLabel,
    },
    {
      title: `Go-Live: Publish ${deliverablesLabel}`,
      category: "post_live",
      offsetDays: 14,
    },
    {
      title: "Final invoice & payment settled",
      category: "payment",
      offsetDays: 29,
    },
  ];

  if (thread.usageRightsRequested || thread.exclusivityRequested) {
    templates.push({
      title: `Usage / exclusivity window ends (${thread.exclusivityRequested || thread.usageRightsRequested})`,
      category: "rights_end",
      offsetDays: 44,
    });
  }

  for (const tpl of templates) {
    createDealTask({
      threadId,
      brandName: brand,
      title: tpl.title,
      category: tpl.category,
      dueDate: isoDateOffset(tpl.offsetDays),
      notes: tpl.notes ?? null,
    });
  }

  return listDealTasks(threadId);
}
