// One-time schema setup against your Supabase database.
// Usage: npm run db:migrate
import { Pool } from "pg";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";

dotenv.config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env first.");
  process.exit(1);
}

const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });
const schema = fs.readFileSync(path.join(process.cwd(), "src/lib/db/schema.sql"), "utf-8");

try {
  await pool.query(schema);
  console.log("✔ Schema applied successfully to Supabase.");
} catch (err) {
  console.error("✘ Migration failed:", err.message);
  process.exit(1);
} finally {
  await pool.end();
}
