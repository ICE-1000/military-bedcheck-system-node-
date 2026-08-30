import { Pool, type QueryResultRow } from "pg";

/**
 * DatabaseConnection — Singleton
 *
 * Mirrors the DatabaseConnection «singleton» class in the Software
 * Engineering Report's class diagram: a single shared connection pool
 * used by every repository. Backed by Supabase Postgres.
 *
 * Reads its connection string from process.env.DATABASE_URL, which
 * should be your Supabase project's "Connection Pooling" string
 * (Session or Transaction mode) — see .env.example.
 *
 * Node's module cache already guarantees a module is evaluated once
 * per process, which gives us the singleton behaviour; getInstance()
 * makes that intent explicit for anyone reading the code against the
 * design's class diagram.
 */
class DatabaseConnection {
  private static instance: DatabaseConnection;
  public readonly pool: Pool;
  private schemaEnsured = false;

  private constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not set. Copy .env.example to .env.local and paste " +
          "your Supabase connection string (Project Settings → Database → Connection string)."
      );
    }

    this.pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false }, // Supabase requires SSL
      max: 10,
    });
  }

  public static getInstance(): DatabaseConnection {
    if (!DatabaseConnection.instance) {
      DatabaseConnection.instance = new DatabaseConnection();
    }
    return DatabaseConnection.instance;
  }

  /** Applies schema.sql idempotently (CREATE TABLE IF NOT EXISTS ...). */
  public async ensureSchema(): Promise<void> {
    if (this.schemaEnsured) return;
    const fs = await import("fs/promises");
    const path = await import("path");
    const schemaPath = path.join(process.cwd(), "src/lib/db/schema.sql");
    const schema = await fs.readFile(schemaPath, "utf-8");
    await this.pool.query(schema);
    this.schemaEnsured = true;
  }
}

export function getPool(): Pool {
  return DatabaseConnection.getInstance().pool;
}

export async function ensureSchema(): Promise<void> {
  await DatabaseConnection.getInstance().ensureSchema();
}

/** Thin query helper so repositories don't import `pg` directly. */
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const pool = getPool();
  const result = await pool.query<T>(text, params);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}
