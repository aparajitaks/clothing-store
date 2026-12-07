/**
 * Payment Gateway Service Abstraction
 * Handles Razorpay API interactions, HMAC-SHA256 signature verification,
 * and development-only Simulated Sandbox Checkout when Razorpay keys are unconfigured.
 */

const crypto = require('crypto');
const razorpayConfig = require('../config/razorpay');

const MIN_AMOUNT_PAISE = 100; // Razorpay minimum: ₹1.00 (100 paise)

function getRazorpayClient() {
  if (!razorpayConfig) return null;
  if (typeof razorpayConfig.getClient === 'function') {
    return razorpayConfig.getClient();
  }
  return razorpayConfig;
}

const paymentService = {
  MIN_AMOUNT_PAISE,

  /**
   * Determine if Razorpay is configured with non-placeholder credentials
   */
  isConfigured: () => {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    return Boolean(keyId && keySecret && !keyId.includes('xxxx') && !keySecret.includes('xxxx'));
  },

  /**
   * Create an order with Razorpay or (non-production only when unconfigured) simulated sandbox
   * @param {Object} params
   * @param {number} [params.amountInInr] - total in INR (e.g. 4999.00)
   * @param {number} [params.amountInPaise] - total in paise (alternative to amountInInr)
   * @param {string} params.receiptId - internal order reference
   * @param {string} [params.currency='INR']
   * @param {boolean} [params.isSimulated=false]
   * @param {Object} [params.notes=null]
   */
  createOrder: async ({ amountInInr, amountInPaise, receiptId, currency = 'INR', isSimulated = false, notes = null }) => {
    const paise =
      amountInPaise !== undefined && amountInPaise !== null
        ? Math.round(Number(amountInPaise))
        : Math.round(Number(amountInInr) * 100);

    if (!Number.isFinite(paise) || paise < MIN_AMOUNT_PAISE) {
      const err = new Error('Minimum order amount is ₹1.00 (100 paise)');
      err.statusCode = 400;
      throw err;
    }

    const isProd = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
    const configured = paymentService.isConfigured();

    // When Razorpay is configured, always create a real Razorpay order (never silently fall back)
    if (configured && (!isSimulated || isProd)) {
      const client = getRazorpayClient();
      if (!client || !client.orders || typeof client.orders.create !== 'function') {
        const err = new Error('Razorpay payment client could not be initialized');
        err.statusCode = 500;
        throw err;
      }

      try {
        const orderPayload = {
          amount: paise,
          currency: String(currency || 'INR').toUpperCase(),
          receipt: String(receiptId || `rcpt_${Date.now()}`).slice(0, 40),
          payment_capture: 1,
        };
        if (notes && typeof notes === 'object' && Object.keys(notes).length > 0) {
          orderPayload.notes = Object.fromEntries(
            Object.entries(notes)
              .filter(([, v]) => v !== undefined && v !== null && v !== '')
              .map(([k, v]) => [String(k).slice(0, 32), String(v).slice(0, 255)])
          );
        }

        const rzpOrder = await client.orders.create(orderPayload);

        return {
          provider: 'razorpay',
          orderId: rzpOrder.id,
          order_id: rzpOrder.id,
          amount: rzpOrder.amount,
          currency: rzpOrder.currency,
          isSimulated: false,
        };
      } catch (err) {
        const rzpStatus = err?.statusCode || err?.response?.status;
        const rzpDesc = err?.error?.description || err?.message || 'Razorpay API request failed';
        const isAuthError =
          rzpStatus === 401 ||
          /authentication failed|invalid key|unauthorized/i.test(rzpDesc);

        const wrapped = new Error(
          isAuthError
            ? 'Razorpay authentication failed. Please check API credentials.'
            : `Payment gateway error: ${rzpDesc}`
        );
        wrapped.statusCode = isAuthError ? 401 : 500;
        throw wrapped;
      }
    }

    if (isProd) {
      const err = new Error('Razorpay credentials are not configured in production');
      err.statusCode = 500;
      throw err;
    }

    // Explicit Simulated Sandbox Order (development/testing only when Razorpay is not configured)
    const simulatedOrderId = `order_sim_${crypto.randomBytes(8).toString('hex')}`;
    return {
      provider: 'razorpay_simulated',
      orderId: simulatedOrderId,
      order_id: simulatedOrderId,
      amount: paise,
      currency: String(currency || 'INR').toUpperCase(),
      isSimulated: true,
      note: 'Demo / Sandbox Mode — Development only',
    };
  },

  /**
   * Verify server-side payment signature: HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET)
   */
  verifyPaymentSignature: ({ orderId, paymentId, signature }) => {
    if (!orderId || !paymentId || !signature) {
      return {
        isValid: false,
        isSimulated: false,
        message: 'Missing required payment verification fields',
      };
    }

    const isProd = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
    const configured = paymentService.isConfigured();

    // Only allow simulated order verification in dev/test when Razorpay keys are not configured
    const isSimulatedOrder =
      orderId.startsWith('order_sim_') ||
      orderId.startsWith('order_simulated_') ||
      orderId.startsWith('cod_');

    if (isSimulatedOrder && !isProd && !configured) {
      return {
        isValid: Boolean(paymentId),
        isSimulated: true,
        message: 'Simulated Sandbox Payment Verified',
      };
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret || secret.includes('xxxx')) {
      return {
        isValid: false,
        isSimulated: false,
        message: 'Razorpay key secret is not configured',
      };
    }

    const body = `${orderId}|${paymentId}`;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedSignature, 'utf8');
    const receivedBuf = Buffer.from(String(signature), 'utf8');
    const isValid =
      expectedBuf.length === receivedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, receivedBuf);

    return {
      isValid,
      isSimulated: false,
      message: isValid ? 'Payment verified via Razorpay HMAC signature' : 'Signature mismatch',
    };
  },
};

module.exports = paymentService;
