import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { Pool, type PoolClient } from "pg";

export type SqlParam = string | number | null;

export interface DbTx {
  all(sql: string, params?: SqlParam[]): Promise<Record<string, unknown>[]>;
  get(
    sql: string,
    params?: SqlParam[]
  ): Promise<Record<string, unknown> | undefined>;
  run(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
}

export interface DbClient extends DbTx {
  dialect: "postgres" | "sqlite";
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T>;
}

function convertPlaceholdersToPg(sql: string): string {
  let out = "";
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
      continue;
    }
    if (ch === "?" && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function resolveSqlitePath(): string {
  const custom = process.env.CREATORKIT_DB_PATH?.trim();
  if (custom) return custom;
  return path.join(process.cwd(), "data", "creatorkit.db");
}

function resolvePgSsl(url: string): boolean | { rejectUnauthorized: boolean } {
  const isLocal =
    url.includes("localhost") ||
    url.includes("127.0.0.1") ||
    process.env.PG_SSL === "false";
  if (isLocal) return false;
  return {
    rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED !== "false",
  };
}

let cachedPgPool: Pool | null = null;
let cachedPgUrl: string | null = null;
let cachedSqliteDb: DatabaseSync | null = null;
let cachedSqlitePath: string | null = null;
let initPromise: Promise<void> | null = null;
let initKey: string | null = null;

function createPgClient(pool: Pool): DbClient {
  return {
    dialect: "postgres",
    async all(sql, params = []) {
      const res = await pool.query(convertPlaceholdersToPg(sql), params);
      return res.rows as Record<string, unknown>[];
    },
    async get(sql, params = []) {
      const res = await pool.query(convertPlaceholdersToPg(sql), params);
      return res.rows[0] as Record<string, unknown> | undefined;
    },
    async run(sql, params = []) {
      const res = await pool.query(convertPlaceholdersToPg(sql), params);
      return { changes: res.rowCount ?? 0 };
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async transaction<T>(fn: (tx: DbTx) => Promise<T>): Promise<T> {
      const client: PoolClient = await pool.connect();
      try {
        await client.query("BEGIN");
        const tx: DbTx = {
          async all(sql, params = []) {
            const res = await client.query(
              convertPlaceholdersToPg(sql),
              params
            );
            return res.rows as Record<string, unknown>[];
          },
          async get(sql, params = []) {
            const res = await client.query(
              convertPlaceholdersToPg(sql),
              params
            );
            return res.rows[0] as Record<string, unknown> | undefined;
          },
          async run(sql, params = []) {
            const res = await client.query(
              convertPlaceholdersToPg(sql),
              params
            );
            return { changes: res.rowCount ?? 0 };
          },
        };
        const result = await fn(tx);
        await client.query("COMMIT");
        return result;
      } catch (err) {
        try {
          await client.query("ROLLBACK");
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

function createSqliteClient(db: DatabaseSync): DbClient {
  const tx: DbTx = {
    async all(sql, params = []) {
      return db.prepare(sql).all(...params) as Record<string, unknown>[];
    },
    async get(sql, params = []) {
      return db.prepare(sql).get(...params) as
        | Record<string, unknown>
        | undefined;
    },
    async run(sql, params = []) {
      const res = db.prepare(sql).run(...params);
      return { changes: Number(res.changes ?? 0) };
    },
  };

  return {
    dialect: "sqlite",
    ...tx,
    async exec(sql) {
      db.exec(sql);
    },
    async transaction<T>(fn: (innerTx: DbTx) => Promise<T>): Promise<T> {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = await fn(tx);
        db.exec("COMMIT");
        return result;
      } catch (err) {
        try {
          db.exec("ROLLBACK");
        } catch {
          // ignore rollback error
        }
        throw err;
      }
    },
  };
}

async function getRawClient(): Promise<{ client: DbClient; key: string }> {
  const pgUrl = process.env.DATABASE_URL?.trim();
  if (pgUrl) {
    if (!cachedPgPool || cachedPgUrl !== pgUrl) {
      if (cachedPgPool) {
        await cachedPgPool.end().catch(() => undefined);
      }
      cachedPgPool = new Pool({
        connectionString: pgUrl,
        max: 5,
        ssl: resolvePgSsl(pgUrl),
      });
      cachedPgUrl = pgUrl;
      initPromise = null;
    }
    return { client: createPgClient(cachedPgPool), key: `pg:${pgUrl}` };
  }

  const sqlitePath = resolveSqlitePath();
  if (!cachedSqliteDb || cachedSqlitePath !== sqlitePath) {
    if (cachedSqliteDb) {
      try {
        cachedSqliteDb.close();
      } catch {
        // ignore
      }
    }
    if (sqlitePath !== ":memory:") {
      fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
    }
    const { DatabaseSync: SqliteSync } = await import("node:sqlite");
    const db = new SqliteSync(sqlitePath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    cachedSqliteDb = db;
    cachedSqlitePath = sqlitePath;
    initPromise = null;
  }
  return { client: createSqliteClient(cachedSqliteDb), key: `sqlite:${sqlitePath}` };
}

export async function getDbClient(
  initializer?: (client: DbClient) => Promise<void>
): Promise<DbClient> {
  const { client, key } = await getRawClient();
  if (initializer && (!initPromise || initKey !== key)) {
    initKey = key;
    initPromise = initializer(client).catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  if (initPromise) {
    await initPromise;
  }
  return client;
}

export async function closeDb(): Promise<void> {
  initPromise = null;
  initKey = null;
  if (cachedPgPool) {
    await cachedPgPool.end().catch(() => undefined);
    cachedPgPool = null;
    cachedPgUrl = null;
  }
  if (cachedSqliteDb) {
    try {
      cachedSqliteDb.close();
    } catch {
      // ignore
    }
    cachedSqliteDb = null;
    cachedSqlitePath = null;
  }
}

export async function checkDatabaseHealth(): Promise<"postgres" | "sqlite"> {
  const client = await getDbClient();
  await client.get("SELECT 1 as ok");
  return client.dialect;
}
