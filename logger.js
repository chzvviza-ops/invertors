export const MAX_LOG_ENTRIES = 5000;

// Об'єкт логу з масивом записів (максимум 5000 елементів)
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

/function getTypeBadgeMeta(type) {
  const normalized = String(type || "info").toLowerCase();

  if (normalized === "error") {
    return { label: type || "error", className: "badge-error" };
  }
  if (normalized === "warning" || normalized === "warn") {
    return { label: type || "warning", className: "badge-warning" };
  }
  if (normalized === "system" || normalized === "control") {
    return { label: type || "system", className: "badge-system" };
  }
  if (normalized === "request" || normalized === "api") {
    return { label: type || "request", className: "badge-request" };
  }
  return { label: type || "info", className: "badge-info" };
}

/**
 * Повертає стилізовану HTML-сторінку з таблицею логів, відсортовану за датою
 * (order: "desc" — спочатку нові, "asc" — спочатку старі; typeFilter — фільтр за типом або "all").
 */
export function renderLogHtmlTable({ order = "desc", typeFilter = "all" } = {}) {
  const normalizedFilter = String(typeFilter || "all").toLowerCase();

  const counts = {
    total: Log.entries.length,
    error: 0,
    warning: 0,
    system: 0,
    request: 0
  };

  for (const item of Log.entries) {
    const t = String(item.type || "").toLowerCase();
    if (t === "error") counts.error += 1;
    else if (t === "warning" || t === "warn") counts.warning += 1;
    else if (t === "system" || t === "control") counts.system += 1;
    else if (t === "request" || t === "api") counts.request += 1;
  }

  const filtered =
    normalizedFilter === "all"
      ? [...Log.entries]
      : Log.entries.filter((item) => String(item.type || "").toLowerCase() === normalizedFilter);

  const sorted = filtered.sort((a, b) =>
    order === "asc" ? a.timestamp - b.timestamp : b.timestamp - a.timestamp
  );

  const rowsHtml = sorted
    .map((item) => {
      const typeLower = String(item.type || "").toLowerCase();
      const badge = getTypeBadgeMeta(item.type);
      const ipText = item.user?.ip || "-";
      const osText = item.user?.os || "-";
      const rowClass = typeLower === "error" ? ' class="row-error"' : "";

      return `        <tr${rowClass}>
          <td class="col-time">${escapeHtml(item.datetimeKyiv)}</td>
          <td class="col-event">${escapeHtml(item.event)}</td>
          <td class="col-type"><span class="badge ${badge.className}">${escapeHtml(badge.label)}</span></td>
          <td class="col-user"><span class="ip">${escapeHtml(ipText)}</span><span class="os">${escapeHtml(osText)}</span></td>
        </tr>`;
    })
    .join("\n");

  const nextOrder = order === "asc" ? "desc" : "asc";
  const sortButtonText =
    order === "asc" ? "Сортування: від давніших ↑" : "Сортування: від новіших ↓";

  const filterOptions = ["all", "error", "warning", "system", "request"]
    .map((key) => {
      const labelMap = {
        all: "Усі типи",
        error: "Помилки (error)",
        warning: "Попередження (warning)",
        system: "Система (system)",
        request: "Запити (request)"
      };
      const selected = normalizedFilter === key ? " selected" : "";
      return `<option value="${key}"${selected}>${labelMap[key]}</option>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="uk">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Журнал подій — Luxpower</title>
  <style>
    :root {
      --bg: #0b1020;
      --surface: #121a2f;
      --surface-2: #17213b;
      --border: rgba(148, 163, 184, 0.16);
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --err-bg: rgba(239, 68, 68, 0.14);
      --err-fg: #fca5a5;
      --err-bd: rgba(239, 68, 68, 0.35);
      --warn-bg: rgba(245, 158, 11, 0.14);
      --warn-fg: #fcd34d;
      --warn-bd: rgba(245, 158, 11, 0.35);
      --sys-bg: rgba(56, 189, 248, 0.14);
      --sys-fg: #7dd3fc;
      --sys-bd: rgba(56, 189, 248, 0.35);
      --req-bg: rgba(148, 163, 184, 0.14);
      --req-fg: #cbd5e1;
      --req-bd: rgba(148, 163, 184, 0.28);
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      padding: 24px 16px 40px;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: radial-gradient(circle at top right, #172554 0%, var(--bg) 52%);
      color: var(--text);
      min-height: 100vh;
    }

    .container {
      max-width: 1160px;
      margin: 0 auto;
    }

    .header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      margin-bottom: 18px;
    }

    .title-group h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .title-group p {
      margin: 4px 0 0;
      font-size: 13px;
      color: var(--muted);
    }

    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    .btn, .select {
      appearance: none;
      background: var(--surface-2);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 8px 13px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      text-decoration: none;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .btn:hover, .select:hover {
      background: #1e2b4d;
      border-color: rgba(148, 163, 184, 0.35);
    }

    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 16px;
    }

    .stat-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 12px 14px;
    }

    .stat-label {
      font-size: 12px;
      color: var(--muted);
      margin-bottom: 4px;
    }

    .stat-value {
      font-size: 20px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .stat-value.err { color: var(--err-fg); }
    .stat-value.warn { color: var(--warn-fg); }
    .stat-value.sys { color: var(--sys-fg); }

    .table-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
    }

    .table-wrap {
      overflow-x: auto;
      max-height: 72vh;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      min-width: 720px;
    }

    thead th {
      position: sticky;
      top: 0;
      z-index: 2;
      background: #0f172a;
      color: var(--muted);
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      text-align: left;
      padding: 12px 14px;
      border-bottom: 1px solid var(--border);
    }

    tbody td {
      padding: 11px 14px;
      border-bottom: 1px solid rgba(148, 163, 184, 0.09);
      font-size: 13.5px;
      vertical-align: middle;
    }

    tbody tr:last-child td {
      border-bottom: none;
    }

    tbody tr:hover {
      background: rgba(56, 189, 248, 0.06);
    }

    tbody tr.row-error {
      background: rgba(239, 68, 68, 0.05);
    }

    tbody tr.row-error:hover {
      background: rgba(239, 68, 68, 0.1);
    }

    .col-time {
      white-space: nowrap;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      color: #cbd5e1;
    }

    .col-event {
      word-break: break-word;
      line-height: 1.45;
    }

    .col-type {
      white-space: nowrap;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid transparent;
    }

    .badge-error {
      background: var(--err-bg);
      color: var(--err-fg);
      border-color: var(--err-bd);
    }

    .badge-warning {
      background: var(--warn-bg);
      color: var(--warn-fg);
      border-color: var(--warn-bd);
    }

    .badge-system {
      background: var(--sys-bg);
      color: var(--sys-fg);
      border-color: var(--sys-bd);
    }

    .badge-request, .badge-info {
      background: var(--req-bg);
      color: var(--req-fg);
      border-color: var(--req-bd);
    }

    .col-user {
      white-space: nowrap;
    }

    .col-user .ip {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12.5px;
      color: #f8fafc;
      margin-right: 6px;
    }

    .col-user .os {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 6px;
      font-size: 11.5px;
      background: rgba(255, 255, 255, 0.06);
      color: var(--muted);
    }

    .empty-state {
      text-align: center;
      padding: 36px 16px;
      color: var(--muted);
      font-size: 14px;
    }

    @media (max-width: 640px) {
      .title-group h1 { font-size: 19px; }
      body { padding: 14px 10px 28px; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="title-group">
        <h1>Журнал подій</h1>
        <p>Показано ${sorted.length} із ${counts.total} записів (ліміт буфера: ${Log.maxEntries}) • Час: Europe/Kyiv</p>
      </div>
      <div class="controls">
        <select class="select" id="typeFilter" aria-label="Фільтр за типом події" onchange="applyFilter(this.value)">
          ${filterOptions}
        </select>
        <button class="btn" type="button" onclick="toggleSort()">${escapeHtml(sortButtonText)}</button>
        <button class="btn" type="button" onclick="window.location.reload()">Оновити ↻</button>
      </div>
    </div>

    <div class="stats">
      <div class="stat-card">
        <div class="stat-label">Усього записів</div>
        <div class="stat-value">${counts.total}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Помилки (error)</div>
        <div class="stat-value err">${counts.error}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Попередження (warning)</div>
        <div class="stat-value warn">${counts.warning}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Система (system)</div>
        <div class="stat-value sys">${counts.system}</div>
      </div>
    </div>

    <div class="table-card">
      <div class="table-wrap">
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
${rowsHtml || '            <tr><td class="empty-state" colspan="4">Записів за обраними умовами немає</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  </div>

  <script>
    function updateQuery(paramsPatch) {
      const u = new URL(window.location.href);
      for (const [k, v] of Object.entries(paramsPatch)) {
        if (v === null || v === undefined || v === "" || (k === "type" && v === "all")) {
          u.searchParams.delete(k);
        } else {
          u.searchParams.set(k, v);
        }
      }
      window.location.href = u.toString();
    }

    function applyFilter(val) {
      updateQuery({ type: val });
    }

    function toggleSort() {
      updateQuery({ sort: "${nextOrder}" });
    }
  </script>
</body>
</html>`;
}
