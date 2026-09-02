"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";

interface TraineeRow {
  id: number;
  svc_no: string;
  name: string;
  rank_name: string;
  room_no: string;
  gender: string;
  current_status: string;
}

const STATUS_COLOR: Record<string, string> = {
  PRESENT: "var(--tts-status-present)",
  LATE: "var(--tts-status-late)",
  GUARD: "var(--tts-steel)",
  PASS: "var(--tts-steel)",
  SICK: "var(--tts-steel)",
  ON_MISSION: "var(--tts-steel)",
  ON_RECESS: "var(--tts-steel)",
  ABSENT: "var(--tts-status-absent)",
  DESERTER: "var(--tts-status-deserter)",
  UNKNOWN: "var(--tts-text-faint)",
};

export default function TraineesPage() {
  const [trainees, setTrainees] = useState<TraineeRow[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api("/api/trainees")
      .then((r) => r.json())
      .then((d) => setTrainees(d.trainees || []))
      .finally(() => setLoading(false));
  }, []);

  const filtered = trainees.filter(
    (t) =>
      t.name.toLowerCase().includes(q.toLowerCase()) ||
      t.svc_no.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="max-w-4xl font-mono">
      <div className="flex items-baseline justify-between mb-6">
        <div>
          <p className="tts-label mb-1">ROSTER // ALL PERSONNEL</p>
          <h1 className="text-[16px] tracking-wide" style={{ color: "var(--tts-text)" }}>
            {trainees.length} TRAINEES REGISTERED
          </h1>
        </div>
        <Link
          href="/admin/trainees/new"
          className="px-4 py-2 text-[11px] tracking-wide"
          style={{ background: "var(--tts-copper)", color: "var(--tts-ink)" }}
        >
          + REGISTER
        </Link>
      </div>

      <div
        className="flex items-center gap-2 border px-3 py-2 mb-4 text-[11px]"
        style={{ borderColor: "var(--tts-border)", color: "var(--tts-text-faint)" }}
      >
        <SearchIcon />
        <input
          placeholder="SEARCH NAME / SVC NO"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full bg-transparent outline-none tracking-wide"
          style={{ color: "var(--tts-text)" }}
        />
      </div>

      {loading ? (
        <p className="text-[11px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
          LOADING…
        </p>
      ) : (
        <div className="border overflow-hidden" style={{ borderColor: "var(--tts-border)" }}>
          <table className="w-full text-[12px]">
            <thead>
              <tr style={{ borderBottom: "1px solid var(--tts-border)" }}>
                <Th>NAME</Th>
                <Th>SVC NO</Th>
                <Th>RANK</Th>
                <Th>QTRS</Th>
                <Th>STATUS</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t, i) => (
                <tr
                  key={t.id}
                  className="cursor-pointer"
                  style={{
                    borderBottom: "1px solid var(--tts-panel-raised)",
                    background: i % 2 === 1 ? "var(--tts-panel)" : "transparent",
                  }}
                >
                  <td className="px-3 py-2.5">
                    <Link
                      href={`/admin/trainees/${t.id}`}
                      className="hover:underline tracking-wide"
                      style={{ color: "var(--tts-text)" }}
                    >
                      {t.name.toUpperCase()}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5" style={{ color: "var(--tts-text-dim)" }}>
                    {t.svc_no}
                  </td>
                  <td className="px-3 py-2.5" style={{ color: "var(--tts-text-dim)" }}>
                    {t.rank_name.toUpperCase()}
                  </td>
                  <td className="px-3 py-2.5" style={{ color: "var(--tts-text-dim)" }}>
                    {t.room_no}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className="text-[10px] tracking-wide px-2 py-0.5 border"
                      style={{
                        color: STATUS_COLOR[t.current_status] || "var(--tts-text-faint)",
                        borderColor: `${STATUS_COLOR[t.current_status] || "var(--tts-text-faint)"}55`,
                      }}
                    >
                      {t.current_status}
                    </span>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-6 text-center text-[11px] tracking-wide"
                    style={{ color: "var(--tts-text-faint)" }}
                  >
                    NO TRAINEES FOUND.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th
      className="text-left px-3 py-2 text-[9.5px] tracking-wide font-normal"
      style={{ color: "var(--tts-text-faint)" }}
    >
      {children}
    </th>
  );
}

function SearchIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.8" />
      <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
