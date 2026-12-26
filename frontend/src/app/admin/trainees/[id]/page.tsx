"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { daysInclusive, fmtDate, fmtTime, initials, todayISO } from "@/lib/format";
import { SCAN_SOURCE, STATUS, STATUS_GROUPS, flagLabel, statusOf } from "@/lib/status";
import { BRIDGE_URL, type TraineeRow } from "@/lib/types";
import { FingerprintPanel, type DuplicateOwner } from "@/components/console/FingerprintPanel";
import { DataTable, type Column } from "@/components/console/DataTable";
import { Icon } from "@/components/console/Icon";
import { Alert, Badge, Card, FilterSelect, Kpi, PageHeader, StatusBadge } from "@/components/console/ui";

interface HistoryRow {
  id: number;
  session_date: string;
  day_type: string;
  status: string;
  scan_source: string | null;
  timestamp_scanned: string | null;
  remarks: string | null;
}
interface TraineeFlag {
  id: number;
  flag_type: string;
  start_date: string;
  end_date: string;
}

const dateOnly = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : todayISOOf(new Date(v)));
function todayISOOf(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface Fingerprint {
  scannerEnrolledAt: string | null;
  deviceEnrolledAt: string | null;
}

export default function TraineeDetailPage() {
  const params = useParams();
  const router = useRouter();
  const [data, setData] = useState<{ trainee: TraineeRow; history: HistoryRow[]; flags: TraineeFlag[]; fingerprint?: Fingerprint } | null>(null);
  const [busy, setBusy] = useState<"print" | "trainee" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [fingerOwner, setFingerOwner] = useState<DuplicateOwner | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [dayType, setDayType] = useState("");
  const [source, setSource] = useState("");

  const load = useCallback(() => {
    api(`/api/trainees/${params.id}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Could not load this trainee");
        setData(d);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load this trainee"));
  }, [params.id]);

  useEffect(load, [load]);

  async function removeFingerprint() {
    if (!data) return;
    if (!window.confirm(`Remove ${data.trainee.name}'s fingerprint? They will not be able to scan in until it is enrolled again.`)) return;
    setBusy("print");
    setActionError(null);
    try {
      const res = await api(`/api/trainees/${data.trainee.id}/fingerprints`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not remove the fingerprint.");
      await fetch(`${BRIDGE_URL}/sync`, { method: "POST" }).catch(() => undefined);
      load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not remove the fingerprint.");
    } finally {
      setBusy(null);
    }
  }

  async function removeTrainee() {
    if (!data) return;
    const t = data.trainee;
    if (
      !window.confirm(
        `Remove ${t.rank_name} ${t.name} (${t.svc_no}) from the register?\n\nTheir fingerprint, flags and attendance history are deleted as well. This cannot be undone.`
      )
    )
      return;
    setBusy("trainee");
    setActionError(null);
    try {
      const res = await api(`/api/trainees/${t.id}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not remove the trainee.");
      await fetch(`${BRIDGE_URL}/sync`, { method: "POST" }).catch(() => undefined);
      router.push("/admin/trainees");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not remove the trainee.");
      setBusy(null);
    }
  }

  const history = useMemo(() => data?.history ?? [], [data]);
  const filtered = useMemo(
    () =>
      history.filter(
        (h) =>
          (!status || h.status === status) &&
          (!dayType || h.day_type === dayType) &&
          (!source || (h.scan_source ?? "") === source)
      ),
    [history, status, dayType, source]
  );
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const h of history) {
      const g = statusOf(h.status).group;
      c[g] = (c[g] ?? 0) + 1;
    }
    return c;
  }, [history]);

  if (error) {
    return (
      <>
        <PageHeader crumbs={[{ href: "/admin/trainees", label: "Trainees" }, { label: "Record" }]} title="Personnel record" />
        <Alert kind="bad">{error}</Alert>
      </>
    );
  }
  if (!data) {
    return (
      <>
        <PageHeader crumbs={[{ href: "/admin/trainees", label: "Trainees" }, { label: "Record" }]} title="Loading record…" />
        <Card><div className="c-skeleton" style={{ width: "40%" }} /></Card>
      </>
    );
  }

  const { trainee, flags } = data;
  const fp = data.fingerprint ?? { scannerEnrolledAt: null, deviceEnrolledAt: null };
  const hasPrint = Boolean(fp.scannerEnrolledAt || fp.deviceEnrolledAt);
  const today = todayISO();
  const attended = (counts.present ?? 0) + (counts.late ?? 0) + (counts.excused ?? 0);
  const rate = history.length ? Math.round((attended / history.length) * 100) : null;

  const columns: Column<HistoryRow>[] = [
    { key: "date", header: "Date", sort: (h) => dateOnly(h.session_date), cell: (h) => <span className="num">{fmtDate(h.session_date)}</span> },
    { key: "day", header: "Day type", sort: (h) => h.day_type, cell: (h) => <span className="dim">{h.day_type === "WEEKEND" ? "Weekend" : "Weekday"}</span> },
    { key: "status", header: "Status", sort: (h) => statusOf(h.status).label, cell: (h) => <StatusBadge status={h.status} /> },
    { key: "time", header: "Scanned at", sort: (h) => h.timestamp_scanned ?? "", cell: (h) => <span className="num">{fmtTime(h.timestamp_scanned)}</span> },
    { key: "src", header: "Method", sort: (h) => h.scan_source ?? "", cell: (h) => <span className="dim">{h.scan_source ? SCAN_SOURCE[h.scan_source] ?? h.scan_source : "—"}</span> },
    { key: "rem", header: "Remarks", cell: (h) => <span className="dim">{h.remarks || "—"}</span> },
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/admin/trainees", label: "Trainees" }, { label: trainee.svc_no }]}
        title="Personnel record"
        actions={
          <>
            <button
              type="button"
              className="c-btn"
              disabled={!history.length}
              onClick={() =>
                downloadCsv(
                  `attendance-${trainee.svc_no}.csv`,
                  ["Date", "Day type", "Status", "Scanned at", "Method", "Remarks"],
                  history.map((h) => [dateOnly(h.session_date), h.day_type, statusOf(h.status).label, fmtTime(h.timestamp_scanned), h.scan_source ? SCAN_SOURCE[h.scan_source] ?? h.scan_source : "", h.remarks ?? ""])
                )
              }
            >
              <Icon name="download" /> Export history
            </button>
            <Link href="/admin/flags" className="c-btn c-btn--primary">
              <Icon name="flag" /> Record a flag
            </Link>
            <button type="button" className="c-btn c-btn--danger" onClick={removeTrainee} disabled={busy !== null}>
              <Icon name="x" /> {busy === "trainee" ? "Removing…" : "Remove trainee"}
            </button>
          </>
        }
      />

      {actionError && <div className="mb-5"><Alert kind="bad">{actionError}</Alert></div>}
      {fingerOwner && (
        <div className="mb-5">
          <Alert kind="bad">
            <strong>Possible double registration.</strong> The finger just placed is already enrolled to{" "}
            <strong>{fingerOwner.name}</strong>{fingerOwner.svcNo ? ` (${fingerOwner.svcNo})` : ""}. If they are the same
            person, remove this record and keep the existing one.
            <div className="flex gap-2 mt-3 flex-wrap">
              <button type="button" className="c-btn c-btn--danger c-btn--sm" onClick={removeTrainee} disabled={busy !== null}>
                <Icon name="x" /> Remove this record
              </button>
              <Link href={`/admin/trainees/${fingerOwner.id}`} className="c-btn c-btn--sm">Open existing record</Link>
              <button type="button" className="c-btn c-btn--sm" onClick={() => setFingerOwner(null)}>Dismiss</button>
            </div>
          </Alert>
        </div>
      )}

      <Card className="mb-5" bodyClass="">
        <div className="flex flex-wrap items-center gap-5 p-5">
          <div
            className="grid place-items-center text-2xl font-bold"
            style={{ width: 72, height: 72, background: "var(--c-green-tint)", color: "var(--c-green)", border: "1px solid #c9dccf", borderRadius: 3 }}
            aria-hidden
          >
            {initials(trainee.name)}
          </div>
          <div className="flex-1 min-w-[220px]">
            <p className="text-[12px] uppercase tracking-wider" style={{ color: "var(--c-faint)" }}>{trainee.rank_name}</p>
            <p className="text-[21px] font-bold leading-tight">{trainee.name}</p>
            <div className="flex flex-wrap gap-2 mt-2">
              <StatusBadge status={trainee.current_status} />
              {trainee.unexplained_miss_count > 0 && (
                <Badge tone={trainee.unexplained_miss_count >= 2 ? "red" : "amber"}>
                  {trainee.unexplained_miss_count} unexplained miss{trainee.unexplained_miss_count === 1 ? "" : "es"}
                </Badge>
              )}
            </div>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-8 gap-y-2 text-[13.5px]">
            {[
              ["Service no", <span key="s" className="mono">{trainee.svc_no}</span>],
              ["Service", trainee.gender],
              ["Hostel", trainee.hostel ?? "—"],
              ["Room", trainee.room_no],
              ["Registered", fmtDate(trainee.created_at)],
            ].map(([k, v]) => (
              <div key={String(k)}>
                <dt className="text-[12px]" style={{ color: "var(--c-faint)" }}>{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      <div className="c-kpis">
        <Kpi label="Bed checks on record" value={history.length} note="Last 60 sessions" tone="#14502a" />
        <Kpi label="Attendance rate" value={rate === null ? "—" : `${rate}%`} note="Present, late or excused" tone="#14502a" />
        {STATUS_GROUPS.filter((g) => g.key !== "unknown").map((g) => (
          <Kpi key={g.key} label={g.label} value={counts[g.key] ?? 0} tone={g.tone} />
        ))}
      </div>

      <div className="c-split">
        <Card title="Attendance history" subtitle="Every bed check this trainee was on the roll for" bodyClass="">
          <div className="c-toolbar">
            <FilterSelect label="Status" value={status} onChange={setStatus}
              options={Object.entries(STATUS).filter(([k]) => k !== "UNKNOWN").map(([value, s]) => ({ value, label: s.label }))} />
            <FilterSelect label="Day type" value={dayType} onChange={setDayType}
              options={[{ value: "WEEKDAY", label: "Weekday" }, { value: "WEEKEND", label: "Weekend" }]} />
            <FilterSelect label="Method" value={source} onChange={setSource}
              options={Object.entries(SCAN_SOURCE).map(([value, label]) => ({ value, label }))} />
            {(status || dayType || source) && (
              <button type="button" className="c-btn c-btn--sm" onClick={() => { setStatus(""); setDayType(""); setSource(""); }}>
                <Icon name="x" /> Clear
              </button>
            )}
          </div>
          <DataTable
            rows={filtered}
            columns={columns}
            rowKey={(h) => h.id}
            noun="session"
            pageSize={10}
            initialSort={{ key: "date", dir: "desc" }}
            emptyTitle={history.length ? "No sessions match these filters" : "No bed checks recorded yet"}
            emptyText={history.length ? "" : "Records appear here after this trainee's first bed check."}
          />
        </Card>

        <div className="space-y-5 min-w-0">
        <Card
          title="Fingerprint"
          subtitle="One fingerprint per trainee"
          actions={hasPrint ? <Badge tone="green">Enrolled</Badge> : <Badge tone="amber">Not enrolled</Badge>}
          footer={
            hasPrint ? (
              <div className="flex items-center justify-between gap-3">
                <span>Remove it to enrol a different finger.</span>
                <button type="button" className="c-btn c-btn--danger c-btn--sm" onClick={removeFingerprint} disabled={busy !== null}>
                  <Icon name="x" /> {busy === "print" ? "Removing…" : "Remove fingerprint"}
                </button>
              </div>
            ) : undefined
          }
        >
          <dl className="c-dl">
            <dt>USB reader</dt>
            <dd>{fp.scannerEnrolledAt ? <>Enrolled <span className="num">{fmtDate(fp.scannerEnrolledAt)}</span></> : "—"}</dd>
            <dt>Device sensor</dt>
            <dd>{fp.deviceEnrolledAt ? <>Enrolled <span className="num">{fmtDate(fp.deviceEnrolledAt)}</span></> : "—"}</dd>
          </dl>
        </Card>
        {!hasPrint && (
          <FingerprintPanel
            traineeId={trainee.id}
            traineeName={trainee.name}
            onEnrolled={() => load()}
            onDuplicate={setFingerOwner}
          />
        )}
        <Card title="Status flags" subtitle="Guard, pass, sick, mission and recess" bodyClass="">
          <table className="c-table">
            <thead>
              <tr><th>Type</th><th>Period</th><th>State</th></tr>
            </thead>
            <tbody>
              {flags.map((f) => {
                const s = dateOnly(f.start_date);
                const e = dateOnly(f.end_date);
                const state = e < today ? "Ended" : s > today ? "Upcoming" : "Active";
                return (
                  <tr key={f.id}>
                    <td className="font-semibold">{flagLabel(f.flag_type)}</td>
                    <td className="num">
                      {fmtDate(s)} – {fmtDate(e)}
                      <span className="sub">{daysInclusive(s, e)} day{daysInclusive(s, e) === 1 ? "" : "s"}</span>
                    </td>
                    <td><Badge tone={state === "Active" ? "blue" : state === "Upcoming" ? "amber" : "grey"}>{state}</Badge></td>
                  </tr>
                );
              })}
              {flags.length === 0 && (
                <tr><td colSpan={3} className="c-empty"><strong>No flags recorded</strong>This trainee has never been flagged.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
        </div>
      </div>
    </>
  );
}
