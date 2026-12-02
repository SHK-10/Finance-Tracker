/* Sync Folio's existing account-scoped localStorage records to Supabase. */
(() => {
  const config = window.FOLIO_SUPABASE_CONFIG || {};
  const configured = config.url && config.anonKey && !config.url.includes('YOUR_PROJECT_ID') && !config.anonKey.includes('YOUR_SUPABASE');
  if (!configured || !window.supabase?.createClient) {
    if (configured) console.error('Folio cloud sync: Supabase client library did not load.');
    return;
  }

  const TABLE = 'user_app_data';
  const DIRTY_KEY = '_folio_pending_sync_v1';
  const client = window.supabase.createClient(config.url, config.anonKey);
  const nativeSetItem = Storage.prototype.setItem;
  let userId = null;
  let hydrating = false;
  let initialized = false;
  let syncQueue = Promise.resolve();
  const isAppKey = key => typeof key === 'string' && key.startsWith('folio-') && key !== 'folio-user-profile' && !key.startsWith('folio-demo-seeded-');
  function getDirtyKeys() {
    try {
      const list = JSON.parse(localStorage.getItem(DIRTY_KEY) || '[]');
      return new Set(Array.isArray(list) ? list : []);
    } catch {
      return new Set();
    }
  }
  function saveDirtyKeys(set) {
    try { nativeSetItem.call(localStorage, DIRTY_KEY, JSON.stringify([...set])); } catch {}
  }
  function markDirty(key) {
    const dirty = getDirtyKeys();
    if (!dirty.has(key)) { dirty.add(key); saveDirtyKeys(dirty); }
  }
  function clearDirty(key) {
    const dirty = getDirtyKeys();
    if (dirty.delete(key)) saveDirtyKeys(dirty);
  }
  window.FolioCloudSync = {
    status: 'connecting',
    error: null,
    hasPending() { return getDirtyKeys().size > 0; },
    flush() { return syncQueue; },
    async signOut() {
      try { await Promise.race([syncQueue, new Promise(r => setTimeout(r, 800))]); } catch {}
      const { error } = await client.auth.signOut();
      if (error) { reportError('Could not sign out.', error); return false; }
      localStorage.removeItem('folio-user-profile');
      window.location.replace('auth.html');
      return true;
    }
  };

  function showStatus(message, error = false) {
    if (!document.body) return;
    let notice = document.getElementById('folioCloudSyncStatus');
    if (!notice) {
      notice = document.createElement('div');
      notice.id = 'folioCloudSyncStatus';
      notice.setAttribute('role', 'status');
      notice.style.cssText = 'position:fixed;z-index:9999;right:18px;bottom:18px;max-width:min(420px,calc(100vw - 36px));padding:12px 16px;border-radius:12px;font:500 14px/1.45 system-ui,sans-serif;box-shadow:0 8px 28px #0002;';
      document.body.append(notice);
    }
    notice.textContent = message;
    notice.style.background = error ? '#7f2727' : '#1f6545';
    notice.style.color = '#fff';
    notice.hidden = false;
    if (!error) window.setTimeout(() => { notice.hidden = true; }, 2200);
  }

  function reportError(message, error) {
    const detail = error && typeof error === 'object'
      ? [error.message, error.code && `code ${error.code}`, error.details, error.hint].filter(Boolean).join(' — ')
      : String(error || message);
    window.FolioCloudSync.status = 'error';
    window.FolioCloudSync.error = detail;
    console.error(message, detail);
    showStatus(`Supabase sync error: ${detail}`, true);
    window.dispatchEvent(new CustomEvent('folio-cloud-sync-error', { detail: { message: detail } }));
  }

  function addSignOutButton() {
    // Sign-out is hosted in the topbar avatar menu.
  }

  function getAccountId(key) {
    let accounts = [];
    try { accounts = JSON.parse(localStorage.getItem('folio-accounts-v1')) || []; } catch {}
    return accounts.filter(account => key.startsWith(`folio-finance-v1-${account.id}`))
      .sort((a, b) => String(b.id).length - String(a.id).length)[0]?.id || 'personal';
  }

  function financeKeyForAccount(key) {
    const prefix = 'folio-finance-v1-';
    if (!key.startsWith(prefix)) return null;
    const id = key.slice(prefix.length);
    let accounts = [];
    try { accounts = JSON.parse(localStorage.getItem('folio-accounts-v1')) || []; } catch {}
    return accounts.some(account => String(account.id) === id) ? id : null;
  }

  const asRecords = list => (Array.isArray(list) ? list : []).map((item, index) => ({
    id: String(item.id || item.category || `entry-${index}`),
    payload: item
  }));

  function recordsFor(key, value) {
    if (key === 'folio-accounts-v1' && Array.isArray(value)) {
      return { table: 'account_profiles', accountId: 'profiles', records: value.map((item, index) => ({ id: String(item.id || `account-${index}`), payload: item })) };
    }
    const accountId = getAccountId(key);
    const prefix = `folio-finance-v1-${accountId}`;
    const suffix = key.slice(prefix.length).replace(/^-/, '');
    if (!suffix) {
      const finance = value && typeof value === 'object' ? value : {};
      return [
        { table: 'transactions', records: asRecords(finance.transactions) },
        { table: 'budgets', records: asRecords(finance.budgets) }
      ].map(item => ({ ...item, accountId }));
    }
    if (suffix === 'goals') return { table: 'financial_goals', accountId, records: asRecords(value) };
    if (suffix === 'money-accounts') return { table: 'money_accounts', accountId, records: asRecords(value) };
    if (suffix === 'goals-settings') return { table: 'financial_plan_settings', accountId, records: [{ id: 'settings', payload: value || {} }] };
    if (suffix === 'net-worth') return { table: 'net_worth_entries', accountId, scope: { record_type: 'entry' }, records: asRecords(value?.items) };
    if (suffix === 'net-worth-history') return { table: 'net_worth_entries', accountId, scope: { record_type: 'snapshot' }, records: (Array.isArray(value) ? value : []).map((item, index) => ({ id: `snapshot-${item.date || index}`, payload: item })) };
    if (suffix === 'debt-tracker') return { table: 'loans', accountId, records: asRecords(value) };
    if (suffix === 'recurring') return { table: 'recurring_transactions', accountId, records: asRecords(value) };
    if (suffix === 'reminders') return { table: 'reminders', accountId, records: asRecords(value) };
    return null;
  }

  async function syncTableRecords(table, accountId, records, scope = null) {
    let existingQuery = client.from(table).select('record_id').eq('user_id', userId).eq('account_id', accountId);
    if (scope) for (const [column, value] of Object.entries(scope)) existingQuery = existingQuery.eq(column, value);
    const { data: existing, error: readError } = await existingQuery;
    if (readError) throw readError;
    const rows = records.map(record => {
      const base = {
        user_id: userId,
        account_id: accountId,
        record_id: record.id,
        updated_at: new Date().toISOString()
      };
      if (table === 'reminders') {
        const reminder = record.payload || {};
        return {
          ...base,
          title: String(reminder.title || ''),
          kind: String(reminder.kind || 'custom'),
          amount: Number(reminder.amount) || 0,
          due_at: reminder.dueAt || null,
          repeat: String(reminder.repeat || 'none'),
          notes: String(reminder.notes || ''),
          enabled: reminder.enabled !== false,
          delivered: reminder.delivered === true,
          created_at: reminder.createdAt || null,
          last_notified_at: reminder.lastNotifiedAt || null,
          goal_reminder: reminder.goalReminder || null,
          salary_day: reminder.salaryDay != null && Number.isInteger(Number(reminder.salaryDay)) ? Number(reminder.salaryDay) : null
        };
      }
      if (table === 'budgets') {
        const budget = record.payload || {};
        return {
          ...base,
          category: String(budget.category || 'Other'),
          monthly_limit: Number(budget.limit) || 0,
          alert_threshold: Math.min(99, Math.max(1, Number(budget.alertThreshold) || 80)),
          rollover_mode: ['rollover', 'sweep'].includes(budget.rolloverMode) ? budget.rolloverMode : 'none',
          sweep_goal_id: budget.sweepGoalId || null,
          rollover_started_at: budget.rolloverStartedAt || null,
          swept_months: Array.isArray(budget.sweptMonths) ? budget.sweptMonths.map(String) : []
        };
      }
      if (table === 'money_accounts') {
        const account = record.payload || {};
        return {
          ...base,
          name: String(account.name || ''),
          account_type: String(account.type || 'other'),
          opening_balance: Number(account.openingBalance) || 0,
          currency: String(account.currency || 'NPR'),
          credit_limit: account.creditLimit != null && Number(account.creditLimit) > 0 ? Number(account.creditLimit) : null,
          statement_day: account.statementDay != null && Number.isInteger(Number(account.statementDay)) ? Number(account.statementDay) : null,
          due_day: account.dueDay != null && Number.isInteger(Number(account.dueDay)) ? Number(account.dueDay) : null,
          created_at: account.createdAt || null
        };
      }
      if (table === 'recurring_transactions') {
        const schedule = record.payload || {};
        return {
          ...base,
          name: String(schedule.name || ''),
          amount: Number(schedule.amount) || 0,
          type: schedule.type === 'income' ? 'income' : 'expense',
          category: String(schedule.category || 'Other'),
          frequency: String(schedule.frequency || 'monthly'),
          start_date: schedule.startDate || null,
          end_date: schedule.endDate || null,
          approval_mode: schedule.approvalMode === 'auto' ? 'auto' : 'ask',
          active: schedule.active !== false,
          next_due: schedule.nextDue || null,
          pending_due_date: schedule.pendingDueDate || null,
          month_day: schedule.monthDay != null && Number.isInteger(Number(schedule.monthDay)) ? Number(schedule.monthDay) : null,
          month_of_year: schedule.monthOfYear != null && Number.isInteger(Number(schedule.monthOfYear)) ? Number(schedule.monthOfYear) : null,
          payment_account_id: schedule.paymentAccountId || null,
          payment_account_name: schedule.paymentAccountName || null
        };
      }
      if (table === 'loans') {
        const loan = record.payload || {};
        return {
          ...base,
          name: String(loan.name || ''),
          original_amount: Number(loan.originalAmount) || 0,
          current_balance: Number(loan.currentBalance) || 0,
          interest_rate: Number(loan.interestRate) || 0,
          monthly_payment: Number(loan.monthlyPayment) || 0,
          due_day: Number(loan.dueDay) || 0,
          payments: Array.isArray(loan.payments) ? loan.payments : [],
          created_at: loan.createdAt || null
        };
      }
      if (table === 'financial_goals') {
        const goal = record.payload || {};
        return {
          ...base,
          name: String(goal.name || ''),
          goal_type: String(goal.type || 'custom'),
          target_amount: Number(goal.target) || 0,
          saved_amount: Number(goal.saved) || 0,
          monthly_contribution: Number(goal.monthlyContribution) || 0,
          target_months: goal.targetMonths != null ? Number(goal.targetMonths) : null,
          custom_target: goal.customTarget === true,
          configured: goal.configured === true,
          created_at: goal.createdAt || null
        };
      }
      if (table === 'net_worth_entries') {
        const item = record.payload || {};
        const recordType = scope?.record_type || item.recordType || 'entry';
        if (recordType === 'entry') return {
          ...base,
          record_type: 'entry',
          name: String(item.name || ''),
          entry_type: String(item.type || 'other'),
          amount: Number(item.amount) || 0
        };
        return {
          ...base,
          record_type: 'snapshot',
          snapshot_date: item.date || record.id.replace(/^snapshot-/, ''),
          assets: Number(item.assets) || 0,
          liabilities: Number(item.liabilities) || 0,
          net_worth: Number(item.netWorth) || 0,
          transaction_flow: Number(item.transactionFlow) || 0,
          tracked_liabilities: Number(item.trackedLiabilities) || 0,
          transactions_included: item.transactionsIncluded === true,
          tracked_liabilities_included: item.trackedLiabilitiesIncluded === true
        };
      }
      if (table !== 'transactions') return { ...base, payload: record.payload };
      const transaction = record.payload || {};
      return {
        ...base,
        name: String(transaction.name || transaction.transaction_name || 'Transaction'),
        amount: Number(transaction.amount) || 0,
        type: ['income', 'transfer'].includes(transaction.type) ? transaction.type : 'expense',
        category: String(transaction.category || 'Other'),
        transaction_date: transaction.date || transaction.transaction_date || null,
        notes: transaction.notes || null,
        tags: Array.isArray(transaction.tags) ? transaction.tags.map(String) : [],
        is_demo: transaction.demo === true,
        source: transaction.source || null,
        financial_goal_id: transaction.financialGoalId || null,
        goal_activity: transaction.goalActivity || null,
        payment_account_id: transaction.paymentAccountId || null,
        payment_account_name: transaction.paymentAccountName || null,
        to_payment_account_id: transaction.toPaymentAccountId || null,
        to_payment_account_name: transaction.toPaymentAccountName || null,
        recurring_id: transaction.recurringId || transaction.recurring_id || null,
        recurring_due_date: transaction.recurringDueDate || transaction.recurring_due_date || null
      };
    });
    if (rows.length) {
      let { error } = await client.from(table).upsert(rows, { onConflict: 'user_id,account_id,record_id' });
      if (error && (error.code === '42703' || error.code === 'PGRST204' || /column|schema cache/i.test(error.message || ''))) {
        const strip = table === 'transactions'
          ? ['to_payment_account_id', 'to_payment_account_name']
          : table === 'money_accounts'
            ? ['credit_limit', 'statement_day', 'due_day']
            : [];
        if (strip.length) {
          const fallbackRows = rows.map(row => {
            const copy = { ...row };
            for (const col of strip) delete copy[col];
            return copy;
          });
          ({ error } = await client.from(table).upsert(fallbackRows, { onConflict: 'user_id,account_id,record_id' }));
        }
      }
      if (error) throw error;
    }
    const keep = new Set(rows.map(row => row.record_id));
    const stale = (existing || []).map(row => row.record_id).filter(id => !keep.has(id));
    if (stale.length) {
      let deleteQuery = client.from(table).delete().eq('user_id', userId).eq('account_id', accountId).in('record_id', stale);
      if (scope) for (const [column, value] of Object.entries(scope)) deleteQuery = deleteQuery.eq(column, value);
      const { error } = await deleteQuery;
      if (error) throw error;
    }
  }

  async function readTransactionHistory(accountId, fallback = []) {
    try {
      const fallbackMap = new Map((Array.isArray(fallback) ? fallback : []).map(item => [String(item.id || ''), item]));
      let { data, error } = await client.from('transactions')
        .select('record_id,name,amount,type,category,transaction_date,notes,tags,is_demo,source,financial_goal_id,goal_activity,payment_account_id,payment_account_name,to_payment_account_id,to_payment_account_name,recurring_id,recurring_due_date')
        .eq('user_id', userId)
        .eq('account_id', accountId)
        .order('transaction_date', { ascending: true });
      if (error && (error.code === '42703' || error.code === 'PGRST204' || /column|schema cache/i.test(error.message || ''))) {
        ({ data, error } = await client.from('transactions')
          .select('record_id,name,amount,type,category,transaction_date,notes,tags,is_demo,source,financial_goal_id,goal_activity,payment_account_id,payment_account_name,recurring_id,recurring_due_date')
          .eq('user_id', userId)
          .eq('account_id', accountId)
          .order('transaction_date', { ascending: true }));
      }
      if (error) throw error;
      if (data?.length) return data.filter(row => !row.is_demo).map(row => {
        const cached = fallbackMap.get(String(row.record_id)) || {};
        const toId = row.to_payment_account_id || cached.toPaymentAccountId || null;
        const toName = row.to_payment_account_name || cached.toPaymentAccountName || null;
        return {
          id: row.record_id,
          name: row.name || 'Transaction',
          amount: Number(row.amount) || 0,
          type: ['income', 'transfer'].includes(row.type) ? row.type : 'expense',
          category: row.category || 'Other',
          date: row.transaction_date,
          notes: row.notes || '',
          tags: Array.isArray(row.tags) ? row.tags : [],
          ...(row.source ? { source: row.source } : {}),
          ...(row.financial_goal_id ? { financialGoalId: row.financial_goal_id } : {}),
          ...(row.goal_activity ? { goalActivity: row.goal_activity } : {}),
          ...(row.payment_account_id ? { paymentAccountId: row.payment_account_id } : {}),
          ...(row.payment_account_name ? { paymentAccountName: row.payment_account_name } : {}),
          ...(toId ? { toPaymentAccountId: toId } : {}),
          ...(toName ? { toPaymentAccountName: toName } : {}),
          ...(row.recurring_id ? { recurringId: row.recurring_id } : {}),
          ...(row.recurring_due_date ? { recurringDueDate: row.recurring_due_date } : {})
        };
      });

      // One-time compatibility path: move older non-demo finance-key transactions
      // into the dedicated table the first time it is found empty.
      const cleanFallback = Array.isArray(fallback) ? fallback.filter(tx => !tx?.demo) : [];
      const oldRecords = asRecords(cleanFallback);
      if (oldRecords.length) await syncTableRecords('transactions', accountId, oldRecords);
      return oldRecords.map(row => row.payload);
    } catch (error) {
      reportError('Could not read transaction history from the transactions table.', error);
      return Array.isArray(fallback) ? fallback : [];
    }
  }

  async function readBudgetHistory(accountId, fallback = []) {
    try {
      const { data, error } = await client.from('budgets')
        .select('record_id,category,monthly_limit,alert_threshold,rollover_mode,sweep_goal_id,rollover_started_at,swept_months')
        .eq('user_id', userId)
        .eq('account_id', accountId)
        .order('category', { ascending: true });
      if (error) throw error;
      if (data?.length) return data.map(row => ({
        category: row.category || 'Other',
        limit: Number(row.monthly_limit) || 0,
        alertThreshold: Number(row.alert_threshold) || 80,
        rolloverMode: ['rollover', 'sweep'].includes(row.rollover_mode) ? row.rollover_mode : 'none',
        ...(row.sweep_goal_id ? { sweepGoalId: row.sweep_goal_id } : {}),
        ...(row.rollover_started_at ? { rolloverStartedAt: row.rollover_started_at } : {}),
        sweptMonths: Array.isArray(row.swept_months) ? row.swept_months : []
      }));

      // Import the account's existing budget allocations when the dedicated
      // table is empty, then use the table as the source of truth.
      const oldRecords = asRecords(fallback);
      if (oldRecords.length) await syncTableRecords('budgets', accountId, oldRecords);
      return oldRecords.map(row => row.payload);
    } catch (error) {
      reportError('Could not read budget allocations from the budgets table.', error);
      return Array.isArray(fallback) ? fallback : [];
    }
  }

  async function readReminderHistory(accountId, fallback = []) {
    try {
      const { data, error } = await client.from('reminders')
        .select('record_id,title,kind,amount,due_at,repeat,notes,enabled,delivered,created_at,last_notified_at,goal_reminder,salary_day')
        .eq('user_id', userId)
        .eq('account_id', accountId)
        .order('updated_at', { ascending: true });
      if (error) throw error;
      if (data?.length) return data.map(row => ({
        id: row.record_id,
        title: row.title || '',
        kind: row.kind || 'custom',
        amount: Number(row.amount) || 0,
        dueAt: row.due_at,
        repeat: row.repeat || 'none',
        notes: row.notes || '',
        enabled: row.enabled !== false,
        delivered: row.delivered === true,
        ...(row.created_at ? { createdAt: row.created_at } : {}),
        ...(row.last_notified_at ? { lastNotifiedAt: row.last_notified_at } : {}),
        ...(row.goal_reminder ? { goalReminder: row.goal_reminder } : {}),
        ...(row.salary_day != null ? { salaryDay: row.salary_day } : {})
      }));

      // Import locally/cloud-cached reminders into the dedicated table if it
      // has no rows yet, then use those rows as the source of truth.
      const oldRecords = asRecords(fallback);
      if (oldRecords.length) await syncTableRecords('reminders', accountId, oldRecords);
      return oldRecords.map(row => row.payload);
    } catch (error) {
      reportError('Could not read reminder history from the reminders table.', error);
      return Array.isArray(fallback) ? fallback : [];
    }
  }

  async function readNetWorthRecords(accountId, recordType, fallback = []) {
    try {
      const columns = recordType === 'entry'
        ? 'record_id,name,entry_type,amount'
        : 'record_id,snapshot_date,assets,liabilities,net_worth,transaction_flow,tracked_liabilities,transactions_included,tracked_liabilities_included';
      const { data, error } = await client.from('net_worth_entries')
        .select(columns)
        .eq('user_id', userId)
        .eq('account_id', accountId)
        .eq('record_type', recordType)
        .order(recordType === 'entry' ? 'name' : 'snapshot_date', { ascending: true });
      if (error) throw error;
      if (data?.length) return data.map(row => recordType === 'entry' ? ({
        id: row.record_id,
        name: row.name || '',
        type: row.entry_type || 'other',
        amount: Number(row.amount) || 0
      }) : ({
        date: row.snapshot_date,
        assets: Number(row.assets) || 0,
        liabilities: Number(row.liabilities) || 0,
        netWorth: Number(row.net_worth) || 0,
        transactionFlow: Number(row.transaction_flow) || 0,
        trackedLiabilities: Number(row.tracked_liabilities) || 0,
        transactionsIncluded: row.transactions_included === true,
        trackedLiabilitiesIncluded: row.tracked_liabilities_included === true
      }));

      const oldRecords = recordType === 'entry'
        ? asRecords(fallback)
        : (Array.isArray(fallback) ? fallback : []).map((item, index) => ({ id: `snapshot-${item.date || index}`, payload: item }));
      if (oldRecords.length) await syncTableRecords('net_worth_entries', accountId, oldRecords, { record_type: recordType });
      return recordType === 'entry' ? oldRecords.map(row => row.payload) : oldRecords.map(row => row.payload);
    } catch (error) {
      reportError(`Could not read net worth ${recordType === 'entry' ? 'entries' : 'history'} from the net_worth_entries table.`, error);
      return Array.isArray(fallback) ? fallback : [];
    }
  }

  async function readRecurringHistory(accountId, fallback = []) {
    try {
      const { data, error } = await client.from('recurring_transactions')
        .select('record_id,name,amount,type,category,frequency,start_date,end_date,approval_mode,active,next_due,pending_due_date,month_day,month_of_year,payment_account_id,payment_account_name')
        .eq('user_id', userId)
        .eq('account_id', accountId)
        .order('next_due', { ascending: true });
      if (error) throw error;
      if (data?.length) return data.map(row => ({
        id: row.record_id,
        name: row.name || '',
        amount: Number(row.amount) || 0,
        type: row.type === 'income' ? 'income' : 'expense',
        category: row.category || 'Other',
        frequency: row.frequency || 'monthly',
        startDate: row.start_date,
        endDate: row.end_date,
        approvalMode: row.approval_mode === 'auto' ? 'auto' : 'ask',
        active: row.active !== false,
        nextDue: row.next_due,
        pendingDueDate: row.pending_due_date,
        ...(row.month_day != null ? { monthDay: row.month_day } : {}),
        ...(row.month_of_year != null ? { monthOfYear: row.month_of_year } : {}),
        ...(row.payment_account_id ? { paymentAccountId: row.payment_account_id } : {}),
        ...(row.payment_account_name ? { paymentAccountName: row.payment_account_name } : {})
      }));

      const oldRecords = asRecords(fallback);
      if (oldRecords.length) await syncTableRecords('recurring_transactions', accountId, oldRecords);
      return oldRecords.map(row => row.payload);
    } catch (error) {
      reportError('Could not read recurring transactions from the recurring_transactions table.', error);
      return Array.isArray(fallback) ? fallback : [];
    }
  }

  async function readLoansHistory(accountId, fallback = []) {
    try {
      const fallbackMap = new Map((Array.isArray(fallback) ? fallback : []).map(item => [String(item.id || ''), item]));
      const { data, error } = await client.from('loans')
        .select('record_id,name,original_amount,current_balance,interest_rate,monthly_payment,due_day,payments,created_at')
        .eq('user_id', userId)
        .eq('account_id', accountId)
        .order('name', { ascending: true });
      if (error) throw error;
      if (data?.length) return data.map(row => {
        const cached = fallbackMap.get(String(row.record_id)) || {};
        return {
          id: row.record_id,
          name: row.name || '',
          originalAmount: Number(row.original_amount) || 0,
          currentBalance: Number(row.current_balance) || 0,
          interestRate: Number(row.interest_rate) || 0,
          monthlyPayment: Number(row.monthly_payment) || 0,
          dueDay: Number(row.due_day) || 0,
          ...(cached.interestMethod ? { interestMethod: cached.interestMethod } : {}),
          ...(cached.tenureMonths != null ? { tenureMonths: cached.tenureMonths } : {}),
          payments: Array.isArray(row.payments) ? row.payments : [],
          ...(row.created_at ? { createdAt: row.created_at } : {})
        };
      });

      const oldRecords = asRecords(fallback);
      if (oldRecords.length) await syncTableRecords('loans', accountId, oldRecords);
      return oldRecords.map(row => row.payload);
    } catch (error) {
      reportError('Could not read loan and EMI data from the loans table.', error);
      return Array.isArray(fallback) ? fallback : [];
    }
  }

  async function readFinancialGoals(accountId, fallback = []) {
    try {
      const fallbackMap = new Map((Array.isArray(fallback) ? fallback : []).map(item => [String(item.id || ''), item]));
      const { data, error } = await client.from('financial_goals')
        .select('record_id,name,goal_type,target_amount,saved_amount,monthly_contribution,target_months,custom_target,configured,created_at')
        .eq('user_id', userId)
        .eq('account_id', accountId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      if (data?.length) return data.map(row => {
        const cached = fallbackMap.get(String(row.record_id)) || {};
        return {
          id: row.record_id,
          name: row.name || '',
          type: row.goal_type || 'custom',
          target: Number(row.target_amount) || 0,
          saved: Number(row.saved_amount) || 0,
          monthlyContribution: Number(row.monthly_contribution) || 0,
          ...(row.target_months != null ? { targetMonths: row.target_months } : {}),
          ...(row.custom_target ? { customTarget: true } : {}),
          ...(row.configured ? { configured: true } : {}),
          ...(cached.targetDate ? { targetDate: cached.targetDate } : {}),
          ...(cached.priority ? { priority: cached.priority } : {}),
          ...(cached.lastPaymentAccountId ? { lastPaymentAccountId: cached.lastPaymentAccountId } : {}),
          ...(row.created_at ? { createdAt: row.created_at } : {})
        };
      });

      const oldRecords = asRecords(fallback);
      if (oldRecords.length) await syncTableRecords('financial_goals', accountId, oldRecords);
      return oldRecords.map(row => row.payload);
    } catch (error) {
      reportError('Could not read financial goals from the financial_goals table.', error);
      return Array.isArray(fallback) ? fallback : [];
    }
  }

  async function readMoneyAccounts(accountId, fallback = []) {
    try {
      const fallbackMap = new Map((Array.isArray(fallback) ? fallback : []).map(item => [String(item.id || ''), item]));
      let { data, error } = await client.from('money_accounts')
        .select('record_id,name,account_type,opening_balance,currency,credit_limit,statement_day,due_day,created_at')
        .eq('user_id', userId)
        .eq('account_id', accountId)
        .order('created_at', { ascending: true });
      if (error && (error.code === '42703' || error.code === 'PGRST204' || /column|schema cache/i.test(error.message || ''))) {
        ({ data, error } = await client.from('money_accounts')
          .select('record_id,name,account_type,opening_balance,currency,created_at')
          .eq('user_id', userId)
          .eq('account_id', accountId)
          .order('created_at', { ascending: true }));
      }
      if (error) throw error;
      if (data?.length) return data.map(row => {
        const cached = fallbackMap.get(String(row.record_id)) || {};
        const creditLimit = row.credit_limit != null ? Number(row.credit_limit) : cached.creditLimit != null ? Number(cached.creditLimit) : null;
        const statementDay = row.statement_day != null ? Number(row.statement_day) : cached.statementDay != null ? Number(cached.statementDay) : null;
        const dueDay = row.due_day != null ? Number(row.due_day) : cached.dueDay != null ? Number(cached.dueDay) : null;
        return {
          id: row.record_id,
          name: row.name || '',
          type: row.account_type || 'other',
          openingBalance: Number(row.opening_balance) || 0,
          currency: row.currency || 'NPR',
          ...(creditLimit > 0 ? { creditLimit } : {}),
          ...(statementDay > 0 ? { statementDay } : {}),
          ...(dueDay > 0 ? { dueDay } : {}),
          ...(row.created_at ? { createdAt: row.created_at } : {})
        };
      });
      const oldRecords = asRecords(fallback);
      if (oldRecords.length) await syncTableRecords('money_accounts', accountId, oldRecords);
      return oldRecords.map(row => row.payload);
    } catch (error) {
      reportError('Could not read money accounts from the money_accounts table.', error);
      return Array.isArray(fallback) ? fallback : [];
    }
  }

  async function hydrateMoneyAccountsValue(key, value) {
    if (!key.endsWith('-money-accounts')) return value;
    return readMoneyAccounts(getAccountId(key), value);
  }

  async function hydrateFinancialGoalsValue(key, value) {
    if (!key.endsWith('-goals')) return value;
    return readFinancialGoals(getAccountId(key), value);
  }

  async function hydrateLoansValue(key, value) {
    if (!key.endsWith('-debt-tracker')) return value;
    return readLoansHistory(getAccountId(key), value);
  }

  async function hydrateRecurringValue(key, value) {
    if (!key.endsWith('-recurring')) return value;
    return readRecurringHistory(getAccountId(key), value);
  }

  async function hydrateNetWorthValue(key, value) {
    const accountId = getAccountId(key);
    if (key.endsWith('-net-worth-history')) return readNetWorthRecords(accountId, 'snapshot', value);
    if (key.endsWith('-net-worth')) {
      const saved = value && typeof value === 'object' ? value : { items: [] };
      return { ...saved, items: await readNetWorthRecords(accountId, 'entry', saved.items) };
    }
    return value;
  }

  function applyFinanceToLocal(key, value) {
    const raw = JSON.stringify(value);
    if (localStorage.getItem(key) !== raw) {
      hydrating = true;
      nativeSetItem.call(localStorage, key, raw);
      hydrating = false;
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: raw, storageArea: localStorage }));
    }
    window.dispatchEvent(new CustomEvent('folio-finance-updated', { detail: value }));
  }

  async function hydrateFinanceTransactions(key, financeValue) {
    const accountId = financeKeyForAccount(key);
    if (!accountId) return financeValue;
    const finance = financeValue && typeof financeValue === 'object' ? financeValue : {};
    return {
      ...finance,
      transactions: await readTransactionHistory(accountId, finance.transactions),
      budgets: await readBudgetHistory(accountId, finance.budgets)
    };
  }

  async function hydrateReminderValue(key, reminderValue) {
    if (!key.endsWith('-reminders')) return reminderValue;
    return readReminderHistory(getAccountId(key), reminderValue);
  }

  async function mirrorFeatureData(key, value) {
    const mapping = recordsFor(key, value);
    for (const item of (Array.isArray(mapping) ? mapping : mapping ? [mapping] : [])) {
      try { await syncTableRecords(item.table, item.accountId, item.records, item.scope); }
      catch (error) {
      const hint = item.table === 'transactions'
          ? 'Check that supabase-transactions-migration.sql has run and the transactions RLS policy allows the signed-in user.'
          : item.table === 'budgets'
            ? 'Check that supabase-budgets-migration.sql has run and the budgets RLS policy allows the signed-in user.'
          : item.table === 'net_worth_entries'
            ? 'Check that supabase-net-worth-migration.sql has run and the net worth RLS policy allows the signed-in user.'
          : item.table === 'recurring_transactions'
            ? 'Check that supabase-recurring-migration.sql has run and the recurring transactions RLS policy allows the signed-in user.'
          : item.table === 'loans'
            ? 'Check that supabase-loans-migration.sql has run and the loans RLS policy allows the signed-in user.'
          : item.table === 'financial_goals'
            ? 'Check that supabase-goals-migration.sql has run and the financial_goals RLS policy allows the signed-in user.'
          : item.table === 'reminders'
            ? 'Run supabase-reminders-migration.sql and check that the reminders RLS policy allows the signed-in user.'
            : '';
        reportError(`Could not sync ${item.table}. ${hint}`, error);
      }
    }
  }

  async function upload(key, rawValue) {
    if (!userId || !initialized || hydrating || !isAppKey(key)) return;
    if (rawValue == null) { clearDirty(key); return; }
    let value;
    try { value = JSON.parse(rawValue); } catch { value = rawValue; }
    syncQueue = syncQueue.then(async () => {
      // Write feature rows first so another session that observes the finance
      // record can immediately read the matching transaction history.
      await mirrorFeatureData(key, value);
      const { error } = await client.from(TABLE).upsert({ user_id: userId, storage_key: key, value }, { onConflict: 'user_id,storage_key' });
      if (error) { reportError(`Could not save ${key} to ${TABLE}.`, error); return; }
      if (localStorage.getItem(key) === rawValue) clearDirty(key);
    }).catch(error => reportError('Folio cloud sync failed.', error));
  }

  Storage.prototype.setItem = function(key, value) {
    nativeSetItem.call(this, key, value);
    if (this === window.localStorage) {
      const k = String(key);
      if (!hydrating && isAppKey(k)) markDirty(k);
      void upload(k, String(value));
    }
  };

  async function applyRemoteRow(row) {
    if (!isAppKey(row.storage_key) || getDirtyKeys().has(row.storage_key)) return;
    let value = row.value;
    if (financeKeyForAccount(row.storage_key)) {
      value = await hydrateFinanceTransactions(row.storage_key, value);
      if (Array.isArray(value?.transactions)) value.transactions = value.transactions.filter(tx => !tx?.demo);
    }
    if (row.storage_key.endsWith('-reminders')) value = await hydrateReminderValue(row.storage_key, value);
    if (row.storage_key.endsWith('-net-worth') || row.storage_key.endsWith('-net-worth-history')) value = await hydrateNetWorthValue(row.storage_key, value);
    if (row.storage_key.endsWith('-recurring')) value = await hydrateRecurringValue(row.storage_key, value);
    if (row.storage_key.endsWith('-debt-tracker')) value = await hydrateLoansValue(row.storage_key, value);
    if (row.storage_key.endsWith('-goals')) value = await hydrateFinancialGoalsValue(row.storage_key, value);
    if (row.storage_key.endsWith('-money-accounts')) value = await hydrateMoneyAccountsValue(row.storage_key, value);
    const raw = typeof value === 'string' ? value : JSON.stringify(value);
    const changed = localStorage.getItem(row.storage_key) !== raw;
    if (changed) {
      hydrating = true;
      nativeSetItem.call(localStorage, row.storage_key, raw);
      hydrating = false;
      window.dispatchEvent(new StorageEvent('storage', { key: row.storage_key, newValue: raw, storageArea: localStorage }));
      window.dispatchEvent(new CustomEvent('folio-cloud-data-updated', { detail: { key: row.storage_key } }));
      if (financeKeyForAccount(row.storage_key)) window.dispatchEvent(new CustomEvent('folio-finance-updated', { detail: value }));
      if (row.storage_key.endsWith('-reminders')) window.dispatchEvent(new CustomEvent('folio-reminders-changed', { detail: value }));
      if (row.storage_key.endsWith('-net-worth-history')) window.dispatchEvent(new CustomEvent('folio-net-worth-history-updated'));
      if (row.storage_key.endsWith('-recurring')) window.dispatchEvent(new CustomEvent('folio-recurring-changed', { detail: value }));
      if (row.storage_key.endsWith('-debt-tracker')) window.dispatchEvent(new CustomEvent('folio-debts-updated', { detail: value }));
      if (row.storage_key.endsWith('-goals')) window.dispatchEvent(new CustomEvent('folio-financial-plan-changed', { detail: value }));
      if (row.storage_key.endsWith('-money-accounts')) window.dispatchEvent(new CustomEvent('folio-money-accounts-changed', { detail: value }));
    }
  }

  async function start() {
    // Allows local UI work without an account. In this mode changes remain in
    // localStorage and are intentionally not uploaded to Supabase.
    if (config.requireAuth === false) {
      window.FolioCloudSync.status = 'local-only';
      window.FolioCloudSync.error = null;
      console.info('Folio cloud sync paused by configuration; using local browser storage.');
      return;
    }

    let { data: { session }, error } = await client.auth.getSession();
    if (error) throw error;
    // Folio requires a real email/password account. Older versions created an
    // anonymous session here, which made auth.html treat visitors as signed in.
    if (!session || session.user?.is_anonymous) {
      if (session?.user?.is_anonymous) await client.auth.signOut();
      window.location.replace('auth.html');
      return;
    }
    // getSession() reads the browser's cached token. Verify that Auth still
    // recognizes this user before writing a profile with an auth.users FK.
    const { data: verified, error: verifyError } = await client.auth.getUser();
    if (verifyError || !verified?.user || verified.user.is_anonymous) {
      await client.auth.signOut();
      window.location.replace('auth.html');
      return;
    }
    const user = verified.user;
    userId = user.id;

    const profile = {
      user_id: userId,
      email: user.email || '',
      full_name: user.user_metadata?.full_name || '',
      updated_at: new Date().toISOString()
    };
    const userSummary = { name: profile.full_name, email: profile.email };
    nativeSetItem.call(localStorage, 'folio-user-profile', JSON.stringify(userSummary));
    window.dispatchEvent(new CustomEvent('folio-user-profile-updated', { detail: userSummary }));
    const { error: profileError } = await client.from('users').upsert(profile, { onConflict: 'user_id' });
    if (profileError) throw profileError;
    addSignOutButton();

    // Permanently remove any legacy demo transactions stored in Supabase.
    await client.from('transactions').delete().eq('user_id', userId).eq('is_demo', true);

    const { data: rows, error: readError } = await client.from(TABLE).select('storage_key,value').eq('user_id', userId);
    if (readError) throw readError;
    const remoteKeys = new Set((rows || []).map(row => row.storage_key));
    const pendingFinanceKeys = new Set();
    const pendingReminderKeys = new Set();
    const pendingGoalKeys = new Set();
    const pendingMoneyAccountKeys = new Set();
    const localRows = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (isAppKey(key)) localRows.push({ key, raw: localStorage.getItem(key) });
    }
    hydrating = true;
    await Promise.all((rows || []).map(row => applyRemoteRow(row)));
    hydrating = false;

    // Read transaction history for every in-app account even when its older
    // key/value finance snapshot is absent, skipping any keys with unsaved local edits.
    let accounts = [];
    try { accounts = JSON.parse(localStorage.getItem('folio-accounts-v1')) || []; } catch {}
    if (!accounts.length && window.FolioAccounts?.list) accounts = FolioAccounts.list();
    for (const account of accounts) {
      const financeKey = `folio-finance-v1-${account.id}`;
      if (!getDirtyKeys().has(financeKey)) {
        let finance = {};
        try { finance = JSON.parse(localStorage.getItem(financeKey)) || {}; } catch {}
        const [transactions, budgets] = await Promise.all([
          readTransactionHistory(account.id, finance.transactions),
          readBudgetHistory(account.id, finance.budgets)
        ]);
        const nextFinance = {
          ...finance,
          budgets: Array.isArray(budgets) && budgets.length ? budgets : Array.isArray(finance.budgets) ? finance.budgets : [],
          transactions: (Array.isArray(transactions) ? transactions : []).filter(tx => !tx?.demo)
        };
        if (JSON.stringify(nextFinance) !== localStorage.getItem(financeKey)) {
          applyFinanceToLocal(financeKey, nextFinance);
        }
        if (!remoteKeys.has(financeKey)) pendingFinanceKeys.add(financeKey);
      }

      const moneyAccountsKey = `${financeKey}-money-accounts`;
      if (!getDirtyKeys().has(moneyAccountsKey)) {
        let moneyAccounts = [];
        try { moneyAccounts = JSON.parse(localStorage.getItem(moneyAccountsKey)) || []; } catch {}
        moneyAccounts = await readMoneyAccounts(account.id, moneyAccounts);
        const moneyAccountsRaw = JSON.stringify(moneyAccounts);
        if (localStorage.getItem(moneyAccountsKey) !== moneyAccountsRaw) {
          hydrating = true;
          nativeSetItem.call(localStorage, moneyAccountsKey, moneyAccountsRaw);
          hydrating = false;
          window.dispatchEvent(new StorageEvent('storage', { key: moneyAccountsKey, newValue: moneyAccountsRaw, storageArea: localStorage }));
          window.dispatchEvent(new CustomEvent('folio-money-accounts-changed', { detail: moneyAccounts }));
        }
        if (!remoteKeys.has(moneyAccountsKey) && moneyAccounts.length) pendingMoneyAccountKeys.add(moneyAccountsKey);
      }

      const goalsKey = `${financeKey}-goals`;
      if (!getDirtyKeys().has(goalsKey)) {
        let goals = [];
        try { goals = JSON.parse(localStorage.getItem(goalsKey)) || []; } catch {}
        const hadLocalGoals = localStorage.getItem(goalsKey) !== null;
        goals = await readFinancialGoals(account.id, goals);
        const goalsRaw = JSON.stringify(goals);
        if (hadLocalGoals || goals.length) {
          if (localStorage.getItem(goalsKey) !== goalsRaw) {
            hydrating = true;
            nativeSetItem.call(localStorage, goalsKey, goalsRaw);
            hydrating = false;
            window.dispatchEvent(new StorageEvent('storage', { key: goalsKey, newValue: goalsRaw, storageArea: localStorage }));
            window.dispatchEvent(new CustomEvent('folio-financial-plan-changed', { detail: goals }));
          }
        }
        if (!remoteKeys.has(goalsKey) && goals.length) pendingGoalKeys.add(goalsKey);
      }

      const netWorthKey = `${financeKey}-net-worth`;
      if (!getDirtyKeys().has(netWorthKey)) {
        let netWorth = { items: [] };
        try { netWorth = JSON.parse(localStorage.getItem(netWorthKey)) || netWorth; } catch {}
        netWorth = await readNetWorthRecords(account.id, 'entry', netWorth.items);
        const netWorthValue = { items: netWorth };
        if (JSON.stringify(netWorthValue) !== localStorage.getItem(netWorthKey)) {
          hydrating = true;
          nativeSetItem.call(localStorage, netWorthKey, JSON.stringify(netWorthValue));
          hydrating = false;
          window.dispatchEvent(new StorageEvent('storage', { key: netWorthKey, newValue: JSON.stringify(netWorthValue), storageArea: localStorage }));
        }
        if (!remoteKeys.has(netWorthKey) && netWorth.length) markDirty(netWorthKey);
      }

      const netWorthHistoryKey = `${netWorthKey}-history`;
      if (!getDirtyKeys().has(netWorthHistoryKey)) {
        let netWorthHistory = [];
        try { netWorthHistory = JSON.parse(localStorage.getItem(netWorthHistoryKey)) || []; } catch {}
        netWorthHistory = await readNetWorthRecords(account.id, 'snapshot', netWorthHistory);
        const historyRaw = JSON.stringify(netWorthHistory);
        if (localStorage.getItem(netWorthHistoryKey) !== historyRaw) {
          hydrating = true;
          nativeSetItem.call(localStorage, netWorthHistoryKey, historyRaw);
          hydrating = false;
          window.dispatchEvent(new StorageEvent('storage', { key: netWorthHistoryKey, newValue: historyRaw, storageArea: localStorage }));
          window.dispatchEvent(new CustomEvent('folio-net-worth-history-updated'));
        }
        if (!remoteKeys.has(netWorthHistoryKey) && netWorthHistory.length) markDirty(netWorthHistoryKey);
      }

      const recurringKey = `${financeKey}-recurring`;
      if (!getDirtyKeys().has(recurringKey)) {
        let recurring = [];
        try { recurring = JSON.parse(localStorage.getItem(recurringKey)) || []; } catch {}
        const hadLocalRecurring = localStorage.getItem(recurringKey) !== null;
        recurring = await readRecurringHistory(account.id, recurring);
        const recurringRaw = JSON.stringify(recurring);
        if (hadLocalRecurring || recurring.length) {
          if (localStorage.getItem(recurringKey) !== recurringRaw) {
            hydrating = true;
            nativeSetItem.call(localStorage, recurringKey, recurringRaw);
            hydrating = false;
            window.dispatchEvent(new StorageEvent('storage', { key: recurringKey, newValue: recurringRaw, storageArea: localStorage }));
            window.dispatchEvent(new CustomEvent('folio-recurring-changed', { detail: recurring }));
          }
        }
        if (!remoteKeys.has(recurringKey) && recurring.length) markDirty(recurringKey);
      }

      const loansKey = `${financeKey}-debt-tracker`;
      if (!getDirtyKeys().has(loansKey)) {
        let loans = [];
        try { loans = JSON.parse(localStorage.getItem(loansKey)) || []; } catch {}
        const hadLocalLoans = localStorage.getItem(loansKey) !== null;
        loans = await readLoansHistory(account.id, loans);
        const loansRaw = JSON.stringify(loans);
        if (hadLocalLoans || loans.length) {
          if (localStorage.getItem(loansKey) !== loansRaw) {
            hydrating = true;
            nativeSetItem.call(localStorage, loansKey, loansRaw);
            hydrating = false;
            window.dispatchEvent(new StorageEvent('storage', { key: loansKey, newValue: loansRaw, storageArea: localStorage }));
            window.dispatchEvent(new CustomEvent('folio-debts-updated', { detail: loans }));
          }
        }
        if (!remoteKeys.has(loansKey) && loans.length) markDirty(loansKey);
      }

      const reminderKey = `${financeKey}-reminders`;
      if (!getDirtyKeys().has(reminderKey)) {
        let reminders = [];
        try { reminders = JSON.parse(localStorage.getItem(reminderKey)) || []; } catch {}
        const hadLocalReminders = localStorage.getItem(reminderKey) !== null;
        reminders = await readReminderHistory(account.id, reminders);
        if (reminders.length || hadLocalReminders) {
          const rawReminders = JSON.stringify(reminders);
          if (localStorage.getItem(reminderKey) !== rawReminders) {
            hydrating = true;
            nativeSetItem.call(localStorage, reminderKey, rawReminders);
            hydrating = false;
            window.dispatchEvent(new StorageEvent('storage', { key: reminderKey, newValue: rawReminders, storageArea: localStorage }));
            window.dispatchEvent(new CustomEvent('folio-reminders-changed', { detail: reminders }));
          }
        }
        if (!remoteKeys.has(reminderKey) && reminders.length) pendingReminderKeys.add(reminderKey);
      }
    }
    initialized = true;
    // Flush any local changes made before initialization or interrupted by a tab switch.
    const uploaded = new Set();
    for (const dirtyKey of getDirtyKeys()) {
      uploaded.add(dirtyKey);
      void upload(dirtyKey, localStorage.getItem(dirtyKey));
    }
    // Seed cloud storage from this browser only for keys not already in the account.
    for (const row of localRows) {
      if (!remoteKeys.has(row.key) && !uploaded.has(row.key)) {
        uploaded.add(row.key);
        void upload(row.key, localStorage.getItem(row.key));
      }
    }
    for (const key of [...pendingFinanceKeys, ...pendingReminderKeys, ...pendingGoalKeys, ...pendingMoneyAccountKeys]) {
      if (!remoteKeys.has(key) && !uploaded.has(key)) {
        uploaded.add(key);
        void upload(key, localStorage.getItem(key));
      }
    }

    client.channel(`folio-data-${userId}`).on('postgres_changes', {
      event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${userId}`
    }, async payload => {
      if (payload.eventType === 'DELETE') return;
      await applyRemoteRow(payload.new);
    }).subscribe();
    window.dispatchEvent(new CustomEvent('folio-cloud-sync-ready', { detail: { userId } }));
    console.info('Folio cloud sync connected.');
    if (window.FolioCloudSync.status !== 'error') {
      window.FolioCloudSync.status = 'connected';
      window.FolioCloudSync.error = null;
      showStatus('Supabase sync connected', false);
    }
  }

  start().catch(error => {
    const detail = error?.message || String(error || '');
    if (/row-level security policy.*users|users.*row-level security policy/i.test(detail)) {
      reportError('The users table is missing its owner policy. Run the latest supabase-schema.sql in Supabase SQL Editor.', error);
      return;
    }
    reportError('Folio cloud sync could not connect. Check Supabase setup and authentication settings:', error);
  });
})();
