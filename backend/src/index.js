require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const productRoutes   = require('./routes/products');
const categoryRoutes  = require('./routes/categories');
const orderRoutes     = require('./routes/orders');
const cartRoutes      = require('./routes/cart');
const adminRoutes     = require('./routes/admin');
const webhookRoutes   = require('./routes/webhooks');
const profileRoutes   = require('./routes/profiles');
const wishlistRoutes  = require('./routes/wishlist');
const reviewRoutes    = require('./routes/reviews');
const couponRoutes    = require('./routes/coupons');
const shippingRoutes  = require('./routes/shipping');
const settingsRoutes  = require('./routes/settings');
const contactRoutes   = require('./routes/contact');
const authRoutes      = require('./routes/auth');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 3001;

// Behind a cloud proxy (Render/Vercel/etc.) trust the first proxy hop so
// express-rate-limit reads the real client IP from X-Forwarded-For.
app.set('trust proxy', 1);

// ─── Security ────────────────────────────────────────────────
app.use(helmet());

// CORS allowlist — canonical production origins plus comma-separated CLIENT_URL overrides.
const CANONICAL_PROD_ORIGINS = [
  'https://teyacollections.com',
  'https://www.teyacollections.com',
  'https://teyacollections.onrender.com',
];
// Render injects the service's own public URL — trust it automatically so the
// allowlist never drifts from the real deploy hostname.
const RENDER_ORIGINS = [
  process.env.RENDER_EXTERNAL_URL,
  process.env.RENDER_EXTERNAL_HOSTNAME && `https://${process.env.RENDER_EXTERNAL_HOSTNAME}`,
]
  .filter(Boolean)
  .map((o) => o.replace(/\/+$/, ''));
const CLIENT_ORIGINS = (process.env.CLIENT_URL || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
const ALLOWED_ORIGINS = Array.from(new Set([...CANONICAL_PROD_ORIGINS, ...RENDER_ORIGINS, ...CLIENT_ORIGINS]));
// Any local dev origin on any port — Vite auto-increments the port when 5173 is busy.
const DEV_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const normalized = origin.replace(/\/+$/, '');
    const isProd = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
    if (ALLOWED_ORIGINS.includes(normalized)) return callback(null, true);
    if (!isProd && DEV_ORIGIN_RE.test(normalized)) return callback(null, true);
    const corsErr = new Error(`Not allowed by CORS: ${origin}`);
    corsErr.statusCode = 403;
    return callback(corsErr);
  },
  credentials: true,
}));

// ─── Rate Limiting ───────────────────────────────────────────
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});
app.use('/api/', limiter);

// Stricter limit for coupon validation — prevents brute-force enumeration
const couponLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many coupon attempts, please try again later.' },
});

// Stricter limit for order creation — prevents order flooding
const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many order attempts, please try again later.' },
});

// ─── Webhook route MUST come before body parser (raw body needed for HMAC) ──
app.use('/api/webhooks', webhookRoutes);

// ─── Body Parsers ────────────────────────────────────────────
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// ─── Logging ─────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// ─── Health Check ────────────────────────────────────────────
// Render's default health probe hits "/", so respond 200 there too.
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'teyacollections-api' });
});
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ─── API Routes ──────────────────────────────────────────────
app.use('/api/products',   productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/orders',     orderRoutes);
app.use('/api/cart',       cartRoutes);
app.use('/api/admin',      adminRoutes);
app.use('/api/profiles',   profileRoutes);
app.use('/api/wishlist',   wishlistRoutes);
app.use('/api/reviews',    reviewRoutes);
// Apply coupon rate limiter before coupon routes
app.use('/api/coupons/validate', couponLimiter);
app.use('/api/coupons',    couponRoutes);
// Apply order rate limiter to creation endpoint
app.use('/api/orders/create', orderLimiter);
app.use('/api/shipping',   shippingRoutes);
app.use('/api/settings',   settingsRoutes);
app.use('/api/contact',    contactRoutes);
app.use('/api/auth',       authRoutes);

// ─── 404 ─────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// ─── Error Handler ───────────────────────────────────────────
app.use(errorHandler);

// ─── Start ───────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🛍️  TeyaCollections API running on port ${PORT}`);
    console.log(`📦  Environment: ${process.env.NODE_ENV}`);
  });
}

module.exports = app;
