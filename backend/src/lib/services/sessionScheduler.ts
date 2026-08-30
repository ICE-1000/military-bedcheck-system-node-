import { SessionRepository } from "../repositories/sessionRepository";
import type { BedCheckSession, DayType } from "../types";

// Default schedule, per the design: weekdays 22:30-23:00, weekends 23:00-23:30,
// each followed by a 30-minute late window.
const DEFAULT_WINDOWS: Record<DayType, { start: string; end: string }> = {
  WEEKDAY: { start: "22:30", end: "23:00" },
  WEEKEND: { start: "23:00", end: "23:30" },
};
const LATE_WINDOW_MINUTES = 30;

function dayType(date: Date): DayType {
  const day = date.getDay(); // 0 = Sunday, 6 = Saturday
  return day === 0 || day === 6 ? "WEEKEND" : "WEEKDAY";
}

function toISOAtTime(dateStr: string, hhmm: string): string {
  // dateStr: YYYY-MM-DD, hhmm: "HH:MM" — builds a local ISO timestamp.
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(`${dateStr}T00:00:00`);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

function addMinutes(iso: string, minutes: number): string {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() + minutes);
  return d.toISOString();
}

/**
 * SessionScheduler — Service.
 *
 * By default, auto-generates each day's BedCheckSession from the standard
 * windows. The Duty Officer may call overrideSession() to set a custom
 * start/end time for a specific date; once set, that override is used
 * instead of the default for that date only, with the same 30-minute
 * late-window rule applied after the (possibly overridden) end time.
 */
export const SessionScheduler = {
  /** Returns today's session, creating it from the default schedule if it doesn't exist yet. */
  async getOrCreateSession(dateStr: string): Promise<BedCheckSession> {
    const existing = await SessionRepository.findByDate(dateStr);
    if (existing) return existing;
    return this.applyDefaultSchedule(dateStr);
  },

  async applyDefaultSchedule(dateStr: string): Promise<BedCheckSession> {
    const dt = dayType(new Date(`${dateStr}T00:00:00`));
    const { start, end } = DEFAULT_WINDOWS[dt];
    const windowStart = toISOAtTime(dateStr, start);
    const windowEnd = toISOAtTime(dateStr, end);
    const lateWindowEnd = addMinutes(windowEnd, LATE_WINDOW_MINUTES);

    return SessionRepository.save({
      sessionDate: dateStr,
      dayType: dt,
      windowStart,
      windowEnd,
      lateWindowEnd,
      isManualOverride: false,
    });
  },

  /** Duty Officer override: FR-3c. Custom start/end for a specific date. */
  async overrideSession(
    dateStr: string,
    startHHMM: string,
    endHHMM: string,
    officerId: number
  ): Promise<BedCheckSession> {
    const dt = dayType(new Date(`${dateStr}T00:00:00`));
    const windowStart = toISOAtTime(dateStr, startHHMM);
    const windowEnd = toISOAtTime(dateStr, endHHMM);
    const lateWindowEnd = addMinutes(windowEnd, LATE_WINDOW_MINUTES);

    return SessionRepository.save({
      sessionDate: dateStr,
      dayType: dt,
      windowStart,
      windowEnd,
      lateWindowEnd,
      isManualOverride: true,
      overriddenBy: officerId,
    });
  },

  isOnTime(session: BedCheckSession, scanTimeISO: string): boolean {
    const t = new Date(scanTimeISO).getTime();
    return t >= new Date(session.window_start).getTime() && t <= new Date(session.window_end).getTime();
  },

  isWithinLateWindow(session: BedCheckSession, scanTimeISO: string): boolean {
    const t = new Date(scanTimeISO).getTime();
    return (
      t > new Date(session.window_end).getTime() &&
      t <= new Date(session.late_window_end).getTime()
    );
  },

  hasLateWindowClosed(session: BedCheckSession, nowISO: string): boolean {
    return new Date(nowISO).getTime() > new Date(session.late_window_end).getTime();
  },
};
