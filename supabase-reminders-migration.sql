-- Run once in Supabase SQL Editor to convert an existing reminders table.
-- Existing payload values are copied into typed columns before payload is removed.
alter table public.reminders
  add column if not exists title text,
  add column if not exists kind text,
  add column if not exists amount numeric(14,2),
  add column if not exists due_at timestamptz,
  add column if not exists repeat text,
  add column if not exists notes text,
  add column if not exists enabled boolean,
  add column if not exists delivered boolean,
  add column if not exists created_at timestamptz,
  add column if not exists last_notified_at timestamptz,
  add column if not exists goal_reminder text,
  add column if not exists salary_day integer,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reminders' and column_name = 'payload'
  ) then
    execute $sql$
      update public.reminders set
        title = coalesce(title, payload->>'title', ''),
        kind = coalesce(kind, payload->>'kind', 'custom'),
        amount = coalesce(amount, nullif(payload->>'amount', '')::numeric, 0),
        due_at = coalesce(due_at, nullif(payload->>'dueAt', '')::timestamptz),
        repeat = coalesce(repeat, payload->>'repeat', 'none'),
        notes = coalesce(notes, payload->>'notes', ''),
        enabled = coalesce(enabled, nullif(payload->>'enabled', '')::boolean, true),
        delivered = coalesce(delivered, nullif(payload->>'delivered', '')::boolean, false),
        created_at = coalesce(created_at, nullif(payload->>'createdAt', '')::timestamptz),
        last_notified_at = coalesce(last_notified_at, nullif(payload->>'lastNotifiedAt', '')::timestamptz),
        goal_reminder = coalesce(goal_reminder, payload->>'goalReminder'),
        salary_day = coalesce(salary_day, nullif(payload->>'salaryDay', '')::integer)
    $sql$;
    alter table public.reminders drop column payload;
  end if;
end $$;

update public.reminders set
  title = coalesce(title, ''),
  kind = coalesce(kind, 'custom'),
  amount = coalesce(amount, 0),
  repeat = coalesce(repeat, 'none'),
  notes = coalesce(notes, ''),
  enabled = coalesce(enabled, true),
  delivered = coalesce(delivered, false);

alter table public.reminders
  alter column title set default '', alter column title set not null,
  alter column kind set default 'custom', alter column kind set not null,
  alter column amount set default 0, alter column amount set not null,
  alter column repeat set default 'none', alter column repeat set not null,
  alter column notes set default '', alter column notes set not null,
  alter column enabled set default true, alter column enabled set not null,
  alter column delivered set default false, alter column delivered set not null;

-- Make PostgREST refresh its cached table definition immediately.
notify pgrst, 'reload schema';
