import { getPool } from "./db/connection";

export const RANKS = [
  { code: "LAC", title: "Leading Aircraftman / Aircraftwoman" },
  { code: "SAC", title: "Senior Aircraftman / Aircraftwoman" },
  { code: "CPL", title: "Corporal" },
] as const;

export const RANK_CODES = RANKS.map((r) => r.code) as [string, ...string[]];

const REPLACED: Record<string, string> = {
  Recruit: "LAC",
  Private: "LAC",
  "Lance Corporal": "SAC",
  Corporal: "CPL",
  Sergeant: "CPL",
  "Staff Sergeant": "CPL",
  "Warrant Officer II": "CPL",
  "Warrant Officer I": "CPL",
  "Officer Cadet": "CPL",
};

export async function syncRanks(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    for (const [i, r] of RANKS.entries()) {
      await client.query(
        `INSERT INTO rank (name, title, seniority) VALUES ($1, $2, $3)
         ON CONFLICT (name) DO UPDATE SET title = EXCLUDED.title, seniority = EXCLUDED.seniority`,
        [r.code, r.title, i + 1]
      );
    }
    const old = await client.query<{ id: number; name: string }>(
      `SELECT id, name FROM rank WHERE name <> ALL($1::text[])`,
      [RANK_CODES]
    );
    for (const o of old.rows) {
      const to = REPLACED[o.name] ?? RANKS[0].code;
      const moved = await client.query(
        `UPDATE trainee SET rank_id = (SELECT id FROM rank WHERE name = $2) WHERE rank_id = $1`,
        [o.id, to]
      );
      await client.query(`DELETE FROM rank WHERE id = $1`, [o.id]);
      console.log(`Rank "${o.name}" replaced by ${to}${moved.rowCount ? ` (${moved.rowCount} trainee(s) moved)` : ""}.`);
    }
    await client.query(
      `UPDATE user_account SET rank = NULL WHERE rank IS NOT NULL AND rank <> ALL($1::text[])`,
      [RANK_CODES]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
