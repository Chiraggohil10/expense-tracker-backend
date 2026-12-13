const mongoose = require('mongoose');

/**
 * Connects to MongoDB Atlas (or configured MongoDB URI) with warm pool settings.
 */
async function connectDB(uri) {
  mongoose.set('strictQuery', true);
  mongoose.connection.on('error', (err) => {
    console.error('MongoDB runtime connection error:', err.message);
  });
  await mongoose.connect(uri, {
    minPoolSize: 2,
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10000,
  });
}

module.exports = { connectDB };
