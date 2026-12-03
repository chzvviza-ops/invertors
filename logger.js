export const MAX_LOG_ENTRIES = 2000;

// Об'єкт логу з масивом записів (максимум 2000 елементів)
export const Log = {
  maxEntries: MAX_LOG_ENTRIES,
  entries: []
};

export function formatKyivTime(date = new Date()) {
  return date.toLocaleString("uk-UA", {
    timeZone: "Europe/Kyiv",
    hour12: false
  });
}

export function getClientIp(req) {
  if (!req) return "system";

  const forwarded = req.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }

  const realIp = req.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }

  const raw = req.socket?.remoteAddress || req.connection?.remoteAddress || "unknown";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

export function detectBrowser(req) {
  const ua = String(req?.headers?.["user-agent"] || "").trim();
  if (!ua) return "Unknown";

  const lower = ua.toLowerCase();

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

export function detectOs(req) {
  if (!req) return "Server";

  const hintPlatform = String(req.headers?.["sec-ch-ua-platform"] || "")
    .replace(/^"+|"+$/g, "")
    .trim()
    .toLowerCase();

  if (hintPlatform === "windows") return "Windows";
  if (hintPlatform === "android") return "Android";
  if (hintPlatform === "ios") return "iOS";
  if (hintPlatform === "macos") return "macOS";
  if (hintPlatform === "linux") return "Linux";
  if (hintPlatform === "chrome os") return "ChromeOS";

  const ua = String(req.headers?.["user-agent"] || "").trim();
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

/**
 * Функція 1: Записує подію в об'єкт Log (до 1000 записів, найраніші перезаписуються).
 */
export function writeLog({
  event,
  type = "info",
  req = null,
  ip = null,
  os = null,
  date = new Date()
}) {
  const ts = date instanceof Date ? date.getTime() : new Date(date).getTime();
  const validTs = Number.isFinite(ts) ? ts : Date.now();
  const dateObj = new Date(validTs);

  const entry = {
    timestamp: validTs,
    datetimeKyiv: formatKyivTime(dateObj),
    event: String(event ?? ""),
    type: String(type ?? "info"),
    user: {
      ip: ip ?? getClientIp(req),
      os: os ?? detectOs(req)
    }
  };

  if (Log.entries.length >= Log.maxEntries) {
    Log.entries.shift(); // видаляємо найраніший запис, щоб звільнити місце під новий
  }
  Log.entries.push(entry);

  return entry;
}

/**
 * Функція 2: Логує HTTP-запит у консоль та додає запис у Log.
 */
export function logRequest(req, label, type = "request") {
  const nowFormatted = formatKyivTime();
  const ip = getClientIp(req);
  const browser = detectBrowser(req);
  const os = detectOs(req);

  console.log(`${label}: ${nowFormatted} | IP: ${ip} | ${browser} / ${os}`);

  return writeLog({
    event: `${label} (${browser})`,
    type,
    req,
    ip,
    os
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Повертає HTML-таблицю з логами, відсортовану за датою (desc — спочатку нові, asc — спочатку старі).
 */
export function renderLogHtmlTable({ order = "desc" } = {}) {
  const sorted = [...Log.entries].sort((a, b) =>
    order === "asc" ? a.timestamp - b.timestamp : b.timestamp - a.timestamp
  );

  const rowsHtml = sorted
    .map((item) => {
      const userText = `${item.user?.ip || "-"} (${item.user?.os || "-"})`;
      return `      <tr>
        <td>${escapeHtml(item.datetimeKyiv)}</td>
        <td>${escapeHtml(item.event)}</td>
        <td>${escapeHtml(item.type)}</td>
        <td>${escapeHtml(userText)}</td>
      </tr>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Журнал подій (Log)</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; background: #111; color: #eee; }
    h2 { margin: 0 0 12px; font-size: 18px; }
    .meta { margin-bottom: 12px; font-size: 13px; color: #aaa; }
    table { width: 100%; border-collapse: collapse; background: #1b1b1b; }
    th, td { border: 1px solid #333; padding: 8px 10px; text-align: left; font-size: 13px; }
    th { background: #262626; color: #fff; }
    tr:nth-child(even) td { background: #171717; }
  </style>
</head>
<body>
  <h2>Журнал подій</h2>
  <div class="meta">Записів у пам'яті: ${sorted.length} / ${Log.maxEntries} (сортування за датою: ${order === "asc" ? "від давніших" : "від новіших"})</div>
  <table>
    <thead>
      <tr>
        <th>Дата і час (Київ)</th>
        <th>Подія</th>
        <th>Тип події</th>
        <th>Користувач (IP та OS)</th>
      </tr>
    </thead>
    <tbody>
${rowsHtml || '      <tr><td colspan="4">Записів поки немає</td></tr>'}
    </tbody>
  </table>
</body>
</html>`;
}