-- ============================================================
-- Migration 005: Remove "Cotton & Linen" Category & Reassign Products
-- Idempotent migration reassigning existing products to Kurtas & Tops (everyday-kurtas)
-- ============================================================

-- 1. Reassign any products referencing 'cotton-linen-kurtas' to 'everyday-kurtas'
update public.products
set category_id = (select id from public.categories where slug = 'everyday-kurtas' limit 1),
    updated_at = now()
where category_id in (select id from public.categories where slug = 'cotton-linen-kurtas');

-- 2. Deactivate / archive the removed 'cotton-linen-kurtas' category safely
update public.categories
set is_active = false,
    sort_order = 99,
    description = 'Archived category (merged into Kurtas & Tops).'
where slug = 'cotton-linen-kurtas';
