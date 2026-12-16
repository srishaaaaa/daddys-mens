-- ===== 0001_init.sql =====
-- ── Tables ─────────────────────────────────────────────────────────
create table if not exists products (
  id            text primary key default gen_random_uuid()::text,
  name          text not null,
  description   text not null default '',
  default_price numeric(12,2) not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists orders (
  id             text primary key,                 -- INV-<year>-XXXXX
  customer_name  text not null default 'Guest',
  customer_phone text not null default '',
  source         text not null check (source in ('ONLINE','OFFLINE')),
  status         text not null check (status in ('COMPLETED','PENDING')),
  subtotal        numeric(12,2) not null default 0,
  discount_type   text not null default 'FIXED' check (discount_type in ('PERCENT','FIXED')),
  discount_value  numeric(12,2) not null default 0,
  discount_amount numeric(12,2) not null default 0,
  delivery_fee    numeric(12,2) not null default 0,
  grand_total     numeric(12,2) not null default 0,
  cash_received   numeric(12,2) not null default 0,
  created_at      timestamptz not null default now()
);

create table if not exists order_items (
  id             bigserial primary key,
  order_id       text not null references orders(id) on delete cascade,
  position       int  not null,
  snapshot_name  text not null,
  snapshot_desc  text not null default '',
  snapshot_price numeric(12,2) not null,
  quantity       int  not null
);

create index if not exists idx_order_items_order_id on order_items(order_id);
create index if not exists idx_orders_created_at    on orders(created_at desc);
create index if not exists idx_orders_phone         on orders(customer_phone);

-- ── Lock the tables down (CRITICAL for Supabase) ───────────────────
-- RLS ON + no policies => publishable/anon key can read/write NOTHING.
-- The server uses the secret key, which bypasses RLS.
alter table products    enable row level security;
alter table orders      enable row level security;
alter table order_items enable row level security;

-- ── Atomic order write (order + items in one transaction) ──────────
create or replace function create_order(payload jsonb)
returns void
language plpgsql
as $$
declare
  item jsonb;
  idx  int := 0;
begin
  insert into orders (id, customer_name, customer_phone, source, status,
        subtotal, discount_type, discount_value, discount_amount,
        delivery_fee, grand_total, cash_received, created_at)
  values (
    payload->>'id',
    coalesce(payload->>'customer_name','Guest'),
    coalesce(payload->>'customer_phone',''),
    payload->>'source',
    payload->>'status',
    (payload->>'subtotal')::numeric,
    payload->>'discount_type',
    (payload->>'discount_value')::numeric,
    (payload->>'discount_amount')::numeric,
    (payload->>'delivery_fee')::numeric,
    (payload->>'grand_total')::numeric,
    (payload->>'cash_received')::numeric,
    coalesce((payload->>'created_at')::timestamptz, now())
  )
  on conflict (id) do update set
    customer_name=excluded.customer_name, customer_phone=excluded.customer_phone,
    source=excluded.source, status=excluded.status, subtotal=excluded.subtotal,
    discount_type=excluded.discount_type, discount_value=excluded.discount_value,
    discount_amount=excluded.discount_amount, delivery_fee=excluded.delivery_fee,
    grand_total=excluded.grand_total, cash_received=excluded.cash_received;

  delete from order_items where order_id = payload->>'id';

  for item in select * from jsonb_array_elements(payload->'order_items')
  loop
    insert into order_items (order_id, position, snapshot_name, snapshot_desc, snapshot_price, quantity)
    values (payload->>'id', idx, item->>'snapshot_name',
            coalesce(item->>'snapshot_desc',''),
            (item->>'snapshot_price')::numeric, (item->>'quantity')::int);
    idx := idx + 1;
  end loop;
end;
$$;

-- ===== 0002_inventory.sql =====
-- Inventory: categories, stock tracking on products, and a stock-movement ledger.
-- Safe to re-run.

create table if not exists categories (
  id         text primary key default gen_random_uuid()::text,
  name       text not null unique,
  created_at timestamptz not null default now()
);

alter table products add column if not exists category           text not null default 'General';
alter table products add column if not exists item_type          text not null default 'PRODUCT';
alter table products add column if not exists cost_price         numeric(12,2) not null default 0;
alter table products add column if not exists current_stock      numeric;          -- null for services
alter table products add column if not exists low_stock_alert    numeric;          -- null for services
alter table products add column if not exists offer_discount_pct numeric not null default 0;
alter table products add column if not exists offer_price        numeric;
alter table products add column if not exists is_active          boolean not null default true;

do $$ begin
  alter table products add constraint products_item_type_check check (item_type in ('PRODUCT','SERVICE'));
exception when duplicate_object then null; end $$;

create table if not exists stock_movements (
  id           bigserial primary key,
  product_id   text references products(id) on delete set null,
  product_name text not null,
  movement_type text not null check (movement_type in ('OPENING','RESTOCK','RETURN','LOSS','RECONCILE','SALE','EDIT')),
  quantity     numeric not null,         -- signed: + in / - out
  stock_before numeric not null,
  stock_after  numeric not null,
  note         text not null default '',
  reference    text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists idx_stock_movements_created on stock_movements(created_at desc);
create index if not exists idx_stock_movements_product on stock_movements(product_id);

alter table categories      enable row level security;
alter table stock_movements enable row level security;

-- Deduct stock for a new bill. Items are matched to products by name (case-insensitive).
create or replace function record_sale_stock(p_order_id text, p_items jsonb)
returns void
language plpgsql
as $$
declare
  item jsonb;
  prod products%rowtype;
  qty numeric;
  after_qty numeric;
begin
  for item in select * from jsonb_array_elements(p_items) loop
    qty := coalesce((item->>'quantity')::numeric, 0);
    continue when qty <= 0;
    select * into prod from products
      where lower(name) = lower(item->>'snapshot_name')
        and item_type = 'PRODUCT' and current_stock is not null
      limit 1 for update;
    continue when not found;
    after_qty := greatest(prod.current_stock - qty, 0);
    continue when after_qty = prod.current_stock;  -- nothing to log
    update products set current_stock = after_qty, updated_at = now() where id = prod.id;
    insert into stock_movements (product_id, product_name, movement_type, quantity, stock_before, stock_after, note, reference)
    values (prod.id, prod.name, 'SALE', after_qty - prod.current_stock, prod.current_stock, after_qty, 'Sold via billing', p_order_id);
  end loop;
end;
$$;

-- ===== 0003_coupons.sql =====
-- Coupon management. Safe to re-run.
create table if not exists coupons (
  id          text primary key default gen_random_uuid()::text,
  code        text not null unique,
  percent     numeric not null check (percent > 0 and percent <= 100),
  min_order   numeric not null default 0,
  expires_at  date,
  usage_limit integer,                      -- null = unlimited
  used        integer not null default 0,
  active      boolean not null default true,
  restricted  boolean not null default false,       -- only works for phones it was sent to
  phones      jsonb not null default '[]'::jsonb,   -- 10-digit numbers it was sent to
  sent        integer not null default 0,
  created_at  timestamptz not null default now()
);
alter table coupons enable row level security;  -- server (secret key) only

-- Counts one use, refusing if the coupon is paused, expired or used up.
create or replace function redeem_coupon(p_code text)
returns boolean
language plpgsql
as $$
declare n int;
begin
  update coupons set used = used + 1
   where code = upper(p_code) and active
     and (expires_at is null or expires_at >= current_date)
     and (usage_limit is null or used < usage_limit);
  get diagnostics n = row_count;
  return n > 0;
end;
$$;

-- ===== 0004_upi_channel.sql =====
-- How a UPI payment reached the shop (counter_qr, whatsapp_link, guest_phone, gpay_number, other).
-- Safe to re-run.
alter table orders add column if not exists upi_channel text;

-- ===== 0005_loyalty.sql =====
-- Loyalty programme: settings, members, points ledger, gifts/rewards/offers, vouchers, WhatsApp messages.
-- Safe to re-run.

create table if not exists loyalty_settings (
  id         text primary key default 'default',
  config     jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists loyalty_customers (
  id          text primary key default gen_random_uuid()::text,
  code        text not null unique,
  phone       text not null unique,            -- 10-digit mobile, same key bills use
  name        text not null default '',
  email       text not null default '',
  birthday    text not null default '',
  anniversary text not null default '',
  status      text not null default 'active' check (status in ('active','inactive')),
  consent     boolean not null default false,  -- agreed to WhatsApp messages
  whatsapp    text not null default '',
  available   integer not null default 0 check (available >= 0),
  lifetime    integer not null default 0,
  redeemed    integer not null default 0,
  expired     integer not null default 0,
  note        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists loyalty_ledger (
  id             bigserial primary key,
  customer_id    text not null references loyalty_customers(id) on delete cascade,
  type           text not null,   -- purchase | redemption | adjustment | reward | refund_reversal | expiry ...
  points         integer not null, -- signed
  balance_before integer not null,
  balance_after  integer not null,
  order_id       text,
  description    text not null default '',
  actor          text not null default '',
  created_at     timestamptz not null default now()
);
create index if not exists idx_loyalty_ledger_customer on loyalty_ledger(customer_id, created_at desc);
create index if not exists idx_loyalty_ledger_created  on loyalty_ledger(created_at desc);

-- Gifts customers unlock with points, spending rewards (one JSON document each, see lib/loyalty/types.ts)
create table if not exists loyalty_rewards (
  id         text primary key default gen_random_uuid()::text,
  data       jsonb not null,
  created_at timestamptz not null default now()
);
-- Offers on the bill (for everyone)
create table if not exists loyalty_offers (
  id         text primary key default gen_random_uuid()::text,
  data       jsonb not null,
  created_at timestamptz not null default now()
);
-- Rewards a customer has earned (unlocked, claimed, cancelled, expired)
create table if not exists loyalty_vouchers (
  id          text primary key default gen_random_uuid()::text,
  customer_id text not null references loyalty_customers(id) on delete cascade,
  reward_id   text,
  status      text not null default 'issued',
  data        jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_loyalty_vouchers_customer on loyalty_vouchers(customer_id, status);

-- WhatsApp messages prepared for members (nothing is sent automatically)
create table if not exists loyalty_messages (
  id          text primary key default gen_random_uuid()::text,
  customer_id text not null references loyalty_customers(id) on delete cascade,
  type        text not null,
  phone       text not null,
  text        text not null,
  status      text not null default 'pending' check (status in ('pending','opened','failed')),
  error       text not null default '',
  order_id    text,
  created_at  timestamptz not null default now(),
  opened_at   timestamptz,
  opens       integer not null default 0
);
create index if not exists idx_loyalty_messages_created on loyalty_messages(created_at desc);

create table if not exists loyalty_audit (
  id          bigserial primary key,
  actor       text not null default '',
  action      text not null,
  customer_id text,
  reason      text not null default '',
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now()
);

alter table orders add column if not exists loyalty_customer_id text;
alter table orders add column if not exists loyalty_prev        integer;
alter table orders add column if not exists loyalty_earned      integer not null default 0;
alter table orders add column if not exists loyalty_used        integer not null default 0;
alter table orders add column if not exists loyalty_balance     integer;
alter table orders add column if not exists loyalty_discount    numeric not null default 0;

alter table loyalty_settings  enable row level security;
alter table loyalty_customers enable row level security;
alter table loyalty_ledger    enable row level security;
alter table loyalty_rewards   enable row level security;
alter table loyalty_offers    enable row level security;
alter table loyalty_vouchers  enable row level security;
alter table loyalty_messages  enable row level security;
alter table loyalty_audit     enable row level security;

-- Atomic points change: locks the member, never lets the balance go below zero, writes the ledger row.
create or replace function loyalty_apply(
  p_customer text, p_type text, p_points integer, p_order text, p_desc text, p_actor text
) returns integer
language plpgsql
as $$
declare
  c loyalty_customers%rowtype;
  after_bal integer;
begin
  select * into c from loyalty_customers where id = p_customer for update;
  if not found then raise exception 'Customer not found'; end if;
  after_bal := c.available + p_points;
  if after_bal < 0 then raise exception 'Not enough points (% available)', c.available; end if;
  update loyalty_customers set
    available  = after_bal,
    lifetime   = lifetime + greatest(p_points, 0),
    redeemed   = redeemed + greatest(-p_points, 0) * (case when p_type = 'redemption' then 1 else 0 end),
    updated_at = now()
  where id = p_customer;
  insert into loyalty_ledger (customer_id, type, points, balance_before, balance_after, order_id, description, actor)
  values (p_customer, p_type, p_points, c.available, after_bal, p_order, coalesce(p_desc, ''), coalesce(p_actor, ''));
  return after_bal;
end;
$$;

-- ===== 0006_expenses.sql =====
-- Expense tracker. Safe to re-run.
create table if not exists expense_categories (
  id         text primary key default gen_random_uuid()::text,
  name       text not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists idx_expense_categories_name on expense_categories (lower(name));

insert into expense_categories (name)
select unnest(array[
  'Stock Purchase', 'Rent', 'Salaries', 'Utilities', 'Electricity', 'Transport',
  'Marketing', 'Repairs & Maintenance', 'Taxes & Fees', 'Miscellaneous'
]) on conflict do nothing;

create table if not exists expenses (
  id           text primary key default gen_random_uuid()::text,
  title        text not null,
  category     text not null default 'General',
  amount       numeric(12,2) not null check (amount > 0),
  payment_mode text not null default 'CASH',   -- CASH | UPI | CARD | BANK | OTHER
  notes        text,
  expense_date date not null default current_date,
  created_at   timestamptz not null default now()
);
create index if not exists idx_expenses_date on expenses (expense_date desc);

alter table expense_categories enable row level security;
alter table expenses           enable row level security;

-- ===== 0007_shop_settings.sql =====
-- Shop settings edited from the app's Settings screen (UPI details, public website address).
-- Safe to re-run.
create table if not exists shop_settings (
  id             text primary key default 'default',
  upi_id         text not null default '',
  upi_name       text not null default '',
  upi_phone      text not null default '',
  upi_qr_minutes integer not null default 5,
  public_url     text not null default '',
  updated_at     timestamptz not null default now()
);
alter table shop_settings enable row level security;
insert into shop_settings (id) values ('default') on conflict do nothing;

-- ===== 0008_leftovers.sql =====
-- Coupon audience, split payments, product photos. Safe to re-run.
alter table coupons  add column if not exists audience   text not null default 'all' check (audience in ('all','regular','loyalty'));

alter table orders   add column if not exists split_cash numeric not null default 0;
alter table orders   add column if not exists split_upi  numeric not null default 0;
alter table orders   add column if not exists split_card numeric not null default 0;

alter table products add column if not exists image_url  text;


-- ===== 0009_shop_profile.sql =====
-- Shop details (invoices, coupons, payment links, WhatsApp) and passcodes. Safe to re-run.
-- Defaults are the values the app used before they were editable.
alter table shop_settings add column if not exists shop_name    text not null default 'Daddy''s Home';
alter table shop_settings add column if not exists shop_tagline text not null default 'Premium Menswear & Accessories';
alter table shop_settings add column if not exists shop_phone   text not null default '8056642706';
alter table shop_settings add column if not exists shop_email   text not null default 'divyadarshan409@gmail.com';
alter table shop_settings add column if not exists shop_address text not null default 'East 2nd Street, Near Bombay Bhavan, 1st Floor, Pudukkottai - 622001.';

-- Passcodes changed from the Settings screen (stored as salted hashes). Null = use ADMIN_PASSCODE / STAFF_PASSCODE from .env.
alter table shop_settings add column if not exists admin_pass_hash text;
alter table shop_settings add column if not exists staff_pass_hash text;


-- ===== 0010_gst_flag.sql =====
-- Explicit GST details on each bill, so analytics can split GST invoices from non-GST bills reliably.
-- Safe to re-run.
alter table orders add column if not exists is_gst        boolean not null default false;
alter table orders add column if not exists gst_inclusive boolean not null default false;
alter table orders add column if not exists gst_percent   numeric not null default 0;
alter table orders add column if not exists gst_amount    numeric not null default 0;

-- Bills saved before this column existed carry their GST as a "GST (x%)" line: read it back.
update orders o set
  is_gst = true,
  gst_inclusive = (i.snapshot_name ilike '%incl.%'),
  gst_percent = coalesce(nullif(substring(i.snapshot_name from 'GST \(([0-9.]+)%'), '')::numeric, 0),
  gst_amount = i.snapshot_price * i.quantity
from order_items i
where i.order_id = o.id and i.snapshot_name like 'GST (%' and o.is_gst = false;

-- ===== 0011_billing_defaults.sql =====
-- Billing defaults: the bill type and GST settings every new bill starts with. Safe to re-run.
alter table shop_settings add column if not exists default_gst           boolean not null default false;
alter table shop_settings add column if not exists default_gst_rate      numeric not null default 5;
alter table shop_settings add column if not exists default_gst_inclusive boolean not null default false;

-- ===== 0012_memberships.sql =====
-- Membership: a simple, free membership list (separate from loyalty). Safe to re-run.
create sequence if not exists membership_seq start 1;
create table if not exists memberships (
  id         text primary key default gen_random_uuid()::text,
  member_no  text not null unique default ('DH-' || lpad(nextval('membership_seq')::text, 5, '0')),
  name       text not null,
  phone      text not null,
  status     text not null default 'active' check (status in ('active', 'inactive')),
  joined_at  timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists idx_memberships_phone on memberships (phone);
alter table memberships enable row level security;

-- ===== 0013_membership_plans.sql =====
-- Membership plans, fees, expiry and payments; member details on bills. Safe to re-run.
create table if not exists membership_plans (
  id              text primary key default gen_random_uuid()::text,
  name            text not null,
  fee             numeric(12,2) not null default 0 check (fee >= 0),
  validity_months integer not null default 12 check (validity_months between 1 and 120),
  discount_pct    numeric(5,2) not null default 0 check (discount_pct between 0 and 100),
  birthday_pct    numeric(5,2) not null default 0 check (birthday_pct between 0 and 100),
  description     text not null default '',
  is_active       boolean not null default true,
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now()
);
alter table membership_plans enable row level security;

-- Three starter plans (editable in the Membership screen). Only added when there are no plans yet.
insert into membership_plans (name, fee, validity_months, discount_pct, birthday_pct, description, sort_order)
select * from (values
  ('Silver Membership',   199::numeric, 3,  5::numeric,  10::numeric, 'Basic member benefits: member discount on every bill.', 1),
  ('Gold Membership',     499::numeric, 6, 10::numeric,  15::numeric, 'Better discounts and early access to special offers.', 2),
  ('Platinum Membership', 999::numeric, 12, 15::numeric, 20::numeric, 'Premium benefits: the best discount and first pick of new arrivals.', 3)
) as v(name, fee, validity_months, discount_pct, birthday_pct, description, sort_order)
where not exists (select 1 from membership_plans);

alter table memberships add column if not exists plan_id        text;
alter table memberships add column if not exists plan_name      text not null default '';
alter table memberships add column if not exists expires_at     date;
alter table memberships add column if not exists payment_status text not null default 'paid' check (payment_status in ('paid', 'pending'));
alter table memberships add column if not exists birthday       date;

create table if not exists membership_payments (
  id         text primary key default gen_random_uuid()::text,
  member_id  text not null references memberships(id) on delete cascade,
  plan_name  text not null default '',
  amount     numeric(12,2) not null default 0,
  status     text not null default 'paid' check (status in ('paid', 'pending')),
  kind       text not null default 'join' check (kind in ('join', 'renewal')),
  created_at timestamptz not null default now(),
  paid_at    timestamptz
);
create index if not exists idx_membership_payments_member on membership_payments (member_id);
alter table membership_payments enable row level security;

-- Bills remember which member discount was applied.
alter table orders add column if not exists member_no   text;
alter table orders add column if not exists member_plan text;

-- ===== 0014_membership_smart.sql =====
-- Smart membership: eligibility rules on plans, how a member joined, settings, WhatsApp message queue, and
-- membership details on bills. Safe to re-run.

alter table membership_plans add column if not exists eligibility text not null default 'manual';
alter table membership_plans drop constraint if exists membership_plans_eligibility_check;
alter table membership_plans add constraint membership_plans_eligibility_check check (eligibility in ('manual', 'single_bill', 'cumulative'));
alter table membership_plans add column if not exists threshold       numeric(12,2) not null default 0 check (threshold >= 0);
alter table membership_plans add column if not exists min_bill        numeric(12,2) not null default 0 check (min_bill >= 0);
alter table membership_plans add column if not exists offer_text      text not null default '';
alter table membership_plans add column if not exists offer_valid_until date;

alter table memberships add column if not exists source text not null default 'manual';
alter table memberships drop constraint if exists memberships_source_check;
alter table memberships add constraint memberships_source_check check (source in ('manual', 'single_bill', 'cumulative'));

alter table membership_payments add column if not exists from_plan text not null default '';
alter table membership_payments add column if not exists source    text not null default 'manual';
alter table membership_payments drop constraint if exists membership_payments_kind_check;
alter table membership_payments add constraint membership_payments_kind_check check (kind in ('join', 'renewal', 'upgrade'));

create table if not exists membership_settings (
  id                text primary key default 'default',
  eligibility_basis text not null default 'net' check (eligibility_basis in ('net', 'subtotal')),
  msg_activation    boolean not null default true,
  msg_upgrade       boolean not null default true,
  msg_renewal       boolean not null default true,
  msg_expiry        boolean not null default true,
  msg_eligibility   boolean not null default true,
  msg_offers        boolean not null default true,
  reminder_days     text not null default '7,3,0',
  updated_at        timestamptz not null default now()
);
insert into membership_settings (id) values ('default') on conflict do nothing;
alter table membership_settings enable row level security;

-- WhatsApp messages the shop sends with one tap (the app opens the chat; there is no sending API).
create table if not exists membership_messages (
  id           text primary key default gen_random_uuid()::text,
  member_id    text references memberships(id) on delete set null,
  phone        text not null,
  name         text not null default '',
  kind         text not null check (kind in ('activation', 'upgrade', 'renewal', 'expiry', 'eligibility', 'offer')),
  text         text not null,
  status       text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  reminder_key text unique,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz
);
create index if not exists idx_membership_messages_status on membership_messages (status, created_at desc);
alter table membership_messages enable row level security;

-- Bills: the fee charged, and what happened to the membership on that bill.
alter table orders add column if not exists membership_fee numeric not null default 0;
alter table orders add column if not exists member_event    text;
alter table orders add column if not exists member_event_no text;
alter table orders add column if not exists member_offer    text;

-- ===== 0015_membership_rules.sql =====
-- Membership: product/category restrictions, an extra offer percentage, refunds on bills, and a setting for whether the
-- bill being made counts toward total-purchases eligibility. Safe to re-run.
alter table membership_plans add column if not exists only_categories text[] not null default '{}';
alter table membership_plans add column if not exists only_products   text[] not null default '{}';
alter table membership_plans add column if not exists offer_pct       numeric(5,2) not null default 0 check (offer_pct between 0 and 100);
alter table membership_settings add column if not exists count_current_bill boolean not null default true;

alter table orders add column if not exists member_offer_amount numeric not null default 0;
alter table orders add column if not exists refund_amount       numeric not null default 0;
alter table orders add column if not exists refunded_at         timestamptz;
alter table orders add column if not exists refund_note         text;

-- Pending membership fees get a due date, an alert when it passes and a WhatsApp reminder; payments remember how
-- they were paid. Shop settings get the switches for the low-stock alarm. Safe to re-run.
alter table memberships add column if not exists fee_due_date date;
alter table membership_payments add column if not exists method text;
alter table membership_payments add column if not exists note text;
alter table membership_settings add column if not exists fee_alerts boolean not null default true;
alter table membership_settings add column if not exists fee_due_days integer not null default 7 check (fee_due_days between 0 and 365);
alter table membership_settings add column if not exists msg_fee boolean not null default true;
alter table membership_messages drop constraint if exists membership_messages_kind_check;
alter table membership_messages add constraint membership_messages_kind_check
  check (kind in ('activation', 'upgrade', 'renewal', 'expiry', 'eligibility', 'offer', 'fee'));

alter table shop_settings add column if not exists stock_alarm       boolean not null default true;
alter table shop_settings add column if not exists stock_alarm_sound boolean not null default true;

-- The membership fee alert gets its own sound switch (the stock alarm has one in shop_settings). Safe to re-run.
alter table membership_settings add column if not exists fee_alert_sound boolean not null default true;

-- Which customer programmes run: off, membership only, loyalty only, or both (one per customer, with a priority
-- for customers who have both). Safe to re-run.
alter table shop_settings add column if not exists program_mode text not null default 'both';
alter table shop_settings drop constraint if exists shop_settings_program_mode_check;
alter table shop_settings add constraint shop_settings_program_mode_check check (program_mode in ('off', 'membership', 'loyalty', 'both'));
alter table shop_settings add column if not exists program_priority text not null default 'membership';
alter table shop_settings drop constraint if exists shop_settings_program_priority_check;
alter table shop_settings add constraint shop_settings_program_priority_check check (program_priority in ('membership', 'loyalty'));
