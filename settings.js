(() => {
  const $ = id => document.getElementById(id);
  const config = window.FOLIO_SUPABASE_CONFIG || {};
  const configured = config.url && config.anonKey && !config.url.includes('YOUR_PROJECT_ID') && !config.anonKey.includes('YOUR_SUPABASE');
  const sb = configured && window.supabase?.createClient ? window.supabase.createClient(config.url, config.anonKey) : null;

  $('todayLabel').textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const applyTheme = theme => {
    document.documentElement.dataset.theme = theme;
    const dark = theme === 'dark';
    if (window.FolioIcons) FolioIcons.setThemeIcon($('themeIcon'), dark);
    else $('themeIcon').textContent = dark ? '☀' : '☾';
    $('themeToggle').setAttribute('aria-label', dark ? 'Turn on light mode' : 'Turn on dark mode');
    $('themeToggle').title = dark ? 'Turn on light mode' : 'Turn on dark mode';
    document.querySelector('meta[name="theme-color"]').content = dark ? '#0f1311' : '#f6f7f5';
    $('settingsThemeLight')?.classList.toggle('active', !dark);
    $('settingsThemeDark')?.classList.toggle('active', dark);
  };
  applyTheme(localStorage.getItem('folio-theme') === 'dark' ? 'dark' : 'light');
  $('themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('folio-theme', next);
    applyTheme(next);
  });
  document.querySelectorAll('[data-theme-choice]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.themeChoice === 'dark' ? 'dark' : 'light';
      localStorage.setItem('folio-theme', next);
      applyTheme(next);
    });
  });

  if (window.FolioIcons) {
    document.querySelectorAll('[data-tab-icon]').forEach(el => {
      el.innerHTML = FolioIcons.svg(el.dataset.tabIcon, 16);
    });
  }

  function activateSettingsTab(tabName, updateHash = false) {
    const valid = ['general', 'privacy', 'security', 'workspaces', 'backup'];
    const target = valid.includes(tabName) ? tabName : 'general';
    document.querySelectorAll('[data-settings-tab]').forEach(btn => {
      const active = btn.dataset.settingsTab === target;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('[data-settings-panel]').forEach(panel => {
      panel.hidden = panel.dataset.settingsPanel !== target;
    });
    if (updateHash && window.location.hash !== `#${target}`) {
      history.replaceState(null, '', `#${target}`);
    }
  }
  document.querySelectorAll('[data-settings-tab]').forEach(btn => {
    btn.addEventListener('click', () => activateSettingsTab(btn.dataset.settingsTab, true));
  });
  window.addEventListener('hashchange', () => activateSettingsTab(window.location.hash.slice(1)));
  activateSettingsTab(window.location.hash.slice(1) || 'general');

  function syncStealthSection() {
    const prefs = FolioFormat.get();
    const on = prefs.stealthMode === true;
    const toggle = $('stealthModeToggle');
    if (toggle) {
      toggle.checked = on;
      toggle.setAttribute('aria-checked', String(on));
    }
    const startupToggle = $('stealthOnStartupToggle');
    if (startupToggle) {
      const startOn = prefs.stealthOnStartup === true;
      startupToggle.checked = startOn;
      startupToggle.setAttribute('aria-checked', String(startOn));
    }
    if ($('stealthPreviewAmount')) {
      $('stealthPreviewAmount').textContent = on ? FolioFormat.money(125000) : FolioFormat.moneyExact(125000);
    }
    const badge = $('stealthPreviewBadge');
    if (badge) {
      badge.textContent = on ? 'Hidden (Stealth ON)' : 'Visible';
      badge.className = `budget-pace-pill ${on ? 'near' : 'ok'}`;
    }
  }
  syncStealthSection();
  window.addEventListener('folio-preferences-updated', syncStealthSection);
  $('stealthModeToggle')?.addEventListener('change', () => {
    const next = $('stealthModeToggle').checked === true;
    FolioFormat.set({ stealthMode: next });
    setStatus('stealthStatus', next ? 'Stealth mode turned on. All balances and amounts are now hidden across Folio.' : 'Stealth mode turned off. Balances and amounts are visible.');
  });
  $('stealthOnStartupToggle')?.addEventListener('change', () => {
    const next = $('stealthOnStartupToggle').checked === true;
    FolioFormat.set({ stealthOnStartup: next });
    setStatus('stealthStatus', next ? 'New browser sessions will automatically start in Stealth Mode.' : 'Automatic startup Stealth Mode disabled.');
  });

  function setStatus(id, message, isError = false) {
    const el = $(id);
    if (!el) return;
    el.textContent = message;
    el.className = `settings-status ${isError ? 'error' : 'ok'}`;
    el.hidden = false;
  }

  function loadProfile() {
    let profile = {};
    try { profile = JSON.parse(localStorage.getItem('folio-user-profile') || '{}'); } catch {}
    $('profileName').value = profile.name || '';
    $('profileEmail').value = profile.email || (config.requireAuth === false ? 'Local-only mode' : '');
  }
  loadProfile();
  window.addEventListener('folio-user-profile-updated', loadProfile);

  $('profileForm').addEventListener('submit', async event => {
    event.preventDefault();
    const name = $('profileName').value.trim();
    if (!name) return;
    let profile = {};
    try { profile = JSON.parse(localStorage.getItem('folio-user-profile') || '{}'); } catch {}
    if (sb && config.requireAuth !== false) {
      const btn = event.currentTarget.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const { data: authData, error: authError } = await sb.auth.updateUser({ data: { full_name: name } });
        if (authError) { setStatus('profileStatus', authError.message, true); return; }
        const user = authData?.user;
        if (user) {
          await sb.from('users').upsert({ user_id: user.id, email: user.email || '', full_name: name, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
          profile.email = user.email || profile.email || '';
        }
      } catch (error) {
        setStatus('profileStatus', error?.message || 'Could not update profile.', true);
        return;
      } finally {
        btn.disabled = false;
      }
    }
    const updated = { name, email: profile.email || '' };
    localStorage.setItem('folio-user-profile', JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('folio-user-profile-updated', { detail: updated }));
    setStatus('profileStatus', 'Profile updated.');
  });

  $('passwordForm').addEventListener('submit', async event => {
    event.preventDefault();
    const p1 = $('settingsNewPassword').value;
    const p2 = $('settingsConfirmPassword').value;
    if (p1.length < 8) { setStatus('passwordStatus', 'Password must be at least 8 characters.', true); return; }
    if (p1 !== p2) { setStatus('passwordStatus', 'Passwords do not match.', true); return; }
    if (!sb || config.requireAuth === false) {
      setStatus('passwordStatus', 'Password updates require cloud authentication to be enabled.', true);
      return;
    }
    const btn = event.currentTarget.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) { setStatus('passwordStatus', error.message, true); return; }
      event.currentTarget.reset();
      setStatus('passwordStatus', 'Password updated successfully.');
    } catch (error) {
      setStatus('passwordStatus', error?.message || 'Could not update password.', true);
    } finally {
      btn.disabled = false;
    }
  });

  function updateCurrencyPreview() {
    const symbol = $('currencySymbol').value.trim() || 'Nrs';
    const locale = $('numberLocale').value || 'en-IN';
    const formatted = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(125000);
    $('currencyPreview').textContent = `${symbol}\u00a0${formatted}`;
    if ($('calendarPreview') && window.FolioCalendar) {
      const system = $('calendarSystem')?.value || 'BS';
      const now = new Date();
      if (system === 'BS') {
        const bs = FolioCalendar.adToBs(now);
        $('calendarPreview').textContent = bs ? `${bs.monthName} ${bs.day}, ${bs.year} BS` : '';
      } else {
        $('calendarPreview').textContent = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      }
    }
  }

  function loadCurrencyForm() {
    const prefs = FolioFormat.get();
    $('currencyPreset').value = FolioFormat.presets[prefs.currencyCode] ? prefs.currencyCode : 'CUSTOM';
    $('currencySymbol').value = prefs.currencySymbol;
    $('numberLocale').value = prefs.locale === 'en-US' ? 'en-US' : 'en-IN';
    if ($('calendarSystem')) $('calendarSystem').value = prefs.calendar === 'AD' ? 'AD' : 'BS';
    updateCurrencyPreview();
  }
  loadCurrencyForm();
  window.addEventListener('folio-preferences-updated', loadCurrencyForm);

  $('currencyPreset').addEventListener('change', () => {
    const preset = FolioFormat.presets[$('currencyPreset').value];
    if (preset) {
      $('currencySymbol').value = preset.symbol;
      $('numberLocale').value = preset.locale === 'en-US' || preset.locale === 'en-AU' ? 'en-US' : 'en-IN';
    }
    updateCurrencyPreview();
  });
  $('currencySymbol').addEventListener('input', () => {
    const matched = Object.values(FolioFormat.presets).find(p => p.symbol === $('currencySymbol').value.trim());
    $('currencyPreset').value = matched ? matched.code : 'CUSTOM';
    updateCurrencyPreview();
  });
  $('numberLocale').addEventListener('change', updateCurrencyPreview);
  $('calendarSystem')?.addEventListener('change', updateCurrencyPreview);

  $('currencyForm').addEventListener('submit', event => {
    event.preventDefault();
    const symbol = $('currencySymbol').value.trim();
    if (!symbol) return;
    FolioFormat.set({
      currencyCode: $('currencyPreset').value,
      currencySymbol: symbol,
      locale: $('numberLocale').value,
      calendar: $('calendarSystem')?.value === 'AD' ? 'AD' : 'BS'
    });
    setStatus('currencyStatus', 'Currency and calendar preferences saved across Folio.');
  });
  $('resetNepalDefaults')?.addEventListener('click', () => {
    FolioFormat.set({ currencyCode: 'NPR', currencySymbol: 'Nrs', locale: 'en-IN', calendar: 'BS' });
    setStatus('currencyStatus', 'Restored Nepal defaults (Nrs · South Asian grouping · Vikram Sambat BS).');
  });

  function renderCloudSyncSection() {
    const badge = $('settingsSyncBadge');
    const detail = $('settingsSyncDetail');
    const sync = window.FolioCloudSync;
    if (!badge || !detail) return;
    if (!sync) {
      badge.textContent = 'Local only';
      badge.className = 'budget-pace-pill';
      detail.textContent = 'Cloud sync is not active; data is stored locally in this browser.';
      return;
    }
    const pending = typeof sync.hasPending === 'function' && sync.hasPending();
    if (sync.status === 'error') {
      badge.textContent = 'Attention needed';
      badge.className = 'budget-pace-pill over';
      detail.textContent = sync.error || 'Could not sync with Supabase right now.';
    } else if (pending || sync.status === 'syncing') {
      badge.textContent = 'Syncing…';
      badge.className = 'budget-pace-pill near';
      detail.textContent = 'Pending workspace changes are syncing to Supabase.';
    } else if (sync.status === 'connected') {
      badge.textContent = 'Connected';
      badge.className = 'budget-pace-pill ok';
      detail.textContent = 'All workspace records are synced with Supabase cloud storage.';
    } else {
      badge.textContent = 'Local session';
      badge.className = 'budget-pace-pill';
      detail.textContent = 'Sign in with Supabase authentication to enable cloud sync.';
    }
  }
  renderCloudSyncSection();
  window.addEventListener('folio-cloud-sync-ready', renderCloudSyncSection);
  window.addEventListener('folio-cloud-sync-error', renderCloudSyncSection);

  $('settingsSyncNowBtn')?.addEventListener('click', async () => {
    const btn = $('settingsSyncNowBtn');
    btn.disabled = true;
    try {
      if (window.FolioCloudSync?.flush) await window.FolioCloudSync.flush();
      renderCloudSyncSection();
      setStatus('securitySessionStatus', window.FolioCloudSync?.error ? window.FolioCloudSync.error : 'Cloud sync is up to date.', !!window.FolioCloudSync?.error);
    } finally {
      btn.disabled = false;
    }
  });

  $('settingsLogoutBtn')?.addEventListener('click', async () => {
    const btn = $('settingsLogoutBtn');
    btn.disabled = true;
    if (window.FolioCloudSync?.signOut) {
      const ok = await window.FolioCloudSync.signOut();
      if (!ok) btn.disabled = false;
      return;
    }
    localStorage.removeItem('folio-user-profile');
    window.location.replace('auth.html');
  });

  function renderWorkspaces() {
    const host = $('workspaceManagerList');
    host.replaceChildren();
    const currentId = FolioAccounts.currentId();
    for (const account of FolioAccounts.list()) {
      const row = document.createElement('div');
      row.className = 'workspace-manager-row';
      const info = document.createElement('div');
      info.className = 'workspace-manager-info';
      const title = document.createElement('strong');
      title.textContent = account.name;
      const meta = document.createElement('small');
      meta.textContent = account.id === currentId ? 'Currently active' : ['personal', 'family'].includes(account.id) ? 'Default workspace' : 'Custom workspace';
      info.append(title, meta);

      const actions = document.createElement('div');
      actions.className = 'workspace-manager-actions';
      if (account.id !== currentId) {
        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = 'secondary-btn';
        useBtn.textContent = 'Switch';
        useBtn.addEventListener('click', () => { FolioAccounts.setActive(account.id); location.reload(); });
        actions.append(useBtn);
      }
      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'secondary-btn';
      renameBtn.textContent = 'Rename';
      renameBtn.addEventListener('click', () => {
        const next = prompt(`Rename workspace “${account.name}”:`, account.name);
        if (next && next.trim() && FolioAccounts.rename(account.id, next)) {
          renderWorkspaces();
          if (typeof renderAccounts === 'function') renderAccounts();
        }
      });
      actions.append(renameBtn);

      if (!['personal', 'family'].includes(account.id)) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'secondary-btn delete-budget';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => {
          if (!confirm(`Delete the “${account.name}” workspace and all its local transactions, budgets, and goals?`)) return;
          if (FolioAccounts.remove(account.id)) location.reload();
        });
        actions.append(delBtn);
      }
      row.append(info, actions);
      host.append(row);
    }
  }
  renderWorkspaces();

  $('settingsCreateWorkspaceForm').addEventListener('submit', event => {
    event.preventDefault();
    const account = FolioAccounts.add($('settingsNewWorkspaceName').value);
    if (account) {
      FolioAccounts.setActive(account.id);
      location.reload();
    }
  });

  $('exportJsonBackup').addEventListener('click', () => {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('folio-') || key === 'folio-user-profile') continue;
      const raw = localStorage.getItem(key);
      try { data[key] = JSON.parse(raw); } catch { data[key] = raw; }
    }
    const payload = { app: 'Folio', version: 1, exportedAt: new Date().toISOString(), data };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `folio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus('backupStatus', 'Backup JSON downloaded.');
  });

  $('importJsonBackup').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const entries = parsed && typeof parsed === 'object' && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      const keys = Object.keys(entries || {}).filter(k => k.startsWith('folio-') && k !== 'folio-user-profile');
      if (!keys.length) { setStatus('backupStatus', 'No valid Folio backup keys found in this file.', true); return; }
      if (!confirm(`Restore ${keys.length} Folio storage records from “${file.name}”? Existing matching records will be overwritten.`)) return;
      for (const key of keys) {
        const value = entries[key];
        localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
      setStatus('backupStatus', 'Backup restored! Reloading workspace…');
      window.setTimeout(() => location.reload(), 700);
    } catch {
      setStatus('backupStatus', 'Could not read this backup file. Make sure it is valid Folio JSON.', true);
    } finally {
      event.target.value = '';
    }
  });

  if ($('resetWorkspaceName')) {
    $('resetWorkspaceName').textContent = `${FolioAccounts.current().name} workspace`;
  }
  $('resetWorkspaceDataBtn')?.addEventListener('click', async () => {
    const current = FolioAccounts.current();
    if (!confirm(`Clear all transactions, budgets, goals, accounts, loans, recurring schedules, reminders, and net-worth entries in “${current.name}”? This cannot be undone unless you exported a JSON backup.`)) return;
    const prefix = FolioAccounts.dataKey();
    localStorage.setItem(prefix, JSON.stringify({
      transactions: [],
      budgets: [],
      categories: ['Food & dining', 'Shopping', 'Transport', 'Housing', 'Entertainment', 'Health', 'Other']
    }));
    for (const suffix of ['money-accounts', 'goals', 'debt-tracker', 'recurring', 'reminders', 'net-worth', 'net-worth-history']) {
      if (localStorage.getItem(`${prefix}-${suffix}`) !== null) {
        localStorage.setItem(`${prefix}-${suffix}`, JSON.stringify([]));
      }
    }
    if (window.FolioCloudSync?.flush) {
      try { await Promise.race([window.FolioCloudSync.flush(), new Promise(resolve => setTimeout(resolve, 1200))]); } catch {}
    }
    setStatus('resetWorkspaceStatus', `Workspace “${current.name}” cleared. Reloading…`);
    window.setTimeout(() => location.reload(), 650);
  });

  function setMobileMenu(open) { $('sidebar').classList.toggle('open', open); $('mobileBackdrop').hidden = !open; $('mobileMenu').setAttribute('aria-expanded', String(open)); }
  $('mobileMenu').addEventListener('click', () => setMobileMenu(!$('sidebar').classList.contains('open')));
  $('mobileBackdrop').addEventListener('click', () => setMobileMenu(false));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') setMobileMenu(false); });
  document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link => link.addEventListener('click', () => setMobileMenu(false)));
})();
