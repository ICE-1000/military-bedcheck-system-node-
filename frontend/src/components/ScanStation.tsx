"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { api } from "@/lib/api";
import { friendlyWebAuthnError } from "@/lib/webauthnErrors";

const BRIDGE_URL = process.env.NEXT_PUBLIC_FINGERPRINT_BRIDGE_URL || "http://localhost:8001";
const RESULT_MS = 3500;
const SCHEDULE_POLL_MS = 15_000;

interface Session {
  window_start: string;
  window_end: string;
  late_window_end: string;
}
type Phase = "loading" | "idle" | "open" | "late";
type Notice = { kind: "ok" | "bad" | "repeat"; title: string; detail?: string };

function scanNotice(data: {
  traineeName: string;
  svcNo: string;
  status: string;
  alreadyScanned?: boolean;
  scannedAt?: string | null;
}): Notice {
  const status = STATUS_LABEL[data.status] ?? data.status;
  if (data.alreadyScanned) {
    return {
      kind: "repeat",
      title: "Already scanned",
      detail: `${data.traineeName}  ${data.scannedAt ? `recorded at ${time(data.scannedAt)}` : "already recorded"} (${status})`,
    };
  }
  return { kind: "ok", title: data.traineeName, detail: `${data.svcNo}  ${status}` };
}
type Source = "connecting" | "reader" | "unplugged" | "empty" | "device";

const STATUS_LABEL: Record<string, string> = {
  PRESENT: "Present",
  LATE: "Late",
  GUARD: "On guard duty",
  PASS: "On pass",
  SICK: "Sick",
  ON_MISSION: "On mission",
  ON_RECESS: "On recess",
  ABSENT: "Absent",
  AWOL: "Report to the Duty Officer",
  DESERTER: "Report to the Duty Officer",
};

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function phaseAt(session: Session | null, now: number): Phase {
  if (!session) return "loading";
  if (now < Date.parse(session.window_start)) return "idle";
  if (now <= Date.parse(session.window_end)) return "open";
  if (now <= Date.parse(session.late_window_end)) return "late";
  return "idle";
}

async function readJson(res: Response) {
  return res.json().catch(() => ({}));
}

export function ScanStation() {
  const [session, setSession] = useState<Session | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(0);
  const [visible, setVisible] = useState(true);
  const [source, setSource] = useState<Source>("connecting");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const clockOffset = useRef(0);

  const loadSchedule = useCallback(async () => {
    try {
      const res = await api("/api/schedule");
      const data = await readJson(res);
      if (!res.ok || !data.session) throw new Error();
      if (data.now) clockOffset.current = Date.parse(data.now) - Date.now();
      setSession(data.session);
      setNow(Date.now() + clockOffset.current);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      setVisible(!document.hidden);
      if (!document.hidden) loadSchedule();
    };
    onVisibility();
    loadSchedule();
    const tick = setInterval(() => setNow(Date.now() + clockOffset.current), 1000);
    const poll = setInterval(loadSchedule, SCHEDULE_POLL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadSchedule]);

  const phase = phaseAt(session, now);
  const live = phase === "open" || phase === "late";

  useEffect(() => {
    if (!live || !visible) return;
    const abort = new AbortController();
    const stopped = () => abort.signal.aborted;

    async function show(next: Notice) {
      if (stopped()) return;
      setNotice(next);
      await pause(RESULT_MS);
      if (!stopped()) setNotice(null);
    }

    async function scanOnce() {
      const challengeRes = await api("/api/external/challenge", { method: "POST" });
      const { challenge, error: challengeError } = await readJson(challengeRes);
      if (stopped()) return;
      if (!challengeRes.ok) return show({ kind: "bad", title: "Cannot scan", detail: challengeError });

      let scan: Response;
      try {
        scan = await fetch(`${BRIDGE_URL}/identify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ challenge }),
          signal: abort.signal,
        });
      } catch {
        if (stopped()) return;
        setSource("device"); // no reader software here, e.g. a phone
        return pause(5000);
      }
      const match = await readJson(scan);
      if (stopped()) return; // session ended mid-scan: do not record it
      if (scan.status === 409) return pause(2000); // the reader is enrolling someone
      if (!scan.ok) {
        setSource("unplugged");
        return pause(2000); // each try also makes the bridge look for a newly plugged-in reader
      }
      if (match.code === "EMPTY") {
        setSource("empty");
        return pause(5000);
      }
      if (match.code === "LOST") {
        setSource("unplugged");
        return pause(2000);
      }
      setSource("reader");
      if (match.code === "TIMEOUT") return;
      if (match.code === "CANCELLED") return pause(2000);
      if (!match.traineeId) return show({ kind: "bad", title: "Try again", detail: match.error });

      const res = await api("/api/external/scan", {
        method: "POST",
        body: JSON.stringify({
          challenge,
          traineeId: match.traineeId,
          matchScore: match.score,
          signature: match.signature,
        }),
      });
      const data = await readJson(res);
      if (!res.ok) return show({ kind: "bad", title: "Not recorded", detail: data.error });
      return show(scanNotice(data));
    }

    (async () => {
      while (!stopped()) {
        try {
          await scanOnce();
        } catch {
          if (!stopped()) await pause(3000); // backend unreachable; the schedule poll reports it
        }
      }
    })();

    fetch(`${BRIDGE_URL}/health`, { signal: abort.signal })
      .then(readJson)
      .then((h) => !stopped() && setSource(h.scannerReady ? "reader" : "unplugged"))
      .catch(() => undefined);

    return () => {
      abort.abort();
      setNotice(null);
      setSource("connecting");
    };
  }, [live, visible]);

  async function scanWithDevice() {
    setBusy(true);
    let next: Notice;
    try {
      const optionsRes = await api("/api/webauthn/authenticate/options", { method: "POST" });
      const options = await readJson(optionsRes);
      if (!optionsRes.ok) throw new Error(options.error || "Could not start the scan");
      const response = await startAuthentication({ optionsJSON: options });
      const res = await api("/api/webauthn/authenticate/verify", {
        method: "POST",
        body: JSON.stringify({ response }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || "Fingerprint not recognised");
      next = scanNotice(data);
    } catch (err) {
      next = { kind: "bad", title: "Try again", detail: friendlyWebAuthnError(err) };
    }
    setBusy(false);
    setNotice(next);
    await pause(RESULT_MS);
    setNotice(null);
  }

  let title = "Bed check closed";
  let detail = "";
  if (offline) {
    title = "No connection";
    detail = "Report to the Duty Officer";
  } else if (phase === "loading") {
    title = "Starting";
  } else if (notice) {
    title = notice.title;
    detail = notice.detail ?? "";
  } else if (session && live) {
    title =
      source === "device" ? "Tap to scan"
      : source === "unplugged" ? "Reader not connected"
      : source === "empty" ? "No fingerprints enrolled"
      : source === "connecting" ? "Getting ready"
      : "Place your finger";
    detail =
      phase === "open" ? `On time until ${time(session.window_end)}` : `Late until ${time(session.late_window_end)}`;
  } else if (session && now < Date.parse(session.window_start)) {
    detail = `Opens at ${time(session.window_start)}`;
  }

  const ready = live && !offline && (source === "reader" || source === "device");
  const pad = (
    <>
      <span className="scan-wave" />
      <span className="scan-wave" />
      <span className="scan-wave" />
      <span className="scan-disc">
        <FingerprintIcon />
      </span>
    </>
  );

  return (
    <main
      className="scan"
      data-phase={offline || phase === "loading" ? "idle" : phase}
      data-ready={ready}
      data-notice={notice?.kind}
    >
      {live && source === "device" && !offline ? (
        <button className="scan-pad" onClick={scanWithDevice} disabled={busy || !!notice} aria-label="Scan fingerprint">
          {pad}
        </button>
      ) : (
        <div className="scan-pad" aria-hidden>
          {pad}
        </div>
      )}
      <div className="scan-text" role="status">
        <h1>{title}</h1>
        <p>{detail}</p>
      </div>
    </main>
  );
}

function FingerprintIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
      <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
      <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
      <path d="M2 12a10 10 0 0 1 18-6" />
      <path d="M2 16h.01" />
      <path d="M21.8 16c.2-2 .131-5.354 0-6" />
      <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
      <path d="M8.65 22c.21-.66.45-1.32.57-2" />
      <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
    </svg>
  );
}
