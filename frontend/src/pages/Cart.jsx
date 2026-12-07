import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2, Plus, Minus, ArrowRight, ShieldCheck, ShoppingBag, Tag, Loader2, X, CheckCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import useCartStore from '../store/cartStore';
import api from '../lib/axios';
import SEO from '../components/SEO';
import SecretSantaProgress from '../components/SecretSantaProgress';
import { buildSrcSet, handleImageError, CART_THUMB_SIZES } from '../utils/images';
import { getCouponDisplayPercent, isGiftCardItem } from '../utils/currency';
import { buildSecretSantaAutoCoupon, computeCartPricing, validateAndBuildCoupon } from '../utils/couponHelper';
import './Cart.css';

export default function CartPage() {
  const {
    items,
    updateQuantity,
    removeItem,
    clearCart,
    appliedCoupon,
    setCoupon,
    clearCoupon,
    syncAutoCoupon,
  } = useCartStore();
  const navigate = useNavigate();

  const [promoCode, setPromoCode] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [storeSettings, setStoreSettings] = useState({
    free_shipping_threshold: 999,
    default_shipping_fee: 149,
  });

  useEffect(() => {
    syncAutoCoupon();
  }, [syncAutoCoupon, items.length]);

  useEffect(() => {
    api.get('/settings').then((res) => {
      const d = res.data?.data || res.data;
      if (d?.free_shipping_threshold !== undefined) setStoreSettings(d);
    }).catch(() => { /* use defaults */ });
  }, []);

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

  const applyCodeDirect = async (codeToApply) => {
    const cleanCode = String(codeToApply || promoCode).trim().toUpperCase();
    if (!cleanCode) return;

    setCouponLoading(true);
    try {
      const couponObj = await validateAndBuildCoupon(cleanCode, items);
      setCoupon(couponObj);
      setPromoCode(couponObj.code);
      toast.success(`Coupon "${couponObj.code}" applied!`);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Invalid or expired coupon code.';
      toast.error(msg);
    } finally {
      setCouponLoading(false);
    }
  };

  const handleApplyPromo = async (e) => {
    e.preventDefault();
    await applyCodeDirect(promoCode);
  };

  const handleRemoveCoupon = () => {
    clearCoupon({ manualDismiss: true });
    setPromoCode('');
    toast('Coupon removed', { icon: '🏷️' });
  };

  if (items.length === 0) {
    return (
      <>
        <SEO title="Your Bag" canonical="/cart" noIndex />
        <div className="cart-page-empty container">
          <ShoppingBag size={56} strokeWidth={1} />
          <h2>Your Wardrobe Bag is Empty</h2>
          <p>Explore our latest creations crafted from pure natural fabrics.</p>
          <Link to="/shop" className="btn-primary">
            Discover The Collection <ArrowRight size={18} />
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <SEO title="Your Bag" canonical="/cart" noIndex />
      <div className="cart-page container">
        <div className="cart-header">
          <h1 className="cart-title">Your Wardrobe Bag</h1>
          <span className="cart-count">({items.reduce((s, i) => s + i.quantity, 0)} Items)</span>
        </div>

        <div className="cart-grid">
          {/* Items List */}
          <div className="cart-items-wrapper">
            <div className="cart-table-head">
              <span>Garment</span>
              <span>Quantity</span>
              <span>Total</span>
            </div>

            <div className="cart-items-list">
              {items.map((item) => {
                const key = `${item.id}-${item.size || ''}-${item.color || ''}`;
                return (
                  <div key={key} className="cart-row">
                    <div className="cart-row__product">
                      <img
                        src={item.image_url || '/products/rust-embroidered-kurta-set/front.jpg'}
                        alt={item.name}
                        className="cart-row__img"
                        srcSet={buildSrcSet(item.image_url || '/products/rust-embroidered-kurta-set/front.jpg')}
                        sizes={CART_THUMB_SIZES}
                        onError={(e) => handleImageError(e, item.image_url || '/products/rust-embroidered-kurta-set/front.jpg')}
                      />
                      <div className="cart-row__meta">
                        <Link
                          to={isGiftCardItem(item) ? '/gifts#gift-cards' : `/product/${item.slug}`}
                          className="cart-row__name"
                        >
                          {item.name}
                        </Link>
                        {(item.size || item.color) && (
                          <div className="cart-row__variants">
                            {item.size && <span>Size: {item.size}</span>}
                            {item.color && <span>Color: {item.color}</span>}
                          </div>
                        )}
                        <div className="cart-row__price-wrap">
                          <span className="cart-row__unit-price">
                            ₹{Number(item.price).toLocaleString('en-IN')}
                          </span>
                          {item.compare_price && item.compare_price > item.price && (
                            <span className="cart-row__compare-price">
                              ₹{Number(item.compare_price).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                        <button
                          onClick={() => removeItem(item.id, item.size, item.color)}
                          className="cart-row__delete-mobile"
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="cart-row__quantity">
                      <div className="quantity-stepper">
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity - 1, item.size, item.color)}
                          disabled={item.quantity <= 1}
                        >
                          <Minus size={14} />
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity + 1, item.size, item.color)}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="cart-row__subtotal">
                      <span>₹{(item.price * item.quantity).toLocaleString('en-IN')}</span>
                      <button
                        onClick={() => removeItem(item.id, item.size, item.color)}
                        className="cart-row__delete"
                        aria-label="Remove item"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="cart-footer-actions">
              <Link to="/shop" className="continue-shopping">
                ← Continue Shopping
              </Link>
              <button onClick={clearCart} className="clear-cart-btn">
                Clear Bag
              </button>
            </div>
          </div>

          {/* Order Summary Box */}
          <div className="cart-summary-wrapper">
            <div className="cart-summary">
              <h3 className="summary-title">Order Summary</h3>

              <SecretSantaProgress
                garmentSubtotal={garmentSubtotal}
                giftCardSubtotal={giftCardSubtotal}
                appliedCoupon={appliedCoupon}
                onApplySecretSanta={() => {
                  setCoupon(buildSecretSantaAutoCoupon());
                  toast.success('Secret Santa tiered discount applied!');
                }}
              />

              <div className="summary-row">
                <span>Bag Subtotal</span>
                <span>₹{subtotal.toLocaleString('en-IN')}</span>
              </div>

              <div className="summary-row">
                <span>{isDigitalOnly ? 'Digital Delivery' : 'Express Delivery'}</span>
                <span>{shipping === 0 ? <strong style={{ color: '#2D6A4F' }}>FREE</strong> : `₹${shipping}`}</span>
              </div>

              {discountAmount > 0 && (
                <div className="summary-row summary-discount">
                  <span>
                    Coupon ({appliedCoupon?.code}
                    {activePercent ? ` · ${activePercent}% off` : ''})
                  </span>
                  <span>−₹{discountAmount.toLocaleString('en-IN')}</span>
                </div>
              )}

              {/* GST Breakdown */}
              {garmentSubtotal > 0 && (
                <div className="summary-gst-box">
                  <div className="summary-row summary-gst">
                    <span>GST ({(gstRate * 100).toFixed(0)}% incl.)</span>
                    <span>₹{gstInclusive.toLocaleString('en-IN')}</span>
                  </div>
                  <p className="gst-note">Prices are GST-inclusive as per Indian tax law.</p>
                </div>
              )}

              <div className="summary-divider" />

              {/* Promo code form */}
              {!appliedCoupon ? (
                <>
                  <form onSubmit={handleApplyPromo} className="promo-form">
                    <div className="promo-input-wrap">
                      <Tag size={16} className="promo-icon" />
                      <input
                        type="text"
                        placeholder="Enter coupon or Gift Card code"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      />
                    </div>
                    <button type="submit" className="promo-btn" disabled={couponLoading}>
                      {couponLoading ? <Loader2 size={14} className="spinner" /> : 'Apply'}
                    </button>
                  </form>
                  <div className="promo-quick-picks" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' }}>
                    {['SECRETSANTA', 'WELCOME10', 'JANLAUNCH15'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => applyCodeDirect(c)}
                        disabled={couponLoading}
                        style={{
                          fontSize: '0.7rem',
                          padding: '0.2rem 0.5rem',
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
                <div className="coupon-applied-badge">
                  <div className="coupon-applied-left">
                    <CheckCircle size={16} color="#2D6A4F" />
                    <div>
                      <span className="coupon-code-text">
                        {appliedCoupon.code}
                        {activePercent ? ` (${activePercent}% OFF)` : ''}
                      </span>
                      <span className="coupon-desc-text">
                        {discountAmount > 0
                          ? `Saving ₹${discountAmount.toLocaleString('en-IN')} at checkout`
                          : appliedCoupon.description}
                      </span>
                    </div>
                  </div>
                  <button className="coupon-remove-btn" onClick={handleRemoveCoupon} aria-label="Remove coupon">
                    <X size={14} />
                  </button>
                </div>
              )}

              <div className="summary-divider" />

              <div className="summary-row summary-total">
                <span>Total Payable</span>
                <span>₹{total.toLocaleString('en-IN')}</span>
              </div>

              <button
                onClick={() => navigate('/checkout', { state: { appliedCoupon, discountAmount } })}
                className="btn-primary btn-block summary-checkout-btn"
              >
                Proceed to Secure Checkout <ArrowRight size={18} />
              </button>

              <div className="summary-secure">
                <ShieldCheck size={18} />
                <span>Encrypted 256-bit checkout with Razorpay</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
