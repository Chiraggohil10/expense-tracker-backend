const mongoose = require('mongoose');
const AppError = require('./AppError');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function assertValidObjectId(id, label = 'ID') {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return new mongoose.Types.ObjectId(id);
}

function assertNonEmptyString(value, label, maxLength = 120) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(`${label} is required`, 400);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AppError(`${label} cannot exceed ${maxLength} characters`, 400);
  }
  return trimmed;
}

function assertValidEmail(email) {
  const cleaned = assertNonEmptyString(email, 'Email', 120).toLowerCase();
  if (!EMAIL_REGEX.test(cleaned)) {
    throw new AppError('Please provide a valid email address', 400);
  }
  return cleaned;
}

function assertPositiveAmount(value) {
  const num = Number(value);
  const rounded = Math.round(num * 100) / 100;
  if (!Number.isFinite(num) || rounded <= 0) {
    throw new AppError('Amount must be a positive number greater than 0', 400);
  }
  return rounded;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page || '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit || '20', 10) || 20));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

module.exports = {
  assertValidObjectId,
  assertNonEmptyString,
  assertValidEmail,
  assertPositiveAmount,
  escapeRegex,
  parsePagination,
};
