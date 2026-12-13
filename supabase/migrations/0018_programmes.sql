-- Which customer programmes run: off, membership only, loyalty only, or both (one per customer, with a priority
-- for customers who have both). Safe to re-run.
alter table shop_settings add column if not exists program_mode text not null default 'both';
alter table shop_settings drop constraint if exists shop_settings_program_mode_check;
alter table shop_settings add constraint shop_settings_program_mode_check check (program_mode in ('off', 'membership', 'loyalty', 'both'));
alter table shop_settings add column if not exists program_priority text not null default 'membership';
alter table shop_settings drop constraint if exists shop_settings_program_priority_check;
alter table shop_settings add constraint shop_settings_program_priority_check check (program_priority in ('membership', 'loyalty'));
