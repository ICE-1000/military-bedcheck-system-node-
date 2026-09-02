"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface TraineeOption {
  id: number;
  name: string;
  svc_no: string;
}

const FLAG_TYPES = [
  { value: "GUARD", label: "GUARD (ON DUTY)" },
  { value: "PASS", label: "PASS" },
  { value: "SICK", label: "SICK" },
  { value: "ON_MISSION", label: "ON MISSION" },
  { value: "ON_RECESS", label: "ON RECESS" },
];

export default function FlagsPage() {
  const [trainees, setTrainees] = useState<TraineeOption[]>([]);
  const [active, setActive] = useState<any[]>([]);
  const [form, setForm] = useState({
    traineeId: "",
    flagType: "GUARD",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function loadAll() {
    const [tRes, fRes] = await Promise.all([api("/api/trainees"), api("/api/flags")]);
    const tData = await tRes.json();
    const fData = await fRes.json();
    setTrainees(tData.trainees || []);
    setActive(fData.flags || []);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await api("/api/flags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, traineeId: Number(form.traineeId) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.formErrors?.[0] || "Could not save flag");
      setMsg("FLAG RECORDED.");
      loadAll();
    } catch (err) {
      setMsg((err instanceof Error ? err.message : "Could not save flag").toUpperCase());
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl font-mono">
      <p className="tts-label mb-1">STATUS FLAGS</p>
      <h1 className="text-[16px] tracking-wide mb-2" style={{ color: "var(--tts-text)" }}>
        DUTY / PASS / SICK / MISSION / RECESS
      </h1>
      <p className="text-[11px] tracking-wide leading-relaxed mb-6" style={{ color: "var(--tts-text-faint)" }}>
        TRAINEES WITH AN ACTIVE FLAG COVERING TODAY ARE AUTOMATICALLY MARKED ACCORDINGLY AT BED
        CHECK, EVEN WITHOUT A FINGERPRINT SCAN.
      </p>

      <form
        onSubmit={submit}
        className="border p-6 space-y-4 mb-8"
        style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
      >
        <div>
          <label className="tts-label block mb-1.5">TRAINEE</label>
          <select
            required
            className="w-full border px-3 py-2 bg-transparent text-[13px]"
            style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
            value={form.traineeId}
            onChange={(e) => setForm({ ...form, traineeId: e.target.value })}
          >
            <option value="">SELECT TRAINEE…</option>
            {trainees.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name.toUpperCase()} ({t.svc_no})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="tts-label block mb-1.5">FLAG TYPE</label>
          <select
            className="w-full border px-3 py-2 bg-transparent text-[13px]"
            style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
            value={form.flagType}
            onChange={(e) => setForm({ ...form, flagType: e.target.value })}
          >
            {FLAG_TYPES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-4">
          <div className="flex-1">
            <label className="tts-label block mb-1.5">START DATE</label>
            <input
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className="w-full border px-3 py-2 bg-transparent text-[13px]"
              style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
            />
          </div>
          <div className="flex-1">
            <label className="tts-label block mb-1.5">END DATE</label>
            <input
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              className="w-full border px-3 py-2 bg-transparent text-[13px]"
              style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-[11px] tracking-wide disabled:opacity-60"
          style={{ background: "var(--tts-copper)", color: "var(--tts-ink)" }}
        >
          {saving ? "SAVING…" : "SAVE FLAG"}
        </button>
        {msg && (
          <p className="text-[11px] tracking-wide" style={{ color: "var(--tts-text-dim)" }}>
            {msg}
          </p>
        )}
      </form>

      <p className="tts-label mb-2">ACTIVE TODAY</p>
      <div className="border overflow-hidden" style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}>
        <table className="w-full text-[12px]">
          <tbody>
            {active.map((f: any) => (
              <tr key={f.id} style={{ borderTop: "1px solid var(--tts-panel-raised)" }}>
                <td className="px-3 py-2.5 tracking-wide" style={{ color: "var(--tts-text)" }}>{f.flag_type}</td>
                <td className="px-3 py-2.5" style={{ color: "var(--tts-text-dim)" }}>
                  {f.start_date} → {f.end_date}
                </td>
              </tr>
            ))}
            {active.length === 0 && (
              <tr>
                <td className="px-3 py-4 text-[11px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
                  NO ACTIVE FLAGS TODAY.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
