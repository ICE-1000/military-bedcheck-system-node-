"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { fmtDate, fmtDateTime, todayISO } from "@/lib/format";
import { STATUS, STATUS_GROUPS, statusOf } from "@/lib/status";
import { enrolment, type TraineeRow } from "@/lib/types";
import { DataTable, type Column } from "@/components/console/DataTable";
import { Icon } from "@/components/console/Icon";
import { Alert, Badge, Card, FilterSelect, Kpi, PageHeader, SearchBox, StatusBadge, optionsFrom } from "@/components/console/ui";
import { SERVICE_LABEL } from "@/lib/hostels";

const nameKey = (n: string) => n.toLowerCase().split(/\s+/).filter(Boolean).sort().join(" ");
const svcKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function possibleDuplicates(trainees: TraineeRow[]): Set<number> {
  const seen = new Map<string, number[]>();
  for (const t of trainees) {
    for (const k of [`n:${nameKey(t.name)}`, `s:${svcKey(t.svc_no)}`]) seen.set(k, [...(seen.get(k) ?? []), t.id]);
  }
  const ids = new Set<number>();
  for (const group of seen.values()) if (group.length > 1) group.forEach((id) => ids.add(id));
  return ids;
}

const ENROL_LABEL = { both: "USB reader + device", scanner: "USB reader", device: "Device sensor", none: "Not enrolled" };

export default function TraineesPage() {
  const router = useRouter();
  const [trainees, setTrainees] = useState<TraineeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [group, setGroup] = useState("");
  const [rank, setRank] = useState("");
  const [room, setRoom] = useState("");
  const [hostel, setHostel] = useState("");
  const [gender, setGender] = useState("");
  const [enrol, setEnrol] = useState("");
  const [check, setCheck] = useState("");

  useEffect(() => {
    api("/api/trainees")
      .then((r) => r.json())
      .then((d) => setTrainees(d.trainees || []))
      .catch(() => setError("Could not load trainees. Check that the backend is running."))
      .finally(() => setLoading(false));
  }, []);

  const dupes = useMemo(() => possibleDuplicates(trainees), [trainees]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return trainees.filter((t) => {
      if (needle && !`${t.name} ${t.svc_no} ${t.room_no} ${t.hostel ?? ""}`.toLowerCase().includes(needle)) return false;
      if (status && t.current_status !== status) return false;
      if (group && statusOf(t.current_status).group !== group) return false;
      if (rank && t.rank_name !== rank) return false;
      if (hostel && t.hostel !== hostel) return false;
      if (room && t.room_no !== room) return false;
      if (gender && t.gender !== gender) return false;
      if (enrol === "enrolled" && enrolment(t) === "none") return false;
      if (enrol === "none" && enrolment(t) !== "none") return false;
      if (check === "duplicate" && !dupes.has(t.id)) return false;
      return true;
    });
  }, [trainees, q, status, group, rank, hostel, room, gender, enrol, check, dupes]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of trainees) {
      const g = statusOf(t.current_status).group;
      c[g] = (c[g] ?? 0) + 1;
    }
    return c;
  }, [trainees]);
  const notEnrolled = trainees.filter((t) => enrolment(t) === "none").length;
  const anyFilter = q || status || group || rank || hostel || room || gender || enrol || check;

  function clearFilters() {
    setQ(""); setStatus(""); setGroup(""); setRank(""); setHostel(""); setRoom(""); setGender(""); setEnrol(""); setCheck("");
  }

  function exportCsv() {
    downloadCsv(
      `trainees-${todayISO()}.csv`,
      ["Service no", "Name", "Rank", "Hostel", "Room", "Service", "Status", "Fingerprint", "Unexplained misses", "Last scan", "Registered"],
      filtered.map((t) => [
        t.svc_no, t.name, t.rank_name, t.hostel ?? "", t.room_no, t.gender, statusOf(t.current_status).label,
        ENROL_LABEL[enrolment(t)], t.unexplained_miss_count, fmtDateTime(t.last_scanned), fmtDate(t.created_at),
      ])
    );
  }

  const columns: Column<TraineeRow>[] = [
    {
      key: "svc", header: "Service no", width: "120px", sort: (t) => t.svc_no,
      cell: (t) => <span className="mono">{t.svc_no}</span>,
    },
    {
      key: "name", header: "Name", sort: (t) => t.name,
      cell: (t) => (
        <>
          <Link href={`/admin/trainees/${t.id}`} className="c-link" onClick={(e) => e.stopPropagation()}>
            {t.name}
          </Link>
          {dupes.has(t.id) && (
            <span className="ml-2"><Badge tone="red">Possible duplicate</Badge></span>
          )}
        </>
      ),
    },
    { key: "rank", header: "Rank", sort: (t) => t.rank_name, cell: (t) => t.rank_name },
    { key: "hostel", header: "Hostel", sort: (t) => t.hostel ?? "", cell: (t) => t.hostel ?? "—" },
    { key: "room", header: "Room", sort: (t) => t.room_no, cell: (t) => t.room_no },
    { key: "gender", header: "Service", sort: (t) => t.gender, cell: (t) => <span className="dim">{t.gender}</span> },
    { key: "status", header: "Status", sort: (t) => statusOf(t.current_status).label, cell: (t) => <StatusBadge status={t.current_status} /> },
    {
      key: "fp", header: "Fingerprint", sort: (t) => ENROL_LABEL[enrolment(t)],
      cell: (t) => {
        const e = enrolment(t);
        return e === "none" ? <Badge tone="amber">Not enrolled</Badge> : <Badge tone="green" plain>{ENROL_LABEL[e]}</Badge>;
      },
    },
    {
      key: "miss", header: "Misses", align: "right", sort: (t) => t.unexplained_miss_count,
      cell: (t) => (
        <span className="num" style={{ color: t.unexplained_miss_count >= 2 ? "var(--c-red)" : undefined, fontWeight: t.unexplained_miss_count ? 600 : undefined }}>
          {t.unexplained_miss_count}
        </span>
      ),
    },
    {
      key: "last", header: "Last scan", sort: (t) => t.last_scanned ?? "",
      cell: (t) => <span className="dim num">{fmtDateTime(t.last_scanned)}</span>,
    },
    {
      key: "reg", header: "Registered", sort: (t) => t.created_at,
      cell: (t) => <span className="dim num">{fmtDate(t.created_at)}</span>,
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Trainees" }]}
        title="Trainee register"
        description="Every trainee on the bed check roll, with their current status and fingerprint enrolment. Select a row to open the personnel record."
        actions={
          <>
            <button type="button" className="c-btn" onClick={exportCsv} disabled={!filtered.length}>
              <Icon name="download" /> Export CSV
            </button>
            <Link href="/admin/trainees/new" className="c-btn c-btn--primary">
              <Icon name="plus" /> Register trainee
            </Link>
          </>
        }
      />

      {error && <div className="mb-4"><Alert kind="bad">{error}</Alert></div>}

      <div className="c-kpis">
        <Kpi label="On the roll" value={loading ? "–" : trainees.length} note="Registered trainees" tone="#14502a"
          onClick={() => setGroup("")} pressed={!group && !!trainees.length} />
        {STATUS_GROUPS.filter((g) => !["awol", "deserter"].includes(g.key) || counts[g.key]).map((g) => (
          <Kpi key={g.key} label={g.label} value={loading ? "–" : counts[g.key] ?? 0} tone={g.tone}
            onClick={() => setGroup(group === g.key ? "" : g.key)} pressed={group === g.key}
            note={trainees.length ? `${Math.round(((counts[g.key] ?? 0) / trainees.length) * 100)}% of roll` : undefined} />
        ))}
      </div>

      {!loading && notEnrolled > 0 && (
        <div className="mb-4">
          <Alert kind="warn">
            <strong>{notEnrolled} trainee{notEnrolled === 1 ? " has" : "s have"} no fingerprint enrolled</strong> and
            cannot scan in.{" "}
            <button type="button" className="c-link" onClick={() => setEnrol("none")}>Show them</button>
          </Alert>
        </div>
      )}

      {!loading && dupes.size > 0 && (
        <div className="mb-4">
          <Alert kind="bad">
            <strong>{dupes.size} records look like the same person registered more than once</strong> (same name or
            service number). Open each record and remove the one that should not be there.{" "}
            <button type="button" className="c-link" onClick={() => setCheck("duplicate")}>Show them</button>
          </Alert>
        </div>
      )}

      <Card bodyClass="">
        <div className="c-toolbar">
          <div className="grow">
            <SearchBox value={q} onChange={setQ} placeholder="Search name, service number, hostel or room" />
          </div>
          <FilterSelect label="Status" value={status} onChange={setStatus}
            options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))} />
          <FilterSelect label="Rank" value={rank} onChange={setRank} options={optionsFrom(trainees, (t) => t.rank_name)} />
          <FilterSelect label="Hostel" value={hostel} onChange={(v) => { setHostel(v); setRoom(""); }}
            options={[{ value: "Beaver", label: "Beaver (ZWAF)" }, { value: "Chipmunk", label: "Chipmunk (ZAF)" }]} />
          <FilterSelect label="Room" value={room} onChange={setRoom}
            options={optionsFrom(trainees.filter((t) => !hostel || t.hostel === hostel), (t) => t.room_no)} />
          <FilterSelect label="Service" value={gender} onChange={setGender}
            options={[{ value: "ZAF", label: SERVICE_LABEL.ZAF }, { value: "ZWAF", label: SERVICE_LABEL.ZWAF }]} />
          <FilterSelect label="Fingerprint" value={enrol} onChange={setEnrol}
            options={[{ value: "enrolled", label: "Enrolled" }, { value: "none", label: "Not enrolled" }]} />
          <FilterSelect label="Register check" value={check} onChange={setCheck}
            options={[{ value: "duplicate", label: "Possible duplicates" }]} />
          {anyFilter && (
            <button type="button" className="c-btn c-btn--sm" onClick={clearFilters}>
              <Icon name="x" /> Clear
            </button>
          )}
        </div>
        <DataTable
          rows={filtered}
          columns={columns}
          rowKey={(t) => t.id}
          loading={loading}
          noun="trainee"
          initialSort={{ key: "name", dir: "asc" }}
          onRowClick={(t) => router.push(`/admin/trainees/${t.id}`)}
          emptyTitle={trainees.length ? "No trainees match these filters" : "No trainees registered yet"}
          emptyText={
            trainees.length ? (
              <button type="button" className="c-link" onClick={clearFilters}>Clear all filters</button>
            ) : (
              <Link href="/admin/trainees/new" className="c-link">Register the first trainee</Link>
            )
          }
        />
      </Card>
    </>
  );
}
