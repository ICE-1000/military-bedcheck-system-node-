import { Router } from "express";
import { z } from "zod";
import { StatusFlagRepository } from "../lib/repositories/statusFlagRepository";
import { requireDutyOfficer, type AuthedRequest } from "../lib/auth/guard";

export const flagsRouter = Router();

const NewFlagSchema = z.object({
  traineeId: z.number().int(),
  flagType: z.enum(["GUARD", "PASS", "SICK", "ON_MISSION", "ON_RECESS"]),
  startDate: z.string(),
  endDate: z.string(),
});

flagsRouter.get("/", requireDutyOfficer, async (_req, res) => {
  const flags = await StatusFlagRepository.listActiveToday();
  res.json({ flags });
});

flagsRouter.post("/", requireDutyOfficer, async (req: AuthedRequest, res) => {
  const parsed = NewFlagSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const flag = await StatusFlagRepository.save({
    ...parsed.data,
    authorizedBy: req.dutyOfficer!.userId,
  });
  res.status(201).json({ flag });
});
