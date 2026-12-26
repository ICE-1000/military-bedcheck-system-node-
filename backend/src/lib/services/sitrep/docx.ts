import fs from "fs";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from "docx";
import { CREST_PATH, ORG, reconcileNote, stamp, type Annex, type SitrepDocument } from "./model";

const FONT = "Arial";
const GREEN = "14502A";
const RED = "B3161B";
const GREY = "555555";
const HEAD_FILL = "E4E7E3";
const TOTAL_FILL = "F1F2F0";
const CONTENT = 9638;
const INDENT = 482;

const run = (text: string, o: { bold?: boolean; italics?: boolean; size?: number; color?: string; underline?: boolean } = {}) =>
  new TextRun({
    text,
    font: FONT,
    bold: o.bold,
    italics: o.italics,
    size: o.size ?? 21,
    color: o.color,
    underline: o.underline ? { type: UnderlineType.SINGLE } : undefined,
  });

const p = (children: TextRun[], o: { align?: (typeof AlignmentType)[keyof typeof AlignmentType]; after?: number; before?: number; indent?: number; hanging?: number } = {}) =>
  new Paragraph({
    children,
    alignment: o.align,
    spacing: { after: o.after ?? 0, before: o.before ?? 0, line: 252 },
    indent: o.indent !== undefined || o.hanging ? { left: o.indent ?? 0, hanging: o.hanging } : undefined,
  });

const border = { style: BorderStyle.SINGLE, size: 4, color: "222222" };
const borders = { top: border, bottom: border, left: border, right: border };

function cell(text: string, width: number, o: { bold?: boolean; italics?: boolean; fill?: string; size?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType] } = {}) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    borders,
    verticalAlign: VerticalAlign.CENTER,
    shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    margins: { top: 36, bottom: 36, left: 100, right: 100 },
    children: [p([run(text, { bold: o.bold, italics: o.italics, size: o.size ?? 20 })], { align: o.align })],
  });
}

function table(widths: number[], header: string[], rows: { cells: string[]; bold?: boolean; italics?: boolean; fill?: string }[], centre: number[], indent = 0, size = 20) {
  const al = (i: number) => (centre.includes(i) ? AlignmentType.CENTER : AlignmentType.LEFT);
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    indent: indent ? { size: indent, type: WidthType.DXA } : undefined,
    rows: [
      new TableRow({
        tableHeader: true,
        children: header.map((h, i) => cell(h, widths[i]!, { bold: true, fill: HEAD_FILL, align: al(i), size })),
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            cantSplit: true,
            children: r.cells.map((t, i) => cell(t, widths[i]!, { bold: r.bold, italics: r.italics, fill: r.fill, align: al(i), size })),
          })
      ),
    ],
  });
}

const numbered = (num: string, heading: string, body: string) =>
  p([run(`${num}\t`, { bold: true }), run(heading, { bold: true }), run(body ? `  ${body}` : "")], {
    indent: INDENT,
    hanging: INDENT,
    after: 150,
  });

export async function renderSitrepDocx(doc: SitrepDocument): Promise<Buffer> {
  const crest = fs.readFileSync(CREST_PATH);

  const body: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new ImageRun({ type: "png", data: crest, transformation: { width: 66, height: 66 } })],
    }),
    p([run(ORG.service, { bold: true, size: 24 })], { align: AlignmentType.CENTER, before: 80 }),
    p([run(ORG.unit, { bold: true, size: 21, color: GREEN })], { align: AlignmentType.CENTER }),
    new Paragraph({
      spacing: { before: 60, after: 0 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 16, color: GREEN, space: 1 } },
      children: [],
    }),
    new Paragraph({
      spacing: { before: 0, after: 120, line: 120 },
      border: { top: { style: BorderStyle.SINGLE, size: 6, color: RED, space: 1 } },
      children: [run("", { size: 4 })],
    }),
    new Paragraph({
      tabStops: [{ type: TabStopType.RIGHT, position: CONTENT }],
      spacing: { after: 280 },
      children: [run(`Ref:  ${doc.reference}`), run(`\t${doc.dateLong}`)],
    }),
    p([run("TRAINEES' SITUATION REPORT (SITREP)", { bold: true, size: 26, underline: true })], { align: AlignmentType.CENTER }),
    p([run(`AS AT ${doc.asAt} HRS, ${doc.dateLong.toUpperCase()}`, { bold: true, size: 22 })], { align: AlignmentType.CENTER, after: 280 }),

    numbered("1.", "STRENGTH.", `Trainee strength at bed check on ${doc.dateLong} (${doc.dayType.toLowerCase()}) is as follows:`),
    table(
      [680, CONTENT - INDENT - 680 - 3 * 1050, 1050, 1050, 1050],
      ["Ser", "Category", "ZAF", "ZWAF", "Total"],
      doc.strength.map((r) => ({
        cells: [r.sub ? "" : r.serial, r.sub ? `      ${r.serial}  ${r.label}` : r.label, String(r.zaf), String(r.zwaf), String(r.total)],
        italics: r.sub,
        bold: r.bold,
        fill: r.bold ? TOTAL_FILL : undefined,
      })),
      [0, 2, 3, 4],
      INDENT
    ),
    p([run(reconcileNote(doc), { italics: true, size: 19, color: GREY })], { indent: INDENT, before: 100, after: 200 }),
    numbered(
      "2.",
      "AUTHORISED DUTY OR LEAVE.",
      doc.authorised.length
        ? `The following ${doc.authorised.length} trainee${doc.authorised.length === 1 ? " is" : "s are"} on authorised duty or leave:`
        : "Nil."
    ),
    ...(doc.authorised.length
      ? [
          table(
            authorisedWidths(),
            ["Ser", "Svc No", "Rank", "Name", "Room", "Duty / leave", "Period"],
            doc.authorised.map((r, i) => ({
              cells: [String(i + 1), r.svcNo, r.rank, r.name.toUpperCase(), r.room, r.status, r.period ?? "—"],
            })),
            [0, 4],
            0,
            18
          ),
          p([], { after: 200 }),
        ]
      : []),
    numbered("3.", "MORALE.", `${doc.morale}.`),
    numbered("4.", "BED CHECK.", doc.windowText),
    numbered("5.", "NOMINAL ROLLS.", ""),
    ...doc.annexes.map((a, i) =>
      p([run(`${"ab"[i]}.\t`), run(`${a.title}:  `), run(a.letter ? `Annex ${a.letter} (${a.rows.length}).` : "Nil.", { bold: !!a.letter })], {
        indent: INDENT * 2,
        hanging: INDENT,
        after: 40,
      })
    ),
    p([], { after: 40 }),
    numbered("6.", "REMARKS.", doc.remarks),

    p([], { after: 200 }),
    signatureBlock(doc),
  ];

  for (const a of doc.annexes) if (a.letter) body.push(...annex(doc, a));

  const document = new Document({
    creator: "TTS Bed Check System",
    title: `Trainees' SITREP as at ${doc.asAt} hrs ${doc.dateLong}`,
    subject: doc.reference,
    styles: { default: { document: { run: { font: FONT, size: 21 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1000, bottom: 1100, left: 1134, right: 1134, footer: 500 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                border: { top: { style: BorderStyle.SINGLE, size: 4, color: "999999", space: 4 } },
                tabStops: [
                  { type: TabStopType.CENTER, position: CONTENT / 2 },
                  { type: TabStopType.RIGHT, position: CONTENT },
                ],
                children: [
                  run(doc.reference, { size: 16, color: GREY }),
                  run("\tTTS Bed Check System\t", { size: 16, color: GREY }),
                  new TextRun({ children: ["Page ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], font: FONT, size: 16, color: GREY }),
                ],
              }),
            ],
          }),
        },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(document);
}

function authorisedWidths() {
  const w = [480, 1000, 1950, 0, 680, 1250, 1420];
  w[3] = CONTENT - w.reduce((a, b) => a + b, 0);
  return w;
}

const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: none, bottom: none, left: none, right: none };

function signatureBlock(doc: SitrepDocument): Table {
  const attached = doc.annexes.filter((a) => a.letter);
  const left = attached.length
    ? [
        p([run("Annexes:", { bold: true, size: 20 })], { after: 60 }),
        ...attached.map((a) => p([run(`${a.letter}.\t${a.title}.`, { size: 20 })], { indent: 360, hanging: 360 })),
      ]
    : [p([])];
  const dots = "…………………………………………";
  const right = [
    p([run(dots)]),
    p([run("Signature", { size: 19 })], { after: 280 }),
    p([run(dots)]),
    p([run("Rank and name", { size: 19 })]),
    p([run("Duty Officer", { bold: true })], { before: 80 }),
    p([run(`Prepared by ${doc.preparedBy}, ${stamp(doc.generatedAt)}`, { size: 17, color: GREY })]),
  ];
  const leftW = CONTENT - 4300;
  return new Table({
    width: { size: CONTENT, type: WidthType.DXA },
    columnWidths: [leftW, 4300],
    borders: { ...noBorders, insideHorizontal: none, insideVertical: none },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({ width: { size: leftW, type: WidthType.DXA }, borders: noBorders, verticalAlign: VerticalAlign.BOTTOM, children: left }),
          new TableCell({ width: { size: 4300, type: WidthType.DXA }, borders: noBorders, children: right }),
        ],
      }),
    ],
  });
}

function annex(doc: SitrepDocument, a: Annex): (Paragraph | Table)[] {
  const widths = [600, 1300, 1450, 2550, 800, 750];
  widths.push(CONTENT - widths.reduce((x, y) => x + y, 0));
  return [
    new Paragraph({ children: [new PageBreak()] }),
    p([run(`ANNEX ${a.letter} TO`, { bold: true, size: 20 })], { align: AlignmentType.RIGHT }),
    p([run(doc.reference, { size: 20 })], { align: AlignmentType.RIGHT }),
    p([run(`DATED ${doc.dateShort.toUpperCase()}`, { size: 20 })], { align: AlignmentType.RIGHT, after: 400 }),
    p([run(a.title.toUpperCase(), { bold: true, size: 24, underline: true })], { align: AlignmentType.CENTER }),
    p([run(`Bed check of ${doc.dateLong}`, { size: 20, color: GREY })], { align: AlignmentType.CENTER, after: 300 }),
    table(
      widths,
      ["Ser", "Svc No", "Rank", "Name", "Room", "Svc", "Remarks"],
      a.rows.map((r, i) => ({
        cells: [String(i + 1), r.svcNo, r.rank, r.name.toUpperCase(), r.room, r.service, r.remarks],
      })),
      [0, 4, 5]
    ),
    p([run(`Total: ${a.rows.length}.`, { italics: true, size: 19, color: GREY })], { before: 160 }),
  ];
}
