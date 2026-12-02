import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFile(envPath = path.join(__dirname, ".env")) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;

    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();

    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }

    process.env[key] = val;
  }
}

function parseNames(raw) {
  if (!raw) return [];
  const trimmed = String(raw).trim();

  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr)) {
        return arr.map((x) => String(x).trim());
      }
    } catch (_) {}
  }

  return trimmed.split(/[\n;]+/).map((s) => s.trim());
}

loadEnvFile();

export const ROOT_DIR = __dirname;
export const PORT = Number(process.env.PORT || 3001);
export const POLL_INTERVAL_SEC = Math.max(10, Number(process.env.POLL_INTERVAL_SEC || 65));
export const LUX_BASE_URL = (process.env.LUX_BASE_URL || "https://eu.luxpowertek.com")
  .trim()
  .replace(/\/$/, "");
export const LUX_USERNAME = (process.env.LUX_USERNAME || "").trim();
export const LUX_PASSWORD = (process.env.LUX_PASSWORD || "").trim();
export const CONTROL_TOKEN = (process.env.CONTROL_TOKEN || "").trim();

export const SERIALS = (process.env.INVERTER_SERIALS || "")
  .split(/[\n,;]+/)
  .map((s) => s.trim())
  .filter(Boolean);

export const NAMES = parseNames(process.env.INVERTER_NAMES);