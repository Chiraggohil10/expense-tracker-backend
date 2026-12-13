const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { env } = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { assertNonEmptyString, assertValidEmail } = require('../utils/validators');

function signToken(payload) {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * POST /api/auth/register
 */
const register = asyncHandler(async (req, res) => {
  const name = assertNonEmptyString(req.body.name, 'Full name', 80);
  const email = assertValidEmail(req.body.email);
  const password = assertNonEmptyString(req.body.password, 'Password', 100);

  if (password.length < 6) {
    throw new AppError('Password must be at least 6 characters long', 400);
  }

  if (email === env.adminEmail) {
    throw new AppError('This email is reserved and cannot be registered', 400);
  }

  const existing = await User.findOne({ email }).select('_id').lean();
  if (existing) {
    throw new AppError('An account with this email already exists', 409);
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await User.create({
    name,
    email,
    password: hashedPassword,
    role: 'user',
  });

  const token = signToken({ userId: user._id.toString(), role: 'user' });

  res.status(201).json({
    success: true,
    message: 'Registration successful',
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
  });
});

/**
 * POST /api/auth/login
 * Supports both normal user login and Master Admin login (from environment variables).
 */
const login = asyncHandler(async (req, res) => {
  const email = assertValidEmail(req.body.email);
  const password = assertNonEmptyString(req.body.password, 'Password', 100);

  // Master Admin login check against env variables (never stored/exposed)
  if (email === env.adminEmail) {
    if (!safeCompare(password, env.adminPassword)) {
      throw new AppError('Invalid email or password', 401);
    }

    const token = signToken({ userId: 'admin', role: 'admin' });
    return res.json({
      success: true,
      message: 'Master Admin login successful',
      token,
      user: {
        _id: 'admin',
        name: 'Master Admin',
        email: env.adminEmail,
        role: 'admin',
      },
    });
  }

  const user = await User.findOne({ email }).select('+password');
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401);
  }

  const token = signToken({ userId: user._id.toString(), role: user.role });

  return res.json({
    success: true,
    message: 'Login successful',
    token,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
  });
});

/**
 * GET /api/auth/me
 */
const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    user: req.user,
  });
});

/**
 * GET /api/auth/users
 * Lightweight user list (_id, name, email) for filter dropdowns.
 */
const getUsersDirectory = asyncHandler(async (_req, res) => {
  const users = await User.find().select('_id name email').sort({ name: 1 }).lean();
  res.json({
    success: true,
    users,
  });
});

module.exports = { register, login, getMe, getUsersDirectory };
