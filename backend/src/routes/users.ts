import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { UserRepository } from "../lib/repositories/userRepository";
import { requireAdmin, requireDutyOfficer, type AuthedRequest } from "../lib/auth/guard";
import { RANKS, RANK_CODES } from "../lib/ranks";

export const usersRouter = Router();
usersRouter.use(requireDutyOfficer, requireAdmin);

export const PASSWORD_RULE = z
  .string()
  .min(8, "The password must be at least 8 characters.")
  .max(128, "The password is too long.")
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "The password must contain letters and numbers.");

const Role = z.enum(["admin", "duty_officer"]);

const CreateUser = z.object({
  username: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{3,32}$/, "Usernames are 3 to 32 letters, numbers, dots, dashes or underscores."),
  rank: z.enum(RANK_CODES, { errorMap: () => ({ message: "Choose a rank from the list." }) }),
  fullName: z.string().trim().min(2, "Enter the person's name.").max(100),
  role: Role,
  password: PASSWORD_RULE,
});

const UpdateUser = z.object({
  role: Role.optional(),
  active: z.boolean().optional(),
  fullName: z.string().trim().max(100).nullable().optional(),
});

const ResetPassword = z.object({ password: PASSWORD_RULE });

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid request";

usersRouter.get("/ranks", (_req, res) => {
  res.json({ ranks: RANKS });
});

usersRouter.get("/", async (_req, res, next) => {
  try {
    res.json({ users: await UserRepository.listAll() });
  } catch (err) {
    next(err);
  }
});

usersRouter.post("/", async (req: AuthedRequest, res, next) => {
  try {
    const parsed = CreateUser.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstError(parsed.error) });
      return;
    }
    const { username, rank, fullName, role, password } = parsed.data;
    if (await UserRepository.findByUsername(username)) {
      res.status(409).json({ error: `The username "${username}" is already taken.` });
      return;
    }
    const user = await UserRepository.create(
      username,
      await bcrypt.hash(password, 10),
      role,
      fullName,
      req.dutyOfficer!.userId,
      rank
    );
    res.status(201).json({ user: { id: user.id, username: user.username, role: user.role } });
  } catch (err) {
    next(err);
  }
});

usersRouter.patch("/:id", async (req: AuthedRequest, res, next) => {
  try {
    const id = Number(req.params.id);
    const parsed = UpdateUser.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstError(parsed.error) });
      return;
    }
    const target = await UserRepository.findById(id);
    if (!target) {
      res.status(404).json({ error: "Account not found" });
      return;
    }
    const { role, active } = parsed.data;
    const self = id === req.dutyOfficer!.userId;
    if (self && (role === "duty_officer" || active === false)) {
      res.status(400).json({ error: "You cannot remove your own admin rights or deactivate yourself. Ask another admin." });
      return;
    }
    const losesAdmin = target.role === "admin" && target.active && (role === "duty_officer" || active === false);
    if (losesAdmin && (await UserRepository.countActiveAdmins()) <= 1) {
      res.status(400).json({ error: "This is the last admin. Make someone else an admin first." });
      return;
    }
    const user = await UserRepository.update(id, parsed.data);
    res.json({ user: { id: user!.id, username: user!.username, role: user!.role, active: user!.active } });
  } catch (err) {
    next(err);
  }
});

usersRouter.post("/:id/password", async (req, res, next) => {
  try {
    const parsed = ResetPassword.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: firstError(parsed.error) });
      return;
    }
    const target = await UserRepository.findById(Number(req.params.id));
    if (!target) {
      res.status(404).json({ error: "Account not found" });
      return;
    }
    await UserRepository.setPassword(target.id, await bcrypt.hash(parsed.data.password, 10));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
