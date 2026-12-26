import { SessionRepository } from "../repositories/sessionRepository";
import { AttendanceRepository } from "../repositories/attendanceRepository";

export interface SitrepReport {
  date: string;
  presentZAFS: number;
  presentZWAFS: number;
  pass: number;
  awol: number;
  deserter: number;
  guard: number;
  absent: number;
  onRecess: number;
  grandTotal: number;
  morale: string;
}

function textFormat(r: SitrepReport): string {
  const lines = [
    `*TTS TRAINEES SITREP AS AT ${formatDate(r.date)}`,
    ``,
    `1. *a. Present -`,
    `        (1) ZAFS - ${r.presentZAFS}`,
    `        (2) ZWAFS - ${r.presentZWAFS}`,
    ``,
    `     *b. Pass - ${r.pass}`,
    ``,
    `     *c. AWOL - ${r.awol}, Deserter - ${r.deserter}`,
    ``,
    `     *d. Guard - ${r.guard}`,
    ``,
    `     *e. Absent - ${r.absent}`,
    ``,
    `     *f. On Recess - ${r.onRecess}`,
    ``,
    `     *g. Grand Total - ${r.grandTotal}`,
    ``,
    `2. *Morale* - ${r.morale}`,
  ];
  return lines.join("\n");
}

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }).toUpperCase();
}

/**
 * ReportFactory — Factory Method pattern.
 * Centralises creation of SitrepReport (and any future report variants),
 * keeping report-construction logic out of the API/controller layer.
 */
export const ReportFactory = {
  async createSitrepReport(sessionDate: string, morale = "High"): Promise<SitrepReport> {
    const session = await SessionRepository.findByDate(sessionDate);
    if (!session) {
      return {
        date: sessionDate,
        presentZAFS: 0,
        presentZWAFS: 0,
        pass: 0,
        awol: 0,
        deserter: 0,
        guard: 0,
        absent: 0,
        onRecess: 0,
        grandTotal: 0,
        morale,
      };
    }

    const counts = await AttendanceRepository.countsForSession(session.id);

    let presentZAFS = 0;
    let presentZWAFS = 0;
    let pass = 0;
    let awol = 0;
    let deserter = 0;
    let guard = 0;
    let absent = 0;
    let onRecess = 0;
    let grandTotal = 0;

    for (const row of counts) {
      const n = parseInt(row.count, 10);
      grandTotal += n;
      switch (row.status) {
        case "PRESENT":
        case "LATE":
          if (row.gender === "ZAF") presentZAFS += n;
          else if (row.gender === "ZWAF") presentZWAFS += n;
          break;
        case "PASS":
          pass += n;
          break;
        case "AWOL":
          awol += n;
          break;
        case "DESERTER":
          deserter += n;
          break;
        case "GUARD":
          guard += n;
          break;
        case "ABSENT":
          absent += n;
          break;
        case "ON_RECESS":
          onRecess += n;
          break;
        default:
          break; // SICK / ON_MISSION counted in grand total but no dedicated SITREP line
      }
    }

    return {
      date: sessionDate,
      presentZAFS,
      presentZWAFS,
      pass,
      awol,
      deserter,
      guard,
      absent,
      onRecess,
      grandTotal,
      morale,
    };
  },

  toText: textFormat,
};
