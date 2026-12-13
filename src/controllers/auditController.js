const AuditLog = require('../models/AuditLog');
const asyncHandler = require('../utils/asyncHandler');
const { buildDateRangeFilter } = require('../utils/dateUtils');
const { assertValidObjectId, parsePagination } = require('../utils/validators');

/**
 * GET /api/audit-logs
 * Single-facet query for paginated audit logs + totalCount.
 */
const getAuditLogs = asyncHandler(async (req, res) => {
  const { action, entityType, userId, businessId, startDate, endDate } = req.query;
  const { page, limit, skip } = parsePagination(req.query);

  const filter = {};

  if (businessId) {
    filter.businessId = assertValidObjectId(businessId, 'businessId');
  }

  if (typeof action === 'string' && ['EDIT', 'DELETE'].includes(action.toUpperCase())) {
    filter.action = action.toUpperCase();
  }

  if (
    typeof entityType === 'string' &&
    ['EXPENSE', 'INCOME', 'BUSINESS', 'EXPENSE_NAME'].includes(entityType.toUpperCase())
  ) {
    filter.entityType = entityType.toUpperCase();
  }

  if (userId) {
    filter.performedBy = assertValidObjectId(userId, 'userId');
  }

  const dateRange = buildDateRangeFilter(startDate, endDate);
  if (dateRange) {
    filter.createdAt = dateRange;
  }

  const [facetResult] = await AuditLog.aggregate([
    { $match: filter },
    {
      $facet: {
        logs: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: skip }, { $limit: limit }],
        total: [{ $count: 'count' }],
      },
    },
  ]);

  const totalCount = facetResult?.total?.[0]?.count || 0;

  res.json({
    success: true,
    logs: facetResult?.logs || [],
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit) || 1,
    },
  });
});

module.exports = { getAuditLogs };
