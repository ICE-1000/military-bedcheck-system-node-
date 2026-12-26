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

export const AWOL_THRESHOLD = 3;
export const DESERTER_THRESHOLD = 21;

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

    return AwolEvaluationStrategy.determineStatus({
      traineeId,
      session,
      scanTimeISO,
      unexplainedMissCount,
    });
  },
};

export const AwolEvaluationStrategy: AttendanceStatusStrategy = {
  async determineStatus({ unexplainedMissCount }) {
    const nextCount = unexplainedMissCount + 1;
    if (nextCount >= DESERTER_THRESHOLD) {
      return { status: "DESERTER", incrementMiss: true, resetMiss: false };
    }
    if (nextCount >= AWOL_THRESHOLD) {
      return { status: "AWOL", incrementMiss: true, resetMiss: false };
    }
    return { status: "ABSENT", incrementMiss: true, resetMiss: false };
  },
};
