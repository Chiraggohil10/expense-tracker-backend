const dotenv = require('dotenv');

dotenv.config();

const parsedKeepAliveInterval = parseInt(
  process.env.KEEP_ALIVE_INTERVAL_MS || '600000',
  10
);

const env = {
  port: parseInt(process.env.PORT || '5000', 10) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '30d',
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  renderExternalUrl: (process.env.RENDER_EXTERNAL_URL || '').trim(),
  appUrl: (process.env.APP_URL || '').trim(),
  keepAliveEnabled: process.env.KEEP_ALIVE_ENABLED !== 'false',
  keepAliveIntervalMs:
    Number.isFinite(parsedKeepAliveInterval) && parsedKeepAliveInterval >= 60000
      ? parsedKeepAliveInterval
      : 600000,
};

/**
 * Validates that critical environment variables exist before starting the server.
 */
function validateEnv() {
  const missing = [];
  if (!env.mongoUri) missing.push('MONGODB_URI');
  if (!env.jwtSecret) missing.push('JWT_SECRET');
  if (!env.adminEmail) missing.push('ADMIN_EMAIL');
  if (!env.adminPassword) missing.push('ADMIN_PASSWORD');

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

module.exports = { env, validateEnv };
