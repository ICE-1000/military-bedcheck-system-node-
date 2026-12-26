"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { Icon, type IconName } from "@/components/console/Icon";
import { Alert, Card, Field, Kpi, PageHeader } from "@/components/console/ui";

interface StrengthRow { serial: string; label: string; zaf: number; zwaf: number; total: number; sub?: boolean; bold?: boolean }
interface NominalRow { svcNo: string; rank: string; name: string; room: string; service: string; status: string; period?: string; remarks: string }
interface Annex { letter: string | null; title: string; rows: NominalRow[] }
interface SitrepDoc {
  reference: string;
  date: string;
  dateLong: string;
  dateShort: string;
  asAt: string;
  dayType: string;
  windowText: string;
  sessionFound: boolean;
  strength: StrengthRow[];
  figures: { roll: number; scanned: number; onTime: number; late: number; absent: number; authorised: number; unaccounted: number };
  authorised: NominalRow[];
  total: { zaf: number; zwaf: number; total: number };
  roll: { zaf: number; zwaf: number; total: number };
  unaccounted: number;
  morale: string;
  remarks: string;
  annexes: Annex[];
  preparedBy: string;
  generatedAt: string;
}

const FORMATS: { key: "pdf" | "docx" | "xlsx"; label: string; note: string; icon: IconName }[] = [
  { key: "pdf", label: "PDF", note: "For printing and sending", icon: "print" },
  { key: "docx", label: "Word", note: "To edit before signing", icon: "report" },
  { key: "xlsx", label: "Excel", note: "Figures and nominal rolls", icon: "download" },
];

const hrs = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
};

export default function SitrepPage() {
  const [date, setDate] = useState(todayISO());
  const [morale, setMorale] = useState("High");
  const [remarks, setRemarks] = useState("");
  const [doc, setDoc] = useState<SitrepDoc | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const query = (format: string) =>
    `/api/sitrep/document?date=${date}&morale=${encodeURIComponent(morale)}&remarks=${encodeURIComponent(remarks)}&format=${format}`;

  async function generate(e?: React.FormEvent) {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api(query("json"));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not generate the report");
      setDoc(data.document);
      setCopied(false);
    } catch (err) {
      setError(err instanceof TypeError ? "Cannot reach the server. Check that the system is running." : err instanceof Error ? err.message : "Could not generate the report");
    } finally {
      setLoading(false);
    }
  }

  async function download(format: "pdf" | "docx" | "xlsx") {
    setDownloading(format);
    setError(null);
    try {
      const res = await api(query(format));
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "The download failed");
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `TTS-SITREP-${date}.${format}`;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The download failed");
    } finally {
      setDownloading(null);
    }
  }

  async function copyText() {
    const res = await api(`/api/sitrep?date=${date}&morale=${encodeURIComponent(morale)}&remarks=${encodeURIComponent(remarks)}`);
    const data = await res.json();
    await navigator.clipboard.writeText(data.text);
    setCopied(true);
  }

  const stale = doc && (doc.date !== date || doc.morale !== morale || doc.remarks !== (remarks.trim() || "Nil."));

  return (
    <>
      <PageHeader
        crumbs={[{ label: "SITREP" }]}
        title="Situation report"
        description="The nightly trainees' SITREP, built from the bed check records. Run absentee evaluation first so every trainee is counted, check the preview, then download it to print and sign."
      />

      <div className="c-split">
        <div className="min-w-0">
          {error && <div className="mb-4"><Alert kind="bad">{error}</Alert></div>}
          {stale && (
            <div className="mb-4">
              <Alert kind="warn">The settings have changed since this preview. Select <b>Update preview</b> before downloading.</Alert>
            </div>
          )}

          {doc ? (
            <>
              <div className="c-kpis">
                <Kpi label="Trainees on the roll" value={doc.figures.roll} tone="#14502a" />
                <Kpi label="Scanned in" value={doc.figures.scanned} note={`${doc.figures.onTime} on time · ${doc.figures.late} late`} tone="#14502a" />
                <Kpi label="Late" value={doc.figures.late} tone="#a15c00" />
                <Kpi label="Absent" value={doc.figures.absent} tone="#b3161b" />
                <Kpi label="Authorised duty or leave" value={doc.figures.authorised} tone="#1f4e8c" />
                {doc.figures.unaccounted > 0 && <Kpi label="Not accounted for" value={doc.figures.unaccounted} note="No bed check record" tone="#b3161b" />}
              </div>
              <Paper doc={doc} />
            </>
          ) : (
            <Card>
              <div className="c-empty" style={{ padding: "80px 16px" }}>
                <strong>No report generated yet</strong>
                Choose the date, morale and any remarks, then select Generate SITREP.
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-5" style={{ position: "sticky", top: 16 }}>
          <form onSubmit={generate}>
            <Card
              title="Report details"
              footer={
                <button type="submit" className="c-btn c-btn--primary c-btn--block" disabled={loading}>
                  <Icon name={doc ? "refresh" : "report"} /> {loading ? "Generating…" : doc ? "Update preview" : "Generate SITREP"}
                </button>
              }
            >
              <div className="space-y-4">
                <Field label="Bed check date" required>
                  <input type="date" required className="c-input" value={date} onChange={(e) => setDate(e.target.value)} />
                </Field>
                <Field label="Morale" required>
                  <select className="c-input" value={morale} onChange={(e) => setMorale(e.target.value)}>
                    <option>High</option>
                    <option>Satisfactory</option>
                    <option>Low</option>
                  </select>
                </Field>
                <Field label="Remarks" hint="Printed as paragraph 6. Left blank, it reads “Nil.”">
                  <textarea
                    className="c-input"
                    style={{ height: 110, padding: "8px 10px", resize: "vertical" }}
                    maxLength={2000}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g. Two trainees admitted to the medical reception station for observation."
                  />
                </Field>
              </div>
            </Card>
          </form>

          <Card title="Download" subtitle={doc ? `${doc.reference}` : "Generate the report first"} bodyClass="">
            <ul>
              {FORMATS.map((f) => (
                <li key={f.key} className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: "1px solid var(--c-line)" }}>
                  <span className="grid place-items-center" style={{ width: 34, height: 34, background: "var(--c-green-tint)", color: "var(--c-green)", borderRadius: 3 }}>
                    <Icon name={f.icon} size={17} />
                  </span>
                  <span className="flex-1">
                    <b className="block text-[13.5px]">{f.label}</b>
                    <span className="text-[12px]" style={{ color: "var(--c-faint)" }}>{f.note}</span>
                  </span>
                  <button type="button" className="c-btn c-btn--sm" disabled={!doc || !!stale || !!downloading} onClick={() => download(f.key)}>
                    <Icon name="download" /> {downloading === f.key ? "Preparing…" : `.${f.key}`}
                  </button>
                </li>
              ))}
            </ul>
            <div className="px-4 py-3">
              <button type="button" className="c-btn c-btn--sm c-btn--block" disabled={!doc} onClick={copyText}>
                <Icon name={copied ? "check" : "copy"} /> {copied ? "Copied" : "Copy message text"}
              </button>
              <p className="mt-2 text-[12px]" style={{ color: "var(--c-faint)" }}>The short text version, for sending by message.</p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function Paper({ doc }: { doc: SitrepDoc }) {
  const annexes = doc.annexes.filter((a) => a.letter);
  return (
    <div className="sitrep-paper-stack">
      <article className="sitrep-paper">
        <header className="sp-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/tts-crest.webp" alt="" />
          <p className="sp-service">ZAMBIA AIR FORCE</p>
          <p className="sp-unit">TECHNICAL TRAINING SCHOOL</p>
          <div className="sp-rule" />
          <div className="sp-ref">
            <span>Ref:&nbsp; {doc.reference}</span>
            <span>{doc.dateLong}</span>
          </div>
        </header>

        <h2 className="sp-title">TRAINEES&apos; SITUATION REPORT (SITREP)</h2>
        <p className="sp-sub">AS AT {doc.asAt} HRS, {doc.dateLong.toUpperCase()}</p>

        {!doc.sessionFound && <p className="sp-warn">No bed check session is recorded for this date, so every figure is nil.</p>}

        <Para n="1." h="STRENGTH.">Trainee strength at bed check on {doc.dateLong} ({doc.dayType.toLowerCase()}) is as follows:</Para>
        <table className="sp-table sp-indent">
          <thead>
            <tr><th style={{ width: 44 }}>Ser</th><th className="l">Category</th><th>ZAF</th><th>ZWAF</th><th>Total</th></tr>
          </thead>
          <tbody>
            {doc.strength.map((r, i) => (
              <tr key={i} className={r.sub ? "sub" : r.bold ? "total" : undefined}>
                <td>{r.sub ? "" : r.serial}</td>
                <td className="l">{r.sub ? `${r.serial}  ${r.label}` : r.label}</td>
                <td>{r.zaf}</td>
                <td>{r.zwaf}</td>
                <td>{r.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="sp-note sp-indent">{reconcileNote(doc)}</p>

        <Para n="2." h="AUTHORISED DUTY OR LEAVE.">
          {doc.authorised.length
            ? `The following ${doc.authorised.length} trainee${doc.authorised.length === 1 ? " is" : "s are"} on authorised duty or leave:`
            : "Nil."}
        </Para>
        {doc.authorised.length > 0 && (
          <table className="sp-table sp-indent">
            <thead>
              <tr><th style={{ width: 36 }}>Ser</th><th className="l">Svc No</th><th className="l">Rank</th><th className="l">Name</th><th>Room</th><th className="l">Duty / leave</th><th className="l">Period</th></tr>
            </thead>
            <tbody>
              {doc.authorised.map((r, i) => (
                <tr key={`${r.svcNo}-${i}`}>
                  <td>{i + 1}</td>
                  <td className="l">{r.svcNo}</td>
                  <td className="l">{r.rank}</td>
                  <td className="l">{r.name.toUpperCase()}</td>
                  <td>{r.room}</td>
                  <td className="l">{r.status}</td>
                  <td className="l">{r.period ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <Para n="3." h="MORALE.">{doc.morale}.</Para>
        <Para n="4." h="BED CHECK.">{doc.windowText}</Para>
        <Para n="5." h="NOMINAL ROLLS." />
        <ol className="sp-list">
          {doc.annexes.map((a, i) => (
            <li key={a.title}>
              <span>{"ab"[i]}.</span>
              {a.title}:&nbsp; {a.letter ? <b>Annex {a.letter} ({a.rows.length}).</b> : "Nil."}
            </li>
          ))}
        </ol>
        <Para n="6." h="REMARKS.">{doc.remarks}</Para>

        <div className="sp-sign">
          <div>
            {annexes.length > 0 && (
              <>
                <b>Annexes:</b>
                {annexes.map((a) => <p key={a.letter}>{a.letter}.&nbsp;&nbsp;{a.title}.</p>)}
              </>
            )}
          </div>
          <div>
            <i className="dots" />
            <p>Signature</p>
            <i className="dots" style={{ marginTop: 26 }} />
            <p>Rank and name</p>
            <p><b>Duty Officer</b></p>
            <p className="sp-faint">Prepared by {doc.preparedBy}, {new Date(doc.generatedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} at {hrs(doc.generatedAt)} hrs</p>
          </div>
        </div>

        <footer className="sp-foot"><span>{doc.reference}</span><span>TTS Bed Check System</span><span>Page 1</span></footer>
      </article>

      {annexes.map((a) => (
        <article key={a.letter} className="sitrep-paper">
          <div className="sp-annex-ref">
            <b>ANNEX {a.letter} TO</b>
            <span>{doc.reference}</span>
            <span>DATED {doc.dateShort.toUpperCase()}</span>
          </div>
          <h2 className="sp-title" style={{ marginTop: 28 }}>{a.title.toUpperCase()}</h2>
          <p className="sp-sub sp-faint" style={{ fontWeight: 400 }}>Bed check of {doc.dateLong}</p>
          <table className="sp-table">
            <thead>
              <tr><th style={{ width: 40 }}>Ser</th><th className="l">Svc No</th><th className="l">Rank</th><th className="l">Name</th><th>Room</th><th>Svc</th><th className="l">Remarks</th></tr>
            </thead>
            <tbody>
              {a.rows.map((r, i) => (
                <tr key={`${r.svcNo}-${i}`}>
                  <td>{i + 1}</td>
                  <td className="l">{r.svcNo}</td>
                  <td className="l">{r.rank}</td>
                  <td className="l">{r.name.toUpperCase()}</td>
                  <td>{r.room}</td>
                  <td>{r.service}</td>
                  <td className="l">{r.remarks}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="sp-note">Total: {a.rows.length}.</p>
          <footer className="sp-foot"><span>{doc.reference}</span><span>TTS Bed Check System</span><span>Annex {a.letter}</span></footer>
        </article>
      ))}
    </div>
  );
}

function reconcileNote(doc: SitrepDoc): string {
  const f = doc.figures;
  if (!doc.sessionFound) return "No bed check session is recorded for this date, so no trainee is accounted for.";
  const added = f.scanned + f.absent + f.authorised + f.unaccounted;
  const sum =
    `b + c + d + e = ${f.scanned} + ${f.absent} + ${f.authorised} + ${f.unaccounted} = ${added}` +
    (added === f.roll ? ", the total on the roll." : `; the roll now shows ${f.roll} (trainees added or removed since).`);
  return f.unaccounted
    ? `${sum} ${f.unaccounted} trainee${f.unaccounted === 1 ? " has" : "s have"} no bed check record for this date.`
    : `${sum} All trainees on the roll are accounted for.`;
}

function Para({ n, h, children }: { n: string; h: string; children?: React.ReactNode }) {
  return (
    <p className="sp-para">
      <b className="num">{n}</b>
      <span><b>{h}</b>{children ? <>&nbsp; {children}</> : null}</span>
    </p>
  );
}
