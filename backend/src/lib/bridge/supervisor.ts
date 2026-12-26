import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const IS_WINDOWS = process.platform === "win32";
const BACKEND_DIR = resolve(__dirname, "..", "..", "..");
const PORT = Number(process.env.FINGERPRINT_BRIDGE_PORT || 8001);
const DIR = resolve(process.env.FINGERPRINT_BRIDGE_DIR || join(BACKEND_DIR, "fingerprint-bridge"));
const PYTHON = join(DIR, "venv", IS_WINDOWS ? "Scripts/python.exe" : "bin/python");
const PID_FILE = join(BACKEND_DIR, ".bridge.pid");
const LOG_FILE = join(DIR, "bridge.log");

let child: ChildProcess | null = null;
let stopping = false;
let restartDelay = 2000;

const log = (msg: string) => console.log(`[bridge] ${msg}`);

async function bridgeAnswers(): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/health`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killTree(pid: number) {
  try {
    if (IS_WINDOWS) execFileSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-pid, "SIGTERM");
  } catch {
  }
}

function run(command: string, args: string[]): Promise<void> {
  return new Promise((ok, fail) => {
    const p = spawn(command, args, { cwd: DIR, stdio: "inherit", windowsHide: true });
    p.on("error", fail);
    p.on("exit", (code) => (code === 0 ? ok() : fail(new Error(`${command} ${args.join(" ")} exited with ${code}`))));
  });
}

async function prepare() {
  if (existsSync(PYTHON)) return;
  log("Creating the bridge's Python environment (first run only, takes a minute)...");
  const tries: [string, string[]][] = IS_WINDOWS
    ? [["py", ["-3.12", "-m", "venv", "venv"]], ["python", ["-m", "venv", "venv"]]]
    : [["python3", ["-m", "venv", "venv"]]];
  let made = false;
  for (const [cmd, args] of tries) {
    try {
      await run(cmd, args);
      made = true;
      break;
    } catch {
    }
  }
  if (!made) throw new Error("Python 3 is not installed, so the fingerprint bridge cannot run. Install it from python.org.");
  await run(PYTHON, ["-m", "pip", "install", "-r", "requirements.txt"]);
}

function launch() {
  const backendPort = process.env.PORT || 4000;
  const env = {
    ...process.env,
    BACKEND_URL: process.env.BACKEND_URL || `http://localhost:${backendPort}`,
    PYTHONUNBUFFERED: "1",
  };
  const out = openSync(LOG_FILE, "w"); // a fresh log each start
  const p = spawn(PYTHON, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(PORT)], {
    cwd: DIR,
    env,
    windowsHide: true,
    detached: !IS_WINDOWS, // own process group, so killTree reaches uvicorn's children
    stdio: ["ignore", out, out],
  });
  closeSync(out);
  child = p;
  if (p.pid) writeFileSync(PID_FILE, String(p.pid));
  log(`started (pid ${p.pid}) on http://127.0.0.1:${PORT}`);
  followLog(0);

  const startedAt = Date.now();
  p.on("error", (err) => log(`could not start: ${err.message}`));
  p.on("exit", (code) => {
    child = null;
    rmSync(PID_FILE, { force: true });
    if (stopping) return;
    restartDelay = Date.now() - startedAt > 60_000 ? 2000 : Math.min(restartDelay * 2, 60_000);
    log(`stopped (exit code ${code}). Restarting in ${restartDelay / 1000}s.`);
    setTimeout(() => void startBridge(), restartDelay);
  });
}

let following: NodeJS.Timeout | null = null;
function followLog(from: number) {
  if (following) clearInterval(following);
  let offset = from;
  let partial = "";
  following = setInterval(() => {
    try {
      const size = statSync(LOG_FILE).size;
      if (size < offset) offset = 0; // a new log was started
      if (size === offset) return;
      const fd = openSync(LOG_FILE, "r");
      const buf = Buffer.alloc(size - offset);
      readSync(fd, buf, 0, buf.length, offset);
      closeSync(fd);
      offset = size;
      const lines = (partial + buf.toString()).split(/\r?\n/);
      partial = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) log(line);
    } catch {
    }
  }, 500);
  following.unref();
}

function stopBridge() {
  stopping = true;
  if (child?.pid) killTree(child.pid);
  child = null;
  rmSync(PID_FILE, { force: true });
}

export async function startBridge(): Promise<void> {
  if (stopping || child) return;
  if (process.env.FINGERPRINT_BRIDGE_AUTOSTART === "false") {
    log("autostart is off (FINGERPRINT_BRIDGE_AUTOSTART=false); start it by hand.");
    return;
  }
  if (!existsSync(join(DIR, "main.py"))) {
    log(`not found in ${DIR}; set FINGERPRINT_BRIDGE_DIR in backend/.env.`);
    return;
  }

  if (await bridgeAnswers()) {
    const previous = existsSync(PID_FILE) ? Number(readFileSync(PID_FILE, "utf8")) : 0;
    if (previous && isAlive(previous)) {
      log(`already running (pid ${previous}), reusing it.`);
      watchAdopted(previous);
      followLog(existsSync(LOG_FILE) ? statSync(LOG_FILE).size : 0);
    } else {
      log(`a bridge started elsewhere is already on port ${PORT}; leaving it alone.`);
    }
    return;
  }

  try {
    await prepare();
    launch();
  } catch (err) {
    log(err instanceof Error ? err.message : String(err));
    if (!stopping) setTimeout(() => void startBridge(), 30_000);
  }
}

function watchAdopted(pid: number) {
  const timer = setInterval(() => {
    if (stopping) return clearInterval(timer);
    if (!isAlive(pid)) {
      clearInterval(timer);
      rmSync(PID_FILE, { force: true });
      log("the running bridge stopped. Starting it again.");
      void startBridge();
    }
  }, 5000);
  timer.unref();
  adoptedPid = pid;
}
let adoptedPid = 0;

export function stopBridgeOnExit() {
  const stop = () => {
    stopBridge();
    if (adoptedPid) killTree(adoptedPid);
  };
  process.once("exit", stop);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const) {
    process.once(signal, () => {
      stop();
      process.exit(0);
    });
  }
}
