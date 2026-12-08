import { useState, useEffect } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { ShieldCheck, Truck, ArrowRight, Lock, Loader2, AlertCircle, Tag, X } from 'lucide-react';
import toast from 'react-hot-toast';
import useCartStore from '../store/cartStore';
import useAuthStore from '../store/authStore';
import api from '../lib/axios';
import SEO from '../components/SEO';
import SecretSantaProgress from '../components/SecretSantaProgress';
import { buildSrcSet, handleImageError, CART_THUMB_SIZES } from '../utils/images';
import { getCouponDisplayPercent } from '../utils/currency';
import { buildSecretSantaAutoCoupon, computeCartPricing, validateAndBuildCoupon } from '../utils/couponHelper';
import './Checkout.css';

const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`);
    if (existing) {
      // Wait briefly if already in DOM (e.g. still loading from index.html), else attach listeners
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      setTimeout(() => resolve(Boolean(window.Razorpay)), 3000);
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function CheckoutPage() {
  const {
    items,
    clearCart,
    appliedCoupon,
    setCoupon,
    clearCoupon,
    syncAutoCoupon,
  } = useCartStore();
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  // Sync coupon from Cart route state if present, or auto-activate Secret Santa tiers
  const routeCoupon = location.state?.appliedCoupon || null;
  const [couponCode, setCouponCode] = useState(routeCoupon?.code || appliedCoupon?.code || '');
  const [couponLoading, setCouponLoading] = useState(false);

  useEffect(() => {
    if (routeCoupon && (!appliedCoupon || appliedCoupon.code !== routeCoupon.code)) {
      setCoupon(routeCoupon);
      setCouponCode(routeCoupon.code);
    } else {
      syncAutoCoupon();
    }
  }, [routeCoupon, syncAutoCoupon]); // eslint-disable-line react-hooks/exhaustive-deps

  // Store settings (shipping threshold/fee from backend)
  const [storeSettings, setStoreSettings] = useState({
    free_shipping_threshold: 999,
    default_shipping_fee: 149,
  });

  useEffect(() => {
    api.get('/settings').then((res) => {
      const d = res.data?.data || res.data;
      if (d?.free_shipping_threshold !== undefined) setStoreSettings(d);
    }).catch(() => { /* use defaults */ });
  }, []);

  const [shippingAddress, setShippingAddress] = useState({
    name: user?.user_metadata?.full_name || '',
    phone: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
  });

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const {
    subtotal,
    garmentSubtotal,
    giftCardSubtotal,
    isDigitalOnly,
    discountAmount,
    shipping,
    gstRate,
    gstInclusive,
    total,
  } = computeCartPricing(items, appliedCoupon, storeSettings);
  const activePercent = getCouponDisplayPercent(appliedCoupon, garmentSubtotal);

  const handleChange = (e) => {
    setShippingAddress({ ...shippingAddress, [e.target.name]: e.target.value });
  };

  const applyCodeDirect = async (rawCode) => {
    const code = String(rawCode || couponCode).trim().toUpperCase();
    if (!code) return;
    setCouponLoading(true);
    try {
      const couponObj = await validateAndBuildCoupon(code, items);
      setCoupon(couponObj);
      setCouponCode(couponObj.code);
      toast.success(`Coupon "${couponObj.code}" applied!`);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Invalid coupon code.');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleApplyCoupon = async (e) => {
    e?.preventDefault?.();
    await applyCodeDirect(couponCode);
  };

  const handleRemoveCoupon = () => {
    clearCoupon({ manualDismiss: true });
    setCouponCode('');
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    if (loading) return;
    if (items.length === 0) {
      toast.error('Your bag is empty');
      return;
    }

    const cleanAddress = {
      name: shippingAddress.name.trim(),
      phone: shippingAddress.phone.trim(),
      line1: shippingAddress.line1.trim(),
      line2: shippingAddress.line2.trim(),
      city: shippingAddress.city.trim(),
      state: shippingAddress.state.trim(),
      pincode: shippingAddress.pincode.trim(),
    };

    if (!cleanAddress.name || !cleanAddress.line1 || !cleanAddress.city || !cleanAddress.state) {
      const msg = 'Please complete all required delivery address fields.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    const normalizedPhone = cleanAddress.phone.replace(/[\s\-()]/g, '');
    if (!/^(?:\+?91)?[6-9]\d{9}$/.test(normalizedPhone)) {
      const msg = 'Please enter a valid 10-digit Indian mobile number.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (!/^\d{6}$/.test(cleanAddress.pincode)) {
      const msg = 'Please enter a valid 6-digit PIN code.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      // 1. Format order payload
      const payload = {
        items: items.map((item) => ({
          productId: item.id,
          quantity: item.quantity,
          size: item.size || null,
          color: item.color || null,
        })),
        shippingAddress: cleanAddress,
        couponCode: appliedCoupon?.code || null,
        paymentMethod: 'card',
      };

      // 2. Call backend order creation
      const res = await api.post('/orders/create', payload);
      const resData = res.data?.data || res.data;
      const orderId = resData.orderId;
      const rzpOrderId = resData.razorpayOrderId || resData.order_id;
      const { amount, currency, keyId, isSimulated } = resData;

      // 3. Simulated checkout allowed ONLY when explicitly returned by dev backend
      if (isSimulated === true) {
        toast('Simulating Razorpay payment gateway (dev mode)...', { icon: '💳' });

        setTimeout(async () => {
          try {
            const verifyRes = await api.post('/orders/verify', {
              orderId,
              razorpay_order_id: rzpOrderId,
              razorpay_payment_id: `pay_simulated_${Date.now()}`,
              razorpay_signature: 'sig_simulated_demo_mode',
            });
            const verifyData = verifyRes.data?.data || verifyRes.data;
            clearCart();
            toast.success('Order placed successfully!');
            navigate(`/order/confirm/${orderId}`, { state: { verification: verifyData } });
          } catch (simErr) {
            const simMsg = simErr.response?.data?.message || 'Simulated payment verification failed.';
            setErrorMsg(simMsg);
            toast.error(simMsg);
            setLoading(false);
          }
        }, 1000);
        return;
      }

      // 4. Validate Razorpay public key & checkout.js script readiness
      const razorpayKey = import.meta.env.VITE_RAZORPAY_KEY_ID || keyId;
      if (!razorpayKey || razorpayKey.includes('xxxx') || !rzpOrderId) {
        const msg = 'Payment gateway is temporarily unavailable. Please contact support.';
        setErrorMsg(msg);
        toast.error(msg);
        setLoading(false);
        return;
      }

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        const msg = 'Unable to load Razorpay Checkout. Please check your internet connection or disable ad blockers and try again.';
        setErrorMsg(msg);
        toast.error(msg);
        setLoading(false);
        return;
      }

      // 5. Open Standard Razorpay Checkout Modal (with server-computed amount & coupon metadata notes)
      const contactForRzp = normalizedPhone.startsWith('+91')
        ? normalizedPhone
        : normalizedPhone.length === 12 && normalizedPhone.startsWith('91')
          ? `+${normalizedPhone}`
          : normalizedPhone;

      const appliedDiscountInr = Number(resData.discount ?? discountAmount ?? 0);
      const effectiveCouponCode = resData.couponCode || (appliedDiscountInr > 0 ? appliedCoupon?.code : null);
      const shortRef = String(orderId).slice(0, 8).toUpperCase();
      const checkoutDescription = effectiveCouponCode
        ? `Order #${shortRef} • Coupon ${effectiveCouponCode} (−₹${Math.round(appliedDiscountInr)})`
        : `Order #${shortRef}`;

      const options = {
        key: razorpayKey,
        amount,
        currency: currency || 'INR',
        name: 'TEYA COLLECTIONS',
        description: checkoutDescription,
        order_id: rzpOrderId,
        notes: resData.notes || {
          internal_order_id: orderId,
          coupon_code: effectiveCouponCode || 'NONE',
          discount_inr: appliedDiscountInr.toFixed(2),
        },
        prefill: {
          name: cleanAddress.name,
          email: user?.email || undefined,
          contact: contactForRzp,
        },
        theme: {
          color: '#1A1A1A',
        },
        handler: async function (response) {
          const verifyToastId = toast.loading('Verifying secure payment signature...');
          try {
            const verifyRes = await api.post('/orders/verify', {
              orderId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });

            if (!verifyRes.data?.success) {
              throw new Error(verifyRes.data?.message || 'Payment verification failed');
            }

            const verifyData = verifyRes.data?.data || verifyRes.data;
            clearCart();
            toast.dismiss(verifyToastId);
            toast.success('Payment verified successfully!');
            navigate(`/order/confirm/${orderId}`, { state: { verification: verifyData } });
          } catch (verifyErr) {
            toast.dismiss(verifyToastId);
            console.error('Verification error:', verifyErr);
            const verifyMsg =
              verifyErr.response?.data?.message ||
              verifyErr.message ||
              'Payment verification failed. Please contact concierge support.';
            setErrorMsg(verifyMsg);
            toast.error(verifyMsg);
            setLoading(false);
          }
        },
        modal: {
          ondismiss: function () {
            setLoading(false);
            setErrorMsg('Payment was cancelled before completion. Click Pay Securely to try again.');
            toast('Payment window closed. Your order was not charged.', { icon: 'ℹ️' });
          },
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (response) {
        const errDesc =
          response?.error?.description ||
          response?.error?.reason ||
          'Payment failed. Please retry or use another payment method.';
        console.error('Razorpay payment.failed:', response?.error);
        setErrorMsg(`Payment failed: ${errDesc}`);
        toast.error(`Payment failed: ${errDesc}`);
        setLoading(false);
      });
      rzp.open();
      // Keep loading=true while modal stays open; re-enabled on ondismiss/failure
    } catch (err) {
      console.error('Checkout error:', err);
      const msg = err.response?.data?.message || err.message || 'Unable to initiate order. Please try again.';
      setErrorMsg(msg);
      toast.error(msg);
      setLoading(false);
    }
  };

  if (items.length === 0) {
    return (
      <>
        <SEO title="Checkout" canonical="/checkout" noIndex />
        <div className="container" style={{ textAlign: 'center', padding: '6rem 0' }}>
          <h2>Your wardrobe bag is empty</h2>
          <Link to="/shop" className="btn-primary" style={{ marginTop: '1.5rem' }}>
            Explore Collections
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <SEO title="Secure Checkout" canonical="/checkout" noIndex />
      <div className="checkout-page container">
        <div className="checkout-header">
          <h1 className="checkout-title">Express Checkout</h1>
          <div className="checkout-secure-badge">
            <Lock size={15} /> 256-Bit SSL Encrypted
          </div>
        </div>

        {errorMsg && (
          <div className="checkout-alert">
            <AlertCircle size={18} />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handlePayment} className="checkout-grid">
          {/* Left: Shipping Details */}
          <div className="checkout-form-section">
            <div className="checkout-card">
              <h2 className="card-title">1. Delivery Address</h2>
              <p className="card-sub">Please enter the destination address for bespoke courier delivery.</p>

              <div className="form-row">
                <div className="form-group">
                  <label>Recipient Full Name *</label>
                  <input
                    type="text"
                    name="name"
                    required
                    placeholder="e.g. Sabina Verma"
                    value={shippingAddress.name}
                    onChange={handleChange}
                  />
                </div>

                <div className="form-group">
                  <label>Contact Phone Number *</label>
                  <input
                    type="tel"
                    name="phone"
                    required
                    placeholder="+91 98765 43210"
                    value={shippingAddress.phone}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Street Address / Flat / Floor *</label>
                <input
                  type="text"
                  name="line1"
                  required
                  placeholder="Apartment 402, Signature Towers, Lotus Boulevard"
                  value={shippingAddress.line1}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label>Landmark / Suite (Optional)</label>
                <input
                  type="text"
                  name="line2"
                  placeholder="Near Club House"
                  value={shippingAddress.line2}
                  onChange={handleChange}
                />
              </div>

              <div className="form-row-3">
                <div className="form-group">
                  <label>City *</label>
                  <input
                    type="text"
                    name="city"
                    required
                    placeholder="Mumbai"
                    value={shippingAddress.city}
                    onChange={handleChange}
                  />
                </div>

                <div className="form-group">
                  <label>State *</label>
                  <input
                    type="text"
                    name="state"
                    required
                    placeholder="Maharashtra"
                    value={shippingAddress.state}
                    onChange={handleChange}
                  />
                </div>

                <div className="form-group">
                  <label>PIN Code *</label>
                  <input
                    type="text"
                    name="pincode"
                    required
                    placeholder="400001"
                    value={shippingAddress.pincode}
                    onChange={handleChange}
                  />
                </div>
              </div>
            </div>

            <div className="checkout-card">
              <h2 className="card-title">2. Payment Method</h2>
              <div className="payment-option selected">
                <div className="payment-radio" />
                <div className="payment-details">
                  <strong>Razorpay Standard Checkout</strong>
                  <p>UPI, Credit/Debit Cards (Visa, Mastercard, Amex), NetBanking, Cred & Wallets.</p>
                </div>
                <ShieldCheck size={20} color="#C9A96E" />
              </div>
            </div>
          </div>

          {/* Right: Order Review */}
          <div className="checkout-summary-section">
            <div className="checkout-summary-card">
              <h3 className="summary-title">Order Review</h3>

              <div className="checkout-items-list">
                {items.map((item) => (
                  <div key={`${item.id}-${item.size}-${item.color}`} className="checkout-item-mini">
                    <img
                      src={item.image_url || '/products/rust-embroidered-kurta-set/front.jpg'}
                      alt={item.name}
                      srcSet={buildSrcSet(item.image_url || '/products/rust-embroidered-kurta-set/front.jpg')}
                      sizes={CART_THUMB_SIZES}
                      onError={(e) => handleImageError(e, item.image_url || '/products/rust-embroidered-kurta-set/front.jpg')}
                    />
                    <div className="checkout-item-meta">
                      <span className="checkout-item-name">{item.name}</span>
                      <span className="checkout-item-variant">
                        Qty: {item.quantity} {item.size ? `| Size: ${item.size}` : ''}
                      </span>
                      <span className="checkout-item-price">
                        ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="summary-divider" />

              <SecretSantaProgress
                compact
                garmentSubtotal={garmentSubtotal}
                giftCardSubtotal={giftCardSubtotal}
                appliedCoupon={appliedCoupon}
                onApplySecretSanta={() => {
                  setCoupon(buildSecretSantaAutoCoupon());
                  setCouponCode('SECRETSANTA');
                  toast.success('Secret Santa tiered discount applied!');
                }}
              />

              <div className="summary-row">
                <span>Subtotal</span>
                <span>₹{subtotal.toLocaleString('en-IN')}</span>
              </div>

              <div className="summary-row">
                <span>{isDigitalOnly ? 'Digital Delivery' : 'Express Delivery'}</span>
                <span>{shipping === 0 ? <strong style={{ color: '#2D6A4F' }}>FREE</strong> : `₹${shipping}`}</span>
              </div>

              {/* Coupon input or badge
                 NOTE: NOT a <form> — it is a <div> to avoid nesting inside the
                 outer payment <form> which caused the blackout on Apply click */}
              {!appliedCoupon ? (
                <>
                  <div className="promo-form">
                    <div className="promo-input-wrap">
                      <Tag size={15} className="promo-icon" />
                      <input
                        type="text"
                        placeholder="Coupon or Gift Card code"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        onKeyDown={(e) => e.key === 'Enter' && handleApplyCoupon(e)}
                      />
                    </div>
                    <button
                      type="button"
                      className="promo-btn"
                      disabled={couponLoading}
                      onClick={handleApplyCoupon}
                    >
                      {couponLoading ? <Loader2 size={13} className="spinner" /> : 'Apply'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.45rem' }}>
                    {['SECRETSANTA', 'WELCOME10', 'JANLAUNCH15'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => applyCodeDirect(c)}
                        disabled={couponLoading}
                        style={{
                          fontSize: '0.68rem',
                          padding: '0.18rem 0.45rem',
                          border: '1px dashed #c9a96e',
                          borderRadius: '4px',
                          background: '#faf6ef',
                          color: '#5c4932',
                          cursor: 'pointer',
                        }}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="checkout-coupon-badge">
                  <span className="checkout-coupon-code">
                    <Tag size={13} /> {appliedCoupon.code}
                    {activePercent ? ` (${activePercent}% off)` : ''} — −₹{discountAmount.toLocaleString('en-IN')}
                  </span>
                  <button type="button" className="coupon-remove-btn" onClick={handleRemoveCoupon} aria-label="Remove coupon">
                    <X size={13} />
                  </button>
                </div>
              )}

              {discountAmount > 0 && (
                <div className="summary-row summary-discount">
                  <span>Coupon Savings</span>
                  <span style={{ color: '#2D6A4F', fontWeight: 700 }}>−₹{discountAmount.toLocaleString('en-IN')}</span>
                </div>
              )}

              {/* GST breakdown */}
              {garmentSubtotal > 0 && (
                <div className="checkout-gst-row">
                  <span>GST ({(gstRate * 100).toFixed(0)}% incl.)</span>
                  <span>₹{gstInclusive.toLocaleString('en-IN')}</span>
                </div>
              )}

              <div className="summary-divider" />

              <div className="summary-row summary-total">
                <span>Total Payable</span>
                <span>₹{total.toLocaleString('en-IN')}</span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary btn-block checkout-pay-btn"
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="spinner" />
                    Processing Order...
                  </>
                ) : (
                  <>
                    Pay Securely ₹{total.toLocaleString('en-IN')} <ArrowRight size={18} />
                  </>
                )}
              </button>

              <div className="checkout-trust-note">
                <Truck size={16} />
                <span>Free returns within 7 days. Authentic handcrafted luxury.</span>
              </div>
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
