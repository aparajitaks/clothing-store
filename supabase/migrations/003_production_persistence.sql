-- TeyaCollections — Migration 003
-- Adds: missing product columns (collection_id, video, variants, garment attributes),
--       missing order_status enum values, tracking column, coupons & contact_submissions tables.
-- Run after 001_initial_schema.sql and 002_returns_and_improvements.sql

-- ============================================================
-- 1. PRODUCTS: columns required by catalog & seed.sql
-- ============================================================
alter table public.products
  add column if not exists collection_id      text,
  add column if not exists discount_percent   int not null default 0 check (discount_percent >= 0 and discount_percent <= 100),
  add column if not exists video              text,
  add column if not exists video_poster       text,
  add column if not exists variants           jsonb not null default '[]'::jsonb,
  add column if not exists material           text,
  add column if not exists care_instructions  text,
  add column if not exists fabric             text,
  add column if not exists fit                text,
  add column if not exists neckline           text,
  add column if not exists sleeves            text,
  add column if not exists kurta_length       text,
  add column if not exists occasion           text,
  add column if not exists size_chart         jsonb not null default '[]'::jsonb;

create index if not exists idx_products_collection on public.products(collection_id);

-- ============================================================
-- 2. ORDERS: missing fulfillment enum values & tracking column
-- ============================================================
alter type public.order_status add value if not exists 'packed';
alter type public.order_status add value if not exists 'out_for_delivery';
alter type public.order_status add value if not exists 'return_requested';
alter type public.order_status add value if not exists 'returned';

alter table public.orders
  add column if not exists tracking jsonb;

-- ============================================================
-- 3. COUPONS TABLE
-- ============================================================
create table if not exists public.coupons (
  code                text primary key,
  description         text,
  discount_type       text not null check (discount_type in ('percentage', 'fixed', 'flat')),
  discount_value      numeric(10,2) not null check (discount_value >= 0),
  min_order_amount    numeric(10,2) not null default 0 check (min_order_amount >= 0),
  max_discount_amount numeric(10,2) check (max_discount_amount >= 0),
  is_active           boolean not null default true,
  usage_limit         int,
  times_used          int not null default 0 check (times_used >= 0),
  expires_at          timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

alter table public.coupons enable row level security;

drop policy if exists "coupons_service_role_only" on public.coupons;
create policy "coupons_service_role_only" on public.coupons
  for all using (false); -- service-role key bypasses RLS

drop trigger if exists set_updated_at on public.coupons;
create trigger set_updated_at before update on public.coupons
  for each row execute function public.handle_updated_at();

-- ============================================================
-- 4. CONTACT SUBMISSIONS TABLE
-- ============================================================
create table if not exists public.contact_submissions (
  id           uuid primary key default uuid_generate_v4(),
  name         text not null,
  email        text not null,
  subject      text not null default 'General Enquiry',
  message      text not null,
  submitted_at timestamptz not null default now()
);

alter table public.contact_submissions enable row level security;

drop policy if exists "contact_service_role_only" on public.contact_submissions;
create policy "contact_service_role_only" on public.contact_submissions
  for all using (false); -- service-role key bypasses RLS
