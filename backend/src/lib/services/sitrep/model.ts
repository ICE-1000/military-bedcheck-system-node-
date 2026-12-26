import path from "path";
import { SessionRepository } from "../../repositories/sessionRepository";
import { AttendanceRepository } from "../../repositories/attendanceRepository";
import { TraineeRepository } from "../../repositories/traineeRepository";

export const CREST_PATH = path.join(__dirname, "../../../../assets/tts-crest.png");

export const ORG = {
  service: "ZAMBIA AIR FORCE",
  unit: "TECHNICAL TRAINING SCHOOL",
  motto: "To Strive for Excellence",
};

export interface StrengthRow {
  serial: string;
  label: string;
  zaf: number;
  zwaf: number;
  total: number;
  sub?: boolean;
  bold?: boolean;
}

export interface NominalRow {
  svcNo: string;
  rank: string;
  name: string;
  room: string;
  service: string;
  status: string;
  period?: string;
  remarks: string;
}

export interface Annex {
  letter: string | null;
  title: string;
  rows: NominalRow[];
}

export interface SitrepDocument {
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
  generatedAt: Date;
}

const STATUS_LABEL: Record<string, string> = {
  PRESENT: "Present",
  LATE: "Late",
  PASS: "Pass",
  AWOL: "AWOL",
  DESERTER: "Deserter",
  GUARD: "Guard",
  ABSENT: "Absent",
  ON_RECESS: "On recess",
  SICK: "Sick",
  ON_MISSION: "On mission",
};

const SERIOUSNESS = ["Deserter", "AWOL", "Absent"];

const AUTHORISED = ["GUARD", "PASS", "SICK", "ON_MISSION", "ON_RECESS"];
const AUTHORISED_LABELS = AUTHORISED.map((s) => STATUS_LABEL[s]!);

function period(from: string, to: string) {
  const d = (iso: string, o: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", o);
  const full = { day: "2-digit", month: "short", year: "2-digit" } as const;
  if (from === to) return d(from, full);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${d(from, { day: "2-digit" })}–${d(to, full)}`;
  return `${d(from, { day: "2-digit", month: "short" })} – ${d(to, full)}`;
}

export function hrs(iso: string | Date): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
}

function longDate(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}
function shortDate(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" });
}

export function stamp(d: Date): string {
  return `${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} at ${hrs(d)} hrs`;
}

export async function buildSitrep(
  date: string,
  morale: string,
  remarks: string,
  preparedBy: string
): Promise<SitrepDocument> {
  const session = await SessionRepository.findByDate(date);
  const [records, roll] = await Promise.all([
    session ? AttendanceRepository.nominalRollForSession(session.id) : Promise.resolve([]),
    TraineeRepository.rollStrength(date),
  ]);

  const tally = (statuses: string[]) => {
    const rows = records.filter((r) => statuses.includes(r.status));
    const zaf = rows.filter((r) => r.gender === "ZAF").length;
    const zwaf = rows.filter((r) => r.gender === "ZWAF").length;
    return { zaf, zwaf, total: rows.length };
  };

  const total = tally(Object.keys(STATUS_LABEL));
  const rollTotal = roll.zaf + roll.zwaf;
  const scanned = tally(["PRESENT", "LATE"]);
  const absent = tally(["ABSENT", "AWOL", "DESERTER"]);
  const authorised = tally(AUTHORISED);
  const missing = {
    zaf: Math.max(0, roll.zaf - total.zaf),
    zwaf: Math.max(0, roll.zwaf - total.zwaf),
  };
  const unaccounted = { ...missing, total: missing.zaf + missing.zwaf };

  const strength: StrengthRow[] = [
    { serial: "a.", label: "Total trainees on the roll", ...roll, total: rollTotal, bold: true },
    { serial: "b.", label: "Scanned in at bed check", ...scanned },
    { serial: "(1)", label: "On time", ...tally(["PRESENT"]), sub: true },
    { serial: "(2)", label: "Late", ...tally(["LATE"]), sub: true },
    { serial: "c.", label: "Absent", ...absent },
    { serial: "(1)", label: "Absent (1 or 2 days in a row)", ...tally(["ABSENT"]), sub: true },
    { serial: "(2)", label: "AWOL, Absent Without Leave (3 to 20 days)", ...tally(["AWOL"]), sub: true },
    { serial: "(3)", label: "Deserter (21 days or more)", ...tally(["DESERTER"]), sub: true },
    { serial: "d.", label: "On authorised duty or leave", ...authorised },
    { serial: "(1)", label: "Guard", ...tally(["GUARD"]), sub: true },
    { serial: "(2)", label: "Pass", ...tally(["PASS"]), sub: true },
    { serial: "(3)", label: "Sick", ...tally(["SICK"]), sub: true },
    { serial: "(4)", label: "On mission", ...tally(["ON_MISSION"]), sub: true },
    { serial: "(5)", label: "On recess", ...tally(["ON_RECESS"]), sub: true },
    { serial: "e.", label: "Not accounted for (no bed check record)", ...unaccounted },
  ];

  const nominal = (statuses: string[], remark: (r: (typeof records)[number]) => string): NominalRow[] =>
    records
      .filter((r) => statuses.includes(r.status))
      .map((r) => ({
        svcNo: r.svc_no,
        rank: r.rank_name,
        name: r.name,
        room: r.room_no,
        service: r.gender,
        status: STATUS_LABEL[r.status] ?? r.status,
        period: r.flag_start && r.flag_end ? period(r.flag_start, r.flag_end) : undefined,
        remarks: remark(r),
      }));

  const annexes: Annex[] = [
    {
      letter: null,
      title: "Nominal roll of absentees, AWOL and deserters",
      rows: nominal(["DESERTER", "AWOL", "ABSENT"], (r) =>
        [
          STATUS_LABEL[r.status],
          r.unexplained_miss_count ? `${r.unexplained_miss_count} absence${r.unexplained_miss_count === 1 ? "" : "s"} in a row` : "",
          r.remarks ?? "",
        ].filter(Boolean).join("; ")
      ).sort((a, b) => SERIOUSNESS.indexOf(a.status) - SERIOUSNESS.indexOf(b.status)),
    },
    {
      letter: null,
      title: "Nominal roll of trainees who reported late",
      rows: nominal(["LATE"], (r) => (r.timestamp_scanned ? `Reported ${hrs(r.timestamp_scanned)} hrs` : "")),
    },
  ];

  let next = 0;
  for (const annex of annexes) if (annex.rows.length) annex.letter = "AB"[next++]!;

  const authorisedRoll = nominal(AUTHORISED, (r) => r.remarks ?? "").sort(
    (x, y) => AUTHORISED_LABELS.indexOf(x.status) - AUTHORISED_LABELS.indexOf(y.status)
  );

  const asAt = session ? hrs(session.late_window_end) : "2330";
  return {
    reference: `TTS/SITREP/${date.replace(/-/g, "")}`,
    date,
    dateLong: longDate(date),
    dateShort: shortDate(date),
    asAt,
    dayType: session ? (session.day_type === "WEEKEND" ? "Weekend" : "Weekday") : "—",
    windowText: session
      ? `Bed check held ${hrs(session.window_start)}–${hrs(session.window_end)} hrs, late reporting until ${hrs(session.late_window_end)} hrs${session.is_manual_override ? " (times varied by the Duty Officer)" : ""}.`
      : "No bed check session is recorded for this date.",
    sessionFound: !!session,
    strength,
    figures: {
      roll: rollTotal,
      scanned: scanned.total,
      onTime: tally(["PRESENT"]).total,
      late: tally(["LATE"]).total,
      absent: absent.total,
      authorised: authorised.total,
      unaccounted: unaccounted.total,
    },
    authorised: authorisedRoll,
    total,
    roll: { ...roll, total: rollTotal },
    unaccounted: unaccounted.total,
    morale,
    remarks: remarks.trim() || "Nil.",
    annexes,
    preparedBy,
    generatedAt: new Date(),
  };
}

export function reconcileNote(doc: SitrepDocument): string {
  const f = doc.figures;
  const added = f.scanned + f.absent + f.authorised + f.unaccounted;
  const sum =
    `b + c + d + e = ${f.scanned} + ${f.absent} + ${f.authorised} + ${f.unaccounted} = ${added}` +
    (added === f.roll ? ", the total on the roll." : `; the roll now shows ${f.roll} (trainees added or removed since).`);
  if (!doc.sessionFound) return "No bed check session is recorded for this date, so no trainee is accounted for.";
  return f.unaccounted
    ? `${sum} ${f.unaccounted} trainee${f.unaccounted === 1 ? " has" : "s have"} no bed check record for this date.`
    : `${sum} All trainees on the roll are accounted for.`;
}

export function messageText(doc: SitrepDocument): string {
  const lines = [`*TTS TRAINEES SITREP AS AT ${doc.asAt} HRS, ${doc.dateLong.toUpperCase()}*`, "", "1. *Strength*"];
  for (const r of doc.strength) {
    const split = r.bold ? ` (ZAF ${r.zaf}, ZWAF ${r.zwaf})` : "";
    lines.push(`${r.sub ? "        " : "    "}${r.serial} ${r.label} - ${r.total}${split}`);
  }
  lines.push("", "2. *Authorised duty or leave*");
  if (doc.authorised.length) {
    doc.authorised.forEach((a, i) =>
      lines.push(`    ${i + 1}. ${a.svcNo} ${a.rank} ${a.name.toUpperCase()} - ${a.status}${a.period ? ` (${a.period})` : ""}`)
    );
  } else lines.push("    Nil");
  lines.push("", `3. *Morale* - ${doc.morale}`);
  if (doc.remarks !== "Nil.") lines.push("", `4. *Remarks* - ${doc.remarks}`);
  return lines.join("\n");
}

export function fileBase(doc: SitrepDocument) {
  return `TTS-SITREP-${doc.date}`;
}
