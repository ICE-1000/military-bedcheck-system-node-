"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";

export default function AdminDashboard() {
  const [session, setSession] = useState<any>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalMsg, setEvalMsg] = useState<string | null>(null);

  useEffect(() => {
    api("/api/schedule").then((r) => r.json()).then((d) => setSession(d.session));
  }, []);

  async function runEvaluation() {
    setEvaluating(true);
    setEvalMsg(null);
    try {
      const res = await api("/api/bedcheck/evaluate-absentees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Evaluation failed");
      setEvalMsg(`${data.evaluated} TRAINEE(S) EVALUATED WITHOUT A SCAN.`);
    } catch (err) {
      setEvalMsg((err instanceof Error ? err.message : "Evaluation failed").toUpperCase());
    } finally {
      setEvaluating(false);
    }
  }

  return (
    <div className="max-w-3xl font-mono">
      <p className="tts-label mb-1">OVERVIEW</p>
      <h1 className="text-[17px] tracking-wide mb-8" style={{ color: "var(--tts-text)" }}>
        DASHBOARD
      </h1>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8">
        <QuickLink href="/admin/trainees/new" title="REGISTER TRAINEE" desc="ADD TRAINEE, ENROLL BIOMETRICS" />
        <QuickLink href="/admin/schedule" title="SCHEDULE" desc="VIEW / OVERRIDE TODAY'S WINDOW" />
        <QuickLink href="/admin/sitrep" title="SITREP" desc="GENERATE TODAY'S REPORT" />
      </div>

      {session && (
        <div className="border p-5 mb-4" style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}>
          <p className="tts-label mb-2">
            TODAY&apos;S SESSION &middot; {session.day_type}
          </p>
          <p className="text-[13px]" style={{ color: "var(--tts-text)" }}>
            WINDOW {new Date(session.window_start).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            {" – "}
            {new Date(session.window_end).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            {"  //  LATE UNTIL "}
            {new Date(session.late_window_end).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
          </p>
          {session.is_manual_override && (
            <p className="text-[10px] tracking-wide mt-2" style={{ color: "var(--tts-copper)" }}>
              MANUAL OVERRIDE IN EFFECT
            </p>
          )}
        </div>
      )}

      <div className="border p-5" style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}>
        <p className="text-[12px] leading-relaxed mb-4" style={{ color: "var(--tts-text-dim)" }}>
          ONCE TODAY&apos;S LATE WINDOW HAS CLOSED, RUN ABSENTEE EVALUATION TO MARK TRAINEES WITH NO
          SCAN AS ABSENT (OR ESCALATE TO DESERTER ON THE 3RD UNEXPLAINED MISS).
        </p>
        <button
          onClick={runEvaluation}
          disabled={evaluating}
          className="px-4 py-2 text-[11px] tracking-wide disabled:opacity-60"
          style={{ background: "var(--tts-copper)", color: "var(--tts-ink)" }}
        >
          {evaluating ? "EVALUATING…" : "EVALUATE ABSENTEES NOW"}
        </button>
        {evalMsg && (
          <p className="text-[11px] tracking-wide mt-3" style={{ color: "var(--tts-text-dim)" }}>
            {evalMsg}
          </p>
        )}
      </div>
    </div>
  );
}

function QuickLink({ href, title, desc }: { href: string; title: string; desc: string }) {
  return (
    <Link
      href={href}
      className="block border p-4 transition-colors hover:border-[var(--tts-copper)]"
      style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
    >
      <p className="text-[12px] tracking-wide" style={{ color: "var(--tts-text)" }}>{title}</p>
      <p className="text-[9.5px] tracking-wide mt-1.5" style={{ color: "var(--tts-text-faint)" }}>
        {desc}
      </p>
    </Link>
  );
}
