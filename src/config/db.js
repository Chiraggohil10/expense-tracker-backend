const mongoose = require('mongoose');

/**
 * Connects to MongoDB Atlas (or configured MongoDB URI) with warm pool settings.
 */
async function connectDB(uri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    minPoolSize: 2,
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10000,
  });
}

module.exports = { connectDB };
