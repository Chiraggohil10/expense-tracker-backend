const mongoose = require('mongoose');
const app = require('./src/app');
const { env, validateEnv } = require('./src/config/env');
const { connectDB } = require('./src/config/db');
const { startKeepAlive, stopKeepAlive } = require('./src/utils/keepAlive');

let server;
let shuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);
  stopKeepAlive();

  setTimeout(() => process.exit(1), 10000).unref();

  try {
    if (server && server.listening) {
      await new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
    await mongoose.disconnect();
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    exitCode = 1;
  }
  process.exit(exitCode);
}

async function startServer() {
  try {
    validateEnv();
    await connectDB(env.mongoUri);
    console.log('MongoDB connected successfully');

    server = app.listen(env.port, () => {
      console.log(`Expense Tracker API listening on port ${env.port}`);
      startKeepAlive();
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', err?.message || err);
});

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

startServer();
