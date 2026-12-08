import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Gift, Sparkles, ArrowRight, BookOpen, Tag, CheckCircle2 } from 'lucide-react';
import SEO from '../components/SEO';
import SecretSantaProgress from '../components/SecretSantaProgress';
import GiftCardTile from '../components/GiftCardTile';
import useCartStore from '../store/cartStore';
import { buildSecretSantaAutoCoupon, splitCartSubtotals } from '../utils/currency';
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

  const { garmentSubtotal, giftCardSubtotal } = splitCartSubtotals(items);

  return (
    <>
      <SEO
        title="Secret Santa Gifting, Gift Cards & Budget Collections"
        description="Shop curated Teya Collections gifts under ₹999, ₹1,999 & ₹2,999. Unlock Spend More Save More Secret Santa tiers (10%–20% off), E-Gift Cards, and an Early-Bird Pass for January new stock."
        canonical="/gifts"
      />

      <div className="gifts-page">
        {/* Hero */}
        <section className="gifts-hero">
          <div className="container">
            <span className="gifts-hero__eyebrow">
              <Gift size={14} /> Secret Santa & Festive Gifting Concierge
            </span>
            <h1 className="gifts-hero__title">Curated Gifts & Seasonal Privileges</h1>
            <p className="gifts-hero__sub">
              Whether you are shopping an under-₹999 office exchange or pairing heirloom silks, unlock tiered
              Secret Santa savings now and lock in a personal <strong>15% Early-Bird Pass</strong> for our January new stock drop.
            </p>
            <div className="gifts-hero__pills">
              <a href="#gift-budgets" className="gifts-hero__pill">By Budget</a>
              <a href="#gift-cards" className="gifts-hero__pill">Secret Santa E-Cards</a>
              <a href="#spend-more" className="gifts-hero__pill">Spend More, Save More</a>
              <a href="#gift-guides" className="gifts-hero__pill">Gift Guide Posts</a>
            </div>
          </div>
        </section>

        {/* Early-Bird + Spend More Save More */}
        <section id="spend-more" className="gifts-section container">
          <div className="gifts-perks-grid">
            <div className="gifts-earlybird-box">
              <div className="gifts-earlybird-box__eyebrow">
                <Sparkles size={14} /> Early-Bird Pass For Repeat Patrons
              </div>
              <h2>Order Today, Save 15% on January’s New Stock</h2>
              <p>
                Every order confirmed through Razorpay Checkout automatically generates your unique{' '}
                <code>JANEB-...</code> Early-Bird Pass (15% off up to ₹1,500 on our upcoming January new
                arrivals, valid through Feb 15, 2027). Or use launch promo <code>JANLAUNCH15</code> on ₹1,499+.
              </p>
              <div className="gifts-earlybird-box__actions">
                <Link to="/shop" className="btn-primary">
                  Shop Current Kurtas <ArrowRight size={16} />
                </Link>
              </div>
            </div>

            <div className="gifts-santa-box">
              <div className="gifts-santa-box__head">
                <Tag size={15} />
                <span>Secret Santa Tiers • Code: SECRETSANTA</span>
              </div>
              <div className="gifts-tier-cards">
                {SECRET_SANTA_TIERS.map((tier) => (
                  <div
                    key={tier.minAmount}
                    className={`gifts-tier-card ${garmentSubtotal >= tier.minAmount ? 'is-active' : ''}`}
                  >
                    <strong>{tier.percent}% OFF</strong>
                    <span>Spend ₹{tier.minAmount.toLocaleString('en-IN')}+</span>
                  </div>
                ))}
              </div>
              <SecretSantaProgress
                garmentSubtotal={garmentSubtotal}
                giftCardSubtotal={giftCardSubtotal}
                appliedCoupon={appliedCoupon}
                showEarlyBirdHint={false}
                onApplySecretSanta={() => {
                  setCoupon(buildSecretSantaAutoCoupon());
                  toast.success('SECRETSANTA coupon applied to your bag!');
                }}
              />
            </div>
          </div>
        </section>

        {/* Budget Collections */}
        <section id="gift-budgets" className="gifts-section gifts-section--tinted">
          <div className="container">
            <div className="gifts-section__head">
              <span className="gifts-section__eyebrow">Thoughtful Curation</span>
              <h2 className="gifts-section__title">Shop Gift Collections by Budget</h2>
              <p className="gifts-section__desc">
                Handpicked price-sorted pages designed to make Secret Santa and festive gifting effortless.
              </p>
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
                    <span className="gifts-budget-card__cap">Under ₹{col.max_price.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="gifts-budget-card__body">
                    <h3>{col.name}</h3>
                    <p>{col.tagline}</p>
                    <span className="gifts-budget-card__cta">
                      Explore Edit <ArrowRight size={15} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Secret Santa E-Gift Cards */}
        <section id="gift-cards" className="gifts-section container">
          <div className="gifts-section__head">
            <span className="gifts-section__eyebrow">Instant Digital Delivery</span>
            <h2 className="gifts-section__title">Secret Santa E-Gift Cards</h2>
            <p className="gifts-section__desc">
              Pay seamlessly with Razorpay UPI, Card or NetBanking and receive an instant redeemable voucher code on your confirmation screen and email.
            </p>
          </div>

          <div className="gifts-ecard-grid">
            {GIFT_CARDS.map((card) => (
              <GiftCardTile key={card.id} card={card} />
            ))}
          </div>
        </section>

        {/* Curated Gift Guide Posts */}
        <section id="gift-guides" className="gifts-section gifts-section--tinted">
          <div className="container">
            <div className="gifts-section__head">
              <span className="gifts-section__eyebrow">
                <BookOpen size={13} /> Editorial Gift Guides
              </span>
              <h2 className="gifts-section__title">How to Gift Teya by Budget</h2>
              <p className="gifts-section__desc">
                Concierge-authored notes helping shoppers match Secret Santa budgets, sizes, and savings tiers.
              </p>
            </div>

            <div className="gifts-guides-grid">
              {GIFT_GUIDE_POSTS.map((post) => (
                <article key={post.slug} id={post.slug} className="gifts-guide-card">
                  <div className="gifts-guide-card__top">
                    <span className="gifts-guide-card__badge">{post.badge}</span>
                    <span className="gifts-guide-card__time">{post.readTime}</span>
                  </div>
                  <h3 className="gifts-guide-card__title">{post.title}</h3>
                  <p className="gifts-guide-card__excerpt">{post.excerpt}</p>
                  <ul className="gifts-guide-card__list">
                    {post.highlights.map((h) => (
                      <li key={h}>
                        <CheckCircle2 size={14} /> <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                  <Link to={`/collections/${post.collectionSlug}`} className="gifts-guide-card__cta">
                    Shop This Budget Edit <ArrowRight size={15} />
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
