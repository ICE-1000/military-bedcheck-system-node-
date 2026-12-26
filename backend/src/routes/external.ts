import { Router } from "express";
import { z } from "zod";
import { ExternalFingerprintRepository } from "../lib/repositories/externalFingerprintRepository";
import { requireDutyOfficer } from "../lib/auth/guard";
import { requireCampNetwork } from "../lib/auth/networkGuard";
import {
  issueScanChallenge,
  requireBridge,
  requireBridgeConfigured,
  verifySignedEnrollment,
  verifySignedScan,
} from "../lib/auth/bridgeAuth";
import { BedCheckNotOpenError, BedCheckService } from "../lib/services/bedCheckService";
import { TraineeRepository } from "../lib/repositories/traineeRepository";

export const externalRouter = Router();

const enrollSchema = z.object({
  traineeId: z.number().int().positive(),
  templateData: z.string().min(1),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
  replace: z.boolean().optional(),
});

externalRouter.post("/enroll", requireDutyOfficer, requireBridgeConfigured, async (req, res, next) => {
  const parsed = enrollSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "A fingerprint captured and checked by the reader is required" });
    return;
  }
  const { traineeId, templateData, signature, replace } = parsed.data;
  if (!verifySignedEnrollment({ traineeId, templateBase64: templateData, signature })) {
    res.status(401).json({ error: "This fingerprint was not checked by the reader. Capture it again." });
    return;
  }
  try {
    const trainee = await TraineeRepository.findById(traineeId);
    if (!trainee) {
      res.status(404).json({ error: "Trainee not found" });
      return;
    }
    if (!replace && (await ExternalFingerprintRepository.findByTraineeId(traineeId))) {
      res.status(409).json({
        code: "ALREADY_ENROLLED",
        error: `${trainee.name} already has a fingerprint enrolled. Remove it first to enrol a new one.`,
      });
      return;
    }
    const owner = await ExternalFingerprintRepository.findOtherOwner(traineeId, templateData);
    if (owner) {
      const other = await TraineeRepository.findById(owner.trainee_id);
      res.status(409).json({
        code: "DUPLICATE",
        error: "This fingerprint is already enrolled to another trainee.",
        existing: other && { id: other.id, name: other.name, svcNo: other.svc_no, rank: other.rank_name, room: other.room_no },
      });
      return;
    }
    await ExternalFingerprintRepository.save(traineeId, templateData);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

externalRouter.get("/templates", requireBridge, async (_req, res, next) => {
  try {
    const rows = await ExternalFingerprintRepository.listAll();
    res.json({
      templates: rows.map((row) => ({ traineeId: row.trainee_id, templateData: row.template_data })),
    });
  } catch (err) {
    next(err);
  }
});

externalRouter.post("/challenge", requireCampNetwork, requireBridgeConfigured, (_req, res) => {
  res.json({ challenge: issueScanChallenge() });
});

const signedScanSchema = z.object({
  challenge: z.string().regex(/^[0-9a-f]{64}$/),
  traineeId: z.number().int().positive(),
  matchScore: z.number().int().min(0),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});

externalRouter.post("/scan", requireCampNetwork, requireBridgeConfigured, async (req, res, next) => {
  const parsed = signedScanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "A signed scan from the fingerprint bridge is required" });
    return;
  }
  const { challenge, traineeId, matchScore, signature } = parsed.data;
  if (!verifySignedScan({ challenge, traineeId, score: matchScore, signature })) {
    res.status(401).json({ error: "Scan could not be verified, please scan again" });
    return;
  }
  if (matchScore < 40) {
    res.status(401).json({ error: "Match confidence too low, please rescan" });
    return;
  }

  try {
    const trainee = await TraineeRepository.findById(traineeId);
    if (!trainee) {
      res.status(404).json({ error: "No trainee found for this fingerprint" });
      return;
    }

    const result = await BedCheckService.processScan(traineeId, "EXTERNAL_SCANNER");

    res.json({
      ok: true,
      traineeName: trainee.name,
      svcNo: trainee.svc_no,
      status: result.status,
      alreadyScanned: result.alreadyScanned,
      scannedAt: result.scannedAt,
    });
  } catch (err) {
    if (err instanceof BedCheckNotOpenError) {
      res.status(409).json({ error: err.message });
      return;
    }
    next(err);
  }
});
