const express = require('express');
const mongoose = require('mongoose');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

/**
 * GET /api/health
 * Lightweight keep-awake endpoint for UptimeRobot. Does NOT query MongoDB.
 */
router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    message: 'Expense Tracker API is running',
  });
});

/**
 * GET /api/health/db
 * Optional diagnostics endpoint checking MongoDB connection state without writes.
 */
router.get(
  '/db',
  asyncHandler(async (_req, res) => {
    const readyState = mongoose.connection.readyState;
    const states = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting',
    };

    if (readyState !== 1 || !mongoose.connection.db) {
      return res.status(503).json({
        status: 'error',
        database: states[readyState] || 'unknown',
      });
    }

    await mongoose.connection.db.admin().ping();
    return res.json({
      status: 'ok',
      database: 'connected',
    });
  })
);

module.exports = router;
