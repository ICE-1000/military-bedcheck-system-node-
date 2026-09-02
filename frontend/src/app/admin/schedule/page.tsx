"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export default function SchedulePage() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [session, setSession] = useState<any>(null);
  const [startTime, setStartTime] = useState("22:30");
  const [endTime, setEndTime] = useState("23:00");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function load(d: string) {
    const res = await api(`/api/schedule?date=${d}`);
    const data = await res.json();
    setSession(data.session);
  }

  useEffect(() => {
    load(date);
  }, [date]);

  async function submitOverride(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await api("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, startTime, endTime }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Override failed");
      setSession(data.session);
      setMsg("SCHEDULE OVERRIDE SAVED FOR THIS DATE.");
    } catch (err) {
      setMsg((err instanceof Error ? err.message : "Override failed").toUpperCase());
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl font-mono">
      <p className="tts-label mb-1">SESSION CONTROL</p>
      <h1 className="text-[16px] tracking-wide mb-2" style={{ color: "var(--tts-text)" }}>
        BED CHECK SCHEDULE
      </h1>
      <p className="text-[11px] tracking-wide leading-relaxed mb-6" style={{ color: "var(--tts-text-faint)" }}>
        DEFAULT: WEEKDAYS 22:30&ndash;23:00, WEEKENDS 23:00&ndash;23:30, EACH WITH A 30-MIN LATE WINDOW.
        OVERRIDE BELOW ONLY FOR DATES WHERE THE SCHEDULE NEEDS TO CHANGE.
      </p>

      <div className="mb-6">
        <label className="tts-label block mb-1.5">DATE</label>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="border px-3 py-2 bg-transparent text-[13px]"
          style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
        />
      </div>

      {session && (
        <div
          className="border p-4 mb-6 text-[12px]"
          style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
        >
          <p style={{ color: "var(--tts-text-dim)" }}>
            CURRENT WINDOW:{" "}
            <span style={{ color: "var(--tts-text)" }}>
              {new Date(session.window_start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
              {" – "}
              {new Date(session.window_end).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            </span>
          </p>
          <p className="mt-1.5" style={{ color: "var(--tts-text-dim)" }}>
            LATE WINDOW UNTIL{" "}
            <span style={{ color: "var(--tts-text)" }}>
              {new Date(session.late_window_end).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            </span>
          </p>
          <p className="mt-2 text-[10px] tracking-wide" style={{ color: session.is_manual_override ? "var(--tts-copper)" : "var(--tts-text-faint)" }}>
            {session.is_manual_override ? "MANUAL OVERRIDE — DUTY OFFICER SET" : "DEFAULT SCHEDULE (NO OVERRIDE SET)"}
          </p>
        </div>
      )}

      <form
        onSubmit={submitOverride}
        className="border p-6 space-y-4"
        style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
      >
        <p className="text-[11px] tracking-wide" style={{ color: "var(--tts-text)" }}>SET AN OVERRIDE FOR THIS DATE</p>
        <div className="flex gap-4">
          <div className="flex-1">
            <label className="tts-label block mb-1.5">START TIME</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full border px-3 py-2 bg-transparent text-[13px]"
              style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
            />
          </div>
          <div className="flex-1">
            <label className="tts-label block mb-1.5">END TIME</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full border px-3 py-2 bg-transparent text-[13px]"
              style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
            />
          </div>
        </div>
        <p className="text-[10px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
          A 30-MINUTE LATE WINDOW IS APPLIED AUTOMATICALLY AFTER THE END TIME ABOVE.
        </p>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-[11px] tracking-wide disabled:opacity-60"
          style={{ background: "var(--tts-copper)", color: "var(--tts-ink)" }}
        >
          {saving ? "SAVING…" : "SAVE OVERRIDE"}
        </button>
        {msg && (
          <p className="text-[11px] tracking-wide" style={{ color: "var(--tts-text-dim)" }}>
            {msg}
          </p>
        )}
      </form>
    </div>
  );
}
