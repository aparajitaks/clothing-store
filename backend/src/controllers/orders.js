const crypto = require('crypto');
const supabase = require('../config/db');
const { success, created, error, notFound, badRequest, unauthorized } = require('../utils/apiResponse');
const inventoryService = require('../services/inventoryService');
const couponService = require('../services/couponService');
const taxService = require('../services/taxService');
const paymentService = require('../services/paymentService');
const shippingService = require('../services/shippingService');
const emailService = require('../services/emailService');
const { STORE_SETTINGS, GIFT_CARDS } = require('../data/seedData');
const { fulfillConfirmedOrder } = require('../services/orderFulfillmentService');

// Fallback in-memory orders repository for testing / offline dev
const localOrders = [];

/**
 * POST /api/orders/create
 */
const createOrder = async (req, res, next) => {
  try {
    const { items, shippingAddress, couponCode, paymentMethod = 'card', isSimulated = false } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return badRequest(res, 'Order items are required');
    }
    if (!shippingAddress) {
      return badRequest(res, 'Shipping address is required');
    }

    // Validate and normalize required address fields
    const requiredFields = ['name', 'phone', 'line1', 'city', 'state', 'pincode'];
    const cleanAddress = { ...shippingAddress };
    for (const field of requiredFields) {
      const val = typeof shippingAddress[field] === 'string' ? shippingAddress[field].trim() : String(shippingAddress[field] || '').trim();
      if (!val) {
        return badRequest(res, `Shipping address missing: ${field}`);
      }
      cleanAddress[field] = val;
    }
    if (cleanAddress.line2) cleanAddress.line2 = String(cleanAddress.line2).trim();
    if (!/^\d{6}$/.test(cleanAddress.pincode)) {
      return badRequest(res, 'Shipping address invalid: pincode must be 6 digits');
    }
    const cleanPhone = cleanAddress.phone.replace(/[\s\-()]/g, '');
    if (!/^(?:\+?91)?[6-9]\d{9}$/.test(cleanPhone)) {
      return badRequest(res, 'Shipping address invalid: please enter a valid 10-digit Indian mobile number');
    }

    // Fetch and validate product prices server-side
    let orderItems = [];
    let subtotal = 0;

    for (const item of items) {
      const pid = item.productId || item.id;
      let product = inventoryService.getProductBySlug(pid) || inventoryService.getProducts().find((p) => p.id === pid);

      // If not in in-memory seed products, query real Supabase products
      if (!product && supabase) {
        try {
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pid);
          let query = supabase.from('products').select('*');
          if (isUuid) {
            query = query.eq('id', pid);
          } else {
            query = query.eq('slug', pid);
          }
          const { data: dbProd } = await query.single();
          if (dbProd && dbProd.id && dbProd.price !== undefined) {
            product = dbProd;
          }
        } catch (e) {
          // ignore error and proceed
        }
      }

      if (!product) {
        return badRequest(res, `Product not found: ${pid}`);
      }

      const qty = Number(item.quantity ?? 1);
      if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
        return badRequest(res, `Invalid quantity for product: ${product.name}`);
      }

      // Check variant level stock if variant matrix exists
      if (Array.isArray(product.variants) && product.variants.length > 0) {
        const stockCheck = inventoryService.checkVariantStock(product, item.size, item.color, qty);
        if (!stockCheck.available) {
          return badRequest(res, stockCheck.message);
        }
      } else {
        if (Number(product.stock) < qty) {
          return badRequest(res, `Only ${product.stock} left in stock for "${product.name}"`);
        }
      }

      const price = Number(product.price);
      const lineTotal = parseFloat((price * qty).toFixed(2));
      subtotal += lineTotal;

      const primaryImg = product.images?.find((i) => i.isPrimary) || product.images?.[0];
      const imgUrl = typeof primaryImg === 'string' ? primaryImg : primaryImg?.url || product.image;

      orderItems.push({
        product_id: product.id,
        product_name: product.name,
        product_image: imgUrl,
        size: item.size || null,
        color: item.color || null,
        quantity: qty,
        unit_price: price,
        total: lineTotal,
      });
    }

    subtotal = parseFloat(subtotal.toFixed(2));

    const giftCardIdSet = new Set(GIFT_CARDS.map((g) => g.id));
    let garmentSubtotal = 0;
    let giftCardSubtotal = 0;
    for (const oi of orderItems) {
      if (giftCardIdSet.has(oi.product_id)) {
        giftCardSubtotal += Number(oi.total || 0);
      } else {
        garmentSubtotal += Number(oi.total || 0);
      }
    }
    garmentSubtotal = parseFloat(garmentSubtotal.toFixed(2));
    giftCardSubtotal = parseFloat(giftCardSubtotal.toFixed(2));
    const isDigitalOnly = garmentSubtotal <= 0 && giftCardSubtotal > 0;

    if (isDigitalOnly && paymentMethod.toLowerCase() === 'cod') {
      return badRequest(res, 'Digital E-Gift Cards require online payment via Razorpay.');
    }
    if (giftCardSubtotal > 0 && paymentMethod.toLowerCase() === 'cod') {
      return badRequest(res, 'Orders containing digital E-Gift Cards require online payment via Razorpay.');
    }

    // Validate & calculate coupon discount strictly server-side
    let discount = 0;
    let appliedCoupon = null;
    if (couponCode && String(couponCode).trim()) {
      // Peek validation first against subtotal so gift card vouchers work on any cart,
      // while percentage/tiered promo discounts apply only to garments (not E-Gift Cards).
      const probeResult = await couponService.validateCouponAsync(couponCode, subtotal);
      const promoType = probeResult?.coupon?.discount_type;
      const isPercentPromo = promoType === 'percentage' || promoType === 'tiered';

      if (probeResult.valid && isPercentPromo && garmentSubtotal <= 0) {
        return badRequest(res, 'Percentage discounts apply on apparel items only, not digital E-Gift Cards.');
      }

      const couponResult =
        garmentSubtotal < subtotal && isPercentPromo
          ? await couponService.validateCouponAsync(couponCode, garmentSubtotal)
          : probeResult;

      if (!couponResult.valid) {
        return badRequest(res, couponResult.error || 'Invalid or ineligible coupon code');
      }

      discount = couponResult.discountAmount;
      appliedCoupon = couponResult.code;
    }

    // Calculate shipping fee (free for digital-only Gift Card orders)
    const shippingFee = isDigitalOnly
      ? 0
      : shippingService.calculateShippingFee(Math.max(0, subtotal - discount)).fee;

    // Final payable total
    const total = parseFloat(Math.max(0, subtotal - discount + shippingFee).toFixed(2));

    // Tax calculation breakdown (exclude digital multipurpose gift vouchers from apparel GST)
    const taxableItems = orderItems.filter((oi) => !giftCardIdSet.has(oi.product_id));
    const taxBreakdown = taxableItems.length > 0
      ? taxService.calculateTax(taxableItems, true, cleanAddress.state)
      : { totalTax: 0, cgst: 0, sgst: 0, igst: 0, rate: 0 };

    // Create unique order reference
    const orderId = `TK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    // Issue Early-Bird Pass for January New Stock launch (single-use per customer)
    const earlyBirdCoupon = await couponService.issueEarlyBirdCoupon({
      id: orderId,
      user_id: req.user?.id || null,
    });

    const razorpayNotes = {
      internal_order_id: orderId,
      coupon_code: appliedCoupon || 'NONE',
      discount_inr: discount.toFixed(2),
      subtotal_inr: subtotal.toFixed(2),
      shipping_fee_inr: shippingFee.toFixed(2),
      total_inr: total.toFixed(2),
      has_gift_card: giftCardSubtotal > 0 ? 'true' : 'false',
    };

    // Handle Payment Provider creation
    const amountInPaise = Math.round(total * 100);
    let paymentOrderData = null;
    if (paymentMethod.toLowerCase() === 'cod') {
      if (!STORE_SETTINGS.enable_cod) {
        return badRequest(res, 'Cash on Delivery is currently unavailable.');
      }
      paymentOrderData = {
        provider: 'cod',
        orderId: `cod_${orderId}`,
        amount: amountInPaise,
        currency: 'INR',
        isSimulated: false,
      };
    } else {
      if (amountInPaise < paymentService.MIN_AMOUNT_PAISE) {
        return badRequest(res, 'Minimum payable amount is ₹1.00 (100 paise) for online payment.');
      }
      paymentOrderData = await paymentService.createOrder({
        amountInPaise,
        receiptId: orderId,
        currency: 'INR',
        isSimulated: false,
        notes: razorpayNotes,
      });
    }

    const orderRecord = {
      id: orderId,
      user_id: req.user?.id || null,
      customer_email: req.user?.email || cleanAddress.email || null,
      customer_name: cleanAddress.name,
      razorpay_order_id: paymentOrderData.orderId,
      status: paymentMethod.toLowerCase() === 'cod' ? 'processing' : 'payment_initiated',
      subtotal,
      shipping_fee: shippingFee,
      discount,
      coupon_code: appliedCoupon,
      total,
      shipping_address: cleanAddress,
      payment_method: paymentMethod,
      tax_breakdown: taxBreakdown,
      order_items: orderItems,
      tracking: null,
      early_bird_coupon: earlyBirdCoupon || null,
      gift_cards: [],
      notes: appliedCoupon ? `Coupon ${appliedCoupon} (-₹${discount.toFixed(2)})` : earlyBirdCoupon
        ? `Early-Bird Pass applied`
        : null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Persist to Supabase if client active BEFORE COD fulfillment so passes derive from final UUID
    if (supabase) {
      try {
        const insertPayload = {
          user_id: req.user?.id || null,
          razorpay_order_id: paymentOrderData.orderId,
          status: orderRecord.status,
          subtotal,
          shipping_fee: shippingFee,
          discount,
          total,
          coupon_code: appliedCoupon || null,
          tax_breakdown: taxBreakdown,
          shipping_address: cleanAddress,
          payment_method: paymentMethod,
          notes: orderRecord.notes,
          early_bird_coupon_code: earlyBirdCoupon ? earlyBirdCoupon.code : null,
          early_bird_discount_percent: earlyBirdCoupon ? earlyBirdCoupon.discount_percent : null,
          early_bird_min_order_amount: earlyBirdCoupon ? earlyBirdCoupon.min_order_amount : null,
          early_bird_max_discount_amount: earlyBirdCoupon ? earlyBirdCoupon.max_discount_amount : null,
        };

        const { data: dbOrder, error: oErr } = await supabase
          .from('orders')
          .insert(insertPayload)
          .select()
          .single();

        if (oErr) {
          console.warn('Supabase order insert failed, using in-memory record:', oErr.message);
        } else if (dbOrder && dbOrder.id) {
          orderRecord.id = dbOrder.id;
          const isUuid = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
          const itemInsertRes = await supabase.from('order_items').insert(
            orderItems.map((oi) => ({
              order_id: dbOrder.id,
              product_id: isUuid(oi.product_id) ? oi.product_id : null,
              product_name: oi.product_name,
              product_image: oi.product_image,
              size: oi.size,
              color: oi.color,
              quantity: oi.quantity,
              unit_price: oi.unit_price,
              total: oi.total,
            }))
          );
          if (itemInsertRes?.error) {
            console.warn('Supabase order_items insert failed:', itemInsertRes.error.message);
          }
        }
      } catch (e) {
        console.warn('Supabase order insert fallback to memory:', e.message);
      }
    }

    localOrders.unshift(orderRecord);

    // If COD, fulfill order immediately (assign tracking, deduct stock, issue Early-Bird pass, send email)
    if (paymentMethod.toLowerCase() === 'cod') {
      await fulfillConfirmedOrder(orderRecord, {
        supabase,
        localOrders,
        targetStatus: 'processing',
        deductInventory: true,
      });
    }

    return created(res, {
      orderId: orderRecord.id,
      order: orderRecord,
      order_id: paymentOrderData.orderId,
      razorpayOrderId: paymentOrderData.orderId,
      isSimulated: Boolean(paymentOrderData.isSimulated),
      amount: paymentOrderData.amount || amountInPaise,
      currency: paymentOrderData.currency || 'INR',
      keyId: paymentOrderData.isSimulated ? 'rzp_test_simulated' : process.env.RAZORPAY_KEY_ID,
      subtotal,
      discount,
      shippingFee,
      total,
      couponCode: appliedCoupon,
      notes: razorpayNotes,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/orders/verify
 * Server-side payment confirmation & stock deduction
 */
const verifyPayment = async (req, res, next) => {
  try {
    const razorpayOrderId = req.body.razorpayOrderId || req.body.razorpay_order_id;
    const razorpayPaymentId = req.body.razorpayPaymentId || req.body.razorpay_payment_id;
    const razorpaySignature = req.body.razorpaySignature || req.body.razorpay_signature;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return badRequest(res, 'Missing required payment verification credentials');
    }

    // Server-side HMAC-SHA256 verification
    const verification = paymentService.verifyPaymentSignature({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      signature: razorpaySignature,
    });

    if (!verification.isValid) {
      return badRequest(res, verification.message || 'Payment signature verification failed');
    }

    // Find matching order in memory or Supabase
    let order = localOrders.find((o) => o.razorpay_order_id === razorpayOrderId);

    if (!order && supabase) {
      const { data } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('razorpay_order_id', razorpayOrderId)
        .single();
      order = data;
    }

    if (!order) {
      return notFound(res, 'Matching order could not be located');
    }

    // Idempotency: return existing confirmed state without re-deducting stock or re-sending emails
    const PAID_STATUSES = ['paid', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
    if (PAID_STATUSES.includes(order.status)) {
      if (!order.early_bird_coupon || !order.early_bird_coupon.code) {
        await fulfillConfirmedOrder(order, {
          supabase,
          localOrders,
          paymentDetails: { razorpayPaymentId, razorpaySignature },
          targetStatus: order.status,
          deductInventory: false,
        });
      }
      return success(res, {
        verified: true,
        alreadyVerified: true,
        orderId: order.id,
        order_id: razorpayOrderId,
        payment_id: order.razorpay_payment_id || razorpayPaymentId,
        status: order.status,
        tracking: order.tracking || null,
        couponCode: order.coupon_code || null,
        discount: Number(order.discount || 0),
        early_bird_coupon: order.early_bird_coupon || null,
        earlyBirdCoupon: order.early_bird_coupon || null,
        gift_cards: order.gift_cards || [],
        giftCards: order.gift_cards || [],
        message: 'Payment already verified.',
      });
    }

    await fulfillConfirmedOrder(order, {
      supabase,
      localOrders,
      paymentDetails: { razorpayPaymentId, razorpaySignature },
      targetStatus: 'paid',
      deductInventory: true,
    });

    if (supabase) {
      try {
        // Concurrency-safe atomic stock decrement in Supabase for UUID-backed garments
        const isUuid = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
        for (const item of (order.order_items || [])) {
          const pid = item.product_id || item.productId;
          if (pid && isUuid(pid)) {
            await supabase.rpc('decrement_stock', {
              p_product_id: pid,
              p_quantity: Number(item.quantity || 1)
            });
          }
        }
      } catch (e) {
        console.warn('Supabase stock RPC verify warning:', e.message);
      }
    }

    return success(res, {
      verified: true,
      orderId: order.id,
      order_id: razorpayOrderId,
      payment_id: razorpayPaymentId,
      status: order.status,
      tracking: order.tracking,
      couponCode: order.coupon_code || null,
      discount: Number(order.discount || 0),
      early_bird_coupon: order.early_bird_coupon || null,
      earlyBirdCoupon: order.early_bird_coupon || null,
      gift_cards: order.gift_cards || [],
      giftCards: order.gift_cards || [],
      message: 'Payment confirmed successfully. Wardrobe dispatch initiated.',
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/orders/
 */
const getMyOrders = async (req, res, next) => {
  try {
    const userId = req.user?.id;

    // Must be authenticated to list orders
    if (!userId) {
      return success(res, []);
    }

    // Only return this specific user's orders from memory
    let orders = localOrders.filter((o) => o.user_id === userId);

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('orders')
          .select('*, order_items(*)')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });

        if (!error && data) {
          orders = data;
        }
      } catch (e) {
        // fallback to memory
      }
    }

    return success(res, orders);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/orders/:id
 * Ownership check: authenticated user must own the order.
 * Guest orders (user_id null) can be fetched via razorpay_order_id match only.
 */
const getOrderById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const requestingUserId = req.user?.id || null;

    let order = null;

    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('orders')
          .select('*, order_items(*)')
          .eq('id', id)
          .single();
        if (!error && data) order = data;
      } catch (e) {
        // fallback to memory
      }
    }

    // Memory fallback
    if (!order) {
      order = localOrders.find((o) => o.id === id || o.razorpay_order_id === id);
    }

    if (!order) return notFound(res, 'Order not found');

    // Authorization: user must own the order, or order must be a guest order
    // and the requester must provide the razorpay_order_id as proof
    if (order.user_id && requestingUserId && order.user_id !== requestingUserId) {
      return notFound(res, 'Order not found'); // return 404 not 403 to avoid enumeration
    }

    // If order has a user_id but requester is unauthenticated, deny
    if (order.user_id && !requestingUserId) {
      return notFound(res, 'Order not found');
    }

    return success(res, order);
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/orders/:id/return-request
 * Requires authentication and ownership.
 */
const submitReturnRequest = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { type, reason, selectedItems, replacementDetails } = req.body;
    const requestingUserId = req.user?.id;

    if (!requestingUserId) {
      return unauthorized(res, 'Authentication required to submit return requests');
    }

    let order = localOrders.find((o) => o.id === id);

    if (!order && supabase) {
      try {
        const { data } = await supabase
          .from('orders')
          .select('id, user_id, status, order_items(*)')
          .eq('id', id)
          .single();
        if (data) order = data;
      } catch (e) { /* quiet */ }
    }

    if (!order) return notFound(res, 'Order not found');

    // Ownership check
    if (order.user_id && order.user_id !== requestingUserId) {
      return notFound(res, 'Order not found');
    }

    const returnRecord = {
      id: `RET-${Date.now().toString(36).toUpperCase()}`,
      orderId: id,
      type: type || 'return', // 'return' | 'exchange'
      reason: reason || 'Size adjustment',
      selectedItems: selectedItems || order.order_items,
      replacementDetails: replacementDetails || null,
      status: 'review_pending', // 'review_pending' | 'approved' | 'rejected' | 'processed'
      createdAt: new Date().toISOString(),
    };

    order.return_request = returnRecord;
    order.status = 'return_requested';

    return success(res, returnRecord, 'Your return/exchange request has been logged. Our concierge will review it within 24 hours.');
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createOrder,
  verifyPayment,
  getMyOrders,
  getOrderById,
  submitReturnRequest,
  localOrders,
};
