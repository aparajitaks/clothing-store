import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { motion } from 'framer-motion';
import ProductCard from '../components/ProductCard';
import SEO from '../components/SEO';
import api from '../lib/axios';
import analytics from '../utils/analytics';
import { DEFAULT_PRODUCTS } from '../data/products';
import './Search.css';

function localSearchProducts(q) {
  const clean = q.trim().toLowerCase();
  return DEFAULT_PRODUCTS.filter((p) => {
    const hay = `${p.name || ''} ${p.description || ''} ${p.material || ''} ${p.categories?.name || ''}`.toLowerCase();
    return hay.includes(clean);
  });
}

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [inputVal, setInputVal] = useState(query);

  useEffect(() => {
    setInputVal(query);
    if (!query.trim()) {
      setResults([]);
      setSearched(false);
      return;
    }

    let isMounted = true;
    const localMatches = localSearchProducts(query);
    setResults(localMatches);
    setLoading(localMatches.length === 0);
    setSearched(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    api.get(`/products?search=${encodeURIComponent(query)}&limit=24`, { signal: controller.signal })
      .then((res) => {
        clearTimeout(timeoutId);
        const prods = res.data?.data?.products || [];
        if (isMounted && prods.length > 0) {
          setResults(prods);
          analytics.trackSearch(query, prods.length);
        } else if (isMounted) {
          analytics.trackSearch(query, localMatches.length);
        }
      })
      .catch(() => {
        clearTimeout(timeoutId);
        if (isMounted) {
          setResults(localMatches);
          analytics.trackSearch(query, localMatches.length);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!inputVal.trim()) return;
    setSearchParams({ q: inputVal.trim() });
  };

  return (
    <>
      <SEO title={query ? `Search: ${query}` : 'Search'} canonical="/search" noIndex />
    <div className="search-page">
      <div className="search-page__hero container">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <h1 className="search-page__title">Search</h1>
          <form className="search-page__form" onSubmit={handleSubmit}>
            <div className="search-page__input-wrap">
              <Search size={20} className="search-page__icon" />
              <input
                className="search-page__input"
                type="text"
                placeholder="Search traditional pieces..."
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
              />
              {inputVal && (
                <button type="button" onClick={() => { setInputVal(''); setSearchParams({}); }} className="search-page__clear" aria-label="Clear">
                  <X size={18} />
                </button>
              )}
            </div>
            <button type="submit" className="btn-primary search-page__btn">Search</button>
          </form>
        </motion.div>
      </div>

      <div className="container search-page__body">
        {loading && (
          <div className="search-page__loading">
            <span className="search-spinner" />
            <p>Searching the atelier...</p>
          </div>
        )}

        {!loading && searched && (
          <p className="search-page__count">
            {results.length > 0
              ? `${results.length} piece${results.length !== 1 ? 's' : ''} found for "${query}"`
              : `No pieces found for "${query}"`}
          </p>
        )}

        {!loading && results.length > 0 && (
          <div className="search-page__grid">
            {results.map((p, i) => (
              <motion.div key={p.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                <ProductCard product={p} priority={i < 4} />
              </motion.div>
            ))}
          </div>
        )}

        {!loading && searched && results.length === 0 && (
          <div className="search-page__empty">
            <p className="search-page__empty-title">No kurtas found</p>
            <p className="search-page__empty-sub">
              Try searching for <em>Cotton</em>, <em>Linen</em>, <em>Embroidered</em>, <em>Chanderi</em>, or <em>Festive</em>
            </p>
            <Link to="/shop" className="btn-primary">Browse All Kurtas</Link>
          </div>
        )}

        {!searched && (
          <div className="search-page__idle">
            <p>Type above to discover handcrafted kurtas from TEYA COLLECTIONS.</p>
          </div>
        )}
      </div>
    </div>
    </>
  );
}
