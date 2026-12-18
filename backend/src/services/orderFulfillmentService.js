const couponService = require('./couponService');
const inventoryService = require('./inventoryService');
const shippingService = require('./shippingService');
const emailService = require('./emailService');
const notificationService = require('./notificationService');

/**
 * Resolve recipient email from order record
 */
const resolveOrderEmail = (order) =>
  order?.customer_email ||
  order?.shipping_address?.email ||
  null;

/**
 * Checks whether an order contains only digital gift cards (no physical shipping required)
 */
const isDigitalOnlyOrder = (order) => {
  const items = Array.isArray(order?.order_items) ? order.order_items : [];
  if (items.length === 0) return false;
  return items.every(
    (item) =>
      Boolean(item.is_gift_card) ||
      String(item.product_id || '').startsWith('gc-') ||
      String(item.product_name || '').toLowerCase().includes('e-gift card')
  );
};

/**
 * Persist updated fulfillment fields to Supabase public.orders with graceful fallback
 * if migration 004 columns (early_bird_coupon, gift_cards) are not yet applied in DB.
 */
const persistFulfillmentToSupabase = async (supabase, order, updatePayload) => {
  if (!supabase || !order?.id) return;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(order.id)
  );
  if (!isUuid) return;

  try {
    const { error } = await supabase
      .from('orders')
      .update(updatePayload)
      .eq('id', order.id);

    if (error && /early_bird_coupon|gift_cards|column/i.test(error.message || '')) {
      const { early_bird_coupon, gift_cards, ...corePayload } = updatePayload;
      const retry = await supabase.from('orders').update(corePayload).eq('id', order.id);
      if (retry?.error) {
        console.warn('Supabase order fulfillment fallback update warning:', retry.error.message);
      }
    } else if (error) {
      console.warn('Supabase order fulfillment update warning:', error.message);
    }
  } catch (err) {
    console.warn('Supabase order fulfillment persist warning:', err.message);
  }
};

/**
 * Shared post-confirmation / post-payment fulfillment pipeline used across:
 * - POST /api/orders/verify
 * - POST /api/webhooks/razorpay (payment.captured)
 * - COD confirmation in POST /api/orders/create
 *
 * Guarantees idempotent stock deduction, coupon usage increment,
 * Early-Bird January Launch pass issuance, E-Gift Card code generation,
 * shipment tracking creation, and customer email notification.
 */
const fulfillConfirmedOrder = async (
  order,
  {
    supabase = null,
    localOrders = null,
    paymentDetails = null,
    targetStatus = 'paid',
    deductInventory = true,
  } = {}
) => {
  if (!order) return null;

  const nowIso = new Date().toISOString();

  if (paymentDetails) {
    order.razorpay_payment_id = paymentDetails.razorpayPaymentId || order.razorpay_payment_id;
    if (paymentDetails.razorpaySignature) {
      order.razorpay_signature = paymentDetails.razorpaySignature;
    }
    order.paid_at = order.paid_at || nowIso;
  }

  if (targetStatus) {
    order.status = targetStatus;
  }
  order.updated_at = nowIso;

  // Digital gift-card-only orders are fulfilled instantaneously without courier dispatch
  if (!order.tracking) {
    if (isDigitalOnlyOrder(order)) {
      order.tracking = {
        carrier: 'TEYA Digital Concierge',
        trackingNumber: `DIG-${String(order.id).slice(-8).toUpperCase()}`,
        status: 'delivered',
        estimatedDelivery: 'Instant Digital Delivery',
      };
    } else if (order.shipping_address) {
      order.tracking = shippingService.createShipment(order.id, order.shipping_address);
    }
  }

  if (deductInventory && !order.inventory_deducted) {
    inventoryService.deductStock(order.order_items || []);
    order.inventory_deducted = true;
  }

  if (order.coupon_code && !order.coupon_usage_recorded) {
    await couponService.recordUsageAsync(order.coupon_code);
    order.coupon_usage_recorded = true;
  }

  // Generate January Launch Early-Bird Pass deterministically (15% off new stock)
  if (!order.early_bird_coupon || !order.early_bird_coupon.code) {
    order.early_bird_coupon = await couponService.issueEarlyBirdCoupon(order);
  }

  // Generate redeemable coupon codes for any Secret Santa E-Gift Cards in the order
  if (!Array.isArray(order.gift_cards) || order.gift_cards.length === 0) {
    order.gift_cards = await couponService.issueGiftCardCoupons(order);
  }

  // Sync back to localOrders cache if matched by id or razorpay_order_id
  if (Array.isArray(localOrders)) {
    const idx = localOrders.findIndex(
      (o) =>
        o === order ||
        (order.id && o.id === order.id) ||
        (order.razorpay_order_id && o.razorpay_order_id === order.razorpay_order_id)
    );
    if (idx >= 0) {
      localOrders[idx] = order;
    }
  }

  const updatePayload = {
    status: order.status,
    tracking: order.tracking || null,
    early_bird_coupon: order.early_bird_coupon || null,
    gift_cards: order.gift_cards && order.gift_cards.length > 0 ? order.gift_cards : null,
    updated_at: nowIso,
  };
  if (order.razorpay_payment_id) {
    updatePayload.razorpay_payment_id = order.razorpay_payment_id;
  }
  if (order.razorpay_signature) {
    updatePayload.razorpay_signature = order.razorpay_signature;
  }

  await persistFulfillmentToSupabase(supabase, order, updatePayload);

  const recipientEmail = resolveOrderEmail(order);
  if (recipientEmail && !order.confirmation_email_sent) {
    order.confirmation_email_sent = true;
    Promise.resolve(emailService.sendOrderConfirmation(order, recipientEmail)).catch((e) =>
      console.warn('Order confirmation email failed (non-fatal):', e.message)
    );
  }

  // Owner notification (email + WhatsApp) — idempotent per order/channel so
  // webhook retries or duplicate verifications never notify twice. Fire-and-
  // forget so a notification failure can never affect order fulfilment.
  if (!order.owner_notified) {
    order.owner_notified = true;
    Promise.resolve(notificationService.notifyOwnerOfOrder(order, { supabase })).catch((e) =>
      console.warn('Owner notification dispatch failed (non-fatal):', e.message)
    );
  }

  return order;
};

module.exports = {
  fulfillConfirmedOrder,
  isDigitalOnlyOrder,
  resolveOrderEmail,
};
