"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { ROLE_LABEL, useMe } from "@/lib/session";
import { Icon } from "@/components/console/Icon";
import { Alert, Card, Field, PageHeader } from "@/components/console/ui";

const EMPTY = { current: "", next: "", confirm: "" };

export default function AccountPage() {
  const me = useMe();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setResult(null);
    if (form.next !== form.confirm) return setResult({ kind: "bad", text: "The new passwords do not match." });
    setSaving(true);
    try {
      const res = await api("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: form.current, newPassword: form.next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not change the password");
      setResult({ kind: "ok", text: "Password changed. Use the new password next time you sign in." });
      setForm(EMPTY);
    } catch (err) {
      setResult({ kind: "bad", text: err instanceof Error ? err.message : "Could not change the password" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader crumbs={[{ label: "My account" }]} title="My account" description="Your sign-in details for this console." />

      <div className="c-split">
        <Card title="Account details">
          <dl className="c-dl">
            <dt>Username</dt>
            <dd className="mono">{me.username}</dd>
            <dt>Rank</dt>
            <dd>{me.rank || "—"}</dd>
            <dt>Name</dt>
            <dd>{me.fullName || "—"}</dd>
            <dt>Role</dt>
            <dd>{ROLE_LABEL[me.role]}</dd>
          </dl>
          <p className="mt-4 text-[12.5px]" style={{ color: "var(--c-faint)" }}>
            {me.role === "admin"
              ? "You can add and change accounts on the Users page."
              : "To change your name or role, ask an administrator."}
          </p>
        </Card>

        <form onSubmit={submit}>
          <Card
            title="Change password"
            footer={
              <button type="submit" className="c-btn c-btn--primary c-btn--block" disabled={saving}>
                <Icon name="key" /> {saving ? "Saving…" : "Change password"}
              </button>
            }
          >
            <div className="space-y-4">
              <Field label="Current password" required>
                <input required type="password" className="c-input" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoComplete="current-password" />
              </Field>
              <Field label="New password" required hint="At least 8 characters, with letters and numbers.">
                <input required type="password" className="c-input" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} autoComplete="new-password" />
              </Field>
              <Field label="Confirm new password" required>
                <input required type="password" className="c-input" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
              </Field>
              {result && <Alert kind={result.kind}>{result.text}</Alert>}
            </div>
          </Card>
        </form>
      </div>
    </>
  );
}
