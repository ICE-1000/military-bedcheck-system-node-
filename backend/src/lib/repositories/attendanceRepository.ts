import { query, queryOne } from "../db/connection";
import type { AttendanceRecord, AttendanceStatus, ScanSource } from "../types";

export interface SaveAttendanceInput {
  traineeId: number;
  sessionId: number;
  status: AttendanceStatus;
  timestampScanned?: string | null;
  remarks?: string | null;
  scanSource?: ScanSource | null;
}

/**
 * AttendanceRepository — Repository pattern for AttendanceRecord.
 */
export const AttendanceRepository = {
  async save(input: SaveAttendanceInput): Promise<AttendanceRecord> {
    const row = await queryOne<AttendanceRecord>(
      `INSERT INTO attendance_record
        (trainee_id, session_id, timestamp_scanned, status, remarks, scan_source)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (trainee_id, session_id) DO UPDATE SET
         timestamp_scanned = EXCLUDED.timestamp_scanned,
         status = EXCLUDED.status,
         remarks = EXCLUDED.remarks,
         scan_source = EXCLUDED.scan_source
       RETURNING *`,
      [
        input.traineeId,
        input.sessionId,
        input.timestampScanned ?? null,
        input.status,
        input.remarks ?? null,
        input.scanSource ?? null,
      ]
    );
    if (!row) throw new Error("Failed to save attendance record");
    return row;
  },

  async findBySessionAndTrainee(sessionId: number, traineeId: number): Promise<AttendanceRecord | null> {
    return queryOne<AttendanceRecord>(
      `SELECT * FROM attendance_record WHERE session_id = $1 AND trainee_id = $2`,
      [sessionId, traineeId]
    );
  },

  async findBySession(sessionId: number): Promise<AttendanceRecord[]> {
    return query<AttendanceRecord>(`SELECT * FROM attendance_record WHERE session_id = $1`, [
      sessionId,
    ]);
  },

  async traineesWithoutRecordForSession(sessionId: number): Promise<{ id: number }[]> {
    return query<{ id: number }>(
      `SELECT t.id FROM trainee t
       WHERE NOT EXISTS (
         SELECT 1 FROM attendance_record ar
         WHERE ar.session_id = $1 AND ar.trainee_id = t.id
       )`,
      [sessionId]
    );
  },

  async countRecentMisses(traineeId: number): Promise<number> {
    const row = await queryOne<{ unexplained_miss_count: number }>(
      `SELECT unexplained_miss_count FROM trainee WHERE id = $1`,
      [traineeId]
    );
    return row?.unexplained_miss_count ?? 0;
  },

  async historyForTrainee(traineeId: number, limit = 60) {
    return query(
      `SELECT ar.*, s.session_date, s.day_type
       FROM attendance_record ar
       JOIN bedcheck_session s ON s.id = ar.session_id
       WHERE ar.trainee_id = $1
       ORDER BY s.session_date DESC
       LIMIT $2`,
      [traineeId, limit]
    );
  },

  async countsForSession(sessionId: number) {
    return query<{ status: string; gender: string | null; count: string }>(
      `SELECT ar.status, t.gender, COUNT(*)::text AS count
       FROM attendance_record ar
       JOIN trainee t ON t.id = ar.trainee_id
       WHERE ar.session_id = $1
       GROUP BY ar.status, t.gender`,
      [sessionId]
    );
  },
};
