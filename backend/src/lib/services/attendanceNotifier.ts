export interface DeserterEvent {
  traineeId: number;
  traineeName: string;
  svcNo: string;
  sessionDate: string;
  occurredAt: string;
}

export interface AttendanceObserver {
  update(event: DeserterEvent): void | Promise<void>;
}

/**
 * AttendanceNotifier — Observer pattern (subject).
 * Decouples the moment a trainee is flagged Deserter from the notification
 * mechanism, so the Duty Officer dashboard (and, in future, SMS/email) can
 * subscribe independently without BedCheckService knowing about them.
 *
 * This is an in-memory subject scoped to the current server process — fine
 * for a single-instance deployment. A production/multi-instance deployment
 * would back this with Postgres LISTEN/NOTIFY (Supabase supports this) or a
 * queue; the subscribe/notify contract would stay the same.
 */
class AttendanceNotifierImpl {
  private observers: AttendanceObserver[] = [];
  private recentEvents: DeserterEvent[] = [];

  subscribe(observer: AttendanceObserver): void {
    this.observers.push(observer);
  }

  async notifyDeserterFlagged(event: DeserterEvent): Promise<void> {
    this.recentEvents.unshift(event);
    this.recentEvents = this.recentEvents.slice(0, 50);
    for (const observer of this.observers) {
      await observer.update(event);
    }
  }

  getRecentEvents(limit = 20): DeserterEvent[] {
    return this.recentEvents.slice(0, limit);
  }
}

export const AttendanceNotifier = new AttendanceNotifierImpl();

/** DutyOfficerObserver — logs deserter escalations server-side (console/log sink). */
AttendanceNotifier.subscribe({
  update(event) {
    console.warn(
      `[TTS] DESERTER ESCALATION — ${event.traineeName} (${event.svcNo}) — ` +
        `session ${event.sessionDate} at ${event.occurredAt}. Duty Officer notified.`
    );
  },
});
