const Business = require('../models/Business');
const Expense = require('../models/Expense');
const Income = require('../models/Income');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { assertNonEmptyString, assertValidEmail, assertValidObjectId } = require('../utils/validators');
const { requireBusinessExists } = require('../services/businessAccessService');
const { recordAuditLog } = require('../services/auditService');

/**
 * GET /api/businesses
 * Lists all businesses (visible to all users).
 */
const getBusinesses = asyncHandler(async (_req, res) => {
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
 * POST /api/businesses
 * Creates a new business.
 */
const createBusiness = asyncHandler(async (req, res) => {
  const name = assertNonEmptyString(req.body.name, 'Business name', 100);

  const created = await Business.create({
    name,
    ownerId: req.user._id,
    memberIds: [req.user._id],
  });

  const business = await Business.findById(created._id)
    .populate('ownerId', 'name email')
    .populate('memberIds', 'name email')
    .lean();

  res.status(201).json({
    success: true,
    message: 'Business created successfully',
    business,
  });
});

/**
 * PUT /api/businesses/:id
 * Any registered user can edit any business name. Records audit log.
 */
const updateBusiness = asyncHandler(async (req, res) => {
  const name = assertNonEmptyString(req.body.name, 'Business name', 100);
  const business = await requireBusinessExists(req.params.id);

  const updated = await Business.findByIdAndUpdate(
    business._id,
    { name },
    { new: true, runValidators: true }
  )
    .populate('ownerId', 'name email')
    .populate('memberIds', 'name email')
    .lean();

  if (business.name !== name) {
    await recordAuditLog({
      entityType: 'BUSINESS',
      entityId: business._id,
      action: 'EDIT',
      user: req.user,
      businessId: business._id,
      businessName: name,
      previousData: { name: business.name },
      newData: { name },
      summary: `Renamed business "${business.name}" to "${name}"`,
    });
  }

  res.json({
    success: true,
    message: 'Business updated successfully',
    business: updated,
  });
});

/**
 * DELETE /api/businesses/:id
 * Deletes a business if no expenses are linked. Records audit log.
 */
const deleteBusiness = asyncHandler(async (req, res) => {
  const business = await requireBusinessExists(req.params.id);

  const [linkedExpenses, linkedIncomes] = await Promise.all([
    Expense.countDocuments({ businessId: business._id }),
    Income.countDocuments({ businessId: business._id }),
  ]);

  if (linkedExpenses > 0 || linkedIncomes > 0) {
    const parts = [];
    if (linkedExpenses > 0) parts.push(`${linkedExpenses} expense(s)`);
    if (linkedIncomes > 0) parts.push(`${linkedIncomes} income(s)`);
    throw new AppError(
      `Cannot delete business because it has ${parts.join(' and ')} linked.`,
      400
    );
  }

  await Business.deleteOne({ _id: business._id });

  await recordAuditLog({
    entityType: 'BUSINESS',
    entityId: business._id,
    action: 'DELETE',
    user: req.user,
    businessId: business._id,
    businessName: business.name,
    previousData: { name: business.name },
    newData: null,
    summary: `Deleted business "${business.name}"`,
  });

  res.json({
    success: true,
    message: 'Business deleted successfully',
  });
});

/**
 * POST /api/businesses/:id/members
 * Kept for API compatibility.
 */
const addBusinessMember = asyncHandler(async (req, res) => {
  const business = await requireBusinessExists(req.params.id);

  let targetUser = null;
  if (req.body.email) {
    const email = assertValidEmail(req.body.email);
    targetUser = await User.findOne({ email }).select('_id name email').lean();
  } else if (req.body.userId) {
    const userId = assertValidObjectId(req.body.userId, 'userId');
    targetUser = await User.findById(userId).select('_id name email').lean();
  } else {
    throw new AppError('Member email or userId is required', 400);
  }

  if (!targetUser) {
    throw new AppError('No registered user found with that email/ID', 404);
  }

  const updated = await Business.findByIdAndUpdate(
    business._id,
    { $addToSet: { memberIds: targetUser._id } },
    { new: true }
  )
    .populate('ownerId', 'name email')
    .populate('memberIds', 'name email')
    .lean();

  res.json({
    success: true,
    message: `${targetUser.name} added to business`,
    business: updated,
  });
});

module.exports = {
  getBusinesses,
  createBusiness,
  updateBusiness,
  deleteBusiness,
  addBusinessMember,
};
