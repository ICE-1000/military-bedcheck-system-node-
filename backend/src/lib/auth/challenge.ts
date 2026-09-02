import type { Request, Response } from "express";

/**
 * Registration (enrollment, Duty Officer side) and authentication
 * (scan-in, kiosk side) each get their own challenge cookie. If both
 * ceremonies happen in the same browser at once — e.g. an admin testing
 * enrollment and the kiosk in two tabs on one dev machine — a single
 * shared cookie would let one overwrite the other mid-ceremony, causing
 * an intermittent "session expired" error unrelated to the actual scan.
 */
const REGISTER_CHALLENGE_COOKIE = "tts_webauthn_register_challenge";
const AUTHENTICATE_CHALLENGE_COOKIE = "tts_webauthn_authenticate_challenge";

const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 5 * 60 * 1000, // 5 minutes to complete the ceremony
};

export function stashRegisterChallenge(res: Response, challenge: string): void {
  res.cookie(REGISTER_CHALLENGE_COOKIE, challenge, COOKIE_OPTS);
}
export function readRegisterChallenge(req: Request): string | null {
  return req.cookies?.[REGISTER_CHALLENGE_COOKIE] ?? null;
}
export function clearRegisterChallenge(res: Response): void {
  res.clearCookie(REGISTER_CHALLENGE_COOKIE, { path: "/" });
}

export function stashAuthenticateChallenge(res: Response, challenge: string): void {
  res.cookie(AUTHENTICATE_CHALLENGE_COOKIE, challenge, COOKIE_OPTS);
}
export function readAuthenticateChallenge(req: Request): string | null {
  return req.cookies?.[AUTHENTICATE_CHALLENGE_COOKIE] ?? null;
}
export function clearAuthenticateChallenge(res: Response): void {
  res.clearCookie(AUTHENTICATE_CHALLENGE_COOKIE, { path: "/" });
}
