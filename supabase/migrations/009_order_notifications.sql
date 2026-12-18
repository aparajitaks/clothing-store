-- ============================================================
-- Migration 009 — Order Notifications (owner alerts)
--
-- Records the delivery status of every owner notification per order
-- and channel, providing the idempotency guarantee for the notification
-- pipeline: a channel already marked 'sent' is never re-sent, even when a
-- Razorpay webhook is retried or a payment is verified twice.
--
-- order_id is stored as text (not a uuid FK) so notifications can be tracked
-- for both Supabase-backed orders (uuid ids) and the in-memory fallback
-- orders used when the database is temporarily unavailable (TK-… refs).
--
-- RLS is enabled with NO policies (same posture as password_resets): only the
-- service-role backend may read/write. The public anon/authenticated API can
-- never touch this table directly.
-- ============================================================

create table if not exists public.order_notifications (
  id                  uuid primary key default gen_random_uuid(),
  order_id            text not null,
  channel             text not null,                              -- 'email' | 'whatsapp'
  recipient           text,
  status              text not null default 'pending',           -- 'pending' | 'sent' | 'failed' | 'skipped'
  attempts            int  not null default 0,
  provider_message_id text,
  last_error          text,
  sent_at             timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (order_id, channel)
);

create index if not exists order_notifications_order_idx
  on public.order_notifications (order_id);

alter table public.order_notifications enable row level security;
