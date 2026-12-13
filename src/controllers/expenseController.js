const Expense = require('../models/Expense');
const ExpenseName = require('../models/ExpenseName');
const Business = require('../models/Business');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parseExpenseDate } = require('../utils/dateUtils');
const { assertPositiveAmount, assertValidObjectId } = require('../utils/validators');
const { requireBusinessExists } = require('../services/businessAccessService');
const { queryPaginatedExpenses } = require('../services/expenseQueryService');
const { recordAuditLog } = require('../services/auditService');

function toDateOnlyStr(date) {
  if (!date) return '';
  return new Date(date).toISOString().slice(0, 10);
}

/**
 * GET /api/expenses
 * Paginated expense history across all businesses with filters.
 */
const getExpenses = asyncHandler(async (req, res) => {
  const { businessId } = req.query;
  const baseFilter = {};

  if (businessId) {
    const business = await requireBusinessExists(businessId);
    baseFilter.businessId = business._id;
  }

  const result = await queryPaginatedExpenses(baseFilter, req.query);

  res.json({
    success: true,
    ...result,
  });
});

/**
 * POST /api/expenses
 * Creates an expense. Automatically captures addedBy from authenticated user.
 */
const createExpense = asyncHandler(async (req, res) => {
  const business = await requireBusinessExists(req.body.businessId);
  const amount = assertPositiveAmount(req.body.amount);
  const expenseNameId = assertValidObjectId(req.body.expenseNameId, 'expenseNameId');
  const expenseDate = parseExpenseDate(req.body.date);

  const expenseNameDoc = await ExpenseName.findOne({
    _id: expenseNameId,
    businessId: business._id,
  }).lean();

  if (!expenseNameDoc) {
    throw new AppError('Expense name not found for the selected business', 404);
  }

  const created = await Expense.create({
    businessId: business._id,
    amount,
    expenseNameId: expenseNameDoc._id,
    expenseName: expenseNameDoc.name,
    addedBy: req.user._id,
    createdAt: expenseDate,
    updatedAt: new Date(),
  });

  const expense = await Expense.findById(created._id)
    .populate('businessId', 'name')
    .populate('addedBy', 'name email')
    .lean();

  res.status(201).json({
    success: true,
    message: 'Expense saved successfully',
    expense,
  });
});

/**
 * PUT /api/expenses/:id
 * Edits an expense. Only the creator (addedBy) can edit. Records audit log.
 */
const updateExpense = asyncHandler(async (req, res) => {
  const id = assertValidObjectId(req.params.id, 'expenseId');
  const existing = await Expense.findById(id).lean();

  if (!existing) {
    throw new AppError('Expense not found', 404);
  }

  if (existing.addedBy.toString() !== req.user._id.toString()) {
    throw new AppError('You can only edit expenses that you added', 403);
  }

  const targetBusiness = req.body.businessId
    ? await requireBusinessExists(req.body.businessId)
    : await Business.findById(existing.businessId).lean();

  const previousBusiness =
    targetBusiness && targetBusiness._id.toString() === existing.businessId.toString()
      ? targetBusiness
      : await Business.findById(existing.businessId).lean();

  const updateFields = {
    businessId: targetBusiness ? targetBusiness._id : existing.businessId,
    updatedAt: new Date(),
  };

  if (req.body.amount !== undefined) {
    updateFields.amount = assertPositiveAmount(req.body.amount);
  }

  if (req.body.date !== undefined) {
    updateFields.createdAt = parseExpenseDate(req.body.date);
  }

  if (req.body.expenseNameId) {
    const targetExpenseNameId = assertValidObjectId(req.body.expenseNameId, 'expenseNameId');
    const expenseNameDoc = await ExpenseName.findOne({
      _id: targetExpenseNameId,
      businessId: updateFields.businessId,
    }).lean();

    if (expenseNameDoc) {
      updateFields.expenseNameId = expenseNameDoc._id;
      updateFields.expenseName = expenseNameDoc.name;
    } else {
      throw new AppError('Expense name not found for the selected business', 404);
    }
  }

  const updated = await Expense.findByIdAndUpdate(id, updateFields, {
    new: true,
  })
    .populate('businessId', 'name')
    .populate('addedBy', 'name email')
    .lean();

  const prevData = {
    businessName: previousBusiness?.name || '',
    expenseName: existing.expenseName,
    amount: existing.amount,
    date: toDateOnlyStr(existing.createdAt),
  };

  const nextData = {
    businessName: updated.businessId?.name || '',
    expenseName: updated.expenseName,
    amount: updated.amount,
    date: toDateOnlyStr(updated.createdAt),
  };

  const changes = [];
  if (prevData.businessName !== nextData.businessName) {
    changes.push(`Business: ${prevData.businessName} → ${nextData.businessName}`);
  }
  if (prevData.expenseName !== nextData.expenseName) {
    changes.push(`Name: ${prevData.expenseName} → ${nextData.expenseName}`);
  }
  if (prevData.amount !== nextData.amount) {
    changes.push(`Amount: ₹${prevData.amount} → ₹${nextData.amount}`);
  }
  if (prevData.date !== nextData.date) {
    changes.push(`Date: ${prevData.date} → ${nextData.date}`);
  }

  await recordAuditLog({
    entityType: 'EXPENSE',
    entityId: existing._id,
    action: 'EDIT',
    user: req.user,
    businessId: updated.businessId?._id,
    businessName: updated.businessId?.name || '',
    previousData: prevData,
    newData: nextData,
    summary: changes.length > 0 ? changes.join(' | ') : `Updated ${updated.expenseName} (₹${updated.amount})`,
  });

  res.json({
    success: true,
    message: 'Expense updated successfully',
    expense: updated,
  });
});

/**
 * DELETE /api/expenses/:id
 * Deletes an expense. Only the creator (addedBy) can delete. Records audit log.
 */
const deleteExpense = asyncHandler(async (req, res) => {
  const id = assertValidObjectId(req.params.id, 'expenseId');
  const existing = await Expense.findById(id).lean();

  if (!existing) {
    throw new AppError('Expense not found', 404);
  }

  if (existing.addedBy.toString() !== req.user._id.toString()) {
    throw new AppError('You can only delete expenses that you added', 403);
  }

  const business = await Business.findById(existing.businessId).select('name').lean();
  await Expense.deleteOne({ _id: id });

  await recordAuditLog({
    entityType: 'EXPENSE',
    entityId: existing._id,
    action: 'DELETE',
    user: req.user,
    businessId: existing.businessId,
    businessName: business?.name || '',
    previousData: {
      businessName: business?.name || '',
      expenseName: existing.expenseName,
      amount: existing.amount,
      date: toDateOnlyStr(existing.createdAt),
    },
    newData: null,
    summary: `Deleted ${existing.expenseName} (₹${existing.amount}) from ${business?.name || 'Business'}`,
  });

  res.json({
    success: true,
    message: 'Expense deleted successfully',
  });
});

module.exports = {
  getExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
};
