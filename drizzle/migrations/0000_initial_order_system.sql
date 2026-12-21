
-- Roles ---------------------------------------------------------------
create type public.app_role as enum ('owner');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users can read their own roles" on public.user_roles
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- Emails allowed to become owner (not readable through the API)
create table public.owner_emails (email text primary key);
grant all on public.owner_emails to service_role;
alter table public.owner_emails enable row level security;
insert into public.owner_emails (email) values ('revanthmay@gmail.com');

create or replace function public.assign_owner_role()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if exists (select 1 from public.owner_emails where email = lower(new.email)) then
    insert into public.user_roles (user_id, role) values (new.id, 'owner')
    on conflict (user_id, role) do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.assign_owner_role() from public, anon, authenticated;

create trigger on_auth_user_created_assign_owner
  after insert on auth.users
  for each row execute function public.assign_owner_role();

-- Products ------------------------------------------------------------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  category text check (category is null or length(category) <= 100),
  price numeric(12,2) check (price is null or price >= 0),
  created_at timestamptz not null default now()
);
create unique index products_name_key on public.products (lower(btrim(name)));
create index products_category_idx on public.products (category);
grant select, insert, update, delete on public.products to authenticated;
grant all on public.products to service_role;
alter table public.products enable row level security;
create policy "Owner manages products" on public.products for all to authenticated
  using ((select public.has_role((select auth.uid()), 'owner')))
  with check ((select public.has_role((select auth.uid()), 'owner')));

-- Customers -----------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 150),
  mobile text not null unique check (mobile ~ '^\+?[0-9]{7,15}$'),
  address text check (address is null or length(address) <= 500),
  created_at timestamptz not null default now()
);
create index customers_name_idx on public.customers (lower(name));
grant select, insert, update, delete on public.customers to authenticated;
grant all on public.customers to service_role;
alter table public.customers enable row level security;
create policy "Owner manages customers" on public.customers for all to authenticated
  using ((select public.has_role((select auth.uid()), 'owner')))
  with check ((select public.has_role((select auth.uid()), 'owner')));

-- Orders --------------------------------------------------------------
create sequence public.order_no_seq start 1;
grant usage on sequence public.order_no_seq to authenticated, service_role;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no bigint not null unique default nextval('public.order_no_seq'),
  order_code text generated always as ('ED-' || lpad(order_no::text, 5, '0')) stored,
  customer_id uuid not null references public.customers(id) on delete restrict,
  customer_name text not null,
  mobile text not null,
  address text,
  notes text check (notes is null or length(notes) <= 2000),
  total_amount numeric(14,2) not null default 0,
  order_date timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter sequence public.order_no_seq owned by public.orders.order_no;
create index orders_customer_id_idx on public.orders (customer_id, order_date desc);
create index orders_order_date_idx on public.orders (order_date desc, id);
create index orders_mobile_idx on public.orders (mobile);
grant select, insert, update, delete on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "Owner manages orders" on public.orders for all to authenticated
  using ((select public.has_role((select auth.uid()), 'owner')))
  with check ((select public.has_role((select auth.uid()), 'owner')));

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null check (length(btrim(product_name)) between 1 and 200),
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price numeric(12,2) check (unit_price is null or unit_price >= 0),
  position int not null default 0
);
create index order_items_order_id_idx on public.order_items (order_id, position);
create index order_items_product_id_idx on public.order_items (product_id);
grant select, insert, update, delete on public.order_items to authenticated;
grant all on public.order_items to service_role;
alter table public.order_items enable row level security;
create policy "Owner manages order items" on public.order_items for all to authenticated
  using ((select public.has_role((select auth.uid()), 'owner')))
  with check ((select public.has_role((select auth.uid()), 'owner')));

-- Save an order (new or edited) with all its products in one step ------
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
    insert into public.orders (customer_id, customer_name, mobile, address, notes, total_amount)
    values (v_customer, v_name, v_mobile, v_address, v_notes, v_total)
    returning id into v_order;
  else
    update public.orders
      set customer_id = v_customer, customer_name = v_name, mobile = v_mobile,
          address = v_address, notes = v_notes, total_amount = v_total
      where id = p_order_id
      returning id into v_order;
    if v_order is null then raise exception 'Order not found'; end if;
    delete from public.order_items where order_id = v_order;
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

-- Customer list with order totals --------------------------------------
create view public.customer_summaries with (security_invoker = true) as
select c.id, c.name, c.mobile, c.address, c.created_at,
       count(o.id)::int as order_count,
       max(o.order_date) as last_order_at,
       coalesce(sum(o.total_amount), 0)::numeric as total_spent
from public.customers c
left join public.orders o on o.customer_id = c.id
group by c.id;
grant select on public.customer_summaries to authenticated;
grant all on public.customer_summaries to service_role;

-- Dashboard and report numbers -----------------------------------------
create or replace function public.dashboard_stats(p_today_start timestamptz, p_month_start timestamptz)
returns jsonb language sql stable security invoker set search_path = public
as $$
  select jsonb_build_object(
    'total_orders', count(*),
    'today_orders', count(*) filter (where order_date >= p_today_start),
    'month_orders', count(*) filter (where order_date >= p_month_start),
    'today_amount', coalesce(sum(total_amount) filter (where order_date >= p_today_start), 0),
    'month_amount', coalesce(sum(total_amount) filter (where order_date >= p_month_start), 0),
    'customers', (select count(*) from public.customers)
  ) from public.orders
$$;
revoke execute on function public.dashboard_stats(timestamptz, timestamptz) from public, anon;
grant execute on function public.dashboard_stats(timestamptz, timestamptz) to authenticated, service_role;

create or replace function public.report_summary(p_from timestamptz, p_to timestamptz, p_tz text default 'Asia/Kolkata')
returns jsonb language sql stable security invoker set search_path = public
as $$
  with o as (
    select * from public.orders where order_date >= p_from and order_date < p_to
  )
  select jsonb_build_object(
    'order_count', (select count(*) from o),
    'total_amount', (select coalesce(sum(total_amount), 0) from o),
    'customer_count', (select count(distinct customer_id) from o),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'orders', d.orders, 'amount', d.amount) order by d.day)
      from (select (order_date at time zone p_tz)::date as day, count(*) as orders, sum(total_amount) as amount
            from o group by 1) d), '[]'::jsonb),
    'top_products', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.name, 'quantity', t.quantity, 'amount', t.amount, 'orders', t.orders)
                       order by t.orders desc, t.quantity desc)
      from (select i.product_name as name, sum(i.quantity) as quantity,
                   sum(i.quantity * coalesce(i.unit_price, 0)) as amount,
                   count(distinct i.order_id) as orders
            from public.order_items i join o on o.id = i.order_id
            group by i.product_name order by count(distinct i.order_id) desc, sum(i.quantity) desc limit 10) t), '[]'::jsonb)
  )
$$;
revoke execute on function public.report_summary(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.report_summary(timestamptz, timestamptz, text) to authenticated, service_role;

-- Catalogue as shown on https://www.exoticdelights.in/ ------------------
insert into public.products (name, category, price) values
  ('Dry Fruit Cookies 400g', 'Bakery', 399),
  ('Chand biscuits (Authentic) 400g', 'Bakery', 239),
  ('Hyderabadi style Osmania biscuits 400g', 'Bakery', 249),
  ('Cashew nuts cookies 400g', 'Bakery', 349),
  ('Pistachio cookies 400g', 'Bakery', 479),
  ('Dum ke Roat (Authentic Style)', 'Bakery', 400),
  ('Sunflower Oil - 1/2 Ltr', 'Cold pressed Oils', 190),
  ('Sunflower Oil - 1 Ltr', 'Cold pressed Oils', 375),
  ('Ground Nuts Oil - 1/2 Ltr', 'Cold pressed Oils', 190),
  ('Ground Nuts Oil - 1 Ltr', 'Cold pressed Oils', 375),
  ('Sesame Oil - 1/2 Ltr', 'Cold pressed Oils', 275),
  ('Sesame Oil - 1 Ltr', 'Cold pressed Oils', 550),
  ('Black Sesame Oil', 'Cold pressed Oils', 190),
  ('Black Sesame Oil - 1 Ltr', 'Cold pressed Oils', 375),
  ('Saffola Oil - 1/2 Ltr', 'Cold pressed Oils', 200),
  ('Saffalo Oil - 1 Ltr', 'Cold pressed Oils', 420),
  ('Coconut Oil - 1/2 Ltr', 'Cold pressed Oils', 300),
  ('Coconut Oil - 1 Ltr', 'Cold pressed Oils', 600),
  ('Badam Oil - 1/2 Ltr', 'Cold pressed Oils', 1550),
  ('Badam Oil - 1 Ltr', 'Cold pressed Oils', 3100),
  ('Olive Oil - 1/2 Ltr', 'Cold pressed Oils', 1050),
  ('Olive Oil - 1 Ltr', 'Cold pressed Oils', 2100),
  ('Mustered Oil - 1/2 Ltr', 'Cold pressed Oils', 175),
  ('Mustered Oil - 1 Ltr', 'Cold pressed Oils', 350),
  ('Flax Seeds Oil - 1/2 Ltr', 'Cold pressed Oils', 315),
  ('Flax Seeds Oil - 1Ltr', 'Cold pressed Oils', 630),
  ('Dry Cranberry - 250gm', 'Dry Fruits', 220),
  ('Dry Cranberry - 1kg', 'Dry Fruits', 1080),
  ('Jumbo Rolled Oats - 500gm', 'Dry Fruits', 90),
  ('Jumbo Rolled Oats - 1kg', 'Dry Fruits', 175),
  ('Instant Oats - 500gm', 'Dry Fruits', 90),
  ('Instant Oats - 1kg', 'Dry Fruits', 175),
  ('Basil Seeds - 250gm', 'Dry Fruits', 100),
  ('Basil Seeds - 1kg', 'Dry Fruits', 400),
  ('Khishmis (Black) - 250gm', 'Dry Fruits', 175),
  ('Khishmis (Black) - 1kg', 'Dry Fruits', 700),
  ('Pista (Shell) - 250gm', 'Dry Fruits', 600),
  ('Pista (Shell) - 1kg', 'Dry Fruits', 2400),
  ('Flax Seeds - 250gm', 'Dry Fruits', 85),
  ('Flax Seeds - 1kg', 'Dry Fruits', 300),
  ('Pumpkin Seeds - 250gm', 'Dry Fruits', 240),
  ('Pumpkin Seeds - 1kg', 'Dry Fruits', 960),
  ('Chia Seeds - 250gm', 'Dry Fruits', 160),
  ('Chia Seeds - 1kg', 'Dry Fruits', 600),
  ('Amla Candy - 250gm', 'Dry Fruits', 160),
  ('Amla Candy - 1kg', 'Dry Fruits', 600),
  ('Dates - 250gm', 'Dry Fruits', 225),
  ('Dates - 1kg', 'Dry Fruits', 950),
  ('Anjeer - 250gm', 'Dry Fruits', 450),
  ('Anjeer - 1kg', 'Dry Fruits', 1650),
  ('Cashew - 250gm', 'Dry Fruits', 300),
  ('Cashew - 1kg', 'Dry Fruits', 1200),
  ('Sunflower Seeds - 250gm', 'Dry Fruits', 90),
  ('Sunflower Seeds - 1kg', 'Dry Fruits', 350),
  ('Watermelon Seeds - 250gm', 'Dry Fruits', 250),
  ('Watermelon Seeds - 1kg', 'Dry Fruits', 960),
  ('Dry Kiwi - 250gm', 'Dry Fruits', 185),
  ('Dry Kiwi - 1kg', 'Dry Fruits', 690),
  ('Almonds - 250gm', 'Dry Fruits', 325),
  ('Khishmis - 250gm', 'Dry Fruits', 185),
  ('Khishmis - 1kg', 'Dry Fruits', 750),
  ('Almonds - 1kg', 'Dry Fruits', 1300),
  ('Basmati Rice - 500gm', 'Groceries', 200),
  ('Basmati Rice - 1 Kg', 'Groceries', 200),
  ('Rice - 500gm', 'Groceries', 200),
  ('Rice - 1 Kg', 'Groceries', 200),
  ('Wheat Rava - 500 Gm', 'Groceries', 200),
  ('Wheat Rava - 1 Kg', 'Groceries', 200),
  ('Bansi Rava - 500 Gm', 'Groceries', 200),
  ('Bansi Rava - 1 Kg', 'Groceries', 200),
  ('Suji Rava - 500 Gm', 'Groceries', 200),
  ('Suji Rava - 1 Kg', 'Groceries', 200),
  ('Idly Rice - 500 Gm', 'Groceries', 200),
  ('Idly Rice - 1 Kg', 'Groceries', 200),
  ('Red Poha - 500 Gm', 'Groceries', 200),
  ('Red Poha - 1 Kg', 'Groceries', 200),
  ('White Poha - 500 Gm', 'Groceries', 200),
  ('White Poha - 1 Kg', 'Groceries', 200),
  ('Idly Rava - 500 Gm', 'Groceries', 200),
  ('Idly Rava - 1 Kg', 'Groceries', 200),
  ('Rice Rava - 500 Gm', 'Groceries', 250),
  ('Rice Rava - 1 Kg', 'Groceries', 200),
  ('Jowar Powder - 500 gms', 'Millet', 100),
  ('Rice Powder - 500 gms', 'Millet', 100),
  ('Godhima Pindi ( Wheat Powder) -500gms', 'Millet', 100),
  ('Barley - 100 gms', 'Millet', 100),
  ('Jonna Millet Rawa - 500 gms', 'Millet', 100),
  ('Jonnalu ( Jowar white Millet) - 500 gms', 'Millet', 100),
  ('Jonnalu ( Jowar Yellow Millet) - 500 gms', 'Millet', 100),
  ('Koralu ( Foxtail Rawa) - 500 gms', 'Millet', 100),
  ('Korralu( Foxtail Rawa) - 500 gms', 'Millet', 100),
  ('Arikelu ( Kodo Millet Rawa) - 500 gms', 'Millet', 100),
  ('Arikelu ( Kodo Millet) - 500gms', 'Millet', 100),
  ('Samalu ( Little Millet) -500 gms', 'Millet', 100),
  ('Little Millet Rawa ( Samalu) - 500 gms', 'Millet', 200),
  ('Barnyard ( Udalu) - 1kg', 'Millet', 100),
  ('Barnyard ( Udalu) - 500 gms', 'Millet', 500),
  ('Foxtail Millet Flakes 200g', 'Millet', 120),
  ('Barnyard Millet Flakes 200g', 'Millet', 130),
  ('Little Millet Flakes 200g', 'Millet', 125),
  ('Kodo Millet Flakes 200g', 'Millet', 125),
  ('Browntop Millet Flakes 200g', 'Millet', 135),
  ('Jowar Flakes 200g', 'Millet', 110),
  ('Barley Flakes 200g', 'Millet', 110),
  ('Amaranth (Rajgira) Flakes 200g', 'Millet', 140),
  ('Barnyard Millet Noodles', 'Millet', 95),
  ('Kodo Millet Noodles', 'Millet', 95),
  ('Beetroot Wheat Noodles', 'Millet', 99),
  ('Instant Ragi Dosa Mix', 'Millet', 150),
  ('Andhra Special Avakaya 250g', 'Pickles', 210),
  ('Andhra Avakaya · No Garlic 250g', 'Pickles', 220),
  ('Amla Pickle 250g', 'Pickles', 186),
  ('Bitter Gourd Pickle 250g', 'Pickles', 190),
  ('Brinjal Pickle 250g', 'Pickles', 180),
  ('Guntur Brinjal Pickle 500g', 'Pickles', 320),
  ('Cauliflower Pickle 500g', 'Pickles', 340),
  ('Allam Murabba · Ginger Preserve', 'Pickles', 240),
  ('Pesalu (Green Gram) - 1 Kg', 'Pulses', 200),
  ('Pesalu (Green Gram) - 500gm', 'Pulses', 200),
  ('Kandhi Pappu (Toor Dal) - 500gm', 'Pulses', 200),
  ('Kandhi Pappu (Toor Dal) - 1 Kg', 'Pulses', 200),
  ('Verusenaga Gullu (Ground Nuts) - 500gm', 'Pulses', 200),
  ('Verusenaga Gullu (Ground Nuts) - 1 Kg', 'Pulses', 200),
  ('Red kandhi Pappu (Masoor Dal) - 500gm', 'Pulses', 200),
  ('Red kandhi Pappu (Masoor Dal) - 1 Kg', 'Pulses', 200),
  ('Minna Pappu Gullu (White Whole Urad Dal) - 500gm', 'Pulses', 200),
  ('Minna Pappu Gullu (White Whole Urad Dal) - 1 Kg', 'Pulses', 200),
  ('Minna Pappu (White Split Urad Dal) - 500gm', 'Pulses', 200),
  ('Minna Pappu (White split Urad Dal) - 1 Kg', 'Pulses', 200),
  ('Minna Pappu (Black split Urad Dal) - 500gm', 'Pulses', 200),
  ('Minna Pappu (Black split Urad Dal) - 1 Kg', 'Pulses', 200),
  ('Batani - 500gm', 'Pulses', 200),
  ('Batani - 1 Kg', 'Pulses', 200),
  ('Pachi senga Pappu (Split Chana dal) - 500gm', 'Pulses', 200),
  ('Pachi senga Pappu (Split Chana dal) - 1 Kg', 'Pulses', 200),
  ('Pesara pappu (Moong dal) - 500gm', 'Pulses', 200),
  ('Pesara pappu (Moong dal) - 1 Kg', 'Pulses', 200),
  ('Rajma - 500gm', 'Pulses', 200),
  ('Rajma - 1 Kg', 'Pulses', 200),
  ('Chutney Pappu (Bengal Gram) - 500gm', 'Pulses', 200),
  ('Chutney Pappu (Bengal Gram) - 1kg', 'Pulses', 200),
  ('Kabuli Chana - 500gm', 'Pulses', 200),
  ('Kabuli Channa - 1 Kg', 'Pulses', 200),
  ('Brown Channa - 500gm', 'Pulses', 200),
  ('Brown Channa - 1 Kg', 'Pulses', 200),
  ('Bobbaralu (Black Eyed peas) - 500gm', 'Pulses', 200),
  ('Bobbaralu (Black Eyed peas) - 1 Kg', 'Pulses', 200),
  ('Ulavalu (Horse Gram) - 500Gm', 'Pulses', 200),
  ('Ulavalu (Horse Gram) - 1 Kg', 'Pulses', 200),
  ('Anasapuvvu ( Star Anise) - 100 gms', 'Spices', 100),
  ('Red Chillies - 100 gms', 'Spices', 100),
  ('Dhalchina Chekka (Cinnamon) - 100gms', 'Spices', 100),
  ('Jeera (Cumin Seeds) - 100gms', 'Spices', 200),
  ('Soump ( Fennel Seeds) - 100 gms', 'Spices', 100),
  ('Pasupu ( Turmeric Powder) - 100 gms', 'Spices', 100),
  ('Red Chilli Powder ( Curries Karam) - 100 gms', 'Spices', 100),
  ('Dhaniyalu (Coriander Seeds) - 100 gms', 'Spices', 100),
  ('Marati Mogga (Kapoc Buds) - 100 gms', 'Spices', 100),
  ('Menthi (Fenugreek Seeds) - 100 gms', 'Spices', 100),
  ('Soda Salt - 100 gms', 'Spices', 100),
  ('Shahjeera - 100 gms', 'Spices', 100),
  ('Elachi (Cardamom) - 100gms', 'Spices', 200),
  ('Miryalu ( Black Pepper) - 100 gms', 'Spices', 100),
  ('Japathri (Mace) - 100gms', 'Spices', 200),
  ('Lavangalu ( Black Pepper) - 100 gms', 'Spices', 100),
  ('Jajikaya (Nutmeg) - 100 gms', 'Spices', 100),
  ('Biryani Akku (Bay leaf) - 100 gms', 'Spices', 100);
