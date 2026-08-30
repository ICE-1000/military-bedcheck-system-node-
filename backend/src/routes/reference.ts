import { Router } from "express";
import { TraineeRepository } from "../lib/repositories/traineeRepository";

export const referenceRouter = Router();

referenceRouter.get("/", async (_req, res) => {
  const [ranks, rooms] = await Promise.all([
    TraineeRepository.listRanks(),
    TraineeRepository.listRooms(),
  ]);
  res.json({ ranks, rooms });
});
