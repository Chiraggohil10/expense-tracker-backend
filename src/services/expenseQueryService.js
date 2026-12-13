const Expense = require('../models/Expense');
const { buildDateRangeFilter } = require('../utils/dateUtils');
const {
  assertValidObjectId,
  escapeRegex,
  parsePagination,
} = require('../utils/validators');

/**
 * Single-query $facet aggregation for paginated expenses, total count, and totalAmount.
 */
async function queryPaginatedExpenses(baseFilter, query) {
  const { userId, startDate, endDate, search } = query;
  const { page, limit, skip } = parsePagination(query);

  const filter = { ...baseFilter };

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

  const [facetResult] = await Expense.aggregate([
    { $match: filter },
    {
      $facet: {
        expenses: [
          { $sort: { createdAt: -1, _id: -1 } },
          { $skip: skip },
          { $limit: limit },
          {
            $lookup: {
              from: 'businesses',
              localField: 'businessId',
              foreignField: '_id',
              pipeline: [{ $project: { name: 1 } }],
              as: 'businessDoc',
            },
          },
          {
            $lookup: {
              from: 'users',
              localField: 'addedBy',
              foreignField: '_id',
              pipeline: [{ $project: { name: 1, email: 1 } }],
              as: 'userDoc',
            },
          },
          {
            $project: {
              expenseNameId: 1,
              expenseName: 1,
              amount: 1,
              createdAt: 1,
              updatedAt: 1,
              businessId: { $arrayElemAt: ['$businessDoc', 0] },
              addedBy: { $arrayElemAt: ['$userDoc', 0] },
            },
          },
        ],
        stats: [
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              totalAmount: { $sum: '$amount' },
            },
          },
        ],
      },
    },
  ]);

  const stats = facetResult?.stats?.[0];
  const totalCount = stats ? stats.totalCount : 0;
  const totalAmount = stats ? Math.round(stats.totalAmount * 100) / 100 : 0;

  return {
    expenses: facetResult?.expenses || [],
    totalAmount,
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit) || 1,
    },
  };
}

module.exports = { queryPaginatedExpenses };
