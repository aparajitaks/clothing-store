import axios from 'axios';
import { supabase } from './supabase';

/**
 * Normalize VITE_API_URL so setting either `https://api.example.com` or
 * `https://api.example.com/api` resolves cleanly to `<origin>/api`.
 */
export function resolveApiBaseUrl(rawUrl = import.meta.env.VITE_API_URL) {
  const cleaned = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!cleaned) return '/api';
  return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`;
}

const api = axios.create({
  // Same-origin '/api' by default so proxy setups work, or full origin + '/api'.
  baseURL: resolveApiBaseUrl(),
  timeout: 15000,
});

// Attach Supabase JWT to every request
api.interceptors.request.use(async (config) => {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.access_token) {
    config.headers.Authorization = `Bearer ${session.access_token}`;
  }
  return config;
});

// Handle 401 — clear session
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      supabase.auth.signOut();
    }
    return Promise.reject(err);
  }
);

export default api;
