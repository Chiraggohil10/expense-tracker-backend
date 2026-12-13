const AppError = require('./AppError');

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses a date input into a consistent UTC Date object.
 * Supports YYYY-MM-DD (normalized to UTC 00:00:00.000) or full ISO strings.
 */
function parseExpenseDate(input) {
  if (!input) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }

  if (typeof input === 'string' && DATE_ONLY_REGEX.test(input.trim())) {
    const trimmed = input.trim();
    const date = new Date(`${trimmed}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== trimmed) {
      throw new AppError('Invalid calendar date. Expected YYYY-MM-DD', 400);
    }
    return date;
  }

  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError('Invalid date value', 400);
  }
  return new Date(
    Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
  );
}

/**
 * Builds a MongoDB date range filter for createdAt from startDate/endDate query params.
 */
function buildDateRangeFilter(startDate, endDate) {
  if (!startDate && !endDate) {
    return null;
  }

  const range = {};

  if (startDate) {
    const start = parseExpenseDate(startDate);
    range.$gte = start;
  }

  if (endDate) {
    const endStart = parseExpenseDate(endDate);
    const end = new Date(
      Date.UTC(
        endStart.getUTCFullYear(),
        endStart.getUTCMonth(),
        endStart.getUTCDate(),
        23,
        59,
        59,
        999
      )
    );
    range.$lte = end;
  }

  if (range.$gte && range.$lte && range.$gte > range.$lte) {
    throw new AppError('startDate cannot be after endDate', 400);
  }

  return range;
}

module.exports = { parseExpenseDate, buildDateRangeFilter };
