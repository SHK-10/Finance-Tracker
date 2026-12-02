-- Convert existing net_worth_entries.payload records to typed columns.
-- Both editable entries and dated comparison snapshots are retained.
alter table public.net_worth_entries
  add column if not exists record_type text,
  add column if not exists name text,
  add column if not exists entry_type text,
  add column if not exists amount numeric(14,2),
  add column if not exists snapshot_date date,
  add column if not exists assets numeric(14,2),
  add column if not exists liabilities numeric(14,2),
  add column if not exists net_worth numeric(14,2),
  add column if not exists transaction_flow numeric(14,2),
  add column if not exists tracked_liabilities numeric(14,2),
  add column if not exists transactions_included boolean,
  add column if not exists tracked_liabilities_included boolean,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'net_worth_entries' and column_name = 'payload'
  ) then
    execute $sql$
      update public.net_worth_entries set
        record_type = coalesce(record_type, payload->>'recordType', case when record_id like 'snapshot-%' or payload ? 'netWorth' then 'snapshot' else 'entry' end),
        name = coalesce(name, payload->>'name'),
        entry_type = coalesce(entry_type, payload->>'type'),
        amount = coalesce(amount, nullif(payload->>'amount', '')::numeric),
        snapshot_date = coalesce(snapshot_date, nullif(payload->>'date', '')::date),
        assets = coalesce(assets, nullif(payload->>'assets', '')::numeric),
        liabilities = coalesce(liabilities, nullif(payload->>'liabilities', '')::numeric),
        net_worth = coalesce(net_worth, nullif(payload->>'netWorth', '')::numeric),
        transaction_flow = coalesce(transaction_flow, nullif(payload->>'transactionFlow', '')::numeric),
        tracked_liabilities = coalesce(tracked_liabilities, nullif(payload->>'trackedLiabilities', '')::numeric),
        transactions_included = coalesce(transactions_included, nullif(payload->>'transactionsIncluded', '')::boolean),
        tracked_liabilities_included = coalesce(tracked_liabilities_included, nullif(payload->>'trackedLiabilitiesIncluded', '')::boolean)
    $sql$;
    alter table public.net_worth_entries drop column payload;
  end if;
end $$;

update public.net_worth_entries set record_type = coalesce(record_type, 'entry');
alter table public.net_worth_entries alter column record_type set not null;

alter table public.net_worth_entries enable row level security;
drop policy if exists "Users manage their own Folio rows" on public.net_worth_entries;
create policy "Users manage their own Folio rows" on public.net_worth_entries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.net_worth_entries to authenticated;

notify pgrst, 'reload schema';
