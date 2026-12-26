import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { UserRepository } from "../lib/repositories/userRepository";
import { setSessionCookie, clearSessionCookie, getSession } from "../lib/auth/session";
import { requireDutyOfficer, type AuthedRequest } from "../lib/auth/guard";
import { PASSWORD_RULE } from "./users";

export const authRouter = Router();

authRouter.post("/login", async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      res.status(400).json({ error: "Username and password are required" });
      return;
    }

    const user = await UserRepository.findByUsername(String(username).trim());
    if (!user || !(await bcrypt.compare(String(password), user.password_hash))) {
      res.status(401).json({ error: "Invalid credentials" });
      return;
    }
    if (!user.active) {
      res.status(403).json({ error: "This account has been deactivated. Ask an admin to reactivate it." });
      return;
    }

    await UserRepository.recordLogin(user.id);
    setSessionCookie(res, { userId: user.id, username: user.username, role: user.role });
    res.json({ ok: true, username: user.username, role: user.role });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get("/me", async (req, res, next) => {
  try {
    const session = getSession(req);
    const user = session ? await UserRepository.findById(session.userId) : null;
    if (!user || !user.active) {
      res.json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, userId: user.id, username: user.username, role: user.role, rank: user.rank, fullName: user.full_name });
  } catch (err) {
    next(err);
  }
});

const ChangePassword = z.object({ currentPassword: z.string().min(1), newPassword: PASSWORD_RULE });

authRouter.post("/password", requireDutyOfficer, async (req: AuthedRequest, res, next) => {
  try {
    const parsed = ChangePassword.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid request" });
      return;
    }
    const user = await UserRepository.findById(req.dutyOfficer!.userId);
    if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.password_hash))) {
      res.status(400).json({ error: "The current password is not correct." });
      return;
    }
    await UserRepository.setPassword(user.id, await bcrypt.hash(parsed.data.newPassword, 10));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
