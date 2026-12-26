"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { ROLE_LABEL, displayName, useMe, type Role } from "@/lib/session";
import { DataTable, type Column } from "@/components/console/DataTable";
import { Icon } from "@/components/console/Icon";
import { Alert, Badge, Card, Field, FilterSelect, Kpi, PageHeader, SearchBox } from "@/components/console/ui";

interface UserRow {
  id: number;
  username: string;
  rank: string | null;
  full_name: string | null;
  role: Role;
  active: boolean;
  last_login_at: string | null;
  created_at: string;
  created_by_name: string | null;
}

const EMPTY = { username: "", rank: "", fullName: "", role: "duty_officer" as Role, password: "", confirm: "" };

function generatePassword(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const all = letters + digits;
  const pick = (set: string) => set[crypto.getRandomValues(new Uint32Array(1))[0]! % set.length]!;
  const chars = [pick(letters), pick(letters), pick(digits), pick(digits), ...Array.from({ length: 8 }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join("");
}

const passwordProblem = (p: string) =>
  p.length < 8 ? "At least 8 characters." : !/[A-Za-z]/.test(p) || !/\d/.test(p) ? "Use letters and numbers." : null;

export default function UsersPage() {
  const me = useMe();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ kind: "ok" | "bad"; text: React.ReactNode } | null>(null);
  const [resetFor, setResetFor] = useState<UserRow | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetResult, setResetResult] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [ranks, setRanks] = useState<{ code: string; title: string }[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await api("/api/users");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load the accounts");
      setUsers(data.users);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load the accounts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (me.role !== "admin") return;
    load();
    api("/api/users/ranks").then((r) => r.json()).then((d) => setRanks(d.ranks ?? [])).catch(() => undefined);
  }, [load, me.role]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return users.filter(
      (u) =>
        (!needle || `${u.username} ${u.rank ?? ""} ${u.full_name ?? ""}`.toLowerCase().includes(needle)) &&
        (!role || u.role === role) &&
        (!status || (status === "active") === u.active)
    );
  }, [users, q, role, status]);

  if (me.role !== "admin") {
    return (
      <>
        <PageHeader crumbs={[{ label: "Users" }]} title="Users" />
        <Alert kind="warn">Only an administrator can manage console accounts. Ask an administrator if you need an account added or changed.</Alert>
      </>
    );
  }

  const counts = {
    admins: users.filter((u) => u.active && u.role === "admin").length,
    officers: users.filter((u) => u.active && u.role === "duty_officer").length,
    inactive: users.filter((u) => !u.active).length,
  };

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    const problem = passwordProblem(form.password);
    if (problem) return setResult({ kind: "bad", text: `Password: ${problem}` });
    if (form.password !== form.confirm) return setResult({ kind: "bad", text: "The two passwords do not match." });
    setSaving(true);
    try {
      const res = await api("/api/users", {
        method: "POST",
        body: JSON.stringify({ username: form.username.trim(), rank: form.rank, fullName: form.fullName.trim(), role: form.role, password: form.password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create the account");
      setResult({
        kind: "ok",
        text: (
          <>
            <strong>{form.rank} {form.fullName.trim()}</strong> ({form.username.trim()}) can now sign in as {form.role === "admin" ? "an administrator" : "a duty officer"}.
            Give them their username and password in person; they can change the password under My account.
          </>
        ),
      });
      setForm(EMPTY);
      setShowPassword(false);
      load();
    } catch (err) {
      setResult({ kind: "bad", text: err instanceof Error ? err.message : "Could not create the account" });
    } finally {
      setSaving(false);
    }
  }

  async function change(u: UserRow, changes: { role?: Role; active?: boolean }, question: string) {
    if (!window.confirm(question)) return;
    setRowError(null);
    const res = await api(`/api/users/${u.id}`, { method: "PATCH", body: JSON.stringify(changes) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setRowError(data.error || "Could not change the account");
    load();
  }

  async function submitReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetFor) return;
    const problem = passwordProblem(resetPassword);
    if (problem) return setResetResult({ kind: "bad", text: problem });
    const res = await api(`/api/users/${resetFor.id}/password`, { method: "POST", body: JSON.stringify({ password: resetPassword }) });
    const data = await res.json().catch(() => ({}));
    setResetResult(
      res.ok
        ? { kind: "ok", text: `Password changed. Give ${resetFor.username} the new password in person.` }
        : { kind: "bad", text: data.error || "Could not change the password" }
    );
  }

  function openReset(u: UserRow) {
    setResetFor(u);
    setResetPassword(generatePassword());
    setResetResult(null);
  }

  const columns: Column<UserRow>[] = [
    {
      key: "user", header: "Account", sort: (u) => u.username.toLowerCase(),
      cell: (u) => (
        <div>
          <span className="font-semibold mono">{u.username}</span>
          {u.id === me.userId && <span className="ml-2"><Badge tone="blue">You</Badge></span>}
          {u.full_name && <span className="sub">{displayName({ username: u.username, rank: u.rank, fullName: u.full_name })}</span>}
        </div>
      ),
    },
    {
      key: "role", header: "Role", sort: (u) => u.role,
      cell: (u) => <Badge tone={u.role === "admin" ? "green" : "grey"} plain={u.role !== "admin"}>{ROLE_LABEL[u.role]}</Badge>,
    },
    {
      key: "status", header: "Status", sort: (u) => (u.active ? 0 : 1),
      cell: (u) => (u.active ? <Badge tone="green" plain>Active</Badge> : <Badge tone="red">Deactivated</Badge>),
    },
    { key: "login", header: "Last sign-in", sort: (u) => u.last_login_at ?? "", cell: (u) => <span className="dim num">{u.last_login_at ? fmtDateTime(u.last_login_at) : "Never"}</span> },
    {
      key: "added", header: "Added", sort: (u) => u.created_at,
      cell: (u) => (
        <span className="dim num">
          {fmtDate(u.created_at)}
          {u.created_by_name && <span className="sub">by {u.created_by_name}</span>}
        </span>
      ),
    },
    {
      key: "act", header: "", align: "right",
      cell: (u) =>
        u.id === me.userId ? (
          <span className="dim text-[12.5px]">Change your password under My account</span>
        ) : (
          <div className="flex gap-2 justify-end flex-wrap">
            {u.active && (
              <button
                type="button"
                className="c-btn c-btn--sm"
                onClick={() =>
                  u.role === "admin"
                    ? change(u, { role: "duty_officer" }, `Make ${u.username} a duty officer? They will no longer be able to manage accounts.`)
                    : change(u, { role: "admin" }, `Make ${u.username} an administrator? They will be able to add, change and deactivate accounts, including yours.`)
                }
              >
                {u.role === "admin" ? "Make duty officer" : "Make admin"}
              </button>
            )}
            <button type="button" className="c-btn c-btn--sm" onClick={() => openReset(u)}>
              <Icon name="key" /> Reset password
            </button>
            {u.active ? (
              <button
                type="button"
                className="c-btn c-btn--sm c-btn--danger"
                onClick={() => change(u, { active: false }, `Deactivate ${u.username}? They are signed out at once and cannot sign in until reactivated. Their past actions stay on record.`)}
              >
                Deactivate
              </button>
            ) : (
              <button type="button" className="c-btn c-btn--sm" onClick={() => change(u, { active: true }, `Reactivate ${u.username}? They will be able to sign in again.`)}>
                Reactivate
              </button>
            )}
          </div>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Users" }]}
        title="Users"
        description="Everyone who can sign in to this console. Administrators can add accounts and change them; duty officers run bed check, register trainees and produce the SITREP."
      />

      {loadError && <div className="mb-4"><Alert kind="bad">{loadError}</Alert></div>}

      <div className="c-kpis">
        <Kpi label="Active accounts" value={loading ? "–" : counts.admins + counts.officers} tone="#14502a" />
        <Kpi label="Administrators" value={loading ? "–" : counts.admins} tone="#14502a" note="Can manage accounts" />
        <Kpi label="Duty officers" value={loading ? "–" : counts.officers} tone="#1d4b75" />
        <Kpi label="Deactivated" value={loading ? "–" : counts.inactive} tone={counts.inactive ? "#b3161b" : "#7a857c"} note="Cannot sign in" />
      </div>

      <div className="c-split">
        <Card title="Console accounts" bodyClass="">
          <div className="c-toolbar">
            <div className="grow"><SearchBox value={q} onChange={setQ} placeholder="Search username or name" /></div>
            <FilterSelect label="Role" value={role} onChange={setRole}
              options={[{ value: "admin", label: "Administrator" }, { value: "duty_officer", label: "Duty Officer" }]} />
            <FilterSelect label="Status" value={status} onChange={setStatus}
              options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Deactivated" }]} />
          </div>
          {rowError && <div className="px-4 pt-3"><Alert kind="bad">{rowError}</Alert></div>}
          <DataTable
            rows={filtered}
            columns={columns}
            rowKey={(u) => u.id}
            loading={loading}
            noun="account"
            initialSort={{ key: "role", dir: "asc" }}
            emptyTitle={users.length ? "No accounts match these filters" : "No accounts"}
          />
        </Card>

        <div className="space-y-5">
          {resetFor && (
            <form onSubmit={submitReset}>
              <Card
                title={`Reset password: ${resetFor.username}`}
                subtitle="Their old password stops working at once"
                actions={
                  <button type="button" className="c-btn c-btn--sm" onClick={() => setResetFor(null)} aria-label="Close">
                    <Icon name="x" />
                  </button>
                }
                footer={
                  <button type="submit" className="c-btn c-btn--primary c-btn--block" disabled={resetResult?.kind === "ok"}>
                    <Icon name="key" /> Set new password
                  </button>
                }
              >
                <div className="space-y-4">
                  <Field label="New password" required hint="A strong password has been suggested. Note it down before saving.">
                    <div className="flex gap-2">
                      <input required className="c-input mono" value={resetPassword} onChange={(e) => { setResetPassword(e.target.value); setResetResult(null); }} autoComplete="new-password" />
                      <button type="button" className="c-btn" onClick={() => { setResetPassword(generatePassword()); setResetResult(null); }} title="Suggest another">
                        <Icon name="refresh" />
                      </button>
                    </div>
                  </Field>
                  {resetResult && <Alert kind={resetResult.kind}>{resetResult.text}</Alert>}
                </div>
              </Card>
            </form>
          )}

          <form onSubmit={create}>
            <Card
              title="Add an account"
              subtitle="Fields marked * are required"
              footer={
                <button type="submit" className="c-btn c-btn--primary c-btn--block" disabled={saving}>
                  <Icon name="userPlus" /> {saving ? "Creating…" : "Create account"}
                </button>
              }
            >
              <div className="space-y-4">
                <Field label="Username" required hint="Used to sign in. Letters, numbers, dots, dashes or underscores.">
                  <input required className="c-input mono" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoComplete="off" placeholder="e.g. j.banda" />
                </Field>
                <Field label="Rank" required>
                  <select required className="c-input" value={form.rank} onChange={(e) => setForm({ ...form, rank: e.target.value })}>
                    <option value="">Select rank…</option>
                    {ranks.map((r) => (
                      <option key={r.code} value={r.code}>{r.code} ({r.title})</option>
                    ))}
                  </select>
                </Field>
                <Field label="Name" required hint="Initials and surname, e.g. J. Banda. Shown with the rank in the console.">
                  <input required className="c-input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} autoComplete="off" placeholder="e.g. J. Banda" />
                </Field>
                <fieldset className="c-field">
                  <span>Role<em aria-hidden>*</em></span>
                  <div className="space-y-2 mt-1">
                    {(["duty_officer", "admin"] as Role[]).map((r) => (
                      <label key={r} className="flex gap-2 items-start text-[13.5px] cursor-pointer">
                        <input type="radio" name="role" className="mt-1" checked={form.role === r} onChange={() => setForm({ ...form, role: r })} />
                        <span>
                          <b>{ROLE_LABEL[r]}</b>
                          <span className="block text-[12.5px]" style={{ color: "var(--c-faint)" }}>
                            {r === "admin" ? "Everything a duty officer can do, plus adding and changing accounts." : "Bed check, trainees, flags, schedule and the SITREP."}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Field label="Password" required hint="At least 8 characters, with letters and numbers.">
                  <div className="flex gap-2">
                    <input required type={showPassword ? "text" : "password"} className="c-input mono" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
                    <button
                      type="button"
                      className="c-btn"
                      title="Suggest a strong password"
                      onClick={() => {
                        const p = generatePassword();
                        setForm({ ...form, password: p, confirm: p });
                        setShowPassword(true);
                      }}
                    >
                      <Icon name="refresh" /> Suggest
                    </button>
                  </div>
                </Field>
                <Field label="Confirm password" required>
                  <input required type={showPassword ? "text" : "password"} className="c-input mono" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
                </Field>
                {result && <Alert kind={result.kind}>{result.text}</Alert>}
              </div>
            </Card>
          </form>
        </div>
      </div>
    </>
  );
}
