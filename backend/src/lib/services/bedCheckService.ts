import { SessionScheduler } from "./sessionScheduler";
import { WindowedTimingStrategy } from "../strategies/attendanceStatusStrategy";
import { AttendanceRepository } from "../repositories/attendanceRepository";
import { TraineeRepository } from "../repositories/traineeRepository";
import { AttendanceNotifier } from "./attendanceNotifier";
import type { AttendanceStatus, ScanSource } from "../types";

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export class BedCheckNotOpenError extends Error {
  constructor(windowStart: string | Date) {
    const opens = new Date(windowStart).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    super(`Bed check is not open yet. It opens at ${opens}. Fingerprint recognised, nothing recorded.`);
    this.name = "BedCheckNotOpenError";
  }
}

export interface ScanResult {
  status: AttendanceStatus;
  sessionDate: string;
  alreadyScanned: boolean;
  scannedAt: string | null;
}

export const BedCheckService = {
  /**
   * Processes a fingerprint scan, from either the built-in device sensor
   * (WebAuthn) or the external USB scanner bridge. `traineeId` is already
   * resolved by the caller (WebAuthn credential lookup, or external bridge
   * DBIdentify match) — this service handles status determination onward.
   */
  async processScan(traineeId: number, scanSource: ScanSource): Promise<ScanResult> {
    const dateStr = todayDateStr();
    const nowISO = new Date().toISOString();
    const session = await SessionScheduler.getOrCreateSession(dateStr);

    const trainee = await TraineeRepository.findById(traineeId);
    if (!trainee) throw new Error("Trainee not found for scan");

    if (new Date(nowISO).getTime() < new Date(session.window_start).getTime()) {
      throw new BedCheckNotOpenError(session.window_start);
    }

    const already = async (): Promise<ScanResult | null> => {
      const existing = await AttendanceRepository.findBySessionAndTrainee(session.id, traineeId);
      return existing
        ? {
            status: existing.status,
            sessionDate: dateStr,
            alreadyScanned: true,
            scannedAt: existing.timestamp_scanned ? new Date(existing.timestamp_scanned).toISOString() : null,
          }
        : null;
    };
    const earlier = await already();
    if (earlier) return earlier;

    const result = await WindowedTimingStrategy.determineStatus({
      traineeId,
      session,
      scanTimeISO: nowISO,
      unexplainedMissCount: trainee.unexplained_miss_count,
    });

    const inserted = await AttendanceRepository.insertIfAbsent({
      traineeId,
      sessionId: session.id,
      status: result.status,
      timestampScanned: nowISO,
      scanSource,
    });
    if (!inserted) {
      return (await already())!;
    }

    if (result.incrementMiss) await TraineeRepository.incrementMissCount(traineeId);
    if (result.resetMiss) await TraineeRepository.resetMissCount(traineeId);
    await TraineeRepository.updateStatus(traineeId, result.status);

    if ((result.status === "AWOL" || result.status === "DESERTER") && trainee.current_status !== result.status) {
      await AttendanceNotifier.notifyAwol({
        status: result.status,
        traineeId,
        traineeName: trainee.name,
        svcNo: trainee.svc_no,
        sessionDate: dateStr,
        occurredAt: nowISO,
      });
    }

    return { status: result.status, sessionDate: dateStr, alreadyScanned: false, scannedAt: nowISO };
  },

  async evaluateAbsentees(sessionDate: string): Promise<{ evaluated: number }> {
    const session = await SessionScheduler.getOrCreateSession(sessionDate);
    const nowISO = new Date().toISOString();
    if (!SessionScheduler.hasLateWindowClosed(session, nowISO)) {
      throw new Error("Late window has not closed yet for this session.");
    }

    const missing = await AttendanceRepository.traineesWithoutRecordForSession(session.id);
    let evaluated = 0;

    for (const { id: traineeId } of missing) {
      const trainee = await TraineeRepository.findById(traineeId);
      if (!trainee) continue;

      const result = await WindowedTimingStrategy.determineStatus({
        traineeId,
        session,
        scanTimeISO: null,
        unexplainedMissCount: trainee.unexplained_miss_count,
      });

      await AttendanceRepository.save({
        traineeId,
        sessionId: session.id,
        status: result.status,
        timestampScanned: null,
        scanSource: "SYSTEM",
      });

      if (result.incrementMiss) await TraineeRepository.incrementMissCount(traineeId);
      if (result.resetMiss) await TraineeRepository.resetMissCount(traineeId);
      await TraineeRepository.updateStatus(traineeId, result.status);

      if ((result.status === "AWOL" || result.status === "DESERTER") && trainee.current_status !== result.status) {
        await AttendanceNotifier.notifyAwol({
          status: result.status,
          traineeId,
          traineeName: trainee.name,
          svcNo: trainee.svc_no,
          sessionDate,
          occurredAt: nowISO,
        });
      }
      evaluated++;
    }

    await SessionScheduler_closeIfNeeded(session.id);
    return { evaluated };
  },
};

async function SessionScheduler_closeIfNeeded(sessionId: number) {
  const { SessionRepository } = await import("../repositories/sessionRepository");
  await SessionRepository.closeSession(sessionId);
}
