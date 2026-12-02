-- Convert an existing public.budgets table from JSON payloads to typed budget columns.
-- The migration preserves current budget categories, limits, and alert thresholds.
alter table public.budgets
  add column if not exists category text,
  add column if not exists monthly_limit numeric(14,2),
  add column if not exists alert_threshold integer,
  add column if not exists rollover_mode text,
  add column if not exists sweep_goal_id text,
  add column if not exists rollover_started_at date,
  add column if not exists swept_months text[],
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'budgets' and column_name = 'payload'
  ) then
    execute $sql$
      update public.budgets set
        category = coalesce(category, payload->>'category', 'Other'),
        monthly_limit = coalesce(monthly_limit, nullif(payload->>'limit', '')::numeric, 0),
        alert_threshold = coalesce(alert_threshold, nullif(payload->>'alertThreshold', '')::integer, 80),
        rollover_mode = coalesce(rollover_mode, payload->>'rolloverMode', 'none'),
        sweep_goal_id = coalesce(sweep_goal_id, payload->>'sweepGoalId'),
        rollover_started_at = coalesce(rollover_started_at, nullif(payload->>'rolloverStartedAt', '')::date),
        swept_months = coalesce(swept_months, case when jsonb_typeof(payload->'sweptMonths') = 'array' then array(select jsonb_array_elements_text(payload->'sweptMonths')) else '{}'::text[] end)
    $sql$;
    alter table public.budgets drop column payload;
  end if;
end $$;

update public.budgets set
  category = coalesce(category, 'Other'),
  monthly_limit = coalesce(monthly_limit, 0),
  alert_threshold = least(99, greatest(1, coalesce(alert_threshold, 80))),
  rollover_mode = case when rollover_mode in ('rollover', 'sweep') then rollover_mode else 'none' end,
  swept_months = coalesce(swept_months, '{}'::text[]);

alter table public.budgets
  alter column category set not null,
  alter column monthly_limit set default 0,
  alter column monthly_limit set not null,
  alter column alert_threshold set default 80,
  alter column alert_threshold set not null,
  alter column rollover_mode set default 'none',
  alter column rollover_mode set not null,
  alter column swept_months set default '{}',
  alter column swept_months set not null;

alter table public.budgets enable row level security;
drop policy if exists "Users manage their own Folio rows" on public.budgets;
create policy "Users manage their own Folio rows" on public.budgets
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.budgets to authenticated;

notify pgrst, 'reload schema';
