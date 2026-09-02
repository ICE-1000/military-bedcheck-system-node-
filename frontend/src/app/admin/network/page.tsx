"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

interface NetworkRow {
  id: number;
  cidr: string;
  label: string;
  created_at: string;
}

export default function NetworkPage() {
  const [networks, setNetworks] = useState<NetworkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ cidr: "", label: "" });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [myIp, setMyIp] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    const res = await api("/api/network");
    const data = await res.json();
    setNetworks(data.networks || []);
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function detectMyIp() {
    const res = await api("/api/network/my-ip");
    const data = await res.json();
    setMyIp(data.ip);
  }

  function useDetectedIp() {
    if (!myIp) return;
    // IPv6 addresses (contain ':') need a /128 single-host prefix;
    // IPv4 addresses need /32. Using the wrong one produces an invalid
    // CIDR (e.g. "::1/32" has no valid IPv6 network reduction).
    const prefix = myIp.includes(":") ? "128" : "32";
    setForm({ ...form, cidr: `${myIp}/${prefix}` });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await api("/api/network", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.formErrors?.[0] || data.error || "Could not save network");
      setMsg("NETWORK ADDED TO ALLOWLIST.");
      setForm({ cidr: "", label: "" });
      loadAll();
    } catch (err) {
      setMsg((err instanceof Error ? err.message : "Could not save network").toUpperCase());
    } finally {
      setSaving(false);
    }
  }

  async function removeNetwork(id: number) {
    await api(`/api/network/${id}`, { method: "DELETE" });
    loadAll();
  }

  return (
    <div className="max-w-2xl font-mono">
      <p className="tts-label mb-1">ACCESS CONTROL</p>
      <h1 className="text-[16px] tracking-wide mb-2" style={{ color: "var(--tts-text)" }}>
        NETWORK ACCESS
      </h1>
      <p className="text-[11px] tracking-wide leading-relaxed mb-6" style={{ color: "var(--tts-text-faint)" }}>
        A FINGERPRINT SCAN-IN (DEVICE SENSOR OR EXTERNAL SCANNER) IS ONLY ACCEPTED FROM AN IP
        ADDRESS WITHIN AN APPROVED RANGE BELOW. TRAINEES MUST BE CONNECTED TO CAMP-PROVIDED WIFI
        TO SCAN IN — THIS PREVENTS SCANNING FROM OFF-CAMP.
      </p>

      {!loading && networks.length === 0 && (
        <div
          className="border p-4 mb-6 text-[11px] tracking-wide"
          style={{ borderColor: "var(--tts-status-late)", color: "var(--tts-status-late)" }}
        >
          ⚠ NO NETWORKS CONFIGURED — RESTRICTION IS CURRENTLY OFF. ANY DEVICE CAN SCAN IN FROM
          ANYWHERE UNTIL AT LEAST ONE NETWORK IS ADDED BELOW.
        </div>
      )}

      <form
        onSubmit={submit}
        className="border p-6 space-y-4 mb-8"
        style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}
      >
        <div>
          <label className="tts-label block mb-1.5">LABEL</label>
          <input
            required
            placeholder="E.G. CAMP GAMMA MAIN WIFI"
            className="w-full border px-3 py-2 bg-transparent text-[13px]"
            style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
          />
        </div>

        <div>
          <label className="tts-label block mb-1.5">CIDR / IP RANGE</label>
          <input
            required
            placeholder="E.G. 105.161.10.0/24, OR /32 FOR ONE IPv4 ADDRESS, /128 FOR ONE IPv6 ADDRESS"
            className="w-full border px-3 py-2 bg-transparent text-[13px]"
            style={{ borderColor: "var(--tts-border)", color: "var(--tts-text)" }}
            value={form.cidr}
            onChange={(e) => setForm({ ...form, cidr: e.target.value })}
          />
        </div>

        <div className="flex items-center gap-3 text-[10.5px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
          <button
            type="button"
            onClick={detectMyIp}
            className="border px-3 py-1.5"
            style={{ borderColor: "var(--tts-border)", color: "var(--tts-text-dim)" }}
          >
            DETECT MY CURRENT IP
          </button>
          {myIp && (
            <>
              <span>
                YOUR IP: <span style={{ color: "var(--tts-text)" }}>{myIp}</span>
              </span>
              <button
                type="button"
                onClick={useDetectedIp}
                className="underline"
                style={{ color: "var(--tts-copper)" }}
              >
                USE THIS
              </button>
            </>
          )}
        </div>

        <p className="text-[9.5px] tracking-wide leading-relaxed" style={{ color: "var(--tts-text-faint)" }}>
          IF YOU&apos;RE SETTING THIS UP FROM THE CAMP WIFI RIGHT NOW, &quot;DETECT MY CURRENT IP&quot;
          FINDS THE PUBLIC IP THIS REQUEST CAME FROM AND FILLS IT IN AS A SINGLE-IP RANGE (/32).
          FOR A WHOLE WIFI NETWORK RATHER THAN ONE DEVICE, ASK YOUR ISP OR NETWORK ADMIN FOR THE
          CAMP&apos;S ASSIGNED IP RANGE INSTEAD.
        </p>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-[11px] tracking-wide disabled:opacity-60"
          style={{ background: "var(--tts-copper)", color: "var(--tts-ink)" }}
        >
          {saving ? "SAVING…" : "ADD TO ALLOWLIST"}
        </button>
        {msg && (
          <p className="text-[11px] tracking-wide" style={{ color: "var(--tts-text-dim)" }}>
            {msg}
          </p>
        )}
      </form>

      <p className="tts-label mb-2">APPROVED NETWORKS</p>
      <div className="border overflow-hidden" style={{ borderColor: "var(--tts-border)", background: "var(--tts-panel)" }}>
        <table className="w-full text-[12px]">
          <thead>
            <tr style={{ borderBottom: "1px solid var(--tts-border)" }}>
              <th className="text-left px-3 py-2 text-[9.5px] tracking-wide font-normal" style={{ color: "var(--tts-text-faint)" }}>LABEL</th>
              <th className="text-left px-3 py-2 text-[9.5px] tracking-wide font-normal" style={{ color: "var(--tts-text-faint)" }}>CIDR</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {networks.map((n) => (
              <tr key={n.id} style={{ borderTop: "1px solid var(--tts-panel-raised)" }}>
                <td className="px-3 py-2.5 tracking-wide" style={{ color: "var(--tts-text)" }}>{n.label}</td>
                <td className="px-3 py-2.5" style={{ color: "var(--tts-text-dim)" }}>{n.cidr}</td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    onClick={() => removeNetwork(n.id)}
                    className="text-[10px] tracking-wide underline"
                    style={{ color: "var(--tts-status-deserter)" }}
                  >
                    REMOVE
                  </button>
                </td>
              </tr>
            ))}
            {!loading && networks.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-4 text-[11px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
                  NO NETWORKS CONFIGURED YET.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
