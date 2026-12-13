const { env } = require('../config/env');

let intervalTimer;
let initialTimer;

/**
 * Resolves the target URL for pinging the health endpoint.
 * Render automatically sets RENDER_EXTERNAL_URL in production.
 */
function getKeepAliveUrl() {
  const baseUrl =
    env.renderExternalUrl || env.appUrl || `http://127.0.0.1:${env.port}`;
  const trimmed = baseUrl.replace(/\/+$/, '');
  return `${trimmed}/api/health`;
}

/**
 * Pings the /api/health endpoint once.
 */
async function pingHealth() {
  const url = getKeepAliveUrl();
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: {
        'User-Agent': 'ExpenseTracker-KeepAlive/1.0',
      },
    });

    if (res.ok) {
      console.log(`[KeepAlive] Health ping ok (${res.status}) -> ${url}`);
    } else {
      console.warn(`[KeepAlive] Health ping returned ${res.status} -> ${url}`);
    }
  } catch (err) {
    console.warn(`[KeepAlive] Health ping failed -> ${url}:`, err.message);
  }
}

/**
 * Starts the keep-alive worker (initial ping after 30s, then every 10 minutes).
 */
function startKeepAlive() {
  if (!env.keepAliveEnabled || env.nodeEnv === 'test') {
    return;
  }

  stopKeepAlive();

  const url = getKeepAliveUrl();
  console.log(
    `[KeepAlive] Scheduled every ${env.keepAliveIntervalMs}ms -> ${url}`
  );

  initialTimer = setTimeout(() => {
    void pingHealth();
  }, 30000);
  initialTimer.unref();

  intervalTimer = setInterval(() => {
    void pingHealth();
  }, env.keepAliveIntervalMs);
  intervalTimer.unref();
}

/**
 * Stops keep-alive timers during graceful shutdown.
 */
function stopKeepAlive() {
  if (initialTimer) {
    clearTimeout(initialTimer);
    initialTimer = undefined;
  }
  if (intervalTimer) {
    clearInterval(intervalTimer);
    intervalTimer = undefined;
  }
}

module.exports = {
  getKeepAliveUrl,
  pingHealth,
  startKeepAlive,
  stopKeepAlive,
};
