import http from "node:http";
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

loadEnvFile();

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

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    // Перша адреса у списку — реальний клієнт, далі йдуть проксі
    return forwarded.split(",")[0].trim();
  }

  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }

  const raw = req.socket?.remoteAddress || req.connection?.remoteAddress || "unknown";
  // Прибираємо префікс IPv6-mapped IPv4 (наприклад "::ffff:192.168.1.10" -> "192.168.1.10")
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

const PORT = Number(process.env.PORT || 3001);
const POLL_INTERVAL_SEC = Math.max(10, Number(process.env.POLL_INTERVAL_SEC || 65));
const LUX_BASE_URL = (process.env.LUX_BASE_URL || "").trim().replace(/\/$/, "");
const LUX_USERNAME = (process.env.LUX_USERNAME || "").trim();
const LUX_PASSWORD = (process.env.LUX_PASSWORD || "").trim();
const CONTROL_TOKEN = (process.env.CONTROL_TOKEN || "").trim();


const SERIALS = (process.env.INVERTER_SERIALS || "")
  .split(/[\n,;]+/)
  .map((s) => s.trim())
  .filter(Boolean);

const NAMES = parseNames(process.env.INVERTER_NAMES);

// Стан та кеш у пам'яті процесу
const state = {
  pollActive: true,
  updatedAt: null,
  inverters: [],
  cookie: null,
  cookieExpiresAt: 0,
  isPollingNow: false,
  timerId: null
};

async function loginLuxpower(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && state.cookie && now < state.cookieExpiresAt) {
    return state.cookie;
  }

  const body = new URLSearchParams({
    account: LUX_USERNAME,
    password: LUX_PASSWORD
  });

  const res = await fetch(`${LUX_BASE_URL}/WManage/web/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    redirect: "manual"
  });

  const rawCookies = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : (res.headers.get("set-cookie") ? [res.headers.get("set-cookie")] : []);

  const cookieStr = rawCookies
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");

  if (!cookieStr) {
    state.cookie = null;
    state.cookieExpiresAt = 0;
    return null;
  }

  state.cookie = cookieStr;
  state.cookieExpiresAt = now + 6 * 60 * 60 * 1000; // 6 годин
  return state.cookie;
}

async function fetchRuntime(serialNum, cookie) {
  try {
    const body = new URLSearchParams({ serialNum });
    const res = await fetch(`${LUX_BASE_URL}/WManage/api/inverter/getInverterRuntime`, {
      method: "POST",
      headers: {
        "Cookie": cookie,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: body.toString()
    });
    return await res.json();
  } catch (err) {
    return { success: false, error: err.message || "fetch_error" };
  }
}

async function pollInverters(force = false) {
  if (state.isPollingNow) return;

  if (!force && !state.pollActive) return;
  if (!LUX_USERNAME || !LUX_PASSWORD || SERIALS.length === 0) return;
  state.isPollingNow = true;
  try {
    let cookie = await loginLuxpower(false);
    let refreshed = false;
    const nextInverters = [];

    for (let i = 0; i < SERIALS.length; i++) {
      const serialNumber = SERIALS[i];
      const name = NAMES[i] || `Інвертор ${i + 1}`;

      let runtime = cookie ? await fetchRuntime(serialNumber, cookie) : null;

      if ((!runtime || runtime.success === false) && !refreshed) {
        refreshed = true;
        cookie = await loginLuxpower(true);
        if (cookie) {
          runtime = await fetchRuntime(serialNumber, cookie);
        }
      }

      nextInverters.push({
        name,
        serialNumber,
        response: runtime || { success: false, error: "no_response" }
      });
    }

    state.inverters = nextInverters;
    state.updatedAt = new Date().toISOString();
	const nowFormatted = new Date().toLocaleString("uk-UA", { hour12: false });
    console.log(`Luxpower опитано: ${nowFormatted} (інверторів: ${nextInverters.length})`);
  } finally {
    state.isPollingNow = false;
  }
}

function startLoop() {
  stopLoop();
  state.pollActive = true;
  pollInverters(true);
  state.timerId = setInterval(() => {
    pollInverters(false);
  }, POLL_INTERVAL_SEC * 1000);
}

function stopLoop() {
  state.pollActive = false;
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function isAuthorized(url) {
  if (!CONTROL_TOKEN) return true;
  const token = (url.searchParams.get("token") || "").trim();
  return token === CONTROL_TOKEN;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${PORT}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    return res.end();
  }

  const action = url.searchParams.get("action") || "ext";

  if (action === "ext" || action === "data") {
    const nowFormatted = new Date().toLocaleString("uk-UA", { hour12: false });
    const ip = getClientIp(req);
    console.log(`Запит: ${nowFormatted} | IP: ${ip} | action: ${action}`);
    return sendJson(res, 200, {
      ok: true,
      updatedAt: state.updatedAt,
      pollActive: state.pollActive,
      inverters: state.inverters
    });
  }

  if (action === "start") {
    if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
    startLoop();
    return sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString(), text: "Опитування запущено" });
  }

  if (action === "stop") {
    if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
    stopLoop();
    return sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString(), text: "Опитування зупинено" });
  }

  if (action === "refresh") {
    if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
    await pollInverters(true);
    return sendJson(res, 200, { ok: true, updatedAt: state.updatedAt, text: "Дані оновлено" });
  }

  return sendJson(res, 400, { ok: false, error: "Unknown action" });
});

server.listen(PORT, () => {
  console.log(`Luxpower local server running at http://localhost:${PORT}/?action=ext`);
  startLoop();
});
