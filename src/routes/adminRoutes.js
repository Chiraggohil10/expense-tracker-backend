const express = require('express');
const {
  getAllUsers,
  getAllBusinesses,
  getAllExpenses,
  getAllIncomes,
  getAdminReports,
} = require('../controllers/adminController');
const { protect } = require('../middleware/authMiddleware');
const { requireAdmin } = require('../middleware/adminMiddleware');

const router = express.Router();

router.use(protect, requireAdmin);

router.get('/users', getAllUsers);
router.get('/businesses', getAllBusinesses);
router.get('/expenses', getAllExpenses);
router.get('/incomes', getAllIncomes);
router.get('/reports', getAdminReports);

module.exports = router;
