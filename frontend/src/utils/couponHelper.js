import api from '../lib/axios';
import {
  buildSecretSantaAutoCoupon,
  calculateCouponDiscount,
  splitCartSubtotals,
} from './currency';

/**
 * Shared cart/checkout helper to validate and normalize a promo/voucher code against backend API
 */
export async function validateAndBuildCoupon(rawCode, items = []) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    throw new Error('Please enter a coupon code');
  }

  const { subtotal, garmentSubtotal } = splitCartSubtotals(items);
  const res = await api.post('/coupons/validate', {
    code,
    subtotal,
    garmentSubtotal,
  });

  const data = res.data?.data || res.data;
  const couponObj = {
    code: data.code || code,
    discount_type: data.discount_type,
    discount_value: data.discount_value,
    max_discount_amount: data.max_discount_amount || null,
    min_order_amount: Number(data.min_order_amount || 0),
    discount_tiers: data.discount_tiers || null,
    applied_tier: data.applied_tier || null,
    next_tier: data.next_tier || null,
    description: data.description || '',
    discountAmount: Number(data.discount_amount ?? data.discountAmount ?? 0),
    isAutoApplied: false,
  };

  return couponObj;
}

/**
 * Compute uniform Cart / Checkout / CartDrawer pricing totals
 */
export function computeCartPricing(items = [], appliedCoupon = null, storeSettings = {}) {
  const threshold = Number(storeSettings.free_shipping_threshold ?? 999);
  const baseShippingFee = Number(storeSettings.default_shipping_fee ?? 149);

  const { subtotal, garmentSubtotal, giftCardSubtotal, isDigitalOnly, hasGiftCards } =
    splitCartSubtotals(items);

  const discountAmount = calculateCouponDiscount(appliedCoupon, subtotal, garmentSubtotal);
  const netSubtotal = Math.max(0, subtotal - discountAmount);

  const shipping =
    subtotal === 0 || isDigitalOnly || netSubtotal >= threshold
      ? 0
      : baseShippingFee;

  // Tax rate applies to apparel portion (5% <= ₹1000, 12% > ₹1000)
  const netGarmentAmount = Math.max(0, garmentSubtotal - (appliedCoupon?.discount_type === 'flat' || appliedCoupon?.discount_type === 'fixed' ? 0 : discountAmount));
  const gstRate = netGarmentAmount <= 1000 ? 0.05 : 0.12;
  const gstInclusive = garmentSubtotal > 0
    ? Math.round(netGarmentAmount - netGarmentAmount / (1 + gstRate))
    : 0;

  const total = Math.round(Math.max(0, netSubtotal + shipping) * 100) / 100;

  return {
    subtotal,
    garmentSubtotal,
    giftCardSubtotal,
    isDigitalOnly,
    hasGiftCards,
    discountAmount,
    netSubtotal,
    shipping,
    gstRate,
    gstInclusive,
    total,
    freeShippingThreshold: threshold,
    remainingForFreeShipping: isDigitalOnly ? 0 : Math.max(0, threshold - netSubtotal),
  };
}

export { buildSecretSantaAutoCoupon };
