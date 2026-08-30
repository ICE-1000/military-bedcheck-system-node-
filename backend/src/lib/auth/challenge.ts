import type { Request, Response } from "express";

const CHALLENGE_COOKIE = "tts_webauthn_challenge";

export function stashChallenge(res: Response, challenge: string): void {
  res.cookie(CHALLENGE_COOKIE, challenge, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 5 * 60 * 1000, // 5 minutes to complete the ceremony
  });
}

export function readChallenge(req: Request): string | null {
  return req.cookies?.[CHALLENGE_COOKIE] ?? null;
}

export function clearChallenge(res: Response): void {
  res.clearCookie(CHALLENGE_COOKIE, { path: "/" });
}
