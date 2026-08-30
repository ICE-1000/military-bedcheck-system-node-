import { SessionScheduler } from "./sessionScheduler";
import { WindowedTimingStrategy } from "../strategies/attendanceStatusStrategy";
import { AttendanceRepository } from "../repositories/attendanceRepository";
import { TraineeRepository } from "../repositories/traineeRepository";
import { AttendanceNotifier } from "./attendanceNotifier";
import type { AttendanceStatus, ScanSource } from "../types";

function todayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * BedCheckService — Service.
 * Central orchestrator for the bed check flow described in the Sequence
 * and Activity Diagrams: resolves today's session (default or overridden),
 * applies the AttendanceStatusStrategy, persists the AttendanceRecord, and
 * publishes to AttendanceNotifier on Deserter escalation.
 */
export const BedCheckService = {
  /**
   * Processes a fingerprint scan, from either the built-in device sensor
   * (WebAuthn) or the external USB scanner bridge. `traineeId` is already
   * resolved by the caller (WebAuthn credential lookup, or external bridge
   * DBIdentify match) — this service handles status determination onward.
   */
  async processScan(
    traineeId: number,
    scanSource: ScanSource
  ): Promise<{ status: AttendanceStatus; sessionDate: string }> {
    const dateStr = todayDateStr();
    const nowISO = new Date().toISOString();
    const session = await SessionScheduler.getOrCreateSession(dateStr);

    const trainee = await TraineeRepository.findById(traineeId);
    if (!trainee) throw new Error("Trainee not found for scan");

    const result = await WindowedTimingStrategy.determineStatus({
      traineeId,
      session,
      scanTimeISO: nowISO,
      unexplainedMissCount: trainee.unexplained_miss_count,
    });

    await AttendanceRepository.save({
      traineeId,
      sessionId: session.id,
      status: result.status,
      timestampScanned: nowISO,
      scanSource,
    });

    if (result.incrementMiss) await TraineeRepository.incrementMissCount(traineeId);
    if (result.resetMiss) await TraineeRepository.resetMissCount(traineeId);
    await TraineeRepository.updateStatus(traineeId, result.status);

    if (result.status === "DESERTER") {
      await AttendanceNotifier.notifyDeserterFlagged({
        traineeId,
        traineeName: trainee.name,
        svcNo: trainee.svc_no,
        sessionDate: dateStr,
        occurredAt: nowISO,
      });
    }

    return { status: result.status, sessionDate: dateStr };
  },

  /**
   * Auto-Evaluate Absentees (UC): run for every trainee who has no
   * AttendanceRecord for the given session once its late window has closed.
   * Applies Guard/Pass/Sick/Mission/Recess flags, else Absent/Deserter.
   */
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

      if (result.status === "DESERTER") {
        await AttendanceNotifier.notifyDeserterFlagged({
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
