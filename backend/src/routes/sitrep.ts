import { Router } from "express";
import { ReportFactory } from "../lib/services/reportFactory";
import { BedCheckService } from "../lib/services/bedCheckService";
import { requireDutyOfficer, type AuthedRequest } from "../lib/auth/guard";
import { buildSitrep, fileBase, messageText } from "../lib/services/sitrep/model";
import { renderSitrepPdf } from "../lib/services/sitrep/pdf";
import { renderSitrepDocx } from "../lib/services/sitrep/docx";
import { renderSitrepXlsx } from "../lib/services/sitrep/xlsx";

export const sitrepRouter = Router();

sitrepRouter.get("/", requireDutyOfficer, async (req, res, next) => {
  try {
    const date = (req.query.date as string) || new Date().toISOString().slice(0, 10);
    const morale = (req.query.morale as string) || "High";

    const remarks = (req.query.remarks as string) || "";
    const [report, doc] = await Promise.all([
      ReportFactory.createSitrepReport(date, morale),
      buildSitrep(date, morale, remarks, ""),
    ]);
    res.json({ report, text: messageText(doc) });
  } catch (err) {
    next(err); // a database error becomes a JSON 500 instead of a hung request
  }
});

const FORMATS = {
  pdf: { render: renderSitrepPdf, type: "application/pdf" },
  docx: { render: renderSitrepDocx, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  xlsx: { render: renderSitrepXlsx, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
} as const;

sitrepRouter.get("/document", requireDutyOfficer, async (req: AuthedRequest, res, next) => {
  try {
    const date = String(req.query.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: "date must be YYYY-MM-DD" });
      return;
    }
    const morale = String(req.query.morale || "High").slice(0, 40);
    const remarks = String(req.query.remarks || "").slice(0, 2000);
    const doc = await buildSitrep(date, morale, remarks, req.dutyOfficer!.username);

    const format = String(req.query.format || "json");
    if (format === "json") {
      res.json({ document: doc });
      return;
    }
    const f = FORMATS[format as keyof typeof FORMATS];
    if (!f) {
      res.status(400).json({ error: "format must be pdf, docx or xlsx" });
      return;
    }
    const file = await f.render(doc);
    res.setHeader("Content-Type", f.type);
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase(doc)}.${format}"`);
    res.setHeader("Cache-Control", "no-store");
    res.send(file);
  } catch (err) {
    next(err);
  }
});

export const bedcheckRouter = Router();

bedcheckRouter.post("/evaluate-absentees", requireDutyOfficer, async (req, res) => {
  const sessionDate = req.body?.date || new Date().toISOString().slice(0, 10);
  try {
    const result = await BedCheckService.evaluateAbsentees(sessionDate);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Evaluation failed" });
  }
});
