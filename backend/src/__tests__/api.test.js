/**
 * TeyaCollections Backend — Test Suite
 * Tests: Authentication, Authorization, Products, Orders (IDOR),
 *        Payments, Coupons, Inventory, Admin access control
 */

process.env.NODE_ENV = 'test';

const request = require('supertest');

// ─── Mock Supabase so tests run offline ──────────────────────────────────────
jest.mock('../config/db', () => {
  const mockUser  = { id: 'user-123',  email: 'test@example.com' };
  const mockAdmin = { id: 'admin-456', email: 'admin@example.com' };

  const mockSupabase = {
    auth: {
      getUser: jest.fn(async (token) => {
        if (token === 'valid-user-token')  return { data: { user: mockUser  }, error: null };
        if (token === 'valid-admin-token') return { data: { user: mockAdmin }, error: null };
        return { data: { user: null }, error: { message: 'Invalid token' } };
      }),
    },
    from: jest.fn(() => {
      const chain = {
        select: jest.fn().mockReturnThis(),
        insert: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        upsert: jest.fn().mockReturnThis(),
        delete: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        neq: jest.fn().mockReturnThis(),
        gt: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        lte: jest.fn().mockReturnThis(),
        ilike: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        range: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: { role: 'customer' }, error: null }),
      };
      return chain;
    }),
    rpc: jest.fn().mockResolvedValue({ data: null, error: null }),
  };
  return mockSupabase;
});

const app = require('../index');
const supabase = require('../config/db');

const authHeaders  = (tok) => ({ Authorization: `Bearer ${tok}` });
const userAuth     = authHeaders('valid-user-token');

// ─────────────────────────────────────────────────────────────────────────────
describe('Health Check', () => {
  test('GET /health → 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  test('GET /api/unknown → 404', async () => {
    const res = await request(app).get('/api/unknown-route-xyz');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Authentication Middleware', () => {
  test('GET /api/cart — no token → 401', async () => {
    const res = await request(app).get('/api/cart');
    expect(res.status).toBe(401);
  });

  test('GET /api/cart — bad token → 401', async () => {
    const res = await request(app)
      .get('/api/cart')
      .set('Authorization', 'Bearer invalid-token-xyz');
    expect(res.status).toBe(401);
  });

  test('GET /api/profiles/me — no token → 401', async () => {
    const res = await request(app).get('/api/profiles/me');
    expect(res.status).toBe(401);
  });

  test('GET /api/wishlist — no token → 401', async () => {
    const res = await request(app).get('/api/wishlist');
    expect(res.status).toBe(401);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Admin Authorization', () => {
  test('GET /api/admin/dashboard — no token → 401', async () => {
    const res = await request(app).get('/api/admin/dashboard');
    expect(res.status).toBe(401);
  });

  test('GET /api/admin/dashboard — customer token → 403', async () => {
    // supabase.from returns role: customer (default mock)
    const res = await request(app)
      .get('/api/admin/dashboard')
      .set(userAuth);
    expect(res.status).toBe(403);
  });

  test('GET /api/admin/products — customer token → 403', async () => {
    const res = await request(app)
      .get('/api/admin/products')
      .set(userAuth);
    expect(res.status).toBe(403);
  });

  test('POST /api/admin/products — no token → 401', async () => {
    const res = await request(app)
      .post('/api/admin/products')
      .send({ name: 'Test', slug: 'test', price: 999 });
    expect(res.status).toBe(401);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Products API', () => {
  test('GET /api/products — 200 with pagination', async () => {
    // Supabase returns error → falls back to seed data
    supabase.from.mockImplementation(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      range: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      ilike: jest.fn().mockReturnThis(),
      gt: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: { message: 'fail' } }),
      then: jest.fn((cb) => cb({ data: null, error: { message: 'fail' }, count: 0 })),
    }));
    const res = await request(app).get('/api/products');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('products');
    expect(res.body.data).toHaveProperty('pagination');
  });

  test('GET /api/products/:slug — 404 for unknown slug', async () => {
    supabase.from.mockImplementation(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } }),
    }));
    const res = await request(app).get('/api/products/no-such-slug-xyz-abc');
    expect(res.status).toBe(404);
  });

  test('GET /api/categories — 200', async () => {
    supabase.from.mockImplementation(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      then: jest.fn((cb) => cb({ data: null, error: { message: 'fail' } })),
    }));
    const res = await request(app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Coupon Validation', () => {
  test('Valid WELCOME10 on ₹2500 → discount > 0', async () => {
    const res = await request(app)
      .post('/api/coupons/validate')
      .send({ code: 'WELCOME10', subtotal: 2500 });
    expect(res.status).toBe(200);
    expect(res.body.data.discountAmount).toBeGreaterThan(0);
  });

  test('WELCOME10 discount capped at ₹1500 on large order', async () => {
    const res = await request(app)
      .post('/api/coupons/validate')
      .send({ code: 'WELCOME10', subtotal: 20000 });
    expect(res.status).toBe(200);
    expect(res.body.data.discountAmount).toBe(1500);
  });

  test('TEYA20 → fixed ₹200 discount', async () => {
    const res = await request(app)
      .post('/api/coupons/validate')
      .send({ code: 'TEYA20', subtotal: 3000 });
    expect(res.status).toBe(200);
    expect(res.body.data.discountAmount).toBe(200);
  });

  test('Invalid coupon → 400', async () => {
    const res = await request(app)
      .post('/api/coupons/validate')
      .send({ code: 'FAKECODE999', subtotal: 3000 });
    expect(res.status).toBe(400);
  });

  test('Min order not met → 400 with message', async () => {
    const res = await request(app)
      .post('/api/coupons/validate')
      .send({ code: 'WELCOME10', subtotal: 500 });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/minimum/i);
  });

  test('Empty code → 400', async () => {
    const res = await request(app)
      .post('/api/coupons/validate')
      .send({ subtotal: 2500 });
    expect(res.status).toBe(400);
  });

  test('Case insensitive — welcome10 same as WELCOME10', async () => {
    const res = await request(app)
      .post('/api/coupons/validate')
      .send({ code: 'welcome10', subtotal: 2500 });
    expect(res.status).toBe(200);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Order Creation — Validation', () => {
  const validAddress = {
    name: 'Test User', phone: '9876543210',
    line1: '123 Test St', city: 'Mumbai', state: 'Maharashtra', pincode: '400001',
  };

  test('Missing items → 400', async () => {
    const res = await request(app)
      .post('/api/orders/create')
      .set(userAuth)
      .send({ shippingAddress: validAddress });
    expect(res.status).toBe(400);
  });

  test('Empty items array → 400', async () => {
    const res = await request(app)
      .post('/api/orders/create')
      .set(userAuth)
      .send({ items: [], shippingAddress: validAddress });
    expect(res.status).toBe(400);
  });

  test('Missing address → 400', async () => {
    const res = await request(app)
      .post('/api/orders/create')
      .set(userAuth)
      .send({ items: [{ productId: 'x', quantity: 1 }] });
    expect(res.status).toBe(400);
  });

  test('Nonexistent product → 400', async () => {
    const res = await request(app)
      .post('/api/orders/create')
      .set(userAuth)
      .send({
        items: [{ productId: 'definitely-not-a-real-product-id-xyz', quantity: 1 }],
        shippingAddress: validAddress,
      });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/not found/i);
  });

  test('Missing address fields (city) → 400', async () => {
    const noCity = { name: 'T', phone: '9876543210', line1: '1 St', state: 'MH', pincode: '400001' };
    const res = await request(app)
      .post('/api/orders/create')
      .set(userAuth)
      .send({ items: [{ productId: 'x', quantity: 1 }], shippingAddress: noCity });
    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Order IDOR Protection', () => {
  test('GET /api/orders/ — unauthenticated → empty array (not 401)', async () => {
    const res = await request(app).get('/api/orders/');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBe(0);
  });

  test('GET /api/orders/:id — nonexistent → 404 (not info about ownership)', async () => {
    supabase.from.mockImplementationOnce(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } }),
    }));
    const res = await request(app)
      .get('/api/orders/00000000-0000-0000-0000-000000000000')
      .set(userAuth);
    expect(res.status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Payment Verification — Security', () => {
  test('Missing paymentId → 400', async () => {
    const res = await request(app)
      .post('/api/orders/verify')
      .send({ razorpayOrderId: 'order_test123' });
    expect(res.status).toBe(400);
  });

  test('Missing orderId → 400', async () => {
    const res = await request(app)
      .post('/api/orders/verify')
      .send({ razorpayPaymentId: 'pay_test456' });
    expect(res.status).toBe(400);
  });

  test('Missing signature → 400', async () => {
    const res = await request(app)
      .post('/api/orders/verify')
      .send({ razorpayOrderId: 'order_test123', razorpayPaymentId: 'pay_test456' });
    expect(res.status).toBe(400);
  });

  test('Tampered real signature → verification fails → 400', async () => {
    const res = await request(app)
      .post('/api/orders/verify')
      .set(userAuth)
      .send({
        razorpayOrderId:   'order_realtest123',
        razorpayPaymentId: 'pay_realtest456',
        razorpaySignature: 'completely_forged_signature_not_valid',
      });
    expect(res.status).toBe(400);
  });

  test('sig_simulated_demo_mode rejected for real Razorpay order → 400', async () => {
    const res = await request(app)
      .post('/api/orders/verify')
      .set(userAuth)
      .send({
        razorpay_order_id:   'order_real123456',
        razorpay_payment_id: 'pay_real123456',
        razorpay_signature:  'sig_simulated_demo_mode',
      });
    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Razorpay Standard Checkout — Order Creation, HMAC Verification & Error Handling', () => {
  const crypto = require('crypto');
  const razorpayConfig = require('../config/razorpay');
  const paymentService = require('../services/paymentService');
  const inventoryService = require('../services/inventoryService');
  const emailService = require('../services/emailService');
  const { localOrders } = require('../controllers/orders');

  const validAddress = {
    name: 'Ananya Verma',
    phone: '9876543210',
    line1: '12 Heritage Lane',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560001',
  };

  const firstProduct = inventoryService.getProducts()[0];
  const validItem = {
    productId: firstProduct.id,
    size: firstProduct.variants?.[0]?.size || 'M',
    color: firstProduct.variants?.[0]?.color || 'Rust Orange',
    quantity: 1,
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Rejects amount < 100 paise with statusCode 400', async () => {
    await expect(
      paymentService.createOrder({ amountInPaise: 99, receiptId: 'rcpt_small' })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  test('Handles Razorpay auth failure (401) without silent simulation fallback', async () => {
    jest.spyOn(razorpayConfig, 'getClient').mockReturnValue({
      orders: {
        create: jest.fn().mockRejectedValue({
          statusCode: 401,
          error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' },
        }),
      },
    });

    const res = await request(app)
      .post('/api/orders/create')
      .set(userAuth)
      .send({ items: [validItem], shippingAddress: validAddress });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  test('Handles Razorpay API failure (500) without silent simulation fallback', async () => {
    jest.spyOn(razorpayConfig, 'getClient').mockReturnValue({
      orders: {
        create: jest.fn().mockRejectedValue({
          statusCode: 500,
          error: { code: 'SERVER_ERROR', description: 'Gateway timeout' },
        }),
      },
    });

    const res = await request(app)
      .post('/api/orders/create')
      .set(userAuth)
      .send({ items: [validItem], shippingAddress: validAddress });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });

  test('Full lifecycle: create order → reject bad signature → verify HMAC-SHA256 → idempotent re-verify', async () => {
    const fakeRzpOrderId = `order_rzp_${Date.now()}`;
    const fakePaymentId = `pay_rzp_${Date.now()}`;

    const createMock = jest.fn().mockResolvedValue({
      id: fakeRzpOrderId,
      amount: Math.round(firstProduct.price * 100),
      currency: 'INR',
      status: 'created',
    });

    jest.spyOn(razorpayConfig, 'getClient').mockReturnValue({
      orders: { create: createMock },
    });

    supabase.from.mockImplementation(() => ({
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: null }),
    }));

    const emailSpy = jest.spyOn(emailService, 'sendOrderConfirmation').mockResolvedValue({ success: true });
    const stockSpy = jest.spyOn(inventoryService, 'deductStock');

    // 1. Create order
    const createRes = await request(app)
      .post('/api/orders/create')
      .set(userAuth)
      .send({ items: [validItem], shippingAddress: validAddress });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.order_id).toBe(fakeRzpOrderId);
    expect(createRes.body.data.razorpayOrderId).toBe(fakeRzpOrderId);
    expect(createRes.body.data.amount).toBe(Math.round(firstProduct.price * 100));
    expect(createRes.body.data.currency).toBe('INR');
    expect(createRes.body.data.isSimulated).toBe(false);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: Math.round(firstProduct.price * 100),
        currency: 'INR',
      })
    );

    // 2. Forged signature must fail with 400 and NOT mark paid
    const badVerify = await request(app)
      .post('/api/orders/verify')
      .set(userAuth)
      .send({
        razorpay_order_id: fakeRzpOrderId,
        razorpay_payment_id: fakePaymentId,
        razorpay_signature: '0'.repeat(64),
      });

    expect(badVerify.status).toBe(400);
    const createdOrder = localOrders.find((o) => o.razorpay_order_id === fakeRzpOrderId);
    expect(createdOrder.status).toBe('payment_initiated');

    // 3. Valid HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET) succeeds
    const validSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${fakeRzpOrderId}|${fakePaymentId}`)
      .digest('hex');

    const goodVerify = await request(app)
      .post('/api/orders/verify')
      .set(userAuth)
      .send({
        razorpay_order_id: fakeRzpOrderId,
        razorpay_payment_id: fakePaymentId,
        razorpay_signature: validSignature,
      });

    expect(goodVerify.status).toBe(200);
    expect(goodVerify.body.success).toBe(true);
    expect(goodVerify.body.data.verified).toBe(true);
    expect(goodVerify.body.data.status).toBe('paid');
    expect(createdOrder.status).toBe('paid');
    expect(stockSpy).toHaveBeenCalledTimes(1);
    expect(emailSpy).toHaveBeenCalledTimes(1);

    // 4. Duplicate verification call must be idempotent (no duplicate stock deduction or email)
    const repeatVerify = await request(app)
      .post('/api/orders/verify')
      .set(userAuth)
      .send({
        razorpay_order_id: fakeRzpOrderId,
        razorpay_payment_id: fakePaymentId,
        razorpay_signature: validSignature,
      });

    expect(repeatVerify.status).toBe(200);
    expect(repeatVerify.body.data.alreadyVerified).toBe(true);
    expect(stockSpy).toHaveBeenCalledTimes(1);
    expect(emailSpy).toHaveBeenCalledTimes(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Inventory Service Unit Tests', () => {
  const inventoryService = require('../services/inventoryService');

  test('Unknown product → available=false', () => {
    const result = inventoryService.checkVariantStock('no-such-product', 'M', 'Blue', 1);
    expect(result.available).toBe(false);
    expect(result.message).toMatch(/not found/i);
  });

  test('Supabase product object with UUID works cleanly in checkVariantStock', () => {
    const dbProduct = {
      id: '99999999-0000-0000-0000-000000000001',
      name: 'DB Silk Kurta',
      variants: [{ size: 'L', color: 'Red', sku: 'DB-RED-L', stock: 4 }],
    };
    expect(inventoryService.checkVariantStock(dbProduct, 'L', 'Red', 2).available).toBe(true);
    expect(inventoryService.checkVariantStock(dbProduct, 'L', 'Red', 5).available).toBe(false);
  });

  test('deductStock cannot produce negative stock', () => {
    const products = inventoryService.getProducts();
    if (!products.length) return;
    const p = products.find((x) => !x.variants?.length);
    if (!p) return;
    const bigQty = p.stock + 9999;
    inventoryService.deductStock([{ product_id: p.id, quantity: bigQty }]);
    expect(p.stock).toBeGreaterThanOrEqual(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Shipping Service Unit Tests', () => {
  const shippingService = require('../services/shippingService');

  test('Valid 6-digit PIN → deliverable', () => {
    expect(shippingService.checkPincode('400001').deliverable).toBe(true);
  });

  test('5-digit PIN → not deliverable', () => {
    expect(shippingService.checkPincode('40000').deliverable).toBe(false);
  });

  test('Alpha PIN → not deliverable', () => {
    expect(shippingService.checkPincode('ABCDEF').deliverable).toBe(false);
  });

  test('Above threshold → free shipping', () => {
    const r = shippingService.calculateShippingFee(3500);
    expect(r.fee).toBe(0);
    expect(r.isFree).toBe(true);
  });

  test('Below threshold → paid shipping', () => {
    const r = shippingService.calculateShippingFee(500);
    expect(r.fee).toBeGreaterThan(0);
    expect(r.isFree).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Tax Service Unit Tests', () => {
  const taxService = require('../services/taxService');

  test('5% GST on ₹800 item', () => {
    const result = taxService.calculateTax(
      [{ product_name: 'Test', unit_price: 800, quantity: 1 }], true, 'Karnataka'
    );
    expect(result.itemsTax[0].gstRate).toBe(5);
    expect(result.totalTax).toBeGreaterThan(0);
  });

  test('12% GST on ₹2000 item', () => {
    const result = taxService.calculateTax(
      [{ product_name: 'Test', unit_price: 2000, quantity: 1 }], true, 'Karnataka'
    );
    expect(result.itemsTax[0].gstRate).toBe(12);
  });

  test('Karnataka → CGST+SGST split, no IGST', () => {
    const result = taxService.calculateTax(
      [{ product_name: 'Test', unit_price: 2000, quantity: 1 }], true, 'Karnataka'
    );
    expect(result.cgst).toBeGreaterThan(0);
    expect(result.sgst).toBeGreaterThan(0);
    expect(result.igst).toBe(0);
  });

  test('Non-Karnataka → IGST only', () => {
    const result = taxService.calculateTax(
      [{ product_name: 'Test', unit_price: 2000, quantity: 1 }], true, 'Maharashtra'
    );
    expect(result.igst).toBeGreaterThan(0);
    expect(result.cgst).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Contact Form API & Email Notification', () => {
  test('POST /api/contact — missing/short fields → 400 with field errors', async () => {
    const res = await request(app)
      .post('/api/contact')
      .send({ name: 'A', email: 'not-an-email', message: 'Hi' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toHaveProperty('name');
    expect(res.body.fields).toHaveProperty('email');
    expect(res.body.fields).toHaveProperty('message');
  });

  test('POST /api/contact — valid payload → 200 success and persists when DB available', async () => {
    const insertMock = jest.fn().mockResolvedValue({ error: null });
    supabase.from.mockImplementationOnce(() => ({ insert: insertMock }));
    const res = await request(app)
      .post('/api/contact')
      .send({
        name: 'Ananya Sharma',
        email: 'ananya@example.com',
        subject: 'Size Guidance',
        message: 'Looking for sizing guidance on the Champagne Gold Zari Kurta Set.',
      });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(insertMock).toHaveBeenCalledTimes(1);
    expect(insertMock.mock.calls[0][0]).toMatchObject({
      name: 'Ananya Sharma',
      email: 'ananya@example.com',
      subject: 'Size Guidance',
    });
  });

  test('emailService.sendContactNotification escapes HTML and resolves cleanly', async () => {
    const emailService = require('../services/emailService');
    const spy = jest.spyOn(emailService, 'send').mockResolvedValueOnce({ success: true, simulated: true });
    const res = await emailService.sendContactNotification('owner@teyacollections.com', {
      name: '<script>alert(1)</script>',
      email: 'test@example.com',
      subject: 'Order & Query',
      message: 'Line 1\nLine 2',
    });
    expect(res.success).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    const callArg = spy.mock.calls[0][0];
    expect(callArg.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(callArg.html).not.toContain('<script>alert(1)</script>');
    spy.mockRestore();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Production CORS & Error Handling', () => {
  test('Allows canonical production domains even if CLIENT_URL differs', async () => {
    for (const origin of [
      'https://teyacollections.com',
      'https://www.teyacollections.com',
      'https://teyacollectionss.onrender.com',
    ]) {
      const res = await request(app)
        .options('/api/settings')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'GET');
      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
    }
  });

  test('Blocks untrusted origin with 403 and hides stack traces on Render', async () => {
    const prevRender = process.env.RENDER;
    const prevEnv = process.env.NODE_ENV;
    process.env.RENDER = 'true';
    process.env.NODE_ENV = 'development';
    try {
      const res = await request(app)
        .options('/api/settings')
        .set('Origin', 'https://untrusted-site.example.com')
        .set('Access-Control-Request-Method', 'GET');
      expect(res.status).toBe(403);
      expect(res.body.stack).toBeUndefined();
    } finally {
      if (prevRender === undefined) delete process.env.RENDER;
      else process.env.RENDER = prevRender;
      process.env.NODE_ENV = prevEnv;
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Razorpay Webhook Handler (/api/webhooks/razorpay)', () => {
  const crypto = require('crypto');
  const originalSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const testSecret = 'whsec_test_secret_1234567890';

  beforeEach(() => {
    process.env.RAZORPAY_WEBHOOK_SECRET = testSecret;
  });

  afterEach(() => {
    process.env.RAZORPAY_WEBHOOK_SECRET = originalSecret;
    jest.restoreAllMocks();
  });

  const signPayload = (body) =>
    crypto.createHmac('sha256', testSecret).update(body).digest('hex');

  test('Invalid webhook signature → 400', async () => {
    const raw = JSON.stringify({ id: 'evt_1', event: 'payment.captured', payload: {} });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', '0'.repeat(64))
      .send(raw);
    expect(res.status).toBe(400);
  });

  test('Duplicate webhook event → 200 without reprocessing', async () => {
    supabase.from.mockImplementationOnce(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: { id: 'wh-1', processed: true }, error: null }),
    }));
    const raw = JSON.stringify({ id: 'evt_dup_1', event: 'payment.captured', payload: {} });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signPayload(raw))
      .send(raw);
    expect(res.status).toBe(200);
    expect(res.body.duplicate).toBe(true);
  });

  test('Database failure during webhook processing → 500 so Razorpay retries', async () => {
    supabase.from.mockImplementationOnce(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({ data: null, error: { code: 'XX000', message: 'DB connection lost' } }),
    }));
    const raw = JSON.stringify({ id: 'evt_dberr_1', event: 'payment.captured', payload: {} });
    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signPayload(raw))
      .send(raw);
    expect(res.status).toBe(500);
  });

  test('Valid signed payment.captured event marks order paid & decrements stock', async () => {
    const orderUpdateMock = jest.fn(() => ({
      eq: jest.fn().mockReturnThis(),
      neq: jest.fn().mockReturnThis(),
      select: jest.fn().mockResolvedValue({ data: [{ id: 'ord-1' }], error: null }),
    }));
    const webhookUpdateMock = jest.fn(() => ({
      eq: jest.fn().mockResolvedValue({ error: null }),
    }));

    supabase.from.mockImplementation((table) => {
      if (table === 'webhook_events') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } }),
          upsert: jest.fn().mockResolvedValue({ error: null }),
          update: webhookUpdateMock,
        };
      }
      if (table === 'orders') {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          single: jest.fn().mockResolvedValue({
            data: {
              id: 'ord-1',
              status: 'payment_initiated',
              order_items: [{ product_id: 'prod-uuid-1', quantity: 2 }],
            },
            error: null,
          }),
          update: orderUpdateMock,
        };
      }
      return {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        single: jest.fn().mockResolvedValue({ data: null, error: null }),
      };
    });

    supabase.rpc.mockResolvedValueOnce({ data: null, error: null });

    const raw = JSON.stringify({
      id: 'evt_cap_1',
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_live_1', order_id: 'order_live_1' } } },
    });

    const res = await request(app)
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signPayload(raw))
      .send(raw);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(orderUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'paid', razorpay_payment_id: 'pay_live_1' })
    );
    expect(supabase.rpc).toHaveBeenCalledWith('decrement_stock', {
      p_product_id: 'prod-uuid-1',
      p_quantity: 2,
    });
  });
});
