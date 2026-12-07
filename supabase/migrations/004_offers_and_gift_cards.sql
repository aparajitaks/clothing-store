-- ============================================================
-- Migration 004: Seasonal Offers, Tiered Coupons, Early-Bird Pass & Gift Cards
-- Idempotent migration extending public.coupons and public.orders
-- ============================================================

-- 1. Extend public.coupons to support tiered discounts & seasonal metadata
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.coupons'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%discount_type%';

  if c_name is not null then
    execute format('alter table public.coupons drop constraint %I', c_name);
  end if;
end $$;

alter table public.coupons
  add constraint coupons_discount_type_check
  check (discount_type in ('percentage', 'fixed', 'flat', 'tiered'));

alter table public.coupons
  add column if not exists discount_tiers jsonb,
  add column if not exists starts_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

create index if not exists idx_coupons_active on public.coupons(is_active) where is_active = true;

-- Protect customer-specific passes & gift card vouchers from direct anon reads;
-- backend validates coupons and exposes public offers via API using service role.
alter table public.coupons enable row level security;
drop policy if exists "coupons_service_role_only" on public.coupons;
create policy "coupons_service_role_only" on public.coupons for all using (false);

-- 2. Extend public.orders to store generated Early-Bird Passes & E-Gift Cards
alter table public.orders
  add column if not exists early_bird_coupon jsonb,
  add column if not exists gift_cards jsonb;

-- 3. Seed Secret Santa tiered coupons & January Launch Early-Bird code
insert into public.coupons (
  code, description, discount_type, discount_value, min_order_amount,
  max_discount_amount, discount_tiers, is_active, usage_limit, times_used, expires_at, metadata
) values
  (
    'SECRETSANTA',
    'Secret Santa Spend More, Save More: ₹2,000 → 10% off, ₹4,000 → 15% off, ₹6,000 → 20% off',
    'tiered',
    10,
    2000,
    null,
    '[{"minAmount":2000,"percent":10,"label":"10% off ₹2,000+"},{"minAmount":4000,"percent":15,"label":"15% off ₹4,000+"},{"minAmount":6000,"percent":20,"label":"20% off ₹6,000+"}]'::jsonb,
    true,
    null,
    0,
    '2027-02-28T23:59:59Z',
    '{"campaign":"secret_santa","autoEligible":true}'::jsonb
  ),
  (
    'SANTA10',
    'Secret Santa Tier 1: 10% off orders ₹2,000 and above',
    'percentage',
    10,
    2000,
    null,
    null,
    true,
    null,
    0,
    '2027-02-28T23:59:59Z',
    '{"campaign":"secret_santa","tier":1}'::jsonb
  ),
  (
    'SANTA15',
    'Secret Santa Tier 2: 15% off orders ₹4,000 and above',
    'percentage',
    15,
    4000,
    null,
    null,
    true,
    null,
    0,
    '2027-02-28T23:59:59Z',
    '{"campaign":"secret_santa","tier":2}'::jsonb
  ),
  (
    'SANTA20',
    'Secret Santa Tier 3: 20% off orders ₹6,000 and above',
    'percentage',
    20,
    6000,
    null,
    null,
    true,
    null,
    0,
    '2027-02-28T23:59:59Z',
    '{"campaign":"secret_santa","tier":3}'::jsonb
  ),
  (
    'JANLAUNCH15',
    'Early-Bird Pass: 15% off January New Stock Launch',
    'percentage',
    15,
    1499,
    1500,
    null,
    true,
    1000,
    0,
    '2027-02-15T23:59:59Z',
    '{"campaign":"january_early_bird"}'::jsonb
  )
on conflict (code) do update set
  description = excluded.description,
  discount_type = excluded.discount_type,
  discount_value = excluded.discount_value,
  min_order_amount = excluded.min_order_amount,
  max_discount_amount = excluded.max_discount_amount,
  discount_tiers = excluded.discount_tiers,
  is_active = excluded.is_active,
  usage_limit = excluded.usage_limit,
  expires_at = excluded.expires_at,
  metadata = excluded.metadata;
