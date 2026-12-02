import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

function serveStaticFile(res, filePath) {
  const resolvedRoot = path.resolve(__dirname);
  const resolvedTarget = path.resolve(filePath);

  if (!resolvedTarget.startsWith(resolvedRoot + path.sep) && resolvedTarget !== resolvedRoot) {
    return sendJson(res, 403, { ok: false, error: "Forbidden" });
  }

  if (!fs.existsSync(resolvedTarget) || !fs.statSync(resolvedTarget).isFile()) {
    return false;
  }

  const ext = path.extname(resolvedTarget).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": contentType });
  fs.createReadStream(resolvedTarget).pipe(res);
  return true;
}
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
function formatKyivTime(date = new Date()) {
  return date.toLocaleString("uk-UA", {
    timeZone: "Europe/Kyiv",
    hour12: false
  });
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

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }

  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }

  const raw = req.socket?.remoteAddress || req.connection?.remoteAddress || "unknown";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}
function detectBrowser(req) {
  const ua = String(req.headers["user-agent"] || "").trim();
  if (!ua) return "Unknown";

  const lower = ua.toLowerCase();

  // Спочатку перевіряємо браузери на базі Chromium, які містять "chrome" і "safari" у рядку
  if (lower.includes("edg/") || lower.includes("edga/") || lower.includes("edgios/")) {
    return "Edge";
  }
  if (lower.includes("opr/") || lower.includes("opera")) {
    return "Opera";
  }
  if (lower.includes("yabrowser")) {
    return "Yandex";
  }
  if (lower.includes("brave")) {
    return "Brave";
  }
  if (lower.includes("vivaldi")) {
    return "Vivaldi";
  }
  if (lower.includes("firefox") || lower.includes("fxios")) {
    return "Firefox";
  }
  if (lower.includes("chrome") || lower.includes("crios")) {
    return "Chrome";
  }
  if (lower.includes("safari")) {
    return "Safari";
  }
  if (lower.includes("curl")) {
    return "curl";
  }

  return "Other";
}
function detectOs(req) {
  const hintPlatform = String(req.headers["sec-ch-ua-platform"] || "")
    .replace(/^"+|"+$/g, "")
    .trim()
    .toLowerCase();

  if (hintPlatform === "windows") return "Windows";
  if (hintPlatform === "android") return "Android";
  if (hintPlatform === "ios") return "iOS";
  if (hintPlatform === "macos") return "macOS";
  if (hintPlatform === "linux") return "Linux";
  if (hintPlatform === "chrome os") return "ChromeOS";

  const ua = String(req.headers["user-agent"] || "").trim();
  if (!ua) return "Unknown";

  const lower = ua.toLowerCase();

  if (lower.includes("android")) return "Android";
  if (lower.includes("iphone") || lower.includes("ipad") || lower.includes("ipod")) {
    return "iOS";
  }
  if (lower.includes("windows")) return "Windows";
  if (lower.includes("mac os") || lower.includes("macintosh")) return "macOS";
  if (lower.includes("cros")) return "ChromeOS";
  if (lower.includes("linux")) return "Linux";

  return "Other";
}
const PORT = Number(process.env.PORT || 3001);
const POLL_INTERVAL_SEC = Math.max(10, Number(process.env.POLL_INTERVAL_SEC || 65));
const LUX_BASE_URL = (process.env.LUX_BASE_URL || "https://eu.luxpowertek.com").trim().replace(/\/$/, "");
const LUX_USERNAME = (process.env.LUX_USERNAME || "").trim();
const LUX_PASSWORD = (process.env.LUX_PASSWORD || "").trim();
const CONTROL_TOKEN = (process.env.CONTROL_TOKEN || "").trim();

const SERIALS = (process.env.INVERTER_SERIALS || "")
  .split(/[\n,;]+/)
  .map((s) => s.trim())
  .filter(Boolean);

const NAMES = parseNames(process.env.INVERTER_NAMES);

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
  state.cookieExpiresAt = now + 6 * 60 * 60 * 1000;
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

      let runtime = null;
      try {
        runtime = cookie ? await fetchRuntime(serialNumber, cookie) : null;

        if ((!runtime || runtime.success === false) && !refreshed) {
          refreshed = true;
          cookie = await loginLuxpower(true);
          if (cookie) {
            runtime = await fetchRuntime(serialNumber, cookie);
          }
        }
      } catch (invErr) {
        console.error(
          `Помилка опитування інвертора ${name} (${serialNumber}):`,
          invErr?.message || invErr
        );
        runtime = {
          success: false,
          error: invErr?.message || String(invErr)
        };
      }

      if (!runtime || runtime.success === false) {
        console.warn(
          `Невдала відповідь від інвертора ${name} (${serialNumber}):`,
          runtime?.error || "no_response"
        );
      }

      nextInverters.push({
        name,
        serialNumber,
        response: runtime || { success: false, error: "no_response" }
      });
    }

    state.inverters = nextInverters;
    state.updatedAt = new Date().toISOString();
    const nowFormatted = formatKyivTime();
    const okCount = nextInverters.filter((item) => item.response?.success !== false).length;
    console.log(
      `Luxpower опитано: ${nowFormatted} (успішно: ${okCount}/${nextInverters.length})`
    );
  } catch (err) {
    console.error("Критична помилка під час pollInverters:", err?.stack || err?.message || err);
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

function serveIndexHtml(res) {
  const htmlPath = path.join(__dirname, "index.html");
  if (!fs.existsSync(htmlPath)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("index.html not found");
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  fs.createReadStream(htmlPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const nowFormatted = formatKyivTime();
  const url = new URL(req.url || "/", `http://localhost:${PORT}`);
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const ip = getClientIp(req);
  const browser = detectBrowser(req);
  const os = detectOs(req);
  const isApiPath = pathname === "/api";
  const hasActionParam = url.searchParams.has("action");
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    return res.end();
  }

  // Звичайний GET на / без ?action=... віддає index.html
  if (req.method === "GET" && pathname === "/" && !hasActionParam) {
    console.log(`Запит: ${nowFormatted} | IP: ${ip} | ${browser} / ${os} | action: GET`);
    const served = serveStaticFile(res, path.join(__dirname, "index.html"));
    if (!served) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("index.html not found");
    }
    return;
  }

  // Статичні файли (style.css, front.min.js, front.js тощо)
  if (req.method === "GET" && !isApiPath && !hasActionParam) {
    const cleanRelPath = decodeURIComponent(pathname).replace(/^\/+/, "");
    const candidatePath = path.join(__dirname, cleanRelPath);
    if (serveStaticFile(res, candidatePath)) {
      return;
    }
    return sendJson(res, 404, { ok: false, error: "Not found" });
  }

  

  if (!isApiPath && !hasActionParam) {
    return sendJson(res, 404, { ok: false, error: "Not found" });
  }

  const action = url.searchParams.get("action") || "ext";

  if (action === "start") {
    if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
    startLoop();
    console.log(`Запит: ${nowFormatted} | IP: ${ip} | ${browser} / ${os} | action: ${action}`);
    return sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString(), text: "Опитування запущено" });
  }

  if (action === "stop") {
    if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
    stopLoop();
    console.log(`Запит: ${nowFormatted} | IP: ${ip} | ${browser} / ${os} | action: ${action}`);
    return sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString(), text: "Опитування зупинено" });
  }

  if (action === "refresh") {
    if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
    await pollInverters(true);
    console.log(`Запит: ${nowFormatted} | IP: ${ip} | ${browser} / ${os} | action: ${action}`);
    return sendJson(res, 200, { ok: true, updatedAt: state.updatedAt, text: "Дані оновлено" });
  }
    if (isApiPath || action === "ext" || action === "data") {
    console.log(`API: ${nowFormatted} | IP: ${ip} | ${browser} / ${os}`);
    return sendJson(res, 200, {
      ok: true,
      updatedAt: state.updatedAt,
      pollActive: state.pollActive,
      inverters: state.inverters
    });
  }
  console.log(`Запит: ${nowFormatted} | IP: ${ip} | ${browser} / ${os} | action: Unknown action`);
  return sendJson(res, 400, { ok: false, error: "Unknown action" });
});

server.listen(PORT, () => {
  console.log(`Luxpower server running at http://localhost:${PORT}/ (HTML) and /api (JSON)`);
  startLoop();
});
