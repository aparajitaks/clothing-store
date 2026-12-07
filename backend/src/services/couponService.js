const crypto = require('crypto');
const supabase = require('../config/db');
const { SEED_COUPONS, SECRET_SANTA_TIERS, GIFT_CARDS } = require('../data/seedData');

// In-memory store initialized with seed coupons (used as fast cache & offline fallback)
let activeCoupons = SEED_COUPONS.map((c) => ({ ...c }));

const EARLY_BIRD_EXPIRY = '2027-02-15T23:59:59Z';
const GIFT_CARD_EXPIRY = '2027-12-31T23:59:59Z';

const normalizeCouponRecord = (raw) => {
  if (!raw) return null;
  return {
    ...raw,
    code: String(raw.code || '').trim().toUpperCase(),
    discount_type: raw.discount_type || 'percentage',
    discount_value: Number(raw.discount_value || 0),
    min_order_amount: Number(raw.min_order_amount || 0),
    max_discount_amount:
      raw.max_discount_amount !== null && raw.max_discount_amount !== undefined
        ? Number(raw.max_discount_amount)
        : null,
    discount_tiers: Array.isArray(raw.discount_tiers) ? raw.discount_tiers : null,
    usage_limit:
      raw.usage_limit !== null && raw.usage_limit !== undefined
        ? Number(raw.usage_limit)
        : null,
    times_used: Number(raw.times_used || 0),
    is_active: raw.is_active !== false,
    metadata: raw.metadata || {},
  };
};

const resolveTierForSubtotal = (tiers, subtotal) => {
  const sorted = [...tiers]
    .map((t) => ({
      minAmount: Number(t.minAmount ?? t.min_amount ?? 0),
      percent: Number(t.percent ?? t.discount_value ?? 0),
      label: t.label || `${t.percent}% off ₹${Number(t.minAmount ?? 0).toLocaleString('en-IN')}+`,
    }))
    .sort((a, b) => a.minAmount - b.minAmount);

  let appliedTier = null;
  for (const tier of sorted) {
    if (subtotal >= tier.minAmount) {
      appliedTier = tier;
    }
  }

  const nextTierRaw = sorted.find((t) => subtotal < t.minAmount) || null;
  const nextTier = nextTierRaw
    ? {
        ...nextTierRaw,
        amountNeeded: Math.round((nextTierRaw.minAmount - subtotal) * 100) / 100,
      }
    : null;

  return { sorted, appliedTier, nextTier };
};

const computeCouponCalculation = (rawCoupon, subtotal = 0) => {
  const coupon = normalizeCouponRecord(rawCoupon);
  const amount = Math.max(0, Number(subtotal || 0));

  if (!coupon) {
    return { valid: false, error: 'Invalid or non-existent coupon code' };
  }
  if (!coupon.is_active) {
    return { valid: false, error: 'This coupon is currently inactive' };
  }
  if (coupon.starts_at && new Date(coupon.starts_at) > new Date()) {
    return { valid: false, error: 'This coupon promotion has not started yet' };
  }
  if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
    return { valid: false, error: 'This coupon has expired' };
  }
  if (coupon.usage_limit !== null && coupon.times_used >= coupon.usage_limit) {
    return { valid: false, error: 'This coupon has reached its maximum usage limit' };
  }

  let discountAmount = 0;
  let effectivePercent = null;
  let appliedTier = null;
  let nextTier = null;

  if (coupon.discount_type === 'tiered') {
    const tiers = coupon.discount_tiers && coupon.discount_tiers.length > 0
      ? coupon.discount_tiers
      : SECRET_SANTA_TIERS;
    const tierInfo = resolveTierForSubtotal(tiers, amount);
    appliedTier = tierInfo.appliedTier;
    nextTier = tierInfo.nextTier;

    const firstTierMin = tierInfo.sorted[0]?.minAmount ?? coupon.min_order_amount ?? 2000;
    if (!appliedTier) {
      return {
        valid: false,
        error: `Minimum order amount of ₹${firstTierMin} is required to unlock Secret Santa discounts`,
        nextTier,
      };
    }

    effectivePercent = appliedTier.percent;
    discountAmount = (amount * effectivePercent) / 100;
    if (coupon.max_discount_amount) {
      discountAmount = Math.min(discountAmount, coupon.max_discount_amount);
    }
  } else {
    if (amount < coupon.min_order_amount) {
      return {
        valid: false,
        error: `Minimum order amount of ₹${coupon.min_order_amount} is required for this coupon`,
      };
    }

    if (coupon.discount_type === 'percentage') {
      effectivePercent = coupon.discount_value;
      discountAmount = (amount * coupon.discount_value) / 100;
      if (coupon.max_discount_amount) {
        discountAmount = Math.min(discountAmount, coupon.max_discount_amount);
      }
    } else if (coupon.discount_type === 'fixed' || coupon.discount_type === 'flat') {
      discountAmount = Math.min(coupon.discount_value, amount);
    }
  }

  discountAmount = Math.round(discountAmount * 100) / 100;

  return {
    valid: true,
    code: coupon.code,
    discountAmount,
    effectivePercent,
    appliedTier,
    nextTier,
    coupon: {
      ...coupon,
      discount_value: effectivePercent !== null ? effectivePercent : coupon.discount_value,
    },
  };
};

const upsertInMemoryCoupon = (couponObj) => {
  const normalized = normalizeCouponRecord(couponObj);
  if (!normalized || !normalized.code) return null;
  const idx = activeCoupons.findIndex((c) => c.code.toUpperCase() === normalized.code);
  if (idx >= 0) {
    activeCoupons[idx] = { ...activeCoupons[idx], ...normalized };
    return activeCoupons[idx];
  }
  activeCoupons.push(normalized);
  return normalized;
};

const persistCouponToSupabase = async (couponObj, ignoreDuplicates = true) => {
  if (!supabase) return;
  try {
    const row = {
      code: couponObj.code,
      description: couponObj.description || null,
      discount_type: couponObj.discount_type,
      discount_value: Number(couponObj.discount_value || 0),
      min_order_amount: Number(couponObj.min_order_amount || 0),
      max_discount_amount: couponObj.max_discount_amount ?? null,
      discount_tiers: couponObj.discount_tiers ?? null,
      starts_at: couponObj.starts_at ?? null,
      metadata: couponObj.metadata || {},
      is_active: couponObj.is_active !== false,
      usage_limit: couponObj.usage_limit ?? null,
      times_used: Number(couponObj.times_used || 0),
      expires_at: couponObj.expires_at ?? null,
    };

    const table = supabase.from('coupons');
    if (!table || typeof table.upsert !== 'function') return;

    const { error } = await table.upsert(row, { onConflict: 'code', ignoreDuplicates });

    if (error) {
      console.warn('Supabase coupon upsert warning:', error.message);
    }
  } catch (err) {
    console.warn('Supabase coupon persist warning:', err.message);
  }
};

const couponService = {
  /**
   * Synchronous validation against in-memory store (fast path & unit test compatible)
   */
  validateCoupon: (code, subtotal = 0) => {
    if (!code || typeof code !== 'string') {
      return { valid: false, error: 'Coupon code is required' };
    }
    const normalizedCode = code.trim().toUpperCase();
    const coupon = activeCoupons.find((c) => c.code.toUpperCase() === normalizedCode);
    return computeCouponCalculation(coupon, subtotal);
  },

  /**
   * Async validation checking Supabase public.coupons first (authoritative for persisted/issued codes),
   * falling back cleanly to in-memory seed store when DB is offline or pre-migration.
   */
  validateCouponAsync: async (code, subtotal = 0) => {
    if (!code || typeof code !== 'string') {
      return { valid: false, error: 'Coupon code is required' };
    }
    const normalizedCode = code.trim().toUpperCase();

    if (supabase) {
      try {
        const query = supabase.from('coupons').select('*').eq('code', normalizedCode);
        if (query && typeof query.single === 'function') {
          const { data, error } = await query.single();
          if (!error && data && data.code && data.discount_type) {
            return computeCouponCalculation(data, subtotal);
          }
        }
      } catch (err) {
        console.warn('Supabase coupon lookup fallback to memory:', err.message);
      }
    }

    const memCoupon = activeCoupons.find((c) => c.code.toUpperCase() === normalizedCode);
    return computeCouponCalculation(memCoupon, subtotal);
  },

  recordUsage: (code) => {
    if (!code) return;
    const normalizedCode = String(code).trim().toUpperCase();
    const idx = activeCoupons.findIndex((c) => c.code.toUpperCase() === normalizedCode);
    if (idx !== -1) {
      activeCoupons[idx].times_used = Number(activeCoupons[idx].times_used || 0) + 1;
    }
  },

  recordUsageAsync: async (code) => {
    if (!code) return;
    const normalizedCode = String(code).trim().toUpperCase();
    couponService.recordUsage(normalizedCode);

    if (supabase) {
      try {
        const query = supabase.from('coupons').select('code, times_used').eq('code', normalizedCode);
        if (query && typeof query.single === 'function') {
          const { data } = await query.single();
          if (data && data.code) {
            await supabase
              .from('coupons')
              .update({
                times_used: Number(data.times_used || 0) + 1,
                updated_at: new Date().toISOString(),
              })
              .eq('code', normalizedCode);
          }
        }
      } catch (err) {
        console.warn('Supabase coupon usage increment warning:', err.message);
      }
    }
  },

  /**
   * Generate a deterministic single-use January Launch Early-Bird Pass for a buyer
   */
  issueEarlyBirdCoupon: async (order) => {
    if (!order || !order.id) return null;
    if (order.early_bird_coupon && order.early_bird_coupon.code) {
      return order.early_bird_coupon;
    }

    const digest = crypto
      .createHash('sha256')
      .update(`janlaunch:${String(order.id)}`)
      .digest('hex')
      .slice(0, 6)
      .toUpperCase();
    const code = `JANEB-${digest}`;

    const couponObj = {
      code,
      description: 'January New Stock Early-Bird Pass — 15% off on ₹1,499+',
      discount_type: 'percentage',
      discount_value: 15,
      min_order_amount: 1499,
      max_discount_amount: 1500,
      is_active: true,
      usage_limit: 1,
      times_used: 0,
      expires_at: EARLY_BIRD_EXPIRY,
      metadata: {
        campaign: 'january_early_bird',
        issued_for_order: order.id,
        user_id: order.user_id || null,
      },
    };

    if (!activeCoupons.some((c) => c.code === code)) {
      upsertInMemoryCoupon(couponObj);
    }
    await persistCouponToSupabase(couponObj, true);

    return {
      code,
      description: couponObj.description,
      discount_type: 'percentage',
      discount_percent: 15,
      min_order_amount: 1499,
      max_discount_amount: 1500,
      expires_at: EARLY_BIRD_EXPIRY,
      valid_for: 'January New Stock Launch',
    };
  },

  /**
   * Generate deterministic single-use fixed-value coupon codes for purchased E-Gift Cards
   */
  issueGiftCardCoupons: async (order) => {
    if (!order || !order.id) return [];
    if (Array.isArray(order.gift_cards) && order.gift_cards.length > 0) {
      return order.gift_cards;
    }

    const items = Array.isArray(order.order_items) ? order.order_items : [];
    const issued = [];

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const isGiftCard =
        Boolean(item.is_gift_card) ||
        String(item.product_id || '').startsWith('gc-') ||
        String(item.product_name || '').toLowerCase().includes('e-gift card');

      if (!isGiftCard) continue;

      const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
      const denomination = Number(item.unit_price || 0);
      if (denomination <= 0) continue;

      for (let q = 0; q < qty; q += 1) {
        const digest = crypto
          .createHash('sha256')
          .update(`${String(order.id)}:gc:${i}:${q}`)
          .digest('hex')
          .slice(0, 8)
          .toUpperCase();
        const code = `SANTAGC-${digest}`;

        const voucherCoupon = {
          code,
          description: `Secret Santa E-Gift Card worth ₹${denomination.toLocaleString('en-IN')}`,
          discount_type: 'fixed',
          discount_value: denomination,
          min_order_amount: 0,
          max_discount_amount: denomination,
          is_active: true,
          usage_limit: 1,
          times_used: 0,
          expires_at: GIFT_CARD_EXPIRY,
          metadata: {
            campaign: 'secret_santa_gift_card',
            denomination,
            issued_for_order: order.id,
          },
        };

        if (!activeCoupons.some((c) => c.code === code)) {
          upsertInMemoryCoupon(voucherCoupon);
        }
        await persistCouponToSupabase(voucherCoupon, true);

        issued.push({
          code,
          amount: denomination,
          name: item.product_name || `Secret Santa E-Gift Card — ₹${denomination}`,
          expires_at: GIFT_CARD_EXPIRY,
        });
      }
    }

    return issued;
  },

  getSecretSantaProgress: (subtotal = 0) => {
    const amount = Math.max(0, Number(subtotal || 0));
    const { sorted, appliedTier, nextTier } = resolveTierForSubtotal(SECRET_SANTA_TIERS, amount);
    const potentialDiscount = appliedTier
      ? Math.round(((amount * appliedTier.percent) / 100) * 100) / 100
      : 0;

    return {
      code: 'SECRETSANTA',
      tiers: sorted,
      appliedTier,
      nextTier,
      potentialDiscount,
    };
  },

  getActiveOffers: (subtotal = 0) => ({
    earlyBirdPromo: {
      code: 'JANLAUNCH15',
      title: 'Early-Bird Pass for January New Stock',
      description: 'Every order placed today automatically receives a unique personal 15% Early-Bird Pass for our January launch.',
      discountPercent: 15,
      minOrderAmount: 1499,
      maxDiscountAmount: 1500,
      expiresAt: EARLY_BIRD_EXPIRY,
    },
    secretSanta: couponService.getSecretSantaProgress(subtotal),
    giftCards: GIFT_CARDS,
  }),

  getAllCoupons: () => activeCoupons,

  createCoupon: (couponData) => {
    const newCoupon = normalizeCouponRecord({
      ...couponData,
      is_active: true,
      times_used: 0,
    });
    upsertInMemoryCoupon(newCoupon);
    persistCouponToSupabase(newCoupon, false).catch(() => {});
    return newCoupon;
  },

  deleteCoupon: (code) => {
    const normalizedCode = String(code || '').trim().toUpperCase();
    const initialLen = activeCoupons.length;
    activeCoupons = activeCoupons.filter((c) => c.code.toUpperCase() !== normalizedCode);
    if (supabase) {
      supabase
        .from('coupons')
        .delete()
        .eq('code', normalizedCode)
        .then(() => {})
        .catch(() => {});
    }
    return activeCoupons.length < initialLen;
  },
};

module.exports = couponService;
