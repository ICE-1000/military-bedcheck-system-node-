import ExcelJS from "exceljs";
import { CREST_PATH, ORG, reconcileNote, stamp, type Annex, type SitrepDocument } from "./model";

const FONT = "Arial";
const GREEN = "FF14502A";
const RED = "FFB3161B";
const GREY = "FF555555";
const HEAD_FILL = "FFE4E7E3";
const TOTAL_FILL = "FFF1F2F0";
const thin = { style: "thin" as const, color: { argb: "FF222222" } };
const box = { top: thin, left: thin, bottom: thin, right: thin };

type Sheet = ExcelJS.Worksheet;

function font(o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> {
  return { name: FONT, size: 10.5, ...o };
}

function line(ws: Sheet, row: number, from: number, to: number, value: string, f: Partial<ExcelJS.Font> = {}, align: Partial<ExcelJS.Alignment> = {}, height?: number) {
  if (to > from) ws.mergeCells(row, from, row, to);
  const c = ws.getCell(row, from);
  c.value = value;
  c.font = font(f);
  c.alignment = { vertical: "middle", wrapText: true, ...align };
  if (height) ws.getRow(row).height = height;
}

function setup(ws: Sheet, doc: SitrepDocument) {
  ws.pageSetup = {
    paperSize: 9,
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.6, right: 0.6, top: 0.6, bottom: 0.75, header: 0.3, footer: 0.3 },
  };
  ws.headerFooter.oddFooter = `&L&8${doc.reference}&C&8TTS Bed Check System&R&8Page &P of &N`;
  ws.views = [{ showGridLines: false }];
  ws.properties.defaultRowHeight = 17;
}

const CREST_PX = 74;
const EMU_PER_PX = 9525;

function letterhead(ws: Sheet, cols: number, crestId: number) {
  for (let r = 1; r <= 5; r++) ws.getRow(r).height = 16;
  const px = ws.columns.slice(0, cols).map((c) => Math.round((c.width ?? 9) * 7 + 5));
  let left = (px.reduce((a, b) => a + b, 0) - CREST_PX) / 2;
  let col = 0;
  while (left > px[col]!) left -= px[col++]!;
  ws.addImage(crestId, {
    tl: { nativeCol: col, nativeColOff: Math.round(left * EMU_PER_PX), nativeRow: 0, nativeRowOff: 3 * EMU_PER_PX } as unknown as ExcelJS.Anchor,
    ext: { width: CREST_PX, height: CREST_PX },
    editAs: "oneCell",
  });
  line(ws, 6, 1, cols, ORG.service, { bold: true, size: 12 }, { horizontal: "center" }, 18);
  line(ws, 7, 1, cols, ORG.unit, { bold: true, size: 11, color: { argb: GREEN } }, { horizontal: "center" }, 16);
  for (let c = 1; c <= cols; c++) {
    ws.getCell(8, c).border = { bottom: { style: "thick", color: { argb: GREEN } } };
    ws.getCell(9, c).border = { bottom: { style: "thin", color: { argb: RED } } };
  }
  ws.getRow(8).height = 5;
  ws.getRow(9).height = 3;
}

export async function renderSitrepXlsx(doc: SitrepDocument): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "TTS Bed Check System";
  wb.title = `Trainees' SITREP as at ${doc.asAt} hrs ${doc.dateLong}`;
  wb.subject = doc.reference;
  wb.created = doc.generatedAt;
  const crestId = wb.addImage({ filename: CREST_PATH, extension: "png" });

  const ws = wb.addWorksheet("SITREP", { properties: { tabColor: { argb: GREEN } } });
  ws.columns = [
    { width: 5 },
    { width: 7 },
    { width: 36 },
    { width: 11 },
    { width: 12 },
    { width: 14 },
  ];
  setup(ws, doc);
  letterhead(ws, 6, crestId);
  ws.pageSetup.fitToHeight = doc.authorised.length > 12 ? 0 : 1;

  line(ws, 10, 1, 3, `Ref:  ${doc.reference}`, {}, {}, 18);
  line(ws, 10, 4, 6, doc.dateLong, {}, { horizontal: "right" });
  line(ws, 12, 1, 6, "TRAINEES' SITUATION REPORT (SITREP)", { bold: true, size: 13, underline: true }, { horizontal: "center" }, 20);
  line(ws, 13, 1, 6, `AS AT ${doc.asAt} HRS, ${doc.dateLong.toUpperCase()}`, { bold: true, size: 11 }, { horizontal: "center" }, 17);

  let r = 15;
  const para = (num: string, heading: string, body: string, height = 17) => {
    ws.getCell(r, 1).value = num;
    ws.getCell(r, 1).font = font({ bold: true });
    ws.getCell(r, 1).alignment = { vertical: "top" };
    ws.mergeCells(r, 2, r, 6);
    const c = ws.getCell(r, 2);
    c.value = { richText: [{ text: heading, font: font({ bold: true }) }, ...(body ? [{ text: `  ${body}`, font: font() }] : [])] };
    c.alignment = { wrapText: true, vertical: "top" };
    ws.getRow(r).height = height;
    r++;
  };

  para("1.", "STRENGTH.", `Trainee strength at bed check on ${doc.dateLong} (${doc.dayType.toLowerCase()}) is as follows:`, 30);
  r++;
  const grid = (header: string[], rows: { v: (string | number)[]; italic?: boolean; bold?: boolean; fill?: string }[], left: number[]) => {
    const align = (i: number): Partial<ExcelJS.Alignment> => ({
      horizontal: left.includes(i) ? "left" : "center",
      vertical: "middle",
      indent: left.includes(i) ? 1 : 0,
      wrapText: true,
    });
    header.forEach((h, i) => {
      const c = ws.getCell(r, i + 2);
      c.value = h;
      c.font = font({ bold: true, size: 10 });
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_FILL } };
      c.border = box;
      c.alignment = align(i);
    });
    ws.getRow(r).height = 19;
    r++;
    for (const row of rows) {
      row.v.forEach((v, i) => {
        const c = ws.getCell(r, i + 2);
        c.value = v;
        c.font = font({ size: 10, bold: row.bold, italic: row.italic });
        c.border = box;
        c.alignment = align(i);
        if (row.fill) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: row.fill } };
      });
      const lines = Math.max(...row.v.map((v, i) => Math.ceil(String(v).length / ((ws.getColumn(i + 2).width ?? 10) * 1.1))));
      ws.getRow(r).height = lines > 1 ? 30 : 18;
      r++;
    }
  };

  grid(
    ["Ser", "Category", "ZAF", "ZWAF", "Total"],
    doc.strength.map((s) => ({
      v: [s.sub ? "" : s.serial, s.sub ? `      ${s.serial}  ${s.label}` : s.label, s.zaf, s.zwaf, s.total],
      italic: s.sub,
      bold: s.bold,
      fill: s.bold ? TOTAL_FILL : undefined,
    })),
    [1]
  );
  r++;
  line(ws, r, 2, 6, reconcileNote(doc), { italic: true, size: 9.5, color: { argb: GREY } }, {}, 28);
  r += 2;
  para(
    "2.",
    "AUTHORISED DUTY OR LEAVE.",
    doc.authorised.length
      ? `The following ${doc.authorised.length} trainee${doc.authorised.length === 1 ? " is" : "s are"} on authorised duty or leave:`
      : "Nil.",
    doc.authorised.length ? 30 : 17
  );
  if (doc.authorised.length) {
    r++;
    grid(
      ["Ser", "Svc No, rank and name", "Room", "Duty / leave", "Period"],
      doc.authorised.map((a, i) => ({ v: [i + 1, `${a.svcNo}   ${a.rank}   ${a.name.toUpperCase()}`, a.room, a.status, a.period ?? "—"] })),
      [1, 3]
    );
  }
  r++;
  para("3.", "MORALE.", `${doc.morale}.`);
  r++;
  para("4.", "BED CHECK.", doc.windowText, 30);
  r++;
  para("5.", "NOMINAL ROLLS.", "");
  doc.annexes.forEach((a, i) => {
    ws.getCell(r, 2).value = `${"ab"[i]}.`;
    ws.getCell(r, 2).font = font();
    ws.getCell(r, 2).alignment = { horizontal: "center" };
    ws.mergeCells(r, 3, r, 6);
    ws.getCell(r, 3).value = {
      richText: [
        { text: `${a.title}:  `, font: font() },
        { text: a.letter ? `Annex ${a.letter} (${a.rows.length}).` : "Nil.", font: font({ bold: !!a.letter }) },
      ],
    };
    ws.getCell(r, 3).alignment = { wrapText: true };
    ws.getRow(r).height = 17;
    r++;
  });
  r++;
  para("6.", "REMARKS.", doc.remarks, Math.max(17, Math.ceil(doc.remarks.length / 70) * 15));

  r += 2;
  const sigTop = r;
  const sig = (text: string, o: Partial<ExcelJS.Font> = {}, dotted = false) => {
    ws.mergeCells(r, 4, r, 6);
    const c = ws.getCell(r, 4);
    c.value = text;
    c.font = font(o);
    if (dotted) for (let col = 4; col <= 6; col++) ws.getCell(r - 1, col).border = { bottom: { style: "dotted", color: { argb: "FF222222" } } };
    r++;
  };
  sig("Signature", { size: 9.5 }, true);
  r += 1;
  sig("Rank and name", { size: 9.5 }, true);
  sig("Duty Officer", { bold: true });
  sig(`Prepared by ${doc.preparedBy}, ${stamp(doc.generatedAt)}`, { size: 8.5, color: { argb: GREY } });
  const attached = doc.annexes.filter((a) => a.letter);
  if (attached.length) {
    let ar = sigTop + 2;
    ws.mergeCells(ar, 1, ar, 3);
    ws.getCell(ar, 1).value = "Annexes:";
    ws.getCell(ar, 1).font = font({ bold: true, size: 10 });
    for (const a of attached) {
      ar++;
      ws.mergeCells(ar, 1, ar, 3);
      ws.getCell(ar, 1).value = `${a.letter}.   ${a.title}.`;
      ws.getCell(ar, 1).font = font({ size: 10 });
    }
  }
  ws.pageSetup.printArea = `A1:F${r}`;

  for (const a of doc.annexes) if (a.letter) annexSheet(wb, doc, a, crestId);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

function annexSheet(wb: ExcelJS.Workbook, doc: SitrepDocument, a: Annex, crestId: number) {
  const ws = wb.addWorksheet(`Annex ${a.letter}`);
  ws.columns = [{ width: 6 }, { width: 13 }, { width: 16 }, { width: 30 }, { width: 8 }, { width: 7 }, { width: 14 }, { width: 28 }];
  setup(ws, doc);
  letterhead(ws, 8, crestId);
  line(ws, 10, 6, 8, `ANNEX ${a.letter} TO ${doc.reference}`, { bold: true, size: 10 }, { horizontal: "right" });
  line(ws, 11, 6, 8, `DATED ${doc.dateShort.toUpperCase()}`, { size: 10 }, { horizontal: "right" });
  line(ws, 13, 1, 8, a.title.toUpperCase(), { bold: true, size: 12, underline: true }, { horizontal: "center" }, 20);
  line(ws, 14, 1, 8, `Bed check of ${doc.dateLong}`, { size: 10, color: { argb: GREY } }, { horizontal: "center" });

  const top = 16;
  const header = ["Ser", "Svc No", "Rank", "Name", "Room", "Svc", "Status", "Remarks"];
  header.forEach((h, i) => {
    const c = ws.getCell(top, i + 1);
    c.value = h;
    c.font = font({ bold: true, size: 10 });
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEAD_FILL } };
    c.border = box;
    c.alignment = { horizontal: [0, 4, 5].includes(i) ? "center" : "left", vertical: "middle", indent: [0, 4, 5].includes(i) ? 0 : 1 };
  });
  ws.getRow(top).height = 19;
  a.rows.forEach((row, i) => {
    const values = [i + 1, row.svcNo, row.rank, row.name.toUpperCase(), row.room, row.service, row.status, row.remarks];
    values.forEach((v, j) => {
      const c = ws.getCell(top + 1 + i, j + 1);
      c.value = v;
      c.font = font({ size: 10 });
      c.border = box;
      c.alignment = { horizontal: [0, 4, 5].includes(j) ? "center" : "left", vertical: "middle", wrapText: j === 7, indent: [0, 4, 5].includes(j) ? 0 : 1 };
      if (j === 1) c.numFmt = "@";
    });
    ws.getRow(top + 1 + i).height = 18;
  });
  const last = top + a.rows.length;
  ws.autoFilter = { from: { row: top, column: 1 }, to: { row: last, column: 8 } };
  ws.views = [{ state: "frozen", ySplit: top, showGridLines: false }];
  line(ws, last + 2, 1, 4, `Total: ${a.rows.length}.`, { italic: true, size: 9.5, color: { argb: GREY } });
  ws.pageSetup.printArea = `A1:H${last + 2}`;
  ws.pageSetup.printTitlesRow = `${top}:${top}`;
}
