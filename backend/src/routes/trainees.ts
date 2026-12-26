import { Router } from "express";
import { z } from "zod";
import { TraineeRepository } from "../lib/repositories/traineeRepository";
import { AttendanceRepository } from "../lib/repositories/attendanceRepository";
import { StatusFlagRepository } from "../lib/repositories/statusFlagRepository";
import { requireDutyOfficer } from "../lib/auth/guard";
import { ExternalFingerprintRepository } from "../lib/repositories/externalFingerprintRepository";
import { WebAuthnCredentialRepository } from "../lib/repositories/webauthnCredentialRepository";
import type { TraineeWithRefs } from "../lib/types";
import { hostelFor } from "../lib/hostels";
import { query } from "../lib/db/connection";

const brief = (t: TraineeWithRefs) => ({ id: t.id, name: t.name, svcNo: t.svc_no, rank: t.rank_name, room: t.room_no });

export const traineesRouter = Router();

const NewTraineeSchema = z.object({
  svcNo: z.string().min(1),
  name: z.string().min(1),
  rankId: z.number().int(),
  roomId: z.number().int(),
  gender: z.enum(["ZAF", "ZWAF"]),
  photoPath: z.string().optional().nullable(),
  confirmNotDuplicate: z.boolean().optional(),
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

  const [room] = await query<{ room_no: string; hostel: string | null }>(
    `SELECT room_no, hostel FROM room WHERE id = $1`,
    [parsed.data.roomId]
  );
  const hostel = hostelFor(parsed.data.gender);
  if (!room || room.hostel !== hostel.name) {
    res.status(400).json({
      error: `${parsed.data.gender} trainees are accommodated in ${hostel.name} hostel. Choose a ${hostel.name} room (${hostel.prefix}01 to ${hostel.prefix}70).`,
    });
    return;
  }

  const sameSvcNo = await TraineeRepository.findBySvcNoLoose(parsed.data.svcNo);
  if (sameSvcNo) {
    res.status(409).json({
      code: "DUPLICATE_SVC_NO",
      error: `Service number ${sameSvcNo.svc_no} is already registered to ${sameSvcNo.name}.`,
      existing: [brief(sameSvcNo)],
    });
    return;
  }

  if (!parsed.data.confirmNotDuplicate) {
    const sameName = await TraineeRepository.findBySameName(parsed.data.name);
    if (sameName.length) {
      res.status(409).json({
        code: "POSSIBLE_DUPLICATE",
        error: `A trainee named ${sameName[0]!.name} is already registered. Check this is not the same person.`,
        existing: sameName.map(brief),
      });
      return;
    }
  }

  const { confirmNotDuplicate: _confirmed, ...input } = parsed.data;
  const trainee = await TraineeRepository.save(input);
  res.status(201).json({ trainee });
});

traineesRouter.delete("/:id", requireDutyOfficer, async (req, res, next) => {
  try {
    const removed = await TraineeRepository.remove(parseInt(String(req.params.id), 10));
    if (!removed) {
      res.status(404).json({ error: "Trainee not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

traineesRouter.delete("/:id/fingerprints", requireDutyOfficer, async (req, res, next) => {
  try {
    const id = parseInt(String(req.params.id), 10);
    const [scanner, device] = await Promise.all([
      ExternalFingerprintRepository.deleteForTrainee(id),
      WebAuthnCredentialRepository.deleteForTrainee(id),
    ]);
    res.json({ ok: true, removed: scanner + device });
  } catch (err) {
    next(err);
  }
});

traineesRouter.get("/:id", requireDutyOfficer, async (req, res) => {
  const traineeId = parseInt(String(req.params.id), 10);
  const trainee = await TraineeRepository.findById(traineeId);
  if (!trainee) {
    res.status(404).json({ error: "Trainee not found" });
    return;
  }

  const [history, flags, template, credentials] = await Promise.all([
    AttendanceRepository.historyForTrainee(traineeId),
    StatusFlagRepository.listForTrainee(traineeId),
    ExternalFingerprintRepository.findByTraineeId(traineeId),
    WebAuthnCredentialRepository.listForTrainee(traineeId),
  ]);

  res.json({
    trainee,
    history,
    flags,
    fingerprint: {
      scannerEnrolledAt: template?.enrolled_at ?? null,
      deviceEnrolledAt: credentials[0]?.created_at ?? null,
    },
  });
});
