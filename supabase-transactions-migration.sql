-- Run this once in Supabase SQL Editor to normalize existing transaction rows.
-- Existing JSON payload data is copied into typed columns before payload is removed.

alter table public.transactions
  add column if not exists name text,
  add column if not exists amount numeric(14,2),
  add column if not exists type text,
  add column if not exists category text,
  add column if not exists transaction_date date,
  add column if not exists notes text,
  add column if not exists tags text[] not null default '{}',
  add column if not exists is_demo boolean not null default false,
  add column if not exists source text,
  add column if not exists financial_goal_id text,
  add column if not exists goal_activity text,
  add column if not exists payment_account_id text,
  add column if not exists payment_account_name text,
  add column if not exists recurring_id text,
  add column if not exists recurring_due_date date;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'transactions'
      and column_name = 'payload'
  ) then
    execute $migrate$
      update public.transactions
      set
        name = coalesce(name, nullif(payload->>'name', '')),
        amount = coalesce(amount, case
          when coalesce(payload->>'amount', '') ~ '^-?[0-9]+([.][0-9]+)?$'
            then (payload->>'amount')::numeric(14,2)
          else null
        end),
        type = coalesce(type, case when payload->>'type' in ('income', 'expense') then payload->>'type' else null end),
        category = coalesce(category, nullif(payload->>'category', '')),
        transaction_date = coalesce(transaction_date, case
          when coalesce(payload->>'date', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            then (payload->>'date')::date
          else null
        end),
        notes = coalesce(notes, nullif(payload->>'notes', '')),
        is_demo = case when payload->>'demo' in ('true', 'false') then (payload->>'demo')::boolean else is_demo end,
        source = coalesce(source, nullif(payload->>'source', '')),
        financial_goal_id = coalesce(financial_goal_id, nullif(payload->>'financialGoalId', '')),
        goal_activity = coalesce(goal_activity, nullif(payload->>'goalActivity', '')),
        payment_account_id = coalesce(payment_account_id, nullif(payload->>'paymentAccountId', '')),
        payment_account_name = coalesce(payment_account_name, nullif(payload->>'paymentAccountName', '')),
        tags = case
          when cardinality(tags) = 0 and jsonb_typeof(payload->'tags') = 'array'
            then array(select jsonb_array_elements_text(payload->'tags'))
          else tags
        end,
        recurring_id = coalesce(recurring_id, nullif(payload->>'recurringId', '')),
        recurring_due_date = coalesce(recurring_due_date, case
          when coalesce(payload->>'recurringDueDate', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            then (payload->>'recurringDueDate')::date
          else null
        end)
      where payload is not null
    $migrate$;
  end if;
end $$;

alter table public.transactions enable row level security;
drop policy if exists "Users manage their own Folio rows" on public.transactions;
create policy "Users manage their own Folio rows"
  on public.transactions for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.transactions to authenticated;

alter table public.transactions drop column if exists payload;
notify pgrst, 'reload schema';
