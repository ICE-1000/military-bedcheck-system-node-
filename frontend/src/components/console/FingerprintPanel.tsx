"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import { api } from "@/lib/api";
import { friendlyWebAuthnError } from "@/lib/webauthnErrors";
import { BRIDGE_URL, type BridgeHealth } from "@/lib/types";
import { FingerprintGlyph, Icon } from "./Icon";
import { Badge } from "./ui";

type Capture = "idle" | "scanning" | "saving" | "done" | "error" | "duplicate";
type Reader = "checking" | "offline" | "unplugged" | "ready";

const PRESSES = 5;

export interface DuplicateOwner {
  id: number;
  name: string;
  svcNo: string;
  rank?: string;
  room?: string;
}

export function FingerprintPanel({
  traineeId,
  traineeName,
  onEnrolled,
  onDuplicate,
}: {
  traineeId: number | null;
  traineeName: string;
  onEnrolled: (method: "scanner" | "device") => void;
  onDuplicate?: (owner: DuplicateOwner) => void;
}) {
  const [health, setHealth] = useState<BridgeHealth | null>(null);
  const [reader, setReader] = useState<Reader>("checking");
  const [capture, setCapture] = useState<Capture>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [scans, setScans] = useState(0);
  const [phase, setPhase] = useState<"place" | "lift">("place");
  const [device, setDevice] = useState<Capture>("idle");
  const [deviceMsg, setDeviceMsg] = useState<string | null>(null);
  const capturing = useRef(false);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`${BRIDGE_URL}/health`, { cache: "no-store" });
      const h: BridgeHealth = await res.json();
      setHealth(h);
      setReader(h.scannerReady ? "ready" : "unplugged");
      if (capturing.current && h.enrolling) {
        setScans(h.enrollScans ?? 0);
        setPhase(h.enrollPhase === "lift" ? "lift" : "place");
      }
    } catch {
      setHealth(null);
      setReader("offline");
    }
  }, []);

  useEffect(() => {
    poll();
    const t = setInterval(poll, capture === "scanning" ? 500 : 3000);
    return () => clearInterval(t);
  }, [poll, capture]);

  useEffect(() => {
    setCapture("idle");
    setMessage(null);
    setScans(0);
    setDevice("idle");
    setDeviceMsg(null);
  }, [traineeId]);

  async function captureFromReader() {
    if (!traineeId) return;
    capturing.current = true;
    setCapture("scanning");
    setScans(0);
    setMessage(null);
    try {
      let res: Response;
      try {
        res = await fetch(`${BRIDGE_URL}/enroll`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ traineeId }),
        });
      } catch {
        throw new Error("The fingerprint reader software is not running. Start it with start-bedcheck.bat on this computer.");
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.detail?.code === "DUPLICATE") {
        await reportDuplicate(data.detail.traineeId);
        return;
      }
      if (!res.ok || !data.templateBase64) {
        const detail = typeof data.detail === "string" ? data.detail : data.detail?.message;
        throw new Error(detail || data.error || "The reader could not capture the fingerprint.");
      }

      setCapture("saving");
      const save = await api("/api/external/enroll", {
        method: "POST",
        body: JSON.stringify({ traineeId, templateData: data.templateBase64, signature: data.signature }),
      });
      const saved = await save.json().catch(() => ({}));
      if (save.status === 409 && saved.code === "DUPLICATE" && saved.existing) {
        await reportDuplicate(saved.existing.id, saved.existing);
        return;
      }
      if (!save.ok) throw new Error(saved.error || "The fingerprint was captured but could not be saved.");

      await fetch(`${BRIDGE_URL}/sync`, { method: "POST" }).catch(() => undefined);
      setScans(PRESSES);
      setCapture("done");
      setMessage("Stored and sent to the reader. The trainee can scan in tonight.");
      onEnrolled("scanner");
    } catch (err) {
      setCapture("error");
      setMessage(err instanceof Error ? err.message : "Capture failed.");
    } finally {
      capturing.current = false;
      poll();
    }
  }

  async function reportDuplicate(ownerId: number, known?: DuplicateOwner) {
    let owner = known;
    if (!owner) {
      const r = await api(`/api/trainees/${ownerId}`).then((x) => x.json()).catch(() => null);
      owner = r?.trainee
        ? { id: ownerId, name: r.trainee.name, svcNo: r.trainee.svc_no, rank: r.trainee.rank_name, room: r.trainee.room_no }
        : { id: ownerId, name: "another trainee", svcNo: "" };
    }
    setCapture("duplicate");
    setMessage(`This finger is already enrolled to ${owner.name}${owner.svcNo ? ` (${owner.svcNo})` : ""}. Nothing was saved.`);
    onDuplicate?.(owner);
  }

  async function enrolThisDevice() {
    if (!traineeId) return;
    setDevice("scanning");
    setDeviceMsg("Follow the Windows prompt and scan the trainee's finger.");
    try {
      const optionsRes = await api("/api/webauthn/register/options", {
        method: "POST",
        body: JSON.stringify({ traineeId }),
      });
      const options = await optionsRes.json();
      if (!optionsRes.ok) throw new Error(options.error || "Could not start enrolment");
      const response = await startRegistration({ optionsJSON: options });
      const verify = await api("/api/webauthn/register/verify", {
        method: "POST",
        body: JSON.stringify({ traineeId, response }),
      });
      const verified = await verify.json();
      if (!verify.ok) throw new Error(verified.error || "Enrolment failed");
      setDevice("done");
      setDeviceMsg("Enrolled on this computer's sensor.");
      onEnrolled("device");
    } catch (err) {
      setDevice("error");
      setDeviceMsg(friendlyWebAuthnError(err));
    }
  }

  let state: "off" | "ready" | "scanning" | "done" | "error" = "off";
  let title = "Checking the reader…";
  let detail = "";
  if (capture === "done") {
    state = "done";
    title = "Fingerprint captured";
    detail = message ?? "";
  } else if (capture === "saving") {
    state = "scanning";
    title = "Checking and saving…";
    detail = "Comparing with every enrolled fingerprint, then storing it.";
  } else if (capture === "scanning") {
    state = "scanning";
    if (phase === "lift") {
      title = "Remove your finger";
      detail = `Press ${scans} of ${PRESSES} taken. Wait 1 second, then place it back.`;
    } else {
      title = scans === 0 ? "Place your finger on the reader" : "Place the same finger back";
      detail = `Press ${Math.min(scans + 1, PRESSES)} of ${PRESSES}. Hold it until the red light goes off.`;
    }
  } else if (capture === "duplicate") {
    state = "error";
    title = "Already enrolled to someone else";
    detail = message ?? "";
  } else if (capture === "error") {
    state = "error";
    title = "Capture not completed";
    detail = message ?? "";
  } else if (reader === "offline") {
    title = "Reader software not running";
    detail = "Start the system with start-bedcheck.bat on this computer.";
  } else if (reader === "unplugged") {
    title = "Reader not connected";
    detail = health?.detail || "Plug in the USB fingerprint reader. It connects by itself.";
  } else if (reader === "ready") {
    state = "ready";
    title = traineeId ? "Ready to capture" : "Reader ready";
    detail = traineeId
      ? `Ask ${traineeName || "the trainee"} to place their right index finger on the reader.`
      : "Save the trainee's details first. Capture starts here.";
  }

  const busy = capture === "scanning" || capture === "saving";

  return (
    <section className="c-card fp" data-state={state} aria-live="polite">
      <div className="c-card__head">
        <div>
          <h2>Fingerprint enrolment</h2>
          <p>{health?.scanner ?? "USB fingerprint reader"}</p>
        </div>
        {reader === "ready" ? (
          <Badge tone="green">Connected</Badge>
        ) : reader === "checking" ? (
          <Badge tone="grey">Checking</Badge>
        ) : (
          <Badge tone="red">{reader === "offline" ? "Offline" : "Not connected"}</Badge>
        )}
      </div>

      <div className="c-card__body">
        <div className="fp-window">
          <div className="fp-corners"><i /><i /><i /><i /></div>
          <FingerprintGlyph className="print" />
          <span className="fp-line" />
          {(state === "done" || state === "error") && (
            <span className="fp-mark"><Icon name={state === "done" ? "check" : "x"} /></span>
          )}
        </div>

        <p className="fp-title">{title}</p>
        <p className="fp-detail">{detail}</p>

        <div className="fp-dots" aria-label={`${Math.min(scans, PRESSES)} of ${PRESSES} presses taken`}>
          {Array.from({ length: PRESSES }, (_, i) => (
            <i key={i} data-on={i < scans || capture === "done"} />
          ))}
        </div>

        <button
          type="button"
          className="c-btn c-btn--primary c-btn--block mt-4"
          onClick={captureFromReader}
          disabled={!traineeId || reader !== "ready" || busy || capture === "done"}
        >
          <Icon name="scan" />
          {capture === "done" ? "Captured" : busy ? "Capturing…" : capture === "error" || capture === "duplicate" ? "Start again" : "Capture fingerprint"}
        </button>

        <div className="fp-steps">
          <p>How to enrol</p>
          <ol>
            <li>Place your finger flat on the reader.</li>
            <li>When the red light goes off, remove your finger.</li>
            <li>After 1 second, put the same finger back.</li>
            <li>Repeat until all 5 presses are taken.</li>
          </ol>
          <small>The system checks every press against the first, and the finished print against everyone already enrolled. A finger can only belong to one trainee.</small>
        </div>
      </div>

      <div className="c-card__foot">
        <p className="font-semibold" style={{ color: "var(--c-text)" }}>No USB reader?</p>
        <p className="mb-2">Enrol on this computer&apos;s built-in sensor (Windows Hello) instead, or as well.</p>
        <button
          type="button"
          className="c-btn c-btn--sm"
          onClick={enrolThisDevice}
          disabled={!traineeId || device === "scanning" || device === "done"}
        >
          <Icon name="device" />
          {device === "done" ? "Enrolled on this computer" : device === "scanning" ? "Waiting for scan…" : "Use this computer's sensor"}
        </button>
        {deviceMsg && (
          <p className="mt-2" style={{ color: device === "error" ? "var(--c-red)" : device === "done" ? "var(--c-green)" : undefined }}>
            {deviceMsg}
          </p>
        )}
      </div>
    </section>
  );
}
