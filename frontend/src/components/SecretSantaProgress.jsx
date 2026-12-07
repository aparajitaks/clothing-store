import { Gift, Sparkles, Check } from 'lucide-react';
import { getSecretSantaTierStatus } from '../utils/currency';
import './SecretSantaProgress.css';

export default function SecretSantaProgress({
  garmentSubtotal = 0,
  giftCardSubtotal = 0,
  appliedCoupon = null,
  onApplySecretSanta = null,
  compact = false,
  showEarlyBirdHint = true,
}) {
  const {
    tiers,
    appliedTier,
    nextTier,
    amountNeeded,
    progressPercent,
    potentialDiscount,
  } = getSecretSantaTierStatus(garmentSubtotal);

  const isSecretSantaApplied = appliedCoupon?.code === 'SECRETSANTA';

  return (
    <div className={`santa-progress ${compact ? 'santa-progress--compact' : ''}`}>
      <div className="santa-progress__header">
        <div className="santa-progress__title">
          <Gift size={compact ? 14 : 16} className="santa-progress__icon" />
          <span>Spend More, Save More</span>
        </div>
        {appliedTier ? (
          <span className="santa-progress__badge santa-progress__badge--active">
            <Check size={12} /> {appliedTier.percent}% OFF Unlocked
          </span>
        ) : (
          <span className="santa-progress__badge">Up to 20% OFF</span>
        )}
      </div>

      <div className="santa-progress__bar-wrap" role="progressbar" aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}>
        <div className="santa-progress__bar-fill" style={{ width: `${progressPercent}%` }} />
      </div>

      <div className="santa-progress__tiers">
        {tiers.map((tier) => {
          const unlocked = garmentSubtotal >= tier.minAmount;
          return (
            <div key={tier.minAmount} className={`santa-progress__tier ${unlocked ? 'is-unlocked' : ''}`}>
              <span className="santa-progress__tier-amt">₹{tier.minAmount.toLocaleString('en-IN')}</span>
              <span className="santa-progress__tier-pct">{tier.percent}% off</span>
            </div>
          );
        })}
      </div>

      <p className="santa-progress__status">
        {!appliedTier ? (
          <>
            Add <strong>₹{amountNeeded.toLocaleString('en-IN')}</strong> more in garments to unlock{' '}
            <strong>10% off</strong> with code <code>SECRETSANTA</code>.
          </>
        ) : nextTier ? (
          <>
            <strong>{appliedTier.percent}% off</strong>{' '}
            {isSecretSantaApplied ? 'active' : 'eligible'} (−₹{potentialDiscount.toLocaleString('en-IN')}). Add{' '}
            <strong>₹{amountNeeded.toLocaleString('en-IN')}</strong> in garments for{' '}
            <strong>{nextTier.percent}% off</strong>!
          </>
        ) : (
          <>
            Maximum <strong>20% off</strong> unlocked (−₹{potentialDiscount.toLocaleString('en-IN')})!
          </>
        )}
      </p>

      {giftCardSubtotal > 0 && garmentSubtotal === 0 && (
        <p className="santa-progress__note">
          E-Gift Cards ship free instantly and generate redeemable Secret Santa vouchers on payment.
        </p>
      )}

      {appliedTier && !isSecretSantaApplied && onApplySecretSanta && (
        <button
          type="button"
          className="santa-progress__apply-btn"
          onClick={onApplySecretSanta}
        >
          Apply SECRETSANTA ({appliedTier.percent}% Off)
        </button>
      )}

      {showEarlyBirdHint && (
        <div className="santa-progress__earlybird">
          <Sparkles size={13} />
          <span>Plus: Every order includes an Early-Bird Pass (15% off January new stock).</span>
        </div>
      )}
    </div>
  );
}
