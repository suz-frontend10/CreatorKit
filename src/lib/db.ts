import crypto from "node:crypto";
import { decryptSecretToken, encryptSecretToken } from "./cryptoTokens";
import { hashPassword } from "./auth";
import {
  checkDatabaseHealth,
  closeDb,
  getDbClient,
  type DbClient,
  type DbTx,
} from "./dbClient";
import type {
  ActivityEvent,
  ApprovalRecord,
  ApprovalStatus,
  AutomationMode,
  BackgroundJob,
  BackgroundJobType,
  BrandRecord,
  BrandSummary,
  CommercialAuditLog,
  CreatorAvailability,
  CreatorProfile,
  DealStage,
  DealTask,
  DealTaskCategory,
  DeliveryStatus,
  InstagramConnectionRecord,
  Message,
  MessageIntent,
  MessageSender,
  MessageStatus,
  NotificationCategory,
  NotificationItem,
  OutboundDeliveryRecord,
  OutboundDeliveryStatus,
  PaymentRecord,
  PaymentStatus,
  PricingBreakdown,
  PricingType,
  RateCardItem,
  RateItemKind,
  SuitabilityAssessment,
  Thread,
  ThreadWithMessages,
} from "./types";

export { checkDatabaseHealth, closeDb };

async function ensureColumn(
  client: DbClient,
  table: string,
  column: string,
  definition: string
): Promise<boolean> {
  if (client.dialect === "postgres") {
    const existing = await client.get(
      `SELECT column_name FROM information_schema.columns WHERE table_name = ? AND column_name = ?`,
      [table, column]
    );
    if (!existing) {
      await client.exec(
        `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${definition};`
      );
      return true;
    }
    return false;
  }

  const cols = await client.all(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) {
    await client.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
    return true;
  }
  return false;
}

async function initSchemaAndSeed(client: DbClient): Promise<void> {
  const realType = client.dialect === "postgres" ? "DOUBLE PRECISION" : "REAL";

  await client.exec(`
    CREATE TABLE IF NOT EXISTS creator_accounts (
      id INTEGER PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      session_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS creator_profile (
      id INTEGER PRIMARY KEY,
      handle TEXT NOT NULL,
      display_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT 'creator@creatorkit.local',
      niche TEXT NOT NULL,
      followers INTEGER NOT NULL,
      avg_reel_views INTEGER NOT NULL,
      engagement_rate ${realType} NOT NULL,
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
      automation_mode TEXT NOT NULL DEFAULT 'safe_auto',
      global_ai_paused INTEGER NOT NULL DEFAULT 0,
      onboarding_completed INTEGER NOT NULL DEFAULT 1,
      auto_reply_initial_qualification INTEGER NOT NULL DEFAULT 1,
      auto_reply_non_deals INTEGER NOT NULL DEFAULT 0,
      accept_gifted_collabs INTEGER NOT NULL DEFAULT 0,
      barter_min_value INTEGER NOT NULL DEFAULT 10000,
      share_pricing_in_telegram INTEGER NOT NULL DEFAULT 1,
      digest_enabled INTEGER NOT NULL DEFAULT 1,
      quiet_hours_start TEXT NOT NULL DEFAULT '22:00',
      quiet_hours_end TEXT NOT NULL DEFAULT '08:00',
      quiet_hours_enabled INTEGER NOT NULL DEFAULT 0,
      availability_json TEXT NOT NULL DEFAULT '{"workingDays":[1,2,3,4,5],"maxActiveCollabs":4,"bufferDays":2,"unavailableDates":[]}',
      rate_card_version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_card_items (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'deliverable',
      pricing_type TEXT NOT NULL DEFAULT 'fixed',
      target_price INTEGER NOT NULL,
      floor_price INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      unit TEXT NOT NULL,
      description TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      UNIQUE (creator_id, code)
    );

    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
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
      usage_start_date TEXT,
      usage_end_date TEXT,
      exclusivity_requested TEXT,
      exclusivity_category TEXT,
      exclusivity_end_date TEXT,
      timeline TEXT,
      payment_terms TEXT,
      missing_requirements_json TEXT NOT NULL DEFAULT '[]',
      suitability_json TEXT,
      deal_revision INTEGER NOT NULL DEFAULT 1,
      requires_approval INTEGER NOT NULL DEFAULT 0,
      ai_paused INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      last_brand_message_at TEXT,
      last_message_preview TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'simulator',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_threads_ig_sender ON threads(ig_sender_id);
    CREATE INDEX IF NOT EXISTS idx_threads_updated_at ON threads(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_threads_creator_stage ON threads(creator_id, stage, archived);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      sender TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL,
      strategy_notes TEXT,
      approval_reason TEXT,
      confidence ${realType},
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
      brand_offer_version INTEGER NOT NULL DEFAULT 1,
      rate_card_version INTEGER NOT NULL,
      proposed_budget INTEGER,
      quoted_total INTEGER,
      commercial_terms_json TEXT NOT NULL DEFAULT '{}',
      pricing_snapshot_json TEXT,
      status TEXT NOT NULL DEFAULT 'pending_approval',
      expires_at TEXT NOT NULL,
      approved_at TEXT,
      approved_by TEXT,
      consumed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_approvals_thread_status ON approvals(thread_id, status);

    CREATE TABLE IF NOT EXISTS deal_tasks (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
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
    CREATE INDEX IF NOT EXISTS idx_deal_tasks_creator_due ON deal_tasks(creator_id, completed, due_date);

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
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
    CREATE INDEX IF NOT EXISTS idx_payments_creator_status ON payments(creator_id, status);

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

    CREATE TABLE IF NOT EXISTS outbound_deliveries (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
      thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      approval_id TEXT,
      channel TEXT NOT NULL,
      recipient_id TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      external_message_id TEXT,
      error_message TEXT,
      idempotency_key TEXT NOT NULL UNIQUE,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_outbound_thread_created ON outbound_deliveries(thread_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_outbound_external_id ON outbound_deliveries(external_message_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      thread_id TEXT,
      dedupe_key TEXT NOT NULL UNIQUE,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_creator_read ON notifications(creator_id, read, created_at DESC);

    CREATE TABLE IF NOT EXISTS background_jobs (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
      type TEXT NOT NULL,
      scheduled_for TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT NOT NULL UNIQUE,
      last_error TEXT,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_status_sched ON background_jobs(status, scheduled_for);

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL DEFAULT 1,
      provider TEXT NOT NULL,
      operation TEXT NOT NULL,
      tokens_estimated INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ai_usage_creator_created ON ai_usage_logs(creator_id, created_at);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      creator_id INTEGER NOT NULL,
      thread_id TEXT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_logs_creator_created ON audit_logs(creator_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS instagram_connections (
      creator_id INTEGER PRIMARY KEY,
      ig_user_id TEXT NOT NULL,
      ig_username TEXT,
      encrypted_access_token TEXT NOT NULL,
      auth_kind TEXT NOT NULL DEFAULT 'instagram_login',
      expires_at TEXT,
      scopes_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'connected',
      updated_at TEXT NOT NULL
    );
  `);

  // Safe migrations for existing databases
  await ensureColumn(client, "creator_accounts", "session_version", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "creator_accounts", "is_demo_account", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(client, "creator_profile", "is_demo_account", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(client, "approvals", "brand_offer_version", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "approvals", "proposed_budget", "INTEGER");
  await ensureColumn(client, "approvals", "quoted_total", "INTEGER");
  await ensureColumn(client, "approvals", "commercial_terms_json", "TEXT NOT NULL DEFAULT '{}'");
  await ensureColumn(client, "approvals", "pricing_snapshot_json", "TEXT");
  await ensureColumn(client, "approvals", "approved_at", "TEXT");
  await ensureColumn(client, "approvals", "approved_by", "TEXT");
  await ensureColumn(client, "approvals", "updated_at", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(client, "creator_profile", "email", "TEXT NOT NULL DEFAULT 'creator@creatorkit.local'");
  await ensureColumn(client, "creator_profile", "timezone", "TEXT NOT NULL DEFAULT 'Asia/Kolkata'");
  await ensureColumn(client, "creator_profile", "preferred_language", "TEXT NOT NULL DEFAULT 'English'");
  await ensureColumn(client, "creator_profile", "formality", "TEXT NOT NULL DEFAULT 'balanced'");
  await ensureColumn(client, "creator_profile", "greeting_style", "TEXT NOT NULL DEFAULT 'Warm and concise'");
  await ensureColumn(client, "creator_profile", "negotiation_style", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(client, "creator_profile", "preferred_categories", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(client, "creator_profile", "custom_prompt", "TEXT NOT NULL DEFAULT ''");
  await ensureColumn(client, "creator_profile", "automation_mode", "TEXT NOT NULL DEFAULT 'safe_auto'");
  await ensureColumn(client, "creator_profile", "global_ai_paused", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(client, "creator_profile", "onboarding_completed", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "creator_profile", "share_pricing_in_telegram", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "creator_profile", "telegram_chat_id", "TEXT");
  await ensureColumn(client, "creator_profile", "digest_enabled", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "creator_profile", "quiet_hours_start", "TEXT NOT NULL DEFAULT '22:00'");
  await ensureColumn(client, "creator_profile", "quiet_hours_end", "TEXT NOT NULL DEFAULT '08:00'");
  await ensureColumn(client, "creator_profile", "quiet_hours_enabled", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(
    client,
    "creator_profile",
    "availability_json",
    "TEXT NOT NULL DEFAULT '{\"workingDays\":[1,2,3,4,5],\"maxActiveCollabs\":4,\"bufferDays\":2,\"unavailableDates\":[]}'"
  );
  await ensureColumn(client, "creator_profile", "rate_card_version", "INTEGER NOT NULL DEFAULT 1");

  await ensureColumn(client, "rate_card_items", "creator_id", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "rate_card_items", "kind", "TEXT NOT NULL DEFAULT 'deliverable'");
  await ensureColumn(client, "rate_card_items", "pricing_type", "TEXT NOT NULL DEFAULT 'fixed'");
  const addedRateCurrency = await ensureColumn(client, "rate_card_items", "currency", "TEXT NOT NULL DEFAULT 'INR'");

  await ensureColumn(client, "brands", "creator_id", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "threads", "creator_id", "INTEGER NOT NULL DEFAULT 1");
  const addedBrandId = await ensureColumn(client, "threads", "brand_id", "TEXT");
  await ensureColumn(client, "threads", "collaboration_type", "TEXT");
  await ensureColumn(client, "threads", "campaign_objective", "TEXT");
  await ensureColumn(client, "threads", "delivery_status", "TEXT NOT NULL DEFAULT 'not_started'");
  await ensureColumn(client, "threads", "payment_status", "TEXT NOT NULL DEFAULT 'not_invoiced'");
  await ensureColumn(client, "threads", "floor_total", "INTEGER");
  const addedThreadCurrency = await ensureColumn(client, "threads", "currency", "TEXT NOT NULL DEFAULT 'INR'");
  await ensureColumn(client, "threads", "usage_start_date", "TEXT");
  await ensureColumn(client, "threads", "usage_end_date", "TEXT");
  await ensureColumn(client, "threads", "exclusivity_category", "TEXT");
  await ensureColumn(client, "threads", "exclusivity_end_date", "TEXT");
  await ensureColumn(client, "threads", "payment_terms", "TEXT");
  await ensureColumn(client, "threads", "missing_requirements_json", "TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(client, "threads", "suitability_json", "TEXT");
  await ensureColumn(client, "threads", "pricing_snapshot_json", "TEXT");
  await ensureColumn(client, "threads", "deal_revision", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "threads", "ai_paused", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(client, "threads", "archived", "INTEGER NOT NULL DEFAULT 0");
  const addedIsDemo = await ensureColumn(client, "threads", "is_demo", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(client, "threads", "last_brand_message_at", "TEXT");

  await ensureColumn(client, "deal_tasks", "creator_id", "INTEGER NOT NULL DEFAULT 1");
  await ensureColumn(client, "deal_tasks", "is_contractual", "INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(client, "payments", "creator_id", "INTEGER NOT NULL DEFAULT 1");

  // Normalize legacy approval statuses safely
  await client.run(
    "UPDATE approvals SET status = 'pending_approval' WHERE status = 'pending'"
  );
  await client.run(
    "UPDATE approvals SET status = 'superseded' WHERE status = 'invalidated'"
  );

  // Relax legacy single-creator constraints on existing Postgres or SQLite databases
  if (client.dialect === "postgres") {
    await client.exec(`
      ALTER TABLE creator_accounts DROP CONSTRAINT IF EXISTS creator_accounts_id_check;
      ALTER TABLE creator_profile DROP CONSTRAINT IF EXISTS creator_profile_id_check;
      ALTER TABLE rate_card_items DROP CONSTRAINT IF EXISTS rate_card_items_code_key;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_rate_card_creator_code ON rate_card_items(creator_id, code);
    `);
  } else {
    const acctSqlRow = await client.get(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='creator_accounts'"
    );
    if (String(acctSqlRow?.sql ?? "").includes("CHECK (id = 1)")) {
      await client.exec(`
        CREATE TABLE creator_accounts_v2 (
          id INTEGER PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          session_version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        INSERT INTO creator_accounts_v2 (id, email, password_hash, session_version, created_at, updated_at)
        SELECT id, email, password_hash, session_version, created_at, updated_at FROM creator_accounts;
        DROP TABLE creator_accounts;
        ALTER TABLE creator_accounts_v2 RENAME TO creator_accounts;
      `);
    }
    const profSqlRow = await client.get(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='creator_profile'"
    );
    if (String(profSqlRow?.sql ?? "").includes("CHECK (id = 1)")) {
      const profCols = await client.all("PRAGMA table_info(creator_profile)");
      const colNames = profCols.map((c) => String(c.name)).join(", ");
      await client.exec(`
        CREATE TABLE creator_profile_v2 (
          id INTEGER PRIMARY KEY,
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
          negotiation_style TEXT NOT NULL DEFAULT '',
          payment_terms TEXT NOT NULL,
          preferred_categories TEXT NOT NULL DEFAULT '[]',
          disallowed_categories TEXT NOT NULL,
          custom_prompt TEXT NOT NULL DEFAULT '',
          automation_mode TEXT NOT NULL DEFAULT 'safe_auto',
          global_ai_paused INTEGER NOT NULL DEFAULT 0,
          onboarding_completed INTEGER NOT NULL DEFAULT 1,
          auto_reply_initial_qualification INTEGER NOT NULL DEFAULT 1,
          auto_reply_non_deals INTEGER NOT NULL DEFAULT 0,
          accept_gifted_collabs INTEGER NOT NULL DEFAULT 0,
          barter_min_value INTEGER NOT NULL DEFAULT 10000,
          share_pricing_in_telegram INTEGER NOT NULL DEFAULT 1,
          digest_enabled INTEGER NOT NULL DEFAULT 1,
          quiet_hours_start TEXT NOT NULL DEFAULT '22:00',
          quiet_hours_end TEXT NOT NULL DEFAULT '08:00',
          quiet_hours_enabled INTEGER NOT NULL DEFAULT 0,
          availability_json TEXT NOT NULL DEFAULT '{"workingDays":[1,2,3,4,5],"maxActiveCollabs":4,"bufferDays":2,"unavailableDates":[]}',
          rate_card_version INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );
        INSERT INTO creator_profile_v2 (${colNames}) SELECT ${colNames} FROM creator_profile;
        DROP TABLE creator_profile;
        ALTER TABLE creator_profile_v2 RENAME TO creator_profile;
      `);
    }
    const rcSqlRow = await client.get(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='rate_card_items'"
    );
    if (String(rcSqlRow?.sql ?? "").includes("code TEXT NOT NULL UNIQUE")) {
      await client.exec(`
        CREATE TABLE rate_card_items_v2 (
          id TEXT PRIMARY KEY,
          creator_id INTEGER NOT NULL DEFAULT 1,
          name TEXT NOT NULL,
          code TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'deliverable',
          pricing_type TEXT NOT NULL DEFAULT 'fixed',
          target_price INTEGER NOT NULL,
          floor_price INTEGER NOT NULL,
          currency TEXT NOT NULL DEFAULT 'INR',
          unit TEXT NOT NULL,
          description TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          UNIQUE (creator_id, code)
        );
        INSERT INTO rate_card_items_v2 (id, creator_id, name, code, kind, pricing_type, target_price, floor_price, currency, unit, description, enabled)
        SELECT id, creator_id, name, code, kind, pricing_type, target_price, floor_price, currency, unit, description, enabled FROM rate_card_items;
        DROP TABLE rate_card_items;
        ALTER TABLE rate_card_items_v2 RENAME TO rate_card_items;
      `);
    }
    await client.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_rate_card_creator_code ON rate_card_items(creator_id, code)"
    );
  }

  const profileCurrencyRow = await client.get(
    "SELECT currency FROM creator_profile WHERE id = 1"
  );
  const profileCurrency = profileCurrencyRow?.currency
    ? String(profileCurrencyRow.currency)
    : null;
  if (profileCurrency) {
    if (addedRateCurrency) {
      await client.run("UPDATE rate_card_items SET currency = ?", [profileCurrency]);
    }
    if (addedThreadCurrency) {
      await client.run("UPDATE threads SET currency = ?", [profileCurrency]);
    }
  }

  await client.run(
    "UPDATE threads SET floor_total = ROUND(quoted_total * 0.72) WHERE floor_total IS NULL AND quoted_total IS NOT NULL"
  );

  if (addedIsDemo) {
    await client.run(
      "UPDATE threads SET is_demo = 1 WHERE source = 'simulator' AND sender_handle IN ('@luminadesk.co', '@luminadesk.in', '@velvetbrew.matcha', '@aeropulse.audio', '@nordickey.tech')"
    );
  }

  const brandCntRow = await client.get("SELECT COUNT(*) as cnt FROM brands");
  if (addedBrandId || Number(brandCntRow?.cnt ?? 0) === 0) {
    const unlinked = await client.all(
      "SELECT id, sender_handle, sender_name, brand_name, contact_email FROM threads WHERE brand_id IS NULL AND intent NOT IN ('fan_dm', 'spam')"
    );
    for (const t of unlinked) {
      const name = String(t.brand_name || t.sender_name || t.sender_handle);
      const handle = String(t.sender_handle);
      const existingBrand = await client.get(
        "SELECT id FROM brands WHERE LOWER(handle) = ? OR LOWER(name) = ? LIMIT 1",
        [handle.toLowerCase(), name.toLowerCase()]
      );
      const bId = existingBrand?.id
        ? String(existingBrand.id)
        : `brd_${crypto.randomUUID().slice(0, 10)}`;
      if (!existingBrand) {
        const ts = new Date().toISOString();
        await client.run(
          `INSERT INTO brands (id, name, handle, contact_name, contact_email, category, communication_preferences, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`,
          [
            bId,
            name,
            handle,
            String(t.sender_name || ""),
            t.contact_email ? String(t.contact_email) : null,
            ts,
            ts,
          ]
        );
      }
      await client.run("UPDATE threads SET brand_id = ? WHERE id = ?", [
        bId,
        String(t.id),
      ]);
    }
  }

  await seedIfEmpty(client);
}

async function getReadyClient(): Promise<DbClient> {
  return getDbClient(initSchemaAndSeed);
}

function isoDateOffset(daysFromToday: number): string {
  const d = new Date(Date.now() + daysFromToday * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

const DEFAULT_RATE_CARD_TEMPLATES: Omit<RateCardItem, "creatorId">[] = [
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

async function seedStarterRateCardForCreator(
  tx: DbTx,
  creatorId: number,
  currency = "INR"
): Promise<void> {
  const normalizedCurrency = currency.trim().toUpperCase() || "INR";
  for (const item of DEFAULT_RATE_CARD_TEMPLATES) {
    const id = creatorId === 1 ? item.id : `rc_${creatorId}_${item.code.toLowerCase()}`;
    await tx.run(
      `INSERT INTO rate_card_items (id, creator_id, name, code, kind, pricing_type, target_price, floor_price, currency, unit, description, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [
        id,
        creatorId,
        item.name,
        item.code,
        item.kind,
        item.pricingType,
        item.targetPrice,
        item.floorPrice,
        normalizedCurrency,
        item.unit,
        item.description,
        item.enabled ? 1 : 0,
      ]
    );
  }
}

async function seedIfEmpty(client: DbClient): Promise<void> {
  const now = new Date().toISOString();

  const acctRow = await client.get("SELECT COUNT(*) as cnt FROM creator_accounts");
  if (Number(acctRow?.cnt ?? 0) === 0) {
    const initialEmail =
      process.env.CREATORKIT_INITIAL_EMAIL?.trim() || "ananya@creatorkit.local";
    const initialPassword =
      process.env.CREATORKIT_INITIAL_PASSWORD?.trim() || "creatorkit-demo";
    await client.run(
      `INSERT INTO creator_accounts (id, email, password_hash, created_at, updated_at)
       VALUES (1, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [initialEmail, hashPassword(initialPassword), now, now]
    );
  }

  const profileRow = await client.get("SELECT COUNT(*) as cnt FROM creator_profile");
  if (Number(profileRow?.cnt ?? 0) === 0) {
    await client.run(
      `INSERT INTO creator_profile (
        id, handle, display_name, email, niche, followers, avg_reel_views, engagement_rate,
        currency, timezone, preferred_language, formality, greeting_style, voice_tone,
        negotiation_style, payment_terms, preferred_categories, disallowed_categories,
        custom_prompt, auto_reply_initial_qualification, auto_reply_non_deals,
        accept_gifted_collabs, barter_min_value, share_pricing_in_telegram,
        rate_card_version, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING`,
      [
        1,
        "@ananya.creates",
        "Ananya Rao",
        process.env.CREATORKIT_INITIAL_EMAIL?.trim() || "ananya@creatorkit.local",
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
        0,
        0,
        10000,
        1,
        1,
        now,
      ]
    );
  }

  const rateRow = await client.get("SELECT COUNT(*) as cnt FROM rate_card_items");
  if (Number(rateRow?.cnt ?? 0) === 0) {
    await seedStarterRateCardForCreator(client, 1, "INR");
  }

  const threadRow = await client.get("SELECT COUNT(*) as cnt FROM threads");
  if (Number(threadRow?.cnt ?? 0) === 0) {
    await seedSampleWorkspace(client);
  }
}

async function seedSampleWorkspace(
  tx: DbTx,
  creatorId = 1,
  idPrefix = ""
): Promise<void> {
  const now = new Date().toISOString();
  const p = (id: string) => `${idPrefix}${id}`;

  const sampleBrands = [
    [p("brd_lumina"), "Lumina Desk", "@luminadesk.in", "Elena Kapoor", "elena@luminadesk.in", "Workspace Accessories", "Prefers concise email briefs after DM alignment", "Responsive team; interested in Q1 desk setup launches.", minutesAgo(200), minutesAgo(15)],
    [p("brd_aeropulse"), "AeroPulse Audio", "@aeropulse.audio", "Marcus Nair", null, "Consumer Tech", "DM first, email for brief", "Inbound inquiry for Studio ANC earbuds.", minutesAgo(60), minutesAgo(45)],
    [p("brd_velvet"), "Velvet Brew Matcha", "@velvetbrew.matcha", "Riya", null, "Food & Beverage", null, "Reached out with a gifted-only proposal.", minutesAgo(300), minutesAgo(240)],
    [p("brd_nordic"), "NordicKey", "@nordickey.tech", "Soren Mehta", "partnerships@nordickey.io", "Mechanical Keyboards", "Fast contract turnaround; 50% advance paid promptly", "Repeat sponsor — reliable payment and clear creative brief.", minutesAgo(2000), minutesAgo(600)],
  ];
  for (const b of sampleBrands) {
    await tx.run(
      `INSERT INTO brands (id, creator_id, name, handle, contact_name, contact_email, category, communication_preferences, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [b[0], creatorId, b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9]]
    );
  }

  const insertThreadSql = `
    INSERT INTO threads (
      id, creator_id, brand_id, ig_sender_id, sender_handle, sender_name, brand_name, contact_email,
      collaboration_type, campaign_objective, intent, stage, delivery_status, payment_status,
      deliverables_json, proposed_budget, quoted_total, floor_total, agreed_total, currency,
      usage_rights_requested, exclusivity_requested, timeline, payment_terms, missing_requirements_json,
      deal_revision, requires_approval, ai_paused, archived, is_demo, last_brand_message_at,
      last_message_preview, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, 1, ?, 0, 0, 1, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO NOTHING`;

  const insertMsgSql = `
    INSERT INTO messages (
      id, thread_id, sender, body, status, strategy_notes, approval_reason,
      confidence, delivery_channel, external_message_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`;

  const insertApprovalSql = `
    INSERT INTO approvals (
      id, token, creator_id, thread_id, message_id, message_hash, deal_revision,
      brand_offer_version, rate_card_version, proposed_budget, quoted_total, commercial_terms_json,
      status, expires_at, consumed_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, ?, ?, ?, 'pending_approval', ?, NULL, ?, ?) ON CONFLICT (id) DO NOTHING`;

  const insertActivitySql = `
    INSERT INTO activity_events (id, thread_id, actor, summary, created_at)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`;

  const t1 = p("thr_lumina_desk");
  const m1Draft =
    "Thank you for sharing the details, Elena! For 1 Instagram Reel, 1 Story Set, and 30-day partnership ad whitelisting, my standard package rate is ₹46,000. Given the strong product fit with my workspace audience, I could offer ₹39,500 for the full bundle — or ₹28,000 if we keep it organic without paid ad whitelisting. Let me know which option works best for your upcoming launch.";
  await tx.run(insertThreadSql, [
    t1, creatorId, p("brd_lumina"), p("ig_brand_lumina_01"), "@luminadesk.in", "Elena Kapoor", "Lumina Desk",
    "elena@luminadesk.in", "Sponsored Product Launch", "MagCharge Desk Mat awareness & clicks",
    "negotiation", "negotiating", "not_started", "not_invoiced",
    JSON.stringify(["Instagram Reel", "Instagram Story Set", "Whitelisting / Partnership Ads (30d)"]),
    22000, 46000, 33000, null, "30 days partnership ad whitelisting", null, isoDateOffset(18),
    "50% advance on signing, 50% within 15 days of going live.", JSON.stringify([]),
    1, minutesAgo(10),
    "We can stretch our budget to ₹22,000 total if we include 30-day ad whitelisting.",
    "simulator", minutesAgo(140), minutesAgo(8),
  ]);
  await tx.run(insertMsgSql, [p("msg_t1_1"), t1, "brand", "Hi Ananya! Love your desk setup videos. We are launching our Lumina MagCharge Desk Mat next month and would love to partner on 1 Reel + Stories.", "received", null, null, null, "simulator", null, minutesAgo(140)]);
  await tx.run(insertMsgSql, [p("msg_t1_2"), t1, "ai_auto", "Hi Elena! Thank you for reaching out — the MagCharge Desk Mat looks great. Could you share your target launch timeline, whether you need paid ad or whitelisting rights, and the campaign budget allocated?", "sent", "Initial qualification reply sent automatically because no pricing or rights commitments were made.", null, 0.95, "simulator", p("sim_auto_102"), minutesAgo(138)]);
  await tx.run(insertMsgSql, [p("msg_t1_3"), t1, "brand", "Launch is coming up soon. We can stretch our budget to ₹22,000 total if we include 30-day ad whitelisting. Let us know if that works! (elena@luminadesk.in)", "received", null, null, null, "simulator", null, minutesAgo(10)]);
  await tx.run(insertMsgSql, [p("msg_t1_4"), t1, "ai_approved", m1Draft, "pending_approval", "Offer (₹22,000) is below your minimum (₹33,000) and includes 30-day paid whitelisting. Target package is ₹46,000. Recommending a ₹39,500 counter or a ₹28,000 organic-only option.", "Offer is below private minimum and includes paid whitelisting rights.", 0.93, "simulator", null, minutesAgo(8)]);
  await tx.run(insertApprovalSql, [
    p("apr_t1_1"),
    crypto.randomBytes(12).toString("hex"),
    creatorId,
    t1,
    p("msg_t1_4"),
    crypto.createHash("sha256").update(m1Draft).digest("hex"),
    22000,
    46000,
    JSON.stringify({
      deliverables: ["Instagram Reel", "Instagram Story Set", "Whitelisting / Partnership Ads (30d)"],
      usageRightsRequested: "30 days partnership ad whitelisting",
      paymentTerms: "50% advance on signing, 50% within 15 days of going live.",
    }),
    new Date(Date.now() + 72 * 3_600_000).toISOString(),
    minutesAgo(8),
    minutesAgo(8),
  ]);
  await tx.run(insertActivitySql, [p("act_t1_1"), t1, "brand", "Inbound collaboration inquiry received", minutesAgo(140)]);
  await tx.run(insertActivitySql, [p("act_t1_2"), t1, "assistant", "Sent automatic qualification questions", minutesAgo(138)]);
  await tx.run(insertActivitySql, [p("act_t1_3"), t1, "brand", "Brand proposed ₹22,000 including 30-day whitelisting", minutesAgo(10)]);
  await tx.run(insertActivitySql, [p("act_t1_4"), t1, "assistant", "Prepared counter-offer draft awaiting creator approval", minutesAgo(8)]);

  const t2 = p("thr_aeropulse");
  await tx.run(insertThreadSql, [
    t2, creatorId, p("brd_aeropulse"), p("ig_brand_aeropulse_02"), "@aeropulse.audio", "Marcus Nair", "AeroPulse Audio",
    null, "Paid Reel Collaboration", "Studio ANC earbuds launch", "brand_deal", "qualifying",
    "not_started", "not_invoiced", JSON.stringify(["Instagram Reel"]),
    null, null, null, null, null, null, null, null,
    JSON.stringify(["Campaign budget", "Posting timeline", "Usage rights"]),
    0, minutesAgo(45),
    "Hey! Are you open to a paid Reel collaboration for our new Studio ANC earbuds?",
    "simulator", minutesAgo(45), minutesAgo(43),
  ]);
  await tx.run(insertMsgSql, [p("msg_t2_1"), t2, "brand", "Hey Ananya! Are you open to a paid Reel collaboration for our new Studio ANC earbuds?", "received", null, null, null, "simulator", null, minutesAgo(45)]);
  await tx.run(insertMsgSql, [p("msg_t2_2"), t2, "ai_auto", "Hi Marcus! Yes, I am open to paid collaborations that fit my tech and productivity audience. Could you share your target posting window, whether you will need paid usage or exclusivity rights, and your budget range?", "sent", "Auto-qualified inbound paid Reel inquiry without quoting rates.", null, 0.96, "simulator", p("sim_auto_202"), minutesAgo(43)]);
  await tx.run(insertActivitySql, [p("act_t2_1"), t2, "brand", "Inbound paid Reel inquiry received", minutesAgo(45)]);
  await tx.run(insertActivitySql, [p("act_t2_2"), t2, "assistant", "Requested budget, timeline, and usage requirements", minutesAgo(43)]);

  const t3 = p("thr_velvet_brew");
  const m3Draft =
    "Thank you so much for reaching out! Your ceremonial matcha kit looks lovely. I keep gifted collaborations very selective, so for a dedicated Reel + Story Set it would be a paid partnership starting around ₹34,000. Let me know if your team has creator budget available.";
  await tx.run(insertThreadSql, [
    t3, creatorId, p("brd_velvet"), p("ig_brand_velvet_03"), "@velvetbrew.matcha", "Riya (Velvet Brew)", "Velvet Brew Matcha",
    null, "Gifted / Barter Inquiry", null, "collab_gifted", "quoted", "not_started", "not_invoiced",
    JSON.stringify(["Instagram Reel", "Instagram Story Set"]), 0, 34000, 24500, null,
    null, null, null, null, JSON.stringify(["Paid budget confirmation"]),
    1, minutesAgo(240),
    "We would love to gift you our ₹2,800 matcha starter kit in exchange for 1 Reel + 3 Stories!",
    "simulator", minutesAgo(240), minutesAgo(238),
  ]);
  await tx.run(insertMsgSql, [p("msg_t3_1"), t3, "brand", "Hey! We would love to gift you our ₹2,800 matcha starter kit in exchange for 1 Reel + 3 Stories!", "received", null, null, null, "simulator", null, minutesAgo(240)]);
  await tx.run(insertMsgSql, [p("msg_t3_2"), t3, "ai_approved", m3Draft, "pending_approval", "Barter offer is below your private gifted threshold (kept confidential from brand reply). Prepared polite paid-partnership counter at ₹34,000.", "Gifted/barter inquiry requires creator approval before pitching rates.", 0.92, "simulator", null, minutesAgo(238)]);
  await tx.run(insertApprovalSql, [
    p("apr_t3_1"),
    crypto.randomBytes(12).toString("hex"),
    creatorId,
    t3,
    p("msg_t3_2"),
    crypto.createHash("sha256").update(m3Draft).digest("hex"),
    0,
    34000,
    JSON.stringify({
      deliverables: ["Instagram Reel", "Instagram Story Set"],
      usageRightsRequested: null,
      paymentTerms: null,
    }),
    new Date(Date.now() + 72 * 3_600_000).toISOString(),
    minutesAgo(238),
    minutesAgo(238),
  ]);

  const t4 = p("thr_nordic_key");
  await tx.run(insertThreadSql, [
    t4, creatorId, p("brd_nordic"), p("ig_brand_nordic_04"), "@nordickey.tech", "Soren Mehta", "NordicKey",
    "partnerships@nordickey.io", "Sponsored Launch Integration", "Mechanical Keyboard Launch",
    "negotiation", "agreed", "in_progress", "partially_paid",
    JSON.stringify(["Instagram Reel", "Instagram Story Set", "Category Exclusivity (30d)"]),
    38000, 44000, 31500, 38000, "Organic only", "30-day mechanical keyboard exclusivity",
    isoDateOffset(7), "50% advance on signing, 50% within 15 days of going live.",
    JSON.stringify([]), 0, minutesAgo(620),
    "Deal confirmed! 50% deposit paid and sample delivered.",
    "simulator", minutesAgo(1440), minutesAgo(600),
  ]);
  await tx.run(insertMsgSql, [p("msg_t4_1"), t4, "brand", "We are aligned on ₹38,000 for 1 Reel + Story set with organic-only rights and 30-day keyboard exclusivity. Sending the agreement and 50% deposit today!", "received", null, null, null, "simulator", null, minutesAgo(620)]);
  await tx.run(insertMsgSql, [p("msg_t4_2"), t4, "ai_approved", "Great, Soren! Confirmed at ₹38,000 for the Reel + Story Set with organic-only rights and 30-day keyboard exclusivity. Please send the agreement to my email and I will review right away.", "sent", "Creator approved final confirmation message.", null, 0.98, "simulator", p("sim_app_402"), minutesAgo(600)]);
  await tx.run(insertActivitySql, [p("act_t4_1"), t4, "creator", "Creator confirmed collaboration agreement at ₹38,000", minutesAgo(600)]);

  const insertPaymentSql = `
    INSERT INTO payments (
      id, creator_id, thread_id, brand_name, kind, amount, currency, invoice_reference,
      due_date, paid_at, status, verification_source, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, 'creator_marked', ?, ?, ?)
    ON CONFLICT (id) DO NOTHING`;
  await tx.run(insertPaymentSql, [p("pay_nk_1"), creatorId, t4, "NordicKey", "deposit", 19000, p("INV-2026-014A"), isoDateOffset(-2), isoDateOffset(-2), "paid", "50% signing advance received via bank transfer", now, now]);
  await tx.run(insertPaymentSql, [p("pay_nk_2"), creatorId, t4, "NordicKey", "final", 19000, p("INV-2026-014B"), isoDateOffset(14), null, "pending", "Remaining 50% due within 15 days of post going live", now, now]);

  const sampleTasks: Array<[string, string, string, string, DealTaskCategory, string | null, number, number, string | null]> = [
    [p("tsk_nk_1"), t4, "NordicKey", "Contract confirmed and signed", "contract", isoDateOffset(-3), 1, 1, "Signed agreement stored"],
    [p("tsk_nk_2"), t4, "NordicKey", "50% advance deposit received", "payment", isoDateOffset(-2), 1, 1, "₹19,000 confirmed"],
    [p("tsk_nk_3"), t4, "NordicKey", "Product sample & creative brief received", "brief", isoDateOffset(-1), 0, 1, "Mechanical keyboard sample delivered"],
    [p("tsk_nk_4"), t4, "NordicKey", "Submit draft Reel & Story frames for brand review", "draft_due", isoDateOffset(2), 1, 0, "Send preview link to partnerships@nordickey.io"],
    [p("tsk_nk_5"), t4, "NordicKey", "Go-Live: Publish Instagram Reel & Story Set", "post_live", isoDateOffset(7), 1, 0, "Organic rights only; include tracked link sticker"],
    [p("tsk_nk_6"), t4, "NordicKey", "Confirm final 50% balance payment", "payment", isoDateOffset(14), 1, 0, "INV-2026-014B"],
    [p("tsk_nk_7"), t4, "NordicKey", "30-day mechanical keyboard exclusivity ends", "rights_end", isoDateOffset(37), 1, 0, "Eligible for competing keyboard sponsors afterward"],
  ];
  for (const t of sampleTasks) {
    await tx.run(
      `INSERT INTO deal_tasks (id, creator_id, thread_id, brand_name, title, category, due_date, is_contractual, completed, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [t[0], creatorId, t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8], now, now]
    );
  }
}

// --- Mappers ---

const DEFAULT_AVAILABILITY: CreatorAvailability = {
  workingDays: [1, 2, 3, 4, 5],
  maxActiveCollabs: 4,
  bufferDays: 2,
  unavailableDates: [],
};

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapProfile(row: Record<string, unknown>): CreatorProfile {
  const modeRaw = String(row.automation_mode || "");
  const automationMode: AutomationMode =
    modeRaw === "manual" || modeRaw === "draft_only" || modeRaw === "safe_auto"
      ? modeRaw
      : row.auto_reply_initial_qualification
      ? "safe_auto"
      : "draft_only";
  const parsedAvail = safeParseJson<Partial<CreatorAvailability>>(row.availability_json, {});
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
    preferredCategories: safeParseJson<string[]>(row.preferred_categories, []),
    disallowedCategories: safeParseJson<string[]>(row.disallowed_categories, []),
    customPrompt: String(row.custom_prompt || ""),
    automationMode,
    globalAiPaused: Boolean(row.global_ai_paused ?? 0),
    onboardingCompleted: Boolean(row.onboarding_completed ?? 1),
    autoReplyInitialQualification: Boolean(row.auto_reply_initial_qualification),
    autoReplyNonDeals: Boolean(row.auto_reply_non_deals),
    acceptGiftedCollabs: Boolean(row.accept_gifted_collabs),
    barterMinValue: Number(row.barter_min_value),
    sharePricingInTelegram: Boolean(row.share_pricing_in_telegram ?? 1),
    telegramChatId: row.telegram_chat_id ? String(row.telegram_chat_id) : null,
    digestEnabled: Boolean(row.digest_enabled ?? 1),
    quietHoursStart: String(row.quiet_hours_start || "22:00"),
    quietHoursEnd: String(row.quiet_hours_end || "08:00"),
    quietHoursEnabled: Boolean(row.quiet_hours_enabled ?? 0),
    availability: {
      workingDays: Array.isArray(parsedAvail.workingDays) ? parsedAvail.workingDays : DEFAULT_AVAILABILITY.workingDays,
      maxActiveCollabs: typeof parsedAvail.maxActiveCollabs === "number" ? parsedAvail.maxActiveCollabs : DEFAULT_AVAILABILITY.maxActiveCollabs,
      bufferDays: typeof parsedAvail.bufferDays === "number" ? parsedAvail.bufferDays : DEFAULT_AVAILABILITY.bufferDays,
      unavailableDates: Array.isArray(parsedAvail.unavailableDates) ? parsedAvail.unavailableDates : DEFAULT_AVAILABILITY.unavailableDates,
    },
    rateCardVersion: Number(row.rate_card_version || 1),
    isDemoAccount: Boolean(row.is_demo_account ?? 0),
    updatedAt: String(row.updated_at),
  };
}

function mapRateItem(row: Record<string, unknown>): RateCardItem {
  return {
    id: String(row.id),
    creatorId: Number(row.creator_id || 1),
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
    deliverables: safeParseJson<string[]>(row.deliverables_json, []),
    proposedBudget: row.proposed_budget !== null && row.proposed_budget !== undefined ? Number(row.proposed_budget) : null,
    quotedTotal: row.quoted_total !== null && row.quoted_total !== undefined ? Number(row.quoted_total) : null,
    floorTotal: row.floor_total !== null && row.floor_total !== undefined ? Number(row.floor_total) : null,
    agreedTotal: row.agreed_total !== null && row.agreed_total !== undefined ? Number(row.agreed_total) : null,
    currency: String(row.currency || "INR"),
    usageRightsRequested: row.usage_rights_requested ? String(row.usage_rights_requested) : null,
    usageStartDate: row.usage_start_date ? String(row.usage_start_date) : null,
    usageEndDate: row.usage_end_date ? String(row.usage_end_date) : null,
    exclusivityRequested: row.exclusivity_requested ? String(row.exclusivity_requested) : null,
    exclusivityCategory: row.exclusivity_category ? String(row.exclusivity_category) : null,
    exclusivityEndDate: row.exclusivity_end_date ? String(row.exclusivity_end_date) : null,
    timeline: row.timeline ? String(row.timeline) : null,
    paymentTerms: row.payment_terms ? String(row.payment_terms) : null,
    missingRequirements: safeParseJson<string[]>(row.missing_requirements_json, []),
    suitability: safeParseJson<SuitabilityAssessment | null>(row.suitability_json, null),
    pricingSnapshot: safeParseJson<PricingBreakdown | null>(row.pricing_snapshot_json, null),
    dealRevision: Number(row.deal_revision || 1),
    requiresApproval: Boolean(row.requires_approval),
    aiPaused: Boolean(row.ai_paused),
    archived: Boolean(row.archived),
    isDemo: Boolean(row.is_demo ?? 0),
    lastBrandMessageAt: row.last_brand_message_at ? String(row.last_brand_message_at) : null,
    lastMessagePreview: String(row.last_message_preview || ""),
    source: (row.source === "instagram" ? "instagram" : "simulator") as "instagram" | "simulator",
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
    confidence: row.confidence !== null && row.confidence !== undefined ? Number(row.confidence) : null,
    deliveryChannel: (row.delivery_channel === "instagram" ? "instagram" : "simulator") as "instagram" | "simulator",
    externalMessageId: row.external_message_id ? String(row.external_message_id) : null,
    createdAt: String(row.created_at),
  };
}

function normalizeApprovalStatus(raw: unknown): ApprovalStatus {
  const s = String(raw || "pending_approval");
  if (s === "pending") return "pending_approval";
  if (s === "invalidated") return "superseded";
  return s as ApprovalStatus;
}

function mapApproval(row: Record<string, unknown>): ApprovalRecord {
  const terms = safeParseJson<{
    deliverables?: string[];
    usageRightsRequested?: string | null;
    paymentTerms?: string | null;
  }>(row.commercial_terms_json, {});
  return {
    id: String(row.id),
    token: String(row.token),
    creatorId: Number(row.creator_id || 1),
    threadId: String(row.thread_id),
    messageId: String(row.message_id),
    messageHash: String(row.message_hash),
    dealRevision: Number(row.deal_revision),
    brandOfferVersion: Number(row.brand_offer_version ?? row.deal_revision ?? 1),
    rateCardVersion: Number(row.rate_card_version),
    proposedBudget:
      row.proposed_budget !== null && row.proposed_budget !== undefined
        ? Number(row.proposed_budget)
        : null,
    quotedTotal:
      row.quoted_total !== null && row.quoted_total !== undefined
        ? Number(row.quoted_total)
        : null,
    deliverables: Array.isArray(terms.deliverables) ? terms.deliverables : undefined,
    usageRightsRequested: terms.usageRightsRequested ?? null,
    paymentTerms: terms.paymentTerms ?? null,
    pricingSnapshot: safeParseJson<PricingBreakdown | null>(
      row.pricing_snapshot_json,
      null
    ),
    status: normalizeApprovalStatus(row.status),
    expiresAt: String(row.expires_at),
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    consumedAt: row.consumed_at ? String(row.consumed_at) : null,
    createdAt: String(row.created_at),
    updatedAt: row.updated_at ? String(row.updated_at) : String(row.created_at),
  };
}

function mapDealTask(row: Record<string, unknown>): DealTask {
  return {
    id: String(row.id),
    creatorId: Number(row.creator_id || 1),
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
  const computedStatus = rawStatus === "pending" && dueDate && dueDate < today ? "overdue" : rawStatus;
  return {
    id: String(row.id),
    creatorId: Number(row.creator_id || 1),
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
    creatorId: Number(row.creator_id || 1),
    name: String(row.name),
    handle: String(row.handle),
    contactName: row.contact_name ? String(row.contact_name) : null,
    contactEmail: row.contact_email ? String(row.contact_email) : null,
    category: row.category ? String(row.category) : null,
    communicationPreferences: row.communication_preferences ? String(row.communication_preferences) : null,
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapOutboundDelivery(row: Record<string, unknown>): OutboundDeliveryRecord {
  return {
    id: String(row.id),
    creatorId: Number(row.creator_id || 1),
    threadId: String(row.thread_id),
    messageId: String(row.message_id),
    approvalId: row.approval_id ? String(row.approval_id) : null,
    channel: (row.channel === "instagram" ? "instagram" : "simulator") as "instagram" | "simulator",
    recipientId: String(row.recipient_id),
    body: String(row.body),
    status: String(row.status) as OutboundDeliveryStatus,
    externalMessageId: row.external_message_id ? String(row.external_message_id) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    idempotencyKey: String(row.idempotency_key),
    attempts: Number(row.attempts || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapNotification(row: Record<string, unknown>): NotificationItem {
  return {
    id: String(row.id),
    creatorId: Number(row.creator_id || 1),
    category: String(row.category) as NotificationCategory,
    title: String(row.title),
    body: String(row.body),
    threadId: row.thread_id ? String(row.thread_id) : null,
    dedupeKey: String(row.dedupe_key),
    read: Boolean(row.read),
    createdAt: String(row.created_at),
  };
}

function mapBackgroundJob(row: Record<string, unknown>): BackgroundJob {
  return {
    id: String(row.id),
    creatorId: Number(row.creator_id || 1),
    type: String(row.type) as BackgroundJobType,
    scheduledFor: String(row.scheduled_for),
    status: String(row.status) as BackgroundJob["status"],
    attempts: Number(row.attempts || 0),
    idempotencyKey: String(row.idempotency_key),
    lastError: row.last_error ? String(row.last_error) : null,
    payloadJson: String(row.payload_json || "{}"),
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

export async function getCreatorAccountByEmail(email: string): Promise<{
  id: number;
  email: string;
  passwordHash: string;
  sessionVersion: number;
} | null> {
  const db = await getReadyClient();
  const row = await db.get(
    "SELECT * FROM creator_accounts WHERE LOWER(email) = LOWER(?) LIMIT 1",
    [email.trim()]
  );
  if (!row) return null;
  return {
    id: Number(row.id),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    sessionVersion: Number(row.session_version || 1),
  };
}

export async function createCreatorAccount(input: {
  email: string;
  password: string;
  displayName: string;
  handle: string;
  niche?: string;
  currency?: string;
}): Promise<{
  account: {
    id: number;
    email: string;
    passwordHash: string;
    sessionVersion: number;
  };
  profile: CreatorProfile;
}> {
  const db = await getReadyClient();
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = input.displayName.trim();
  const rawHandle = input.handle.trim().replace(/\s+/g, "");
  const cleanHandle = rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`;
  const currency = (input.currency || "INR").trim().toUpperCase();
  const niche = input.niche?.trim() || "Content Creation & Brand Partnerships";
  const now = new Date().toISOString();
  const pwHash = hashPassword(input.password);

  const createdId = await db.transaction(async (tx) => {
    const existing = await tx.get(
      "SELECT id FROM creator_accounts WHERE LOWER(email) = LOWER(?) LIMIT 1",
      [cleanEmail]
    );
    if (existing) {
      throw new Error("An account with this email already exists.");
    }

    const maxRow = await tx.get(
      "SELECT COALESCE(MAX(id), 0) as max_id FROM creator_accounts"
    );
    const nextId = Number(maxRow?.max_id ?? 0) + 1;

    await tx.run(
      `INSERT INTO creator_accounts (id, email, password_hash, session_version, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?)`,
      [nextId, cleanEmail, pwHash, now, now]
    );

    await tx.run(
      `INSERT INTO creator_profile (
        id, handle, display_name, email, niche, followers, avg_reel_views, engagement_rate,
        currency, timezone, preferred_language, formality, greeting_style, voice_tone,
        negotiation_style, payment_terms, preferred_categories, disallowed_categories,
        custom_prompt, onboarding_completed, auto_reply_initial_qualification,
        auto_reply_non_deals, accept_gifted_collabs, barter_min_value,
        share_pricing_in_telegram, rate_card_version, updated_at
      ) VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?, 'English', 'balanced', ?, ?, ?, ?, '[]', '[]', '', 0, 1, 0, 0, 10000, 1, 1, ?)`,
      [
        nextId,
        cleanHandle,
        cleanName,
        cleanEmail,
        niche,
        currency,
        currency === "USD" ? "America/New_York" : "Asia/Kolkata",
        "Warm, respectful, and direct",
        "Warm, concise, confident creator voice. Friendly and professional.",
        "Anchor to target rate first, explain audience value, offer scope adjustments before discounting.",
        "50% advance on signing, 50% within 15 days of going live.",
        now,
      ]
    );

    await seedStarterRateCardForCreator(tx, nextId, currency);
    return nextId;
  });

  return {
    account: await getCreatorAccount(createdId),
    profile: await getCreatorProfile(createdId),
  };
}

export async function getCreatorAccount(creatorId = 1): Promise<{
  id: number;
  email: string;
  passwordHash: string;
  sessionVersion: number;
  isDemoAccount?: boolean;
}> {
  const db = await getReadyClient();
  const row = (await db.get("SELECT * FROM creator_accounts WHERE id = ?", [
    creatorId,
  ])) as Record<string, unknown>;
  return {
    id: Number(row.id),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    sessionVersion: Number(row.session_version || 1),
    isDemoAccount: Boolean(row.is_demo_account ?? 0),
  };
}

export async function getCreatorProfileByHandle(
  handle: string
): Promise<CreatorProfile | null> {
  const db = await getReadyClient();
  const normalized = handle.trim().startsWith("@")
    ? handle.trim().toLowerCase()
    : `@${handle.trim().toLowerCase()}`;
  const row = await db.get(
    "SELECT * FROM creator_profile WHERE LOWER(handle) = ? AND is_demo_account = 0 LIMIT 1",
    [normalized]
  );
  return row ? mapProfile(row) : null;
}

export async function createIsolatedDemoWorkspace(): Promise<{
  account: {
    id: number;
    email: string;
    passwordHash: string;
    sessionVersion: number;
    isDemoAccount: boolean;
  };
  profile: CreatorProfile;
}> {
  const db = await getReadyClient();
  const now = new Date().toISOString();
  const randomPassword = hashPassword(crypto.randomBytes(16).toString("hex"));

  const demoId = await db.transaction(async (tx) => {
    const maxRow = await tx.get(
      "SELECT COALESCE(MAX(id), 1) as max_id FROM creator_accounts"
    );
    const nextId = Number(maxRow?.max_id ?? 1) + 1;
    const demoEmail = `demo.${nextId}.${crypto.randomBytes(3).toString("hex")}@sandbox.creatorkit.local`;

    await tx.run(
      `INSERT INTO creator_accounts (id, email, password_hash, session_version, is_demo_account, created_at, updated_at)
       VALUES (?, ?, ?, 1, 1, ?, ?)`,
      [nextId, demoEmail, randomPassword, now, now]
    );

    await tx.run(
      `INSERT INTO creator_profile (
        id, handle, display_name, email, niche, followers, avg_reel_views, engagement_rate,
        currency, timezone, preferred_language, formality, greeting_style, voice_tone,
        negotiation_style, payment_terms, preferred_categories, disallowed_categories,
        custom_prompt, onboarding_completed, auto_reply_initial_qualification,
        auto_reply_non_deals, accept_gifted_collabs, barter_min_value,
        share_pricing_in_telegram, rate_card_version, is_demo_account, updated_at
      ) VALUES (?, ?, ?, ?, ?, 148000, 54000, 4.8, 'INR', 'Asia/Kolkata', 'English', 'balanced', ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, 0, 10000, 0, 1, 1, ?)`,
      [
        nextId,
        "@ananya.demo",
        "Ananya Rao (Demo)",
        demoEmail,
        "Tech, Productivity & Everyday Lifestyle",
        "Warm, respectful, and direct",
        "Warm, concise, confident creator voice. Friendly and professional.",
        "Anchor to target rate first, explain audience value, offer scope adjustments before discounting.",
        "50% advance on signing, 50% within 15 days of going live.",
        JSON.stringify(["Consumer Tech", "Workspace", "Skincare", "Productivity SaaS"]),
        JSON.stringify(["Crypto / Gambling", "Unverified Supplements", "Real-money Gaming"]),
        "Keep replies concise for Instagram DMs (2-4 sentences). Always clarify usage rights and timeline before committing.",
        now,
      ]
    );

    await seedStarterRateCardForCreator(tx, nextId, "INR");
    await seedSampleWorkspace(tx, nextId, `demo_${nextId}_`);
    return nextId;
  });

  const acct = await getCreatorAccount(demoId);
  return {
    account: { ...acct, isDemoAccount: true },
    profile: await getCreatorProfile(demoId),
  };
}

export async function resetDemoWorkspace(creatorId: number): Promise<void> {
  const db = await getReadyClient();
  const profile = await getCreatorProfile(creatorId);
  if (!profile.isDemoAccount) {
    throw new Error("Only isolated demonstration workspaces can be reset.");
  }

  await db.transaction(async (tx) => {
    await tx.run("DELETE FROM deal_tasks WHERE creator_id = ?", [creatorId]);
    await tx.run("DELETE FROM payments WHERE creator_id = ?", [creatorId]);
    await tx.run("DELETE FROM outbound_deliveries WHERE creator_id = ?", [creatorId]);
    await tx.run("DELETE FROM approvals WHERE creator_id = ?", [creatorId]);
    await tx.run("DELETE FROM notifications WHERE creator_id = ?", [creatorId]);
    await tx.run("DELETE FROM background_jobs WHERE creator_id = ?", [creatorId]);
    await tx.run("DELETE FROM audit_logs WHERE creator_id = ?", [creatorId]);
    await tx.run("DELETE FROM threads WHERE creator_id = ?", [creatorId]);
    await tx.run("DELETE FROM brands WHERE creator_id = ?", [creatorId]);
    await seedSampleWorkspace(tx, creatorId, `demo_${creatorId}_${Date.now().toString(36)}_`);
  });
}

export async function getCreatorSessionVersion(creatorId = 1): Promise<number | null> {
  const db = await getReadyClient();
  const row = await db.get(
    "SELECT session_version FROM creator_accounts WHERE id = ?",
    [creatorId]
  );
  return row ? Number(row.session_version || 1) : null;
}

export async function revokeCreatorSessions(creatorId = 1): Promise<number> {
  const db = await getReadyClient();
  const now = new Date().toISOString();
  await db.run(
    `UPDATE creator_accounts SET session_version = session_version + 1, updated_at = ? WHERE id = ?`,
    [now, creatorId]
  );
  return (await getCreatorSessionVersion(creatorId)) ?? 1;
}

export async function updateCreatorAccountPassword(
  email: string,
  newPassword: string,
  creatorId = 1
): Promise<void> {
  const db = await getReadyClient();
  const now = new Date().toISOString();
  await db.run(
    `UPDATE creator_accounts SET email = ?, password_hash = ?, session_version = session_version + 1, updated_at = ? WHERE id = ?`,
    [email.trim(), hashPassword(newPassword), now, creatorId]
  );
  await db.run(
    `UPDATE creator_profile SET email = ?, updated_at = ? WHERE id = ?`,
    [email.trim(), now, creatorId]
  );
}

export async function getCreatorProfile(creatorId = 1): Promise<CreatorProfile> {
  const db = await getReadyClient();
  const row = (await db.get("SELECT * FROM creator_profile WHERE id = ?", [
    creatorId,
  ])) as Record<string, unknown>;
  return mapProfile(row);
}

export async function updateCreatorProfile(
  patch: Partial<Omit<CreatorProfile, "id" | "updatedAt">>,
  creatorId = 1
): Promise<CreatorProfile> {
  const db = await getReadyClient();
  const current = await getCreatorProfile(creatorId);
  const next: CreatorProfile = {
    ...current,
    ...patch,
    id: creatorId,
    updatedAt: new Date().toISOString(),
  };
  await db.run(
    `UPDATE creator_profile SET
      handle = ?, display_name = ?, email = ?, niche = ?, followers = ?, avg_reel_views = ?,
      engagement_rate = ?, currency = ?, timezone = ?, preferred_language = ?, formality = ?,
      greeting_style = ?, voice_tone = ?, negotiation_style = ?, payment_terms = ?,
      preferred_categories = ?, disallowed_categories = ?, custom_prompt = ?,
      automation_mode = ?, global_ai_paused = ?, onboarding_completed = ?,
      auto_reply_initial_qualification = ?, auto_reply_non_deals = ?, accept_gifted_collabs = ?,
      barter_min_value = ?, share_pricing_in_telegram = ?, telegram_chat_id = ?, digest_enabled = ?,
      quiet_hours_start = ?, quiet_hours_end = ?, quiet_hours_enabled = ?,
      availability_json = ?, rate_card_version = ?, updated_at = ?
    WHERE id = ?`,
    [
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
      next.automationMode,
      next.globalAiPaused ? 1 : 0,
      next.onboardingCompleted ? 1 : 0,
      next.autoReplyInitialQualification ? 1 : 0,
      next.autoReplyNonDeals ? 1 : 0,
      next.acceptGiftedCollabs ? 1 : 0,
      next.barterMinValue,
      next.sharePricingInTelegram ? 1 : 0,
      next.telegramChatId?.trim() || null,
      next.digestEnabled ? 1 : 0,
      next.quietHoursStart,
      next.quietHoursEnd,
      next.quietHoursEnabled ? 1 : 0,
      JSON.stringify(next.availability),
      next.rateCardVersion,
      next.updatedAt,
      creatorId,
    ]
  );
  return getCreatorProfile(creatorId);
}

// --- Rate Card ---

export async function listRateCardItems(creatorId = 1): Promise<RateCardItem[]> {
  const db = await getReadyClient();
  const rows = await db.all(
    "SELECT * FROM rate_card_items WHERE creator_id = ? ORDER BY kind DESC, target_price DESC",
    [creatorId]
  );
  return rows.map(mapRateItem);
}

export async function upsertRateCardItem(
  item: Omit<RateCardItem, "id" | "creatorId"> & {
    id?: string;
    creatorId?: number;
  }
): Promise<RateCardItem> {
  const db = await getReadyClient();
  const creatorId = item.creatorId ?? 1;
  const id = item.id || `rc_${crypto.randomUUID().slice(0, 8)}`;
  await db.run(
    `INSERT INTO rate_card_items (id, creator_id, name, code, kind, pricing_type, target_price, floor_price, currency, unit, description, enabled)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
       enabled = excluded.enabled`,
    [
      id,
      creatorId,
      item.name.trim(),
      item.code.toUpperCase().replace(/\s+/g, "_"),
      item.kind,
      item.pricingType,
      Math.max(0, Math.round(item.targetPrice)),
      Math.max(0, Math.round(item.floorPrice)),
      item.currency.toUpperCase(),
      item.unit.trim(),
      item.description.trim(),
      item.enabled ? 1 : 0,
    ]
  );

  await db.run(
    `UPDATE creator_profile SET rate_card_version = rate_card_version + 1, updated_at = ? WHERE id = ?`,
    [new Date().toISOString(), creatorId]
  );
  await db.run(
    `UPDATE approvals SET status = 'invalidated' WHERE creator_id = ? AND status = 'pending'`,
    [creatorId]
  );

  const row = (await db.get(
    "SELECT * FROM rate_card_items WHERE id = ? AND creator_id = ?",
    [id, creatorId]
  )) as Record<string, unknown>;
  return mapRateItem(row);
}

export async function deleteRateCardItem(id: string, creatorId = 1): Promise<void> {
  const db = await getReadyClient();
  const res = await db.run(
    "DELETE FROM rate_card_items WHERE id = ? AND creator_id = ?",
    [id, creatorId]
  );
  if (res.changes > 0) {
    await db.run(
      `UPDATE creator_profile SET rate_card_version = rate_card_version + 1, updated_at = ? WHERE id = ?`,
      [new Date().toISOString(), creatorId]
    );
  }
}

// --- Webhook Idempotency ---

export async function markWebhookProcessedIfNew(
  externalId: string,
  provider: "instagram" | "telegram"
): Promise<boolean> {
  const db = await getReadyClient();
  const res = await db.run(
    "INSERT INTO processed_webhooks (external_id, provider, processed_at) VALUES (?, ?, ?) ON CONFLICT (external_id) DO NOTHING",
    [externalId, provider, new Date().toISOString()]
  );
  return res.changes > 0;
}

// --- Threads & Messages ---

export async function listThreads(creatorId = 1): Promise<Thread[]> {
  const db = await getReadyClient();
  const rows = await db.all(
    "SELECT * FROM threads WHERE creator_id = ? ORDER BY archived ASC, requires_approval DESC, updated_at DESC",
    [creatorId]
  );
  const approvalRows = await db.all(
    "SELECT * FROM approvals WHERE creator_id = ? ORDER BY created_at DESC",
    [creatorId]
  );
  const latestByThread = new Map<string, ApprovalRecord>();
  for (const r of approvalRows) {
    const tid = String(r.thread_id);
    if (!latestByThread.has(tid)) {
      latestByThread.set(tid, mapApproval(r));
    }
  }
  return rows.map((row) => ({
    ...mapThread(row),
    latestApproval: latestByThread.get(String(row.id)) ?? null,
  }));
}

export async function getThread(threadId: string, creatorId?: number): Promise<Thread | null> {
  const db = await getReadyClient();
  const row =
    creatorId !== undefined
      ? await db.get("SELECT * FROM threads WHERE id = ? AND creator_id = ?", [
          threadId,
          creatorId,
        ])
      : await db.get("SELECT * FROM threads WHERE id = ?", [threadId]);
  return row ? mapThread(row) : null;
}

export async function findThreadByIgSenderId(
  igSenderId: string,
  creatorId = 1
): Promise<Thread | null> {
  const db = await getReadyClient();
  const row = await db.get(
    "SELECT * FROM threads WHERE ig_sender_id = ? AND creator_id = ? ORDER BY updated_at DESC LIMIT 1",
    [igSenderId, creatorId]
  );
  return row ? mapThread(row) : null;
}

export async function appendAuditLog(input: {
  creatorId: number;
  threadId?: string | null;
  entityType: CommercialAuditLog["entityType"];
  entityId: string;
  action: string;
  actor: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const db = await getReadyClient();
  await db.run(
    `INSERT INTO audit_logs (id, creator_id, thread_id, entity_type, entity_id, action, actor, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `aud_${crypto.randomUUID().slice(0, 10)}`,
      input.creatorId,
      input.threadId ?? null,
      input.entityType,
      input.entityId,
      input.action,
      input.actor,
      JSON.stringify(input.details ?? {}),
      new Date().toISOString(),
    ]
  );
}

export async function listAuditLogsForCreator(
  creatorId: number,
  threadId?: string,
  limit = 60
): Promise<CommercialAuditLog[]> {
  const db = await getReadyClient();
  const rows = threadId
    ? await db.all(
        "SELECT * FROM audit_logs WHERE creator_id = ? AND thread_id = ? ORDER BY created_at DESC LIMIT ?",
        [creatorId, threadId, limit]
      )
    : await db.all(
        "SELECT * FROM audit_logs WHERE creator_id = ? ORDER BY created_at DESC LIMIT ?",
        [creatorId, limit]
      );
  return rows.map((r) => ({
    id: String(r.id),
    creatorId: Number(r.creator_id),
    threadId: r.thread_id ? String(r.thread_id) : null,
    entityType: String(r.entity_type) as CommercialAuditLog["entityType"],
    entityId: String(r.entity_id),
    action: String(r.action),
    actor: String(r.actor),
    details: safeParseJson<Record<string, unknown>>(r.details_json, {}),
    createdAt: String(r.created_at),
  }));
}

async function expireOverdueApprovals(
  db: DbClient,
  filter?: { threadId?: string; creatorId?: number }
): Promise<void> {
  const now = new Date().toISOString();
  if (filter?.threadId) {
    await db.run(
      `UPDATE approvals SET status = 'expired', updated_at = ?
       WHERE thread_id = ? AND status IN ('pending_approval', 'pending', 'approved') AND expires_at <= ?`,
      [now, filter.threadId, now]
    );
  } else if (filter?.creatorId !== undefined) {
    await db.run(
      `UPDATE approvals SET status = 'expired', updated_at = ?
       WHERE creator_id = ? AND status IN ('pending_approval', 'pending', 'approved') AND expires_at <= ?`,
      [now, filter.creatorId, now]
    );
  }
}

export async function getActiveApprovalForThread(
  threadId: string
): Promise<ApprovalRecord | null> {
  const db = await getReadyClient();
  await expireOverdueApprovals(db, { threadId });
  const now = new Date().toISOString();
  const row = await db.get(
    "SELECT * FROM approvals WHERE thread_id = ? AND status = 'pending_approval' AND expires_at > ? ORDER BY created_at DESC LIMIT 1",
    [threadId, now]
  );
  return row ? mapApproval(row) : null;
}

export async function getLatestApprovalForThread(
  threadId: string
): Promise<ApprovalRecord | null> {
  const db = await getReadyClient();
  await expireOverdueApprovals(db, { threadId });
  const row = await db.get(
    "SELECT * FROM approvals WHERE thread_id = ? ORDER BY created_at DESC LIMIT 1",
    [threadId]
  );
  return row ? mapApproval(row) : null;
}

export async function getApprovalByToken(token: string): Promise<ApprovalRecord | null> {
  const db = await getReadyClient();
  const row = await db.get("SELECT * FROM approvals WHERE token = ? LIMIT 1", [token]);
  if (!row) return null;
  await expireOverdueApprovals(db, { threadId: String(row.thread_id) });
  const refreshed = await db.get("SELECT * FROM approvals WHERE token = ? LIMIT 1", [token]);
  return refreshed ? mapApproval(refreshed) : null;
}

export async function createApprovalRecord(input: {
  creatorId: number;
  threadId: string;
  messageId: string;
  messageBody: string;
  dealRevision: number;
  rateCardVersion: number;
  proposedBudget?: number | null;
  quotedTotal?: number | null;
  deliverables?: string[];
  usageRightsRequested?: string | null;
  paymentTerms?: string | null;
  pricingSnapshot?: PricingBreakdown | null;
  expiresInHours?: number;
}): Promise<ApprovalRecord> {
  const db = await getReadyClient();
  await invalidatePendingApprovals(input.threadId, "superseded");
  const id = `apr_${crypto.randomUUID().slice(0, 10)}`;
  const token = crypto.randomBytes(12).toString("hex");
  const messageHash = crypto.createHash("sha256").update(input.messageBody).digest("hex");
  const now = new Date().toISOString();
  const ttlHours = input.expiresInHours ?? 72;
  const expiresAt = new Date(Date.now() + ttlHours * 3_600_000).toISOString();
  const termsJson = JSON.stringify({
    deliverables: input.deliverables ?? [],
    usageRightsRequested: input.usageRightsRequested ?? null,
    paymentTerms: input.paymentTerms ?? null,
  });

  await db.run(
    `INSERT INTO approvals (
      id, token, creator_id, thread_id, message_id, message_hash,
      deal_revision, brand_offer_version, rate_card_version, proposed_budget,
      quoted_total, commercial_terms_json, pricing_snapshot_json,
      status, expires_at, approved_at, approved_by, consumed_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?, NULL, NULL, NULL, ?, ?)`,
    [
      id,
      token,
      input.creatorId,
      input.threadId,
      input.messageId,
      messageHash,
      input.dealRevision,
      input.dealRevision,
      input.rateCardVersion,
      input.proposedBudget ?? null,
      input.quotedTotal ?? null,
      termsJson,
      input.pricingSnapshot ? JSON.stringify(input.pricingSnapshot) : null,
      expiresAt,
      now,
      now,
    ]
  );

  await appendAuditLog({
    creatorId: input.creatorId,
    threadId: input.threadId,
    entityType: "approval",
    entityId: id,
    action: "pending_approval_created",
    actor: "assistant",
    details: {
      dealRevision: input.dealRevision,
      rateCardVersion: input.rateCardVersion,
      proposedBudget: input.proposedBudget ?? null,
      quotedTotal: input.quotedTotal ?? null,
      expiresAt,
    },
  });

  const row = (await db.get("SELECT * FROM approvals WHERE id = ?", [id])) as Record<string, unknown>;
  return mapApproval(row);
}

export async function consumeApprovalRecord(approvalId: string): Promise<boolean> {
  const db = await getReadyClient();
  const now = new Date().toISOString();
  const result = await db.run(
    `UPDATE approvals SET status = 'approved', approved_at = ?, consumed_at = ?, updated_at = ?
     WHERE id = ? AND status IN ('pending_approval', 'pending') AND expires_at > ?`,
    [now, now, now, approvalId, now]
  );
  return result.changes > 0;
}

export async function claimApprovalAndCreateOutbox(input: {
  approvalId: string;
  creatorId: number;
  threadId: string;
  messageId: string;
  channel: "instagram" | "simulator";
  recipientId: string;
  body: string;
  idempotencyKey: string;
  approvedBy?: string;
}): Promise<{ claimed: boolean; reason?: string; delivery: OutboundDeliveryRecord | null }> {
  const db = await getReadyClient();
  const now = new Date().toISOString();
  const lockSuffix = db.dialect === "postgres" ? " FOR UPDATE" : "";

  return db.transaction(async (tx) => {
    const existingDelivery = await tx.get(
      "SELECT * FROM outbound_deliveries WHERE idempotency_key = ? LIMIT 1",
      [input.idempotencyKey]
    );
    if (existingDelivery) {
      return {
        claimed: false,
        reason: "duplicate_idempotency_key",
        delivery: mapOutboundDelivery(existingDelivery),
      };
    }

    const row = await tx.get(
      `SELECT * FROM approvals WHERE id = ? AND creator_id = ? LIMIT 1${lockSuffix}`,
      [input.approvalId, input.creatorId]
    );
    if (!row) {
      return { claimed: false, reason: "not_found", delivery: null };
    }

    const currentStatus = normalizeApprovalStatus(row.status);
    if (currentStatus !== "pending_approval") {
      return { claimed: false, reason: `status_${currentStatus}`, delivery: null };
    }

    if (String(row.expires_at) <= now) {
      await tx.run(
        "UPDATE approvals SET status = 'expired', updated_at = ? WHERE id = ?",
        [now, input.approvalId]
      );
      return { claimed: false, reason: "expired", delivery: null };
    }

    // Revalidate thread revision, commercial terms, and rate-card version atomically inside transaction
    const threadRow = await tx.get(
      `SELECT deal_revision, proposed_budget, deliverables_json, usage_rights_requested, payment_terms FROM threads WHERE id = ? AND creator_id = ? LIMIT 1${lockSuffix}`,
      [input.threadId, input.creatorId]
    );
    const profileRow = await tx.get(
      `SELECT rate_card_version FROM creator_profile WHERE id = ? LIMIT 1`,
      [input.creatorId]
    );
    if (
      !threadRow ||
      !profileRow ||
      Number(row.deal_revision) !== Number(threadRow.deal_revision) ||
      Number(row.rate_card_version) !== Number(profileRow.rate_card_version)
    ) {
      await tx.run(
        "UPDATE approvals SET status = 'superseded', updated_at = ? WHERE id = ?",
        [now, input.approvalId]
      );
      return { claimed: false, reason: "superseded", delivery: null };
    }

    const storedTerms = safeParseJson<{
      deliverables?: string[];
      usageRightsRequested?: string | null;
      paymentTerms?: string | null;
    }>(row.commercial_terms_json, {});
    const liveDeliverables = safeParseJson<string[]>(threadRow.deliverables_json, []);
    const storedProposed =
      row.proposed_budget !== null && row.proposed_budget !== undefined
        ? Number(row.proposed_budget)
        : null;
    const liveProposed =
      threadRow.proposed_budget !== null && threadRow.proposed_budget !== undefined
        ? Number(threadRow.proposed_budget)
        : null;

    if (
      (storedProposed !== null || liveProposed !== null) &&
      storedProposed !== liveProposed &&
      row.proposed_budget !== undefined
    ) {
      await tx.run(
        "UPDATE approvals SET status = 'superseded', updated_at = ? WHERE id = ?",
        [now, input.approvalId]
      );
      return { claimed: false, reason: "terms_changed", delivery: null };
    }
    if (
      storedTerms.deliverables &&
      storedTerms.deliverables.length > 0 &&
      JSON.stringify(storedTerms.deliverables) !== JSON.stringify(liveDeliverables)
    ) {
      await tx.run(
        "UPDATE approvals SET status = 'superseded', updated_at = ? WHERE id = ?",
        [now, input.approvalId]
      );
      return { claimed: false, reason: "deliverables_changed", delivery: null };
    }

    const updated = await tx.run(
      `UPDATE approvals
       SET status = 'sending', approved_at = ?, approved_by = ?, consumed_at = ?, updated_at = ?
       WHERE id = ? AND status IN ('pending_approval', 'pending')`,
      [now, input.approvedBy ?? `creator:${input.creatorId}`, now, now, input.approvalId]
    );
    if (updated.changes === 0) {
      return { claimed: false, reason: "concurrent_claim", delivery: null };
    }

    const deliveryId = `dlv_${crypto.randomUUID().slice(0, 10)}`;
    await tx.run(
      `INSERT INTO outbound_deliveries (
        id, creator_id, thread_id, message_id, approval_id, channel, recipient_id,
        body, status, external_message_id, error_message, idempotency_key, attempts,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', NULL, NULL, ?, 0, ?, ?)`,
      [
        deliveryId,
        input.creatorId,
        input.threadId,
        input.messageId,
        input.approvalId,
        input.channel,
        input.recipientId,
        input.body,
        input.idempotencyKey,
        now,
        now,
      ]
    );

    const deliveryRow = (await tx.get(
      "SELECT * FROM outbound_deliveries WHERE id = ?",
      [deliveryId]
    )) as Record<string, unknown>;
    return { claimed: true, delivery: mapOutboundDelivery(deliveryRow) };
  });
}

export async function finalizeApprovalStatus(
  approvalId: string,
  status: Extract<ApprovalStatus, "sent" | "failed" | "superseded" | "rejected">
): Promise<void> {
  const db = await getReadyClient();
  await db.run(
    "UPDATE approvals SET status = ?, updated_at = ? WHERE id = ?",
    [status, new Date().toISOString(), approvalId]
  );
}

export async function invalidatePendingApprovals(
  threadId: string,
  nextStatus: "superseded" | "rejected" = "superseded"
): Promise<void> {
  const db = await getReadyClient();
  await db.run(
    `UPDATE approvals SET status = ?, updated_at = ?
     WHERE thread_id = ? AND status IN ('draft', 'pending_approval', 'pending', 'approved')`,
    [nextStatus, new Date().toISOString(), threadId]
  );
}

export async function getThreadWithMessages(
  threadId: string,
  creatorId?: number
): Promise<ThreadWithMessages | null> {
  const db = await getReadyClient();
  const thread = await getThread(threadId, creatorId);
  if (!thread) return null;
  const rows = await db.all(
    "SELECT * FROM messages WHERE thread_id = ? ORDER BY created_at ASC, id ASC",
    [threadId]
  );
  return {
    ...thread,
    messages: rows.map(mapMessage),
    activeApproval: await getActiveApprovalForThread(threadId),
    latestApproval: await getLatestApprovalForThread(threadId),
    latestDelivery: await getLatestDeliveryForThread(threadId),
  };
}

export async function createThread(input: {
  creatorId?: number;
  igSenderId: string;
  senderHandle: string;
  senderName: string;
  brandName?: string | null;
  intent?: MessageIntent;
  stage?: DealStage;
  currency?: string;
  source?: "instagram" | "simulator";
  isDemo?: boolean;
}): Promise<Thread> {
  const db = await getReadyClient();
  const creatorId = input.creatorId ?? 1;
  const profile = await getCreatorProfile(creatorId);
  const id = `thr_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();

  const brandId = await ensureBrandRecord({
    creatorId,
    name: input.brandName || input.senderName,
    handle: input.senderHandle,
    contactName: input.senderName,
  });

  await db.run(
    `INSERT INTO threads (
      id, creator_id, brand_id, ig_sender_id, sender_handle, sender_name, brand_name,
      intent, stage, delivery_status, payment_status, deliverables_json, currency,
      missing_requirements_json, deal_revision, requires_approval, ai_paused, archived,
      is_demo, last_message_preview, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', 'not_invoiced', '[]', ?, '[]', 1, 0, 0, 0, ?, '', ?, ?, ?)`,
    [
      id,
      creatorId,
      brandId,
      input.igSenderId,
      input.senderHandle,
      input.senderName,
      input.brandName ?? null,
      input.intent ?? "brand_deal",
      input.stage ?? "lead",
      input.currency ?? profile.currency,
      input.isDemo ? 1 : 0,
      input.source ?? "simulator",
      now,
      now,
    ]
  );
  return (await getThread(id, creatorId))!;
}

export async function updateThread(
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
    usageStartDate: string | null;
    usageEndDate: string | null;
    exclusivityRequested: string | null;
    exclusivityCategory: string | null;
    exclusivityEndDate: string | null;
    timeline: string | null;
    paymentTerms: string | null;
    missingRequirements: string[];
    suitability: SuitabilityAssessment | null;
    pricingSnapshot: PricingBreakdown | null;
    dealRevision: number;
    requiresApproval: boolean;
    aiPaused: boolean;
    archived: boolean;
    isDemo: boolean;
    lastBrandMessageAt: string | null;
    lastMessagePreview: string;
  }>
): Promise<Thread> {
  const db = await getReadyClient();
  const current = await getThread(threadId);
  if (!current) {
    throw new Error(`Thread not found: ${threadId}`);
  }

  let nextBrandId = patch.brandId !== undefined ? patch.brandId : current.brandId;
  if (patch.brandName && nextBrandId) {
    await db.run(
      `UPDATE brands SET name = ?, contact_email = COALESCE(?, contact_email), updated_at = ? WHERE id = ?`,
      [
        patch.brandName,
        patch.contactEmail ?? current.contactEmail,
        new Date().toISOString(),
        nextBrandId,
      ]
    );
  } else if (patch.brandName && !nextBrandId) {
    nextBrandId = await ensureBrandRecord({
      creatorId: current.creatorId,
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

  await db.run(
    `UPDATE threads SET
      brand_id = ?, brand_name = ?, contact_email = ?, collaboration_type = ?, campaign_objective = ?,
      intent = ?, stage = ?, delivery_status = ?, payment_status = ?, deliverables_json = ?,
      proposed_budget = ?, quoted_total = ?, floor_total = ?, agreed_total = ?, currency = ?,
      usage_rights_requested = ?, usage_start_date = ?, usage_end_date = ?,
      exclusivity_requested = ?, exclusivity_category = ?, exclusivity_end_date = ?,
      timeline = ?, payment_terms = ?,
      missing_requirements_json = ?, suitability_json = ?, pricing_snapshot_json = ?, deal_revision = ?, requires_approval = ?, ai_paused = ?,
      archived = ?, is_demo = ?, last_brand_message_at = ?, last_message_preview = ?, updated_at = ?
    WHERE id = ?`,
    [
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
      next.usageStartDate,
      next.usageEndDate,
      next.exclusivityRequested,
      next.exclusivityCategory,
      next.exclusivityEndDate,
      next.timeline,
      next.paymentTerms,
      JSON.stringify(next.missingRequirements),
      next.suitability ? JSON.stringify(next.suitability) : null,
      next.pricingSnapshot ? JSON.stringify(next.pricingSnapshot) : null,
      next.dealRevision,
      next.requiresApproval ? 1 : 0,
      next.aiPaused ? 1 : 0,
      next.archived ? 1 : 0,
      next.isDemo ? 1 : 0,
      next.lastBrandMessageAt,
      next.lastMessagePreview,
      next.updatedAt,
      threadId,
    ]
  );
  return (await getThread(threadId))!;
}

export async function addMessage(input: {
  threadId: string;
  sender: MessageSender;
  body: string;
  status: MessageStatus;
  strategyNotes?: string | null;
  approvalReason?: string | null;
  confidence?: number | null;
  deliveryChannel?: "instagram" | "simulator";
  externalMessageId?: string | null;
}): Promise<Message> {
  const db = await getReadyClient();
  const id = `msg_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO messages (
      id, thread_id, sender, body, status, strategy_notes, approval_reason,
      confidence, delivery_channel, external_message_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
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
      now,
    ]
  );
  const row = (await db.get("SELECT * FROM messages WHERE id = ?", [id])) as Record<string, unknown>;
  return mapMessage(row);
}

export async function updateMessage(
  messageId: string,
  patch: Partial<{
    body: string;
    status: MessageStatus;
    sender: MessageSender;
    externalMessageId: string | null;
  }>
): Promise<Message> {
  const db = await getReadyClient();
  const existing = await db.get("SELECT * FROM messages WHERE id = ?", [messageId]);
  if (!existing) {
    throw new Error(`Message not found: ${messageId}`);
  }
  const current = mapMessage(existing);
  const next = { ...current, ...patch };
  await db.run(
    `UPDATE messages SET body = ?, status = ?, sender = ?, external_message_id = ? WHERE id = ?`,
    [next.body, next.status, next.sender, next.externalMessageId, messageId]
  );
  const row = (await db.get("SELECT * FROM messages WHERE id = ?", [
    messageId,
  ])) as Record<string, unknown>;
  return mapMessage(row);
}

export async function rejectPendingMessagesForThread(threadId: string): Promise<void> {
  const db = await getReadyClient();
  await db.run(
    `UPDATE messages SET status = 'rejected' WHERE thread_id = ? AND status = 'pending_approval'`,
    [threadId]
  );
  await invalidatePendingApprovals(threadId);
}

export async function findMessageByExternalId(
  externalMessageId: string
): Promise<Message | null> {
  const db = await getReadyClient();
  const row = await db.get(
    "SELECT * FROM messages WHERE external_message_id = ? LIMIT 1",
    [externalMessageId]
  );
  return row ? mapMessage(row) : null;
}

// --- Activity History ---

export async function addActivityEvent(
  threadId: string,
  actor: ActivityEvent["actor"],
  summary: string
): Promise<ActivityEvent> {
  const db = await getReadyClient();
  const id = `act_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO activity_events (id, thread_id, actor, summary, created_at) VALUES (?, ?, ?, ?, ?)`,
    [id, threadId, actor, summary, now]
  );
  const row = (await db.get("SELECT * FROM activity_events WHERE id = ?", [
    id,
  ])) as Record<string, unknown>;
  return mapActivity(row);
}

export async function listActivityEvents(threadId: string): Promise<ActivityEvent[]> {
  const db = await getReadyClient();
  const rows = await db.all(
    "SELECT * FROM activity_events WHERE thread_id = ? ORDER BY created_at DESC",
    [threadId]
  );
  return rows.map(mapActivity);
}

// --- Tasks & Contextual Checklist ---

export async function listDealTasks(threadId?: string, creatorId = 1): Promise<DealTask[]> {
  const db = await getReadyClient();
  const rows = threadId
    ? await db.all(
        "SELECT * FROM deal_tasks WHERE thread_id = ? AND creator_id = ? ORDER BY completed ASC, COALESCE(due_date, '9999-12-31') ASC, created_at ASC",
        [threadId, creatorId]
      )
    : await db.all(
        "SELECT * FROM deal_tasks WHERE creator_id = ? ORDER BY completed ASC, COALESCE(due_date, '9999-12-31') ASC, created_at ASC",
        [creatorId]
      );
  return rows.map(mapDealTask);
}

export async function createDealTask(input: {
  threadId: string;
  creatorId?: number;
  brandName?: string;
  title: string;
  category?: DealTaskCategory;
  dueDate?: string | null;
  isContractual?: boolean;
  notes?: string | null;
}): Promise<DealTask> {
  const db = await getReadyClient();
  const thread = await getThread(input.threadId, input.creatorId);
  if (!thread) {
    throw new Error(`Thread not found: ${input.threadId}`);
  }
  const id = `tsk_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const brandName = input.brandName?.trim() || thread.brandName || thread.senderName;
  await db.run(
    `INSERT INTO deal_tasks (id, creator_id, thread_id, brand_name, title, category, due_date, is_contractual, completed, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [
      id,
      thread.creatorId,
      input.threadId,
      brandName,
      input.title.trim(),
      input.category ?? "custom",
      input.dueDate ?? null,
      input.isContractual ? 1 : 0,
      input.notes ?? null,
      now,
      now,
    ]
  );
  const row = (await db.get("SELECT * FROM deal_tasks WHERE id = ?", [id])) as Record<string, unknown>;
  return mapDealTask(row);
}

export async function updateDealTask(
  taskId: string,
  patch: Partial<{
    title: string;
    category: DealTaskCategory;
    dueDate: string | null;
    isContractual: boolean;
    completed: boolean;
    notes: string | null;
  }>,
  creatorId?: number
): Promise<DealTask> {
  const db = await getReadyClient();
  const existing =
    creatorId !== undefined
      ? await db.get("SELECT * FROM deal_tasks WHERE id = ? AND creator_id = ?", [
          taskId,
          creatorId,
        ])
      : await db.get("SELECT * FROM deal_tasks WHERE id = ?", [taskId]);
  if (!existing) {
    throw new Error(`Task not found: ${taskId}`);
  }
  const current = mapDealTask(existing);
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  await db.run(
    `UPDATE deal_tasks SET title = ?, category = ?, due_date = ?, is_contractual = ?, completed = ?, notes = ?, updated_at = ? WHERE id = ?`,
    [
      next.title,
      next.category,
      next.dueDate,
      next.isContractual ? 1 : 0,
      next.completed ? 1 : 0,
      next.notes,
      next.updatedAt,
      taskId,
    ]
  );
  if (patch.dueDate !== undefined && patch.dueDate !== current.dueDate) {
    await addActivityEvent(
      current.threadId,
      "creator",
      `Rescheduled "${current.title}" from ${current.dueDate ?? "unscheduled"} to ${patch.dueDate ?? "unscheduled"}`
    );
    await appendAuditLog({
      creatorId: current.creatorId,
      threadId: current.threadId,
      entityType: "deal",
      entityId: taskId,
      action: "task_rescheduled",
      actor: "creator",
      details: {
        before: { dueDate: current.dueDate },
        after: { dueDate: patch.dueDate ?? null },
      },
    });
  }
  const row = (await db.get("SELECT * FROM deal_tasks WHERE id = ?", [
    taskId,
  ])) as Record<string, unknown>;
  return mapDealTask(row);
}

export async function deleteDealTask(
  taskId: string,
  creatorId?: number
): Promise<void> {
  const db = await getReadyClient();
  if (creatorId !== undefined) {
    await db.run("DELETE FROM deal_tasks WHERE id = ? AND creator_id = ?", [
      taskId,
      creatorId,
    ]);
  } else {
    await db.run("DELETE FROM deal_tasks WHERE id = ?", [taskId]);
  }
}

export async function ensureDefaultChecklistForThread(
  threadId: string,
  confirmedPostDate?: string | null
): Promise<DealTask[]> {
  const thread = await getThread(threadId);
  if (!thread) return [];
  const existing = await listDealTasks(threadId, thread.creatorId);
  if (existing.length > 0) return existing;

  const brand = thread.brandName || thread.senderName;
  const isBarter = thread.intent === "collab_gifted" || (thread.agreedTotal ?? 0) === 0;
  const isDigitalUgc = thread.deliverables.some((d) => /ugc/i.test(d)) && !/reel|story|post/i.test(thread.deliverables.join(" "));
  const hasPaidUsage = Boolean(thread.usageRightsRequested && !/organic\s*only/i.test(thread.usageRightsRequested));
  const hasExclusivity = Boolean(thread.exclusivityRequested && !/none/i.test(thread.exclusivityRequested));
  const validConfirmedDate =
    confirmedPostDate && /^\d{4}-\d{2}-\d{2}$/.test(confirmedPostDate) ? confirmedPostDate : null;
  const deliverablesLabel = thread.deliverables.join(" + ") || "Deliverables";

  const templates: Array<{
    title: string;
    category: DealTaskCategory;
    dueDate: string | null;
    isContractual: boolean;
    notes?: string;
  }> = [
    {
      title: `Confirm written agreement with ${brand}`,
      category: "contract",
      dueDate: null,
      isContractual: false,
    },
  ];

  if (!isBarter && /advance|deposit|50%/i.test(thread.paymentTerms || "")) {
    templates.push({
      title: "Advance deposit received before filming",
      category: "payment",
      dueDate: null,
      isContractual: true,
    });
  }

  if (!isDigitalUgc) {
    templates.push({
      title: `Product sample & creative brief received from ${brand}`,
      category: "brief",
      dueDate: null,
      isContractual: false,
    });
  } else {
    templates.push({
      title: `Creative brief & brand assets received from ${brand}`,
      category: "brief",
      dueDate: null,
      isContractual: false,
    });
  }

  templates.push(
    {
      title: `Submit draft (${deliverablesLabel}) for review`,
      category: "draft_due",
      dueDate: null,
      isContractual: Boolean(validConfirmedDate),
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
      dueDate: thread.usageEndDate ?? null,
      isContractual: true,
    });
  }

  if (hasExclusivity) {
    templates.push({
      title: `Exclusivity period ended (${thread.exclusivityRequested})`,
      category: "rights_end",
      dueDate: thread.exclusivityEndDate ?? null,
      isContractual: true,
    });
  }

  for (const tpl of templates) {
    await createDealTask({
      threadId,
      creatorId: thread.creatorId,
      brandName: brand,
      title: tpl.title,
      category: tpl.category,
      dueDate: tpl.dueDate,
      isContractual: tpl.isContractual,
      notes: tpl.notes ?? null,
    });
  }

  return listDealTasks(threadId, thread.creatorId);
}

// --- Payments ---

export async function listPayments(threadId?: string, creatorId = 1): Promise<PaymentRecord[]> {
  const db = await getReadyClient();
  const rows = threadId
    ? await db.all(
        "SELECT * FROM payments WHERE thread_id = ? AND creator_id = ? ORDER BY COALESCE(due_date, '9999-12-31') ASC, created_at DESC",
        [threadId, creatorId]
      )
    : await db.all(
        "SELECT * FROM payments WHERE creator_id = ? ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, COALESCE(due_date, '9999-12-31') ASC",
        [creatorId]
      );
  return rows.map(mapPayment);
}

export async function findDuplicatePayment(input: {
  threadId: string;
  kind: PaymentRecord["kind"];
  amount: number;
  invoiceReference?: string | null;
  dueDate?: string | null;
}): Promise<PaymentRecord | null> {
  const existing = await listPayments(input.threadId);
  const rounded = Math.max(0, Math.round(input.amount));
  const normRef = input.invoiceReference?.trim().toLowerCase() || null;
  const match = existing.find((p) => {
    if (normRef && p.invoiceReference && p.invoiceReference.trim().toLowerCase() === normRef) {
      return true;
    }
    return p.kind === input.kind && p.amount === rounded && (p.dueDate ?? null) === (input.dueDate ?? null);
  });
  return match ?? null;
}

export async function createPaymentRecord(input: {
  threadId: string;
  creatorId?: number;
  kind: PaymentRecord["kind"];
  amount: number;
  currency?: string;
  invoiceReference?: string | null;
  dueDate?: string | null;
  paidAt?: string | null;
  status?: "pending" | "paid";
  notes?: string | null;
  allowOverpayment?: boolean;
}): Promise<PaymentRecord> {
  const db = await getReadyClient();
  const thread = await getThread(input.threadId, input.creatorId);
  if (!thread) {
    throw new Error(`Thread not found: ${input.threadId}`);
  }
  const roundedAmount = Math.round(input.amount);
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
    throw new Error("Payment amount must be greater than zero.");
  }

  const dup = await findDuplicatePayment(input);
  if (dup) {
    throw new Error("A matching payment entry already exists for this deal.");
  }

  // Overpayment validation unless creator explicitly confirms an exception or enters refund/correction
  if (
    input.kind !== "refund" &&
    input.kind !== "correction" &&
    thread.agreedTotal !== null &&
    thread.agreedTotal > 0 &&
    !input.allowOverpayment
  ) {
    const existing = await listPayments(input.threadId, thread.creatorId);
    const activeTotal = existing
      .filter((p) => p.kind !== "refund" && p.kind !== "correction")
      .reduce((s, p) => s + p.amount, 0);
    if (activeTotal + roundedAmount > thread.agreedTotal) {
      throw new Error(
        `Recording ${thread.currency} ${roundedAmount.toLocaleString()} brings total logged payments to ${thread.currency} ${(activeTotal + roundedAmount).toLocaleString()}, exceeding the agreed fee (${thread.currency} ${thread.agreedTotal.toLocaleString()}). Confirm overpayment override if intentional.`
      );
    }
  }

  const id = `pay_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const status = input.status === "paid" || input.paidAt ? "paid" : "pending";
  const paidAt = status === "paid" ? input.paidAt ?? now.slice(0, 10) : null;

  await db.run(
    `INSERT INTO payments (
      id, creator_id, thread_id, brand_name, kind, amount, currency, invoice_reference,
      due_date, paid_at, status, verification_source, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'creator_marked', ?, ?, ?)`,
    [
      id,
      thread.creatorId,
      input.threadId,
      thread.brandName || thread.senderName,
      input.kind,
      roundedAmount,
      (input.currency ?? thread.currency).toUpperCase(),
      input.invoiceReference ?? null,
      input.dueDate ?? null,
      paidAt,
      status,
      input.notes ?? null,
      now,
      now,
    ]
  );

  await appendAuditLog({
    creatorId: thread.creatorId,
    threadId: input.threadId,
    entityType: "payment",
    entityId: id,
    action: `payment_created_${input.kind}`,
    actor: "creator",
    details: {
      amount: roundedAmount,
      currency: (input.currency ?? thread.currency).toUpperCase(),
      status,
      invoiceReference: input.invoiceReference ?? null,
    },
  });

  await syncThreadPaymentStatus(input.threadId);
  const row = (await db.get("SELECT * FROM payments WHERE id = ?", [id])) as Record<string, unknown>;
  return mapPayment(row);
}

export async function updatePaymentRecord(
  paymentId: string,
  patch: Partial<{
    kind: PaymentRecord["kind"];
    amount: number;
    invoiceReference: string | null;
    dueDate: string | null;
    paidAt: string | null;
    status: "pending" | "paid";
    notes: string | null;
  }>,
  creatorId?: number
): Promise<PaymentRecord> {
  const db = await getReadyClient();
  const existing =
    creatorId !== undefined
      ? await db.get("SELECT * FROM payments WHERE id = ? AND creator_id = ?", [
          paymentId,
          creatorId,
        ])
      : await db.get("SELECT * FROM payments WHERE id = ?", [paymentId]);
  if (!existing) {
    throw new Error(`Payment record not found: ${paymentId}`);
  }
  const current = mapPayment(existing);
  const nextStatus = patch.status ?? (current.status === "overdue" ? "pending" : current.status);
  const nextPaidAt =
    nextStatus === "paid" ? patch.paidAt ?? current.paidAt ?? new Date().toISOString().slice(0, 10) : null;
  const nextAmount =
    patch.amount !== undefined ? Math.max(0, Math.round(patch.amount)) : current.amount;

  await db.run(
    `UPDATE payments SET kind = ?, amount = ?, invoice_reference = ?, due_date = ?, paid_at = ?, status = ?, notes = ?, updated_at = ? WHERE id = ? AND creator_id = ?`,
    [
      patch.kind ?? current.kind,
      nextAmount,
      patch.invoiceReference !== undefined ? patch.invoiceReference : current.invoiceReference,
      patch.dueDate !== undefined ? patch.dueDate : current.dueDate,
      nextPaidAt,
      nextStatus,
      patch.notes !== undefined ? patch.notes : current.notes,
      new Date().toISOString(),
      paymentId,
      current.creatorId,
    ]
  );

  await appendAuditLog({
    creatorId: current.creatorId,
    threadId: current.threadId,
    entityType: "payment",
    entityId: paymentId,
    action: "payment_updated",
    actor: "creator",
    details: { previousStatus: current.status, nextStatus, previousAmount: current.amount, nextAmount },
  });

  await syncThreadPaymentStatus(current.threadId);
  const row = (await db.get("SELECT * FROM payments WHERE id = ?", [
    paymentId,
  ])) as Record<string, unknown>;
  return mapPayment(row);
}

export async function deletePaymentRecord(
  paymentId: string,
  creatorId?: number
): Promise<void> {
  const db = await getReadyClient();
  const row =
    creatorId !== undefined
      ? await db.get("SELECT thread_id, creator_id FROM payments WHERE id = ? AND creator_id = ?", [
          paymentId,
          creatorId,
        ])
      : await db.get("SELECT thread_id, creator_id FROM payments WHERE id = ?", [paymentId]);
  if (!row) return;
  await db.run("DELETE FROM payments WHERE id = ? AND creator_id = ?", [
    paymentId,
    Number(row.creator_id),
  ]);
  if (row.thread_id) {
    await syncThreadPaymentStatus(String(row.thread_id));
  }
}

export async function syncThreadPaymentStatus(threadId: string): Promise<void> {
  const thread = await getThread(threadId);
  if (!thread) return;
  const records = await listPayments(threadId, thread.creatorId);
  if (records.length === 0) return;

  const grossPaid = records
    .filter((p) => p.status === "paid" && p.kind !== "refund" && p.kind !== "correction")
    .reduce((s, p) => s + p.amount, 0);
  const adjustments = records
    .filter((p) => p.status === "paid" && (p.kind === "refund" || p.kind === "correction"))
    .reduce((s, p) => s + p.amount, 0);
  const paidSum = Math.max(0, grossPaid - adjustments);
  const hasOverdue = records.some((p) => p.status === "overdue");
  const hasDepositPending = records.some((p) => p.kind === "deposit" && p.status !== "paid");
  const agreed = thread.agreedTotal ?? 0;

  let nextStatus: PaymentStatus = "pending";
  if (hasOverdue) {
    nextStatus = "overdue";
  } else if (agreed > 0 && paidSum >= agreed) {
    nextStatus = "paid";
  } else if (agreed === 0 && records.every((p) => p.status === "paid") && paidSum > 0) {
    nextStatus = "paid";
  } else if (paidSum > 0) {
    nextStatus = "partially_paid";
  } else if (hasDepositPending) {
    nextStatus = "awaiting_deposit";
  }

  await updateThread(threadId, { paymentStatus: nextStatus });
}

// --- Brand Relationship Memory ---

export async function ensureBrandRecord(input: {
  creatorId?: number;
  name: string;
  handle: string;
  contactName?: string | null;
  contactEmail?: string | null;
}): Promise<string> {
  const db = await getReadyClient();
  const creatorId = input.creatorId ?? 1;
  const cleanHandle = input.handle.toLowerCase().trim();
  const cleanName = input.name.trim() || input.handle;

  const existing = await db.get(
    "SELECT id FROM brands WHERE creator_id = ? AND (LOWER(handle) = ? OR LOWER(name) = ?) LIMIT 1",
    [creatorId, cleanHandle, cleanName.toLowerCase()]
  );
  if (existing?.id) return String(existing.id);

  const id = `brd_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO brands (id, creator_id, name, handle, contact_name, contact_email, category, communication_preferences, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`,
    [id, creatorId, cleanName, input.handle.trim(), input.contactName ?? null, input.contactEmail ?? null, now, now]
  );
  return id;
}

export async function listBrandSummaries(creatorId = 1): Promise<BrandSummary[]> {
  const db = await getReadyClient();
  const brandRows = await db.all(
    "SELECT * FROM brands WHERE creator_id = ? ORDER BY updated_at DESC",
    [creatorId]
  );
  const allThreads = await listThreads(creatorId);
  const allPayments = await listPayments(undefined, creatorId);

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

export async function updateBrandRecord(
  brandId: string,
  patch: Partial<{
    name: string;
    contactName: string | null;
    contactEmail: string | null;
    category: string | null;
    communicationPreferences: string | null;
    notes: string | null;
  }>,
  creatorId?: number
): Promise<BrandRecord> {
  const db = await getReadyClient();
  const row =
    creatorId !== undefined
      ? await db.get("SELECT * FROM brands WHERE id = ? AND creator_id = ?", [
          brandId,
          creatorId,
        ])
      : await db.get("SELECT * FROM brands WHERE id = ?", [brandId]);
  if (!row) throw new Error("Brand not found");
  const current = mapBrand(row);
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  await db.run(
    `UPDATE brands SET name = ?, contact_name = ?, contact_email = ?, category = ?, communication_preferences = ?, notes = ?, updated_at = ? WHERE id = ?`,
    [
      next.name,
      next.contactName,
      next.contactEmail,
      next.category,
      next.communicationPreferences,
      next.notes,
      next.updatedAt,
      brandId,
    ]
  );
  const updated = (await db.get("SELECT * FROM brands WHERE id = ?", [
    brandId,
  ])) as Record<string, unknown>;
  return mapBrand(updated);
}

export async function mergeBrands(input: {
  creatorId: number;
  sourceBrandId: string;
  targetBrandId: string;
}): Promise<BrandRecord> {
  if (input.sourceBrandId === input.targetBrandId) {
    throw new Error("Cannot merge a brand record into itself.");
  }
  const db = await getReadyClient();
  const srcRow = await db.get(
    "SELECT * FROM brands WHERE id = ? AND creator_id = ?",
    [input.sourceBrandId, input.creatorId]
  );
  const tgtRow = await db.get(
    "SELECT * FROM brands WHERE id = ? AND creator_id = ?",
    [input.targetBrandId, input.creatorId]
  );
  if (!srcRow || !tgtRow) {
    throw new Error("Source or target brand record was not found.");
  }
  const src = mapBrand(srcRow);
  const tgt = mapBrand(tgtRow);
  const mergedNotes = [tgt.notes, src.notes]
    .filter((n): n is string => Boolean(n && n.trim()))
    .join("\n---\n");

  await db.run(
    "UPDATE threads SET brand_id = ? WHERE brand_id = ? AND creator_id = ?",
    [input.targetBrandId, input.sourceBrandId, input.creatorId]
  );
  await db.run(
    "UPDATE brands SET contact_email = COALESCE(contact_email, ?), contact_name = COALESCE(contact_name, ?), notes = ?, updated_at = ? WHERE id = ?",
    [
      src.contactEmail,
      src.contactName,
      mergedNotes || null,
      new Date().toISOString(),
      input.targetBrandId,
    ]
  );
  await db.run(
    "DELETE FROM brands WHERE id = ? AND creator_id = ?",
    [input.sourceBrandId, input.creatorId]
  );
  await appendAuditLog({
    creatorId: input.creatorId,
    entityType: "brand",
    entityId: input.targetBrandId,
    action: "brands_merged",
    actor: "creator",
    details: { mergedFromId: input.sourceBrandId, mergedFromName: src.name },
  });
  const updated = (await db.get("SELECT * FROM brands WHERE id = ?", [
    input.targetBrandId,
  ])) as Record<string, unknown>;
  return mapBrand(updated);
}

export async function getBrandHistoryForThread(thread: Thread): Promise<BrandSummary | null> {
  const summaries = await listBrandSummaries(thread.creatorId);
  return (
    summaries.find(
      (b) =>
        b.id === thread.brandId ||
        b.handle.toLowerCase() === thread.senderHandle.toLowerCase() ||
        (thread.brandName && b.name.toLowerCase() === thread.brandName.toLowerCase())
    ) ?? null
  );
}

// --- Transactional Outbox & Delivery State ---

export async function createOutboundDelivery(input: {
  creatorId: number;
  threadId: string;
  messageId: string;
  approvalId?: string | null;
  channel: "instagram" | "simulator";
  recipientId: string;
  body: string;
  status?: OutboundDeliveryStatus;
  idempotencyKey?: string;
}): Promise<OutboundDeliveryRecord> {
  const db = await getReadyClient();
  const id = `dlv_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const key = input.idempotencyKey || `${input.threadId}:${input.messageId}:${id}`;
  await db.run(
    `INSERT INTO outbound_deliveries (
      id, creator_id, thread_id, message_id, approval_id, channel, recipient_id,
      body, status, external_message_id, error_message, idempotency_key, attempts,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, 0, ?, ?)`,
    [
      id,
      input.creatorId,
      input.threadId,
      input.messageId,
      input.approvalId ?? null,
      input.channel,
      input.recipientId,
      input.body,
      input.status ?? "queued",
      key,
      now,
      now,
    ]
  );
  const row = (await db.get("SELECT * FROM outbound_deliveries WHERE id = ?", [
    id,
  ])) as Record<string, unknown>;
  return mapOutboundDelivery(row);
}

export async function updateOutboundDeliveryStatus(
  deliveryId: string,
  patch: Partial<{
    status: OutboundDeliveryStatus;
    externalMessageId: string | null;
    errorMessage: string | null;
    incrementAttempt: boolean;
  }>
): Promise<OutboundDeliveryRecord> {
  const db = await getReadyClient();
  const existing = await db.get("SELECT * FROM outbound_deliveries WHERE id = ?", [
    deliveryId,
  ]);
  if (!existing) {
    throw new Error(`Outbound delivery not found: ${deliveryId}`);
  }
  const current = mapOutboundDelivery(existing);
  const now = new Date().toISOString();
  await db.run(
    `UPDATE outbound_deliveries
     SET status = ?, external_message_id = ?, error_message = ?, attempts = ?, updated_at = ?
     WHERE id = ?`,
    [
      patch.status ?? current.status,
      patch.externalMessageId !== undefined ? patch.externalMessageId : current.externalMessageId,
      patch.errorMessage !== undefined ? patch.errorMessage : current.errorMessage,
      patch.incrementAttempt ? current.attempts + 1 : current.attempts,
      now,
      deliveryId,
    ]
  );
  const row = (await db.get("SELECT * FROM outbound_deliveries WHERE id = ?", [
    deliveryId,
  ])) as Record<string, unknown>;
  return mapOutboundDelivery(row);
}

export async function getLatestDeliveryForThread(
  threadId: string
): Promise<OutboundDeliveryRecord | null> {
  const db = await getReadyClient();
  const row = await db.get(
    "SELECT * FROM outbound_deliveries WHERE thread_id = ? ORDER BY created_at DESC LIMIT 1",
    [threadId]
  );
  return row ? mapOutboundDelivery(row) : null;
}

export async function findOutboundDeliveryByExternalId(
  externalMessageId: string
): Promise<OutboundDeliveryRecord | null> {
  const db = await getReadyClient();
  const row = await db.get(
    "SELECT * FROM outbound_deliveries WHERE external_message_id = ? LIMIT 1",
    [externalMessageId]
  );
  return row ? mapOutboundDelivery(row) : null;
}

export async function listApprovalsForCreator(creatorId = 1): Promise<ApprovalRecord[]> {
  const db = await getReadyClient();
  await expireOverdueApprovals(db, { creatorId });
  const rows = await db.all(
    "SELECT * FROM approvals WHERE creator_id = ? ORDER BY created_at DESC LIMIT 50",
    [creatorId]
  );
  return rows.map(mapApproval);
}

export async function listOutboundDeliveriesForCreator(
  creatorId = 1,
  limit = 40
): Promise<OutboundDeliveryRecord[]> {
  const db = await getReadyClient();
  const rows = await db.all(
    "SELECT * FROM outbound_deliveries WHERE creator_id = ? ORDER BY created_at DESC LIMIT ?",
    [creatorId, limit]
  );
  return rows.map(mapOutboundDelivery);
}

// --- Notifications ---

export async function listNotifications(
  creatorId = 1,
  unreadOnly = false
): Promise<NotificationItem[]> {
  const db = await getReadyClient();
  const rows = unreadOnly
    ? await db.all(
        "SELECT * FROM notifications WHERE creator_id = ? AND read = 0 ORDER BY created_at DESC LIMIT 60",
        [creatorId]
      )
    : await db.all(
        "SELECT * FROM notifications WHERE creator_id = ? ORDER BY read ASC, created_at DESC LIMIT 60",
        [creatorId]
      );
  return rows.map(mapNotification);
}

export async function addNotification(input: {
  creatorId?: number;
  category: NotificationCategory;
  title: string;
  body: string;
  threadId?: string | null;
  dedupeKey: string;
}): Promise<NotificationItem | null> {
  const db = await getReadyClient();
  const creatorId = input.creatorId ?? 1;
  const id = `ntf_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const res = await db.run(
    `INSERT INTO notifications (
      id, creator_id, category, title, body, thread_id, dedupe_key, read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?) ON CONFLICT (dedupe_key) DO NOTHING`,
    [id, creatorId, input.category, input.title, input.body, input.threadId ?? null, input.dedupeKey, now]
  );
  if (res.changes === 0) return null;
  const row = (await db.get("SELECT * FROM notifications WHERE id = ?", [
    id,
  ])) as Record<string, unknown>;
  return mapNotification(row);
}

export async function markNotificationRead(id: string, creatorId = 1): Promise<void> {
  const db = await getReadyClient();
  await db.run(
    "UPDATE notifications SET read = 1 WHERE id = ? AND creator_id = ?",
    [id, creatorId]
  );
}

export async function markAllNotificationsRead(creatorId = 1): Promise<void> {
  const db = await getReadyClient();
  await db.run("UPDATE notifications SET read = 1 WHERE creator_id = ?", [creatorId]);
}

// --- Durable Background Jobs ---

export async function enqueueBackgroundJob(input: {
  creatorId?: number;
  type: BackgroundJobType;
  scheduledFor?: string;
  idempotencyKey: string;
  payload?: Record<string, unknown>;
}): Promise<BackgroundJob> {
  const db = await getReadyClient();
  const creatorId = input.creatorId ?? 1;
  const existing = await db.get(
    "SELECT * FROM background_jobs WHERE idempotency_key = ? LIMIT 1",
    [input.idempotencyKey]
  );
  if (existing) return mapBackgroundJob(existing);

  const id = `job_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO background_jobs (
      id, creator_id, type, scheduled_for, status, attempts, idempotency_key, last_error, payload_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'pending', 0, ?, NULL, ?, ?, ?) ON CONFLICT (idempotency_key) DO NOTHING`,
    [
      id,
      creatorId,
      input.type,
      input.scheduledFor ?? now,
      input.idempotencyKey,
      JSON.stringify(input.payload ?? {}),
      now,
      now,
    ]
  );
  const row = (await db.get(
    "SELECT * FROM background_jobs WHERE idempotency_key = ? LIMIT 1",
    [input.idempotencyKey]
  )) as Record<string, unknown>;
  return mapBackgroundJob(row);
}

export async function claimDueBackgroundJobs(
  creatorId = 1,
  limit = 10
): Promise<BackgroundJob[]> {
  const db = await getReadyClient();
  const now = new Date().toISOString();
  const lockSuffix = db.dialect === "postgres" ? " FOR UPDATE SKIP LOCKED" : "";

  return db.transaction(async (tx) => {
    const rows = await tx.all(
      `SELECT * FROM background_jobs WHERE creator_id = ? AND status = 'pending' AND scheduled_for <= ? ORDER BY scheduled_for ASC LIMIT ?${lockSuffix}`,
      [creatorId, now, limit]
    );
    for (const row of rows) {
      await tx.run(
        "UPDATE background_jobs SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ?",
        [now, String(row.id)]
      );
    }
    return rows.map((r) =>
      mapBackgroundJob({ ...r, status: "running", attempts: Number(r.attempts || 0) + 1 })
    );
  });
}

export async function completeBackgroundJob(jobId: string): Promise<void> {
  const db = await getReadyClient();
  await db.run(
    "UPDATE background_jobs SET status = 'completed', updated_at = ? WHERE id = ?",
    [new Date().toISOString(), jobId]
  );
}

export async function failBackgroundJob(
  jobId: string,
  errorMessage: string,
  retryable = true
): Promise<void> {
  const db = await getReadyClient();
  const row = await db.get("SELECT attempts FROM background_jobs WHERE id = ?", [
    jobId,
  ]);
  const attempts = Number(row?.attempts || 1);
  const maxAttempts = 4;
  if (retryable && attempts < maxAttempts) {
    const backoffMs = Math.min(30 * 60_000, 15_000 * Math.pow(2, attempts));
    const nextRun = new Date(Date.now() + backoffMs).toISOString();
    await db.run(
      "UPDATE background_jobs SET status = 'pending', scheduled_for = ?, last_error = ?, updated_at = ? WHERE id = ?",
      [nextRun, errorMessage.slice(0, 300), new Date().toISOString(), jobId]
    );
  } else {
    await db.run(
      "UPDATE background_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?",
      [errorMessage.slice(0, 300), new Date().toISOString(), jobId]
    );
  }
}

export async function listBackgroundJobs(
  creatorId = 1,
  limit = 25
): Promise<BackgroundJob[]> {
  const db = await getReadyClient();
  const rows = await db.all(
    "SELECT * FROM background_jobs WHERE creator_id = ? ORDER BY created_at DESC LIMIT ?",
    [creatorId, limit]
  );
  return rows.map(mapBackgroundJob);
}

// --- AI Usage Logs & Cost Control ---

export async function logAiUsage(input: {
  creatorId?: number;
  provider: "gemini" | "fallback";
  operation: string;
  tokensEstimated?: number;
  latencyMs?: number;
}): Promise<void> {
  const db = await getReadyClient();
  await db.run(
    `INSERT INTO ai_usage_logs (id, creator_id, provider, operation, tokens_estimated, latency_ms, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      `ai_${crypto.randomUUID().slice(0, 10)}`,
      input.creatorId ?? 1,
      input.provider,
      input.operation,
      Math.max(0, Math.round(input.tokensEstimated ?? 0)),
      Math.max(0, Math.round(input.latencyMs ?? 0)),
      new Date().toISOString(),
    ]
  );
}

export async function getDailyAiUsageCount(
  creatorId = 1,
  provider: "gemini" | "fallback" = "gemini"
): Promise<number> {
  const db = await getReadyClient();
  const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const row = await db.get(
    "SELECT COUNT(*) as cnt FROM ai_usage_logs WHERE creator_id = ? AND provider = ? AND created_at >= ?",
    [creatorId, provider, since]
  );
  return Number(row?.cnt || 0);
}

// --- Official Instagram OAuth Connections (Encrypted at Rest) ---

export async function upsertInstagramConnection(input: {
  creatorId: number;
  igUserId: string;
  igUsername?: string | null;
  accessToken: string;
  authKind?: "instagram_login" | "page_graph";
  expiresAt?: string | null;
  scopes?: string[];
}): Promise<InstagramConnectionRecord> {
  const db = await getReadyClient();
  const now = new Date().toISOString();
  const encrypted = encryptSecretToken(input.accessToken);
  const authKind = input.authKind ?? "instagram_login";
  const scopesJson = JSON.stringify(input.scopes ?? []);

  const existing = await db.get(
    "SELECT creator_id FROM instagram_connections WHERE creator_id = ?",
    [input.creatorId]
  );
  if (existing) {
    await db.run(
      `UPDATE instagram_connections
       SET ig_user_id = ?, ig_username = ?, encrypted_access_token = ?, auth_kind = ?,
           expires_at = ?, scopes_json = ?, status = 'connected', updated_at = ?
       WHERE creator_id = ?`,
      [
        input.igUserId,
        input.igUsername ?? null,
        encrypted,
        authKind,
        input.expiresAt ?? null,
        scopesJson,
        now,
        input.creatorId,
      ]
    );
  } else {
    await db.run(
      `INSERT INTO instagram_connections (creator_id, ig_user_id, ig_username, encrypted_access_token, auth_kind, expires_at, scopes_json, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'connected', ?)`,
      [
        input.creatorId,
        input.igUserId,
        input.igUsername ?? null,
        encrypted,
        authKind,
        input.expiresAt ?? null,
        scopesJson,
        now,
      ]
    );
  }

  return {
    creatorId: input.creatorId,
    igUserId: input.igUserId,
    igUsername: input.igUsername ?? null,
    accessToken: input.accessToken,
    authKind,
    expiresAt: input.expiresAt ?? null,
    scopes: input.scopes ?? [],
    status: "connected",
    updatedAt: now,
  };
}

export async function getInstagramConnectionForCreator(
  creatorId: number
): Promise<InstagramConnectionRecord | null> {
  const db = await getReadyClient();
  const row = await db.get(
    "SELECT * FROM instagram_connections WHERE creator_id = ?",
    [creatorId]
  );
  if (!row) return null;
  const token = decryptSecretToken(String(row.encrypted_access_token || ""));
  if (!token) return null;
  const expiresAt = row.expires_at ? String(row.expires_at) : null;
  const isExpired = Boolean(expiresAt && Date.parse(expiresAt) <= Date.now());
  const rawStatus = String(row.status || "connected");
  const status: InstagramConnectionRecord["status"] = isExpired
    ? "connection_expired"
    : rawStatus === "permission_restricted" || rawStatus === "connection_expired"
      ? rawStatus
      : "connected";

  return {
    creatorId: Number(row.creator_id),
    igUserId: String(row.ig_user_id),
    igUsername: row.ig_username ? String(row.ig_username) : null,
    accessToken: token,
    authKind:
      row.auth_kind === "page_graph" ? "page_graph" : "instagram_login",
    expiresAt,
    scopes: safeParseJson<string[]>(row.scopes_json, []),
    status,
    updatedAt: String(row.updated_at),
  };
}

export async function markInstagramConnectionStatus(
  creatorId: number,
  status: InstagramConnectionRecord["status"]
): Promise<void> {
  const db = await getReadyClient();
  await db.run(
    "UPDATE instagram_connections SET status = ?, updated_at = ? WHERE creator_id = ?",
    [status, new Date().toISOString(), creatorId]
  );
}

export async function disconnectInstagramForCreator(
  creatorId: number
): Promise<void> {
  const db = await getReadyClient();
  await db.run("DELETE FROM instagram_connections WHERE creator_id = ?", [
    creatorId,
  ]);
}
