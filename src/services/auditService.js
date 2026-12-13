const AuditLog = require('../models/AuditLog');

/**
 * Records an edit or delete audit entry visible to all users.
 */
async function recordAuditLog({
  entityType,
  entityId,
  action,
  user,
  businessId,
  businessName,
  previousData,
  newData = null,
  summary,
}) {
  await AuditLog.create({
    entityType,
    entityId,
    action,
    performedBy: user._id,
    performedByName: user.name,
    businessId: businessId || undefined,
    businessName: businessName || undefined,
    previousData,
    newData,
    summary,
  });
}

module.exports = { recordAuditLog };
