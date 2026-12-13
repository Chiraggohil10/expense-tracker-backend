const app = require('./src/app');
const { env, validateEnv } = require('./src/config/env');
const { connectDB } = require('./src/config/db');

async function startServer() {
  try {
    validateEnv();
    await connectDB(env.mongoUri);
    console.log('MongoDB connected successfully');

    app.listen(env.port, () => {
      console.log(`Expense Tracker API listening on port ${env.port}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
