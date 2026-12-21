-- =====================================================================
-- EXOTIC DELIGHTS – SAFE UPGRADE MIGRATION (Additive & Idempotent)
-- =====================================================================
-- Run this script ONCE in Supabase SQL Editor (Project: qqqvqztsahkdatdkitxh)
-- or apply it via Lovable Cloud.
--
-- SAFETY GUARANTEES:
-- - Does NOT drop, truncate, or overwrite any existing tables or rows.
-- - Preserves all existing customers, orders, order_items, products,
--   user_roles, and owner_emails.
-- - Safe to re-run (uses IF NOT EXISTS / CREATE OR REPLACE).
-- - Enforces owner-only Row Level Security (RLS) on all new tables.
-- =====================================================================

-- 1. Enums for Delivery & Payment Tracking -----------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'delivery_status') then
    create type public.delivery_status as enum (
      'order_received',
      'packing',
      'ready_for_dispatch',
      'out_for_delivery',
      'delivered',
      'cancelled'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'payment_method') then
    create type public.payment_method as enum (
      'cash',
      'upi',
      'card',
      'cod',
      'bank_transfer',
      'other'
    );
  end if;

  if not exists (select 1 from pg_type where typname = 'payment_status') then
    create type public.payment_status as enum (
      'unpaid',
      'partially_paid',
      'paid'
    );
  end if;
end $$;

-- 2. Upgrade PRODUCTS table (image & availability) ---------------------
alter table public.products
  add column if not exists image_url text,
  add column if not exists is_available boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

-- 3. Upgrade ORDERS table (delivery, payments summary, invoice, totals) -
alter table public.orders
  add column if not exists delivery_status public.delivery_status not null default 'order_received',
  add column if not exists delivery_status_updated_at timestamptz not null default now(),
  add column if not exists discount_amount numeric(12,2) not null default 0 check (discount_amount >= 0),
  add column if not exists tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  add column if not exists tax_amount numeric(12,2) not null default 0 check (tax_amount >= 0),
  add column if not exists grand_total numeric(14,2) not null default 0 check (grand_total >= 0),
  add column if not exists payment_method public.payment_method,
  add column if not exists payment_status public.payment_status not null default 'unpaid',
  add column if not exists amount_paid numeric(14,2) not null default 0 check (amount_paid >= 0),
  add column if not exists balance_due numeric(14,2) not null default 0 check (balance_due >= 0),
  add column if not exists payment_notes text check (payment_notes is null or length(payment_notes) <= 1000),
  add column if not exists invoice_number text,
  add column if not exists invoice_generated_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists orders_invoice_number_key
  on public.orders (invoice_number)
  where invoice_number is not null;

create index if not exists orders_delivery_status_idx on public.orders (delivery_status, order_date desc);
create index if not exists orders_payment_status_idx on public.orders (payment_status, order_date desc);
create index if not exists orders_payment_method_idx on public.orders (payment_method);
create index if not exists orders_updated_at_idx on public.orders (updated_at desc);

-- Backfill safe totals for existing orders that were saved before this upgrade
update public.orders
set grand_total = greatest(total_amount - discount_amount + tax_amount, 0),
    balance_due = greatest(greatest(total_amount - discount_amount + tax_amount, 0) - amount_paid, 0)
where grand_total = 0 and total_amount > 0;

-- 4. Business Settings table (singleton owner configuration) -----------
create table if not exists public.business_settings (
  id int primary key default 1 check (id = 1),
  business_name text not null default 'Exotic Delights',
  logo_url text,
  address text,
  mobile text,
  email text,
  invoice_prefix text not null default 'ED-INV-',
  invoice_padding int not null default 5 check (invoice_padding between 3 and 8),
  currency text not null default 'INR',
  tax_enabled boolean not null default false,
  tax_label text not null default 'GST',
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  gstin text,
  thank_you_message text not null default 'Thank you for choosing Exotic Delights! We appreciate your business.',
  updated_at timestamptz not null default now()
);

grant select, insert, update on public.business_settings to authenticated;
grant all on public.business_settings to service_role;
alter table public.business_settings enable row level security;

drop policy if exists "Owner manages business settings" on public.business_settings;
create policy "Owner manages business settings" on public.business_settings
  for all to authenticated
  using ((select public.has_role((select auth.uid()), 'owner')))
  with check ((select public.has_role((select auth.uid()), 'owner')));

insert into public.business_settings (id, business_name)
values (1, 'Exotic Delights')
on conflict (id) do nothing;

-- Sequence for unique invoice numbers
create sequence if not exists public.invoice_no_seq start 1;
grant usage on sequence public.invoice_no_seq to authenticated, service_role;

-- 5. Order Payments ledger (advance, partial, full, COD collections) ---
create table if not exists public.order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  method public.payment_method not null,
  payment_date timestamptz not null default now(),
  notes text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists order_payments_order_id_idx on public.order_payments (order_id, payment_date desc);
create index if not exists order_payments_date_idx on public.order_payments (payment_date desc);

grant select, insert, update, delete on public.order_payments to authenticated;
grant all on public.order_payments to service_role;
alter table public.order_payments enable row level security;

drop policy if exists "Owner manages order payments" on public.order_payments;
create policy "Owner manages order payments" on public.order_payments
  for all to authenticated
  using ((select public.has_role((select auth.uid()), 'owner')))
  with check ((select public.has_role((select auth.uid()), 'owner')));

-- 6. Order Activity History log ----------------------------------------
create table if not exists public.order_activity_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null,
  description text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists order_activity_logs_order_id_idx
  on public.order_activity_logs (order_id, created_at desc);

grant select, insert, delete on public.order_activity_logs to authenticated;
grant all on public.order_activity_logs to service_role;
alter table public.order_activity_logs enable row level security;

drop policy if exists "Owner manages order activity logs" on public.order_activity_logs;
create policy "Owner manages order activity logs" on public.order_activity_logs
  for all to authenticated
  using ((select public.has_role((select auth.uid()), 'owner')))
  with check ((select public.has_role((select auth.uid()), 'owner')));

-- Backfill initial "order_created" activity row for any existing orders missing logs
insert into public.order_activity_logs (order_id, event_type, description, created_at)
select o.id, 'order_created', 'Order ' || coalesce(o.order_code, '') || ' created', o.created_at
from public.orders o
where not exists (
  select 1 from public.order_activity_logs l
  where l.order_id = o.id and l.event_type = 'order_created'
);

-- 7. Helper: Recalculate order payment summary -------------------------
create or replace function public.recalculate_order_payment(p_order_id uuid)
returns void language plpgsql security invoker set search_path = public
as $$
declare
  v_grand numeric(14,2);
  v_paid numeric(14,2);
  v_balance numeric(14,2);
  v_status public.payment_status;
  v_last_method public.payment_method;
begin
  select greatest(coalesce(total_amount, 0) - coalesce(discount_amount, 0) + coalesce(tax_amount, 0), 0)
    into v_grand
  from public.orders where id = p_order_id;

  if not found then return; end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.order_payments where order_id = p_order_id;

  select method into v_last_method
  from public.order_payments
  where order_id = p_order_id
  order by payment_date desc, created_at desc
  limit 1;

  v_balance := greatest(v_grand - v_paid, 0);

  if v_paid <= 0 then
    v_status := 'unpaid';
  elsif v_grand > 0 and v_paid >= v_grand then
    v_status := 'paid';
  elsif v_grand = 0 and v_paid > 0 then
    v_status := 'paid';
  else
    v_status := 'partially_paid';
  end if;

  update public.orders
  set grand_total = v_grand,
      amount_paid = v_paid,
      balance_due = v_balance,
      payment_status = v_status,
      payment_method = coalesce(v_last_method, payment_method),
      updated_at = now()
  where id = p_order_id;
end $$;

revoke execute on function public.recalculate_order_payment(uuid) from public, anon;
grant execute on function public.recalculate_order_payment(uuid) to authenticated, service_role;

-- 8. Update customer_summaries view (includes outstanding_balance) -----
drop view if exists public.customer_summaries;
create view public.customer_summaries with (security_invoker = true) as
select c.id,
       c.name,
       c.mobile,
       c.address,
       c.created_at,
       count(o.id)::int as order_count,
       max(o.order_date) as last_order_at,
       coalesce(sum(case when o.delivery_status <> 'cancelled' then o.grand_total else 0 end), 0)::numeric as total_spent,
       coalesce(sum(case when o.delivery_status <> 'cancelled' then o.balance_due else 0 end), 0)::numeric as outstanding_balance
from public.customers c
left join public.orders o on o.customer_id = c.id
group by c.id;

grant select on public.customer_summaries to authenticated;
grant all on public.customer_summaries to service_role;

-- 9. Ensure invoice number generator RPC -------------------------------
create or replace function public.ensure_invoice_number(p_order_id uuid)
returns text language plpgsql security invoker set search_path = public
as $$
declare
  v_existing text;
  v_prefix text;
  v_padding int;
  v_seq bigint;
  v_inv text;
begin
  if not public.has_role(auth.uid(), 'owner') then
    raise exception 'Not authorised';
  end if;

  select invoice_number into v_existing from public.orders where id = p_order_id;
  if not found then raise exception 'Order not found'; end if;

  if v_existing is not null then
    update public.orders set invoice_generated_at = now(), updated_at = now() where id = p_order_id;
    insert into public.order_activity_logs (order_id, event_type, description)
    values (p_order_id, 'invoice_generated', 'Invoice ' || v_existing || ' regenerated');
    return v_existing;
  end if;

  select invoice_prefix, invoice_padding into v_prefix, v_padding from public.business_settings where id = 1;
  v_prefix := coalesce(v_prefix, 'ED-INV-');
  v_padding := coalesce(v_padding, 5);
  v_seq := nextval('public.invoice_no_seq');
  v_inv := v_prefix || lpad(v_seq::text, v_padding, '0');

  update public.orders
  set invoice_number = v_inv,
      invoice_generated_at = now(),
      updated_at = now()
  where id = p_order_id;

  insert into public.order_activity_logs (order_id, event_type, description)
  values (p_order_id, 'invoice_generated', 'Invoice ' || v_inv || ' generated');

  return v_inv;
end $$;

revoke execute on function public.ensure_invoice_number(uuid) from public, anon;
grant execute on function public.ensure_invoice_number(uuid) to authenticated, service_role;

-- 10. Record payment RPC -----------------------------------------------
create or replace function public.record_order_payment(
  p_order_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_payment_date timestamptz default now(),
  p_notes text default null
) returns uuid language plpgsql security invoker set search_path = public
as $$
declare
  v_payment_id uuid;
  v_note text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  if not public.has_role(auth.uid(), 'owner') then
    raise exception 'Not authorised';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;

  insert into public.order_payments (order_id, amount, method, payment_date, notes)
  values (p_order_id, round(p_amount, 2), p_method, coalesce(p_payment_date, now()), v_note)
  returning id into v_payment_id;

  perform public.recalculate_order_payment(p_order_id);

  insert into public.order_activity_logs (order_id, event_type, description, metadata)
  values (
    p_order_id,
    'payment_recorded',
    'Payment of ₹' || trim(to_char(round(p_amount, 2), 'FM9999999990.00')) || ' recorded via ' || upper(p_method::text),
    jsonb_build_object('payment_id', v_payment_id, 'amount', round(p_amount, 2), 'method', p_method)
  );

  return v_payment_id;
end $$;

revoke execute on function public.record_order_payment(uuid, numeric, public.payment_method, timestamptz, text) from public, anon;
grant execute on function public.record_order_payment(uuid, numeric, public.payment_method, timestamptz, text) to authenticated, service_role;

-- 11. Delete payment RPC -----------------------------------------------
create or replace function public.delete_order_payment(p_payment_id uuid)
returns void language plpgsql security invoker set search_path = public
as $$
declare
  v_order_id uuid;
  v_amount numeric;
  v_method public.payment_method;
begin
  if not public.has_role(auth.uid(), 'owner') then
    raise exception 'Not authorised';
  end if;

  delete from public.order_payments
  where id = p_payment_id
  returning order_id, amount, method into v_order_id, v_amount, v_method;

  if v_order_id is null then raise exception 'Payment not found'; end if;

  perform public.recalculate_order_payment(v_order_id);

  insert into public.order_activity_logs (order_id, event_type, description, metadata)
  values (
    v_order_id,
    'payment_deleted',
    'Removed payment of ₹' || trim(to_char(v_amount, 'FM9999999990.00')) || ' (' || upper(v_method::text) || ')',
    jsonb_build_object('amount', v_amount, 'method', v_method)
  );
end $$;

revoke execute on function public.delete_order_payment(uuid) from public, anon;
grant execute on function public.delete_order_payment(uuid) to authenticated, service_role;

-- 12. Update delivery status RPC (NEVER modifies payment_status!) ------
create or replace function public.update_delivery_status(
  p_order_id uuid,
  p_status public.delivery_status
) returns void language plpgsql security invoker set search_path = public
as $$
declare
  v_old public.delivery_status;
begin
  if not public.has_role(auth.uid(), 'owner') then
    raise exception 'Not authorised';
  end if;

  select delivery_status into v_old from public.orders where id = p_order_id;
  if not found then raise exception 'Order not found'; end if;
  if v_old = p_status then return; end if;

  update public.orders
  set delivery_status = p_status,
      delivery_status_updated_at = now(),
      updated_at = now()
  where id = p_order_id;

  insert into public.order_activity_logs (order_id, event_type, description, metadata)
  values (
    p_order_id,
    'delivery_status_changed',
    'Delivery status changed to ' || replace(initcap(p_status::text), '_', ' '),
    jsonb_build_object('from', v_old, 'to', p_status)
  );
end $$;

revoke execute on function public.update_delivery_status(uuid, public.delivery_status) from public, anon;
grant execute on function public.update_delivery_status(uuid, public.delivery_status) to authenticated, service_role;

-- 13. Upgrade save_order (preserves delivery & payments on edit) -------
create or replace function public.save_order(
  p_order_id uuid,
  p_customer_name text,
  p_mobile text,
  p_address text,
  p_notes text,
  p_items jsonb
) returns uuid language plpgsql security invoker set search_path = public
as $$
declare
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_mobile text := regexp_replace(coalesce(p_mobile, ''), '[\s\-()]', '', 'g');
  v_address text := nullif(btrim(coalesce(p_address, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_customer uuid;
  v_order uuid;
  v_total numeric := 0;
  v_discount numeric := 0;
  v_tax_rate numeric := 0;
  v_tax numeric := 0;
  v_grand numeric := 0;
begin
  if not public.has_role(auth.uid(), 'owner') then
    raise exception 'Not authorised';
  end if;
  if v_name = '' then raise exception 'Customer name is required'; end if;
  if v_mobile !~ '^\+?[0-9]{7,15}$' then raise exception 'A valid mobile number is required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one product';
  end if;

  insert into public.customers (name, mobile, address)
  values (v_name, v_mobile, v_address)
  on conflict (mobile) do update
    set name = excluded.name,
        address = coalesce(excluded.address, public.customers.address)
  returning id into v_customer;

  select coalesce(sum((i->>'quantity')::numeric * coalesce(nullif(i->>'unit_price','')::numeric, 0)), 0)
    into v_total from jsonb_array_elements(p_items) i;

  if p_order_id is null then
    insert into public.orders (customer_id, customer_name, mobile, address, notes, total_amount, grand_total, balance_due)
    values (v_customer, v_name, v_mobile, v_address, v_notes, v_total, v_total, v_total)
    returning id into v_order;

    insert into public.order_activity_logs (order_id, event_type, description)
    values (v_order, 'order_created', 'Order created');
  else
    select coalesce(discount_amount, 0), coalesce(tax_rate, 0)
      into v_discount, v_tax_rate
    from public.orders where id = p_order_id;
    if not found then raise exception 'Order not found'; end if;

    v_tax := round(greatest(v_total - v_discount, 0) * v_tax_rate / 100.0, 2);
    v_grand := greatest(v_total - v_discount, 0) + v_tax;

    update public.orders
      set customer_id = v_customer,
          customer_name = v_name,
          mobile = v_mobile,
          address = v_address,
          notes = v_notes,
          total_amount = v_total,
          tax_amount = v_tax,
          grand_total = v_grand,
          updated_at = now()
      where id = p_order_id
      returning id into v_order;

    delete from public.order_items where order_id = v_order;
    perform public.recalculate_order_payment(v_order);

    insert into public.order_activity_logs (order_id, event_type, description)
    values (v_order, 'order_edited', 'Order details updated');
  end if;

  insert into public.order_items (order_id, product_id, product_name, quantity, unit_price, position)
  select v_order,
         (select p.id from public.products p where p.id = nullif(i->>'product_id','')::uuid),
         btrim(i->>'product_name'),
         (i->>'quantity')::numeric,
         nullif(i->>'unit_price','')::numeric,
         (ord - 1)::int
  from jsonb_array_elements(p_items) with ordinality as t(i, ord);

  return v_order;
end $$;

revoke execute on function public.save_order(uuid, text, text, text, text, jsonb) from public, anon;
grant execute on function public.save_order(uuid, text, text, text, text, jsonb) to authenticated, service_role;

-- 14. Upgrade dashboard_stats RPC --------------------------------------
create or replace function public.dashboard_stats(p_today_start timestamptz, p_month_start timestamptz)
returns jsonb language sql stable security invoker set search_path = public
as $$
  select jsonb_build_object(
    'total_orders', count(*),
    'today_orders', count(*) filter (where order_date >= p_today_start),
    'month_orders', count(*) filter (where order_date >= p_month_start),
    'today_amount', coalesce(sum(grand_total) filter (where order_date >= p_today_start and delivery_status <> 'cancelled'), 0),
    'month_amount', coalesce(sum(grand_total) filter (where order_date >= p_month_start and delivery_status <> 'cancelled'), 0),
    'packing_orders', count(*) filter (where delivery_status = 'packing'),
    'ready_orders', count(*) filter (where delivery_status = 'ready_for_dispatch'),
    'out_for_delivery_orders', count(*) filter (where delivery_status = 'out_for_delivery'),
    'delivered_orders', count(*) filter (where delivery_status = 'delivered'),
    'cancelled_orders', count(*) filter (where delivery_status = 'cancelled'),
    'received_orders', count(*) filter (where delivery_status = 'order_received'),
    'total_order_value', coalesce(sum(grand_total) filter (where delivery_status <> 'cancelled'), 0),
    'total_amount_received', coalesce(sum(amount_paid), 0),
    'pending_payments_amount', coalesce(sum(balance_due) filter (where delivery_status <> 'cancelled'), 0),
    'partially_paid_orders', count(*) filter (where payment_status = 'partially_paid' and delivery_status <> 'cancelled'),
    'unpaid_orders', count(*) filter (where payment_status = 'unpaid' and delivery_status <> 'cancelled'),
    'cod_pending_amount', coalesce(sum(balance_due) filter (where payment_method = 'cod' and payment_status <> 'paid' and delivery_status <> 'cancelled'), 0),
    'cod_pending_orders', count(*) filter (where payment_method = 'cod' and payment_status <> 'paid' and delivery_status <> 'cancelled'),
    'customers', (select count(*) from public.customers)
  ) from public.orders
$$;

revoke execute on function public.dashboard_stats(timestamptz, timestamptz) from public, anon;
grant execute on function public.dashboard_stats(timestamptz, timestamptz) to authenticated, service_role;

-- Done! All existing data is intact and all new features are enabled.
