"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { daysInclusive, fmtDate, fmtDateTime, todayISO } from "@/lib/format";
import { FLAG_TYPES, flagLabel } from "@/lib/status";
import type { FlagRow, TraineeRow } from "@/lib/types";
import { DataTable, type Column } from "@/components/console/DataTable";
import { Icon } from "@/components/console/Icon";
import { Alert, Badge, Card, Field, FilterSelect, Kpi, PageHeader, SearchBox, optionsFrom } from "@/components/console/ui";

type FlagState = "Active" | "Upcoming" | "Ended";
const TYPE_TONE: Record<string, string> = {
  GUARD: "#1d4b75",
  PASS: "#2f6f8f",
  SICK: "#b3161b",
  ON_MISSION: "#14502a",
  ON_RECESS: "#8f5300",
};

export default function FlagsPage() {
  const today = todayISO();
  const [trainees, setTrainees] = useState<TraineeRow[]>([]);
  const [flags, setFlags] = useState<FlagRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ traineeId: "", flagType: "GUARD", startDate: today, endDate: today });
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);

  const [q, setQ] = useState("");
  const [state, setState] = useState<"" | FlagState>("Active");
  const [type, setType] = useState("");
  const [room, setRoom] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [tRes, fRes] = await Promise.all([api("/api/trainees"), api("/api/flags")]);
      setTrainees((await tRes.json()).trainees || []);
      setFlags((await fRes.json()).flags || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const stateOf = useCallback(
    (f: FlagRow): FlagState => (f.end_date < today ? "Ended" : f.start_date > today ? "Upcoming" : "Active"),
    [today]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return flags.filter(
      (f) =>
        (!needle || `${f.trainee_name} ${f.svc_no}`.toLowerCase().includes(needle)) &&
        (!state || stateOf(f) === state) &&
        (!type || f.flag_type === type) &&
        (!room || f.room_no === room)
    );
  }, [flags, q, state, type, room, stateOf]);

  const activeByType = useMemo(() => {
    const c: Record<string, number> = {};
    for (const f of flags) if (stateOf(f) === "Active") c[f.flag_type] = (c[f.flag_type] ?? 0) + 1;
    return c;
  }, [flags, stateOf]);
  const stateCount = (s: FlagState) => flags.filter((f) => stateOf(f) === s).length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.endDate < form.startDate) {
      setResult({ kind: "bad", text: "The end date is before the start date." });
      return;
    }
    setSaving(true);
    setResult(null);
    try {
      const res = await api("/api/flags", {
        method: "POST",
        body: JSON.stringify({ ...form, traineeId: Number(form.traineeId) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.formErrors?.[0] || data.error || "Could not save the flag");
      const t = trainees.find((x) => String(x.id) === form.traineeId);
      setResult({ kind: "ok", text: `${flagLabel(form.flagType)} recorded for ${t?.name ?? "the trainee"}, ${fmtDate(form.startDate)} to ${fmtDate(form.endDate)}.` });
      setForm({ ...form, traineeId: "" });
      loadAll();
    } catch (err) {
      setResult({ kind: "bad", text: err instanceof Error ? err.message : "Could not save the flag" });
    } finally {
      setSaving(false);
    }
  }

  const columns: Column<FlagRow>[] = [
    {
      key: "name", header: "Trainee", sort: (f) => f.trainee_name,
      cell: (f) => (
        <>
          <Link href={`/admin/trainees/${f.trainee_id}`} className="c-link">{f.trainee_name}</Link>
          <span className="sub">{f.rank_name}</span>
        </>
      ),
    },
    { key: "svc", header: "Service no", sort: (f) => f.svc_no, cell: (f) => <span className="mono">{f.svc_no}</span> },
    { key: "room", header: "Room", sort: (f) => f.room_no, cell: (f) => f.room_no },
    {
      key: "type", header: "Flag", sort: (f) => flagLabel(f.flag_type),
      cell: (f) => <span className="font-semibold" style={{ color: TYPE_TONE[f.flag_type] }}>{flagLabel(f.flag_type)}</span>,
    },
    { key: "from", header: "From", sort: (f) => f.start_date, cell: (f) => <span className="num">{fmtDate(f.start_date)}</span> },
    { key: "to", header: "To", sort: (f) => f.end_date, cell: (f) => <span className="num">{fmtDate(f.end_date)}</span> },
    { key: "days", header: "Days", align: "right", sort: (f) => daysInclusive(f.start_date, f.end_date), cell: (f) => <span className="num">{daysInclusive(f.start_date, f.end_date)}</span> },
    {
      key: "state", header: "State", sort: (f) => stateOf(f),
      cell: (f) => {
        const s = stateOf(f);
        return <Badge tone={s === "Active" ? "blue" : s === "Upcoming" ? "amber" : "grey"}>{s}</Badge>;
      },
    },
    {
      key: "by", header: "Authorised", sort: (f) => f.created_at,
      cell: (f) => (
        <>
          <span>{f.authorized_by_name ?? "—"}</span>
          <span className="sub num">{fmtDateTime(f.created_at)}</span>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Status flags" }]}
        title="Status flags"
        description="A trainee with a flag covering the date is marked with that status at bed check, without needing to scan, and is not counted absent."
        actions={
          <button
            type="button"
            className="c-btn"
            disabled={!filtered.length}
            onClick={() =>
              downloadCsv(
                `status-flags-${today}.csv`,
                ["Trainee", "Service no", "Rank", "Room", "Flag", "From", "To", "Days", "State", "Authorised by", "Recorded"],
                filtered.map((f) => [f.trainee_name, f.svc_no, f.rank_name, f.room_no, flagLabel(f.flag_type), f.start_date, f.end_date, daysInclusive(f.start_date, f.end_date), stateOf(f), f.authorized_by_name ?? "", fmtDateTime(f.created_at)])
              )
            }
          >
            <Icon name="download" /> Export CSV
          </button>
        }
      />

      <div className="c-kpis">
        <Kpi label="Active today" value={loading ? "–" : stateCount("Active")} tone="#1d4b75" note="Excused from bed check"
          onClick={() => setState("Active")} pressed={state === "Active"} />
        {FLAG_TYPES.map((t) => (
          <Kpi key={t.value} label={t.label} value={loading ? "–" : activeByType[t.value] ?? 0} tone={TYPE_TONE[t.value]} note="Active today"
            onClick={() => { setState("Active"); setType(type === t.value ? "" : t.value); }} pressed={state === "Active" && type === t.value} />
        ))}
      </div>

      <div className="c-split">
        <Card bodyClass="">
          <div className="c-tabs" role="tablist">
            {(["Active", "Upcoming", "Ended", ""] as const).map((s) => (
              <button key={s || "all"} type="button" role="tab" aria-selected={state === s} onClick={() => setState(s)}>
                {s || "All flags"}
                <span>{s ? stateCount(s) : flags.length}</span>
              </button>
            ))}
          </div>
          <div className="c-toolbar">
            <div className="grow">
              <SearchBox value={q} onChange={setQ} placeholder="Search trainee name or service number" />
            </div>
            <FilterSelect label="Flag" value={type} onChange={setType} options={FLAG_TYPES} />
            <FilterSelect label="Room" value={room} onChange={setRoom} options={optionsFrom(flags, (f) => f.room_no)} />
            {(q || type || room) && (
              <button type="button" className="c-btn c-btn--sm" onClick={() => { setQ(""); setType(""); setRoom(""); }}>
                <Icon name="x" /> Clear
              </button>
            )}
          </div>
          <DataTable
            rows={filtered}
            columns={columns}
            rowKey={(f) => f.id}
            loading={loading}
            noun="flag"
            initialSort={{ key: "from", dir: "desc" }}
            emptyTitle={flags.length ? "No flags match these filters" : "No flags recorded yet"}
            emptyText={flags.length ? "Try the All flags tab." : "Use the form to record the first one."}
          />
        </Card>

        <form onSubmit={submit}>
          <Card
            title="Record a flag"
            subtitle="Authorised under your name"
            footer={
              <button type="submit" className="c-btn c-btn--primary c-btn--block" disabled={saving}>
                <Icon name="flag" /> {saving ? "Saving…" : "Save flag"}
              </button>
            }
          >
            <div className="space-y-4">
              <Field label="Trainee" required>
                <select required className="c-input" value={form.traineeId} onChange={(e) => setForm({ ...form, traineeId: e.target.value })}>
                  <option value="">Select trainee…</option>
                  {[...trainees].sort((a, b) => a.name.localeCompare(b.name)).map((t) => (
                    <option key={t.id} value={t.id}>{t.name} · {t.svc_no} · Rm {t.room_no}</option>
                  ))}
                </select>
              </Field>
              <Field label="Flag type" required>
                <select className="c-input" value={form.flagType} onChange={(e) => setForm({ ...form, flagType: e.target.value })}>
                  {FLAG_TYPES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="From" required>
                  <input type="date" required className="c-input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
                </Field>
                <Field label="To" required>
                  <input type="date" required className="c-input" value={form.endDate} min={form.startDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
                </Field>
              </div>
              <p className="text-[12.5px]" style={{ color: "var(--c-muted)" }}>
                Covers {form.endDate >= form.startDate ? daysInclusive(form.startDate, form.endDate) : 0} night(s) of bed check, both dates included.
              </p>
              {result && <Alert kind={result.kind}>{result.text}</Alert>}
            </div>
          </Card>
        </form>
      </div>
    </>
  );
}
