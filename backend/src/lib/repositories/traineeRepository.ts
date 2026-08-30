import { query, queryOne } from "../db/connection";
import type { Trainee, TraineeWithRefs, Gender } from "../types";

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
      `SELECT t.*, r.name AS rank_name, rm.room_no AS room_no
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

  async findAll(): Promise<TraineeWithRefs[]> {
    return query<TraineeWithRefs>(
      `SELECT t.*, r.name AS rank_name, rm.room_no AS room_no
       FROM trainee t
       JOIN rank r ON r.id = t.rank_id
       JOIN room rm ON rm.id = t.room_id
       ORDER BY t.name ASC`
    );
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
    return query<{ id: number; name: string }>(`SELECT * FROM rank ORDER BY id ASC`);
  },

  async listRooms() {
    return query<{ id: number; room_no: string; capacity: number }>(
      `SELECT * FROM room ORDER BY room_no ASC`
    );
  },
};
