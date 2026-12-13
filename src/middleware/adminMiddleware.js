const AppError = require('../utils/AppError');

/**
 * Restricts route access to Master Admin only.
 */
function requireAdmin(req, _res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return next(new AppError('Access denied. Master Admin privileges required.', 403));
  }
  return next();
}

/**
 * Ensures the caller is a registered standard user (prevents ObjectId cast errors for admin).
 */
function requireStandardUser(req, _res, next) {
  if (!req.user || req.user.role !== 'user') {
    return next(
      new AppError('This action is only available to registered users.', 403)
    );
  }
  return next();
}

module.exports = { requireAdmin, requireStandardUser };
