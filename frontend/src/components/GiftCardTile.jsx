import { useNavigate } from 'react-router-dom';
import { ShoppingBag, Zap, Gift, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import useCartStore from '../store/cartStore';
import useUIStore from '../store/uiStore';
import './GiftCardTile.css';

const VARIANT_CLASSES = {
  'gc-500': 'gc-pass-card--crimson',
  'gc-999': 'gc-pass-card--obsidian',
  'gc-1999': 'gc-pass-card--emerald',
  'gc-2999': 'gc-pass-card--plum',
};

export default function GiftCardTile({ card }) {
  const addItem = useCartStore((s) => s.addItem);
  const openCart = useUIStore((s) => s.openCart);
  const navigate = useNavigate();

  const handleAdd = () => {
    addItem(card, 1, 'Digital Pass', card.colors?.[0]?.name || 'Gold & Ivory');
    openCart();
    toast.success(`${card.name} added to bag`);
  };

  const handleBuyNow = () => {
    addItem(card, 1, 'Digital Pass', card.colors?.[0]?.name || 'Gold & Ivory');
    navigate('/checkout');
  };

  const variantClass = VARIANT_CLASSES[card.id] || 'gc-pass-card--obsidian';

  return (
    <div className="gc-tile">
      <div className="gc-tile__art">
        <div className={`gc-pass-card ${variantClass}`}>
          <div className="gc-pass-card__frame">
            <div className="gc-pass-card__top">
              <span className="gc-pass-card__brand">TEYA COLLECTIONS</span>
              <span className="gc-pass-card__pill">
                <Sparkles size={11} /> E-Gift Pass
              </span>
            </div>
            <div className="gc-pass-card__mid">
              <span className="gc-pass-card__label">Secret Santa Privilege</span>
              <strong className="gc-pass-card__amount">
                ₹{Number(card.price).toLocaleString('en-IN')}
              </strong>
            </div>
            <div className="gc-pass-card__foot">
              <span>Instant Digital Voucher Code • Zero Shipping</span>
              <Gift size={16} className="gc-pass-card__icon" />
            </div>
          </div>
        </div>
      </div>

      <div className="gc-tile__body">
        <div className="gc-tile__top">
          <h3 className="gc-tile__name">{card.name}</h3>
          <span className="gc-tile__price">₹{Number(card.price).toLocaleString('en-IN')}</span>
        </div>
        <p className="gc-tile__desc">{card.description}</p>
        <div className="gc-tile__meta">Zero shipping fee • Unique redeemable code via Razorpay</div>
        <div className="gc-tile__actions">
          <button type="button" className="gc-tile__btn-outline" onClick={handleAdd}>
            <ShoppingBag size={14} /> Add to Bag
          </button>
          <button type="button" className="gc-tile__btn-primary" onClick={handleBuyNow}>
            <Zap size={14} /> Buy Now
          </button>
        </div>
      </div>
    </div>
  );
}
