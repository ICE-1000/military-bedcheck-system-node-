"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { api } from "@/lib/api";
import { friendlyWebAuthnError } from "@/lib/webauthnErrors";
import { ThemeToggle } from "@/components/ThemeToggle";

type ScanState = "idle" | "scanning" | "success" | "error" | "network";

interface SessionInfo {
  id: number;
  session_date: string;
  day_type: "WEEKDAY" | "WEEKEND";
  window_start: string;
  window_end: string;
  late_window_end: string;
  is_manual_override: boolean;
}

interface LogEntry {
  name: string;
  status: string;
  time: string;
}

const STATUS_LABEL: Record<string, string> = {
  PRESENT: "PRESENT",
  LATE: "LATE",
  GUARD: "ON DUTY (GUARD)",
  PASS: "ON PASS",
  SICK: "SICK",
  ON_MISSION: "ON MISSION",
  ON_RECESS: "ON RECESS",
  ABSENT: "ABSENT",
  DESERTER: "DESERTER — REPORT TO DUTY OFFICER",
};

const STATUS_COLOR: Record<string, string> = {
  PRESENT: "var(--tts-status-present)",
  LATE: "var(--tts-status-late)",
  GUARD: "var(--tts-steel)",
  PASS: "var(--tts-steel)",
  SICK: "var(--tts-steel)",
  ON_MISSION: "var(--tts-steel)",
  ON_RECESS: "var(--tts-steel)",
  ABSENT: "var(--tts-status-absent)",
  DESERTER: "var(--tts-status-deserter)",
};

function fmtClock(d: Date) {
  return d.toLocaleTimeString("en-GB", { hour12: false });
}
function fmtWindowTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export default function KioskPage() {
  const [now, setNow] = useState(new Date());
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{ name: string; svcNo: string; status: string } | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const res = await api("/api/schedule");
      const data = await res.json();
      setSession(data.session);
    } catch {
      // Session board just won't show precise window times; scanning still works.
    }
  }, []);

  useEffect(() => {
    loadSession();
    const t = setInterval(loadSession, 60_000);
    return () => clearInterval(t);
  }, [loadSession]);

  function pushLog(name: string, status: string) {
    setLog((prev) => [{ name, status, time: fmtClock(new Date()) }, ...prev].slice(0, 6));
  }

  function resetSoon() {
    if (clearTimer.current) clearTimeout(clearTimer.current);
    clearTimer.current = setTimeout(() => {
      setScanState("idle");
      setMessage(null);
      setResult(null);
    }, 5000);
  }

  async function scanWithDevice() {
    setScanState("scanning");
    setMessage("PLACE FINGER ON DEVICE SENSOR…");
    try {
      const optionsRes = await api("/api/webauthn/authenticate/options", { method: "POST" });
      if (!optionsRes.ok) {
        const optionsData = await optionsRes.json().catch(() => ({}));
        if (optionsData.code === "NOT_ON_CAMP_NETWORK") {
          setMessage(optionsData.error.toUpperCase());
          setScanState("network");
          return;
        }
        throw new Error("Could not start scan");
      }
      const options = await optionsRes.json();

      const authResponse = await startAuthentication({ optionsJSON: options });

      const verifyRes = await api("/api/webauthn/authenticate/verify", {
        method: "POST",
        body: JSON.stringify({ response: authResponse }),
      });
      const data = await verifyRes.json();
      if (!verifyRes.ok) {
        if (data.code === "NOT_ON_CAMP_NETWORK") {
          setMessage(data.error.toUpperCase());
          setScanState("network");
          return;
        }
        throw new Error(data.error || "Fingerprint not recognised");
      }

      setResult({ name: data.traineeName, svcNo: data.svcNo, status: data.status });
      pushLog(data.traineeName, data.status);
      setScanState("success");
    } catch (err) {
      setMessage(friendlyWebAuthnError(err).toUpperCase());
      setScanState("error");
    } finally {
      resetSoon();
    }
  }

  async function scanWithExternal() {
    setScanState("scanning");
    setMessage("PLACE FINGER ON USB SCANNER…");
    try {
      const bridgeUrl = process.env.NEXT_PUBLIC_FINGERPRINT_BRIDGE_URL || "http://localhost:8001";
      const identifyRes = await fetch(`${bridgeUrl}/identify`, { method: "POST" });
      const identifyData = await identifyRes.json();
      if (!identifyRes.ok || !identifyData.traineeId) {
        throw new Error(identifyData.error || "Fingerprint not recognised by external scanner");
      }

      const scanRes = await api("/api/external/scan", {
        method: "POST",
        body: JSON.stringify({ traineeId: identifyData.traineeId, matchScore: identifyData.score }),
      });
      const data = await scanRes.json();
      if (!scanRes.ok) {
        if (data.code === "NOT_ON_CAMP_NETWORK") {
          setMessage(data.error.toUpperCase());
          setScanState("network");
          return;
        }
        throw new Error(data.error || "Scan could not be logged");
      }

      setResult({ name: data.traineeName, svcNo: data.svcNo, status: data.status });
      pushLog(data.traineeName, data.status);
      setScanState("success");
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message.toUpperCase()
          : "COULD NOT REACH EXTERNAL SCANNER BRIDGE"
      );
      setScanState("error");
    } finally {
      resetSoon();
    }
  }

  const windowLabel = session
    ? `${session.day_type === "WEEKDAY" ? "WEEKDAY" : "WEEKEND"} WINDOW CLOSES ${fmtWindowTime(
        session.window_end
      )} // LATE UNTIL ${fmtWindowTime(session.late_window_end)}`
    : "LOADING SCHEDULE…";

  return (
    <div className="min-h-screen flex flex-col select-none" style={{ background: "var(--tts-bg)", color: "var(--tts-text)" }}>
      {/* Status strip */}
      <header
        className="flex items-center justify-between px-6 py-3 border-b"
        style={{ borderColor: "var(--tts-copper)", background: "var(--tts-panel)" }}
      >
        <div className="flex items-center gap-3">
          <span className="text-xs tracking-[3px]" style={{ color: "var(--tts-copper)" }}>
            BED CHECK TERMINAL
          </span>
          <span
            className="text-[10px] tracking-wider pl-3 border-l"
            style={{ color: "var(--tts-text-faint)", borderColor: "var(--tts-border)" }}
          >
            CAMP GAMMA · KIOSK 01
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-[10px] tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
            {windowLabel}
            {session?.is_manual_override && (
              <span style={{ color: "var(--tts-copper)" }}> · OVERRIDE ACTIVE</span>
            )}
          </span>
          <span className="text-base font-mono tabular-nums" style={{ color: "var(--tts-status-present)" }}>
            {fmtClock(now)}Z
          </span>
          <ThemeToggle />
        </div>
      </header>

      <div className="flex flex-1">
        {/* Main scan zone */}
        <main className="flex-1 flex flex-col items-center justify-center px-8 py-10">
          <div className="w-full max-w-lg">
            {scanState === "idle" || scanState === "scanning" ? (
              <>
                <div
                  className="border p-8 text-center mb-5"
                  style={{ borderColor: "var(--tts-border)" }}
                >
                  <div
                    className={`tts-reticle mx-auto mb-5 flex items-center justify-center ${
                      scanState === "scanning" ? "tts-scan-ring" : ""
                    }`}
                    style={{ width: 100, height: 100 }}
                  >
                    <span className="br-tl" />
                    <span className="br-tr" />
                    <span className="br-bl" />
                    <span className="br-br" />
                    <FingerIcon color={scanState === "scanning" ? "var(--tts-status-present)" : "var(--tts-copper)"} />
                  </div>
                  <p className="text-sm tracking-wider">
                    {scanState === "scanning" ? message : "AWAITING BIOMETRIC INPUT"}
                  </p>
                  <p className="text-[11px] mt-2 tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
                    SELECT SCAN SOURCE BELOW
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={scanWithDevice}
                    disabled={scanState === "scanning"}
                    className="border p-4 flex items-center gap-3 text-left disabled:opacity-50"
                    style={{ borderColor: "var(--tts-border)" }}
                  >
                    <LaptopIcon />
                    <div>
                      <p className="text-xs tracking-wide">DEVICE SENSOR</p>
                      <p className="text-[10px] mt-0.5" style={{ color: "var(--tts-text-faint)" }}>
                        BUILT-IN READER
                      </p>
                    </div>
                  </button>
                  <button
                    onClick={scanWithExternal}
                    disabled={scanState === "scanning"}
                    className="border p-4 flex items-center gap-3 text-left disabled:opacity-50"
                    style={{ borderColor: "var(--tts-border)" }}
                  >
                    <UsbIcon />
                    <div>
                      <p className="text-xs tracking-wide">EXTERNAL UNIT</p>
                      <p className="text-[10px] mt-0.5" style={{ color: "var(--tts-text-faint)" }}>
                        USB SCANNER
                      </p>
                    </div>
                  </button>
                </div>
              </>
            ) : scanState === "success" && result ? (
              <div className="border p-10 text-center" style={{ borderColor: STATUS_COLOR[result.status] }}>
                <p className="text-xs tracking-wider" style={{ color: "var(--tts-text-faint)" }}>
                  SVC NO. {result.svcNo}
                </p>
                <h2 className="text-2xl tracking-wide mt-1">{result.name.toUpperCase()}</h2>
                <p
                  className="inline-block mt-6 px-5 py-2 text-xs tracking-wider border"
                  style={{ borderColor: STATUS_COLOR[result.status], color: STATUS_COLOR[result.status] }}
                >
                  {STATUS_LABEL[result.status] || result.status}
                </p>
                <div className="mt-8">
                  <button
                    onClick={() => {
                      setScanState("idle");
                      setResult(null);
                    }}
                    className="text-[10px] tracking-wide underline"
                    style={{ color: "var(--tts-text-faint)" }}
                  >
                    NEXT TRAINEE
                  </button>
                </div>
              </div>
            ) : scanState === "network" ? (
              <div className="border p-10 text-center" style={{ borderColor: "var(--tts-copper)" }}>
                <h2 className="text-sm tracking-wider" style={{ color: "var(--tts-copper)" }}>
                  NOT ON CAMP NETWORK
                </h2>
                <p className="mt-3 text-xs tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
                  {message || "CONNECT TO CAMP-PROVIDED WIFI AND TRY AGAIN."}
                </p>
                <div className="mt-8">
                  <button
                    onClick={() => {
                      setScanState("idle");
                      setMessage(null);
                    }}
                    className="text-[10px] tracking-wide underline"
                    style={{ color: "var(--tts-text-faint)" }}
                  >
                    TRY AGAIN
                  </button>
                </div>
              </div>
            ) : (
              <div className="border p-10 text-center" style={{ borderColor: "var(--tts-status-absent)" }}>
                <h2 className="text-sm tracking-wider" style={{ color: "var(--tts-status-absent)" }}>
                  SCAN NOT RECORDED
                </h2>
                <p className="mt-3 text-xs tracking-wide" style={{ color: "var(--tts-text-faint)" }}>
                  {message}
                </p>
                <div className="mt-8">
                  <button
                    onClick={() => {
                      setScanState("idle");
                      setMessage(null);
                    }}
                    className="text-[10px] tracking-wide underline"
                    style={{ color: "var(--tts-text-faint)" }}
                  >
                    TRY AGAIN
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Scan log rail */}
        <aside
          className="w-56 shrink-0 border-l px-4 py-6 hidden sm:block"
          style={{ borderColor: "var(--tts-border)", background: "var(--tts-bg-alt)" }}
        >
          <p className="text-[9px] tracking-[2px] mb-3" style={{ color: "var(--tts-text-faint)" }}>
            SCAN LOG // LIVE
          </p>
          {log.length === 0 && (
            <p className="text-[10px]" style={{ color: "var(--tts-text-faint)" }}>
              No scans yet this session.
            </p>
          )}
          {log.map((entry, i) => (
            <div
              key={i}
              className="border-b py-2"
              style={{ borderColor: "var(--tts-panel-raised)" }}
            >
              <p className="text-xs tracking-wide">{entry.name.toUpperCase()}</p>
              <div className="flex justify-between mt-0.5">
                <span className="text-[9px] tracking-wide" style={{ color: STATUS_COLOR[entry.status] }}>
                  {entry.status}
                </span>
                <span className="text-[9px]" style={{ color: "var(--tts-text-faint)" }}>
                  {entry.time}Z
                </span>
              </div>
            </div>
          ))}
          <div className="mt-5 pt-4 border-t" style={{ borderColor: "var(--tts-panel-raised)" }}>
            <p className="text-[9px] tracking-wide mb-1.5" style={{ color: "var(--tts-text-faint)" }}>
              SESSION TOTAL
            </p>
            <p className="text-xl">
              {log.length} <span className="text-[10px]" style={{ color: "var(--tts-text-faint)" }}>SCANNED</span>
            </p>
          </div>
        </aside>
      </div>

      <footer
        className="flex justify-between px-6 py-2 border-t text-[9px]"
        style={{ borderColor: "var(--tts-border)", color: "var(--tts-text-faint)" }}
      >
        <span>FAULT? REPORT TO DUTY OFFICER</span>
        <span>TTS v1.0</span>
      </footer>
    </div>
  );
}

function FingerIcon({ color }: { color: string }) {
  return (
    <svg width="42" height="42" viewBox="0 0 24 24" fill="none" style={{ color }}>
      <path
        d="M12 2a7 7 0 0 0-7 7v2a10 10 0 0 0 3 7.14M12 6a5 5 0 0 0-5 5v2a8 8 0 0 0 2.5 5.79M12 10a1 1 0 0 1 1 1v2a6 6 0 0 0 2.34 4.75M17 9v3a9 9 0 0 1-1.5 5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LaptopIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" style={{ color: "var(--tts-copper)" }}>
      <rect x="3" y="4" width="18" height="12" rx="0" stroke="currentColor" strokeWidth="1.6" />
      <path d="M2 20h20" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function UsbIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" style={{ color: "var(--tts-copper)" }}>
      <rect x="3" y="9" width="6" height="6" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9 12h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="17" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
