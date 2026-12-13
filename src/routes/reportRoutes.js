const express = require('express');
const {
  getDashboard,
  getBusinessSummary,
  getUserSummary,
  getDateSummary,
  getSummaryBundle,
  getPdfData,
} = require('../controllers/reportController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.get('/dashboard', getDashboard);
router.get('/business-summary', getBusinessSummary);
router.get('/user-summary', getUserSummary);
router.get('/date-summary', getDateSummary);
router.get('/summary-bundle', getSummaryBundle);
router.get('/pdf-data', getPdfData);

module.exports = router;
