import { Router } from "express";
import { SessionScheduler } from "../lib/services/sessionScheduler";
import { requireDutyOfficer, type AuthedRequest } from "../lib/auth/guard";

export const scheduleRouter = Router();

scheduleRouter.get("/", async (req, res) => {
  const date = (req.query.date as string) || new Date().toISOString().slice(0, 10);
  const session = await SessionScheduler.getOrCreateSession(date);
  res.json({ session });
});

scheduleRouter.post("/", requireDutyOfficer, async (req: AuthedRequest, res) => {
  const { date, startTime, endTime } = req.body;
  if (!date || !startTime || !endTime) {
    res.status(400).json({ error: "date, startTime, endTime are required" });
    return;
  }

  const session = await SessionScheduler.overrideSession(
    date,
    startTime,
    endTime,
    req.dutyOfficer!.userId
  );
  res.json({ session });
});
