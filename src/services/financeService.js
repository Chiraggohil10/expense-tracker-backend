const Business = require('../models/Business');
const Expense = require('../models/Expense');
const Income = require('../models/Income');
const User = require('../models/User');
const { buildDateRangeFilter } = require('../utils/dateUtils');
const { assertValidObjectId } = require('../utils/validators');
const { requireBusinessExists } = require('./businessAccessService');

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

/**
 * Computes transparent business-wise and user-wise investment, income,
 * profit division, and pending receivable metrics dynamically from Expenses & Incomes.
 */
async function getFinancialOverview({ businessId, startDate, endDate } = {}) {
  const bizFilter = {};
  const entryMatch = {};

  if (businessId) {
    const business = await requireBusinessExists(businessId);
    bizFilter._id = business._id;
    entryMatch.businessId = business._id;
  }

  const dateRange = buildDateRangeFilter(startDate, endDate);
  if (dateRange) {
    entryMatch.createdAt = dateRange;
  }

  const [businesses, users, expenseAgg, incomeAgg, receivedAgg] = await Promise.all([
    Business.find(bizFilter).select('_id name').sort({ createdAt: -1 }).lean(),
    User.find({ role: 'user' }).select('_id name email').sort({ name: 1 }).lean(),
    Expense.aggregate([
      { $match: entryMatch },
      {
        $group: {
          _id: { businessId: '$businessId', userId: '$addedBy' },
          amount: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]),
    Income.aggregate([
      { $match: entryMatch },
      {
        $group: {
          _id: '$businessId',
          totalIncome: { $sum: '$amount' },
          incomeCount: { $sum: 1 },
          pendingIncome: {
            $sum: {
              $cond: [{ $eq: ['$allocationType', 'PENDING'] }, '$amount', 0],
            },
          },
        },
      },
    ]),
    Income.aggregate([
      { $match: entryMatch },
      { $unwind: '$allocations' },
      {
        $group: {
          _id: { businessId: '$businessId', userId: '$allocations.userId' },
          received: { $sum: '$allocations.amount' },
        },
      },
    ]),
  ]);

  const userDirectory = new Map(
    users.map((u) => [u._id.toString(), { userId: u._id, userName: u.name }])
  );

  const expByBizUser = new Map();
  const bizExpTotals = new Map();
  for (const row of expenseAgg) {
    const bId = row._id.businessId.toString();
    const uId = row._id.userId.toString();
    expByBizUser.set(`${bId}:${uId}`, {
      amount: round2(row.amount),
      count: row.count,
    });
    const prev = bizExpTotals.get(bId) || { total: 0, count: 0 };
    bizExpTotals.set(bId, {
      total: round2(prev.total + row.amount),
      count: prev.count + row.count,
    });
  }

  const incByBiz = new Map();
  for (const row of incomeAgg) {
    incByBiz.set(row._id.toString(), {
      totalIncome: round2(row.totalIncome),
      incomeCount: row.incomeCount,
      pendingIncome: round2(row.pendingIncome),
    });
  }

  const recByBizUser = new Map();
  for (const row of receivedAgg) {
    const bId = row._id.businessId.toString();
    const uId = row._id.userId.toString();
    recByBizUser.set(`${bId}:${uId}`, round2(row.received));
  }

  const globalUsersMap = new Map();
  for (const [uId, uInfo] of userDirectory.entries()) {
    globalUsersMap.set(uId, {
      userId: uInfo.userId,
      userName: uInfo.userName,
      invested: 0,
      expenseCount: 0,
      received: 0,
      profitShare: 0,
      totalEntitlement: 0,
      pendingReceivable: 0,
    });
  }

  let grandExpense = 0;
  let grandExpenseCount = 0;
  let grandIncome = 0;
  let grandIncomeCount = 0;
  let grandPendingAssign = 0;
  let grandProfit = 0;

  const participantCount = Math.max(users.length, 1);

  const businessBreakdown = businesses.map((biz) => {
    const bId = biz._id.toString();
    const expInfo = bizExpTotals.get(bId) || { total: 0, count: 0 };
    const incInfo = incByBiz.get(bId) || {
      totalIncome: 0,
      incomeCount: 0,
      pendingIncome: 0,
    };

    const totalExpense = expInfo.total;
    const totalIncome = incInfo.totalIncome;
    const unassignedIncome = incInfo.pendingIncome;
    const assignedIncome = round2(totalIncome - unassignedIncome);
    const profit = Math.max(0, round2(totalIncome - totalExpense));
    const remainingCost = Math.max(0, round2(totalExpense - totalIncome));
    const profitPerUser = profit > 0 ? round2(profit / participantCount) : 0;

    grandExpense = round2(grandExpense + totalExpense);
    grandExpenseCount += expInfo.count;
    grandIncome = round2(grandIncome + totalIncome);
    grandIncomeCount += incInfo.incomeCount;
    grandPendingAssign = round2(grandPendingAssign + unassignedIncome);
    grandProfit = round2(grandProfit + profit);

    const userRows = Array.from(userDirectory.entries()).map(([uId, uInfo]) => {
      const expU = expByBizUser.get(`${bId}:${uId}`) || { amount: 0, count: 0 };
      const received = recByBizUser.get(`${bId}:${uId}`) || 0;
      const profitShare = profitPerUser;
      const totalEntitlement = round2(expU.amount + profitShare);
      const pendingReceivable = round2(totalEntitlement - received);

      const gUser = globalUsersMap.get(uId);
      gUser.invested = round2(gUser.invested + expU.amount);
      gUser.expenseCount += expU.count;
      gUser.received = round2(gUser.received + received);
      gUser.profitShare = round2(gUser.profitShare + profitShare);
      gUser.totalEntitlement = round2(gUser.totalEntitlement + totalEntitlement);
      gUser.pendingReceivable = round2(gUser.pendingReceivable + pendingReceivable);

      return {
        userId: uInfo.userId,
        userName: uInfo.userName,
        invested: expU.amount,
        expenseCount: expU.count,
        received,
        profitShare,
        totalEntitlement,
        pendingReceivable,
      };
    });

    return {
      businessId: biz._id,
      businessName: biz.name,
      totalExpense,
      expenseCount: expInfo.count,
      totalIncome,
      incomeCount: incInfo.incomeCount,
      assignedIncome,
      unassignedIncome,
      profit,
      profitPerUser,
      remainingCost,
      users: userRows,
    };
  });

  const userFinancials = Array.from(globalUsersMap.values()).sort(
    (a, b) => b.invested - a.invested || b.received - a.received
  );

  const grandAssignedIncome = round2(grandIncome - grandPendingAssign);
  const grandPendingAll = round2(
    userFinancials.reduce((sum, u) => sum + u.pendingReceivable, 0)
  );

  return {
    totals: {
      totalBusinesses: businesses.length,
      totalExpense: grandExpense,
      totalExpensesCount: grandExpenseCount,
      totalIncome: grandIncome,
      totalIncomesCount: grandIncomeCount,
      assignedIncome: grandAssignedIncome,
      unassignedIncome: grandPendingAssign,
      profit: grandProfit,
      profitPerUser: grandProfit > 0 ? round2(grandProfit / participantCount) : 0,
      totalPendingReceivable: grandPendingAll,
    },
    userFinancials,
    businessBreakdown,
  };
}

/**
 * Distributes `amount` in exact paise proportionally to `weight`, capped at `cap` per user.
 */
function distributeProportionally(amount, items) {
  const totalPaise = Math.round((Number(amount) || 0) * 100);
  const eligible = items.filter((item) => item.weight > 0 && item.cap > 0);
  if (totalPaise <= 0 || eligible.length === 0) {
    return new Map();
  }

  const totalCapPaise = eligible.reduce((s, item) => s + Math.round(item.cap * 100), 0);
  const targetPaise = Math.min(totalPaise, totalCapPaise);
  const totalWeight = eligible.reduce((s, item) => s + item.weight, 0);

  const rows = eligible.map((item) => {
    const exactPaise = (targetPaise * item.weight) / totalWeight;
    const capPaise = Math.round(item.cap * 100);
    const paise = Math.min(capPaise, Math.floor(exactPaise));
    return {
      userId: item.userId,
      capPaise,
      paise,
      frac: exactPaise - paise,
    };
  });

  let leftover = targetPaise - rows.reduce((s, r) => s + r.paise, 0);
  rows.sort((a, b) => b.frac - a.frac);
  let guard = 0;
  while (leftover > 0 && guard < rows.length * 2) {
    let progressed = false;
    for (const row of rows) {
      if (leftover <= 0) break;
      if (row.paise < row.capPaise) {
        row.paise += 1;
        leftover -= 1;
        progressed = true;
      }
    }
    if (!progressed) break;
    guard += 1;
  }

  const result = new Map();
  for (const row of rows) {
    if (row.paise > 0) {
      result.set(row.userId, row.paise / 100);
    }
  }
  return result;
}

/**
 * Computes automatic investment-first recovery + equal profit split allocations
 * and per-user maximum receivable limits for a single business income entry.
 */
async function previewIncomeAllocation({ businessId, amount = 0, excludeIncomeId } = {}) {
  const business = await requireBusinessExists(businessId);
  const incomeFilter = { businessId: business._id };
  if (excludeIncomeId) {
    incomeFilter._id = { $ne: assertValidObjectId(excludeIncomeId, 'incomeId') };
  }

  const [users, expenseAgg, otherIncomeAgg, otherReceivedAgg] = await Promise.all([
    User.find({ role: 'user' }).select('_id name').sort({ name: 1 }).lean(),
    Expense.aggregate([
      { $match: { businessId: business._id } },
      { $group: { _id: '$addedBy', invested: { $sum: '$amount' } } },
    ]),
    Income.aggregate([
      { $match: incomeFilter },
      { $group: { _id: null, totalIncome: { $sum: '$amount' } } },
    ]),
    Income.aggregate([
      { $match: incomeFilter },
      { $unwind: '$allocations' },
      { $group: { _id: '$allocations.userId', received: { $sum: '$allocations.amount' } } },
    ]),
  ]);

  const investedMap = new Map(
    expenseAgg.map((r) => [r._id.toString(), round2(r.invested)])
  );
  const receivedMap = new Map(
    otherReceivedAgg.map((r) => [r._id.toString(), round2(r.received)])
  );

  const totalExpense = round2(
    expenseAgg.reduce((sum, r) => sum + (Number(r.invested) || 0), 0)
  );
  const existingIncome = round2(otherIncomeAgg[0]?.totalIncome || 0);
  const entryAmount = round2(Math.max(0, Number(amount) || 0));
  const newTotalIncome = round2(existingIncome + entryAmount);
  const newProfit = Math.max(0, round2(newTotalIncome - totalExpense));
  const participantCount = Math.max(users.length, 1);
  const profitPerUser = newProfit > 0 ? round2(newProfit / participantCount) : 0;

  const userLimits = users.map((u) => {
    const uid = u._id.toString();
    const invested = investedMap.get(uid) || 0;
    const alreadyReceived = receivedMap.get(uid) || 0;
    const unrecoveredInvestment = Math.max(0, round2(invested - alreadyReceived));
    const totalEntitlement = round2(invested + profitPerUser);
    const maxReceivable = Math.max(0, round2(totalEntitlement - alreadyReceived));

    return {
      userId: u._id,
      userIdStr: uid,
      userName: u.name,
      invested,
      alreadyReceived,
      unrecoveredInvestment,
      profitShare: profitPerUser,
      totalEntitlement,
      maxReceivable,
    };
  });

  let autoAllocations = [];
  if (entryAmount > 0 && userLimits.length > 0) {
    // Stage 1: Clear remaining unrecovered investments proportionally.
    const totalUnrecoveredInv = round2(
      userLimits.reduce((s, u) => s + u.unrecoveredInvestment, 0)
    );
    const stage1Target = Math.min(entryAmount, totalUnrecoveredInv);
    const stage1Map = distributeProportionally(
      stage1Target,
      userLimits.map((u) => ({
        userId: u.userIdStr,
        weight: u.unrecoveredInvestment,
        cap: u.unrecoveredInvestment,
      }))
    );

    const stage1Used = round2(
      Array.from(stage1Map.values()).reduce((s, v) => s + v, 0)
    );
    const stage2Target = round2(Math.max(0, entryAmount - stage1Used));

    // Stage 2: Split remaining profit equally (each partner capped at fair entitlement minus prior+stage1 received).
    const stage2Map = distributeProportionally(
      stage2Target,
      userLimits.map((u) => {
        const s1 = stage1Map.get(u.userIdStr) || 0;
        const remainingCap = Math.max(0, round2(u.maxReceivable - s1));
        return {
          userId: u.userIdStr,
          weight: remainingCap,
          cap: remainingCap,
        };
      })
    );

    const assignedSoFar = round2(
      stage1Used + Array.from(stage2Map.values()).reduce((s, v) => s + v, 0)
    );
    const residual = round2(Math.max(0, entryAmount - assignedSoFar));
    const residualMap =
      residual > 0
        ? distributeProportionally(
            residual,
            userLimits.map((u) => ({ userId: u.userIdStr, weight: 1, cap: residual }))
          )
        : new Map();

    autoAllocations = userLimits
      .map((u) => {
        const invPart = stage1Map.get(u.userIdStr) || 0;
        const profPart = round2(
          (stage2Map.get(u.userIdStr) || 0) + (residualMap.get(u.userIdStr) || 0)
        );
        const total = round2(invPart + profPart);
        return {
          userId: u.userId,
          userName: u.userName,
          amount: total,
          investmentPart: invPart,
          profitPart: profPart,
        };
      })
      .filter((a) => a.amount > 0);
  }

  return {
    businessId: business._id,
    businessName: business.name,
    amount: entryAmount,
    businessSummary: {
      totalExpense,
      existingIncome,
      newTotalIncome,
      newProfit,
      profitPerUser,
    },
    userLimits: userLimits.map(({ userIdStr, ...rest }) => rest),
    autoAllocations,
  };
}

module.exports = { getFinancialOverview, previewIncomeAllocation };
