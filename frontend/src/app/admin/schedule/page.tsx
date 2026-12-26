"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDate, fmtTime, todayISO } from "@/lib/format";
import type { Session } from "@/lib/types";
import { Icon } from "@/components/console/Icon";
import { Alert, Badge, Card, Field, PageHeader } from "@/components/console/ui";

const hhmm = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });

function plusMinutes(time: string, minutes: number) {
  const [h, m] = time.split(":").map(Number);
  const total = ((h! * 60 + m! + minutes) % 1440 + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export default function SchedulePage() {
  const [date, setDate] = useState(todayISO());
  const [session, setSession] = useState<Session | null>(null);
  const [startTime, setStartTime] = useState("22:30");
  const [endTime, setEndTime] = useState("23:00");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);

  useEffect(() => {
    setSession(null);
    setResult(null);
    api(`/api/schedule?date=${date}`)
      .then((r) => r.json())
      .then((d) => {
        setSession(d.session);
        if (d.session) {
          setStartTime(hhmm(d.session.window_start));
          setEndTime(hhmm(d.session.window_end));
        }
      });
  }, [date]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setResult(null);
    try {
      const res = await api("/api/schedule", { method: "POST", body: JSON.stringify({ date, startTime, endTime }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save the override");
      setSession(data.session);
      setResult({ kind: "ok", text: `Bed check on ${fmtDate(date)} now runs ${startTime}–${endTime}, late until ${plusMinutes(endTime, 30)}.` });
    } catch (err) {
      setResult({ kind: "bad", text: err instanceof Error ? err.message : "Could not save the override" });
    } finally {
      setSaving(false);
    }
  }

  const weekend = [0, 6].includes(new Date(`${date}T12:00:00`).getDay());

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Schedule" }]}
        title="Bed check schedule"
        description="Bed check runs at fixed times each night. Set an override only for a date that needs different times, such as a late exercise or a public holiday."
      />

      <div className="c-split">
        <div className="space-y-5 min-w-0">
          <Card
            title={`Bed check for ${new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`}
            subtitle={weekend ? "Weekend" : "Weekday"}
            actions={
              session ? (
                session.is_manual_override ? <Badge tone="amber">Override in effect</Badge> : <Badge tone="green" plain>Default schedule</Badge>
              ) : undefined
            }
            bodyClass=""
          >
            <div className="c-toolbar">
              <label>
                <span>Date</span>
                <input type="date" className="c-input c-input--sm" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
              </label>
              <button type="button" className="c-btn c-btn--sm" onClick={() => setDate(todayISO())}>Today</button>
            </div>
            <table className="c-table">
              <thead>
                <tr><th>Period</th><th>From</th><th>To</th><th>Length</th><th>Recorded as</th></tr>
              </thead>
              <tbody>
                {session ? (
                  <>
                    <tr>
                      <td className="font-semibold">On-time window</td>
                      <td className="num">{fmtTime(session.window_start)}</td>
                      <td className="num">{fmtTime(session.window_end)}</td>
                      <td className="num dim">{Math.round((Date.parse(session.window_end) - Date.parse(session.window_start)) / 60000)} min</td>
                      <td><Badge tone="green">Present</Badge></td>
                    </tr>
                    <tr>
                      <td className="font-semibold">Late window</td>
                      <td className="num">{fmtTime(session.window_end)}</td>
                      <td className="num">{fmtTime(session.late_window_end)}</td>
                      <td className="num dim">{Math.round((Date.parse(session.late_window_end) - Date.parse(session.window_end)) / 60000)} min</td>
                      <td><Badge tone="amber">Late</Badge></td>
                    </tr>
                    <tr>
                      <td className="font-semibold">After the late window</td>
                      <td className="num">{fmtTime(session.late_window_end)}</td>
                      <td className="dim">—</td>
                      <td className="dim">—</td>
                      <td><Badge tone="red">Absent</Badge> <span className="dim text-[12px]">after evaluation</span></td>
                    </tr>
                  </>
                ) : (
                  <tr><td colSpan={5}><div className="c-skeleton" style={{ width: "50%" }} /></td></tr>
                )}
              </tbody>
            </table>
          </Card>

          <Card title="Standing schedule" subtitle="Used for every date without an override" bodyClass="">
            <table className="c-table">
              <thead>
                <tr><th>Days</th><th>Window</th><th>Late until</th><th>Applies</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td className="font-semibold">Weekdays</td>
                  <td className="num">22:30 – 23:00</td>
                  <td className="num">23:30</td>
                  <td className="dim">Monday to Friday</td>
                </tr>
                <tr>
                  <td className="font-semibold">Weekends</td>
                  <td className="num">23:00 – 23:30</td>
                  <td className="num">00:00</td>
                  <td className="dim">Saturday and Sunday</td>
                </tr>
              </tbody>
            </table>
          </Card>
        </div>

        <form onSubmit={submit}>
          <Card
            title="Override this date"
            subtitle={fmtDate(date)}
            footer={
              <button type="submit" className="c-btn c-btn--primary c-btn--block" disabled={saving}>
                <Icon name="clock" /> {saving ? "Saving…" : "Save override"}
              </button>
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Opens" required>
                  <input type="time" required className="c-input" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </Field>
                <Field label="On time until" required>
                  <input type="time" required className="c-input" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
                </Field>
              </div>
              <Alert kind="info">
                A 30-minute late window follows automatically, until <b className="num">{plusMinutes(endTime, 30)}</b>.
              </Alert>
              {result && <Alert kind={result.kind}>{result.text}</Alert>}
            </div>
          </Card>
        </form>
      </div>
    </>
  );
}
