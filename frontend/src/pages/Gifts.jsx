import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import SEO from '../components/SEO';
import GiftCardTile from '../components/GiftCardTile';
import useCartStore from '../store/cartStore';
import {
  buildSecretSantaAutoCoupon,
  getSecretSantaTierStatus,
  splitCartSubtotals,
} from '../utils/currency';
import {
  BUDGET_COLLECTIONS,
  GIFT_CARDS,
  GIFT_GUIDE_POSTS,
  SECRET_SANTA_TIERS,
} from '../data/products';
import toast from 'react-hot-toast';
import './Gifts.css';

export default function GiftsPage() {
  const { items, appliedCoupon, setCoupon, syncAutoCoupon } = useCartStore();

  useEffect(() => {
    syncAutoCoupon();
  }, [syncAutoCoupon, items.length]);

  const { garmentSubtotal } = splitCartSubtotals(items);
  const { appliedTier, nextTier, amountNeeded, potentialDiscount } =
    getSecretSantaTierStatus(garmentSubtotal);

  return (
    <>
      <SEO
        title="Holiday Gifting & Secret Santa"
        description="Explore curated Teya Collections gifts under ₹999, ₹1,999 & ₹2,999 alongside Secret Santa E-Gift Cards, Spend More Save More savings tiers, and the January Early-Bird Pass."
        canonical="/gifts"
      />

      <div className="gifts-page">
        {/* Editorial Header */}
        <section className="gifts-header">
          <div className="container">
            <p className="gifts-eyebrow">Atelier Gifting Edit</p>
            <h1 className="gifts-title">Curated Gifts &amp; Privileges</h1>
            <p className="gifts-subtitle">
              Handcrafted silhouettes edited by budget, paired with instant Secret Santa E-Gift Cards and repeat-patron savings.
            </p>
            <nav className="gifts-subnav" aria-label="Gifting sections">
              <a href="#gift-budgets">By Budget</a>
              <span>·</span>
              <a href="#gift-cards">E-Gift Cards</a>
              <span>·</span>
              <a href="#spend-more">Privileges</a>
              <span>·</span>
              <a href="#gift-guides">Editorial Notes</a>
            </nav>
          </div>
        </section>

        {/* Budget Collections */}
        <section id="gift-budgets" className="gifts-section container">
          <div className="gifts-section__head">
            <span className="gifts-section__eyebrow">Gifting by Budget</span>
            <h2 className="gifts-section__title">Curated Price Edits</h2>
          </div>

          <div className="gifts-budget-grid">
            {BUDGET_COLLECTIONS.map((col) => (
              <Link key={col.id} to={`/collections/${col.slug}`} className="gifts-budget-card">
                <div className="gifts-budget-card__media">
                  {col.image_url ? (
                    <img src={col.image_url} alt={col.name} loading="lazy" />
                  ) : (
                    <div className="budget-pass-cover">
                      <span>TEYA COLLECTIONS</span>
                      <strong>E-GIFT PASSES</strong>
                      <small>₹500 &amp; ₹999</small>
                    </div>
                  )}
                </div>
                <div className="gifts-budget-card__body">
                  <span className="gifts-budget-card__eyebrow">
                    Under ₹{col.max_price.toLocaleString('en-IN')}
                  </span>
                  <h3>{col.name}</h3>
                  <p>{col.tagline}</p>
                  <span className="gifts-budget-card__cta">
                    Explore Collection <ArrowRight size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Secret Santa E-Gift Cards */}
        <section id="gift-cards" className="gifts-section gifts-section--ivory">
          <div className="container">
            <div className="gifts-section__head">
              <span className="gifts-section__eyebrow">Digital Concierge</span>
              <h2 className="gifts-section__title">Secret Santa E-Gift Cards</h2>
              <p className="gifts-section__desc">
                Delivered immediately upon Razorpay confirmation with a private single-use code ready to apply at checkout.
              </p>
            </div>

            <div className="gifts-ecard-grid">
              {GIFT_CARDS.map((card) => (
                <GiftCardTile key={card.id} card={card} />
              ))}
            </div>
          </div>
        </section>

        {/* Privileges: Spend More Save More + Early-Bird */}
        <section id="spend-more" className="gifts-section container">
          <div className="gifts-section__head">
            <span className="gifts-section__eyebrow">Seasonal Offers</span>
            <h2 className="gifts-section__title">Private Shopping Privileges</h2>
          </div>

          <div className="gifts-privileges-grid">
            <div className="gifts-privilege-panel">
              <span className="gifts-privilege-panel__tag">Code: SECRETSANTA</span>
              <h3>Spend More, Save More</h3>
              <p className="gifts-privilege-panel__intro">
                Applied automatically on qualifying garment bags at checkout.
              </p>

              <div className="gifts-tier-list">
                {SECRET_SANTA_TIERS.map((tier) => {
                  const active = garmentSubtotal >= tier.minAmount;
                  return (
                    <div key={tier.minAmount} className={`gifts-tier-row ${active ? 'is-active' : ''}`}>
                      <span>Orders ₹{tier.minAmount.toLocaleString('en-IN')} &amp; above</span>
                      <strong>{tier.percent}% Off</strong>
                    </div>
                  );
                })}
              </div>

              <p className="gifts-privilege-panel__status">
                {appliedTier ? (
                  <>
                    Current bag unlocks <strong>{appliedTier.percent}% off</strong> (−₹
                    {potentialDiscount.toLocaleString('en-IN')}).
                    {nextTier && ` Add ₹${amountNeeded.toLocaleString('en-IN')} for ${nextTier.percent}% off.`}
                  </>
                ) : (
                  <>Add ₹{amountNeeded.toLocaleString('en-IN')} in garments to unlock 10% off.</>
                )}
              </p>

              {appliedTier && appliedCoupon?.code !== 'SECRETSANTA' && (
                <button
                  type="button"
                  className="btn-outline gifts-privilege-btn"
                  onClick={() => {
                    setCoupon(buildSecretSantaAutoCoupon());
                    toast.success('SECRETSANTA coupon applied');
                  }}
                >
                  Apply SECRETSANTA
                </button>
              )}
            </div>

            <div className="gifts-privilege-panel">
              <span className="gifts-privilege-panel__tag">January New Arrivals</span>
              <h3>Early-Bird Loyalty Pass</h3>
              <p className="gifts-privilege-panel__intro">
                Every confirmed order receives a personal one-time <strong>15% Early-Bird Pass</strong>{' '}
                (<code>JANEB-...</code>) on confirmation and email for our January new-stock release (min. order ₹1,499, up to ₹1,500 off).
              </p>
              <p className="gifts-privilege-panel__note">
                Returning patrons may also apply launch code <code>JANLAUNCH15</code> directly at checkout.
              </p>
              <Link to="/shop" className="gifts-privilege-link">
                Browse Collection <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </section>

        {/* Editorial Notes / Gift Guides */}
        <section id="gift-guides" className="gifts-section gifts-section--ivory">
          <div className="container">
            <div className="gifts-section__head">
              <span className="gifts-section__eyebrow">Curator Notes</span>
              <h2 className="gifts-section__title">How to Gift Teya by Budget</h2>
            </div>

            <div className="gifts-guides-grid">
              {GIFT_GUIDE_POSTS.map((post) => (
                <article key={post.slug} id={post.slug} className="gifts-guide-card">
                  <span className="gifts-guide-card__badge">{post.badge}</span>
                  <h3 className="gifts-guide-card__title">{post.title}</h3>
                  <p className="gifts-guide-card__excerpt">{post.excerpt}</p>
                  <Link to={`/collections/${post.collectionSlug}`} className="gifts-guide-card__cta">
                    View Budget Edit <ArrowRight size={14} />
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
