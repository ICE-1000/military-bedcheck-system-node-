"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { startRegistration } from "@simplewebauthn/browser";
import { api } from "@/lib/api";
import { friendlyWebAuthnError } from "@/lib/webauthnErrors";

interface RefData {
  ranks: { id: number; name: string }[];
  rooms: { id: number; room_no: string }[];
}

export default function NewTraineePage() {
  const router = useRouter();
  const [ref, setRef] = useState<RefData | null>(null);
  const [form, setForm] = useState({ svcNo: "", name: "", rankId: "", roomId: "", gender: "ZAF" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [traineeId, setTraineeId] = useState<number | null>(null);

  const [deviceStatus, setDeviceStatus] = useState<"idle" | "working" | "done" | "error">("idle");
  const [deviceMsg, setDeviceMsg] = useState<string | null>(null);
  const [externalStatus, setExternalStatus] = useState<"idle" | "working" | "done" | "error">("idle");
  const [externalMsg, setExternalMsg] = useState<string | null>(null);

  useEffect(() => {
    api("/api/reference")
      .then((r) => r.json())
      .then(setRef);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await api("/api/trainees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          svcNo: form.svcNo,
          name: form.name,
          rankId: Number(form.rankId),
          roomId: Number(form.roomId),
          gender: form.gender,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.formErrors?.[0] || data.error || "Registration failed");
      setTraineeId(data.trainee.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSaving(false);
    }
  }

  async function enrollDevice() {
    if (!traineeId) return;
    setDeviceStatus("working");
    setDeviceMsg("FOLLOW THE BROWSER PROMPT AND SCAN THE TRAINEE'S FINGER…");
    try {
      const optionsRes = await api("/api/webauthn/register/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traineeId }),
      });
      const options = await optionsRes.json();
      if (!optionsRes.ok) throw new Error(options.error || "Could not start enrollment");

      const regResponse = await startRegistration({ optionsJSON: options });

      const verifyRes = await api("/api/webauthn/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traineeId, response: regResponse }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) throw new Error(verifyData.error || "Enrollment failed");

      setDeviceStatus("done");
      setDeviceMsg("FINGERPRINT ENROLLED ON THIS DEVICE.");
    } catch (err) {
      setDeviceStatus("error");
      setDeviceMsg(friendlyWebAuthnError(err).toUpperCase());
    }
  }

  async function enrollExternal() {
    if (!traineeId) return;
    setExternalStatus("working");
    setExternalMsg("SCAN THE TRAINEE'S FINGER ON THE USB SCANNER (3 SCANS REQUESTED)…");
    try {
      const bridgeUrl = process.env.NEXT_PUBLIC_FINGERPRINT_BRIDGE_URL || "http://localhost:8001";
      const enrollRes = await fetch(`${bridgeUrl}/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fingerId: traineeId }),
      });
      const enrollData = await enrollRes.json();
      if (!enrollRes.ok || !enrollData.templateBase64) {
        throw new Error(enrollData.error || "External scanner enrollment failed");
      }

      const saveRes = await api("/api/external/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ traineeId, templateData: enrollData.templateBase64 }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) throw new Error(saveData.error || "Could not save template");

      setExternalStatus("done");
      setExternalMsg("FINGERPRINT ENROLLED ON THE EXTERNAL SCANNER.");
    } catch (err) {
      setExternalStatus("error");
      setExternalMsg(
        (err instanceof Error
          ? err.message
          : "Could not reach the external scanner bridge. Is it running?"
        ).toUpperCase()
      );
    }
  }

  return (
    <div className="max-w-xl font-mono">
      <p className="tts-label mb-1">PERSONNEL // NEW ENTRY</p>
      <h1 className="text-[16px] tracking-wide mb-1" style={{ color: "var(--tts-text)" }}>
        REGISTER TRAINEE
      </h1>
      <p className="text-[11px] tracking-wide mb-6" style={{ color: "var(--tts-text-faint)" }}>
        STEP 1: ENTER DETAILS &middot; STEP 2: ENROLL A FINGERPRINT (EITHER OR BOTH METHODS)
      </p>

      {!traineeId ? (
        <form
          onSubmit={onSubmit}
          className="border p-6 space-y-4"
          style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
        >
          <Field label="FULL NAME">
            <input
              required
              className="tts-input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </Field>

          <Field label="RANK">
            <select
              required
              className="tts-input"
              value={form.rankId}
              onChange={(e) => setForm({ ...form, rankId: e.target.value })}
            >
              <option value="">SELECT RANK…</option>
              {ref?.ranks.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name.toUpperCase()}
                </option>
              ))}
            </select>
          </Field>

          <Field label="SERVICE NO.">
            <input
              required
              className="tts-input"
              value={form.svcNo}
              onChange={(e) => setForm({ ...form, svcNo: e.target.value })}
            />
          </Field>

          <Field label="ROOM NO.">
            <select
              required
              className="tts-input"
              value={form.roomId}
              onChange={(e) => setForm({ ...form, roomId: e.target.value })}
            >
              <option value="">SELECT ROOM…</option>
              {ref?.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.room_no}
                </option>
              ))}
            </select>
          </Field>

          <Field label="GENDER">
            <select
              className="tts-input"
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
            >
              <option value="ZAF">ZAF (MALE)</option>
              <option value="ZWAF">ZWAF (FEMALE)</option>
            </select>
          </Field>

          {error && (
            <p className="text-[11px] tracking-wide" style={{ color: "var(--tts-status-deserter)" }}>
              {error.toUpperCase()}
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 text-[12px] tracking-wide disabled:opacity-60"
            style={{ background: "var(--tts-copper)", color: "var(--tts-ink)" }}
          >
            {saving ? "SAVING…" : "SAVE & CONTINUE TO ENROLLMENT"}
          </button>
        </form>
      ) : (
        <div
          className="border p-6 space-y-5"
          style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
        >
          <p className="text-[11px] tracking-wide" style={{ color: "var(--tts-status-present)" }}>
            &#10003; {form.name.toUpperCase()} REGISTERED. ENROLL A FINGERPRINT BELOW.
          </p>

          <EnrollBlock
            title="OPTION A — THIS DEVICE'S SENSOR"
            desc="BUILT-IN READER: WINDOWS HELLO, TOUCH ID, OR ANDROID FINGERPRINT."
            status={deviceStatus}
            msg={deviceMsg}
            onEnroll={enrollDevice}
          />

          <EnrollBlock
            title="OPTION B — EXTERNAL USB SCANNER"
            desc="THE EXTERNAL USB FINGERPRINT READER PLUGGED INTO THIS PC."
            status={externalStatus}
            msg={externalMsg}
            onEnroll={enrollExternal}
          />

          <button
            onClick={() => router.push("/admin/trainees")}
            className="w-full py-2.5 text-[11px] tracking-wide border"
            style={{ borderColor: "var(--tts-border)", color: "var(--tts-text-dim)" }}
          >
            DONE — BACK TO ROSTER
          </button>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="tts-label block mb-1.5">{label}</label>
      {children}
      <style jsx global>{`
        .tts-input {
          width: 100%;
          border: 1px solid var(--tts-border);
          background: transparent;
          padding: 0.5rem 0.75rem;
          color: var(--tts-text);
          font-family: inherit;
          font-size: 13px;
          letter-spacing: 0.3px;
        }
      `}</style>
    </div>
  );
}

function EnrollBlock({
  title,
  desc,
  status,
  msg,
  onEnroll,
}: {
  title: string;
  desc: string;
  status: "idle" | "working" | "done" | "error";
  msg: string | null;
  onEnroll: () => void;
}) {
  return (
    <div className="border p-4" style={{ borderColor: "var(--tts-border)" }}>
      <p className="text-[11.5px] tracking-wide" style={{ color: "var(--tts-text)" }}>{title}</p>
      <p className="text-[10px] tracking-wide mt-1.5 mb-3" style={{ color: "var(--tts-text-faint)" }}>
        {desc}
      </p>
      <button
        onClick={onEnroll}
        disabled={status === "working"}
        className="px-4 py-2 text-[11px] tracking-wide disabled:opacity-60"
        style={{
          background: status === "done" ? "var(--tts-status-present)" : "var(--tts-steel)",
          color: "var(--tts-ink)",
        }}
      >
        {status === "working" ? "WAITING FOR SCAN…" : status === "done" ? "ENROLLED ✓" : "ENROLL NOW"}
      </button>
      {msg && (
        <p
          className="text-[10px] tracking-wide mt-2"
          style={{ color: status === "error" ? "var(--tts-status-deserter)" : "var(--tts-text-faint)" }}
        >
          {msg}
        </p>
      )}
    </div>
  );
}
