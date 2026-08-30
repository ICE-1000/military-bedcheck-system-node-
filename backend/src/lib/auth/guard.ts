import type { Request, Response, NextFunction } from "express";
import { getSession, type SessionPayload } from "./session";

export interface AuthedRequest extends Request {
  dutyOfficer?: SessionPayload;
}

/** Express middleware — attaches req.dutyOfficer or responds 401. */
export function requireDutyOfficer(req: AuthedRequest, res: Response, next: NextFunction) {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  req.dutyOfficer = session;
  next();
}
