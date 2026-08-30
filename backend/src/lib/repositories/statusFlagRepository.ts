import { query, queryOne } from "../db/connection";
import type { StatusFlagRow, FlagType } from "../types";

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
      `SELECT * FROM status_flag WHERE trainee_id = $1 ORDER BY start_date DESC`,
      [traineeId]
    );
  },

  async listActiveToday(): Promise<StatusFlagRow[]> {
    return query<StatusFlagRow>(
      `SELECT * FROM status_flag WHERE start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE`
    );
  },
};
