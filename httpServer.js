import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { PORT, CONTROL_TOKEN, ROOT_DIR } from "./config.js";
import { logRequest, renderLogHtmlTable } from "./logger.js";
import { startLoop, stopLoop, pollInverters, getSnapshot } from "./luxpowerClient.js";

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

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

function serveStaticFile(res, filePath) {
  const resolvedRoot = path.resolve(ROOT_DIR);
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

function isAuthorized(url) {
  if (!CONTROL_TOKEN) return true;
  const token = (url.searchParams.get("token") || "").trim();
  return token === CONTROL_TOKEN;
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://localhost:${PORT}`);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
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

    if (req.method === "GET" && pathname === "/" && !hasActionParam) {
      logRequest(req, "Запит");
      const served = serveStaticFile(res, path.join(ROOT_DIR, "index.html"));
      if (!served) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("index.html not found");
      }
      return;
    }

    if (req.method === "GET" && !isApiPath && !hasActionParam) {
      const cleanRelPath = decodeURIComponent(pathname).replace(/^\/+/, "");
      const candidatePath = path.join(ROOT_DIR, cleanRelPath);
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
      logRequest(req, `Запит | action: ${action}`);
      return sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString(), text: "Опитування запущено" });
    }

    if (action === "stop") {
      if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
      stopLoop();
      logRequest(req, `Запит | action: ${action}`);
      return sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString(), text: "Опитування зупинено" });
    }

    if (action === "refresh") {
      if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
      await pollInverters(true);
      logRequest(req, `Запит | action: ${action}`);
      const snapshot = getSnapshot();
      return sendJson(res, 200, { ok: true, updatedAt: snapshot.updatedAt, text: "Дані оновлено" });
    }
	if (action === "showlog") {
      //if (!isAuthorized(url)) return sendJson(res, 401, { ok: false, error: "Unauthorized" });
      const sortOrder = url.searchParams.get("sort") === "asc" ? "asc" : "desc";
      const typeFilter = url.searchParams.get("type") || "all";
      const html = renderLogHtmlTable({ order: sortOrder, typeFilter });
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      });
      return res.end(html);
    }
    if (isApiPath || action === "ext" || action === "data") {
      logRequest(req, "API");
      const snapshot = getSnapshot();
      return sendJson(res, 200, {
        ok: true,
        ...snapshot
      });
    }


    logRequest(req, "Запит | action: Unknown action");
    return sendJson(res, 400, { ok: false, error: "Unknown action" });
  });
}