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
