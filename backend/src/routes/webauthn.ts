import { Router } from "express";
import { z } from "zod";
import { WebAuthnService } from "../lib/services/webauthnService";
import { requireDutyOfficer } from "../lib/auth/guard";
import { requireCampNetwork } from "../lib/auth/networkGuard";
import {
  stashRegisterChallenge,
  readRegisterChallenge,
  clearRegisterChallenge,
  stashAuthenticateChallenge,
  readAuthenticateChallenge,
  clearAuthenticateChallenge,
} from "../lib/auth/challenge";
import { BedCheckService } from "../lib/services/bedCheckService";
import { TraineeRepository } from "../lib/repositories/traineeRepository";

export const webauthnRouter = Router();

const TraineeIdSchema = z.object({ traineeId: z.number().int().positive() });

// --- Enrollment (Duty Officer only) ---

webauthnRouter.post("/register/options", requireDutyOfficer, async (req, res) => {
  const parsed = TraineeIdSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "A valid traineeId is required" });
    return;
  }

  try {
    const options = await WebAuthnService.getRegistrationOptions(parsed.data.traineeId);
    stashRegisterChallenge(res, options.challenge);
    res.json(options);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Trainee not found";
    res.status(/already/.test(message) ? 409 : 404).json({ error: message });
  }
});

const VerifyRegistrationSchema = z.object({
  traineeId: z.number().int().positive(),
  response: z.any(),
});

webauthnRouter.post("/register/verify", requireDutyOfficer, async (req, res) => {
  const parsed = VerifyRegistrationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "A valid traineeId and response are required" });
    return;
  }
  const { traineeId, response } = parsed.data;
  const expectedChallenge = readRegisterChallenge(req);
  if (!expectedChallenge) {
    res.status(400).json({ error: "Enrollment session expired, try again" });
    return;
  }

  try {
    const verification = await WebAuthnService.verifyRegistration(
      traineeId,
      response,
      expectedChallenge
    );
    clearRegisterChallenge(res);

    if (!verification.verified) {
      res.status(400).json({ error: "Fingerprint enrollment could not be verified" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Enrollment failed" });
  }
});

// --- Authentication / scan-in (public — this is the kiosk's own call) ---
// Both steps are gated by requireCampNetwork: a device off the camp WiFi
// allowlist never even receives a challenge, and is checked again at
// verify in case network conditions changed mid-ceremony.

webauthnRouter.post("/authenticate/options", requireCampNetwork, async (_req, res) => {
  const options = await WebAuthnService.getAuthenticationOptions();
  stashAuthenticateChallenge(res, options.challenge);
  res.json(options);
});

webauthnRouter.post("/authenticate/verify", requireCampNetwork, async (req, res) => {
  const response = req.body?.response;
  if (!response || typeof response !== "object") {
    res.status(400).json({ error: "A valid scan response is required" });
    return;
  }
  const expectedChallenge = readAuthenticateChallenge(req);
  if (!expectedChallenge) {
    res.status(400).json({ error: "Scan session expired, please try again" });
    return;
  }

  try {
    const { verification, traineeId } = await WebAuthnService.verifyAuthentication(
      response,
      expectedChallenge
    );
    clearAuthenticateChallenge(res);

    if (!verification.verified) {
      res.status(401).json({ error: "Fingerprint not recognised" });
      return;
    }

    const trainee = await TraineeRepository.findById(traineeId);
    const result = await BedCheckService.processScan(traineeId, "DEVICE_BUILTIN");

    res.json({
      ok: true,
      traineeName: trainee?.name,
      svcNo: trainee?.svc_no,
      status: result.status,
      alreadyScanned: result.alreadyScanned,
      scannedAt: result.scannedAt,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Scan failed" });
  }
});
