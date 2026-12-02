-- Convert an existing financial_goals table from JSON payloads to typed columns.
-- Goal records and emergency-fund settings are copied before payload is removed.
alter table public.financial_goals
  add column if not exists name text,
  add column if not exists goal_type text,
  add column if not exists target_amount numeric(14,2),
  add column if not exists saved_amount numeric(14,2),
  add column if not exists monthly_contribution numeric(14,2),
  add column if not exists target_months integer,
  add column if not exists custom_target boolean,
  add column if not exists configured boolean,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'financial_goals' and column_name = 'payload'
  ) then
    execute $sql$
      update public.financial_goals set
        name = coalesce(name, payload->>'name', ''),
        goal_type = coalesce(goal_type, payload->>'type', 'custom'),
        target_amount = coalesce(target_amount, nullif(payload->>'target', '')::numeric, 0),
        saved_amount = coalesce(saved_amount, nullif(payload->>'saved', '')::numeric, 0),
        monthly_contribution = coalesce(monthly_contribution, nullif(payload->>'monthlyContribution', '')::numeric, 0),
        target_months = coalesce(target_months, nullif(payload->>'targetMonths', '')::integer),
        custom_target = coalesce(custom_target, nullif(payload->>'customTarget', '')::boolean, false),
        configured = coalesce(configured, nullif(payload->>'configured', '')::boolean, false),
        created_at = coalesce(created_at, nullif(payload->>'createdAt', '')::timestamptz)
    $sql$;
    alter table public.financial_goals drop column payload;
  end if;
end $$;

update public.financial_goals set
  name = coalesce(name, ''),
  goal_type = coalesce(goal_type, 'custom'),
  target_amount = coalesce(target_amount, 0),
  saved_amount = coalesce(saved_amount, 0),
  monthly_contribution = coalesce(monthly_contribution, 0),
  custom_target = coalesce(custom_target, false),
  configured = coalesce(configured, false);

alter table public.financial_goals
  alter column name set not null,
  alter column goal_type set default 'custom', alter column goal_type set not null,
  alter column target_amount set default 0, alter column target_amount set not null,
  alter column saved_amount set default 0, alter column saved_amount set not null,
  alter column monthly_contribution set default 0, alter column monthly_contribution set not null,
  alter column custom_target set default false, alter column custom_target set not null,
  alter column configured set default false, alter column configured set not null;

alter table public.financial_goals enable row level security;
drop policy if exists "Users manage their own Folio rows" on public.financial_goals;
create policy "Users manage their own Folio rows" on public.financial_goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.financial_goals to authenticated;

notify pgrst, 'reload schema';
