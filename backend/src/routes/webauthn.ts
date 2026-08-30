import { Router } from "express";
import { WebAuthnService } from "../lib/services/webauthnService";
import { requireDutyOfficer } from "../lib/auth/guard";
import { requireCampNetwork } from "../lib/auth/networkGuard";
import { stashChallenge, readChallenge, clearChallenge } from "../lib/auth/challenge";
import { BedCheckService } from "../lib/services/bedCheckService";
import { TraineeRepository } from "../lib/repositories/traineeRepository";

export const webauthnRouter = Router();

// --- Enrollment (Duty Officer only) ---

webauthnRouter.post("/register/options", requireDutyOfficer, async (req, res) => {
  const { traineeId } = req.body;
  const options = await WebAuthnService.getRegistrationOptions(traineeId);
  stashChallenge(res, options.challenge);
  res.json(options);
});

webauthnRouter.post("/register/verify", requireDutyOfficer, async (req, res) => {
  const { traineeId, response } = req.body;
  const expectedChallenge = readChallenge(req);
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
    clearChallenge(res);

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
  stashChallenge(res, options.challenge);
  res.json(options);
});

webauthnRouter.post("/authenticate/verify", requireCampNetwork, async (req, res) => {
  const { response } = req.body;
  const expectedChallenge = readChallenge(req);
  if (!expectedChallenge) {
    res.status(400).json({ error: "Scan session expired, please try again" });
    return;
  }

  try {
    const { verification, traineeId } = await WebAuthnService.verifyAuthentication(
      response,
      expectedChallenge
    );
    clearChallenge(res);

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
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Scan failed" });
  }
});
