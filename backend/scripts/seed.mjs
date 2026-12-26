// Seeds initial reference data: ranks, the Beaver and Chipmunk hostel rooms, and one admin account.
// Usage: npm run db:seed
import { Pool } from "pg";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env first.");
  process.exit(1);
}

const pool = new Pool({ connectionString, ssl: { rejectUnauthorized: false } });

const RANKS = [
  ["LAC", "Leading Aircraftman / Aircraftwoman"],
  ["SAC", "Senior Aircraftman / Aircraftwoman"],
  ["CPL", "Corporal"],
];

const ROOMS = [["Beaver", "B"], ["Chipmunk", "C"]].flatMap(([hostel, prefix]) =>
  Array.from({ length: 70 }, (_, i) => ({ roomNo: `${prefix}${String(i + 1).padStart(2, "0")}`, hostel }))
);

try {
  for (const [i, [name, title]] of RANKS.entries()) {
    await pool.query(
      `INSERT INTO rank (name, title, seniority) VALUES ($1, $2, $3)
       ON CONFLICT (name) DO UPDATE SET title = EXCLUDED.title, seniority = EXCLUDED.seniority`,
      [name, title, i + 1]
    );
  }
  for (const r of ROOMS) {
    await pool.query(
      `INSERT INTO room (room_no, hostel) VALUES ($1, $2) ON CONFLICT (room_no) DO UPDATE SET hostel = EXCLUDED.hostel`,
      [r.roomNo, r.hostel]
    );
  }

  const username = process.env.SEED_DUTY_OFFICER_USERNAME || "levelx";
  const password = process.env.SEED_DUTY_OFFICER_PASSWORD || "IcetrolIcetrol1!";
  const passwordHash = await bcrypt.hash(password, 10);
  const officerResult = await pool.query(
    `INSERT INTO user_account (username, password_hash, role)
     VALUES ($1, $2, 'admin')
     ON CONFLICT (username) DO UPDATE SET username = EXCLUDED.username
     RETURNING id`,
    [username, passwordHash]
  );
  const officerId = officerResult.rows[0].id;

  // Seed a localhost entry in the camp-WiFi allowlist so local development
  // and testing isn't immediately locked out by the network restriction
  // feature. Remove this (or leave it alongside the real camp network) once
  // you're deploying for real — see /admin/network in the console.
  if (process.env.SEED_SKIP_LOCALHOST_NETWORK !== "true") {
    await pool.query(
      `INSERT INTO allowed_network (cidr, label, added_by)
       VALUES ('127.0.0.1/32', 'Localhost (dev)', $1), ('::1/128', 'Localhost IPv6 (dev)', $1)
       ON CONFLICT (cidr) DO NOTHING`,
      [officerId]
    );
  }

  console.log("✔ Seed complete.");
  console.log(`  Ranks: ${RANKS.length}, Rooms: ${ROOMS.length}`);
  console.log(`  Duty Officer login → username: "${username}"  password: "${password}"`);
  console.log("  ⚠ Change this password after first login (or set SEED_DUTY_OFFICER_PASSWORD before seeding).");
  if (process.env.SEED_SKIP_LOCALHOST_NETWORK !== "true") {
    console.log("  ℹ Seeded a 'Localhost (dev)' entry in the camp-WiFi allowlist so local testing still works.");
    console.log("    Add your camp's real WiFi IP under Duty Officer Console → Network Access before deploying.");
  }
} catch (err) {
  console.error("✘ Seed failed:", err.message);
  process.exit(1);
} finally {
  await pool.end();
}
