-- Add transfer destination account columns on transactions and credit card fields on money_accounts.
alter table public.transactions add column if not exists to_payment_account_id text;
alter table public.transactions add column if not exists to_payment_account_name text;

alter table public.money_accounts add column if not exists credit_limit numeric(14,2);
alter table public.money_accounts add column if not exists statement_day integer;
alter table public.money_accounts add column if not exists due_day integer;
