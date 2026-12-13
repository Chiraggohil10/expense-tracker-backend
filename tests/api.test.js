const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');

process.env.JWT_SECRET = 'test_jwt_secret_123456';
process.env.ADMIN_EMAIL = 'admin@gmail.com';
process.env.ADMIN_PASSWORD = 'Admin@123';
process.env.CORS_ORIGIN = '*';

const app = require('../src/app');
const { connectDB } = require('../src/config/db');

describe('Expense Tracker Backend API Integration Tests', () => {
  let mongoServer;
  let chiragToken;
  let chiragId;
  let user2Token;
  let user2Id;
  let adminToken;

  let myBusinessId;
  let tempBusinessId;

  let petrolId;
  let foodId;
  let unusedNameId;

  let chiragExpenseId;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await connectDB(uri);
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('GET /api/health and /api/health/db should return ok', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');

    const dbRes = await request(app).get('/api/health/db');
    assert.equal(dbRes.status, 200);
    assert.equal(dbRes.body.database, 'connected');
  });

  it('should register users and prevent duplicate or admin email registration', async () => {
    const res1 = await request(app).post('/api/auth/register').send({
      name: 'Chirag',
      email: 'chirag@example.com',
      password: 'Password123',
    });
    assert.equal(res1.status, 201);
    assert.equal(res1.body.user.name, 'Chirag');
    assert.equal(res1.body.user.password, undefined);
    chiragId = res1.body.user._id;

    const dup = await request(app).post('/api/auth/register').send({
      name: 'Chirag Dup',
      email: 'chirag@example.com',
      password: 'Password123',
    });
    assert.equal(dup.status, 409);

    const reserved = await request(app).post('/api/auth/register').send({
      name: 'Fake Admin',
      email: 'admin@gmail.com',
      password: 'Password123',
    });
    assert.equal(reserved.status, 400);

    const res2 = await request(app).post('/api/auth/register').send({
      name: 'User 2',
      email: 'user2@example.com',
      password: 'Password123',
    });
    assert.equal(res2.status, 201);
    user2Id = res2.body.user._id;
  });

  it('should log in normal users, list users directory, and Master Admin', async () => {
    const loginChirag = await request(app).post('/api/auth/login').send({
      email: 'chirag@example.com',
      password: 'Password123',
    });
    assert.equal(loginChirag.status, 200);
    chiragToken = loginChirag.body.token;

    const loginUser2 = await request(app).post('/api/auth/login').send({
      email: 'user2@example.com',
      password: 'Password123',
    });
    assert.equal(loginUser2.status, 200);
    user2Token = loginUser2.body.token;

    const dirRes = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(dirRes.status, 200);
    assert.equal(dirRes.body.users.length, 2);

    const badAdmin = await request(app).post('/api/auth/login').send({
      email: 'admin@gmail.com',
      password: 'WrongPassword',
    });
    assert.equal(badAdmin.status, 401);

    const loginAdmin = await request(app).post('/api/auth/login').send({
      email: 'admin@gmail.com',
      password: 'Admin@123',
    });
    assert.equal(loginAdmin.status, 200);
    assert.equal(loginAdmin.body.user.role, 'admin');
    adminToken = loginAdmin.body.token;
  });

  it('should show all businesses to all users and allow any user to edit or delete empty ones', async () => {
    const b1 = await request(app)
      .post('/api/businesses')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({ name: 'My Business' });
    assert.equal(b1.status, 201);
    myBusinessId = b1.body.business._id;

    const b2 = await request(app)
      .post('/api/businesses')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({ name: 'Temp Business' });
    assert.equal(b2.status, 201);
    tempBusinessId = b2.body.business._id;

    // User 2 sees all businesses created by Chirag
    const user2Biz = await request(app)
      .get('/api/businesses')
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(user2Biz.status, 200);
    assert.equal(user2Biz.body.businesses.length, 2);

    // User 2 can edit Chirag's business
    const editRes = await request(app)
      .put(`/api/businesses/${tempBusinessId}`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ name: 'Temp Business Renamed' });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.business.name, 'Temp Business Renamed');

    // Delete empty business succeeds
    const delEmpty = await request(app)
      .delete(`/api/businesses/${tempBusinessId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(delEmpty.status, 200);
  });

  it('should manage common expense names across businesses and prevent duplicates or deleting used ones', async () => {
    const n1 = await request(app)
      .post('/api/expense-names')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({ name: 'Petrol' });
    assert.equal(n1.status, 201);
    petrolId = n1.body.expenseName._id;

    const dup = await request(app)
      .post('/api/expense-names')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ name: 'petrol' });
    assert.equal(dup.status, 409);

    const n2 = await request(app)
      .post('/api/expense-names')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ name: 'Food' });
    assert.equal(n2.status, 201);
    foodId = n2.body.expenseName._id;

    const n3 = await request(app)
      .post('/api/expense-names')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({ name: 'Unused Temp' });
    assert.equal(n3.status, 201);
    unusedNameId = n3.body.expenseName._id;

    const editName = await request(app)
      .put(`/api/expense-names/${unusedNameId}`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ name: 'Unused Edited' });
    assert.equal(editName.status, 200);

    const delUnused = await request(app)
      .delete(`/api/expense-names/${unusedNameId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(delUnused.status, 200);
  });

  it('should enforce creator-only edit/delete on expenses and record audit logs visible to all users', async () => {
    const e1 = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({
        businessId: myBusinessId,
        amount: 500,
        expenseNameId: petrolId,
        date: '2026-12-13',
        addedBy: user2Id,
      });
    assert.equal(e1.status, 201);
    assert.equal(e1.body.expense.addedBy._id, chiragId);
    chiragExpenseId = e1.body.expense._id;

    const e2 = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({
        businessId: myBusinessId,
        amount: 300,
        expenseNameId: foodId,
        date: '2026-12-13',
      });
    assert.equal(e2.status, 201);
    assert.equal(e2.body.expense.addedBy._id, user2Id);

    const e3 = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({
        businessId: myBusinessId,
        amount: 2000,
        expenseNameId: petrolId,
        date: '2026-12-12',
      });
    assert.equal(e3.status, 201);

    // User 2 CANNOT edit or delete Chirag's expense
    const badEdit = await request(app)
      .put(`/api/expenses/${chiragExpenseId}`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ amount: 999 });
    assert.equal(badEdit.status, 403);

    const badDelete = await request(app)
      .delete(`/api/expenses/${chiragExpenseId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(badDelete.status, 403);

    // Chirag edits his own expense (500 -> 600)
    const goodEdit = await request(app)
      .put(`/api/expenses/${chiragExpenseId}`)
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({ amount: 600 });
    assert.equal(goodEdit.status, 200);
    assert.equal(goodEdit.body.expense.amount, 600);

    // Chirag adds & deletes a temporary expense
    const tempExp = await request(app)
      .post('/api/expenses')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({
        businessId: myBusinessId,
        amount: 100,
        expenseNameId: foodId,
        date: '2026-12-11',
      });
    assert.equal(tempExp.status, 201);

    const delExp = await request(app)
      .delete(`/api/expenses/${tempExp.body.expense._id}`)
      .set('Authorization', `Bearer ${chiragToken}`);
    assert.equal(delExp.status, 200);

    // Both Chirag and User 2 can view the Audit History showing who edited & deleted what
    const auditUser2 = await request(app)
      .get('/api/audit-logs?entityType=EXPENSE')
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(auditUser2.status, 200);
    assert.equal(auditUser2.body.logs.length, 2);
    assert.equal(auditUser2.body.logs[0].action, 'DELETE');
    assert.equal(auditUser2.body.logs[0].performedByName, 'Chirag');
    assert.equal(auditUser2.body.logs[1].action, 'EDIT');
    assert.equal(auditUser2.body.logs[1].previousData.amount, 500);
    assert.equal(auditUser2.body.logs[1].newData.amount, 600);
  });

  it('should filter expense history and compute accurate business/user/date reports', async () => {
    const history = await request(app)
      .get(`/api/expenses?businessId=${myBusinessId}&startDate=2026-12-13&endDate=2026-12-13`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(history.status, 200);
    assert.equal(history.body.expenses.length, 2);
    assert.equal(history.body.totalAmount, 900);

    const bizSummary = await request(app)
      .get(`/api/reports/business-summary?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(bizSummary.status, 200);
    assert.equal(bizSummary.body.grandTotal, 2900);
    assert.equal(bizSummary.body.businesses[0].users[0].totalAmount, 2600);
    assert.equal(bizSummary.body.businesses[0].users[1].totalAmount, 300);

    const userSummary = await request(app)
      .get(`/api/reports/user-summary?userId=${chiragId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(userSummary.status, 200);
    assert.equal(userSummary.body.users[0].userTotal, 2600);

    const dateSummary = await request(app)
      .get(`/api/reports/date-summary?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${chiragToken}`);
    assert.equal(dateSummary.status, 200);
    assert.equal(dateSummary.body.dates[0].date, '2026-12-13');
    assert.equal(dateSummary.body.dates[0].totalAmount, 900);

    const bundleRes = await request(app)
      .get(`/api/reports/summary-bundle?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(bundleRes.status, 200);
    assert.equal(bundleRes.body.grandTotal, 2900);
    assert.equal(bundleRes.body.businesses.length, 1);
    assert.equal(bundleRes.body.users.length, 2);
    assert.equal(bundleRes.body.dates.length, 2);

    const pdfRes = await request(app)
      .get(`/api/reports/pdf-data?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.body.totalAmount, 2900);
    assert.equal(pdfRes.body.totalCount, 3);
    assert.equal(pdfRes.body.expenses.length, 3);
  });

  it('should enforce Master Admin access restrictions and return admin reports', async () => {
    const userBlocked = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${chiragToken}`);
    assert.equal(userBlocked.status, 403);

    const adminReports = await request(app)
      .get('/api/admin/reports')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminReports.status, 200);
    assert.equal(adminReports.body.totals.totalUsers, 2);
    assert.equal(adminReports.body.totals.totalBusinesses, 1);
    assert.equal(adminReports.body.totals.grandTotal, 2900);

    const adminDashboard = await request(app)
      .get('/api/reports/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminDashboard.status, 200);
    assert.equal(adminDashboard.body.dashboard.totalBusinesses, 1);
    assert.equal(adminDashboard.body.dashboard.totalExpenses, 3);
    assert.equal(adminDashboard.body.dashboard.totalAmountSpent, 2900);

    const filteredDashboard = await request(app)
      .get(`/api/reports/dashboard?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${chiragToken}`);
    assert.equal(filteredDashboard.status, 200);
    assert.equal(filteredDashboard.body.dashboard.totalBusinesses, 1);
    assert.equal(filteredDashboard.body.dashboard.totalExpenses, 3);
  });

  it('should enforce proportional investment-first recovery, equal profit split, and overdraw protection', async () => {
    // Current expenses in myBusinessId: Chirag = 2600, User 2 = 300 (Total = 2900)
    // 1. Add PENDING income of ₹1,000
    const incPending = await request(app)
      .post('/api/incomes')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({
        businessId: myBusinessId,
        amount: 1000,
        note: 'Online Payment 1',
        date: '2026-12-13',
        allocationType: 'PENDING',
      });
    assert.equal(incPending.status, 201);
    assert.equal(incPending.body.income.allocationType, 'PENDING');
    const pendingId = incPending.body.income._id;

    // Dashboard shows totalIncome = 1000, unassignedIncome = 1000, Chirag pending = 2600
    const dashBefore = await request(app)
      .get(`/api/reports/dashboard?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${chiragToken}`);
    assert.equal(dashBefore.status, 200);
    assert.equal(dashBefore.body.dashboard.totalIncome, 1000);
    assert.equal(dashBefore.body.dashboard.unassignedIncome, 1000);
    assert.equal(dashBefore.body.dashboard.myPendingReceivable, 2600);

    // 2. Reject assigning full ₹1,000 to User 2 (User 2 max receivable is ₹300)
    const blockOverdraw = await request(app)
      .put(`/api/incomes/${pendingId}`)
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({
        allocationType: 'SINGLE',
        allocations: [{ userId: user2Id }],
      });
    assert.equal(blockOverdraw.status, 400);

    // Reject legacy EQUAL / CUSTOM modes
    const blockLegacyMode = await request(app)
      .post('/api/incomes')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({
        businessId: myBusinessId,
        amount: 500,
        allocationType: 'EQUAL',
        allocations: [{ userId: chiragId }, { userId: user2Id }],
      });
    assert.equal(blockLegacyMode.status, 400);

    // 3. Assign the pending ₹1,000 income to Chirag (SINGLE) -> Chirag pending drops 2600 -> 1600
    const assignChirag = await request(app)
      .put(`/api/incomes/${pendingId}`)
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({
        allocationType: 'SINGLE',
        allocations: [{ userId: chiragId }],
      });
    assert.equal(assignChirag.status, 200);
    assert.equal(assignChirag.body.income.allocations[0].amount, 1000);

    const dashAfterSingle = await request(app)
      .get(`/api/reports/dashboard?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${chiragToken}`);
    assert.equal(dashAfterSingle.body.dashboard.myReceivedIncome, 1000);
    assert.equal(dashAfterSingle.body.dashboard.myPendingReceivable, 1600);
    assert.equal(dashAfterSingle.body.dashboard.profit, 0);

    // 4. Add ₹3,000 income with AUTO -> clears remaining investments (Chirag 1600, User 2 300)
    // and splits remaining profit (1100) equally (550 each): Chirag = 2150, User 2 = 850.
    const incAuto = await request(app)
      .post('/api/incomes')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({
        businessId: myBusinessId,
        amount: 3000,
        note: 'Online Payment 2',
        date: '2026-12-13',
        allocationType: 'AUTO',
      });
    assert.equal(incAuto.status, 201);
    assert.equal(incAuto.body.income.allocations.length, 2);
    const chiragAuto = incAuto.body.income.allocations.find(
      (a) => a.userId === chiragId
    );
    const user2Auto = incAuto.body.income.allocations.find(
      (a) => a.userId === user2Id
    );
    assert.equal(chiragAuto.amount, 2150);
    assert.equal(user2Auto.amount, 850);

    const dashProfit = await request(app)
      .get(`/api/reports/dashboard?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${chiragToken}`);
    assert.equal(dashProfit.body.dashboard.totalIncome, 4000);
    assert.equal(dashProfit.body.dashboard.profit, 1100);
    assert.equal(dashProfit.body.dashboard.profitPerUser, 550);
    assert.equal(dashProfit.body.dashboard.myProfitShare, 550);
    assert.equal(dashProfit.body.dashboard.myReceivedIncome, 3150);
    assert.equal(dashProfit.body.dashboard.myPendingReceivable, 0);

    const dashUser2 = await request(app)
      .get(`/api/reports/dashboard?businessId=${myBusinessId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(dashUser2.body.dashboard.myReceivedIncome, 850);
    assert.equal(dashUser2.body.dashboard.myPendingReceivable, 0);

    // 5. Preview endpoint after investments are cleared splits next ₹500 profit equally (250/250)
    const previewRes = await request(app)
      .post('/api/incomes/preview')
      .set('Authorization', `Bearer ${chiragToken}`)
      .send({ businessId: myBusinessId, amount: 500 });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.autoAllocations.length, 2);
    assert.equal(previewRes.body.autoAllocations[0].amount, 250);
    assert.equal(previewRes.body.autoAllocations[1].amount, 250);

    // 6. Verify Audit Log captured INCOME edit & Admin can view /api/admin/incomes
    const incomeAudit = await request(app)
      .get('/api/audit-logs?entityType=INCOME')
      .set('Authorization', `Bearer ${user2Token}`);
    assert.equal(incomeAudit.status, 200);
    assert.equal(incomeAudit.body.logs.length, 1);
    assert.equal(incomeAudit.body.logs[0].action, 'EDIT');

    const adminIncomes = await request(app)
      .get('/api/admin/incomes')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminIncomes.status, 200);
    assert.equal(adminIncomes.body.totalAmount, 4000);
    assert.equal(adminIncomes.body.incomes.length, 2);
  });
});
