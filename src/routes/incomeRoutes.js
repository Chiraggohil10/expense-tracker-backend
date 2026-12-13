const express = require('express');
const {
  getIncomes,
  previewAllocation,
  createIncome,
  updateIncome,
  deleteIncome,
} = require('../controllers/incomeController');
const { protect } = require('../middleware/authMiddleware');
const { requireStandardUser } = require('../middleware/adminMiddleware');

const router = express.Router();

router.use(protect, requireStandardUser);

router.get('/', getIncomes);
router.post('/preview', previewAllocation);
router.post('/', createIncome);
router.put('/:id', updateIncome);
router.delete('/:id', deleteIncome);

module.exports = router;
