const ExpenseName = require('../models/ExpenseName');
const Expense = require('../models/Expense');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const {
  assertNonEmptyString,
  assertValidObjectId,
  escapeRegex,
} = require('../utils/validators');
const { recordAuditLog } = require('../services/auditService');

/**
 * GET /api/expense-names
 * Lists all common expense names (shared across all businesses).
 */
const getExpenseNames = asyncHandler(async (req, res) => {
  const { search } = req.query;
  const filter = {};

  if (typeof search === 'string' && search.trim()) {
    filter.name = { $regex: escapeRegex(search.trim()), $options: 'i' };
  }

  const expenseNames = await ExpenseName.find(filter)
    .sort({ name: 1 })
    .lean();

  res.json({
    success: true,
    expenseNames,
  });
});

/**
 * POST /api/expense-names
 * Adds a common expense name usable across all businesses.
 */
const createExpenseName = asyncHandler(async (req, res) => {
  const name = assertNonEmptyString(req.body.name, 'Expense name', 80);

  const duplicate = await ExpenseName.findOne({
    name: { $regex: new RegExp(`^${escapeRegex(name)}$`, 'i') },
  })
    .select('_id')
    .lean();

  if (duplicate) {
    throw new AppError(`"${name}" already exists`, 409);
  }

  const expenseName = await ExpenseName.create({
    name,
    createdBy: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: 'Expense name created successfully',
    expenseName,
  });
});

/**
 * PUT /api/expense-names/:id
 * Edits an existing common expense name. Records audit log.
 */
const updateExpenseName = asyncHandler(async (req, res) => {
  const id = assertValidObjectId(req.params.id, 'expenseNameId');
  const name = assertNonEmptyString(req.body.name, 'Expense name', 80);

  const existing = await ExpenseName.findById(id).lean();
  if (!existing) {
    throw new AppError('Expense name not found', 404);
  }

  const duplicate = await ExpenseName.findOne({
    _id: { $ne: id },
    name: { $regex: new RegExp(`^${escapeRegex(name)}$`, 'i') },
  })
    .select('_id')
    .lean();

  if (duplicate) {
    throw new AppError(`"${name}" already exists`, 409);
  }

  const updated = await ExpenseName.findByIdAndUpdate(
    id,
    { name },
    { new: true, runValidators: true }
  ).lean();

  if (existing.name !== name) {
    await Expense.updateMany(
      { expenseNameId: updated._id },
      { $set: { expenseName: updated.name } }
    );
    await recordAuditLog({
      entityType: 'EXPENSE_NAME',
      entityId: existing._id,
      action: 'EDIT',
      user: req.user,
      businessName: 'All Businesses',
      previousData: { name: existing.name },
      newData: { name },
      summary: `Renamed expense name "${existing.name}" to "${name}"`,
    });
  }

  res.json({
    success: true,
    message: 'Expense name updated successfully',
    expenseName: updated,
  });
});

/**
 * DELETE /api/expense-names/:id
 * Deletes an expense name only if it is not referenced by any expense. Records audit log.
 */
const deleteExpenseName = asyncHandler(async (req, res) => {
  const id = assertValidObjectId(req.params.id, 'expenseNameId');

  const existing = await ExpenseName.findById(id).lean();
  if (!existing) {
    throw new AppError('Expense name not found', 404);
  }

  const isUsed = await Expense.exists({ expenseNameId: id });
  if (isUsed) {
    throw new AppError(
      'Cannot delete expense name because it is used in existing expenses',
      400
    );
  }

  await ExpenseName.deleteOne({ _id: id });

  await recordAuditLog({
    entityType: 'EXPENSE_NAME',
    entityId: existing._id,
    action: 'DELETE',
    user: req.user,
    businessName: 'All Businesses',
    previousData: { name: existing.name },
    newData: null,
    summary: `Deleted expense name "${existing.name}"`,
  });

  res.json({
    success: true,
    message: 'Expense name deleted successfully',
  });
});

module.exports = {
  getExpenseNames,
  createExpenseName,
  updateExpenseName,
  deleteExpenseName,
};
