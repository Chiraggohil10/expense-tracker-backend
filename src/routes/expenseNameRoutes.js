const express = require('express');
const {
  getExpenseNames,
  createExpenseName,
  updateExpenseName,
  deleteExpenseName,
} = require('../controllers/expenseNameController');
const { protect } = require('../middleware/authMiddleware');
const { requireStandardUser } = require('../middleware/adminMiddleware');

const router = express.Router();

router.use(protect, requireStandardUser);

router.get('/', getExpenseNames);
router.post('/', createExpenseName);
router.put('/:id', updateExpenseName);
router.delete('/:id', deleteExpenseName);

module.exports = router;
