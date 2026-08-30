import { Router } from "express";
import { z } from "zod";
import { NetworkAccessRepository } from "../lib/repositories/networkAccessRepository";
import { requireDutyOfficer, type AuthedRequest } from "../lib/auth/guard";

export const networkRouter = Router();

const NewNetworkSchema = z.object({
  cidr: z.string().min(1),
  label: z.string().min(1),
});

function normalizeIp(ip: string): string {
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}

networkRouter.get("/", requireDutyOfficer, async (_req, res) => {
  const networks = await NetworkAccessRepository.listAll();
  res.json({ networks });
});

networkRouter.post("/", requireDutyOfficer, async (req: AuthedRequest, res) => {
  const parsed = NewNetworkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  try {
    const network = await NetworkAccessRepository.save(
      parsed.data.cidr,
      parsed.data.label,
      req.dutyOfficer!.userId
    );
    res.status(201).json({ network });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Could not save network — check the CIDR format",
    });
  }
});

networkRouter.delete("/:id", requireDutyOfficer, async (req, res) => {
  await NetworkAccessRepository.remove(parseInt(String(req.params.id), 10));
  res.json({ ok: true });
});

/**
 * Convenience endpoint: reports the caller's own IP address, so a Duty
 * Officer sitting on the camp WiFi can add it to the allowlist without
 * having to look it up separately.
 */
networkRouter.get("/my-ip", requireDutyOfficer, (req, res) => {
  const ip = normalizeIp(req.ip || req.socket.remoteAddress || "");
  res.json({ ip });
});
