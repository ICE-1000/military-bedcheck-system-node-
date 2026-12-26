import { getPool, query, queryOne } from "../db/connection";
import type { Trainee, TraineeWithRefs, Gender } from "../types";

export interface TraineeListRow extends TraineeWithRefs {
  device_enrolled: boolean;
  scanner_enrolled: boolean;
  last_scanned: string | null;
}

export interface NewTraineeInput {
  svcNo: string;
  name: string;
  rankId: number;
  roomId: number;
  gender: Gender;
  photoPath?: string | null;
}

/**
 * TraineeRepository — Repository pattern.
 * Isolates persistence/SQL details for the Trainee aggregate from the
 * business/service layer, per the class diagram.
 */
export const TraineeRepository = {
  async save(input: NewTraineeInput): Promise<Trainee> {
    const row = await queryOne<Trainee>(
      `INSERT INTO trainee (svc_no, name, rank_id, room_id, gender, photo_path)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [input.svcNo, input.name, input.rankId, input.roomId, input.gender, input.photoPath ?? null]
    );
    if (!row) throw new Error("Failed to insert trainee");
    return row;
  },

  async findById(id: number): Promise<TraineeWithRefs | null> {
    return queryOne<TraineeWithRefs>(
      `SELECT t.*, r.name AS rank_name, rm.room_no AS room_no, rm.hostel
       FROM trainee t
       JOIN rank r ON r.id = t.rank_id
       JOIN room rm ON rm.id = t.room_id
       WHERE t.id = $1`,
      [id]
    );
  },

  async findBySvcNo(svcNo: string): Promise<Trainee | null> {
    return queryOne<Trainee>(`SELECT * FROM trainee WHERE svc_no = $1`, [svcNo]);
  },

  async findBySvcNoLoose(svcNo: string): Promise<TraineeWithRefs | null> {
    return queryOne<TraineeWithRefs>(
      `SELECT t.*, r.name AS rank_name, rm.room_no, rm.hostel FROM trainee t
       JOIN rank r ON r.id = t.rank_id JOIN room rm ON rm.id = t.room_id
       WHERE regexp_replace(lower(t.svc_no), '[^a-z0-9]', '', 'g') = regexp_replace(lower($1), '[^a-z0-9]', '', 'g')`,
      [svcNo]
    );
  },

  async findBySameName(name: string): Promise<TraineeWithRefs[]> {
    const key = (n: string) => n.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(" ");
    const rows = await query<TraineeWithRefs>(
      `SELECT t.*, r.name AS rank_name, rm.room_no, rm.hostel FROM trainee t
       JOIN rank r ON r.id = t.rank_id JOIN room rm ON rm.id = t.room_id`
    );
    return rows.filter((t) => key(t.name) === key(name));
  },

  async remove(id: number): Promise<boolean> {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      await client.query(`DELETE FROM attendance_record WHERE trainee_id = $1`, [id]);
      await client.query(`DELETE FROM status_flag WHERE trainee_id = $1`, [id]);
      await client.query(`DELETE FROM webauthn_credential WHERE trainee_id = $1`, [id]);
      await client.query(`DELETE FROM external_fingerprint_template WHERE trainee_id = $1`, [id]);
      const res = await client.query(`DELETE FROM trainee WHERE id = $1`, [id]);
      await client.query("COMMIT");
      return (res.rowCount ?? 0) > 0;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  },

  async findAll(): Promise<TraineeListRow[]> {
    return query<TraineeListRow>(
      `SELECT t.*, r.name AS rank_name, rm.room_no AS room_no, rm.hostel,
         EXISTS (SELECT 1 FROM webauthn_credential w WHERE w.trainee_id = t.id) AS device_enrolled,
         EXISTS (SELECT 1 FROM external_fingerprint_template x WHERE x.trainee_id = t.id) AS scanner_enrolled,
         (SELECT MAX(a.timestamp_scanned) FROM attendance_record a WHERE a.trainee_id = t.id) AS last_scanned
       FROM trainee t
       JOIN rank r ON r.id = t.rank_id
       JOIN room rm ON rm.id = t.room_id
       ORDER BY t.name ASC`
    );
  },

  async rollStrength(date: string): Promise<{ zaf: number; zwaf: number }> {
    const rows = await query<{ gender: string; count: string }>(
      `SELECT gender, COUNT(*)::text AS count FROM trainee
       WHERE created_at < ($1::date + 1) GROUP BY gender`,
      [date]
    );
    const get = (g: string) => parseInt(rows.find((r) => r.gender === g)?.count ?? "0", 10);
    return { zaf: get("ZAF"), zwaf: get("ZWAF") };
  },

  async updateStatus(id: number, status: string): Promise<void> {
    await query(`UPDATE trainee SET current_status = $1 WHERE id = $2`, [status, id]);
  },

  async incrementMissCount(id: number): Promise<number> {
    const row = await queryOne<{ unexplained_miss_count: number }>(
      `UPDATE trainee SET unexplained_miss_count = unexplained_miss_count + 1
       WHERE id = $1 RETURNING unexplained_miss_count`,
      [id]
    );
    return row?.unexplained_miss_count ?? 0;
  },

  async resetMissCount(id: number): Promise<void> {
    await query(`UPDATE trainee SET unexplained_miss_count = 0 WHERE id = $1`, [id]);
  },

  async listRanks() {
    return query<{ id: number; name: string; title: string | null }>(
      `SELECT id, name, title FROM rank ORDER BY seniority NULLS LAST, id`
    );
  },

  async listRooms() {
    return query<{ id: number; room_no: string; hostel: string; occupants: number }>(
      `SELECT rm.id, rm.room_no, rm.hostel, COUNT(t.id)::int AS occupants
       FROM room rm LEFT JOIN trainee t ON t.room_id = rm.id
       WHERE rm.hostel IS NOT NULL
       GROUP BY rm.id ORDER BY rm.hostel, rm.room_no`
    );
  },
};
