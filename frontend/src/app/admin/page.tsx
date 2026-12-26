"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { fmtDateTime, fmtTime, todayISO } from "@/lib/format";
import { STATUS_GROUPS, statusOf, type StatusGroup } from "@/lib/status";
import { BRIDGE_URL, enrolment, type BridgeHealth, type Session, type TraineeRow } from "@/lib/types";
import { DataTable, type Column } from "@/components/console/DataTable";
import { Icon } from "@/components/console/Icon";
import { Alert, Badge, Card, FilterSelect, Kpi, PageHeader, SearchBox, StatusBadge, optionsFrom } from "@/components/console/ui";

type Phase = "before" | "open" | "late" | "closed";

function phaseOf(s: Session, now: number): Phase {
  if (now < Date.parse(s.window_start)) return "before";
  if (now <= Date.parse(s.window_end)) return "open";
  if (now <= Date.parse(s.late_window_end)) return "late";
  return "closed";
}
const PHASE: Record<Phase, { label: string; tone: "grey" | "green" | "amber" | "blue" }> = {
  before: { label: "Not yet open", tone: "grey" },
  open: { label: "Open — on time", tone: "green" },
  late: { label: "Late window", tone: "amber" },
  closed: { label: "Closed", tone: "blue" },
};

export default function Dashboard() {
  const router = useRouter();
  const [trainees, setTrainees] = useState<TraineeRow[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [activeFlags, setActiveFlags] = useState(0);
  const [bridge, setBridge] = useState<BridgeHealth | null | "offline">(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());

  const [group, setGroup] = useState<"" | StatusGroup>("");
  const [q, setQ] = useState("");
  const [room, setRoom] = useState("");

  const [evaluating, setEvaluating] = useState(false);
  const [evalMsg, setEvalMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, s, f] = await Promise.all([
        api("/api/trainees").then((r) => r.json()),
        api("/api/schedule").then((r) => r.json()),
        api("/api/flags").then((r) => r.json()),
      ]);
      setTrainees(t.trainees || []);
      setSession(s.session ?? null);
      const today = todayISO();
      setActiveFlags((f.flags || []).filter((x: { start_date: string; end_date: string }) => x.start_date <= today && x.end_date >= today).length);
    } finally {
      setLoading(false);
    }
    fetch(`${BRIDGE_URL}/health`).then((r) => r.json()).then(setBridge).catch(() => setBridge("offline"));
  }, []);

  useEffect(() => {
    load();
    const refresh = setInterval(load, 30_000);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => { clearInterval(refresh); clearInterval(tick); };
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of trainees) {
      const g = statusOf(t.current_status).group;
      c[g] = (c[g] ?? 0) + 1;
    }
    return c;
  }, [trainees]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return trainees.filter(
      (t) =>
        (!group || statusOf(t.current_status).group === group) &&
        (!room || t.room_no === room) &&
        (!needle || `${t.name} ${t.svc_no}`.toLowerCase().includes(needle))
    );
  }, [trainees, group, room, q]);

  const attention = useMemo(
    () =>
      trainees
        .filter((t) => t.current_status === "AWOL" || t.current_status === "DESERTER" || t.unexplained_miss_count >= 2 || enrolment(t) === "none")
        .sort((a, b) => b.unexplained_miss_count - a.unexplained_miss_count),
    [trainees]
  );

  async function evaluate() {
    if (!confirm("Mark every trainee with no scan and no flag tonight as absent? 3 days absent in a row makes a trainee AWOL (Absent Without Leave); 21 days makes them a deserter.")) return;
    setEvaluating(true);
    setEvalMsg(null);
    try {
      const res = await api("/api/bedcheck/evaluate-absentees", { method: "POST", body: JSON.stringify({}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Evaluation failed");
      setEvalMsg({ kind: "ok", text: `${data.evaluated} trainee(s) without a scan were evaluated.` });
      load();
    } catch (err) {
      setEvalMsg({ kind: "bad", text: err instanceof Error ? err.message : "Evaluation failed" });
    } finally {
      setEvaluating(false);
    }
  }

  const phase = session ? phaseOf(session, now) : null;
  const total = trainees.length;
  const accounted = (counts.present ?? 0) + (counts.late ?? 0) + (counts.excused ?? 0);

  const columns: Column<TraineeRow>[] = [
    { key: "svc", header: "Service no", sort: (t) => t.svc_no, cell: (t) => <span className="mono">{t.svc_no}</span> },
    { key: "name", header: "Name", sort: (t) => t.name, cell: (t) => <span className="font-semibold">{t.name}</span> },
    { key: "rank", header: "Rank", sort: (t) => t.rank_name, cell: (t) => <span className="dim">{t.rank_name}</span> },
    { key: "room", header: "Room", sort: (t) => t.room_no, cell: (t) => t.room_no },
    { key: "status", header: "Status", sort: (t) => statusOf(t.current_status).label, cell: (t) => <StatusBadge status={t.current_status} /> },
    { key: "last", header: "Last scan", sort: (t) => t.last_scanned ?? "", cell: (t) => <span className="dim num">{fmtDateTime(t.last_scanned)}</span> },
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Bed check roll for ${new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}. Figures refresh every 30 seconds.`}
        actions={
          <>
            <Link href="/admin/sitrep" className="c-btn"><Icon name="report" /> Generate SITREP</Link>
            <Link href="/admin/trainees/new" className="c-btn c-btn--primary"><Icon name="userPlus" /> Register trainee</Link>
          </>
        }
      />

      <div className="c-kpis">
        <Kpi label="On the roll" value={loading ? "–" : total} note={`${accounted} accounted for`} tone="#14502a"
          onClick={() => setGroup("")} pressed={!group && total > 0} />
        {STATUS_GROUPS.map((g) => (
          <Kpi key={g.key} label={g.label} value={loading ? "–" : counts[g.key] ?? 0} tone={g.tone}
            note={total ? `${Math.round(((counts[g.key] ?? 0) / total) * 100)}%` : undefined}
            onClick={() => setGroup(group === g.key ? "" : g.key)} pressed={group === g.key} />
        ))}
      </div>

      <div className="c-split">
        <Card title="Tonight's roll" subtitle="Current status of every trainee. Select a row to open the record." bodyClass="">
          <div className="c-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={!group} onClick={() => setGroup("")}>All<span>{total}</span></button>
            {STATUS_GROUPS.map((g) => (
              <button key={g.key} type="button" role="tab" aria-selected={group === g.key} onClick={() => setGroup(g.key)}>
                {g.label}<span>{counts[g.key] ?? 0}</span>
              </button>
            ))}
          </div>
          <div className="c-toolbar">
            <div className="grow"><SearchBox value={q} onChange={setQ} placeholder="Search name or service number" /></div>
            <FilterSelect label="Room" value={room} onChange={setRoom} options={optionsFrom(trainees, (t) => t.room_no)} />
          </div>
          <DataTable
            rows={filtered}
            columns={columns}
            rowKey={(t) => t.id}
            loading={loading}
            noun="trainee"
            pageSize={10}
            initialSort={{ key: "room", dir: "asc" }}
            onRowClick={(t) => router.push(`/admin/trainees/${t.id}`)}
            emptyTitle={total ? "Nobody in this group" : "No trainees registered"}
            emptyText={total ? "" : <Link href="/admin/trainees/new" className="c-link">Register a trainee</Link>}
          />
        </Card>

        <div className="space-y-5">
          <Card
            title="Tonight's bed check"
            subtitle={session ? (session.day_type === "WEEKEND" ? "Weekend schedule" : "Weekday schedule") : "Loading…"}
            actions={phase ? <Badge tone={PHASE[phase].tone}>{PHASE[phase].label}</Badge> : undefined}
            footer={
              <span className="flex justify-between">
                {session?.is_manual_override ? "Times set by a Duty Officer" : "Default times"}
                <Link href="/admin/schedule" className="c-link">Change</Link>
              </span>
            }
          >
            {session ? (
              <>
                <dl className="c-dl num">
                  <dt>Window opens</dt><dd>{fmtTime(session.window_start)}</dd>
                  <dt>On time until</dt><dd>{fmtTime(session.window_end)}</dd>
                  <dt>Late until</dt><dd>{fmtTime(session.late_window_end)}</dd>
                </dl>
                <Timeline session={session} now={now} />
              </>
            ) : (
              <div className="c-skeleton" style={{ width: "60%" }} />
            )}
          </Card>

          <Card title="Roll call progress" subtitle={`${accounted} of ${total} trainees accounted for`}>
            <div className="c-bar" aria-hidden>
              {STATUS_GROUPS.map((g) => (
                <i key={g.key} style={{ width: total ? `${((counts[g.key] ?? 0) / total) * 100}%` : 0, background: g.tone }} />
              ))}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px]">
              {STATUS_GROUPS.map((g) => (
                <li key={g.key} className="flex items-center gap-2">
                  <i style={{ width: 10, height: 10, background: g.tone, borderRadius: 2, display: "inline-block" }} />
                  <span style={{ color: "var(--c-muted)" }}>{g.label}</span>
                  <b className="ml-auto num">{counts[g.key] ?? 0}</b>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12.5px]" style={{ color: "var(--c-muted)" }}>
              {activeFlags} status flag{activeFlags === 1 ? "" : "s"} active today. <Link href="/admin/flags" className="c-link">View flags</Link>
            </p>
          </Card>

          <Card
            title="Fingerprint reader"
            subtitle={bridge && bridge !== "offline" ? bridge.scanner ?? "USB reader" : "USB reader"}
            actions={
              bridge === null ? <Badge tone="grey">Checking</Badge>
              : bridge === "offline" ? <Badge tone="red">Offline</Badge>
              : bridge.scannerReady ? <Badge tone="green">Connected</Badge>
              : <Badge tone="red">Not connected</Badge>
            }
          >
            {bridge === "offline" ? (
              <p className="text-[13px]" style={{ color: "var(--c-muted)" }}>The reader software is not running on this computer. Start it with start-bedcheck.bat.</p>
            ) : bridge ? (
              <dl className="c-dl">
                <dt>Prints loaded</dt><dd className="num">{bridge.enrolled}</dd>
                <dt>Sync</dt><dd>{bridge.syncError ? <Badge tone="amber">Failed</Badge> : <Badge tone="green" plain>Up to date</Badge>}</dd>
                {!bridge.scannerReady && (<><dt>Detail</dt><dd className="text-[12px] font-normal">{bridge.detail}</dd></>)}
              </dl>
            ) : (
              <div className="c-skeleton" style={{ width: "50%" }} />
            )}
          </Card>

          <Card title="Absentee evaluation" subtitle="Run after the late window closes">
            <p className="text-[13px] mb-3" style={{ color: "var(--c-muted)" }}>
              Marks every trainee with no scan and no flag as absent. 3 days absent in a row makes a trainee AWOL (Absent Without Leave); 21 days makes them a deserter.
            </p>
            {phase && phase !== "closed" && (
              <div className="mb-3"><Alert kind="warn">The late window has not closed yet.</Alert></div>
            )}
            <button type="button" className="c-btn c-btn--block" onClick={evaluate} disabled={evaluating}>
              <Icon name="shield" /> {evaluating ? "Evaluating…" : "Evaluate absentees now"}
            </button>
            {evalMsg && <div className="mt-3"><Alert kind={evalMsg.kind}>{evalMsg.text}</Alert></div>}
          </Card>

          <Card title="Needs attention" subtitle="Deserters, AWOL, repeated absences, no fingerprint" bodyClass="">
            <table className="c-table">
              <tbody>
                {attention.slice(0, 6).map((t) => (
                  <tr key={t.id} className="clickable" onClick={() => router.push(`/admin/trainees/${t.id}`)}>
                    <td>
                      <span className="font-semibold">{t.name}</span>
                      <span className="sub">{t.svc_no} · Rm {t.room_no}</span>
                    </td>
                    <td className="r">
                      {t.current_status === "AWOL" || t.current_status === "DESERTER" ? <StatusBadge status={t.current_status} />
                        : t.unexplained_miss_count >= 2 ? <Badge tone="red">{t.unexplained_miss_count} misses</Badge>
                        : <Badge tone="amber">No fingerprint</Badge>}
                    </td>
                  </tr>
                ))}
                {!loading && attention.length === 0 && (
                  <tr><td className="c-empty"><strong>Nothing outstanding</strong>No trainee needs follow-up.</td></tr>
                )}
              </tbody>
            </table>
            {attention.length > 6 && (
              <div className="c-card__foot">
                <Link href="/admin/trainees" className="c-link">{attention.length - 6} more in the trainee register</Link>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function Timeline({ session, now }: { session: Session; now: number }) {
  const start = Date.parse(session.window_start);
  const end = Date.parse(session.window_end);
  const late = Date.parse(session.late_window_end);
  const span = late - start;
  const pos = Math.min(100, Math.max(0, ((now - start) / span) * 100));
  const onTime = ((end - start) / span) * 100;
  return (
    <div className="mt-4">
      <div className="relative">
        <div className="c-bar" style={{ height: 10 }}>
          <i style={{ width: `${onTime}%`, background: "#1e7a3e" }} />
          <i style={{ width: `${100 - onTime}%`, background: "#c98200" }} />
        </div>
        {now >= start && now <= late && (
          <span
            className="absolute"
            style={{ left: `calc(${pos}% - 1px)`, top: -4, width: 2, height: 18, background: "#18211a" }}
            title="Now"
          />
        )}
      </div>
      <div className="flex justify-between mt-1 text-[11.5px] num" style={{ color: "var(--c-faint)" }}>
        <span>{fmtTime(session.window_start)}</span>
        <span>{fmtTime(session.window_end)}</span>
        <span>{fmtTime(session.late_window_end)}</span>
      </div>
    </div>
  );
}
