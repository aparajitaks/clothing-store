/**
 * Centralized currency formatter for TEYA COLLECTIONS
 * Primary: INR (₹) with Indian number formatting
 * Architecture supports future multi-currency expansion
 */

const CURRENCY_CONFIG = {
  INR: { symbol: '₹', locale: 'en-IN', name: 'Indian Rupee' },
  USD: { symbol: '$', locale: 'en-US', name: 'US Dollar' },
  GBP: { symbol: '£', locale: 'en-GB', name: 'British Pound' },
  EUR: { symbol: '€', locale: 'de-DE', name: 'Euro' },
};

/**
 * Format a number as currency
 * @param {number} amount
 * @param {string} currency - 'INR' | 'USD' | 'GBP' | 'EUR'
 * @param {boolean} compact - Use compact notation (e.g., ₹4.9K)
 */
export const formatCurrency = (amount, currency = 'INR', compact = false) => {
  const config = CURRENCY_CONFIG[currency] || CURRENCY_CONFIG.INR;
  const numAmount = Number(amount);

  if (isNaN(numAmount)) return `${config.symbol}0`;

  if (compact && numAmount >= 100000) {
    return `${config.symbol}${(numAmount / 100000).toFixed(1)}L`;
  }

  return new Intl.NumberFormat(config.locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: numAmount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(numAmount);
};

/**
 * Calculate discount percentage between original and sale price
 */
export const calcDiscountPercent = (originalPrice, salePrice) => {
  const orig = Number(originalPrice);
  const sale = Number(salePrice);
  if (!orig || !sale || sale >= orig) return 0;
  return Math.round(((orig - sale) / orig) * 100);
};

export const SECRET_SANTA_TIERS = [
  { minAmount: 2000, percent: 10, label: '10% off ₹2,000+' },
  { minAmount: 4000, percent: 15, label: '15% off ₹4,000+' },
  { minAmount: 6000, percent: 20, label: '20% off ₹6,000+' },
];

export const isGiftCardItem = (item) =>
  Boolean(
    item?.is_gift_card ||
    item?.isGiftCard ||
    String(item?.id || '').startsWith('gc-') ||
    String(item?.product_id || '').startsWith('gc-') ||
    String(item?.name || item?.product_name || '').toLowerCase().includes('e-gift card')
  );

export const splitCartSubtotals = (items = []) => {
  let subtotal = 0;
  let garmentSubtotal = 0;
  let giftCardSubtotal = 0;

  for (const item of items) {
    const qty = Number(item.quantity || 1);
    const price = Number(item.price || item.unit_price || 0);
    const line = price * qty;
    subtotal += line;
    if (isGiftCardItem(item)) {
      giftCardSubtotal += line;
    } else {
      garmentSubtotal += line;
    }
  }

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    garmentSubtotal: Math.round(garmentSubtotal * 100) / 100,
    giftCardSubtotal: Math.round(giftCardSubtotal * 100) / 100,
    isDigitalOnly: items.length > 0 && garmentSubtotal === 0 && giftCardSubtotal > 0,
    hasGiftCards: giftCardSubtotal > 0,
  };
};

export const getSecretSantaTierStatus = (garmentSubtotal = 0) => {
  const amount = Math.max(0, Number(garmentSubtotal || 0));
  let appliedTier = null;
  for (const tier of SECRET_SANTA_TIERS) {
    if (amount >= tier.minAmount) {
      appliedTier = tier;
    }
  }
  const nextTier = SECRET_SANTA_TIERS.find((t) => amount < t.minAmount) || null;
  const amountNeeded = nextTier ? Math.max(0, Math.round(nextTier.minAmount - amount)) : 0;
  const maxThreshold = SECRET_SANTA_TIERS[SECRET_SANTA_TIERS.length - 1].minAmount;
  const progressPercent = Math.min(100, Math.round((amount / maxThreshold) * 100));
  const potentialDiscount = appliedTier
    ? Math.round(((amount * appliedTier.percent) / 100) * 100) / 100
    : 0;

  return {
    tiers: SECRET_SANTA_TIERS,
    appliedTier,
    nextTier,
    percent: appliedTier?.percent || 0,
    amountNeeded,
    progressPercent,
    potentialDiscount,
  };
};

export const buildSecretSantaAutoCoupon = () => ({
  code: 'SECRETSANTA',
  description: 'Secret Santa Spend More, Save More: ₹2,000 → 10% off, ₹4,000 → 15% off, ₹6,000 → 20% off',
  discount_type: 'tiered',
  discount_value: 10,
  min_order_amount: 2000,
  max_discount_amount: null,
  discount_tiers: SECRET_SANTA_TIERS,
  isAutoApplied: true,
});

export const getCouponDisplayPercent = (appliedCoupon, garmentSubtotal = 0) => {
  if (!appliedCoupon) return null;
  if (appliedCoupon.discount_type === 'tiered') {
    const tiers = appliedCoupon.discount_tiers || SECRET_SANTA_TIERS;
    let pct = 0;
    for (const t of tiers) {
      if (garmentSubtotal >= Number(t.minAmount ?? t.min_amount ?? 0)) {
        pct = Number(t.percent ?? t.discount_value ?? 0);
      }
    }
    return pct || Number(appliedCoupon.discount_value || 0);
  }
  if (appliedCoupon.discount_type === 'percentage') {
    return Number(appliedCoupon.discount_value || 0);
  }
  return null;
};

/**
 * Compute capped coupon discount matching backend couponService calculation.
 * Percentage & tiered promos apply against garmentSubtotal (excluding digital E-Gift Cards);
 * flat/fixed gift card vouchers apply against total cart subtotal.
 */
export const calculateCouponDiscount = (appliedCoupon, subtotal, garmentSubtotal = subtotal) => {
  if (!appliedCoupon || subtotal <= 0) return 0;

  if (appliedCoupon.discount_type === 'flat' || appliedCoupon.discount_type === 'fixed') {
    const minReq = Number(appliedCoupon.min_order_amount || 0);
    if (subtotal < minReq) return 0;
    return Math.round(Math.min(Number(appliedCoupon.discount_value || 0), subtotal) * 100) / 100;
  }

  const promoBase = Math.max(0, Number(garmentSubtotal || 0));
  if (promoBase <= 0) return 0;

  if (appliedCoupon.discount_type === 'tiered') {
    const tiers = appliedCoupon.discount_tiers || SECRET_SANTA_TIERS;
    let pct = 0;
    for (const tier of tiers) {
      if (promoBase >= Number(tier.minAmount ?? tier.min_amount ?? 0)) {
        pct = Number(tier.percent ?? tier.discount_value ?? 0);
      }
    }
    if (!pct) return 0;
    const raw = (promoBase * pct) / 100;
    const capped = appliedCoupon.max_discount_amount
      ? Math.min(raw, Number(appliedCoupon.max_discount_amount))
      : raw;
    return Math.round(capped * 100) / 100;
  }

  const minReq = Number(appliedCoupon.min_order_amount || 0);
  if (promoBase < minReq) return 0;

  const raw = (promoBase * Number(appliedCoupon.discount_value || 0)) / 100;
  const capped = appliedCoupon.max_discount_amount
    ? Math.min(raw, Number(appliedCoupon.max_discount_amount))
    : raw;
  return Math.round(capped * 100) / 100;
};

export default formatCurrency;
