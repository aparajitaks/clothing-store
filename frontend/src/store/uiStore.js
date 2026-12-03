import { create } from 'zustand';

const useUIStore = create((set) => ({
  cartOpen: false,
  openCart: () => set({ cartOpen: true }),
  closeCart: () => set({ cartOpen: false }),
  toggleCart: () => set((state) => ({ cartOpen: !state.cartOpen })),

  authOpen: false,
  authMode: 'login', // 'login' | 'register'
  openAuth: (mode) => set({
    authOpen: true,
    authMode: mode === 'register' ? 'register' : 'login',
  }),
  closeAuth: () => set({ authOpen: false }),
  setAuthMode: (mode) => set({ authMode: mode === 'register' ? 'register' : 'login' }),

  searchOpen: false,
  openSearch: () => set({ searchOpen: true }),
  closeSearch: () => set({ searchOpen: false }),
  toggleSearch: () => set((state) => ({ searchOpen: !state.searchOpen })),
}));

export default useUIStore;
