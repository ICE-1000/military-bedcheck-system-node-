import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { ensureSchema } from "./lib/db/connection";

import { authRouter } from "./routes/auth";
import { referenceRouter } from "./routes/reference";
import { traineesRouter } from "./routes/trainees";
import { webauthnRouter } from "./routes/webauthn";
import { externalRouter } from "./routes/external";
import { scheduleRouter } from "./routes/schedule";
import { flagsRouter } from "./routes/flags";
import { sitrepRouter, bedcheckRouter } from "./routes/sitrep";
import { networkRouter } from "./routes/network";
import { usersRouter } from "./routes/users";
import { startBridge, stopBridgeOnExit } from "./lib/bridge/supervisor";
import { syncRanks } from "./lib/ranks";
import { syncHostels } from "./lib/hostels";

const app = express();
const PORT = process.env.PORT || 4000;
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:3000";

// Trust the reverse proxy's X-Forwarded-For header if this is deployed
// behind one (e.g. a load balancer or CDN in front of the API). Without
// this, req.ip would report the proxy's IP instead of the trainee
// device's real IP, breaking the camp-WiFi network check below.
app.set("trust proxy", true);

app.use(
  cors({
    origin: FRONTEND_ORIGIN,
    credentials: true, // required so the Duty Officer session cookie is sent cross-origin
  })
);
app.use(express.json());
app.use(cookieParser());

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/api/auth", authRouter);
app.use("/api/reference", referenceRouter);
app.use("/api/trainees", traineesRouter);
app.use("/api/webauthn", webauthnRouter);
app.use("/api/external", externalRouter);
app.use("/api/schedule", scheduleRouter);
app.use("/api/flags", flagsRouter);
app.use("/api/sitrep", sitrepRouter);
app.use("/api/bedcheck", bedcheckRouter);
app.use("/api/network", networkRouter);
app.use("/api/users", usersRouter);

// Centralised error handler — surfaces a JSON error instead of crashing
// the process on an unexpected exception inside a route handler.
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: err instanceof Error ? err.message : "Internal server error" });
});

async function start() {
  await ensureSchema();
  await syncRanks();
  await syncHostels();
  app.listen(PORT, () => {
    console.log(`TTS backend API listening on http://localhost:${PORT}`);
    console.log(`Accepting requests from frontend origin: ${FRONTEND_ORIGIN}`);
    stopBridgeOnExit();
    void startBridge();
  });
}

start().catch((err) => {
  console.error("Failed to start backend:", err);
  process.exit(1);
});
