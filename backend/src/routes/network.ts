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
    const pgCode = (err as { code?: string })?.code;
    const rawMessage = err instanceof Error ? err.message : "";

    // Postgres's cidr type rejects addresses with nonzero "host bits" for
    // the given prefix length (invalid_text_representation, code 22P02) —
    // e.g. "::1/32" (wrong prefix length for an IPv6 address) or
    // "105.161.10.5/24" (a host address, not the network address).
    if (pgCode === "22P02" || /cidr/i.test(rawMessage)) {
      res.status(400).json({
        error:
          "Invalid CIDR. For a single address use /32 (IPv4) or /128 (IPv6) — " +
          "e.g. 105.161.10.4/32 or ::1/128. For a range, the address must be the " +
          "network address itself, not a host within it — e.g. 105.161.10.0/24, " +
          "not 105.161.10.5/24.",
      });
      return;
    }

    console.error("Failed to save allowed network:", err);
    res.status(400).json({
      error: rawMessage || "Could not save network",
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
