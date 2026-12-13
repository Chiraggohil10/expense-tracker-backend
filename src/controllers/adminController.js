const User = require('../models/User');
const Business = require('../models/Business');
const asyncHandler = require('../utils/asyncHandler');
const { assertValidObjectId } = require('../utils/validators');
const { queryPaginatedExpenses } = require('../services/expenseQueryService');
const { getSummaryBundleReport } = require('../services/reportService');

/**
 * GET /api/admin/users
 * Lists all registered users (password excluded).
 */
const getAllUsers = asyncHandler(async (_req, res) => {
  const users = await User.find()
    .select('_id name email role createdAt')
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    users,
  });
});

/**
 * GET /api/admin/businesses
 * Lists all businesses across all users.
 */
const getAllBusinesses = asyncHandler(async (_req, res) => {
  const businesses = await Business.find()
    .populate('ownerId', 'name email')
    .populate('memberIds', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    businesses,
  });
});

/**
 * GET /api/admin/expenses
 * Lists all expenses across all businesses with filters and pagination.
 */
const getAllExpenses = asyncHandler(async (req, res) => {
  const baseFilter = {};
  if (req.query.businessId) {
    baseFilter.businessId = assertValidObjectId(req.query.businessId, 'businessId');
  }

  const result = await queryPaginatedExpenses(baseFilter, req.query);

  res.json({
    success: true,
    ...result,
  });
});

/**
 * GET /api/admin/reports
 * Combined business-wise, user-wise, and date-wise summaries across the entire system.
 */
const getAdminReports = asyncHandler(async (req, res) => {
  const { businessId, userId, startDate, endDate } = req.query;
  const params = {
    businessId,
    filterUserId: userId,
    startDate,
    endDate,
  };

  const [bundle, totalUsers, totalBusinesses] = await Promise.all([
    getSummaryBundleReport(params),
    User.countDocuments(),
    Business.countDocuments(),
  ]);

  res.json({
    success: true,
    totals: {
      totalUsers,
      totalBusinesses,
      totalExpenses: bundle.totalExpenses,
      grandTotal: bundle.grandTotal,
    },
    businessSummary: bundle.businesses,
    userSummary: bundle.users,
    dateSummary: bundle.dates,
  });
});

module.exports = {
  getAllUsers,
  getAllBusinesses,
  getAllExpenses,
  getAdminReports,
};
