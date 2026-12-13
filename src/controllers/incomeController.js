const Income = require('../models/Income');
const Business = require('../models/Business');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parseExpenseDate, buildDateRangeFilter } = require('../utils/dateUtils');
const {
  assertPositiveAmount,
  assertValidObjectId,
  escapeRegex,
  parsePagination,
} = require('../utils/validators');
const { requireBusinessExists } = require('../services/businessAccessService');
const { recordAuditLog } = require('../services/auditService');
const { previewIncomeAllocation } = require('../services/financeService');

const ALLOCATION_TYPES = ['PENDING', 'AUTO', 'SINGLE'];

function toDateOnlyStr(date) {
  if (!date) return '';
  return new Date(date).toISOString().slice(0, 10);
}

/**
 * Validates and computes income allocations enforcing investment-first recovery
 * and equal profit split, preventing any partner from taking more than receivable.
 */
async function resolveAllocations({
  allocationTypeRaw,
  rawAllocations,
  totalAmount,
  businessId,
  excludeIncomeId,
}) {
  const allocationType = String(allocationTypeRaw || 'AUTO').toUpperCase();
  if (!ALLOCATION_TYPES.includes(allocationType)) {
    throw new AppError(
      'Invalid allocationType. Expected PENDING, AUTO, or SINGLE',
      400
    );
  }

  if (allocationType === 'PENDING') {
    return { allocationType, allocations: [] };
  }

  const preview = await previewIncomeAllocation({
    businessId,
    amount: totalAmount,
    excludeIncomeId,
  });

  if (allocationType === 'AUTO') {
    if (preview.autoAllocations.length === 0) {
      throw new AppError('No registered partners found for auto allocation', 400);
    }
    return {
      allocationType,
      allocations: preview.autoAllocations.map(({ userId, userName, amount }) => ({
        userId,
        userName,
        amount,
      })),
    };
  }

  // SINGLE allocation: must be 1 valid partner and cannot exceed their pending receivable.
  if (!Array.isArray(rawAllocations) || rawAllocations.length !== 1) {
    throw new AppError('Select exactly one user for single-receiver income', 400);
  }

  const uid = assertValidObjectId(rawAllocations[0]?.userId, 'userId');
  const limit = preview.userLimits.find(
    (u) => u.userId.toString() === uid.toString()
  );

  if (!limit) {
    throw new AppError('Selected user was not found', 404);
  }

  if (Math.round(totalAmount * 100) > Math.round(limit.maxReceivable * 100)) {
    throw new AppError(
      `${limit.userName} can receive at most ₹${limit.maxReceivable} (pending receivable). Use Auto Clear & Split instead.`,
      400
    );
  }

  return {
    allocationType,
    allocations: [
      {
        userId: limit.userId,
        userName: limit.userName,
        amount: totalAmount,
      },
    ],
  };
}

function formatAllocationSummary(allocationType, allocations) {
  if (allocationType === 'PENDING' || !allocations || allocations.length === 0) {
    return 'Pending';
  }
  return allocations.map((a) => `${a.userName}: ₹${a.amount}`).join(', ');
}

/**
 * Shared paginated income query helper for both users and Master Admin.
 */
async function queryPaginatedIncomes(baseFilter, query) {
  const { userId, allocationStatus, startDate, endDate, search } = query;
  const { page, limit, skip } = parsePagination(query);

  const filter = { ...baseFilter };

  if (userId) {
    const validUserId = assertValidObjectId(userId, 'userId');
    filter.$or = [{ addedBy: validUserId }, { 'allocations.userId': validUserId }];
  }

  if (allocationStatus === 'PENDING') {
    filter.allocationType = 'PENDING';
  } else if (allocationStatus === 'ASSIGNED') {
    filter.allocationType = { $ne: 'PENDING' };
  }

  const dateRange = buildDateRangeFilter(startDate, endDate);
  if (dateRange) {
    filter.createdAt = dateRange;
  }

  if (typeof search === 'string' && search.trim()) {
    filter.note = { $regex: escapeRegex(search.trim()), $options: 'i' };
  }

  const [facetResult] = await Income.aggregate([
    { $match: filter },
    {
      $facet: {
        incomes: [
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
              amount: 1,
              note: 1,
              allocationType: 1,
              allocations: 1,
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
              pendingAmount: {
                $sum: {
                  $cond: [{ $eq: ['$allocationType', 'PENDING'] }, '$amount', 0],
                },
              },
            },
          },
        ],
      },
    },
  ]);

  const stats = facetResult?.stats?.[0];
  const totalCount = stats ? stats.totalCount : 0;
  const totalAmount = stats ? Math.round(stats.totalAmount * 100) / 100 : 0;
  const pendingAmount = stats ? Math.round(stats.pendingAmount * 100) / 100 : 0;
  const assignedAmount = Math.round((totalAmount - pendingAmount) * 100) / 100;

  return {
    incomes: facetResult?.incomes || [],
    totalAmount,
    assignedAmount,
    pendingAmount,
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit) || 1,
    },
  };
}

/**
 * GET /api/incomes
 */
const getIncomes = asyncHandler(async (req, res) => {
  const { businessId } = req.query;
  const baseFilter = {};

  if (businessId) {
    const business = await requireBusinessExists(businessId);
    baseFilter.businessId = business._id;
  }

  const result = await queryPaginatedIncomes(baseFilter, req.query);

  res.json({
    success: true,
    ...result,
  });
});

/**
 * POST /api/incomes
 */
const createIncome = asyncHandler(async (req, res) => {
  const business = await requireBusinessExists(req.body.businessId);
  const amount = assertPositiveAmount(req.body.amount);
  const note =
    typeof req.body.note === 'string' && req.body.note.trim()
      ? req.body.note.trim().slice(0, 120)
      : 'Income';
  const incomeDate = parseExpenseDate(req.body.date);

  const { allocationType, allocations } = await resolveAllocations({
    allocationTypeRaw: req.body.allocationType,
    rawAllocations: req.body.allocations,
    totalAmount: amount,
    businessId: business._id,
  });

  const created = await Income.create({
    businessId: business._id,
    amount,
    note,
    addedBy: req.user._id,
    allocationType,
    allocations,
    createdAt: incomeDate,
    updatedAt: new Date(),
  });

  const income = await Income.findById(created._id)
    .populate('businessId', 'name')
    .populate('addedBy', 'name email')
    .lean();

  res.status(201).json({
    success: true,
    message: 'Income saved successfully',
    income,
  });
});

/**
 * PUT /api/incomes/:id
 * Creator can edit all fields; any standard user can assign allocations if currently PENDING.
 */
const updateIncome = asyncHandler(async (req, res) => {
  const id = assertValidObjectId(req.params.id, 'incomeId');
  const existing = await Income.findById(id).lean();

  if (!existing) {
    throw new AppError('Income entry not found', 404);
  }

  const isCreator = existing.addedBy.toString() === req.user._id.toString();
  const isAssigningPending = existing.allocationType === 'PENDING';

  if (!isCreator && !isAssigningPending) {
    throw new AppError('You can only edit income entries that you added', 403);
  }

  const targetBusiness =
    isCreator && req.body.businessId
      ? await requireBusinessExists(req.body.businessId)
      : await Business.findById(existing.businessId).lean();

  const previousBusiness =
    targetBusiness && targetBusiness._id.toString() === existing.businessId.toString()
      ? targetBusiness
      : await Business.findById(existing.businessId).lean();

  const nextAmount =
    isCreator && req.body.amount !== undefined
      ? assertPositiveAmount(req.body.amount)
      : existing.amount;

  const nextNote =
    isCreator && typeof req.body.note === 'string'
      ? req.body.note.trim().slice(0, 120) || 'Income'
      : existing.note;

  const nextDate =
    isCreator &&
    req.body.date !== undefined &&
    req.body.date !== null &&
    req.body.date !== ''
      ? parseExpenseDate(req.body.date)
      : existing.createdAt;

  const fallbackAllocationType =
    existing.allocationType === 'EQUAL' || existing.allocationType === 'CUSTOM'
      ? 'AUTO'
      : existing.allocationType;

  const nextAllocationType =
    req.body.allocationType !== undefined
      ? req.body.allocationType
      : fallbackAllocationType;

  const nextRawAllocations =
    req.body.allocations !== undefined
      ? req.body.allocations
      : existing.allocations;

  const { allocationType, allocations } = await resolveAllocations({
    allocationTypeRaw: nextAllocationType,
    rawAllocations: nextRawAllocations,
    totalAmount: nextAmount,
    businessId: targetBusiness ? targetBusiness._id : existing.businessId,
    excludeIncomeId: id,
  });

  const updated = await Income.findByIdAndUpdate(
    id,
    {
      businessId: targetBusiness ? targetBusiness._id : existing.businessId,
      amount: nextAmount,
      note: nextNote,
      createdAt: nextDate,
      allocationType,
      allocations,
      updatedAt: new Date(),
    },
    { new: true, runValidators: true }
  )
    .populate('businessId', 'name')
    .populate('addedBy', 'name email')
    .lean();

  if (!updated) {
    throw new AppError('Income entry not found', 404);
  }

  const prevAllocText = formatAllocationSummary(
    existing.allocationType,
    existing.allocations
  );
  const nextAllocText = formatAllocationSummary(allocationType, allocations);

  const prevData = {
    businessName: previousBusiness?.name || '',
    note: existing.note,
    amount: existing.amount,
    date: toDateOnlyStr(existing.createdAt),
    allocation: prevAllocText,
  };
  const nextData = {
    businessName: updated.businessId?.name || '',
    note: updated.note,
    amount: updated.amount,
    date: toDateOnlyStr(updated.createdAt),
    allocation: nextAllocText,
  };

  const changes = [];
  if (prevData.amount !== nextData.amount) {
    changes.push(`Amount: ₹${prevData.amount} → ₹${nextData.amount}`);
  }
  if (prevData.allocation !== nextData.allocation) {
    changes.push(`Taken By: ${prevData.allocation} → ${nextData.allocation}`);
  }
  if (prevData.note !== nextData.note) {
    changes.push(`Note: ${prevData.note} → ${nextData.note}`);
  }
  if (prevData.businessName !== nextData.businessName) {
    changes.push(`Business: ${prevData.businessName} → ${nextData.businessName}`);
  }

  await recordAuditLog({
    entityType: 'INCOME',
    entityId: existing._id,
    action: 'EDIT',
    user: req.user,
    businessId: updated.businessId?._id,
    businessName: updated.businessId?.name || '',
    previousData: prevData,
    newData: nextData,
    summary:
      changes.length > 0
        ? changes.join(' | ')
        : `Updated income ${updated.note} (₹${updated.amount})`,
  });

  res.json({
    success: true,
    message: 'Income updated successfully',
    income: updated,
  });
});

/**
 * DELETE /api/incomes/:id
 * Creator-only deletion with audit log.
 */
const deleteIncome = asyncHandler(async (req, res) => {
  const id = assertValidObjectId(req.params.id, 'incomeId');
  const existing = await Income.findById(id).lean();

  if (!existing) {
    throw new AppError('Income entry not found', 404);
  }

  if (existing.addedBy.toString() !== req.user._id.toString()) {
    throw new AppError('You can only delete income entries that you added', 403);
  }

  const business = await Business.findById(existing.businessId).select('name').lean();
  await Income.deleteOne({ _id: id });

  await recordAuditLog({
    entityType: 'INCOME',
    entityId: existing._id,
    action: 'DELETE',
    user: req.user,
    businessId: existing.businessId,
    businessName: business?.name || '',
    previousData: {
      businessName: business?.name || '',
      note: existing.note,
      amount: existing.amount,
      date: toDateOnlyStr(existing.createdAt),
      allocation: formatAllocationSummary(
        existing.allocationType,
        existing.allocations
      ),
    },
    newData: null,
    summary: `Deleted income ${existing.note} (₹${existing.amount}) from ${
      business?.name || 'Business'
    }`,
  });

  res.json({
    success: true,
    message: 'Income deleted successfully',
  });
});

/**
 * POST /api/incomes/preview
 * Returns automatic investment-first + equal profit allocations and max receivable limits.
 */
const previewAllocation = asyncHandler(async (req, res) => {
  const { businessId, amount, excludeIncomeId } = req.body || {};
  const numericAmount = Number(amount);
  const safeAmount =
    Number.isFinite(numericAmount) && numericAmount > 0 ? numericAmount : 0;

  const preview = await previewIncomeAllocation({
    businessId,
    amount: safeAmount,
    excludeIncomeId,
  });

  res.json({
    success: true,
    ...preview,
  });
});

module.exports = {
  getIncomes,
  previewAllocation,
  createIncome,
  updateIncome,
  deleteIncome,
  queryPaginatedIncomes,
};
