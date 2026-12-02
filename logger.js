export function formatKyivTime(date = new Date()) {
  return date.toLocaleString("uk-UA", {
    timeZone: "Europe/Kyiv",
    hour12: false
  });
}

export function getClientIp(req) {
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

export function detectBrowser(req) {
  const ua = String(req.headers["user-agent"] || "").trim();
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

export function logRequest(req, label) {
  const nowFormatted = formatKyivTime();
  const ip = getClientIp(req);
  const browser = detectBrowser(req);
  const os = detectOs(req);
  console.log(`${label}: ${nowFormatted} | IP: ${ip} | ${browser} / ${os}`);
}