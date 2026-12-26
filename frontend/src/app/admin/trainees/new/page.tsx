"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { FingerprintPanel, type DuplicateOwner } from "@/components/console/FingerprintPanel";
import { BRIDGE_URL } from "@/lib/types";
import { Icon } from "@/components/console/Icon";
import { Alert, Card, Field, PageHeader } from "@/components/console/ui";
import { HOSTEL_OF, SERVICE_LABEL } from "@/lib/hostels";

interface RefData {
  ranks: { id: number; name: string; title: string | null }[];
  rooms: { id: number; room_no: string; hostel: string; occupants: number }[];
}

const EMPTY = { svcNo: "", name: "", rankId: "", roomId: "", gender: "ZAF" };

interface Clash {
  code: "DUPLICATE_SVC_NO" | "POSSIBLE_DUPLICATE";
  message: string;
  existing: DuplicateOwner[];
}

export default function NewTraineePage() {
  const [ref, setRef] = useState<RefData | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [traineeId, setTraineeId] = useState<number | null>(null);
  const [enrolled, setEnrolled] = useState<("scanner" | "device")[]>([]);
  const [clash, setClash] = useState<Clash | null>(null);
  const [fingerOwner, setFingerOwner] = useState<DuplicateOwner | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    api("/api/reference")
      .then((r) => r.json())
      .then(setRef)
      .catch(() => setError("Could not load ranks and rooms. Check that the backend is running."));
  }, []);

  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [key]: e.target.value, ...(key === "gender" ? { roomId: "" } : {}) });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await register(false);
  }

  async function register(confirmNotDuplicate: boolean) {
    setSaving(true);
    setError(null);
    setClash(null);
    try {
      const res = await api("/api/trainees", {
        method: "POST",
        body: JSON.stringify({
          svcNo: form.svcNo.trim(),
          name: form.name.trim(),
          rankId: Number(form.rankId),
          roomId: Number(form.roomId),
          gender: form.gender,
          ...(confirmNotDuplicate ? { confirmNotDuplicate: true } : {}),
        }),
      });
      const data = await res.json();
      if (res.status === 409 && (data.code === "DUPLICATE_SVC_NO" || data.code === "POSSIBLE_DUPLICATE")) {
        setClash({ code: data.code, message: data.error, existing: data.existing ?? [] });
        return;
      }
      if (!res.ok) throw new Error(data.error?.formErrors?.[0] || data.error || "Registration failed");
      setTraineeId(data.trainee.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSaving(false);
    }
  }

  function registerAnother() {
    setForm(EMPTY);
    setTraineeId(null);
    setEnrolled([]);
    setError(null);
    setClash(null);
    setFingerOwner(null);
  }

  async function removeNewRegistration() {
    if (!traineeId) return;
    if (!window.confirm(`Remove the new registration for ${form.name}? The existing record for ${fingerOwner?.name ?? "this person"} is kept.`)) return;
    setRemoving(true);
    try {
      const res = await api(`/api/trainees/${traineeId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not remove the registration.");
      }
      await fetch(`${BRIDGE_URL}/sync`, { method: "POST" }).catch(() => undefined);
      registerAnother();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the registration.");
    } finally {
      setRemoving(false);
    }
  }

  const step = !traineeId ? 1 : enrolled.length ? 3 : 2;
  const rankName = ref?.ranks.find((r) => String(r.id) === form.rankId)?.name ?? "";
  const roomNo = ref?.rooms.find((r) => String(r.id) === form.roomId)?.room_no ?? "";
  const hostel = HOSTEL_OF[form.gender as keyof typeof HOSTEL_OF];
  const hostelRooms = ref?.rooms.filter((r) => r.hostel === hostel) ?? [];
  const locked = traineeId !== null;

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/admin/trainees", label: "Trainees" }, { label: "Register trainee" }]}
        title="Register a trainee"
        description="Enter the trainee's service details, save, then capture their fingerprint on the reader so they can scan in at bed check."
      />

      <ol className="c-steps">
        {["Service details", "Fingerprint enrolment", "Complete"].map((label, i) => (
          <li key={label} data-state={i + 1 < step ? "done" : i + 1 === step ? "current" : "todo"}>
            <b>{i + 1 < step ? <Icon name="check" size={13} /> : i + 1}</b>
            {label}
          </li>
        ))}
      </ol>

      <div className="c-split c-split--wide">
        <div className="space-y-5 min-w-0">
          {step === 3 && (
            <Alert kind="ok">
              <strong>{form.name} is registered and enrolled</strong>{" "}
              ({enrolled.map((m) => (m === "scanner" ? "USB reader" : "this computer's sensor")).join(" and ")}).
              They will be on tonight&apos;s roll.
              <div className="flex gap-2 mt-3">
                <button type="button" className="c-btn c-btn--primary c-btn--sm" onClick={registerAnother}>
                  <Icon name="userPlus" /> Register another trainee
                </button>
                <Link href={`/admin/trainees/${traineeId}`} className="c-btn c-btn--sm">Open personnel record</Link>
                <Link href="/admin/trainees" className="c-btn c-btn--sm">Back to register</Link>
              </div>
            </Alert>
          )}
          {fingerOwner && (
            <Alert kind="bad">
              <strong>This person is already registered.</strong> The fingerprint just captured belongs to{" "}
              <strong>{fingerOwner.name}</strong>
              {fingerOwner.svcNo && <> ({fingerOwner.svcNo}{fingerOwner.rank ? `, ${fingerOwner.rank}` : ""}{fingerOwner.room ? `, room ${fingerOwner.room}` : ""})</>}
              . A person may be on the register only once and a finger may belong to only one trainee. Remove this new
              registration, or if the wrong finger was placed, capture again with the correct person.
              <div className="flex gap-2 mt-3 flex-wrap">
                <button type="button" className="c-btn c-btn--danger c-btn--sm" onClick={removeNewRegistration} disabled={removing}>
                  <Icon name="x" /> {removing ? "Removing…" : "Remove this new registration"}
                </button>
                <Link href={`/admin/trainees/${fingerOwner.id}`} className="c-btn c-btn--sm">Open existing record</Link>
                <button type="button" className="c-btn c-btn--sm" onClick={() => setFingerOwner(null)}>Dismiss</button>
              </div>
            </Alert>
          )}
          {step === 2 && !fingerOwner && (
            <Alert kind="info">
              <strong>Details saved.</strong> Now capture the trainee&apos;s fingerprint in the panel on the right. A
              trainee without a fingerprint cannot scan in.
            </Alert>
          )}

          <form onSubmit={onSubmit}>
            <Card
              title="Trainee details"
              subtitle={locked ? "Saved to the register" : "Fields marked * are required"}
              actions={locked ? <span className="c-badge c-badge--green">Saved</span> : undefined}
              footer={
                locked ? (
                  <span>
                    Need to correct something? Finish enrolment, then contact the system administrator.
                  </span>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span>The service number must be unique. Names are checked against the register.</span>
                    <div className="flex gap-2">
                      <Link href="/admin/trainees" className="c-btn">Cancel</Link>
                      <button type="submit" className="c-btn c-btn--primary" disabled={saving || !ref}>
                        {saving ? "Saving…" : "Save and continue"}
                        <Icon name="arrowRight" />
                      </button>
                    </div>
                  </div>
                )
              }
            >
              <fieldset disabled={locked} className="space-y-6">
                <div>
                  <p className="c-section-title">Service particulars</p>
                  <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                    <Field label="Service number" required hint="As shown on the trainee's service card.">
                      <input required className="c-input mono" value={form.svcNo} onChange={set("svcNo")} autoFocus placeholder="e.g. 012345" />
                    </Field>
                    <Field label="Rank" required>
                      <select required className="c-input" value={form.rankId} onChange={set("rankId")}>
                        <option value="">Select rank…</option>
                        {ref?.ranks.map((r) => (
                          <option key={r.id} value={r.id}>{r.title ? `${r.name} (${r.title})` : r.name}</option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </div>

                <div>
                  <p className="c-section-title">Personal details</p>
                  <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                    <Field label="Full name" required hint="Surname and first names.">
                      <input required className="c-input" value={form.name} onChange={set("name")} autoComplete="off" />
                    </Field>
                    <Field label="Service" required>
                      <select className="c-input" value={form.gender} onChange={set("gender")}>
                        <option value="ZAF">{SERVICE_LABEL.ZAF}</option>
                        <option value="ZWAF">{SERVICE_LABEL.ZWAF}</option>
                      </select>
                    </Field>
                  </div>
                </div>

                <div>
                  <p className="c-section-title">Accommodation</p>
                  <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                    <Field label="Hostel" hint="ZWAF trainees live in Beaver, ZAF trainees in Chipmunk.">
                      <input className="c-input" value={`${hostel} (${form.gender})`} readOnly tabIndex={-1} />
                    </Field>
                    <Field label="Room" required hint={`${hostel} has ${hostelRooms.length || 70} rooms.`}>
                      <select required className="c-input" value={form.roomId} onChange={set("roomId")}>
                        <option value="">Select {hostel} room…</option>
                        {hostelRooms.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.room_no}{r.occupants ? ` (${r.occupants} in room)` : ""}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </div>

                {error && <Alert kind="bad">{error}</Alert>}
              </fieldset>
              {clash && !locked && (
                <div className="mt-5">
                  <Alert kind={clash.code === "DUPLICATE_SVC_NO" ? "bad" : "warn"}>
                    <strong>
                      {clash.code === "DUPLICATE_SVC_NO" ? "Already on the register" : "Possible duplicate"}
                    </strong>{" "}
                    {clash.message}
                    <table className="c-table mt-3">
                      <thead>
                        <tr><th>Service no.</th><th>Name</th><th>Rank</th><th>Room</th><th /></tr>
                      </thead>
                      <tbody>
                        {clash.existing.map((t) => (
                          <tr key={t.id}>
                            <td className="mono">{t.svcNo}</td>
                            <td>{t.name}</td>
                            <td>{t.rank ?? "—"}</td>
                            <td>{t.room ?? "—"}</td>
                            <td style={{ textAlign: "right" }}>
                              <Link href={`/admin/trainees/${t.id}`} className="c-btn c-btn--sm">Open record</Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {clash.code === "POSSIBLE_DUPLICATE" && (
                      <div className="flex gap-2 mt-3">
                        <button type="button" className="c-btn c-btn--sm" onClick={() => register(true)} disabled={saving}>
                          Register anyway — this is a different person
                        </button>
                      </div>
                    )}
                  </Alert>
                </div>
              )}
            </Card>
          </form>

          <Card title="Record summary" subtitle="What will be stored for this trainee">
            <dl className="c-dl">
              <dt>Service number</dt>
              <dd className="mono">{form.svcNo || "—"}</dd>
              <dt>Name</dt>
              <dd>{form.name || "—"}</dd>
              <dt>Rank</dt>
              <dd>{rankName || "—"}</dd>
              <dt>Service</dt>
              <dd>{SERVICE_LABEL[form.gender as keyof typeof SERVICE_LABEL]}</dd>
              <dt>Hostel</dt>
              <dd>{hostel}</dd>
              <dt>Room</dt>
              <dd>{roomNo || "—"}</dd>
              <dt>Fingerprint</dt>
              <dd>
                {enrolled.length ? (
                  <span className="c-badge c-badge--green">
                    {enrolled.map((m) => (m === "scanner" ? "USB reader" : "Device sensor")).join(" + ")}
                  </span>
                ) : (
                  <span className="c-badge c-badge--amber">Not yet enrolled</span>
                )}
              </dd>
            </dl>
          </Card>
        </div>

        <div style={{ position: "sticky", top: 16 }}>
          <FingerprintPanel
            traineeId={traineeId}
            traineeName={form.name}
            onEnrolled={(m) => setEnrolled((e) => (e.includes(m) ? e : [...e, m]))}
            onDuplicate={setFingerOwner}
          />
        </div>
      </div>
    </>
  );
}
