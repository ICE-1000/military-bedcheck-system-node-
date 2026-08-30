import type { Request, Response, NextFunction } from "express";
import { NetworkAccessRepository } from "../repositories/networkAccessRepository";

/** Strips the "::ffff:" IPv4-mapped-IPv6 prefix Node sometimes reports. */
function normalizeIp(ip: string): string {
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}

/**
 * requireCampNetwork — Express middleware.
 *
 * Enforces that a bed check scan-in request originates from an IP address
 * within the Duty Officer's configured camp-WiFi allowlist. This is what
 * actually backs "trainee must be on camp WiFi" — browsers do not expose
 * WiFi SSID/network identity to a web page, so IP-range checking against
 * the camp router's known public IP is the practical equivalent.
 *
 * Applied only to the scan-in endpoints (WebAuthn authenticate/*, external
 * scanner /scan) — not to enrollment or Duty Officer admin routes, which
 * are already gated by login and don't need to happen on-camp.
 *
 * Fail-open behaviour: if no networks have been configured yet (fresh
 * install, or Duty Officer hasn't set one up), the check is skipped and a
 * warning is logged — this avoids silently locking every trainee out of
 * bed check before the feature has been configured. Once at least one
 * network is added, enforcement is active.
 */
export async function requireCampNetwork(req: Request, res: Response, next: NextFunction) {
  try {
    const configuredCount = await NetworkAccessRepository.count();
    if (configuredCount === 0) {
      console.warn(
        "[TTS] No approved networks configured — camp-WiFi restriction is currently OFF. " +
          "Add one under Duty Officer Console → Network Access."
      );
      next();
      return;
    }

    const rawIp = req.ip || req.socket.remoteAddress || "";
    const ip = normalizeIp(rawIp);

    const match = await NetworkAccessRepository.findMatchForIp(ip);
    if (!match) {
      res.status(403).json({
        error: "SCAN REJECTED — device not on an approved camp network. Connect to camp WiFi and try again.",
        code: "NOT_ON_CAMP_NETWORK",
      });
      return;
    }

    next();
  } catch (err) {
    console.error("Camp network check failed:", err);
    res.status(500).json({ error: "Could not verify network — try again" });
  }
}
