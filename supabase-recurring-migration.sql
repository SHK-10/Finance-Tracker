-- Convert an existing recurring_transactions table from JSON payloads to typed columns.
-- Existing schedules, including paused and pending schedules, are retained.
alter table public.recurring_transactions
  add column if not exists name text,
  add column if not exists amount numeric(14,2),
  add column if not exists type text,
  add column if not exists category text,
  add column if not exists frequency text,
  add column if not exists start_date date,
  add column if not exists end_date date,
  add column if not exists approval_mode text,
  add column if not exists active boolean,
  add column if not exists next_due date,
  add column if not exists pending_due_date date,
  add column if not exists month_day integer,
  add column if not exists month_of_year integer,
  add column if not exists payment_account_id text,
  add column if not exists payment_account_name text,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'recurring_transactions' and column_name = 'payload'
  ) then
    execute $sql$
      update public.recurring_transactions set
        name = coalesce(name, payload->>'name', ''),
        amount = coalesce(amount, nullif(payload->>'amount', '')::numeric, 0),
        type = coalesce(type, payload->>'type', 'expense'),
        category = coalesce(category, payload->>'category', 'Other'),
        frequency = coalesce(frequency, payload->>'frequency', 'monthly'),
        start_date = coalesce(start_date, nullif(payload->>'startDate', '')::date),
        end_date = coalesce(end_date, nullif(payload->>'endDate', '')::date),
        approval_mode = coalesce(approval_mode, payload->>'approvalMode', 'ask'),
        active = coalesce(active, nullif(payload->>'active', '')::boolean, true),
        next_due = coalesce(next_due, nullif(payload->>'nextDue', '')::date),
        pending_due_date = coalesce(pending_due_date, nullif(payload->>'pendingDueDate', '')::date),
        month_day = coalesce(month_day, nullif(payload->>'monthDay', '')::integer),
        month_of_year = coalesce(month_of_year, nullif(payload->>'monthOfYear', '')::integer),
        payment_account_id = coalesce(payment_account_id, nullif(payload->>'paymentAccountId', '')),
        payment_account_name = coalesce(payment_account_name, nullif(payload->>'paymentAccountName', ''))
    $sql$;
    alter table public.recurring_transactions drop column payload;
  end if;
end $$;

update public.recurring_transactions set
  name = coalesce(name, ''),
  amount = coalesce(amount, 0),
  type = coalesce(type, 'expense'),
  category = coalesce(category, 'Other'),
  frequency = coalesce(frequency, 'monthly'),
  approval_mode = coalesce(approval_mode, 'ask'),
  active = coalesce(active, true);

alter table public.recurring_transactions
  alter column name set not null,
  alter column amount set default 0, alter column amount set not null,
  alter column type set default 'expense', alter column type set not null,
  alter column category set default 'Other', alter column category set not null,
  alter column frequency set default 'monthly', alter column frequency set not null,
  alter column approval_mode set default 'ask', alter column approval_mode set not null,
  alter column active set default true, alter column active set not null;

alter table public.recurring_transactions enable row level security;
drop policy if exists "Users manage their own Folio rows" on public.recurring_transactions;
create policy "Users manage their own Folio rows" on public.recurring_transactions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.recurring_transactions to authenticated;

notify pgrst, 'reload schema';
