export interface AwolEvent {
  status: "AWOL" | "DESERTER";
  traineeId: number;
  traineeName: string;
  svcNo: string;
  sessionDate: string;
  occurredAt: string;
}

export interface AttendanceObserver {
  update(event: AwolEvent): void | Promise<void>;
}

class AttendanceNotifierImpl {
  private observers: AttendanceObserver[] = [];
  private recentEvents: AwolEvent[] = [];

  subscribe(observer: AttendanceObserver): void {
    this.observers.push(observer);
  }

  async notifyAwol(event: AwolEvent): Promise<void> {
    this.recentEvents.unshift(event);
    this.recentEvents = this.recentEvents.slice(0, 50);
    for (const observer of this.observers) {
      await observer.update(event);
    }
  }

  getRecentEvents(limit = 20): AwolEvent[] {
    return this.recentEvents.slice(0, limit);
  }
}

export const AttendanceNotifier = new AttendanceNotifierImpl();

AttendanceNotifier.subscribe({
  update(event) {
    console.warn(
      `[TTS] ${event.status === "DESERTER" ? "DESERTER (21 days absent)" : "AWOL (Absent Without Leave)"} — ${event.traineeName} (${event.svcNo}) — ` +
        `session ${event.sessionDate} at ${event.occurredAt}. Duty Officer notified.`
    );
  },
});
