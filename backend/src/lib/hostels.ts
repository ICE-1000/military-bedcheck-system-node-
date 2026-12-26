import { getPool } from "./db/connection";
import type { Gender } from "./types";

export const ROOMS_PER_HOSTEL = 70;

export const HOSTELS = [
  { name: "Beaver", prefix: "B", service: "ZWAF" },
  { name: "Chipmunk", prefix: "C", service: "ZAF" },
] as const;

export type HostelName = (typeof HOSTELS)[number]["name"];

export function hostelFor(service: Gender) {
  return HOSTELS.find((h) => h.service === service)!;
}

export function roomNo(prefix: string, n: number) {
  return `${prefix}${String(n).padStart(2, "0")}`;
}

export async function syncHostels(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    for (const h of HOSTELS) {
      for (let n = 1; n <= ROOMS_PER_HOSTEL; n++) {
        await client.query(
          `INSERT INTO room (room_no, hostel) VALUES ($1, $2)
           ON CONFLICT (room_no) DO UPDATE SET hostel = EXCLUDED.hostel`,
          [roomNo(h.prefix, n), h.name]
        );
      }
    }

    const misplaced = await client.query<{ id: number; gender: Gender; room_no: string; hostel: string | null }>(
      `SELECT t.id, t.gender, rm.room_no, rm.hostel FROM trainee t JOIN room rm ON rm.id = t.room_id
       WHERE rm.hostel IS NULL
          OR (t.gender = 'ZWAF' AND rm.hostel <> 'Beaver')
          OR (t.gender = 'ZAF' AND rm.hostel <> 'Chipmunk')`
    );
    for (const t of misplaced.rows) {
      const h = hostelFor(t.gender);
      const n = Math.min(Math.max(parseInt(t.room_no.replace(/\D/g, ""), 10) || 1, 1), ROOMS_PER_HOSTEL);
      const to = roomNo(h.prefix, n);
      await client.query(`UPDATE trainee SET room_id = (SELECT id FROM room WHERE room_no = $2) WHERE id = $1`, [t.id, to]);
      console.log(`Trainee ${t.id} moved from room ${t.room_no} to ${h.name} ${to}.`);
    }

    await client.query(
      `DELETE FROM room rm WHERE rm.hostel IS NULL AND NOT EXISTS (SELECT 1 FROM trainee t WHERE t.room_id = rm.id)`
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
