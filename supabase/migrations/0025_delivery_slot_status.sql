-- Funda 1959 — delivery slot status (admin "Teslimat Slotları")
-- Apply with the Supabase CLI (`supabase db push`) or paste into the SQL editor.
-- Depends on 0001_init_orders.sql (public.branches, public.set_updated_at()).
-- Independent of 0016 and 0022–0024. Safe to re-run.
--
-- One row per branch + date + one-hour window that Merkez or the branch has
-- changed: is the window open for orders on that date (true) or closed
-- (false)? A window with no row keeps the code's schedule (lib/delivery/slots.ts)
-- — this table only ever closes (or reopens) windows the schedule offers; it
-- never adds hours and never changes opening hours or other delivery rules.
--
-- Written only by the server (service role) through /api/admin/delivery-slots,
-- one upsert per save: a change to several branches / windows is one statement,
-- so it is saved whole or not at all. RLS is on with no policies, like
-- branch_product_status (0003). No existing table or row is touched.

create table if not exists public.delivery_slot_status (
  branch_slug  text        not null references public.branches (slug) on update cascade on delete cascade,
  slot_date    date        not null,
  start_time   text        not null,
  is_open      boolean     not null,
  updated_by   text,
  updated_at   timestamptz not null default now(),
  primary key (branch_slug, slot_date, start_time),
  constraint delivery_slot_status_start_time_format check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  constraint delivery_slot_status_date_sane check (slot_date >= date '2026-01-01')
);

comment on table public.delivery_slot_status is
  'Teslimat Slotları: şube + tarih + saat bazında açık/kapalı. Satır yoksa koddaki program geçerlidir (açık).';

drop trigger if exists delivery_slot_status_set_updated_at on public.delivery_slot_status;
create trigger delivery_slot_status_set_updated_at
  before update on public.delivery_slot_status
  for each row execute function public.set_updated_at();

alter table public.delivery_slot_status enable row level security;

-- the storefront reads it through the server only
revoke all on public.delivery_slot_status from anon, authenticated;
