"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api } from "@/lib/api";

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
};

export default function TraineeDetailPage() {
  const params = useParams();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api(`/api/trainees/${params.id}`)
      .then((r) => r.json())
      .then(setData);
  }, [params.id]);

  if (!data)
    return (
      <p className="text-[11px] tracking-wide font-mono" style={{ color: "var(--tts-text-faint)" }}>
        LOADING…
      </p>
    );
  if (data.error)
    return (
      <p className="text-[11px] tracking-wide font-mono" style={{ color: "var(--tts-status-deserter)" }}>
        {data.error.toUpperCase()}
      </p>
    );

  const { trainee, history, flags } = data;

  return (
    <div className="max-w-2xl font-mono">
      <p className="tts-label mb-1">PERSONNEL FILE</p>
      <h1 className="text-[17px] tracking-wide" style={{ color: "var(--tts-text)" }}>
        {trainee.name.toUpperCase()}
      </h1>
      <p className="text-[11px] tracking-wide mb-8" style={{ color: "var(--tts-text-faint)" }}>
        {trainee.rank_name.toUpperCase()} &middot; SVC NO {trainee.svc_no} &middot; QTRS {trainee.room_no} &middot; {trainee.gender}
      </p>

      <Section title="ATTENDANCE HISTORY">
        {history.length === 0 ? (
          <Empty text="NO BED CHECK RECORDS YET." />
        ) : (
          <table className="w-full text-[12px]">
            <tbody>
              {history.map((h: any) => (
                <tr key={h.id} style={{ borderTop: "1px solid var(--tts-panel-raised)" }}>
                  <td className="px-3 py-2" style={{ color: "var(--tts-text-dim)" }}>{h.session_date}</td>
                  <td className="px-3 py-2" style={{ color: "var(--tts-text-faint)" }}>{h.day_type}</td>
                  <td className="px-3 py-2">
                    <span
                      className="text-[10px] tracking-wide px-2 py-0.5 border"
                      style={{
                        color: STATUS_COLOR[h.status] || "var(--tts-text-faint)",
                        borderColor: `${STATUS_COLOR[h.status] || "var(--tts-text-faint)"}55`,
                      }}
                    >
                      {h.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-[10px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
                    {h.scan_source || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="STATUS FLAGS — DUTY / PASS / SICK / MISSION / RECESS">
        {flags.length === 0 ? (
          <Empty text="NO FLAGS RECORDED." />
        ) : (
          <table className="w-full text-[12px]">
            <tbody>
              {flags.map((f: any) => (
                <tr key={f.id} style={{ borderTop: "1px solid var(--tts-panel-raised)" }}>
                  <td className="px-3 py-2 tracking-wide" style={{ color: "var(--tts-text)" }}>{f.flag_type}</td>
                  <td className="px-3 py-2" style={{ color: "var(--tts-text-dim)" }}>
                    {f.start_date} → {f.end_date}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-8">
      <p className="tts-label mb-2">{title}</p>
      <div className="border overflow-hidden" style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}>
        {children}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="px-3 py-4 text-[11px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
      {text}
    </p>
  );
}
