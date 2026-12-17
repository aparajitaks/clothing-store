import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight, Truck, Sparkles, RefreshCw, ShieldCheck, Gift } from 'lucide-react';
import { motion } from 'framer-motion';
import ProductCard from '../components/ProductCard';
import { supabase } from '../lib/supabase';
import api from '../lib/axios';
import SEO, { buildOrganizationSchema } from '../components/SEO';
import { DEFAULT_PRODUCTS, BUDGET_COLLECTIONS, sanitizeCatalogProducts } from '../data/products';
import { buildSrcSet, handleImageError, CATEGORY_TILE_SIZES } from '../utils/images';
import './Home.css';

// Active launch products
const FALLBACK_FEATURED = DEFAULT_PRODUCTS;

// Category tiles using real product images
const BIBA_CATEGORIES = [
  {
    name: 'Kurta Sets',
    slug: 'kurta-sets',
    subtitle: 'Matching Palazzos & Dupattas',
    image: '/products/rust-embroidered-kurta-set/front.jpg',
  },
  {
    name: 'Kurtas & Tops',
    slug: 'everyday-kurtas',
    subtitle: 'Everyday Straight & A-Line',
    image: '/products/navy-rose-embroidered-kurta-set/front.jpg',
  },
  {
    name: 'Festive Wear',
    slug: 'festive-kurtas',
    subtitle: 'Zari, Dabka & Organza',
    image: '/products/champagne-gold-zari-kurta-set/front.jpg',
  },
  {
    name: 'Artisan Prints',
    slug: 'printed-kurtas',
    subtitle: 'Hand-Block & Kalamkari Weaves',
    image: '/products/fuchsia-floral-block-print-kurta-set/front.jpg',
  },
];

// Seasonal storefront offer: festive tiers run until Christmas (Dec 25),
// then switch to the New Year "flat 50% off" campaign from Dec 26 onwards.
function getSeasonalOffer(now = new Date()) {
  const christmasEnd = new Date(now.getFullYear(), 11, 25, 23, 59, 59, 999);
  return now > christmasEnd ? 'newyear' : 'festive';
}


export default function HomePage() {
  const [featuredProducts, setFeaturedProducts] = useState(FALLBACK_FEATURED);
  const [loading, setLoading] = useState(true);
  const seasonalOffer = getSeasonalOffer();

  useEffect(() => {
    async function loadFeatured() {
      try {
        const res = await api.get('/products?featured=true&limit=8');
        const apiProducts = sanitizeCatalogProducts(res.data?.data?.products ?? res.data?.data);
        if (apiProducts.length > 0) {
          setFeaturedProducts(apiProducts);
          return;
        }

        const { data, error } = await supabase
          .from('products')
          .select('*, categories(name, slug)')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(25);

        const cleanDb = sanitizeCatalogProducts(data).slice(0, 8);
        if (!error && cleanDb.length > 0) {
          setFeaturedProducts(cleanDb);
        }
      } catch (e) {
        console.warn('Using fallback kurta products:', e.message);
      } finally {
        setLoading(false);
      }
    }
    loadFeatured();
  }, []);

  return (
    <>
      <SEO
        title="Teya Collections"
        canonical="/"
        jsonLd={buildOrganizationSchema()}
      />

      <div className="biba-home">

        {/* ── 1. HERO CAMPAIGN BANNER ────────────────────────────── */}
        <section className="biba-hero">
          <picture className="biba-hero__picture">
            <source
              media="(max-width: 768px)"
              srcSet={buildSrcSet('/products/rust-embroidered-kurta-set/front.jpg')}
            />
            <img
              src="/products/rust-embroidered-kurta-set/front.jpg"
              srcSet={buildSrcSet('/products/rust-embroidered-kurta-set/front.jpg')}
              sizes="(max-width: 768px) 100vw, 52vw"
              onError={(e) => handleImageError(e, '/products/rust-embroidered-kurta-set/front.jpg')}
              alt="TEYA COLLECTIONS Rust Embroidered Kurta Set"
              className="biba-hero__image"
            />
          </picture>

          <div className="biba-hero__overlay">
            <div className="container biba-hero__content-wrap">
              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8 }}
                className="biba-hero__card"
              >
                <span className="biba-hero__eyebrow">Autumn Winter Collection</span>
                <h1 className="biba-hero__title">
                  Discover The New Season<br />Of Elegance
                </h1>
                <p className="biba-hero__desc">
                  Curated handlooms, regal chanderi weaves, and master-tailored silhouettes designed for festive grace and timeless comfort.
                </p>
                <div className="biba-hero__actions">
                  <Link to="/collections/new-arrivals" className="biba-btn biba-btn--primary">
                    Explore New Arrivals <ArrowRight size={16} />
                  </Link>
                  <Link to="/category/kurta-sets" className="biba-btn biba-btn--outline">
                    Shop Kurta Sets
                  </Link>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* ── 2. EXPLORE BY CATEGORY GRID ────────────────────────── */}
        <section className="biba-section biba-categories-section container">
          <div className="biba-section-head text-center">
            <span className="biba-section-tag">Curated Collections</span>
            <h2 className="biba-section-title">Explore By Category</h2>
            <div className="biba-section-divider" />
          </div>

          <div className="biba-cat-grid">
            {BIBA_CATEGORIES.map((cat, i) => (
              <motion.div
                key={cat.name}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08, duration: 0.5 }}
                className="biba-cat-card"
              >
                <Link to={`/category/${cat.slug}`} className="biba-cat-card__link">
                  <div className="biba-cat-card__img-box">
                    <img
                      src={cat.image}
                      alt={cat.name}
                      loading={i < 2 ? 'eager' : 'lazy'}
                      decoding="async"
                      srcSet={buildSrcSet(cat.image)}
                      sizes={CATEGORY_TILE_SIZES}
                      onError={(e) => handleImageError(e, cat.image)}
                    />
                  </div>
                  <div className="biba-cat-card__meta">
                    <h3 className="biba-cat-card__name">{cat.name}</h3>
                    <p className="biba-cat-card__sub">{cat.subtitle}</p>
                    <span className="biba-cat-card__cta">Explore <ChevronRight size={14} /></span>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        </section>

        {/* ── 3. DUAL EDITORIAL SPOTLIGHT ──────────────────────────── */}
        <section className="biba-section biba-spotlight container">
          <div className="biba-spotlight__grid">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
              className="biba-spotlight__col"
            >
              <Link to="/category/festive-kurtas" className="biba-spotlight__card">
                <div className="biba-spotlight__img-box">
                  <img
                    src="/products/scarlet-red-kashmiri-embroidered-kurta-set/front.jpg"
                    alt="The Celebratory Edit"
                    loading="lazy"
                    decoding="async"
                    srcSet={buildSrcSet('/products/scarlet-red-kashmiri-embroidered-kurta-set/front.jpg')}
                    sizes="(max-width: 768px) 100vw, 50vw"
                    onError={(e) => handleImageError(e, '/products/scarlet-red-kashmiri-embroidered-kurta-set/front.jpg')}
                  />
                  <div className="biba-spotlight__overlay" />
                </div>
                <div className="biba-spotlight__content">
                  <span className="biba-spotlight__tag">Festive Grandeur</span>
                  <h3 className="biba-spotlight__title">The Celebratory Edit</h3>
                  <p className="biba-spotlight__desc">
                    Zari embroidery, rich jewel tones, and opulent fabrics crafted for unforgettable celebrations.
                  </p>
                  <span className="biba-spotlight__btn">Shop Festive <ArrowRight size={16} /></span>
                </div>
              </Link>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
              className="biba-spotlight__col"
            >
              <Link to="/category/everyday-kurtas" className="biba-spotlight__card">
                <div className="biba-spotlight__img-box">
                  <img
                    src="/products/sage-olive-mirrorwork-kurta-set/front.jpg"
                    alt="Contemporary Silhouettes"
                    loading="lazy"
                    decoding="async"
                    srcSet={buildSrcSet('/products/sage-olive-mirrorwork-kurta-set/front.jpg')}
                    sizes="(max-width: 768px) 100vw, 50vw"
                    onError={(e) => handleImageError(e, '/products/sage-olive-mirrorwork-kurta-set/front.jpg')}
                  />
                  <div className="biba-spotlight__overlay" />
                </div>
                <div className="biba-spotlight__content">
                  <span className="biba-spotlight__tag">Modern Craft</span>
                  <h3 className="biba-spotlight__title">Contemporary Silhouettes</h3>
                  <p className="biba-spotlight__desc">
                    Relaxed cuts, breathable handspun linens, and effortless grace for everyday sophistication.
                  </p>
                  <span className="biba-spotlight__btn">Shop Contemporary <ArrowRight size={16} /></span>
                </div>
              </Link>
            </motion.div>
          </div>
        </section>


        <section className="biba-section biba-featured container">
          <div className="biba-section-head flex-between">
            <div>
              <span className="biba-section-tag">Fresh On The Looms</span>
              <h2 className="biba-section-title">New Arrivals</h2>
            </div>
            <Link to="/collections/new-arrivals" className="biba-view-all">
              View All <ArrowRight size={16} />
            </Link>
          </div>

          <div className="products-grid">
            {featuredProducts.map((product, i) => (
              <ProductCard key={product.id} product={product} priority={i < 4} />
            ))}
          </div>
        </section>

        {/* ── 5. FULL-WIDTH MID-PAGE EDITORIAL BANNER ─────────────── */}
        <section className="biba-mid-banner">
          <picture className="biba-mid-banner__picture">
            <img
              src="/products/champagne-gold-zari-kurta-set/front.jpg"
              srcSet={buildSrcSet('/products/champagne-gold-zari-kurta-set/front.jpg')}
              sizes="(max-width: 768px) 100vw, 48vw"
              onError={(e) => handleImageError(e, '/products/champagne-gold-zari-kurta-set/front.jpg')}
              alt="Champagne Gold Zari Embroidered Kurta Set"
              loading="lazy"
            />
          </picture>

          <div className="biba-mid-banner__overlay">
            <div className="container">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="biba-mid-banner__content"
              >
                <span className="biba-mid-banner__tag">The Heritage Atelier</span>
                <h2 className="biba-mid-banner__title">Mastery in Every Thread</h2>
                <p className="biba-mid-banner__desc">
                  Honoring the artisanal heritage of Indian textiles — handspun natural fibers, authentic hand-block motifs, and generational tailoring.
                </p>
                <Link to="/about" className="biba-btn biba-btn--primary">
                  Explore The Craft <ArrowRight size={16} />
                </Link>
              </motion.div>
            </div>
          </div>
        </section>


        {/* ── 7b. SECRET SANTA & BUDGET GIFTING HUB ──────────────── */}
        <section className="biba-section biba-gifting container">
          <div className={`biba-gifting__banner biba-gifting__banner--flash${seasonalOffer === 'newyear' ? ' biba-gifting__banner--newyear' : ''}`}>
            <span className="biba-gifting__ribbon">
              {seasonalOffer === 'newyear' ? 'New Year · 50% Off' : 'Ends Christmas · 25 Dec'}
            </span>
            <div className="biba-gifting__banner-text">
              <span className="biba-section-eyebrow">
                <Gift size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                {seasonalOffer === 'newyear' ? 'New Year Celebration' : 'Festive Gifting & Loyalty Perks'}
              </span>
              {seasonalOffer === 'newyear' ? (
                <>
                  <h2 className="biba-section-title" style={{ marginBottom: '0.45rem' }}>
                    Ring in the New Year — Flat 50% Off
                  </h2>
                  <p className="biba-gifting__lead">
                    From 26 December, welcome the new season with a <strong>flat 50% off</strong> across
                    festive edits — while stocks last.
                  </p>
                </>
              ) : (
                <>
                  <h2 className="biba-section-title" style={{ marginBottom: '0.45rem' }}>
                    Spend More, Save More &amp; Early-Bird January Pass
                  </h2>
                  <p className="biba-gifting__lead">
                    Save <strong>10% on ₹2,000+</strong>, <strong>15% on ₹4,000+</strong>, or{' '}
                    <strong>20% on ₹6,000+</strong> with Secret Santa tiers (<code>SECRETSANTA</code>) — plus every
                    confirmed order unlocks a personal <strong>15% Early-Bird Pass</strong> for January’s new stock drop.
                  </p>
                </>
              )}
            </div>
            <div className="biba-gifting__banner-cta">
              <Link to={seasonalOffer === 'newyear' ? '/shop' : '/gifts'} className="biba-btn biba-btn--primary">
                {seasonalOffer === 'newyear' ? 'Shop New Year Sale' : 'Gift Cards & Guides'} <ArrowRight size={16} />
              </Link>
            </div>
          </div>

          <div className="biba-gifting__grid">
            {BUDGET_COLLECTIONS.map((col) => (
              <Link key={col.id} to={`/collections/${col.slug}`} className="biba-gifting__card">
                <div className="biba-gifting__img">
                  {col.image_url ? (
                    <img src={col.image_url} alt={col.name} loading="lazy" />
                  ) : (
                    <div className="budget-pass-cover">
                      <span>TEYA COLLECTIONS</span>
                      <strong>E-GIFT PASSES</strong>
                      <small>₹500 &amp; ₹999</small>
                    </div>
                  )}
                  <span className="biba-gifting__cap">Under ₹{col.max_price.toLocaleString('en-IN')}</span>
                </div>
                <div className="biba-gifting__meta">
                  <h3>{col.name}</h3>
                  <p>{col.tagline}</p>
                  <span>Explore Collection <ChevronRight size={14} /></span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* ── 8. BRAND TRUST & SERVICE BAR ───────────────────────── */}
        <section className="biba-trust-bar">
          <div className="container biba-trust-bar__inner">
            <div className="biba-trust-item">
              <div className="biba-trust-item__icon"><Truck size={24} /></div>
              <div className="biba-trust-item__text">
                <h4>Complimentary Shipping</h4>
                <p>On luxury orders across India</p>
              </div>
            </div>
            <div className="biba-trust-item">
              <div className="biba-trust-item__icon"><Sparkles size={24} /></div>
              <div className="biba-trust-item__text">
                <h4>Authentic Craftsmanship</h4>
                <p>100% genuine artisan weaves</p>
              </div>
            </div>
            <div className="biba-trust-item">
              <div className="biba-trust-item__icon"><RefreshCw size={24} /></div>
              <div className="biba-trust-item__text">
                <h4>Easy 7-Day Exchange</h4>
                <p>Hassle-free size adjustments</p>
              </div>
            </div>
            <div className="biba-trust-item">
              <div className="biba-trust-item__icon"><ShieldCheck size={24} /></div>
              <div className="biba-trust-item__text">
                <h4>Secure Checkout</h4>
                <p>Razorpay & COD payment options</p>
              </div>
            </div>
          </div>
        </section>

      </div>
    </>
  );
}
