const crypto = require('crypto');
const supabase = require('../config/db');
const { fulfillConfirmedOrder } = require('../services/orderFulfillmentService');

function verifyWebhookSignature(rawBody, signature, webhookSecret) {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expectedSig = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const receivedBuf = Buffer.from(String(signature), 'utf8');
  return expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * POST /api/webhooks/razorpay
 * Razorpay sends events here. This is the authoritative payment confirmation.
 * Raw body is required for HMAC verification (set before express.json middleware).
 */
const razorpayWebhook = async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers['x-razorpay-signature'];
    const isProd = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';

    if (!webhookSecret || !signature || webhookSecret.includes('xxxx')) {
      console.warn('Webhook: missing secret or signature header');
      return res.status(400).json({ success: false, message: 'Webhook not configured or missing signature' });
    }

    if (!supabase) {
      if (isProd) {
        return res.status(500).json({ success: false, message: 'Database unavailable' });
      }
      console.warn('Webhook: Supabase client unavailable in fallback mode, skipping processing');
      return res.status(200).json({ success: true, message: 'Accepted (fallback mode)' });
    }

    if (!verifyWebhookSignature(req.rawBody, signature, webhookSecret)) {
      console.warn('Webhook: invalid signature');
      return res.status(400).json({ success: false, message: 'Invalid signature' });
    }

    const event = JSON.parse(req.rawBody);
    const eventId = event.id;
    const eventType = event.event;

    if (!eventId || !eventType) {
      return res.status(400).json({ success: false, message: 'Malformed webhook event payload' });
    }

    const { data: existing, error: lookupError } = await supabase
      .from('webhook_events')
      .select('id, processed')
      .eq('event_id', eventId)
      .single();

    // Ignore PGRST116 (row not found), rethrow genuine DB errors so Razorpay retries
    if (lookupError && lookupError.code !== 'PGRST116') {
      throw new Error(`Webhook lookup failed: ${lookupError.message}`);
    }

    if (existing?.processed) {
      console.log(`Webhook: event ${eventId} already processed, skipping`);
      return res.status(200).json({ success: true, duplicate: true });
    }

    const { error: upsertErr } = await supabase
      .from('webhook_events')
      .upsert(
        {
          event_id: eventId,
          event_type: eventType,
          payload: event,
          processed: false,
        },
        { onConflict: 'event_id' }
      );

    if (upsertErr) {
      throw new Error(`Failed to record webhook event: ${upsertErr.message}`);
    }

    if (eventType === 'payment.captured') {
      await handlePaymentCaptured(event);
    } else if (eventType === 'payment.failed') {
      await handlePaymentFailed(event);
    } else if (eventType === 'refund.created' || eventType === 'refund.processed') {
      await handleRefund(event);
    }

    const { error: markErr } = await supabase
      .from('webhook_events')
      .update({ processed: true, processed_at: new Date().toISOString() })
      .eq('event_id', eventId);

    if (markErr) {
      throw new Error(`Failed to finalize webhook event: ${markErr.message}`);
    }

    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('Webhook error:', err);
    return res.status(500).json({ success: false, message: 'Webhook processing failed' });
  }
};

async function handlePaymentCaptured(event) {
  if (!supabase) return;
  const payment = event.payload?.payment?.entity;
  if (!payment) return;

  const razorpayOrderId = payment.order_id;
  const razorpayPaymentId = payment.id;

  const { data: order, error: orderErr } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('razorpay_order_id', razorpayOrderId)
    .single();

  if (orderErr && orderErr.code !== 'PGRST116') {
    throw new Error(`Order lookup failed: ${orderErr.message}`);
  }

  if (!order) {
    console.warn(`Webhook: order not found for razorpay_order_id=${razorpayOrderId}`);
    return;
  }

  const PAID_OR_FULFILLED = ['paid', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
  if (PAID_OR_FULFILLED.includes(order.status)) {
    console.log(`Webhook: order ${order.id} already in status ${order.status}, skipping`);
    return;
  }

  // Conditional update so concurrent /verify + webhook calls cannot both win stock deduction
  const { data: updatedRows, error: updateErr } = await supabase
    .from('orders')
    .update({
      status: 'paid',
      razorpay_payment_id: razorpayPaymentId,
      webhook_received_at: new Date().toISOString(),
    })
    .eq('id', order.id)
    .neq('status', 'paid')
    .select('id');

  if (updateErr) {
    throw new Error(`Order status update failed: ${updateErr.message}`);
  }

  if (!updatedRows || updatedRows.length === 0) {
    return;
  }

  // Deduct stock atomically via RPC
  for (const item of order.order_items || []) {
    if (item.product_id) {
      const { error: rpcError } = await supabase.rpc('decrement_stock', {
        p_product_id: item.product_id,
        p_quantity: item.quantity,
      });

      if (rpcError) {
        const { data: prod, error: prodErr } = await supabase
          .from('products')
          .select('stock')
          .eq('id', item.product_id)
          .single();

        if (prodErr) {
          throw new Error(`Product stock lookup failed: ${prodErr.message}`);
        }

        if (prod && prod.stock > 0) {
          const { error: stockErr } = await supabase
            .from('products')
            .update({ stock: Math.max(0, prod.stock - item.quantity) })
            .eq('id', item.product_id);
          if (stockErr) {
            throw new Error(`Product stock update failed: ${stockErr.message}`);
          }
        }
      }
    }
  }

  // Issue passes, gift cards, tracking, coupon usage record & confirmation email idempotently
  await fulfillConfirmedOrder(
    {
      ...order,
      customer_email: order.shipping_address?.email || payment.email || null,
    },
    {
      supabase,
      paymentDetails: { razorpayPaymentId },
      targetStatus: 'paid',
      deductInventory: false,
    }
  );

  console.log(`✅ Order ${order.id} marked as PAID via webhook`);
}

async function handlePaymentFailed(event) {
  if (!supabase) return;
  const payment = event.payload?.payment?.entity;
  if (!payment) return;

  const { data: order, error: lookupErr } = await supabase
    .from('orders')
    .select('id, status')
    .eq('razorpay_order_id', payment.order_id)
    .single();

  if (lookupErr && lookupErr.code !== 'PGRST116') {
    throw new Error(`Failed-payment order lookup failed: ${lookupErr.message}`);
  }

  if (!order || order.status === 'paid') return;

  const { error: updateErr } = await supabase
    .from('orders')
    .update({ status: 'payment_failed', webhook_received_at: new Date().toISOString() })
    .eq('id', order.id);

  if (updateErr) {
    throw new Error(`Failed-payment order update failed: ${updateErr.message}`);
  }

  console.log(`❌ Order ${order.id} marked as PAYMENT_FAILED via webhook`);
}

async function handleRefund(event) {
  if (!supabase) return;
  const refund = event.payload?.refund?.entity;
  if (!refund) return;

  const { data: order, error: lookupErr } = await supabase
    .from('orders')
    .select('id')
    .eq('razorpay_payment_id', refund.payment_id)
    .single();

  if (lookupErr && lookupErr.code !== 'PGRST116') {
    throw new Error(`Refund order lookup failed: ${lookupErr.message}`);
  }

  if (!order) return;

  const { error: updateErr } = await supabase
    .from('orders')
    .update({ status: 'refunded' })
    .eq('id', order.id);

  if (updateErr) {
    throw new Error(`Refund status update failed: ${updateErr.message}`);
  }

  console.log(`💸 Order ${order.id} marked as REFUNDED via webhook`);
}

module.exports = { razorpayWebhook };
