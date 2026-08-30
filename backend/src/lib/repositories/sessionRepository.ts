import { query, queryOne } from "../db/connection";
import type { BedCheckSession, DayType } from "../types";

export interface CreateSessionInput {
  sessionDate: string; // YYYY-MM-DD
  dayType: DayType;
  windowStart: string; // ISO timestamp
  windowEnd: string;
  lateWindowEnd: string;
  isManualOverride: boolean;
  overriddenBy?: number | null;
}

/**
 * SessionRepository — Repository pattern for BedCheckSession.
 */
export const SessionRepository = {
  async findByDate(sessionDate: string): Promise<BedCheckSession | null> {
    return queryOne<BedCheckSession>(`SELECT * FROM bedcheck_session WHERE session_date = $1`, [
      sessionDate,
    ]);
  },

  async save(input: CreateSessionInput): Promise<BedCheckSession> {
    const row = await queryOne<BedCheckSession>(
      `INSERT INTO bedcheck_session
        (session_date, day_type, window_start, window_end, late_window_end, is_manual_override, overridden_by, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'OPEN')
       ON CONFLICT (session_date) DO UPDATE SET
         day_type = EXCLUDED.day_type,
         window_start = EXCLUDED.window_start,
         window_end = EXCLUDED.window_end,
         late_window_end = EXCLUDED.late_window_end,
         is_manual_override = EXCLUDED.is_manual_override,
         overridden_by = EXCLUDED.overridden_by
       RETURNING *`,
      [
        input.sessionDate,
        input.dayType,
        input.windowStart,
        input.windowEnd,
        input.lateWindowEnd,
        input.isManualOverride,
        input.overriddenBy ?? null,
      ]
    );
    if (!row) throw new Error("Failed to save session");
    return row;
  },

  async closeSession(id: number): Promise<void> {
    await query(`UPDATE bedcheck_session SET status = 'CLOSED' WHERE id = $1`, [id]);
  },

  async findById(id: number): Promise<BedCheckSession | null> {
    return queryOne<BedCheckSession>(`SELECT * FROM bedcheck_session WHERE id = $1`, [id]);
  },
};
