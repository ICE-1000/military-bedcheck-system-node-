import type { AttendanceStatus, BedCheckSession, FlagType } from "../types";
import { SessionScheduler } from "../services/sessionScheduler";
import { StatusFlagRepository } from "../repositories/statusFlagRepository";

const FLAG_TO_STATUS: Record<FlagType, AttendanceStatus> = {
  GUARD: "GUARD",
  PASS: "PASS",
  SICK: "SICK",
  ON_MISSION: "ON_MISSION",
  ON_RECESS: "ON_RECESS",
};

const DESERTER_THRESHOLD = 3;

/**
 * AttendanceStatusStrategy — Strategy pattern interface.
 * Encapsulates the varying rules for determining a trainee's status behind
 * a common interface, so new rules can be added without modifying
 * BedCheckService.
 */
export interface AttendanceStatusStrategy {
  determineStatus(input: {
    traineeId: number;
    session: BedCheckSession;
    scanTimeISO: string | null;
    unexplainedMissCount: number;
  }): Promise<{ status: AttendanceStatus; incrementMiss: boolean; resetMiss: boolean }>;
}

/**
 * WindowedTimingStrategy — the primary strategy used at bed check.
 * Implements the full decision tree from the Activity Diagram:
 * scanned in-window → Present; scanned in late window → Late;
 * otherwise fall through to Guard/Pass/Sick/Mission/Recess flags,
 * then Absent or (via DeserterEvaluationStrategy) Deserter.
 */
export const WindowedTimingStrategy: AttendanceStatusStrategy = {
  async determineStatus({ traineeId, session, scanTimeISO, unexplainedMissCount }) {
    if (scanTimeISO) {
      if (SessionScheduler.isOnTime(session, scanTimeISO)) {
        return { status: "PRESENT", incrementMiss: false, resetMiss: true };
      }
      if (SessionScheduler.isWithinLateWindow(session, scanTimeISO)) {
        return { status: "LATE", incrementMiss: false, resetMiss: true };
      }
      // Scanned, but after the late window closed — treat as a no-show for
      // this session and fall through to flag/absence evaluation below.
    }

    const activeFlag = await StatusFlagRepository.activeFlagForDate(
      traineeId,
      session.session_date
    );
    if (activeFlag) {
      return {
        status: FLAG_TO_STATUS[activeFlag.flag_type],
        incrementMiss: false,
        resetMiss: true,
      };
    }

    return DeserterEvaluationStrategy.determineStatus({
      traineeId,
      session,
      scanTimeISO,
      unexplainedMissCount,
    });
  },
};

/**
 * DeserterEvaluationStrategy — applied once a trainee has no scan and no
 * Guard/Pass/Sick/Mission/Recess flag covering the session date. Escalates
 * to Deserter after three unexplained misses.
 */
export const DeserterEvaluationStrategy: AttendanceStatusStrategy = {
  async determineStatus({ unexplainedMissCount }) {
    const nextCount = unexplainedMissCount + 1;
    if (nextCount >= DESERTER_THRESHOLD) {
      return { status: "DESERTER", incrementMiss: true, resetMiss: false };
    }
    return { status: "ABSENT", incrementMiss: true, resetMiss: false };
  },
};
