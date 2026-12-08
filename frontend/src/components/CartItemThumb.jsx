import { Gift } from 'lucide-react';
import { buildSrcSet, handleImageError, CART_THUMB_SIZES } from '../utils/images';
import { isGiftCardItem } from '../utils/currency';
import './CartItemThumb.css';

export default function CartItemThumb({ item, className = '' }) {
  if (isGiftCardItem(item)) {
    return (
      <div className={`gc-mini-thumb ${className}`} aria-label={item?.name || 'Secret Santa E-Gift Card'}>
        <Gift size={18} />
        <span>₹{Number(item?.price || item?.unit_price || 0).toLocaleString('en-IN')}</span>
      </div>
    );
  }

  const src = item?.image_url || item?.product_image || '/products/rust-embroidered-kurta-set/front.jpg';

  return (
    <img
      src={src}
      alt={item?.name || item?.product_name || 'Garment'}
      className={className}
      srcSet={buildSrcSet(src)}
      sizes={CART_THUMB_SIZES}
      onError={(e) => handleImageError(e, src)}
    />
  );
}
