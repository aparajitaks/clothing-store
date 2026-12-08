import { useNavigate } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import toast from 'react-hot-toast';
import useCartStore from '../store/cartStore';
import useUIStore from '../store/uiStore';
import './GiftCardTile.css';

export default function GiftCardTile({ card }) {
  const addItem = useCartStore((s) => s.addItem);
  const openCart = useUIStore((s) => s.openCart);
  const navigate = useNavigate();

  const handleAdd = () => {
    addItem(card, 1, 'Digital Pass', card.colors?.[0]?.name || 'Ivory & Gold');
    openCart();
    toast.success(`${card.name} added to bag`);
  };

  const handleBuyNow = () => {
    addItem(card, 1, 'Digital Pass', card.colors?.[0]?.name || 'Ivory & Gold');
    navigate('/checkout');
  };

  return (
    <div className="gc-tile">
      <div className="gc-stationery">
        <div className="gc-stationery__inner">
          <span className="gc-stationery__brand">TEYA COLLECTIONS</span>
          <div className="gc-stationery__center">
            <span className="gc-stationery__sub">Secret Santa E-Gift Pass</span>
            <strong className="gc-stationery__amount">
              ₹{Number(card.price).toLocaleString('en-IN')}
            </strong>
          </div>
          <span className="gc-stationery__foot">Instant Digital Voucher</span>
        </div>
      </div>

      <div className="gc-tile__body">
        <h3 className="gc-tile__name">{card.name}</h3>
        <p className="gc-tile__desc">{card.description}</p>
        <div className="gc-tile__actions">
          <button type="button" className="gc-tile__btn-outline" onClick={handleAdd}>
            <ShoppingBag size={13} /> Add to Bag
          </button>
          <button type="button" className="gc-tile__btn-primary" onClick={handleBuyNow}>
            Buy Now
          </button>
        </div>
      </div>
    </div>
  );
}
