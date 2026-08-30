import { Router } from "express";
import { ReportFactory } from "../lib/services/reportFactory";
import { BedCheckService } from "../lib/services/bedCheckService";
import { requireDutyOfficer } from "../lib/auth/guard";

export const sitrepRouter = Router();

sitrepRouter.get("/", requireDutyOfficer, async (req, res) => {
  const date = (req.query.date as string) || new Date().toISOString().slice(0, 10);
  const morale = (req.query.morale as string) || "High";

  const report = await ReportFactory.createSitrepReport(date, morale);
  const text = ReportFactory.toText(report);

  res.json({ report, text });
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
