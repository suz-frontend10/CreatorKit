import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "./auth";
import type {
  ActivityEvent,
  ApprovalRecord,
  BrandRecord,
  BrandSummary,
  CreatorProfile,
  DealStage,
  DealTask,
  DealTaskCategory,
  DeliveryStatus,
  Message,
  MessageIntent,
  MessageSender,
  MessageStatus,
  PaymentRecord,
  PaymentStatus,
  PricingType,
  RateCardItem,
  RateItemKind,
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

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
): boolean {
  const cols = db
    .prepare(`PRAGMA table_info(${table})`)
    .all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    return true;
  }
  return false;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS creator_accounts (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS creator_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      handle TEXT NOT NULL,
      display_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT 'creator@creatorkit.local',
      niche TEXT NOT NULL,
      followers INTEGER NOT NULL,
      avg_reel_views INTEGER NOT NULL,
      engagement_rate REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      preferred_language TEXT NOT NULL DEFAULT 'English',
      formality TEXT NOT NULL DEFAULT 'balanced',
      greeting_style TEXT NOT NULL DEFAULT 'Warm and concise',
      voice_tone TEXT NOT NULL,
      negotiation_style TEXT NOT NULL DEFAULT 'Anchor to target rate, explain audience value, offer scope alternatives before discounting.',
      payment_terms TEXT NOT NULL,
      preferred_categories TEXT NOT NULL DEFAULT '[]',
      disallowed_categories TEXT NOT NULL,
      custom_prompt TEXT NOT NULL DEFAULT '',
      auto_reply_initial_qualification INTEGER NOT NULL DEFAULT 1,
      auto_reply_non_deals INTEGER NOT NULL DEFAULT 0,
      accept_gifted_collabs INTEGER NOT NULL DEFAULT 0,
      barter_min_value INTEGER NOT NULL DEFAULT 10000,
      share_pricing_in_telegram INTEGER NOT NULL DEFAULT 1,
      rate_card_version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_card_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL DEFAULT 'deliverable',
      pricing_type TEXT NOT NULL DEFAULT 'fixed',
      target_price INTEGER NOT NULL,
      floor_price INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      unit TEXT NOT NULL,
      description TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL,
      contact_name TEXT,
      contact_email TEXT,
      category TEXT,
      communication_preferences TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
      brand_id TEXT REFERENCES brands(id) ON DELETE SET NULL,
      ig_sender_id TEXT NOT NULL,
      sender_handle TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      brand_name TEXT,
      contact_email TEXT,
      collaboration_type TEXT,
      campaign_objective TEXT,
      intent TEXT NOT NULL,
      stage TEXT NOT NULL,
      delivery_status TEXT NOT NULL DEFAULT 'not_started',
      payment_status TEXT NOT NULL DEFAULT 'not_invoiced',
      deliverables_json TEXT NOT NULL DEFAULT '[]',
      proposed_budget INTEGER,
      quoted_total INTEGER,
      floor_total INTEGER,
      agreed_total INTEGER,
      currency TEXT NOT NULL DEFAULT 'INR',
      usage_rights_requested TEXT,
      exclusivity_requested TEXT,
      timeline TEXT,
      payment_terms TEXT,
      missing_requirements_json TEXT NOT NULL DEFAULT '[]',
      deal_revision INTEGER NOT NULL DEFAULT 1,
      requires_approval INTEGER NOT NULL DEFAULT 0,
      ai_paused INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      last_brand_message_at TEXT,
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

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      creator_id INTEGER NOT NULL DEFAULT 1,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      message_hash TEXT NOT NULL,
      deal_revision INTEGER NOT NULL,
      rate_card_version INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_approvals_thread_status ON approvals(thread_id, status);

    CREATE TABLE IF NOT EXISTS deal_tasks (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      brand_name TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      due_date TEXT,
      is_contractual INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_deal_tasks_due ON deal_tasks(due_date ASC);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      brand_name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'final',
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      invoice_reference TEXT,
      due_date TEXT,
      paid_at TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      verification_source TEXT NOT NULL DEFAULT 'creator_marked',
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_payments_thread ON payments(thread_id);

    CREATE TABLE IF NOT EXISTS activity_events (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      actor TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS processed_webhooks (
      external_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );
  `);

  // Safe migrations for databases created with earlier schemas
  ensureColumn(db, "creator_profile", "email", "TEXT NOT NULL DEFAULT 'creator@creatorkit.local'");
  ensureColumn(db, "creator_profile", "timezone", "TEXT NOT NULL DEFAULT 'Asia/Kolkata'");
  ensureColumn(db, "creator_profile", "preferred_language", "TEXT NOT NULL DEFAULT 'English'");
  ensureColumn(db, "creator_profile", "formality", "TEXT NOT NULL DEFAULT 'balanced'");
  ensureColumn(db, "creator_profile", "greeting_style", "TEXT NOT NULL DEFAULT 'Warm and concise'");
  ensureColumn(db, "creator_profile", "negotiation_style", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "creator_profile", "preferred_categories", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "creator_profile", "custom_prompt", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "creator_profile", "share_pricing_in_telegram", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn(db, "creator_profile", "rate_card_version", "INTEGER NOT NULL DEFAULT 1");

  ensureColumn(db, "rate_card_items", "kind", "TEXT NOT NULL DEFAULT 'deliverable'");
  ensureColumn(db, "rate_card_items", "pricing_type", "TEXT NOT NULL DEFAULT 'fixed'");
  const addedRateCurrency = ensureColumn(db, "rate_card_items", "currency", "TEXT NOT NULL DEFAULT 'INR'");

  ensureColumn(db, "threads", "creator_id", "INTEGER NOT NULL DEFAULT 1");
  const addedBrandId = ensureColumn(db, "threads", "brand_id", "TEXT");
  ensureColumn(db, "threads", "collaboration_type", "TEXT");
  ensureColumn(db, "threads", "campaign_objective", "TEXT");
  ensureColumn(db, "threads", "delivery_status", "TEXT NOT NULL DEFAULT 'not_started'");
  ensureColumn(db, "threads", "payment_status", "TEXT NOT NULL DEFAULT 'not_invoiced'");
  ensureColumn(db, "threads", "floor_total", "INTEGER");
  const addedThreadCurrency = ensureColumn(db, "threads", "currency", "TEXT NOT NULL DEFAULT 'INR'");
  ensureColumn(db, "threads", "payment_terms", "TEXT");
  ensureColumn(db, "threads", "missing_requirements_json", "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn(db, "threads", "deal_revision", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn(db, "threads", "ai_paused", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "threads", "archived", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "threads", "last_brand_message_at", "TEXT");

  ensureColumn(db, "deal_tasks", "is_contractual", "INTEGER NOT NULL DEFAULT 0");

  // Backfill currency, floor_total, and brand links for migrated DBs
  const profileCurrencyRow = db
    .prepare("SELECT currency FROM creator_profile WHERE id = 1")
    .get() as { currency?: string } | undefined;
  const profileCurrency = profileCurrencyRow?.currency;

  if (profileCurrency) {
    if (addedRateCurrency) {
      db.prepare("UPDATE rate_card_items SET currency = ?").run(profileCurrency);
    }
    if (addedThreadCurrency) {
      db.prepare("UPDATE threads SET currency = ?").run(profileCurrency);
    }
  }

  db.prepare(
    "UPDATE threads SET floor_total = ROUND(quoted_total * 0.72) WHERE floor_total IS NULL AND quoted_total IS NOT NULL"
  ).run();

  if (addedBrandId || (db.prepare("SELECT COUNT(*) as cnt FROM brands").get() as { cnt: number }).cnt === 0) {
    const unlinked = db
      .prepare("SELECT id, sender_handle, sender_name, brand_name, contact_email FROM threads WHERE brand_id IS NULL AND intent NOT IN ('fan_dm', 'spam')")
      .all() as Array<Record<string, unknown>>;
    for (const t of unlinked) {
      const name = String(t.brand_name || t.sender_name || t.sender_handle);
      const handle = String(t.sender_handle);
      const existingBrand = db
        .prepare("SELECT id FROM brands WHERE LOWER(handle) = ? OR LOWER(name) = ? LIMIT 1")
        .get(handle.toLowerCase(), name.toLowerCase()) as { id: string } | undefined;
      const bId = existingBrand?.id ?? `brd_${crypto.randomUUID().slice(0, 10)}`;
      if (!existingBrand) {
        const ts = new Date().toISOString();
        db.prepare(
          `INSERT INTO brands (id, name, handle, contact_name, contact_email, category, communication_preferences, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`
        ).run(bId, name, handle, String(t.sender_name || ""), t.contact_email ? String(t.contact_email) : null, ts, ts);
      }
      db.prepare("UPDATE threads SET brand_id = ? WHERE id = ?").run(bId, String(t.id));
    }
  }
}

function isoDateOffset(daysFromToday: number): string {
  const d = new Date(Date.now() + daysFromToday * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

function seedIfEmpty(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const acctRow = db
    .prepare("SELECT COUNT(*) as cnt FROM creator_accounts")
    .get() as { cnt: number };
  if (acctRow.cnt === 0) {
    db.prepare(
      `INSERT INTO creator_accounts (id, email, password_hash, created_at, updated_at)
       VALUES (1, ?, ?, ?, ?)`
    ).run(
      "ananya@creatorkit.local",
      hashPassword("creatorkit-demo"),
      now,
      now
    );
  }

  const profileRow = db
    .prepare("SELECT COUNT(*) as cnt FROM creator_profile")
    .get() as { cnt: number };

  if (profileRow.cnt === 0) {
    db.prepare(
      `INSERT INTO creator_profile (
        id, handle, display_name, email, niche, followers, avg_reel_views, engagement_rate,
        currency, timezone, preferred_language, formality, greeting_style, voice_tone,
        negotiation_style, payment_terms, preferred_categories, disallowed_categories,
        custom_prompt, auto_reply_initial_qualification, auto_reply_non_deals,
        accept_gifted_collabs, barter_min_value, share_pricing_in_telegram,
        rate_card_version, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      1,
      "@ananya.creates",
      "Ananya Rao",
      "ananya@creatorkit.local",
      "Tech, Productivity & Everyday Lifestyle",
      148000,
      54000,
      4.8,
      "INR",
      "Asia/Kolkata",
      "English",
      "balanced",
      "Warm, respectful, and direct",
      "Warm, concise, confident creator voice. Friendly and professional; never pushy or apologetic.",
      "Anchor to target rate first, explain audience reach and engagement value, offer scope adjustments before lowering price.",
      "50% advance on signing, 50% within 15 days of going live.",
      JSON.stringify(["Consumer Tech", "Workspace", "Skincare", "Productivity SaaS"]),
      JSON.stringify(["Crypto / Gambling", "Unverified Supplements", "Real-money Gaming"]),
      "Keep replies concise for Instagram DMs (2-4 sentences). Always clarify usage rights and timeline before committing.",
      1,
      0, // Fan replies disabled by default per safety policy
      0,
      10000,
      1,
      1,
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
        name: "Instagram Reel",
        code: "IG_REEL",
        kind: "deliverable",
        pricingType: "fixed",
        targetPrice: 25000,
        floorPrice: 18000,
        currency: "INR",
        unit: "per Reel (up to 60s)",
        description: "Concept, scripting, filming, editing, caption & 1 revision round.",
        enabled: true,
      },
      {
        id: "rc_story_set",
        name: "Instagram Story Set",
        code: "IG_STORY_SET",
        kind: "deliverable",
        pricingType: "fixed",
        targetPrice: 9000,
        floorPrice: 6500,
        currency: "INR",
        unit: "per 3-5 frames with link sticker",
        description: "Organic story sequence with brand mention and tracked CTA link.",
        enabled: true,
      },
      {
        id: "rc_story",
        name: "Single Instagram Story",
        code: "IG_STORY",
        kind: "deliverable",
        pricingType: "fixed",
        targetPrice: 3500,
        floorPrice: 2500,
        currency: "INR",
        unit: "per Story frame",
        description: "Single story frame with tag and link sticker.",
        enabled: true,
      },
      {
        id: "rc_carousel",
        name: "Instagram Carousel",
        code: "IG_CAROUSEL",
        kind: "deliverable",
        pricingType: "fixed",
        targetPrice: 16000,
        floorPrice: 12000,
        currency: "INR",
        unit: "per multi-slide post",
        description: "Editorial photography or educational multi-slide carousel.",
        enabled: true,
      },
      {
        id: "rc_static",
        name: "Static Feed Post",
        code: "IG_STATIC",
        kind: "deliverable",
        pricingType: "fixed",
        targetPrice: 12000,
        floorPrice: 9000,
        currency: "INR",
        unit: "per post",
        description: "Single high-resolution feed post with caption.",
        enabled: true,
      },
      {
        id: "rc_ugc",
        name: "UGC Video (No Posting)",
        code: "UGC_VIDEO",
        kind: "deliverable",
        pricingType: "fixed",
        targetPrice: 15000,
        floorPrice: 11000,
        currency: "INR",
        unit: "per edited video",
        description: "Brand-owned short-form video delivered without organic posting.",
        enabled: true,
      },
      {
        id: "rc_usage",
        name: "Paid Ad Usage Rights",
        code: "USAGE_30D",
        kind: "addon",
        pricingType: "fixed",
        targetPrice: 10000,
        floorPrice: 7000,
        currency: "INR",
        unit: "per 30 days",
        description: "Brand permission to boost content across paid social ads.",
        enabled: true,
      },
      {
        id: "rc_whitelist",
        name: "Whitelisting / Partnership Ads",
        code: "WHITELISTING_30D",
        kind: "addon",
        pricingType: "fixed",
        targetPrice: 12000,
        floorPrice: 8500,
        currency: "INR",
        unit: "per 30 days",
        description: "Running partnership ads directly through creator handle.",
        enabled: true,
      },
      {
        id: "rc_exclusivity",
        name: "Category Exclusivity",
        code: "EXCLUSIVITY_30D",
        kind: "addon",
        pricingType: "fixed",
        targetPrice: 10000,
        floorPrice: 7000,
        currency: "INR",
        unit: "per 30 days",
        description: "No competing category sponsorships during exclusivity window.",
        enabled: true,
      },
      {
        id: "rc_revision",
        name: "Additional Revision Round",
        code: "EXTRA_REVISION",
        kind: "addon",
        pricingType: "fixed",
        targetPrice: 3500,
        floorPrice: 2500,
        currency: "INR",
        unit: "per extra round",
        description: "Additional edit cycle beyond the included revision round.",
        enabled: true,
      },
      {
        id: "rc_rush",
        name: "Rush Delivery (< 5 Days)",
        code: "RUSH_DELIVERY",
        kind: "addon",
        pricingType: "percent",
        targetPrice: 25,
        floorPrice: 15,
        currency: "INR",
        unit: "% of base deliverable",
        description: "Expedited turnaround under 5 business days.",
        enabled: true,
      },
      {
        id: "rc_raw",
        name: "Raw Footage Buyout",
        code: "RAW_FOOTAGE",
        kind: "addon",
        pricingType: "percent",
        targetPrice: 30,
        floorPrice: 20,
        currency: "INR",
        unit: "% of base deliverable",
        description: "Delivery of unedited camera source clips.",
        enabled: true,
      },
    ];

    const insertRate = db.prepare(
      `INSERT INTO rate_card_items (id, name, code, kind, pricing_type, target_price, floor_price, currency, unit, description, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of defaultRates) {
      insertRate.run(
        item.id,
        item.name,
        item.code,
        item.kind,
        item.pricingType,
        item.targetPrice,
        item.floorPrice,
        item.currency,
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
    seedSampleWorkspace(db);
  }
}

function seedSampleWorkspace(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const insertBrand = db.prepare(`
    INSERT INTO brands (id, name, handle, contact_name, contact_email, category, communication_preferences, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertBrand.run(
    "brd_lumina",
    "Lumina Desk",
    "@luminadesk.in",
    "Elena Kapoor",
    "elena@luminadesk.in",
    "Workspace Accessories",
    "Prefers concise email briefs after DM alignment",
    "Responsive team; interested in Q1 desk setup launches.",
    minutesAgo(200),
    minutesAgo(15)
  );
  insertBrand.run(
    "brd_aeropulse",
    "AeroPulse Audio",
    "@aeropulse.audio",
    "Marcus Nair",
    null,
    "Consumer Tech",
    "DM first, email for brief",
    "Inbound inquiry for Studio ANC earbuds.",
    minutesAgo(60),
    minutesAgo(45)
  );
  insertBrand.run(
    "brd_velvet",
    "Velvet Brew Matcha",
    "@velvetbrew.matcha",
    "Riya",
    null,
    "Food & Beverage",
    null,
    "Reached out with a gifted-only proposal.",
    minutesAgo(300),
    minutesAgo(240)
  );
  insertBrand.run(
    "brd_nordic",
    "NordicKey",
    "@nordickey.tech",
    "Soren Mehta",
    "partnerships@nordickey.io",
    "Mechanical Keyboards",
    "Fast contract turnaround; 50% advance paid promptly",
    "Repeat sponsor — reliable payment and clear creative brief.",
    minutesAgo(2000),
    minutesAgo(600)
  );

  const insertThread = db.prepare(`
    INSERT INTO threads (
      id, creator_id, brand_id, ig_sender_id, sender_handle, sender_name, brand_name, contact_email,
      collaboration_type, campaign_objective, intent, stage, delivery_status, payment_status,
      deliverables_json, proposed_budget, quoted_total, floor_total, agreed_total, currency,
      usage_rights_requested, exclusivity_requested, timeline, payment_terms, missing_requirements_json,
      deal_revision, requires_approval, ai_paused, archived, last_brand_message_at,
      last_message_preview, source, created_at, updated_at
    ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, 1, ?, 0, 0, ?, ?, ?, ?, ?)
  `);

  const insertMsg = db.prepare(`
    INSERT INTO messages (
      id, thread_id, sender, body, status, strategy_notes, approval_reason,
      confidence, delivery_channel, external_message_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertApproval = db.prepare(`
    INSERT INTO approvals (
      id, token, creator_id, thread_id, message_id, message_hash, deal_revision,
      rate_card_version, status, expires_at, consumed_at, created_at
    ) VALUES (?, ?, 1, ?, ?, ?, 1, 1, 'pending', ?, NULL, ?)
  `);

  const insertActivity = db.prepare(`
    INSERT INTO activity_events (id, thread_id, actor, summary, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  // 1. Lumina Desk — Negotiation needing creator approval
  const t1 = "thr_lumina_desk";
  const m1Draft =
    "Thank you for sharing the details, Elena! For 1 Instagram Reel, 1 Story Set, and 30-day partnership ad whitelisting, my standard package rate is ₹46,000. Given the strong product fit with my workspace audience, I could offer ₹39,500 for the full bundle — or ₹28,000 if we keep it organic without paid ad whitelisting. Let me know which option works best for your January launch.";
  insertThread.run(
    t1,
    "brd_lumina",
    "ig_brand_lumina_01",
    "@luminadesk.in",
    "Elena Kapoor",
    "Lumina Desk",
    "elena@luminadesk.in",
    "Sponsored Product Launch",
    "MagCharge Desk Mat awareness & clicks",
    "negotiation",
    "negotiating",
    "not_started",
    "not_invoiced",
    JSON.stringify(["Instagram Reel", "Instagram Story Set", "Whitelisting / Partnership Ads (30d)"]),
    22000,
    46000,
    33000,
    null,
    "30 days partnership ad whitelisting",
    null,
    "Week of Jan 15",
    "50% advance on signing, 50% within 15 days of going live.",
    JSON.stringify([]),
    1,
    minutesAgo(10),
    "We can stretch our budget to ₹22,000 total if we include 30-day ad whitelisting.",
    "simulator",
    minutesAgo(140),
    minutesAgo(8)
  );
  insertMsg.run(
    "msg_t1_1",
    t1,
    "brand",
    "Hi Ananya! Love your desk setup videos. We are launching our Lumina MagCharge Desk Mat next month and would love to partner on 1 Reel + Stories.",
    "received",
    null,
    null,
    null,
    "simulator",
    null,
    minutesAgo(140)
  );
  insertMsg.run(
    "msg_t1_2",
    t1,
    "ai_auto",
    "Hi Elena! Thank you for reaching out — the MagCharge Desk Mat looks great. Could you share your target launch timeline, whether you need paid ad or whitelisting rights, and the campaign budget allocated?",
    "sent",
    "Initial qualification reply sent automatically because no pricing or rights commitments were made.",
    null,
    0.95,
    "simulator",
    "sim_auto_102",
    minutesAgo(138)
  );
  insertMsg.run(
    "msg_t1_3",
    t1,
    "brand",
    "Launch is week of Jan 15. We can stretch our budget to ₹22,000 total if we include 30-day ad whitelisting. Let us know if that works! (elena@luminadesk.in)",
    "received",
    null,
    null,
    null,
    "simulator",
    null,
    minutesAgo(10)
  );
  insertMsg.run(
    "msg_t1_4",
    t1,
    "ai_approved",
    m1Draft,
    "pending_approval",
    "Offer (₹22,000) is below your minimum (₹33,000) and includes 30-day paid whitelisting. Target package is ₹46,000. Recommending a ₹39,500 counter or a ₹28,000 organic-only option.",
    "Offer is below private minimum and includes paid whitelisting rights.",
    0.93,
    "simulator",
    null,
    minutesAgo(8)
  );
  insertApproval.run(
    "apr_t1_1",
    crypto.randomBytes(12).toString("hex"),
    t1,
    "msg_t1_4",
    crypto.createHash("sha256").update(m1Draft).digest("hex"),
    new Date(Date.now() + 72 * 3_600_000).toISOString(),
    minutesAgo(8)
  );
  insertActivity.run("act_t1_1", t1, "brand", "Inbound collaboration inquiry received", minutesAgo(140));
  insertActivity.run("act_t1_2", t1, "assistant", "Sent automatic qualification questions", minutesAgo(138));
  insertActivity.run("act_t1_3", t1, "brand", "Brand proposed ₹22,000 including 30-day whitelisting", minutesAgo(10));
  insertActivity.run("act_t1_4", t1, "assistant", "Prepared counter-offer draft awaiting creator approval", minutesAgo(8));

  // 2. AeroPulse Audio — Auto-qualified lead
  const t2 = "thr_aeropulse";
  insertThread.run(
    t2,
    "brd_aeropulse",
    "ig_brand_aeropulse_02",
    "@aeropulse.audio",
    "Marcus Nair",
    "AeroPulse Audio",
    null,
    "Paid Reel Collaboration",
    "Studio ANC earbuds launch",
    "brand_deal",
    "qualifying",
    "not_started",
    "not_invoiced",
    JSON.stringify(["Instagram Reel"]),
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    JSON.stringify(["Campaign budget", "Posting timeline", "Usage rights"]),
    0,
    minutesAgo(45),
    "Hey! Are you open to a paid Reel collaboration for our new Studio ANC earbuds?",
    "simulator",
    minutesAgo(45),
    minutesAgo(43)
  );
  insertMsg.run(
    "msg_t2_1",
    t2,
    "brand",
    "Hey Ananya! Are you open to a paid Reel collaboration for our new Studio ANC earbuds?",
    "received",
    null,
    null,
    null,
    "simulator",
    null,
    minutesAgo(45)
  );
  insertMsg.run(
    "msg_t2_2",
    t2,
    "ai_auto",
    "Hi Marcus! Yes, I am open to paid collaborations that fit my tech and productivity audience. Could you share your target posting window, whether you will need paid usage or exclusivity rights, and your budget range?",
    "sent",
    "Auto-qualified inbound paid Reel inquiry without quoting rates.",
    null,
    0.96,
    "simulator",
    "sim_auto_202",
    minutesAgo(43)
  );
  insertActivity.run("act_t2_1", t2, "brand", "Inbound paid Reel inquiry received", minutesAgo(45));
  insertActivity.run("act_t2_2", t2, "assistant", "Requested budget, timeline, and usage requirements", minutesAgo(43));

  // 3. Velvet Brew — Gifted offer held for approval
  const t3 = "thr_velvet_brew";
  const m3Draft =
    "Thank you so much for reaching out! Your ceremonial matcha kit looks lovely. Right now I only take on gifted-only collaborations for products valued above ₹10,000, so for a dedicated Reel + Story Set it would be a paid partnership starting around ₹34,000. Let me know if your team has Q1 creator budget available.";
  insertThread.run(
    t3,
    "brd_velvet",
    "ig_brand_velvet_03",
    "@velvetbrew.matcha",
    "Riya (Velvet Brew)",
    "Velvet Brew Matcha",
    null,
    "Gifted / Barter Inquiry",
    null,
    "collab_gifted",
    "quoted",
    "not_started",
    "not_invoiced",
    JSON.stringify(["Instagram Reel", "Instagram Story Set"]),
    0,
    34000,
    24500,
    null,
    null,
    null,
    null,
    null,
    JSON.stringify(["Paid budget confirmation"]),
    1,
    minutesAgo(240),
    "We would love to gift you our ₹2,800 matcha starter kit in exchange for 1 Reel + 3 Stories!",
    "simulator",
    minutesAgo(240),
    minutesAgo(238)
  );
  insertMsg.run(
    "msg_t3_1",
    t3,
    "brand",
    "Hey! We would love to gift you our ₹2,800 matcha starter kit in exchange for 1 Reel + 3 Stories!",
    "received",
    null,
    null,
    null,
    "simulator",
    null,
    minutesAgo(240)
  );
  insertMsg.run(
    "msg_t3_2",
    t3,
    "ai_approved",
    m3Draft,
    "pending_approval",
    "Barter offer is below your ₹10,000 gifted threshold. Prepared polite paid-partnership counter at ₹34,000.",
    "Gifted/barter inquiry requires creator approval before pitching rates.",
    0.92,
    "simulator",
    null,
    minutesAgo(238)
  );
  insertApproval.run(
    "apr_t3_1",
    crypto.randomBytes(12).toString("hex"),
    t3,
    "msg_t3_2",
    crypto.createHash("sha256").update(m3Draft).digest("hex"),
    new Date(Date.now() + 72 * 3_600_000).toISOString(),
    minutesAgo(238)
  );

  // 4. NordicKey — Agreed Deal with Delivery & Payment tracking
  const t4 = "thr_nordic_key";
  insertThread.run(
    t4,
    "brd_nordic",
    "ig_brand_nordic_04",
    "@nordickey.tech",
    "Soren Mehta",
    "NordicKey",
    "partnerships@nordickey.io",
    "Sponsored Launch Integration",
    "Q4 Mechanical Keyboard Launch",
    "negotiation",
    "agreed",
    "in_progress",
    "partially_paid",
    JSON.stringify(["Instagram Reel", "Instagram Story Set", "Category Exclusivity (30d)"]),
    38000,
    44000,
    31500,
    38000,
    "Organic only",
    "30-day mechanical keyboard exclusivity",
    isoDateOffset(7),
    "50% advance on signing, 50% within 15 days of going live.",
    JSON.stringify([]),
    0,
    minutesAgo(620),
    "Deal confirmed! 50% deposit paid and sample delivered.",
    "simulator",
    minutesAgo(1440),
    minutesAgo(600)
  );
  insertMsg.run(
    "msg_t4_1",
    t4,
    "brand",
    "We are aligned on ₹38,000 for 1 Reel + Story set with organic-only rights and 30-day keyboard exclusivity. Sending the agreement and 50% deposit today!",
    "received",
    null,
    null,
    null,
    "simulator",
    null,
    minutesAgo(620)
  );
  insertMsg.run(
    "msg_t4_2",
    t4,
    "ai_approved",
    "Great, Soren! Confirmed at ₹38,000 for the Reel + Story Set with organic-only rights and 30-day keyboard exclusivity. Please send the agreement to my email and I will review right away.",
    "sent",
    "Creator approved final confirmation message.",
    null,
    0.98,
    "simulator",
    "sim_app_402",
    minutesAgo(600)
  );
  insertActivity.run("act_t4_1", t4, "creator", "Creator confirmed collaboration agreement at ₹38,000", minutesAgo(600));

  // Payment records for NordicKey (50% paid, 50% pending/due)
  const insertPayment = db.prepare(`
    INSERT INTO payments (
      id, thread_id, brand_name, kind, amount, currency, invoice_reference,
      due_date, paid_at, status, verification_source, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, 'creator_marked', ?, ?, ?)
  `);

  insertPayment.run(
    "pay_nk_1",
    t4,
    "NordicKey",
    "deposit",
    19000,
    "INV-2026-014A",
    isoDateOffset(-2),
    isoDateOffset(-2),
    "paid",
    "50% signing advance received via bank transfer",
    now,
    now
  );
  insertPayment.run(
    "pay_nk_2",
    t4,
    "NordicKey",
    "final",
    19000,
    "INV-2026-014B",
    isoDateOffset(14),
    null,
    "pending",
    "Remaining 50% due within 15 days of post going live",
    now,
    now
  );

  // Deliverable checklist tasks for NordicKey
  const insertTask = db.prepare(`
    INSERT INTO deal_tasks (
      id, thread_id, brand_name, title, category, due_date, is_contractual, completed, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const sampleTasks: Array<
    [string, string, string, string, DealTaskCategory, string | null, number, number, string | null]
  > = [
    ["tsk_nk_1", t4, "NordicKey", "Contract confirmed and signed", "contract", isoDateOffset(-3), 1, 1, "Signed agreement stored"],
    ["tsk_nk_2", t4, "NordicKey", "50% advance deposit received", "payment", isoDateOffset(-2), 1, 1, "₹19,000 confirmed"],
    ["tsk_nk_3", t4, "NordicKey", "Product sample & creative brief received", "brief", isoDateOffset(-1), 0, 1, "Mechanical keyboard sample delivered"],
    ["tsk_nk_4", t4, "NordicKey", "Submit draft Reel & Story frames for brand review", "draft_due", isoDateOffset(2), 1, 0, "Send preview link to partnerships@nordickey.io"],
    ["tsk_nk_5", t4, "NordicKey", "Go-Live: Publish Instagram Reel & Story Set", "post_live", isoDateOffset(7), 1, 0, "Organic rights only; include tracked link sticker"],
    ["tsk_nk_6", t4, "NordicKey", "Confirm final 50% balance payment", "payment", isoDateOffset(14), 1, 0, "INV-2026-014B"],
    ["tsk_nk_7", t4, "NordicKey", "30-day mechanical keyboard exclusivity ends", "rights_end", isoDateOffset(37), 1, 0, "Eligible for competing keyboard sponsors afterward"],
  ];

  for (const t of sampleTasks) {
    insertTask.run(t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8], now, now);
  }
}

// --- Mappers ---

function mapProfile(row: Record<string, unknown>): CreatorProfile {
  return {
    id: Number(row.id),
    handle: String(row.handle),
    displayName: String(row.display_name),
    email: String(row.email || "creator@creatorkit.local"),
    niche: String(row.niche),
    followers: Number(row.followers),
    avgReelViews: Number(row.avg_reel_views),
    engagementRate: Number(row.engagement_rate),
    currency: String(row.currency || "INR"),
    timezone: String(row.timezone || "Asia/Kolkata"),
    preferredLanguage: String(row.preferred_language || "English"),
    formality: (row.formality as CreatorProfile["formality"]) || "balanced",
    greetingStyle: String(row.greeting_style || "Warm and concise"),
    voiceTone: String(row.voice_tone),
    negotiationStyle: String(row.negotiation_style || ""),
    paymentTerms: String(row.payment_terms),
    preferredCategories: JSON.parse(String(row.preferred_categories || "[]")),
    disallowedCategories: JSON.parse(String(row.disallowed_categories || "[]")),
    customPrompt: String(row.custom_prompt || ""),
    autoReplyInitialQualification: Boolean(row.auto_reply_initial_qualification),
    autoReplyNonDeals: Boolean(row.auto_reply_non_deals),
    acceptGiftedCollabs: Boolean(row.accept_gifted_collabs),
    barterMinValue: Number(row.barter_min_value),
    sharePricingInTelegram: Boolean(row.share_pricing_in_telegram ?? 1),
    rateCardVersion: Number(row.rate_card_version || 1),
    updatedAt: String(row.updated_at),
  };
}

function mapRateItem(row: Record<string, unknown>): RateCardItem {
  return {
    id: String(row.id),
    name: String(row.name),
    code: String(row.code),
    kind: (row.kind === "addon" ? "addon" : "deliverable") as RateItemKind,
    pricingType: (row.pricing_type === "percent" ? "percent" : "fixed") as PricingType,
    targetPrice: Number(row.target_price),
    floorPrice: Number(row.floor_price),
    currency: String(row.currency || "INR"),
    unit: String(row.unit),
    description: String(row.description),
    enabled: Boolean(row.enabled),
  };
}

function mapThread(row: Record<string, unknown>): Thread {
  return {
    id: String(row.id),
    creatorId: Number(row.creator_id || 1),
    brandId: row.brand_id ? String(row.brand_id) : null,
    igSenderId: String(row.ig_sender_id),
    senderHandle: String(row.sender_handle),
    senderName: String(row.sender_name),
    brandName: row.brand_name ? String(row.brand_name) : null,
    contactEmail: row.contact_email ? String(row.contact_email) : null,
    collaborationType: row.collaboration_type ? String(row.collaboration_type) : null,
    campaignObjective: row.campaign_objective ? String(row.campaign_objective) : null,
    intent: String(row.intent) as MessageIntent,
    stage: String(row.stage) as DealStage,
    deliveryStatus: (row.delivery_status as DeliveryStatus) || "not_started",
    paymentStatus: (row.payment_status as PaymentStatus) || "not_invoiced",
    deliverables: JSON.parse(String(row.deliverables_json || "[]")),
    proposedBudget: row.proposed_budget !== null ? Number(row.proposed_budget) : null,
    quotedTotal: row.quoted_total !== null ? Number(row.quoted_total) : null,
    floorTotal: row.floor_total !== null ? Number(row.floor_total) : null,
    agreedTotal: row.agreed_total !== null ? Number(row.agreed_total) : null,
    currency: String(row.currency || "INR"),
    usageRightsRequested: row.usage_rights_requested
      ? String(row.usage_rights_requested)
      : null,
    exclusivityRequested: row.exclusivity_requested
      ? String(row.exclusivity_requested)
      : null,
    timeline: row.timeline ? String(row.timeline) : null,
    paymentTerms: row.payment_terms ? String(row.payment_terms) : null,
    missingRequirements: JSON.parse(String(row.missing_requirements_json || "[]")),
    dealRevision: Number(row.deal_revision || 1),
    requiresApproval: Boolean(row.requires_approval),
    aiPaused: Boolean(row.ai_paused),
    archived: Boolean(row.archived),
    lastBrandMessageAt: row.last_brand_message_at
      ? String(row.last_brand_message_at)
      : null,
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

function mapApproval(row: Record<string, unknown>): ApprovalRecord {
  return {
    id: String(row.id),
    token: String(row.token),
    creatorId: Number(row.creator_id),
    threadId: String(row.thread_id),
    messageId: String(row.message_id),
    messageHash: String(row.message_hash),
    dealRevision: Number(row.deal_revision),
    rateCardVersion: Number(row.rate_card_version),
    status: row.status as ApprovalRecord["status"],
    expiresAt: String(row.expires_at),
    consumedAt: row.consumed_at ? String(row.consumed_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapDealTask(row: Record<string, unknown>): DealTask {
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    brandName: String(row.brand_name),
    title: String(row.title),
    category: String(row.category) as DealTaskCategory,
    dueDate: row.due_date ? String(row.due_date) : null,
    isContractual: Boolean(row.is_contractual),
    completed: Boolean(row.completed),
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapPayment(row: Record<string, unknown>): PaymentRecord {
  const today = new Date().toISOString().slice(0, 10);
  const rawStatus = String(row.status) as PaymentRecord["status"];
  const dueDate = row.due_date ? String(row.due_date) : null;
  const computedStatus =
    rawStatus === "pending" && dueDate && dueDate < today ? "overdue" : rawStatus;
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    brandName: String(row.brand_name),
    kind: String(row.kind) as PaymentRecord["kind"],
    amount: Number(row.amount),
    currency: String(row.currency || "INR"),
    invoiceReference: row.invoice_reference ? String(row.invoice_reference) : null,
    dueDate,
    paidAt: row.paid_at ? String(row.paid_at) : null,
    status: computedStatus,
    verificationSource: "creator_marked",
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapBrand(row: Record<string, unknown>): BrandRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    handle: String(row.handle),
    contactName: row.contact_name ? String(row.contact_name) : null,
    contactEmail: row.contact_email ? String(row.contact_email) : null,
    category: row.category ? String(row.category) : null,
    communicationPreferences: row.communication_preferences
      ? String(row.communication_preferences)
      : null,
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapActivity(row: Record<string, unknown>): ActivityEvent {
  return {
    id: String(row.id),
    threadId: String(row.thread_id),
    actor: String(row.actor) as ActivityEvent["actor"],
    summary: String(row.summary),
    createdAt: String(row.created_at),
  };
}

// --- Account & Profile ---

export function getCreatorAccount(): {
  id: number;
  email: string;
  passwordHash: string;
} {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM creator_accounts WHERE id = 1")
    .get() as Record<string, unknown>;
  return {
    id: Number(row.id),
    email: String(row.email),
    passwordHash: String(row.password_hash),
  };
}

export function updateCreatorAccountPassword(
  email: string,
  newPassword: string
): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE creator_accounts SET email = ?, password_hash = ?, updated_at = ? WHERE id = 1`
  ).run(email.trim(), hashPassword(newPassword), now);
  db.prepare(`UPDATE creator_profile SET email = ?, updated_at = ? WHERE id = 1`).run(
    email.trim(),
    now
  );
}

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
      handle = ?, display_name = ?, email = ?, niche = ?, followers = ?, avg_reel_views = ?,
      engagement_rate = ?, currency = ?, timezone = ?, preferred_language = ?, formality = ?,
      greeting_style = ?, voice_tone = ?, negotiation_style = ?, payment_terms = ?,
      preferred_categories = ?, disallowed_categories = ?, custom_prompt = ?,
      auto_reply_initial_qualification = ?, auto_reply_non_deals = ?, accept_gifted_collabs = ?,
      barter_min_value = ?, share_pricing_in_telegram = ?, rate_card_version = ?, updated_at = ?
    WHERE id = 1`
  ).run(
    next.handle,
    next.displayName,
    next.email,
    next.niche,
    next.followers,
    next.avgReelViews,
    next.engagementRate,
    next.currency,
    next.timezone,
    next.preferredLanguage,
    next.formality,
    next.greetingStyle,
    next.voiceTone,
    next.negotiationStyle,
    next.paymentTerms,
    JSON.stringify(next.preferredCategories),
    JSON.stringify(next.disallowedCategories),
    next.customPrompt,
    next.autoReplyInitialQualification ? 1 : 0,
    next.autoReplyNonDeals ? 1 : 0,
    next.acceptGiftedCollabs ? 1 : 0,
    next.barterMinValue,
    next.sharePricingInTelegram ? 1 : 0,
    next.rateCardVersion,
    next.updatedAt
  );
  return getCreatorProfile();
}

// --- Rate Card ---

export function listRateCardItems(): RateCardItem[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM rate_card_items ORDER BY kind DESC, target_price DESC")
    .all() as Record<string, unknown>[];
  return rows.map(mapRateItem);
}

export function upsertRateCardItem(
  item: Omit<RateCardItem, "id"> & { id?: string }
): RateCardItem {
  const db = getDb();
  const id = item.id || `rc_${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO rate_card_items (id, name, code, kind, pricing_type, target_price, floor_price, currency, unit, description, enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       code = excluded.code,
       kind = excluded.kind,
       pricing_type = excluded.pricing_type,
       target_price = excluded.target_price,
       floor_price = excluded.floor_price,
       currency = excluded.currency,
       unit = excluded.unit,
       description = excluded.description,
       enabled = excluded.enabled`
  ).run(
    id,
    item.name.trim(),
    item.code.toUpperCase().replace(/\s+/g, "_"),
    item.kind,
    item.pricingType,
    Math.max(0, Math.round(item.targetPrice)),
    Math.max(0, Math.round(item.floorPrice)),
    item.currency.toUpperCase(),
    item.unit.trim(),
    item.description.trim(),
    item.enabled ? 1 : 0
  );

  // Bump rate card version and invalidate stale approvals
  db.prepare(
    `UPDATE creator_profile SET rate_card_version = rate_card_version + 1, updated_at = ? WHERE id = 1`
  ).run(new Date().toISOString());
  db.prepare(
    `UPDATE approvals SET status = 'invalidated' WHERE status = 'pending'`
  ).run();

  const row = db
    .prepare("SELECT * FROM rate_card_items WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapRateItem(row);
}

export function deleteRateCardItem(id: string): void {
  const db = getDb();
  db.prepare("DELETE FROM rate_card_items WHERE id = ?").run(id);
  db.prepare(
    `UPDATE creator_profile SET rate_card_version = rate_card_version + 1, updated_at = ? WHERE id = 1`
  ).run(new Date().toISOString());
}

// --- Webhook Idempotency ---

export function markWebhookProcessedIfNew(
  externalId: string,
  provider: "instagram" | "telegram"
): boolean {
  const db = getDb();
  const existing = db
    .prepare("SELECT external_id FROM processed_webhooks WHERE external_id = ?")
    .get(externalId);
  if (existing) return false;
  db.prepare(
    "INSERT INTO processed_webhooks (external_id, provider, processed_at) VALUES (?, ?, ?)"
  ).run(externalId, provider, new Date().toISOString());
  return true;
}

// --- Threads & Messages ---

export function listThreads(): Thread[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM threads ORDER BY archived ASC, requires_approval DESC, updated_at DESC"
    )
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
    .prepare(
      "SELECT * FROM threads WHERE ig_sender_id = ? ORDER BY updated_at DESC LIMIT 1"
    )
    .get(igSenderId) as Record<string, unknown> | undefined;
  return row ? mapThread(row) : null;
}

export function getActiveApprovalForThread(
  threadId: string
): ApprovalRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT * FROM approvals WHERE thread_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1"
    )
    .get(threadId) as Record<string, unknown> | undefined;
  return row ? mapApproval(row) : null;
}

export function getApprovalByToken(token: string): ApprovalRecord | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM approvals WHERE token = ? LIMIT 1")
    .get(token) as Record<string, unknown> | undefined;
  return row ? mapApproval(row) : null;
}

export function createApprovalRecord(input: {
  creatorId: number;
  threadId: string;
  messageId: string;
  messageBody: string;
  dealRevision: number;
  rateCardVersion: number;
}): ApprovalRecord {
  const db = getDb();
  invalidatePendingApprovals(input.threadId);
  const id = `apr_${crypto.randomUUID().slice(0, 10)}`;
  const token = crypto.randomBytes(12).toString("hex");
  const messageHash = crypto
    .createHash("sha256")
    .update(input.messageBody)
    .digest("hex");
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 72 * 3_600_000).toISOString();

  db.prepare(
    `INSERT INTO approvals (
      id, token, creator_id, thread_id, message_id, message_hash,
      deal_revision, rate_card_version, status, expires_at, consumed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL, ?)`
  ).run(
    id,
    token,
    input.creatorId,
    input.threadId,
    input.messageId,
    messageHash,
    input.dealRevision,
    input.rateCardVersion,
    expiresAt,
    now
  );
  const row = db
    .prepare("SELECT * FROM approvals WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapApproval(row);
}

export function consumeApprovalRecord(approvalId: string): boolean {
  const db = getDb();
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE approvals SET status = 'approved', consumed_at = ? WHERE id = ? AND status = 'pending'`
    )
    .run(now, approvalId);
  return result.changes > 0;
}

export function invalidatePendingApprovals(threadId: string): void {
  const db = getDb();
  db.prepare(
    `UPDATE approvals SET status = 'invalidated' WHERE thread_id = ? AND status = 'pending'`
  ).run(threadId);
}

export function getThreadWithMessages(
  threadId: string
): ThreadWithMessages | null {
  const db = getDb();
  const thread = getThread(threadId);
  if (!thread) return null;
  const rows = db
    .prepare(
      "SELECT * FROM messages WHERE thread_id = ? ORDER BY created_at ASC, rowid ASC"
    )
    .all(threadId) as Record<string, unknown>[];
  return {
    ...thread,
    messages: rows.map(mapMessage),
    activeApproval: getActiveApprovalForThread(threadId),
  };
}

export function createThread(input: {
  igSenderId: string;
  senderHandle: string;
  senderName: string;
  brandName?: string | null;
  intent?: MessageIntent;
  stage?: DealStage;
  currency?: string;
  source?: "instagram" | "simulator";
}): Thread {
  const db = getDb();
  const profile = getCreatorProfile();
  const id = `thr_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  const brandId = ensureBrandRecord({
    name: input.brandName || input.senderName,
    handle: input.senderHandle,
    contactName: input.senderName,
  });

  db.prepare(
    `INSERT INTO threads (
      id, creator_id, brand_id, ig_sender_id, sender_handle, sender_name, brand_name,
      intent, stage, delivery_status, payment_status, deliverables_json, currency,
      missing_requirements_json, deal_revision, requires_approval, ai_paused, archived,
      last_message_preview, source, created_at, updated_at
    ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, 'not_started', 'not_invoiced', '[]', ?, '[]', 1, 0, 0, 0, '', ?, ?, ?)`
  ).run(
    id,
    brandId,
    input.igSenderId,
    input.senderHandle,
    input.senderName,
    input.brandName ?? null,
    input.intent ?? "brand_deal",
    input.stage ?? "lead",
    input.currency ?? profile.currency,
    input.source ?? "simulator",
    now,
    now
  );
  return getThread(id)!;
}

export function updateThread(
  threadId: string,
  patch: Partial<{
    brandId: string | null;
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
    exclusivityRequested: string | null;
    timeline: string | null;
    paymentTerms: string | null;
    missingRequirements: string[];
    dealRevision: number;
    requiresApproval: boolean;
    aiPaused: boolean;
    archived: boolean;
    lastBrandMessageAt: string | null;
    lastMessagePreview: string;
  }>
): Thread {
  const db = getDb();
  const current = getThread(threadId);
  if (!current) {
    throw new Error(`Thread not found: ${threadId}`);
  }

  let nextBrandId = patch.brandId !== undefined ? patch.brandId : current.brandId;
  if (patch.brandName && nextBrandId) {
    db.prepare(
      `UPDATE brands SET name = ?, contact_email = COALESCE(?, contact_email), updated_at = ? WHERE id = ?`
    ).run(
      patch.brandName,
      patch.contactEmail ?? current.contactEmail,
      new Date().toISOString(),
      nextBrandId
    );
  } else if (patch.brandName && !nextBrandId) {
    nextBrandId = ensureBrandRecord({
      name: patch.brandName,
      handle: current.senderHandle,
      contactName: current.senderName,
      contactEmail: patch.contactEmail ?? current.contactEmail,
    });
  }

  const next = {
    ...current,
    ...patch,
    brandId: nextBrandId,
    updatedAt: new Date().toISOString(),
  };

  db.prepare(
    `UPDATE threads SET
      brand_id = ?, brand_name = ?, contact_email = ?, collaboration_type = ?, campaign_objective = ?,
      intent = ?, stage = ?, delivery_status = ?, payment_status = ?, deliverables_json = ?,
      proposed_budget = ?, quoted_total = ?, floor_total = ?, agreed_total = ?, currency = ?,
      usage_rights_requested = ?, exclusivity_requested = ?, timeline = ?, payment_terms = ?,
      missing_requirements_json = ?, deal_revision = ?, requires_approval = ?, ai_paused = ?,
      archived = ?, last_brand_message_at = ?, last_message_preview = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    next.brandId,
    next.brandName,
    next.contactEmail,
    next.collaborationType,
    next.campaignObjective,
    next.intent,
    next.stage,
    next.deliveryStatus,
    next.paymentStatus,
    JSON.stringify(next.deliverables),
    next.proposedBudget,
    next.quotedTotal,
    next.floorTotal,
    next.agreedTotal,
    next.currency,
    next.usageRightsRequested,
    next.exclusivityRequested,
    next.timeline,
    next.paymentTerms,
    JSON.stringify(next.missingRequirements),
    next.dealRevision,
    next.requiresApproval ? 1 : 0,
    next.aiPaused ? 1 : 0,
    next.archived ? 1 : 0,
    next.lastBrandMessageAt,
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
  invalidatePendingApprovals(threadId);
}

export function findMessageByExternalId(
  externalMessageId: string
): Message | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM messages WHERE external_message_id = ? LIMIT 1")
    .get(externalMessageId) as Record<string, unknown> | undefined;
  return row ? mapMessage(row) : null;
}

// --- Activity History ---

export function addActivityEvent(
  threadId: string,
  actor: ActivityEvent["actor"],
  summary: string
): ActivityEvent {
  const db = getDb();
  const id = `act_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO activity_events (id, thread_id, actor, summary, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(id, threadId, actor, summary, now);
  const row = db
    .prepare("SELECT * FROM activity_events WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapActivity(row);
}

export function listActivityEvents(threadId: string): ActivityEvent[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM activity_events WHERE thread_id = ? ORDER BY created_at DESC"
    )
    .all(threadId) as Record<string, unknown>[];
  return rows.map(mapActivity);
}

// --- Tasks & Contextual Checklist (Section 24 & 25) ---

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
  isContractual?: boolean;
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
    `INSERT INTO deal_tasks (id, thread_id, brand_name, title, category, due_date, is_contractual, completed, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
  ).run(
    id,
    input.threadId,
    brandName,
    input.title.trim(),
    input.category ?? "custom",
    input.dueDate ?? null,
    input.isContractual ? 1 : 0,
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
    isContractual: boolean;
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
    `UPDATE deal_tasks SET title = ?, category = ?, due_date = ?, is_contractual = ?, completed = ?, notes = ?, updated_at = ? WHERE id = ?`
  ).run(
    next.title,
    next.category,
    next.dueDate,
    next.isContractual ? 1 : 0,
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

export function ensureDefaultChecklistForThread(
  threadId: string,
  confirmedPostDate?: string | null
): DealTask[] {
  const existing = listDealTasks(threadId);
  if (existing.length > 0) return existing;

  const thread = getThread(threadId);
  if (!thread) {
    throw new Error(`Thread not found: ${threadId}`);
  }
  const brand = thread.brandName || thread.senderName;
  const deliverablesLabel =
    thread.deliverables.length > 0
      ? thread.deliverables.join(", ")
      : "Campaign deliverables";

  const isBarter =
    thread.intent === "collab_gifted" && (thread.agreedTotal ?? 0) === 0;
  const isDigitalService = /saas|app|software|digital|ugc/i.test(
    `${thread.collaborationType ?? ""} ${thread.campaignObjective ?? ""} ${deliverablesLabel}`
  );
  const hasPaidUsage = Boolean(
    thread.usageRightsRequested &&
      !/organic\s*only/i.test(thread.usageRightsRequested)
  );
  const hasExclusivity = Boolean(thread.exclusivityRequested);
  const hasDepositTerms = Boolean(
    !isBarter &&
      (thread.paymentTerms ?? "").toLowerCase().match(/deposit|advance|50%/)
  );

  // Do NOT invent contractual deadlines if none were confirmed; leave dueDate null unless confirmed
  const validConfirmedDate =
    confirmedPostDate && /^\d{4}-\d{2}-\d{2}$/.test(confirmedPostDate)
      ? confirmedPostDate
      : null;

  const templates: Array<{
    title: string;
    category: DealTaskCategory;
    dueDate: string | null;
    isContractual: boolean;
    notes?: string;
  }> = [
    {
      title: "Contract confirmation",
      category: "contract",
      dueDate: null,
      isContractual: true,
      notes: "Confirm written deliverables, usage, and payment schedule",
    },
  ];

  if (hasDepositTerms) {
    templates.push({
      title: "Advance deposit received",
      category: "payment",
      dueDate: null,
      isContractual: true,
    });
  }

  if (!isDigitalService) {
    templates.push({
      title: "Product and creative brief received",
      category: "brief",
      dueDate: null,
      isContractual: false,
    });
  } else {
    templates.push({
      title: "Creative brief & access received",
      category: "brief",
      dueDate: null,
      isContractual: false,
    });
  }

  templates.push(
    {
      title: `Submit draft content (${deliverablesLabel})`,
      category: "draft_due",
      dueDate: null,
      isContractual: false,
    },
    {
      title: `Brand approval received from ${brand}`,
      category: "brand_review",
      dueDate: null,
      isContractual: false,
    },
    {
      title: `Content published (${deliverablesLabel})`,
      category: "post_live",
      dueDate: validConfirmedDate,
      isContractual: Boolean(validConfirmedDate),
    }
  );

  if (!isBarter) {
    templates.push(
      {
        title: "Invoice submitted",
        category: "invoice",
        dueDate: null,
        isContractual: false,
      },
      {
        title: "Final payment settled",
        category: "payment",
        dueDate: null,
        isContractual: true,
      }
    );
  }

  if (hasPaidUsage) {
    templates.push({
      title: `Usage-rights period ended (${thread.usageRightsRequested})`,
      category: "rights_end",
      dueDate: null,
      isContractual: true,
    });
  }

  if (hasExclusivity) {
    templates.push({
      title: `Exclusivity period ended (${thread.exclusivityRequested})`,
      category: "rights_end",
      dueDate: null,
      isContractual: true,
    });
  }

  for (const tpl of templates) {
    createDealTask({
      threadId,
      brandName: brand,
      title: tpl.title,
      category: tpl.category,
      dueDate: tpl.dueDate,
      isContractual: tpl.isContractual,
      notes: tpl.notes ?? null,
    });
  }

  return listDealTasks(threadId);
}

// --- Payments (Section 26) ---

export function listPayments(threadId?: string): PaymentRecord[] {
  const db = getDb();
  const rows = threadId
    ? (db
        .prepare(
          "SELECT * FROM payments WHERE thread_id = ? ORDER BY COALESCE(due_date, '9999-12-31') ASC, created_at DESC"
        )
        .all(threadId) as Record<string, unknown>[])
    : (db
        .prepare(
          "SELECT * FROM payments ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, COALESCE(due_date, '9999-12-31') ASC"
        )
        .all() as Record<string, unknown>[]);
  return rows.map(mapPayment);
}

export function createPaymentRecord(input: {
  threadId: string;
  kind: PaymentRecord["kind"];
  amount: number;
  currency?: string;
  invoiceReference?: string | null;
  dueDate?: string | null;
  paidAt?: string | null;
  status?: "pending" | "paid";
  notes?: string | null;
}): PaymentRecord {
  const db = getDb();
  const thread = getThread(input.threadId);
  if (!thread) {
    throw new Error(`Thread not found: ${input.threadId}`);
  }
  const id = `pay_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const status = input.status === "paid" || input.paidAt ? "paid" : "pending";
  const paidAt = status === "paid" ? input.paidAt ?? now.slice(0, 10) : null;

  db.prepare(
    `INSERT INTO payments (
      id, thread_id, brand_name, kind, amount, currency, invoice_reference,
      due_date, paid_at, status, verification_source, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'creator_marked', ?, ?, ?)`
  ).run(
    id,
    input.threadId,
    thread.brandName || thread.senderName,
    input.kind,
    Math.max(0, Math.round(input.amount)),
    input.currency ?? thread.currency,
    input.invoiceReference ?? null,
    input.dueDate ?? null,
    paidAt,
    status,
    input.notes ?? null,
    now,
    now
  );

  syncThreadPaymentStatus(input.threadId);
  const row = db
    .prepare("SELECT * FROM payments WHERE id = ?")
    .get(id) as Record<string, unknown>;
  return mapPayment(row);
}

export function updatePaymentRecord(
  paymentId: string,
  patch: Partial<{
    amount: number;
    invoiceReference: string | null;
    dueDate: string | null;
    paidAt: string | null;
    status: "pending" | "paid";
    notes: string | null;
  }>
): PaymentRecord {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM payments WHERE id = ?")
    .get(paymentId) as Record<string, unknown> | undefined;
  if (!existing) {
    throw new Error(`Payment record not found: ${paymentId}`);
  }
  const current = mapPayment(existing);
  const nextStatus = patch.status ?? (current.status === "overdue" ? "pending" : current.status);
  const nextPaidAt =
    nextStatus === "paid"
      ? patch.paidAt ?? current.paidAt ?? new Date().toISOString().slice(0, 10)
      : null;

  db.prepare(
    `UPDATE payments SET amount = ?, invoice_reference = ?, due_date = ?, paid_at = ?, status = ?, notes = ?, updated_at = ? WHERE id = ?`
  ).run(
    patch.amount !== undefined ? Math.max(0, Math.round(patch.amount)) : current.amount,
    patch.invoiceReference !== undefined ? patch.invoiceReference : current.invoiceReference,
    patch.dueDate !== undefined ? patch.dueDate : current.dueDate,
    nextPaidAt,
    nextStatus,
    patch.notes !== undefined ? patch.notes : current.notes,
    new Date().toISOString(),
    paymentId
  );

  syncThreadPaymentStatus(current.threadId);
  const row = db
    .prepare("SELECT * FROM payments WHERE id = ?")
    .get(paymentId) as Record<string, unknown>;
  return mapPayment(row);
}

export function deletePaymentRecord(paymentId: string): void {
  const db = getDb();
  const row = db
    .prepare("SELECT thread_id FROM payments WHERE id = ?")
    .get(paymentId) as { thread_id?: string } | undefined;
  db.prepare("DELETE FROM payments WHERE id = ?").run(paymentId);
  if (row?.thread_id) {
    syncThreadPaymentStatus(row.thread_id);
  }
}

export function syncThreadPaymentStatus(threadId: string): void {
  const thread = getThread(threadId);
  if (!thread) return;
  const records = listPayments(threadId);
  if (records.length === 0) return;

  const paidSum = records
    .filter((p) => p.status === "paid")
    .reduce((s, p) => s + p.amount, 0);
  const hasOverdue = records.some((p) => p.status === "overdue");
  const hasDepositPending = records.some(
    (p) => p.kind === "deposit" && p.status !== "paid"
  );
  const agreed = thread.agreedTotal ?? 0;

  let nextStatus: PaymentStatus = "awaiting_payment";
  if (hasOverdue) {
    nextStatus = "overdue";
  } else if (agreed > 0 && paidSum >= agreed) {
    nextStatus = "paid";
  } else if (records.every((p) => p.status === "paid") && paidSum > 0) {
    nextStatus = "paid";
  } else if (paidSum > 0) {
    nextStatus = "partially_paid";
  } else if (hasDepositPending) {
    nextStatus = "awaiting_deposit";
  }

  updateThread(threadId, { paymentStatus: nextStatus });
}

// --- Brand Relationship Memory (Section 27) ---

export function ensureBrandRecord(input: {
  name: string;
  handle: string;
  contactName?: string | null;
  contactEmail?: string | null;
}): string {
  const db = getDb();
  const cleanHandle = input.handle.toLowerCase().trim();
  const cleanName = input.name.trim() || input.handle;

  const existing = db
    .prepare(
      "SELECT id FROM brands WHERE LOWER(handle) = ? OR LOWER(name) = ? LIMIT 1"
    )
    .get(cleanHandle, cleanName.toLowerCase()) as { id: string } | undefined;

  if (existing) return existing.id;

  const id = `brd_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO brands (id, name, handle, contact_name, contact_email, category, communication_preferences, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`
  ).run(
    id,
    cleanName,
    input.handle.trim(),
    input.contactName ?? null,
    input.contactEmail ?? null,
    now,
    now
  );
  return id;
}

export function listBrandSummaries(): BrandSummary[] {
  const db = getDb();
  const brandRows = db
    .prepare("SELECT * FROM brands ORDER BY updated_at DESC")
    .all() as Record<string, unknown>[];
  const allThreads = listThreads();
  const allPayments = listPayments();

  return brandRows.map((row) => {
    const brand = mapBrand(row);
    const matchingThreads = allThreads.filter(
      (t) =>
        t.brandId === brand.id ||
        t.senderHandle.toLowerCase() === brand.handle.toLowerCase() ||
        (t.brandName ?? "").toLowerCase() === brand.name.toLowerCase()
    );
    const agreed = matchingThreads.filter((t) => t.stage === "agreed");
    const lastAgreed = agreed[0] ?? null;
    const threadIds = new Set(matchingThreads.map((t) => t.id));
    const brandPayments = allPayments.filter((p) => threadIds.has(p.threadId));

    return {
      ...brand,
      dealCount: matchingThreads.length,
      agreedDealCount: agreed.length,
      totalAgreedValue: agreed.reduce((s, t) => s + (t.agreedTotal ?? 0), 0),
      lastAgreedRate: lastAgreed?.agreedTotal ?? null,
      lastDeliverables: lastAgreed?.deliverables ?? matchingThreads[0]?.deliverables ?? [],
      paidCount: brandPayments.filter((p) => p.status === "paid").length,
      overdueCount: brandPayments.filter((p) => p.status === "overdue").length,
      activeThreadIds: matchingThreads.map((t) => t.id),
    };
  });
}

export function updateBrandRecord(
  brandId: string,
  patch: Partial<{
    name: string;
    contactName: string | null;
    contactEmail: string | null;
    category: string | null;
    communicationPreferences: string | null;
    notes: string | null;
  }>
): BrandRecord {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM brands WHERE id = ?")
    .get(brandId) as Record<string, unknown> | undefined;
  if (!row) throw new Error("Brand not found");
  const current = mapBrand(row);
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  db.prepare(
    `UPDATE brands SET name = ?, contact_name = ?, contact_email = ?, category = ?, communication_preferences = ?, notes = ?, updated_at = ? WHERE id = ?`
  ).run(
    next.name,
    next.contactName,
    next.contactEmail,
    next.category,
    next.communicationPreferences,
    next.notes,
    next.updatedAt,
    brandId
  );
  const updated = db
    .prepare("SELECT * FROM brands WHERE id = ?")
    .get(brandId) as Record<string, unknown>;
  return mapBrand(updated);
}

export function getBrandHistoryForThread(thread: Thread): BrandSummary | null {
  const summaries = listBrandSummaries();
  return (
    summaries.find(
      (b) =>
        b.id === thread.brandId ||
        b.handle.toLowerCase() === thread.senderHandle.toLowerCase() ||
        (thread.brandName &&
          b.name.toLowerCase() === thread.brandName.toLowerCase())
    ) ?? null
  );
}
