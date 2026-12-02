-- Run this in the Supabase SQL Editor.
-- user_app_data stores full local records; feature tables mirror their rows
-- using the same app account and authenticated user ownership.

-- One application profile per Supabase Auth user.
create table if not exists public.users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Create/update the public profile as part of Supabase Auth registration.
-- This also works when email confirmation means signup returns no session.
create or replace function public.handle_new_folio_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (user_id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (user_id) do update
    set email = excluded.email,
        full_name = excluded.full_name,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_folio_auth_user_created on auth.users;
create trigger on_folio_auth_user_created
  after insert or update of email, raw_user_meta_data on auth.users
  for each row execute function public.handle_new_folio_user();

-- Backfill accounts created before this trigger was installed.
insert into public.users (user_id, email, full_name)
select id, coalesce(email, ''), coalesce(raw_user_meta_data ->> 'full_name', '')
from auth.users
on conflict (user_id) do update
  set email = excluded.email,
      full_name = case when excluded.full_name <> '' then excluded.full_name else public.users.full_name end,
      updated_at = now();

create table if not exists public.user_app_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, storage_key)
);

-- Shared row shape keeps feature records flexible while preserving ownership
-- and separation between Personal, Family, and custom in-app accounts.
create table if not exists public.account_profiles (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.transactions (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  name text,
  amount numeric(14,2),
  type text,
  category text,
  transaction_date date,
  notes text,
  tags text[] not null default '{}',
  is_demo boolean not null default false,
  source text,
  financial_goal_id text,
  goal_activity text,
  payment_account_id text,
  payment_account_name text,
  to_payment_account_id text,
  to_payment_account_name text,
  recurring_id text,
  recurring_due_date date,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.budgets (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  category text not null,
  monthly_limit numeric(14,2) not null default 0,
  alert_threshold integer not null default 80,
  rollover_mode text not null default 'none',
  sweep_goal_id text,
  rollover_started_at date,
  swept_months text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.financial_goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  name text not null,
  goal_type text not null default 'custom',
  target_amount numeric(14,2) not null default 0,
  saved_amount numeric(14,2) not null default 0,
  monthly_contribution numeric(14,2) not null default 0,
  target_months integer,
  custom_target boolean not null default false,
  configured boolean not null default false,
  created_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.financial_plan_settings (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.money_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  name text not null,
  account_type text not null default 'other',
  opening_balance numeric(14,2) not null default 0,
  currency text not null default 'NPR',
  credit_limit numeric(14,2),
  statement_day integer,
  due_day integer,
  created_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.net_worth_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  record_type text not null,
  name text,
  entry_type text,
  amount numeric(14,2),
  snapshot_date date,
  assets numeric(14,2),
  liabilities numeric(14,2),
  net_worth numeric(14,2),
  transaction_flow numeric(14,2),
  tracked_liabilities numeric(14,2),
  transactions_included boolean,
  tracked_liabilities_included boolean,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.loans (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  name text not null,
  original_amount numeric(14,2) not null default 0,
  current_balance numeric(14,2) not null default 0,
  interest_rate numeric(8,4) not null default 0,
  monthly_payment numeric(14,2) not null default 0,
  due_day integer not null default 0,
  payments jsonb not null default '[]'::jsonb,
  created_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.recurring_transactions (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  name text not null,
  amount numeric(14,2) not null default 0,
  type text not null default 'expense',
  category text not null default 'Other',
  frequency text not null default 'monthly',
  start_date date,
  end_date date,
  approval_mode text not null default 'ask',
  active boolean not null default true,
  next_due date,
  pending_due_date date,
  month_day integer,
  month_of_year integer,
  payment_account_id text,
  payment_account_name text,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

create table if not exists public.reminders (
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  record_id text not null,
  title text not null default '',
  kind text not null default 'custom',
  amount numeric(14,2) not null default 0,
  due_at timestamptz,
  repeat text not null default 'none',
  notes text not null default '',
  enabled boolean not null default true,
  delivered boolean not null default false,
  created_at timestamptz,
  last_notified_at timestamptz,
  goal_reminder text,
  salary_day integer,
  updated_at timestamptz not null default now(),
  primary key (user_id, account_id, record_id)
);

-- Apply owner-only row security to every table.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'users', 'user_app_data', 'account_profiles', 'transactions', 'budgets',
    'financial_goals', 'financial_plan_settings', 'money_accounts', 'net_worth_entries', 'loans',
    'recurring_transactions', 'reminders'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('drop policy if exists "Users manage their own Folio rows" on public.%I', table_name);
    execute format(
      'create policy "Users manage their own Folio rows" on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      table_name
    );
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
  end loop;
end $$;

-- The app uses Realtime for the key/value sync table. Add it only if needed.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_app_data'
  ) then
    alter publication supabase_realtime add table public.user_app_data;
  end if;
end $$;
