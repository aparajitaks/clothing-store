import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  buildSecretSantaAutoCoupon,
  isGiftCardItem,
  splitCartSubtotals,
} from '../utils/currency';

const resolveSyncedCouponState = (items, currentCoupon, autoCouponDismissed) => {
  const { garmentSubtotal } = splitCartSubtotals(items);

  if (currentCoupon) {
    if (currentCoupon.code === 'SECRETSANTA' || currentCoupon.isAutoApplied) {
      return garmentSubtotal >= 2000 ? buildSecretSantaAutoCoupon() : null;
    }
    return currentCoupon;
  }

  if (!autoCouponDismissed && garmentSubtotal >= 2000) {
    return buildSecretSantaAutoCoupon();
  }

  return null;
};

const useCartStore = create(
  persist(
    (set, get) => ({
      items: [],
      appliedCoupon: null,
      autoCouponDismissed: false,

      addItem: (product, quantity = 1, size = null, color = null) => {
        const selectedSize = size ?? product.sizes?.[0] ?? null;
        const selectedColor = color ?? product.colors?.[0]?.name ?? null;
        const isGiftCard = isGiftCardItem(product);
        const imageUrl = isGiftCard
          ? null
          : product.image_url ||
            product.images?.[0]?.url ||
            '/products/rust-embroidered-kurta-set/front.jpg';

        set((state) => {
          const existingIndex = state.items.findIndex(
            (i) =>
              i.id === product.id &&
              (i.size || null) === (selectedSize || null) &&
              (i.color || null) === (selectedColor || null)
          );

          let nextItems;
          if (existingIndex >= 0) {
            nextItems = state.items.map((item, idx) =>
              idx === existingIndex
                ? { ...item, quantity: item.quantity + Math.max(1, Number(quantity || 1)) }
                : item
            );
          } else {
            nextItems = [
              ...state.items,
              {
                id: product.id,
                name: product.name,
                slug: product.slug,
                price: Number(product.price),
                compare_price: product.compare_price ? Number(product.compare_price) : null,
                image_url: imageUrl,
                size: selectedSize,
                color: selectedColor,
                quantity: Math.max(1, Number(quantity || 1)),
                is_gift_card: isGiftCard,
              },
            ];
          }

          return {
            items: nextItems,
            appliedCoupon: resolveSyncedCouponState(
              nextItems,
              state.appliedCoupon,
              state.autoCouponDismissed
            ),
          };
        });
      },

      removeItem: (productId, size = null, color = null) => {
        set((state) => {
          const nextItems = state.items.filter(
            (i) =>
              !(
                i.id === productId &&
                (i.size || null) === (size || null) &&
                (i.color || null) === (color || null)
              )
          );
          return {
            items: nextItems,
            appliedCoupon: resolveSyncedCouponState(
              nextItems,
              state.appliedCoupon,
              state.autoCouponDismissed
            ),
          };
        });
      },

      updateQuantity: (productId, quantity, size = null, color = null) => {
        if (quantity < 1) {
          get().removeItem(productId, size, color);
          return;
        }
        set((state) => {
          const nextItems = state.items.map((i) =>
            i.id === productId &&
              (i.size || null) === (size || null) &&
              (i.color || null) === (color || null)
              ? { ...i, quantity: Math.max(1, Number(quantity)) }
              : i
          );
          return {
            items: nextItems,
            appliedCoupon: resolveSyncedCouponState(
              nextItems,
              state.appliedCoupon,
              state.autoCouponDismissed
            ),
          };
        });
      },

      clearCart: () => set({ items: [], appliedCoupon: null, autoCouponDismissed: false }),

      setCoupon: (coupon) => set({ appliedCoupon: coupon, autoCouponDismissed: false }),

      clearCoupon: ({ manualDismiss = true } = {}) =>
        set({ appliedCoupon: null, autoCouponDismissed: manualDismiss }),

      syncAutoCoupon: () => {
        const { items, appliedCoupon, autoCouponDismissed } = get();
        const synced = resolveSyncedCouponState(items, appliedCoupon, autoCouponDismissed);
        if ((synced?.code || null) !== (appliedCoupon?.code || null)) {
          set({ appliedCoupon: synced });
        }
      },

      getSubtotal: () =>
        get().items.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1), 0),

      getItemCount: () =>
        get().items.reduce((sum, item) => sum + Number(item.quantity || 1), 0),

      isInCart: (productId) => get().items.some((i) => i.id === productId),
    }),
    {
      name: 'teya-cart',
    }
  )
);

export default useCartStore;
