import { Router } from "express";
import { ExternalFingerprintRepository } from "../lib/repositories/externalFingerprintRepository";
import { requireDutyOfficer } from "../lib/auth/guard";
import { requireCampNetwork } from "../lib/auth/networkGuard";
import { BedCheckService } from "../lib/services/bedCheckService";
import { TraineeRepository } from "../lib/repositories/traineeRepository";

export const externalRouter = Router();

/**
 * Called by the Duty Officer Console after the browser has already talked
 * to the local fingerprint bridge and captured a template. The bridge
 * itself keeps the authoritative match-ready copy in its local device DB;
 * this endpoint stores a backup in Postgres so the bridge can be re-synced.
 */
externalRouter.post("/enroll", requireDutyOfficer, async (req, res) => {
  const { traineeId, templateData } = req.body;
  if (!traineeId || !templateData) {
    res.status(400).json({ error: "traineeId and templateData are required" });
    return;
  }
  await ExternalFingerprintRepository.save(traineeId, templateData);
  res.json({ ok: true });
});

/**
 * Called by the Trainee Kiosk after the browser has asked the local
 * fingerprint bridge to identify a scan. Public: this is the kiosk's own
 * call, not a Duty Officer action. Gated by requireCampNetwork for
 * consistency with the built-in-device path, even though the external
 * scanner is inherently attached to a specific kiosk PC.
 */
externalRouter.post("/scan", requireCampNetwork, async (req, res) => {
  const { traineeId, matchScore } = req.body;

  if (!traineeId) {
    res.status(400).json({ error: "traineeId is required" });
    return;
  }
  if (typeof matchScore === "number" && matchScore < 40) {
    res.status(401).json({ error: "Match confidence too low, please rescan" });
    return;
  }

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
  });
});
