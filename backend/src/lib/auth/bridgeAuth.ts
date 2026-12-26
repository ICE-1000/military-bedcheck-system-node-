import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { Request, Response, NextFunction } from "express";

const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const MAX_PENDING = 10_000;
const pending = new Map<string, number>(); // challenge -> expiry

function secret(): string {
  return process.env.FINGERPRINT_BRIDGE_SECRET || "";
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function requireBridgeConfigured(_req: Request, res: Response, next: NextFunction): void {
  if (!secret()) {
    res.status(503).json({
      error: "External scanner is not set up: FINGERPRINT_BRIDGE_SECRET is missing. Run start-bedcheck.bat.",
    });
    return;
  }
  next();
}

export function requireBridge(req: Request, res: Response, next: NextFunction): void {
  const given = req.get("x-bridge-secret") || "";
  if (!secret() || !safeEqual(given, secret())) {
    res.status(401).json({ error: "Not authorised" });
    return;
  }
  next();
}

export function issueScanChallenge(): string {
  const now = Date.now();
  for (const [key, expiry] of pending) if (expiry <= now) pending.delete(key);
  while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value as string);
  const challenge = randomBytes(32).toString("hex");
  pending.set(challenge, now + CHALLENGE_TTL_MS);
  return challenge;
}

export function verifySignedScan(scan: {
  challenge: string;
  traineeId: number;
  score: number;
  signature: string;
}): boolean {
  if (!secret()) return false;
  const expected = createHmac("sha256", secret())
    .update(`scan:${scan.challenge}:${scan.traineeId}:${scan.score}`)
    .digest("hex");
  if (!safeEqual(scan.signature, expected)) return false;
  const expiry = pending.get(scan.challenge);
  pending.delete(scan.challenge);
  return expiry !== undefined && expiry > Date.now();
}

export function verifySignedEnrollment(e: { traineeId: number; templateBase64: string; signature: string }): boolean {
  if (!secret()) return false;
  const digest = createHash("sha256").update(Buffer.from(e.templateBase64, "base64")).digest("hex");
  const expected = createHmac("sha256", secret()).update(`enroll:${e.traineeId}:${digest}`).digest("hex");
  return safeEqual(e.signature, expected);
}
