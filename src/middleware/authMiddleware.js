const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { env } = require('../config/env');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Verifies JWT Bearer token and attaches req.user.
 */
const protect = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new AppError('Authentication required. Please log in.', 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError('Authentication token is missing.', 401);
  }

  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError('Invalid or expired session. Please log in again.', 401);
  }

  if (decoded.role === 'admin') {
    req.user = {
      _id: 'admin',
      name: 'Master Admin',
      email: env.adminEmail,
      role: 'admin',
    };
    return next();
  }

  if (!decoded.userId || !mongoose.Types.ObjectId.isValid(decoded.userId)) {
    throw new AppError('Invalid or expired session. Please log in again.', 401);
  }

  const user = await User.findById(decoded.userId).select('_id name email role').lean();
  if (!user) {
    throw new AppError('User account no longer exists.', 401);
  }

  req.user = user;
  return next();
});

module.exports = { protect };
