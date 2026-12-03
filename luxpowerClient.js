import {
  LUX_BASE_URL,
  LUX_USERNAME,
  LUX_PASSWORD,
  SERIALS,
  NAMES,
  POLL_INTERVAL_SEC
} from "./config.js";
import { formatKyivTime, writeLog } from "./logger.js";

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
    writeLog({
      event: "Не вдалося отримати cookie авторизації Luxpower",
      type: "error"
    });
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

export async function pollInverters(force = false) {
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
        const errMsg = invErr?.message || String(invErr);
        console.error(
          `Помилка опитування інвертора ${name} (${serialNumber}):`,
          errMsg
        );
        writeLog({
          event: `Помилка опитування інвертора ${name} (${serialNumber}): ${errMsg}`,
          type: "error"
        });
        runtime = {
          success: false,
          error: errMsg
        };
      }

      if (!runtime || runtime.success === false) {
        const failReason = runtime?.error || "no_response";
        console.warn(
          `Невдала відповідь від інвертора ${name} (${serialNumber}):`,
          failReason
        );
        writeLog({
          event: `Невдала відповідь від інвертора ${name} (${serialNumber}): ${failReason}`,
          type: "warning"
        });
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
    const errMsg = err?.message || String(err);
    console.error("Критична помилка під час pollInverters:", err?.stack || errMsg);
    writeLog({
      event: `Критична помилка опитування Luxpower: ${errMsg}`,
      type: "error"
    });
  } finally {
    state.isPollingNow = false;
  }
}

export function startLoop() {
  stopLoop();
  state.pollActive = true;
  writeLog({
    event: `Запущено цикл опитування інверторів (інтервал: ${POLL_INTERVAL_SEC} сек)`,
    type: "system"
  });
  pollInverters(true);
  state.timerId = setInterval(() => {
    pollInverters(false);
  }, POLL_INTERVAL_SEC * 1000);
}

export function stopLoop() {
  const wasActive = state.pollActive;
  state.pollActive = false;
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
  if (wasActive) {
    writeLog({
      event: "Зупинено цикл опитування інверторів",
      type: "system"
    });
  }
}

export function getSnapshot() {
  return {
    updatedAt: state.updatedAt,
    pollActive: state.pollActive,
    inverters: state.inverters
  };
}