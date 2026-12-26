import type { Request, Response, NextFunction } from "express";
import { clearSessionCookie, getSession, type SessionPayload } from "./session";
import { UserRepository } from "../repositories/userRepository";

export interface AuthedRequest extends Request {
  dutyOfficer?: SessionPayload;
}

export async function requireDutyOfficer(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const session = getSession(req);
    const user = session ? await UserRepository.findById(session.userId) : null;
    if (!session || !user || !user.active) {
      if (session) clearSessionCookie(res);
      res.status(401).json({ error: "Not authenticated" });
      return;
    }
    req.dutyOfficer = { userId: user.id, username: user.username, role: user.role };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (req.dutyOfficer?.role !== "admin") {
    res.status(403).json({ error: "Only an admin can do this." });
    return;
  }
  next();
}
