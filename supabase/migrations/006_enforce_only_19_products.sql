-- ============================================================
-- Migration 006: Enforce Strictly the 19 Canonical Products
-- Deactivates and safely cleans any legacy Unsplash / demo rows
-- (e.g. Champagne Slip Dress, Ivory Linen Midi Dress, Pleated Midi Skirt,
--  Wide-Leg Linen Trousers, Hand-Block Print Kurta, Embroidered Co-ord Set)
-- ============================================================

-- 1. Deactivate all non-canonical products first (preserves any order history FK integrity)
update public.products
set is_active = false,
    updated_at = now()
where slug not in (
  'rust-embroidered-kurta-set',
  'ice-blue-embroidered-kurta-set',
  'ivory-floral-embroidered-kurta-set',
  'champagne-gold-zari-kurta-set',
  'botanical-printed-pink-kurta-set',
  'midnight-black-zari-kurta-set',
  'beige-teal-kalamkari-kurta-set',
  'wine-tissue-silk-floral-kurta-set',
  'fuchsia-floral-block-print-kurta-set',
  'navy-rose-embroidered-kurta-set',
  'terracotta-phulkari-anarkali-kurta-set',
  'sage-olive-mirrorwork-kurta-set',
  'midnight-navy-bandhani-foil-kurta-set',
  'tropical-floral-kaftan-palazzo-set',
  'buttercream-silk-cutwork-kurta-set',
  'sage-green-organza-zardosi-coord-set',
  'mustard-gold-zardosi-kurta-set',
  'orange-floral-block-print-kurta-set',
  'scarlet-red-kashmiri-embroidered-kurta-set'
);

-- 2. Safely remove unreferenced legacy products that are not part of historical order_items or wishlists
delete from public.products p
where p.slug not in (
  'rust-embroidered-kurta-set',
  'ice-blue-embroidered-kurta-set',
  'ivory-floral-embroidered-kurta-set',
  'champagne-gold-zari-kurta-set',
  'botanical-printed-pink-kurta-set',
  'midnight-black-zari-kurta-set',
  'beige-teal-kalamkari-kurta-set',
  'wine-tissue-silk-floral-kurta-set',
  'fuchsia-floral-block-print-kurta-set',
  'navy-rose-embroidered-kurta-set',
  'terracotta-phulkari-anarkali-kurta-set',
  'sage-olive-mirrorwork-kurta-set',
  'midnight-navy-bandhani-foil-kurta-set',
  'tropical-floral-kaftan-palazzo-set',
  'buttercream-silk-cutwork-kurta-set',
  'sage-green-organza-zardosi-coord-set',
  'mustard-gold-zardosi-kurta-set',
  'orange-floral-block-print-kurta-set',
  'scarlet-red-kashmiri-embroidered-kurta-set'
)
and not exists (select 1 from public.order_items oi where oi.product_id = p.id)
and not exists (select 1 from public.wishlist w where w.product_id = p.id);
