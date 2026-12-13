const Expense = require('../models/Expense');
const Income = require('../models/Income');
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
const { getFinancialOverview } = require('../services/financeService');

/**
 * GET /api/reports/dashboard
 * Dashboard financial cards (Investment, Income, Received, Pending Receivable, Profit),
 * business-wise breakdown, and recent expenses & incomes.
 */
const getDashboard = asyncHandler(async (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const { businessId } = req.query;
  const myUserIdStr = !isAdmin ? req.user._id.toString() : null;

  const entryFilter = {};
  if (businessId) {
    const business = await requireBusinessExists(businessId);
    entryFilter.businessId = business._id;
  }

  const [finance, recentExpenses, recentIncomes] = await Promise.all([
    getFinancialOverview({ businessId }),
    Expense.find(entryFilter)
      .populate('businessId', 'name')
      .populate('addedBy', 'name email')
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .lean(),
    Income.find(entryFilter)
      .populate('businessId', 'name')
      .populate('addedBy', 'name email')
      .sort({ createdAt: -1, _id: -1 })
      .limit(5)
      .lean(),
  ]);

  const myFinance = myUserIdStr
    ? finance.userFinancials.find((u) => u.userId.toString() === myUserIdStr)
    : null;

  const businessTotals = finance.businessBreakdown.map((b) => ({
    businessId: b.businessId,
    businessName: b.businessName,
    totalAmount: b.totalExpense,
    expenseCount: b.expenseCount,
    totalIncome: b.totalIncome,
    incomeCount: b.incomeCount,
    assignedIncome: b.assignedIncome,
    unassignedIncome: b.unassignedIncome,
    profit: b.profit,
    profitPerUser: b.profitPerUser,
    remainingCost: b.remainingCost,
    users: b.users,
  }));

  res.json({
    success: true,
    dashboard: {
      totalBusinesses: finance.totals.totalBusinesses,
      totalExpenses: finance.totals.totalExpensesCount,
      totalAmountSpent: finance.totals.totalExpense,
      myAddedExpenses: myFinance
        ? { count: myFinance.expenseCount, amount: myFinance.invested }
        : { count: 0, amount: 0 },
      totalIncome: finance.totals.totalIncome,
      totalIncomesCount: finance.totals.totalIncomesCount,
      assignedIncome: finance.totals.assignedIncome,
      unassignedIncome: finance.totals.unassignedIncome,
      profit: finance.totals.profit,
      profitPerUser: finance.totals.profitPerUser,
      myReceivedIncome: myFinance
        ? myFinance.received
        : finance.totals.assignedIncome,
      myProfitShare: myFinance ? myFinance.profitShare : 0,
      myPendingReceivable: myFinance
        ? myFinance.pendingReceivable
        : finance.totals.totalPendingReceivable,
      userFinancials: finance.userFinancials,
      recentExpenses,
      recentIncomes,
      businessTotals,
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
  const [bundle, finance] = await Promise.all([
    getSummaryBundleReport({
      businessId,
      filterUserId: userId,
      startDate,
      endDate,
    }),
    getFinancialOverview({ businessId, startDate, endDate }),
  ]);

  res.json({
    success: true,
    ...bundle,
    financialOverview: finance,
  });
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

  if (typeof search === 'string' && search.trim()) {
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
