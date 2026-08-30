import { Router } from "express";
import bcrypt from "bcryptjs";
import { UserRepository } from "../lib/repositories/userRepository";
import { setSessionCookie, clearSessionCookie, getSession } from "../lib/auth/session";

export const authRouter = Router();

authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    res.status(400).json({ error: "Username and password are required" });
    return;
  }

  const user = await UserRepository.findByUsername(username);
  if (!user) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  setSessionCookie(res, { userId: user.id, username: user.username, role: user.role });
  res.json({ ok: true, username: user.username, role: user.role });
});

authRouter.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get("/me", (req, res) => {
  const session = getSession(req);
  if (!session) {
    res.json({ authenticated: false });
    return;
  }
  res.json({ authenticated: true, ...session });
});
