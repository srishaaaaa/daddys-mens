-- The membership fee alert gets its own sound switch (the stock alarm has one in shop_settings). Safe to re-run.
alter table membership_settings add column if not exists fee_alert_sound boolean not null default true;
