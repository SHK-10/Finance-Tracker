-- Create account-specific cash, bank, card, and mobile wallet records.
create table if not exists public.money_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  name text not null,
  account_type text not null default 'other',
  opening_balance numeric(14,2) not null default 0,
  currency text not null default 'NPR',
  created_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

alter table public.money_accounts add column if not exists credit_limit numeric(14,2);
alter table public.money_accounts add column if not exists statement_day integer;
alter table public.money_accounts add column if not exists due_day integer;

alter table public.transactions
  add column if not exists payment_account_id text,
  add column if not exists payment_account_name text;

alter table public.money_accounts enable row level security;
drop policy if exists "Users manage their own Folio rows" on public.money_accounts;
create policy "Users manage their own Folio rows" on public.money_accounts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.money_accounts to authenticated;

notify pgrst, 'reload schema';
