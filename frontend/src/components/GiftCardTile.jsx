import { useNavigate } from 'react-router-dom';
import { ShoppingBag, Zap, Gift } from 'lucide-react';
import toast from 'react-hot-toast';
import useCartStore from '../store/cartStore';
import useUIStore from '../store/uiStore';
import './GiftCardTile.css';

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

  return (
    <div className="gc-tile">
      <div className="gc-tile__art">
        <img
          src={card.image_url || card.images?.[0]?.url}
          alt={card.name}
          loading="lazy"
        />
        <span className="gc-tile__badge">
          <Gift size={12} /> Instant E-Gift Card
        </span>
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
