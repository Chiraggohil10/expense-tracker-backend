const Expense = require('../models/Expense');
const { buildDateRangeFilter } = require('../utils/dateUtils');
const { assertValidObjectId } = require('../utils/validators');
const { requireBusinessExists } = require('./businessAccessService');

/**
 * Resolves the match filter for expense aggregations across all businesses.
 */
async function buildReportMatch({ businessId, filterUserId, startDate, endDate }) {
  const match = {};

  if (businessId) {
    const business = await requireBusinessExists(businessId);
    match.businessId = business._id;
  }

  if (filterUserId) {
    match.addedBy = assertValidObjectId(filterUserId, 'userId');
  }

  const dateRange = buildDateRangeFilter(startDate, endDate);
  if (dateRange) {
    match.createdAt = dateRange;
  }

  return match;
}

const BUSINESS_SUMMARY_STAGE = [
  {
    $group: {
      _id: {
        businessId: '$businessId',
        userId: '$addedBy',
      },
      totalAmount: { $sum: '$amount' },
      expenseCount: { $sum: 1 },
    },
  },
  {
    $lookup: {
      from: 'businesses',
      localField: '_id.businessId',
      foreignField: '_id',
      pipeline: [{ $project: { name: 1 } }],
      as: 'business',
    },
  },
  { $unwind: '$business' },
  {
    $lookup: {
      from: 'users',
      localField: '_id.userId',
      foreignField: '_id',
      pipeline: [{ $project: { name: 1, email: 1 } }],
      as: 'user',
    },
  },
  { $unwind: '$user' },
  {
    $group: {
      _id: '$_id.businessId',
      businessName: { $first: '$business.name' },
      businessTotal: { $sum: '$totalAmount' },
      expenseCount: { $sum: '$expenseCount' },
      users: {
        $push: {
          userId: '$_id.userId',
          userName: '$user.name',
          userEmail: '$user.email',
          totalAmount: '$totalAmount',
          expenseCount: '$expenseCount',
        },
      },
    },
  },
  { $sort: { businessTotal: -1, businessName: 1 } },
];

const USER_SUMMARY_STAGE = [
  {
    $group: {
      _id: {
        userId: '$addedBy',
        businessId: '$businessId',
      },
      totalAmount: { $sum: '$amount' },
      expenseCount: { $sum: 1 },
    },
  },
  {
    $lookup: {
      from: 'users',
      localField: '_id.userId',
      foreignField: '_id',
      pipeline: [{ $project: { name: 1, email: 1 } }],
      as: 'user',
    },
  },
  { $unwind: '$user' },
  {
    $lookup: {
      from: 'businesses',
      localField: '_id.businessId',
      foreignField: '_id',
      pipeline: [{ $project: { name: 1 } }],
      as: 'business',
    },
  },
  { $unwind: '$business' },
  {
    $group: {
      _id: '$_id.userId',
      userName: { $first: '$user.name' },
      userEmail: { $first: '$user.email' },
      userTotal: { $sum: '$totalAmount' },
      expenseCount: { $sum: '$expenseCount' },
      businesses: {
        $push: {
          businessId: '$_id.businessId',
          businessName: '$business.name',
          totalAmount: '$totalAmount',
          expenseCount: '$expenseCount',
        },
      },
    },
  },
  { $sort: { userTotal: -1, userName: 1 } },
];

const DATE_SUMMARY_STAGE = [
  {
    $group: {
      _id: {
        $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
      },
      totalAmount: { $sum: '$amount' },
      expenseCount: { $sum: 1 },
    },
  },
  { $sort: { _id: -1 } },
];

function formatBusinessRows(rows) {
  let grandTotal = 0;
  let totalExpenses = 0;

  const businesses = rows.map((row) => {
    const sortedUsers = [...row.users].sort((a, b) => b.totalAmount - a.totalAmount);
    grandTotal += row.businessTotal;
    totalExpenses += row.expenseCount;
    return {
      businessId: row._id,
      businessName: row.businessName,
      businessTotal: Math.round(row.businessTotal * 100) / 100,
      expenseCount: row.expenseCount,
      users: sortedUsers.map((u) => ({
        ...u,
        totalAmount: Math.round(u.totalAmount * 100) / 100,
      })),
    };
  });

  return {
    grandTotal: Math.round(grandTotal * 100) / 100,
    totalExpenses,
    businesses,
  };
}

function formatUserRows(rows) {
  let grandTotal = 0;

  const users = rows.map((row) => {
    const sortedBusinesses = [...row.businesses].sort(
      (a, b) => b.totalAmount - a.totalAmount
    );
    grandTotal += row.userTotal;
    return {
      userId: row._id,
      userName: row.userName,
      userEmail: row.userEmail,
      userTotal: Math.round(row.userTotal * 100) / 100,
      expenseCount: row.expenseCount,
      businesses: sortedBusinesses.map((b) => ({
        ...b,
        totalAmount: Math.round(b.totalAmount * 100) / 100,
      })),
    };
  });

  return {
    grandTotal: Math.round(grandTotal * 100) / 100,
    users,
  };
}

function formatDateRows(rows) {
  let grandTotal = 0;
  const dates = rows.map((row) => {
    grandTotal += row.totalAmount;
    return {
      date: row._id,
      totalAmount: Math.round(row.totalAmount * 100) / 100,
      expenseCount: row.expenseCount,
    };
  });

  return {
    grandTotal: Math.round(grandTotal * 100) / 100,
    dates,
  };
}

async function getBusinessSummaryReport(params) {
  const match = await buildReportMatch(params);
  const rows = await Expense.aggregate([{ $match: match }, ...BUSINESS_SUMMARY_STAGE]);
  return formatBusinessRows(rows);
}

async function getUserSummaryReport(params) {
  const match = await buildReportMatch(params);
  const rows = await Expense.aggregate([{ $match: match }, ...USER_SUMMARY_STAGE]);
  return formatUserRows(rows);
}

async function getDateSummaryReport(params) {
  const match = await buildReportMatch(params);
  const rows = await Expense.aggregate([{ $match: match }, ...DATE_SUMMARY_STAGE]);
  return formatDateRows(rows);
}

/**
 * Computes business, user, and date summaries in a single DB round-trip using $facet.
 */
async function getSummaryBundleReport(params) {
  const match = await buildReportMatch(params);
  const [facet] = await Expense.aggregate([
    { $match: match },
    {
      $facet: {
        businessRows: BUSINESS_SUMMARY_STAGE,
        userRows: USER_SUMMARY_STAGE,
        dateRows: DATE_SUMMARY_STAGE,
      },
    },
  ]);

  const businessSummary = formatBusinessRows(facet?.businessRows || []);
  const userSummary = formatUserRows(facet?.userRows || []);
  const dateSummary = formatDateRows(facet?.dateRows || []);

  return {
    grandTotal: businessSummary.grandTotal,
    totalExpenses: businessSummary.totalExpenses,
    businesses: businessSummary.businesses,
    users: userSummary.users,
    dates: dateSummary.dates,
  };
}

module.exports = {
  getBusinessSummaryReport,
  getUserSummaryReport,
  getDateSummaryReport,
  getSummaryBundleReport,
};
