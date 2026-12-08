import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowRight, BookOpen, ChevronRight, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import ProductCard from '../components/ProductCard';
import GiftCardTile from '../components/GiftCardTile';
import SecretSantaProgress from '../components/SecretSantaProgress';
import SEO from '../components/SEO';
import api from '../lib/axios';
import useCartStore from '../store/cartStore';
import {
  buildSecretSantaAutoCoupon,
  splitCartSubtotals,
} from '../utils/currency';
import {
  DEFAULT_PRODUCTS,
  DEFAULT_COLLECTIONS,
  BUDGET_COLLECTIONS,
  GIFT_CARDS,
  GIFT_GUIDE_POSTS,
  sanitizeCatalogProducts,
} from '../data/products';
import './Collections.css';

const ALL_COLLECTIONS = [...DEFAULT_COLLECTIONS, ...BUDGET_COLLECTIONS];

function getLocalCollectionData(slug) {
  const col = ALL_COLLECTIONS.find((c) => c.slug === slug) || null;
  if (!col) {
    return { collection: null, products: [], giftCards: [] };
  }

  const isBudget = typeof col.max_price === 'number';
  const products = isBudget
    ? DEFAULT_PRODUCTS.filter((p) => Number(p.price) <= col.max_price).sort(
        (a, b) => Number(a.price) - Number(b.price)
      )
    : DEFAULT_PRODUCTS.filter((p) => p.collection_id === col.id || p.collection?.slug === slug);

  const giftCards = isBudget
    ? GIFT_CARDS.filter((gc) => Number(gc.price) <= col.max_price)
    : [];

  return { collection: col, products, giftCards };
}

export default function CollectionDetailPage() {
  const { slug } = useParams();
  const initialLocal = getLocalCollectionData(slug);

  const [collection, setCollection] = useState(initialLocal.collection);
  const [products, setProducts] = useState(initialLocal.products);
  const [giftCards, setGiftCards] = useState(initialLocal.giftCards);
  const [loading, setLoading] = useState(!initialLocal.collection);

  const { items, appliedCoupon, setCoupon, syncAutoCoupon } = useCartStore();
  const { garmentSubtotal, giftCardSubtotal } = splitCartSubtotals(items);

  useEffect(() => {
    syncAutoCoupon();
  }, [syncAutoCoupon, items.length]);

  useEffect(() => {
    const controller = new AbortController();
    const local = getLocalCollectionData(slug);
    setCollection(local.collection);
    setProducts(local.products);
    setGiftCards(local.giftCards);
    if (!local.collection) setLoading(true);

    api
      .get(`/products/collections/${slug}`, { signal: controller.signal })
      .then((res) => {
        const data = res.data?.data || res.data;
        if (data?.collection) {
          setCollection(data.collection);
        }
        if (Array.isArray(data?.products)) {
          setProducts(sanitizeCatalogProducts(data.products));
        }
        if (Array.isArray(data?.giftCards)) {
          setGiftCards(data.giftCards);
        } else if (typeof data?.collection?.max_price === 'number') {
          setGiftCards(
            GIFT_CARDS.filter((gc) => Number(gc.price) <= data.collection.max_price)
          );
        }
      })
      .catch(() => {
        // Fallback already populated cleanly from local catalog
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [slug]);

  if (loading && !collection) {
    return (
      <div className="collection-detail-loading container">
        <p>Curating collection...</p>
      </div>
    );
  }

  const isBudgetCollection = typeof collection?.max_price === 'number';
  const relatedPost = collection?.relatedPostSlug
    ? GIFT_GUIDE_POSTS.find((p) => p.slug === collection.relatedPostSlug)
    : GIFT_GUIDE_POSTS.find((p) => p.collectionSlug === slug);

  return (
    <>
      <SEO
        title={collection?.name || slug.replace(/-/g, ' ')}
        description={
          collection?.description ||
          collection?.tagline ||
          'Curated festive and timeless handloom kurta sets by TEYA COLLECTIONS.'
        }
        canonical={`/collections/${slug}`}
      />
      <div className="collection-detail-page container">
        {/* Breadcrumb */}
        <div className="collection-detail-crumb-wrap">
          <div className="collection-detail-crumb">
            <Link to="/">Home</Link> <ChevronRight size={12} />
            <Link to="/collections">Collections</Link> <ChevronRight size={12} />
            <span className="current">{collection?.name || slug.replace(/-/g, ' ')}</span>
          </div>
        </div>

        {/* Hero */}
        <div className="collection-detail-hero">
          <h1 className="collection-detail-title">
            {collection?.name || slug.replace(/-/g, ' ')}
          </h1>
          {collection?.tagline && (
            <p className="collection-detail-tagline">{collection.tagline}</p>
          )}
          {collection?.description && (
            <p className="collection-detail-desc">{collection.description}</p>
          )}

          {isBudgetCollection && (
            <div className="budget-pills-bar">
              {BUDGET_COLLECTIONS.map((b) => (
                <Link
                  key={b.slug}
                  to={`/collections/${b.slug}`}
                  className={`budget-pill ${b.slug === slug ? 'is-active' : ''}`}
                >
                  {b.name}
                </Link>
              ))}
              <Link to="/gifts" className="budget-pill budget-pill--hub">
                <Sparkles size={13} /> All Gift Cards & Guides
              </Link>
            </div>
          )}
        </div>

        {isBudgetCollection && (
          <SecretSantaProgress
            garmentSubtotal={garmentSubtotal}
            giftCardSubtotal={giftCardSubtotal}
            appliedCoupon={appliedCoupon}
            onApplySecretSanta={() => {
              setCoupon(buildSecretSantaAutoCoupon());
              toast.success('SECRETSANTA coupon applied!');
            }}
          />
        )}

        {/* Instant Secret Santa E-Gift Cards (shown first for budget pages like Gifts Under ₹999) */}
        {giftCards.length > 0 && (
          <section className="budget-gift-cards-section">
            <div className="budget-section-head">
              <h2>Secret Santa E-Gift Cards</h2>
              <span>Instant digital voucher codes on Razorpay checkout • Free delivery</span>
            </div>
            <div className="budget-ecards-grid">
              {giftCards.map((card) => (
                <GiftCardTile key={card.id} card={card} />
              ))}
            </div>
          </section>
        )}

        {/* Apparel Grid */}
        {products.length > 0 ? (
          <section className="budget-garments-section">
            {isBudgetCollection && (
              <div className="budget-section-head">
                <h2>
                  Handcrafted Kurta Sets Under ₹{collection.max_price.toLocaleString('en-IN')} ({products.length})
                </h2>
                <span>Inclusive of launch pricing & eligible for Early-Bird Pass</span>
              </div>
            )}
            <div className="products-grid">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        ) : slug === 'gifts-under-999' ? (
          <div className="budget-note-banner">
            <p>
              Our handcrafted three-piece and embroidered kurta sets start at <strong>₹1,444</strong>.
              For gifting strictly under ₹999, choose a <strong>₹500 or ₹999 Secret Santa E-Gift Card</strong> above,
              or browse our next tier with 6 artisan kurtas under ₹1,999.
            </p>
            <Link to="/collections/gifts-under-1999" className="btn-primary">
              Browse Gifts Under ₹1,999 <ArrowRight size={16} />
            </Link>
          </div>
        ) : (
          <div className="collection-detail-empty">
            <p>No pieces available in this collection yet.</p>
            <Link to="/shop" className="btn-primary">
              Browse All Pieces
            </Link>
          </div>
        )}

        {/* Related Gift Guide Editorial Callout */}
        {relatedPost && (
          <aside className="budget-guide-callout">
            <div className="budget-guide-callout__meta">
              <BookOpen size={16} /> <span>{relatedPost.badge}</span>
            </div>
            <h3>{relatedPost.title}</h3>
            <p>{relatedPost.excerpt}</p>
            <Link to={`/gifts#${relatedPost.slug}`} className="budget-guide-callout__link">
              Read Full Gift Guide <ArrowRight size={15} />
            </Link>
          </aside>
        )}
      </div>
    </>
  );
}
