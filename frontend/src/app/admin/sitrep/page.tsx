"use client";

import { useState } from "react";
import { api } from "@/lib/api";

export default function SitrepPage() {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [morale, setMorale] = useState("High");
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function generate() {
    setLoading(true);
    try {
      const res = await api(`/api/sitrep?date=${date}&morale=${encodeURIComponent(morale)}`);
      const data = await res.json();
      setText(data.text);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl font-mono">
      <p className="tts-label mb-1">REPORTING</p>
      <h1 className="text-[16px] tracking-wide mb-2" style={{ color: "var(--tts-text)" }}>
        SITREP REPORT
      </h1>
      <p className="text-[11px] tracking-wide leading-relaxed mb-6" style={{ color: "var(--tts-text-faint)" }}>
        GENERATED AUTOMATICALLY FROM TODAY&apos;S ATTENDANCE RECORDS, IN THE CAMP&apos;S REQUIRED FORMAT.
      </p>

      <div className="flex gap-4 items-end mb-6">
        <div>
          <label className="tts-label block mb-1.5">DATE</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="border px-3 py-2 bg-transparent text-[13px]"
            style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
          />
        </div>
        <div>
          <label className="tts-label block mb-1.5">MORALE</label>
          <select
            value={morale}
            onChange={(e) => setMorale(e.target.value)}
            className="border px-3 py-2 bg-transparent text-[13px]"
            style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
          >
            <option>High</option>
            <option>Satisfactory</option>
            <option>Low</option>
          </select>
        </div>
        <button
          onClick={generate}
          disabled={loading}
          className="px-4 py-2 text-[11px] tracking-wide disabled:opacity-60"
          style={{ background: "var(--tts-copper)", color: "var(--tts-ink)" }}
        >
          {loading ? "GENERATING…" : "GENERATE SITREP"}
        </button>
      </div>

      {text && (
        <pre
          className="border p-6 font-mono text-[13px] whitespace-pre-wrap"
          style={{ borderColor: "var(--tts-border)", background: "#f7f7f2", color: "#16212c" }}
        >
          {text}
        </pre>
      )}
    </div>
  );
}
