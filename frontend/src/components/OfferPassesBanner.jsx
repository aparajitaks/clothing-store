import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Check, Sparkles, Gift, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import './OfferPassesBanner.css';

export default function OfferPassesBanner({
  earlyBirdCoupon = null,
  giftCards = [],
  appliedCoupon = null,
  discount = 0,
}) {
  const [copiedCode, setCopiedCode] = useState(null);

  const handleCopy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(`Copied code "${code}"`);
      setTimeout(() => setCopiedCode(null), 2200);
    } catch {
      toast.error('Unable to copy automatically — please select and copy the code.');
    }
  };

  const hasGiftCards = Array.isArray(giftCards) && giftCards.length > 0;
  if (!earlyBirdCoupon?.code && !hasGiftCards && !(appliedCoupon && Number(discount) > 0)) {
    return null;
  }

  return (
    <div className="offer-passes-stack">
      {appliedCoupon && Number(discount) > 0 && (
        <div className="offer-pass-savings">
          Applied Promo <strong>{appliedCoupon}</strong> saved{' '}
          <strong>₹{Number(discount).toLocaleString('en-IN')}</strong> at checkout
        </div>
      )}

      {hasGiftCards && (
        <div className="gift-cards-issued">
          <div className="gift-cards-issued__header">
            <Gift size={16} />
            <span>Your Secret Santa E-Gift Cards ({giftCards.length})</span>
          </div>
          <p className="gift-cards-issued__sub">
            Share these unique codes with your recipients — they can apply them directly in Cart or Razorpay Checkout.
          </p>
          <div className="gift-cards-issued__list">
            {giftCards.map((gc) => (
              <div key={gc.code} className="gift-card-voucher">
                <div>
                  <span className="gift-card-voucher__name">{gc.name}</span>
                  <strong className="gift-card-voucher__amt">
                    ₹{Number(gc.amount || 0).toLocaleString('en-IN')} Value
                  </strong>
                </div>
                <div className="gift-card-voucher__right">
                  <code className="gift-card-voucher__code" data-testid="issued-gift-card-code">
                    {gc.code}
                  </code>
                  <button
                    type="button"
                    className="gift-card-voucher__copy"
                    onClick={() => handleCopy(gc.code)}
                  >
                    {copiedCode === gc.code ? <Check size={13} /> : <Copy size={13} />}
                    {copiedCode === gc.code ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {earlyBirdCoupon?.code && (
        <div className="early-bird-card">
          <div className="early-bird-card__head">
            <span className="early-bird-card__eyebrow">
              <Sparkles size={13} /> Early-Bird Loyalty Reward Unlocked
            </span>
            <span className="early-bird-card__pct">
              {earlyBirdCoupon.discount_percent || 15}% OFF
            </span>
          </div>

          <h3 className="early-bird-card__title">January New Stock Early-Bird Pass</h3>
          <p className="early-bird-card__desc">
            {earlyBirdCoupon.description ||
              'Thank you for shopping with Teya Collections! Use this personal single-use coupon on our January launch stock (min. order ₹1,499, up to ₹1,500 off).'}
          </p>

          <div className="early-bird-card__code-row">
            <code className="early-bird-card__code" data-testid="early-bird-code">
              {earlyBirdCoupon.code}
            </code>
            <button
              type="button"
              className="early-bird-card__copy"
              onClick={() => handleCopy(earlyBirdCoupon.code)}
            >
              {copiedCode === earlyBirdCoupon.code ? (
                <>
                  <Check size={14} /> Copied
                </>
              ) : (
                <>
                  <Copy size={14} /> Copy Code
                </>
              )}
            </button>
          </div>

          <div className="early-bird-card__foot">
            <span>Valid until Feb 15, 2027 • Single-use per customer</span>
            <Link to="/collections/new-arrivals" className="early-bird-card__link">
              Preview New Arrivals <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
