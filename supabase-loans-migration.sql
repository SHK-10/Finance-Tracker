-- Convert an existing public.loans table from JSON payloads to typed loan fields.
-- The repayment history remains as a JSONB array in its own `payments` column.
alter table public.loans
  add column if not exists name text,
  add column if not exists original_amount numeric(14,2),
  add column if not exists current_balance numeric(14,2),
  add column if not exists interest_rate numeric(8,4),
  add column if not exists monthly_payment numeric(14,2),
  add column if not exists due_day integer,
  add column if not exists payments jsonb,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'loans' and column_name = 'payload'
  ) then
    execute $sql$
      update public.loans set
        name = coalesce(name, payload->>'name', ''),
        original_amount = coalesce(original_amount, nullif(payload->>'originalAmount', '')::numeric, 0),
        current_balance = coalesce(current_balance, nullif(payload->>'currentBalance', '')::numeric, 0),
        interest_rate = coalesce(interest_rate, nullif(payload->>'interestRate', '')::numeric, 0),
        monthly_payment = coalesce(monthly_payment, nullif(payload->>'monthlyPayment', '')::numeric, 0),
        due_day = coalesce(due_day, nullif(payload->>'dueDay', '')::integer, 0),
        payments = coalesce(payments, case when jsonb_typeof(payload->'payments') = 'array' then payload->'payments' else '[]'::jsonb end),
        created_at = coalesce(created_at, nullif(payload->>'createdAt', '')::timestamptz)
    $sql$;
    alter table public.loans drop column payload;
  end if;
end $$;

update public.loans set
  name = coalesce(name, ''),
  original_amount = coalesce(original_amount, 0),
  current_balance = coalesce(current_balance, 0),
  interest_rate = coalesce(interest_rate, 0),
  monthly_payment = coalesce(monthly_payment, 0),
  due_day = coalesce(due_day, 0),
  payments = case when jsonb_typeof(payments) = 'array' then payments else '[]'::jsonb end;

alter table public.loans
  alter column name set not null,
  alter column original_amount set default 0, alter column original_amount set not null,
  alter column current_balance set default 0, alter column current_balance set not null,
  alter column interest_rate set default 0, alter column interest_rate set not null,
  alter column monthly_payment set default 0, alter column monthly_payment set not null,
  alter column due_day set default 0, alter column due_day set not null,
  alter column payments set default '[]'::jsonb, alter column payments set not null;

alter table public.loans enable row level security;
drop policy if exists "Users manage their own Folio rows" on public.loans;
create policy "Users manage their own Folio rows" on public.loans
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.loans to authenticated;

notify pgrst, 'reload schema';
