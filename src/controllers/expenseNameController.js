const ExpenseName = require('../models/ExpenseName');
const Expense = require('../models/Expense');
const Business = require('../models/Business');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const {
  assertNonEmptyString,
  assertValidObjectId,
  escapeRegex,
} = require('../utils/validators');
const { requireBusinessExists } = require('../services/businessAccessService');
const { recordAuditLog } = require('../services/auditService');

/**
 * GET /api/expense-names
 * Lists expense names for a specific business or all businesses.
 */
const getExpenseNames = asyncHandler(async (req, res) => {
  const { businessId, search } = req.query;
  const filter = {};

  if (businessId) {
    const business = await requireBusinessExists(businessId);
    filter.businessId = business._id;
  }

  if (search && search.trim()) {
    filter.name = { $regex: escapeRegex(search.trim()), $options: 'i' };
  }

  const expenseNames = await ExpenseName.find(filter)
    .populate('businessId', 'name')
    .sort({ name: 1 })
    .lean();

  res.json({
    success: true,
    expenseNames,
  });
});

/**
 * POST /api/expense-names
 * Adds a new expense name to a business.
 */
const createExpenseName = asyncHandler(async (req, res) => {
  const name = assertNonEmptyString(req.body.name, 'Expense name', 80);
  const business = await requireBusinessExists(req.body.businessId);

  const duplicate = await ExpenseName.findOne({
    businessId: business._id,
    name: { $regex: new RegExp(`^${escapeRegex(name)}$`, 'i') },
  })
    .select('_id')
    .lean();

  if (duplicate) {
    throw new AppError(`"${name}" already exists for this business`, 409);
  }

  const created = await ExpenseName.create({
    name,
    businessId: business._id,
    createdBy: req.user._id,
  });

  const expenseName = await ExpenseName.findById(created._id)
    .populate('businessId', 'name')
    .lean();

  res.status(201).json({
    success: true,
    message: 'Expense name created successfully',
    expenseName,
  });
});

/**
 * PUT /api/expense-names/:id
 * Edits an existing expense name. Records audit log.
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
    businessId: existing.businessId,
    name: { $regex: new RegExp(`^${escapeRegex(name)}$`, 'i') },
  })
    .select('_id')
    .lean();

  if (duplicate) {
    throw new AppError(`"${name}" already exists for this business`, 409);
  }

  const updated = await ExpenseName.findByIdAndUpdate(
    id,
    { name },
    { new: true, runValidators: true }
  )
    .populate('businessId', 'name')
    .lean();

  if (existing.name !== name) {
    const business = await Business.findById(existing.businessId).select('name').lean();
    await recordAuditLog({
      entityType: 'EXPENSE_NAME',
      entityId: existing._id,
      action: 'EDIT',
      user: req.user,
      businessId: existing.businessId,
      businessName: business?.name || '',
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

  const business = await Business.findById(existing.businessId).select('name').lean();
  await ExpenseName.deleteOne({ _id: id });

  await recordAuditLog({
    entityType: 'EXPENSE_NAME',
    entityId: existing._id,
    action: 'DELETE',
    user: req.user,
    businessId: existing.businessId,
    businessName: business?.name || '',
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
