const mongoose = require('mongoose');
const Business = require('../models/Business');
const Expense = require('../models/Expense');
const asyncHandler = require('../utils/asyncHandler');
const { buildDateRangeFilter } = require('../utils/dateUtils');
const { assertValidObjectId, escapeRegex } = require('../utils/validators');
const { requireBusinessExists } = require('../services/businessAccessService');
const {
  getBusinessSummaryReport,
  getUserSummaryReport,
  getDateSummaryReport,
  getSummaryBundleReport,
} = require('../services/reportService');

/**
 * GET /api/reports/dashboard
 * Single-facet aggregation + recent expenses + business count for fast dashboard load.
 */
const getDashboard = asyncHandler(async (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const myUserObjectId =
    !isAdmin && mongoose.Types.ObjectId.isValid(req.user._id)
      ? new mongoose.Types.ObjectId(req.user._id)
      : null;

  const facetStages = {
    overall: [
      {
        $group: {
          _id: null,
          totalExpenses: { $sum: 1 },
          totalAmountSpent: { $sum: '$amount' },
        },
      },
    ],
    businessTotals: [
      {
        $group: {
          _id: '$businessId',
          totalAmount: { $sum: '$amount' },
          expenseCount: { $sum: 1 },
        },
      },
      {
        $lookup: {
          from: 'businesses',
          localField: '_id',
          foreignField: '_id',
          pipeline: [{ $project: { name: 1 } }],
          as: 'business',
        },
      },
      { $unwind: '$business' },
      {
        $project: {
          _id: 0,
          businessId: '$_id',
          businessName: '$business.name',
          totalAmount: { $round: ['$totalAmount', 2] },
          expenseCount: 1,
        },
      },
      { $sort: { totalAmount: -1, businessName: 1 } },
    ],
  };

  if (myUserObjectId) {
    facetStages.mine = [
      { $match: { addedBy: myUserObjectId } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          amount: { $sum: '$amount' },
        },
      },
    ];
  }

  const [totalBusinesses, expenseFacetResult, recentExpenses] = await Promise.all([
    Business.countDocuments(),
    Expense.aggregate([{ $facet: facetStages }]),
    Expense.find()
      .populate('businessId', 'name')
      .populate('addedBy', 'name email')
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .lean(),
  ]);

  const facet = expenseFacetResult[0] || {};
  const overall = facet.overall?.[0];
  const mine = facet.mine?.[0];

  const totalExpenses = overall ? overall.totalExpenses : 0;
  const totalAmountSpent = overall
    ? Math.round(overall.totalAmountSpent * 100) / 100
    : 0;

  const myAddedExpenses = mine
    ? {
        count: mine.count,
        amount: Math.round(mine.amount * 100) / 100,
      }
    : { count: 0, amount: 0 };

  res.json({
    success: true,
    dashboard: {
      totalBusinesses,
      totalExpenses,
      totalAmountSpent,
      myAddedExpenses,
      recentExpenses,
      businessTotals: facet.businessTotals || [],
    },
  });
});

const getBusinessSummary = asyncHandler(async (req, res) => {
  const { businessId, userId, startDate, endDate } = req.query;
  const summary = await getBusinessSummaryReport({
    businessId,
    filterUserId: userId,
    startDate,
    endDate,
  });

  res.json({ success: true, ...summary });
});

const getUserSummary = asyncHandler(async (req, res) => {
  const { businessId, userId, startDate, endDate } = req.query;
  const summary = await getUserSummaryReport({
    businessId,
    filterUserId: userId,
    startDate,
    endDate,
  });

  res.json({ success: true, ...summary });
});

const getDateSummary = asyncHandler(async (req, res) => {
  const { businessId, userId, startDate, endDate } = req.query;
  const summary = await getDateSummaryReport({
    businessId,
    filterUserId: userId,
    startDate,
    endDate,
  });

  res.json({ success: true, ...summary });
});

/**
 * GET /api/reports/summary-bundle
 * Returns business, user, and date summaries in one fast HTTP + DB query.
 */
const getSummaryBundle = asyncHandler(async (req, res) => {
  const { businessId, userId, startDate, endDate } = req.query;
  const bundle = await getSummaryBundleReport({
    businessId,
    filterUserId: userId,
    startDate,
    endDate,
  });

  res.json({ success: true, ...bundle });
});

/**
 * GET /api/reports/pdf-data
 * Returns all matching expenses (unpaginated up to 2000 rows) + total for PDF generation.
 */
const getPdfData = asyncHandler(async (req, res) => {
  const { businessId, userId, startDate, endDate, search } = req.query;
  const filter = {};

  if (businessId) {
    const business = await requireBusinessExists(businessId);
    filter.businessId = business._id;
  }

  if (userId) {
    filter.addedBy = assertValidObjectId(userId, 'userId');
  }

  const dateRange = buildDateRangeFilter(startDate, endDate);
  if (dateRange) {
    filter.createdAt = dateRange;
  }

  if (search && search.trim()) {
    filter.expenseName = { $regex: escapeRegex(search.trim()), $options: 'i' };
  }

  const expenses = await Expense.find(filter)
    .populate('businessId', 'name')
    .populate('addedBy', 'name email')
    .sort({ createdAt: -1, _id: -1 })
    .limit(2000)
    .lean();

  const totalAmount =
    Math.round(expenses.reduce((sum, item) => sum + (item.amount || 0), 0) * 100) /
    100;

  res.json({
    success: true,
    totalAmount,
    totalCount: expenses.length,
    expenses,
  });
});

module.exports = {
  getDashboard,
  getBusinessSummary,
  getUserSummary,
  getDateSummary,
  getSummaryBundle,
  getPdfData,
};
