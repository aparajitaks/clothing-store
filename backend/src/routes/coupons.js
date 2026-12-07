const express = require('express');
const router = express.Router();
const {
  getOffers,
  validateCoupon,
  listCoupons,
  createCoupon,
  deleteCoupon,
} = require('../controllers/coupons');
const { authenticate } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');

// Public routes for storefront offers & coupon validation
router.get('/offers', getOffers);
router.post('/validate', validateCoupon);

// Admin routes
router.get('/', authenticate, requireAdmin, listCoupons);
router.post('/', authenticate, requireAdmin, createCoupon);
router.delete('/:code', authenticate, requireAdmin, deleteCoupon);

module.exports = router;
