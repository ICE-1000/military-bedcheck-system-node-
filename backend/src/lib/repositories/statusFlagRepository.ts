import { query, queryOne } from "../db/connection";
import type { StatusFlagRow, FlagType } from "../types";

export interface FlagListRow extends Omit<StatusFlagRow, "start_date" | "end_date"> {
  start_date: string;
  end_date: string;
  trainee_name: string;
  svc_no: string;
  rank_name: string;
  room_no: string;
  hostel: string | null;
  authorized_by_name: string | null;
}

export interface CreateFlagInput {
  traineeId: number;
  flagType: FlagType;
  startDate: string;
  endDate: string;
  authorizedBy: number;
}

/**
 * StatusFlagRepository — Repository pattern for duty/pass/sick/mission/recess flags.
 */
export const StatusFlagRepository = {
  async save(input: CreateFlagInput): Promise<StatusFlagRow> {
    const row = await queryOne<StatusFlagRow>(
      `INSERT INTO status_flag (trainee_id, flag_type, start_date, end_date, authorized_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [input.traineeId, input.flagType, input.startDate, input.endDate, input.authorizedBy]
    );
    if (!row) throw new Error("Failed to save status flag");
    return row;
  },

  /** Returns the active flag (if any) covering the given date for a trainee. */
  async activeFlagForDate(traineeId: number, date: string): Promise<StatusFlagRow | null> {
    return queryOne<StatusFlagRow>(
      `SELECT * FROM status_flag
       WHERE trainee_id = $1 AND start_date <= $2 AND end_date >= $2
       ORDER BY
         CASE flag_type
           WHEN 'GUARD' THEN 1
           WHEN 'PASS' THEN 2
           WHEN 'SICK' THEN 3
           WHEN 'ON_MISSION' THEN 4
           WHEN 'ON_RECESS' THEN 5
         END
       LIMIT 1`,
      [traineeId, date]
    );
  },

  async listForTrainee(traineeId: number): Promise<StatusFlagRow[]> {
    return query<StatusFlagRow>(
      `SELECT id, trainee_id, flag_type, authorized_by, created_at,
         to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date
       FROM status_flag WHERE trainee_id = $1 ORDER BY start_date DESC`,
      [traineeId]
    );
  },

  async listAll(): Promise<FlagListRow[]> {
    return query<FlagListRow>(
      `SELECT f.id, f.trainee_id, f.flag_type, f.authorized_by, f.created_at,
         to_char(f.start_date, 'YYYY-MM-DD') AS start_date,
         to_char(f.end_date, 'YYYY-MM-DD') AS end_date,
         t.name AS trainee_name, t.svc_no, r.name AS rank_name, rm.room_no, rm.hostel,
         u.username AS authorized_by_name
       FROM status_flag f
       JOIN trainee t ON t.id = f.trainee_id
       JOIN rank r ON r.id = t.rank_id
       JOIN room rm ON rm.id = t.room_id
       LEFT JOIN user_account u ON u.id = f.authorized_by
       ORDER BY f.start_date DESC, f.id DESC`
    );
  },
};
