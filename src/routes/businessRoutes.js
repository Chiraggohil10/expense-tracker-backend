const express = require('express');
const {
  getBusinesses,
  createBusiness,
  updateBusiness,
  deleteBusiness,
  addBusinessMember,
} = require('../controllers/businessController');
const { protect } = require('../middleware/authMiddleware');
const { requireStandardUser } = require('../middleware/adminMiddleware');

const router = express.Router();

router.use(protect, requireStandardUser);

router.get('/', getBusinesses);
router.post('/', createBusiness);
router.put('/:id', updateBusiness);
router.delete('/:id', deleteBusiness);
router.post('/:id/members', addBusinessMember);

module.exports = router;
