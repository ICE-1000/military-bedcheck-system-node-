import { Router } from "express";
import { z } from "zod";
import { TraineeRepository } from "../lib/repositories/traineeRepository";
import { AttendanceRepository } from "../lib/repositories/attendanceRepository";
import { StatusFlagRepository } from "../lib/repositories/statusFlagRepository";
import { requireDutyOfficer } from "../lib/auth/guard";

export const traineesRouter = Router();

const NewTraineeSchema = z.object({
  svcNo: z.string().min(1),
  name: z.string().min(1),
  rankId: z.number().int(),
  roomId: z.number().int(),
  gender: z.enum(["ZAF", "ZWAF"]),
  photoPath: z.string().optional().nullable(),
});

traineesRouter.get("/", requireDutyOfficer, async (_req, res) => {
  const trainees = await TraineeRepository.findAll();
  res.json({ trainees });
});

traineesRouter.post("/", requireDutyOfficer, async (req, res) => {
  const parsed = NewTraineeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const existing = await TraineeRepository.findBySvcNo(parsed.data.svcNo);
  if (existing) {
    res.status(409).json({ error: "Service number already registered" });
    return;
  }

  const trainee = await TraineeRepository.save(parsed.data);
  res.status(201).json({ trainee });
});

traineesRouter.get("/:id", requireDutyOfficer, async (req, res) => {
  const traineeId = parseInt(String(req.params.id), 10);
  const trainee = await TraineeRepository.findById(traineeId);
  if (!trainee) {
    res.status(404).json({ error: "Trainee not found" });
    return;
  }

  const [history, flags] = await Promise.all([
    AttendanceRepository.historyForTrainee(traineeId),
    StatusFlagRepository.listForTrainee(traineeId),
  ]);

  res.json({ trainee, history, flags });
});
