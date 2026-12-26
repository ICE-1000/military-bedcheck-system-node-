"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { DataTable, type Column } from "@/components/console/DataTable";
import { Icon } from "@/components/console/Icon";
import { Alert, Badge, Card, Field, FilterSelect, Kpi, PageHeader, SearchBox } from "@/components/console/ui";

interface NetworkRow {
  id: number;
  cidr: string;
  label: string;
  created_at: string;
}

const family = (cidr: string) => (cidr.includes(":") ? "IPv6" : "IPv4");
const prefix = (cidr: string) => Number(cidr.split("/")[1] ?? (cidr.includes(":") ? 128 : 32));
const isSingle = (cidr: string) => prefix(cidr) === (cidr.includes(":") ? 128 : 32);
function size(cidr: string): string {
  if (isSingle(cidr)) return "1 address";
  const bits = (cidr.includes(":") ? 128 : 32) - prefix(cidr);
  return bits > 24 ? `2^${bits} addresses` : `${(2 ** bits).toLocaleString()} addresses`;
}

export default function NetworkPage() {
  const [networks, setNetworks] = useState<NetworkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ cidr: "", label: "" });
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [myIp, setMyIp] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [fam, setFam] = useState("");
  const [kind, setKind] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const data = await api("/api/network").then((r) => r.json());
      setNetworks(data.networks || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    api("/api/network/my-ip").then((r) => r.json()).then((d) => setMyIp(d.ip)).catch(() => undefined);
  }, [loadAll]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return networks.filter(
      (n) =>
        (!needle || `${n.label} ${n.cidr}`.toLowerCase().includes(needle)) &&
        (!fam || family(n.cidr) === fam) &&
        (!kind || (kind === "single") === isSingle(n.cidr))
    );
  }, [networks, q, fam, kind]);

  function applyMyIp() {
    if (!myIp) return;
    setForm({ ...form, cidr: `${myIp}/${myIp.includes(":") ? "128" : "32"}` });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setResult(null);
    try {
      const res = await api("/api/network", { method: "POST", body: JSON.stringify(form) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.formErrors?.[0] || data.error || "Could not save the network");
      setResult({ kind: "ok", text: `${form.label} (${form.cidr}) added to the allowlist.` });
      setForm({ cidr: "", label: "" });
      loadAll();
    } catch (err) {
      setResult({ kind: "bad", text: err instanceof Error ? err.message : "Could not save the network" });
    } finally {
      setSaving(false);
    }
  }

  async function remove(n: NetworkRow) {
    if (!confirm(`Remove ${n.label} (${n.cidr}) from the allowlist? Devices on it will no longer be able to scan in.`)) return;
    await api(`/api/network/${n.id}`, { method: "DELETE" });
    loadAll();
  }

  const myIpAllowed = myIp && networks.some((n) => n.cidr.split("/")[0] === myIp);

  const columns: Column<NetworkRow>[] = [
    { key: "label", header: "Network", sort: (n) => n.label, cell: (n) => <span className="font-semibold">{n.label}</span> },
    { key: "cidr", header: "Address range (CIDR)", sort: (n) => n.cidr, cell: (n) => <span className="mono">{n.cidr}</span> },
    { key: "fam", header: "Protocol", sort: (n) => family(n.cidr), cell: (n) => <Badge tone="grey" plain>{family(n.cidr)}</Badge> },
    { key: "size", header: "Covers", sort: (n) => -prefix(n.cidr), cell: (n) => <span className="dim">{size(n.cidr)}</span> },
    { key: "added", header: "Added", sort: (n) => n.created_at, cell: (n) => <span className="dim num">{fmtDateTime(n.created_at)}</span> },
    {
      key: "act", header: "", align: "right",
      cell: (n) => (
        <button type="button" className="c-btn c-btn--sm c-btn--danger" onClick={() => remove(n)}>
          <Icon name="trash" /> Remove
        </button>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Network access" }]}
        title="Network access"
        description="Fingerprint scans are accepted only from these networks, so trainees must be on camp Wi-Fi to scan in. This stops anyone scanning in from off camp."
      />

      {!loading && networks.length === 0 && (
        <div className="mb-4">
          <Alert kind="warn">
            <strong>The restriction is off.</strong> No networks are listed, so a scan is accepted from anywhere. Add the camp
            network below to turn it on.
          </Alert>
        </div>
      )}

      <div className="c-kpis">
        <Kpi label="Approved networks" value={loading ? "–" : networks.length} tone="#14502a" />
        <Kpi label="Restriction" value={networks.length ? "On" : "Off"} tone={networks.length ? "#1e7a3e" : "#c98200"}
          note={networks.length ? "Scans limited to listed networks" : "Scans accepted from anywhere"} />
        <Kpi label="This computer's address" value={<span className="mono text-[17px]">{myIp ?? "—"}</span>} tone="#1d4b75"
          note={myIp ? (myIpAllowed ? "On the allowlist" : "Not on the allowlist") : "Detecting…"} />
      </div>

      <div className="c-split">
        <Card title="Approved networks" bodyClass="">
          <div className="c-toolbar">
            <div className="grow"><SearchBox value={q} onChange={setQ} placeholder="Search name or address" /></div>
            <FilterSelect label="Protocol" value={fam} onChange={setFam} options={[{ value: "IPv4", label: "IPv4" }, { value: "IPv6", label: "IPv6" }]} />
            <FilterSelect label="Type" value={kind} onChange={setKind} options={[{ value: "single", label: "Single address" }, { value: "range", label: "Address range" }]} />
          </div>
          <DataTable
            rows={filtered}
            columns={columns}
            rowKey={(n) => n.id}
            loading={loading}
            noun="network"
            initialSort={{ key: "label", dir: "asc" }}
            emptyTitle={networks.length ? "No networks match these filters" : "No networks approved yet"}
            emptyText={networks.length ? "" : "Scans are accepted from anywhere until one is added."}
          />
        </Card>

        <form onSubmit={submit}>
          <Card
            title="Add a network"
            footer={
              <button type="submit" className="c-btn c-btn--primary c-btn--block" disabled={saving}>
                <Icon name="plus" /> {saving ? "Saving…" : "Add to allowlist"}
              </button>
            }
          >
            <div className="space-y-4">
              <Field label="Name" required>
                <input required className="c-input" placeholder="e.g. Camp Gamma main Wi-Fi" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
              </Field>
              <Field label="Address range (CIDR)" required hint="A whole network, e.g. 105.161.10.0/24. One IPv4 address ends /32; one IPv6 address ends /128.">
                <input required className="c-input mono" placeholder="105.161.10.0/24" value={form.cidr} onChange={(e) => setForm({ ...form, cidr: e.target.value })} />
              </Field>
              {myIp && (
                <div className="c-alert c-alert--info">
                  <Icon name="info" />
                  <div>
                    This computer is reaching the server from <b className="mono">{myIp}</b>.{" "}
                    <button type="button" className="c-link" onClick={applyMyIp}>Use this address</button>
                    <p className="mt-1 text-[12.5px]">For the whole camp Wi-Fi rather than one device, ask the network administrator for the camp&apos;s address range.</p>
                  </div>
                </div>
              )}
              {result && <Alert kind={result.kind}>{result.text}</Alert>}
            </div>
          </Card>
        </form>
      </div>
    </>
  );
}
