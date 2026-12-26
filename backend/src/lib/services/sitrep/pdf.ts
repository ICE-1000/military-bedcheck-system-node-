import PDFDocument from "pdfkit";
import { CREST_PATH, ORG, reconcileNote, stamp, type Annex, type SitrepDocument } from "./model";

const GREEN = "#14502a";
const RED = "#b3161b";
const INK = "#111111";
const GREY = "#555555";
const RULE = "#222222";
const HEAD_FILL = "#e4e7e3";
const TOTAL_FILL = "#f1f2f0";

const M = { top: 46, bottom: 64, side: 62 };
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const CONTENT_W = PAGE_W - M.side * 2;

type Col = { header: string; width: number; align?: "left" | "center" | "right" };
type Row = { cells: string[]; bold?: boolean; fill?: string; italic?: boolean };

export function renderSitrepPdf(doc: SitrepDocument): Promise<Buffer> {
  const pdf = new PDFDocument({
    size: "A4",
    margins: { top: M.top, bottom: M.bottom, left: M.side, right: M.side },
    bufferPages: true,
    info: {
      Title: `Trainees' SITREP as at ${doc.asAt} hrs ${doc.dateLong}`,
      Author: `${ORG.unit}, ${ORG.service}`,
      Subject: doc.reference,
      Creator: "TTS Bed Check System",
    },
  });
  const chunks: Buffer[] = [];
  pdf.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => pdf.on("end", () => resolve(Buffer.concat(chunks))));

  letterhead(pdf, doc);

  pdf.moveDown(1.1);
  pdf.font("Helvetica-Bold").fontSize(13).fillColor(INK)
    .text("TRAINEES' SITUATION REPORT (SITREP)", M.side, pdf.y, { width: CONTENT_W, align: "center", underline: true });
  pdf.moveDown(0.25);
  pdf.font("Helvetica-Bold").fontSize(11)
    .text(`AS AT ${doc.asAt} HRS, ${doc.dateLong.toUpperCase()}`, { width: CONTENT_W, align: "center" });
  pdf.moveDown(1.1);

  para(pdf, "1.", "STRENGTH.", `Trainee strength at bed check on ${doc.dateLong} (${doc.dayType.toLowerCase()}) is as follows:`);
  pdf.moveDown(0.5);
  table(pdf, M.side + 24, [
    { header: "Ser", width: 40, align: "center" },
    { header: "Category", width: CONTENT_W - 24 - 40 - 3 * 62 },
    { header: "ZAF", width: 62, align: "center" },
    { header: "ZWAF", width: 62, align: "center" },
    { header: "Total", width: 62, align: "center" },
  ], doc.strength.map<Row>((r) => ({
    cells: [r.sub ? "" : r.serial, r.sub ? `      ${r.serial}  ${r.label}` : r.label, String(r.zaf), String(r.zwaf), String(r.total)],
    italic: r.sub,
    bold: r.bold,
    fill: r.bold ? TOTAL_FILL : undefined,
  })));
  pdf.moveDown(0.6);
  pdf.font("Helvetica-Oblique").fontSize(9.5).fillColor(GREY).text(reconcileNote(doc), M.side + 24, pdf.y, { width: CONTENT_W - 24 });
  pdf.fillColor(INK);
  pdf.moveDown(0.9);

  para(
    pdf, "2.", "AUTHORISED DUTY OR LEAVE.",
    doc.authorised.length
      ? `The following ${doc.authorised.length} trainee${doc.authorised.length === 1 ? " is" : "s are"} on authorised duty or leave:`
      : "Nil."
  );
  if (doc.authorised.length) {
    pdf.moveDown(0.5);
    const w = { ser: 26, svc: 54, rank: 90, room: 36, duty: 58, period: 66 };
    const name = CONTENT_W - w.ser - w.svc - w.rank - w.room - w.duty - w.period;
    table(pdf, M.side, [
      { header: "Ser", width: w.ser, align: "center" },
      { header: "Svc No", width: w.svc },
      { header: "Rank", width: w.rank },
      { header: "Name", width: name },
      { header: "Room", width: w.room, align: "center" },
      { header: "Duty / leave", width: w.duty },
      { header: "Period", width: w.period },
    ], doc.authorised.map((r, i) => ({
      cells: [String(i + 1), r.svcNo, r.rank, r.name.toUpperCase(), r.room, r.status, r.period ?? "—"],
    })), 9);
  }
  pdf.moveDown(0.9);

  para(pdf, "3.", "MORALE.", `${doc.morale}.`);
  pdf.moveDown(0.7);

  para(pdf, "4.", "BED CHECK.", doc.windowText);
  pdf.moveDown(0.7);

  para(pdf, "5.", "NOMINAL ROLLS.", "");
  pdf.moveDown(0.3);
  doc.annexes.forEach((a, i) => {
    const sub = "ab"[i];
    const where = a.letter ? `Annex ${a.letter} (${a.rows.length}).` : "Nil.";
    keep(pdf, 16);
    const y = pdf.y;
    pdf.font("Helvetica").fontSize(10.5).text(`${sub}.`, M.side + 24, y);
    pdf.text(`${a.title}:  ${where}`, M.side + 48, y, { width: CONTENT_W - 48 });
    pdf.moveDown(0.3);
  });
  pdf.moveDown(0.7);

  para(pdf, "6.", "REMARKS.", doc.remarks);

  const annexList = doc.annexes.filter((a) => a.letter);
  const sigTop = signature(pdf, doc);
  const end = pdf.y;

  if (annexList.length) {
    let y = sigTop + 34;
    pdf.font("Helvetica-Bold").fontSize(10).fillColor(INK).text("Annexes:", M.side, y);
    y += 15;
    for (const a of annexList) {
      pdf.font("Helvetica").fontSize(10).text(`${a.letter}.`, M.side, y);
      pdf.text(`${a.title}.`, M.side + 18, y, { width: 220 });
      y = pdf.y + 2;
    }
    pdf.y = Math.max(end, y);
  }
  for (const a of annexList) annexPage(pdf, doc, a);

  footer(pdf, doc);
  pdf.end();
  return done;
}

function letterhead(pdf: PDFKit.PDFDocument, doc: SitrepDocument) {
  const crest = 58;
  pdf.image(CREST_PATH, (PAGE_W - crest) / 2, M.top, { width: crest });
  pdf.y = M.top + crest + 8;
  pdf.font("Helvetica-Bold").fontSize(12).fillColor(INK).text(ORG.service, M.side, pdf.y, { width: CONTENT_W, align: "center", characterSpacing: 1.2 });
  pdf.font("Helvetica-Bold").fontSize(10.5).fillColor(GREEN).text(ORG.unit, { width: CONTENT_W, align: "center", characterSpacing: 1 });
  const y = pdf.y + 8;
  pdf.rect(M.side, y, CONTENT_W, 2.2).fill(GREEN);
  pdf.rect(M.side, y + 3.4, CONTENT_W, 0.9).fill(RED);
  pdf.fillColor(INK);
  pdf.y = y + 14;
  const top = pdf.y;
  pdf.font("Helvetica").fontSize(10).text(`Ref:  ${doc.reference}`, M.side, top);
  pdf.text(doc.dateLong, M.side, top, { width: CONTENT_W, align: "right" });
}

function para(pdf: PDFKit.PDFDocument, num: string, heading: string, body: string) {
  keep(pdf, 40);
  const y = pdf.y;
  pdf.font("Helvetica-Bold").fontSize(10.5).fillColor(INK).text(num, M.side, y);
  pdf.text(heading, M.side + 24, y, { continued: !!body, underline: false });
  if (body) pdf.font("Helvetica").text(`  ${body}`, { width: CONTENT_W - 24, lineGap: 2 });
}

function keep(pdf: PDFKit.PDFDocument, h: number) {
  if (pdf.y + h > PAGE_H - M.bottom) pdf.addPage();
}

function table(pdf: PDFKit.PDFDocument, x: number, cols: Col[], rows: Row[], size = 10) {
  const pad = 4;
  const width = cols.reduce((s, c) => s + c.width, 0);

  const heightOf = (cells: string[], font: string) => {
    pdf.font(font).fontSize(size);
    return Math.max(...cells.map((t, i) => pdf.heightOfString(t || " ", { width: cols[i]!.width - pad * 2 }))) + pad * 2;
  };
  const drawRow = (cells: string[], y: number, h: number, font: string, fill?: string) => {
    if (fill) pdf.rect(x, y, width, h).fill(fill);
    pdf.fillColor(INK).font(font).fontSize(size);
    let cx = x;
    cells.forEach((t, i) => {
      const c = cols[i]!;
      pdf.text(t, cx + pad, y + pad, { width: c.width - pad * 2, align: c.align ?? "left" });
      cx += c.width;
    });
    pdf.lineWidth(0.6).strokeColor(RULE).rect(x, y, width, h).stroke();
    cx = x;
    for (const c of cols.slice(0, -1)) {
      cx += c.width;
      pdf.moveTo(cx, y).lineTo(cx, y + h).stroke();
    }
  };
  const header = () => {
    const h = heightOf(cols.map((c) => c.header), "Helvetica-Bold");
    const y = pdf.y;
    drawRow(cols.map((c) => c.header), y, h, "Helvetica-Bold", HEAD_FILL);
    pdf.y = y + h;
  };

  keep(pdf, 60);
  header();
  for (const r of rows) {
    const font = r.bold ? "Helvetica-Bold" : r.italic ? "Helvetica-Oblique" : "Helvetica";
    const h = heightOf(r.cells, font);
    if (pdf.y + h > PAGE_H - M.bottom) {
      pdf.addPage();
      header();
    }
    const y = pdf.y;
    drawRow(r.cells, y, h, font, r.fill);
    pdf.y = y + h;
  }
  pdf.x = M.side;
}

function signature(pdf: PDFKit.PDFDocument, doc: SitrepDocument): number {
  keep(pdf, 110);
  pdf.moveDown(2.2);
  const x = PAGE_W - M.side - 210;
  let y = pdf.y;
  const top = y;
  pdf.font("Helvetica").fontSize(10.5).fillColor(INK);
  pdf.moveTo(x, y).lineTo(x + 210, y).dash(1.2, { space: 2 }).lineWidth(0.7).stroke().undash();
  y += 5;
  pdf.text("Signature", x, y, { width: 210 });
  y += 26;
  pdf.moveTo(x, y).lineTo(x + 210, y).dash(1.2, { space: 2 }).stroke().undash();
  y += 5;
  pdf.text("Rank and name", x, y, { width: 210 });
  pdf.font("Helvetica-Bold").text("Duty Officer", x, y + 16, { width: 210 });
  pdf.font("Helvetica").fillColor(GREY).fontSize(9).text(`Prepared by ${doc.preparedBy}, ${stamp(doc.generatedAt)}`, x, y + 31, { width: 210 });
  pdf.fillColor(INK);
  pdf.x = M.side;
  pdf.y = y + 50;
  return top;
}

function annexPage(pdf: PDFKit.PDFDocument, doc: SitrepDocument, a: Annex) {
  pdf.addPage();
  pdf.font("Helvetica-Bold").fontSize(10).fillColor(INK)
    .text(`ANNEX ${a.letter} TO`, M.side, M.top, { width: CONTENT_W, align: "right" });
  pdf.font("Helvetica").text(`${doc.reference}`, { width: CONTENT_W, align: "right" });
  pdf.text(`DATED ${doc.dateShort.toUpperCase()}`, { width: CONTENT_W, align: "right" });
  pdf.moveDown(2);
  pdf.font("Helvetica-Bold").fontSize(12).text(a.title.toUpperCase(), M.side, pdf.y, { width: CONTENT_W, align: "center", underline: true });
  pdf.font("Helvetica").fontSize(10).fillColor(GREY)
    .text(`Bed check of ${doc.dateLong}`, { width: CONTENT_W, align: "center" });
  pdf.fillColor(INK);
  pdf.moveDown(1.4);
  const w = { ser: 30, svc: 66, rank: 72, room: 40, svc2: 36 };
  const rest = CONTENT_W - w.ser - w.svc - w.rank - w.room - w.svc2;
  table(pdf, M.side, [
    { header: "Ser", width: w.ser, align: "center" },
    { header: "Svc No", width: w.svc },
    { header: "Rank", width: w.rank },
    { header: "Name", width: Math.round(rest * 0.52) },
    { header: "Room", width: w.room, align: "center" },
    { header: "Svc", width: w.svc2, align: "center" },
    { header: "Remarks", width: rest - Math.round(rest * 0.52) },
  ], a.rows.map((r, i) => ({ cells: [String(i + 1), r.svcNo, r.rank, r.name.toUpperCase(), r.room, r.service, r.remarks] })));
  pdf.moveDown(0.8);
  pdf.font("Helvetica-Oblique").fontSize(9.5).fillColor(GREY)
    .text(`Total: ${a.rows.length}.`, M.side, pdf.y);
  pdf.fillColor(INK);
}

function footer(pdf: PDFKit.PDFDocument, doc: SitrepDocument) {
  const range = pdf.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    pdf.switchToPage(i);
    const bottom = pdf.page.margins.bottom;
    pdf.page.margins.bottom = 0;
    const y = PAGE_H - 44;
    pdf.lineWidth(0.5).strokeColor("#999999").moveTo(M.side, y).lineTo(PAGE_W - M.side, y).stroke();
    pdf.font("Helvetica").fontSize(8).fillColor(GREY);
    pdf.text(doc.reference, M.side, y + 6, { width: CONTENT_W / 3, lineBreak: false });
    pdf.text("TTS Bed Check System", M.side + CONTENT_W / 3, y + 6, { width: CONTENT_W / 3, align: "center", lineBreak: false });
    pdf.text(`Page ${i + 1} of ${range.count}`, M.side + (CONTENT_W * 2) / 3, y + 6, { width: CONTENT_W / 3, align: "right", lineBreak: false });
    pdf.page.margins.bottom = bottom;
  }
}
