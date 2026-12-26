import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const KEY = "FINGERPRINT_BRIDGE_SECRET";
const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const backendEnv = resolve(backendDir, ".env");
const bridgeEnv = resolve(backendDir, "fingerprint-bridge/.env");
const LINE = new RegExp(`^[ \\t]*${KEY}[ \\t]*=[ \\t]*(.*?)[ \\t]*$`, "m");

const load = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const read = (path) => load(path).match(LINE)?.[1].replace(/^(["'])(.*)\1$/, "$2") ?? "";

function write(path, value) {
  const text = load(path);
  if (LINE.test(text)) {
    writeFileSync(path, text.replace(LINE, () => `${KEY}=${value}`));
  } else {
    appendFileSync(path, `${text && !text.endsWith("\n") ? "\n" : ""}${KEY}=${value}\n`);
  }
}

if (!existsSync(backendEnv)) {
  console.error("backend/.env is missing. Copy backend/.env.example to backend/.env and fill it in first.");
  process.exit(1);
}

const secret = read(backendEnv) || read(bridgeEnv) || randomBytes(32).toString("hex");
if (read(backendEnv) !== secret) write(backendEnv, secret);
if (read(bridgeEnv) !== secret) write(bridgeEnv, secret);
console.log("Fingerprint bridge secret is in place.");
