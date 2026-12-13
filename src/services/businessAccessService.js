const Business = require('../models/Business');
const AppError = require('../utils/AppError');
const { assertValidObjectId } = require('../utils/validators');

/**
 * Returns all businesses (shared across all registered users).
 */
async function getAccessibleBusinesses() {
  return Business.find()
    .select('_id name ownerId memberIds createdAt')
    .lean();
}

/**
 * Verifies the business exists and returns it.
 */
async function requireBusinessExists(businessId) {
  const validBusinessId = assertValidObjectId(businessId, 'businessId');
  const business = await Business.findById(validBusinessId).lean();

  if (!business) {
    throw new AppError('Business not found', 404);
  }

  return business;
}

module.exports = {
  getAccessibleBusinesses,
  requireBusinessExists,
};
