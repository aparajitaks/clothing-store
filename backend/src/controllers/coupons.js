const couponService = require('../services/couponService');
const { success, created, badRequest, notFound } = require('../utils/apiResponse');

/**
 * GET /api/coupons/offers
 * Public promotional tiers, Early-Bird Pass details & Gift Card catalog
 */
const getOffers = (req, res, next) => {
  try {
    const subtotal = Number(req.query.subtotal || 0);
    return success(res, couponService.getActiveOffers(subtotal));
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/coupons/validate
 * Validates a coupon code against the provided cart subtotal
 */
const validateCoupon = async (req, res, next) => {
  try {
    const { code, subtotal = 0, garmentSubtotal } = req.body || {};
    if (!code || !String(code).trim()) {
      return badRequest(res, 'Coupon code is required');
    }

    const numericSubtotal = Number(subtotal || 0);
    const numericGarmentSubtotal =
      garmentSubtotal !== undefined && garmentSubtotal !== null
        ? Number(garmentSubtotal)
        : numericSubtotal;
    if (
      Number.isNaN(numericSubtotal) ||
      numericSubtotal < 0 ||
      Number.isNaN(numericGarmentSubtotal) ||
      numericGarmentSubtotal < 0
    ) {
      return badRequest(res, 'Subtotal must be a valid non-negative number');
    }

    const probeResult = await couponService.validateCouponAsync(code, numericSubtotal);
    const promoType = probeResult?.coupon?.discount_type;
    const isPercentPromo = promoType === 'percentage' || promoType === 'tiered';

    if (probeResult.valid && isPercentPromo && numericGarmentSubtotal <= 0) {
      return badRequest(res, 'Percentage discounts apply on apparel items only, not digital E-Gift Cards.');
    }

    const result =
      isPercentPromo && numericGarmentSubtotal < numericSubtotal
        ? await couponService.validateCouponAsync(code, numericGarmentSubtotal)
        : probeResult;
    if (!result.valid) {
      return badRequest(res, result.error);
    }

    const { coupon, discountAmount, effectivePercent, appliedTier, nextTier } = result;
    const rawType = coupon.discount_type || 'percentage';

    return success(
      res,
      {
        code: coupon.code,
        description: coupon.description || '',
        discount_type: rawType === 'fixed' ? 'flat' : rawType,
        discount_value: effectivePercent !== null ? effectivePercent : Number(coupon.discount_value || 0),
        effective_percent: effectivePercent,
        max_discount_amount:
          coupon.max_discount_amount !== null && coupon.max_discount_amount !== undefined
            ? Number(coupon.max_discount_amount)
            : null,
        min_order_amount: Number(coupon.min_order_amount || 0),
        discount_tiers: coupon.discount_tiers || null,
        applied_tier: appliedTier || null,
        next_tier: nextTier || null,
        discount_amount: discountAmount,
        discountAmount,
        metadata: coupon.metadata || {},
      },
      'Coupon applied successfully'
    );
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/coupons (Admin)
 */
const listCoupons = (req, res, next) => {
  try {
    const coupons = couponService.getAllCoupons();
    return success(res, coupons);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/coupons (Admin)
 */
const createCoupon = (req, res, next) => {
  try {
    const {
      code,
      description,
      discount_type = 'percentage',
      discount_value,
      min_order_amount = 0,
      max_discount_amount = null,
      discount_tiers = null,
      usage_limit = null,
      expires_at = null,
    } = req.body || {};

    if (!code || (discount_type !== 'tiered' && (discount_value === undefined || discount_value === null))) {
      return badRequest(res, 'Coupon code and discount_value are required');
    }

    const createdCoupon = couponService.createCoupon({
      code,
      description,
      discount_type,
      discount_value: Number(discount_value || 0),
      min_order_amount: Number(min_order_amount || 0),
      max_discount_amount: max_discount_amount !== null ? Number(max_discount_amount) : null,
      discount_tiers,
      usage_limit: usage_limit !== null ? Number(usage_limit) : null,
      expires_at,
    });

    return created(res, createdCoupon, 'Coupon created successfully');
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/coupons/:code (Admin)
 */
const deleteCoupon = (req, res, next) => {
  try {
    const { code } = req.params;
    const removed = couponService.deleteCoupon(code);
    if (!removed) {
      return notFound(res, 'Coupon not found');
    }
    return success(res, { code: String(code).toUpperCase() }, 'Coupon deleted');
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getOffers,
  validateCoupon,
  listCoupons,
  createCoupon,
  deleteCoupon,
};
