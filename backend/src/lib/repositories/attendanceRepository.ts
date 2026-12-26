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

  async insertIfAbsent(input: SaveAttendanceInput): Promise<AttendanceRecord | null> {
    return queryOne<AttendanceRecord>(
      `INSERT INTO attendance_record
        (trainee_id, session_id, timestamp_scanned, status, remarks, scan_source)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (trainee_id, session_id) DO NOTHING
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
      `SELECT ar.*, to_char(s.session_date, 'YYYY-MM-DD') AS session_date, s.day_type
       FROM attendance_record ar
       JOIN bedcheck_session s ON s.id = ar.session_id
       WHERE ar.trainee_id = $1
       ORDER BY s.session_date DESC
       LIMIT $2`,
      [traineeId, limit]
    );
  },

  async nominalRollForSession(sessionId: number) {
    return query<{
      status: string;
      timestamp_scanned: string | null;
      remarks: string | null;
      svc_no: string;
      name: string;
      gender: string;
      rank_name: string;
      room_no: string;
      unexplained_miss_count: number;
      flag_start: string | null;
      flag_end: string | null;
    }>(
      `SELECT ar.status, ar.timestamp_scanned, ar.remarks,
         t.svc_no, t.name, t.gender, r.name AS rank_name, rm.room_no, rm.hostel, t.unexplained_miss_count,
         to_char(f.start_date, 'YYYY-MM-DD') AS flag_start, to_char(f.end_date, 'YYYY-MM-DD') AS flag_end
       FROM attendance_record ar
       JOIN bedcheck_session s ON s.id = ar.session_id
       JOIN trainee t ON t.id = ar.trainee_id
       JOIN rank r ON r.id = t.rank_id
       JOIN room rm ON rm.id = t.room_id
       -- the authorisation (guard, pass, sick...) behind the status, for its dates
       LEFT JOIN LATERAL (
         SELECT start_date, end_date FROM status_flag sf
         WHERE sf.trainee_id = t.id AND sf.flag_type = ar.status
           AND sf.start_date <= s.session_date AND sf.end_date >= s.session_date
         ORDER BY sf.end_date DESC LIMIT 1
       ) f ON true
       WHERE ar.session_id = $1
       ORDER BY rm.room_no, t.name`,
      [sessionId]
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
