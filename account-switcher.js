const accountDialog=document.getElementById('accountDialog');
const accountList=document.getElementById('accountList');
function getUserDisplayName(){
  try{
    const profile=JSON.parse(localStorage.getItem('folio-user-profile')||'{}');
    const name=String(profile.name||'').trim();
    if(name)return name;
    const email=String(profile.email||'').trim();
    if(email&&email.includes('@'))return email.split('@')[0];
  }catch{}
  return 'Folio User';
}
function renderUserIdentity(){
  const displayName=getUserDisplayName();
  const initial=displayName.charAt(0).toUpperCase()||'F';
  const firstName=displayName.split(/\s+/)[0]||displayName;
  document.querySelectorAll('#accountSwitcherButton .profile-copy strong, #topAvatarMenuName').forEach(el=>{el.textContent=displayName;});
  document.querySelectorAll('#accountSwitcherButton .avatar, .top-avatar').forEach(el=>{el.textContent=initial;});
  const overviewHeading=document.querySelector('#overview .welcome-row h1');
  if(overviewHeading){
    const hour=new Date().getHours();
    const greeting=hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';
    overviewHeading.innerHTML='';
    overviewHeading.append(document.createTextNode(`${greeting}, ${firstName} `));
    const wave=document.createElement('span');wave.className='wave';wave.textContent='✳';overviewHeading.append(wave);
  }
}
function updateNotificationsButton(){
  const btn=document.querySelector('.topbar-actions .icon-btn[aria-label="Notifications"]');
  if(!btn)return;
  let reminders=[],recurring=[];
  try{reminders=JSON.parse(localStorage.getItem(`${FolioAccounts.dataKey()}-reminders`))||[];}catch{}
  try{recurring=JSON.parse(localStorage.getItem(`${FolioAccounts.dataKey()}-recurring`))||[];}catch{}
  const upcomingReminders=Array.isArray(reminders)?reminders.filter(item=>item.enabled).length:0;
  const pendingRecurring=Array.isArray(recurring)?recurring.filter(item=>item.active&&item.pendingDueDate).length:0;
  const total=upcomingReminders+pendingRecurring;
  const dot=btn.querySelector('i');
  if(dot)dot.hidden=total===0;
  btn.title=total?`${total} active ${total===1?'alert':'alerts'} (${pendingRecurring} pending approval, ${upcomingReminders} reminders)`:'No active reminders';
  btn.dataset.target=pendingRecurring>0&&upcomingReminders===0?'recurring.html':'reminders.html';
}
function renderAccounts(){
  const current=FolioAccounts.current();
  const activeNameEl=document.getElementById('activeAccountName');
  if(activeNameEl)activeNameEl.textContent=`${current.name} account`;
  const menuAccountEl=document.getElementById('topAvatarMenuAccount');
  if(menuAccountEl)menuAccountEl.textContent=`${current.name} account`;
  if(!accountList)return;
  accountList.innerHTML='';
  FolioAccounts.list().forEach(account=>{
    const button=document.createElement('button');
    button.type='button';button.className=`account-choice${account.id===current.id?' selected':''}`;
    button.innerHTML=`<span class="account-choice-avatar">${account.name.charAt(0).toUpperCase()}</span><span class="account-choice-copy"><strong></strong><small>${account.id===current.id?'Currently active':'Switch to this account'}</small></span><span class="account-check">${account.id===current.id?'✓':'→'}</span>`;
    button.querySelector('strong').textContent=account.name;
    button.addEventListener('click',()=>{FolioAccounts.setActive(account.id);location.reload();});
    accountList.appendChild(button);
  });
}
function applyStaticIcons(){
  if(!window.FolioIcons)return;
  const navMap=[
    ['index.html','overview'],['transactions.html','transactions'],['finance-accounts.html','accounts'],
    ['budgets.html','budgets'],['goals.html','goals'],['reminders.html','reminders'],
    ['recurring.html','recurring'],['net-worth.html','netWorth'],['debt-tracker.html','debt'],
    ['calculators.html','calculators'],['settings.html','settings']
  ];
  document.querySelectorAll('.main-nav a.nav-link').forEach(link=>{
    const icon=link.querySelector('.nav-icon');
    const href=link.getAttribute('href')||'';
    const match=navMap.find(([path])=>href.includes(path));
    if(icon&&match)icon.innerHTML=FolioIcons.svg(match[1],16);
  });
  document.querySelectorAll('.nav-group > summary .nav-icon').forEach(el=>{el.innerHTML=FolioIcons.svg('analytics',16);});
  document.querySelectorAll('.nav-caret').forEach(el=>{el.innerHTML=FolioIcons.svg('chevronDown',14);});
  document.querySelectorAll('.profile-menu').forEach(el=>{el.innerHTML=FolioIcons.svg('chevronDown',14);});
  document.querySelectorAll('.mobile-menu').forEach(el=>{el.innerHTML=FolioIcons.svg('menu',18);});
  const themeBtn=document.getElementById('themeIcon');
  if(themeBtn)FolioIcons.setThemeIcon(themeBtn,document.documentElement.dataset.theme==='dark');
  document.querySelectorAll('.topbar-actions .icon-btn[aria-label="Notifications"]').forEach(btn=>{
    const hadDot=btn.querySelector('i');
    const hidden=hadDot?hadDot.hidden:true;
    btn.innerHTML=`${FolioIcons.svg('reminders',17)}<i${hidden?' hidden':''}></i>`;
  });
  document.querySelectorAll('.empty-icon').forEach(el=>{el.innerHTML=FolioIcons.svg('transactions',18);});
  document.querySelectorAll('.reminder-notification-icon').forEach(el=>{el.innerHTML=FolioIcons.svg('reminders',18);});
  const upgrade=document.querySelector('.upgrade-symbol');
  if(upgrade){
    const page=location.pathname.split('/').pop()||'index.html';
    const symMap={'transactions.html':'transactions','finance-accounts.html':'accounts','budgets.html':'budgets','goals.html':'goals','reminders.html':'reminders','recurring.html':'recurring','net-worth.html':'netWorth','cashflow.html':'analytics','reporting.html':'analytics','debt-tracker.html':'debt','calculators.html':'calculators','settings.html':'settings'};
    upgrade.innerHTML=FolioIcons.svg(symMap[page]||'trendingUp',17);
  }
  const overviewIcons=[['.balance-card .round-icon','accounts'],['.income-icon','arrowDownLeft'],['.expense-icon','arrowUpRight'],['.savings-icon','goals']];
  overviewIcons.forEach(([sel,name])=>{const el=document.querySelector(sel);if(el)el.innerHTML=FolioIcons.svg(name,15);});
  const calcIcons=[
    ['#emiCalculator .round-icon','calculators'],
    ['#sipCalculator .round-icon','trendingUp'],
    ['#fdCalculator .round-icon','accounts'],
    ['#goalSipCalculator .round-icon','goals'],
    ['#cagrCalculator .round-icon','trendingUp'],
    ['#inflationCalculator .round-icon','percent']
  ];
  calcIcons.forEach(([sel,name])=>{const el=document.querySelector(sel);if(el)el.innerHTML=FolioIcons.svg(name,15);});
}
function applyCurrencyPrefixes(){
  if(!window.FolioFormat)return;
  const symbol=FolioFormat.symbol();
  document.querySelectorAll('.amount-input > span:first-child').forEach(el=>{el.textContent=symbol;});
}
function setupTopAvatarMenu(){
  const avatarBtn=document.querySelector('.topbar-actions .top-avatar');
  if(!avatarBtn||document.getElementById('topAvatarMenu'))return;
  const wrap=document.createElement('div');
  wrap.className='top-avatar-wrap';
  avatarBtn.parentNode.insertBefore(wrap,avatarBtn);
  wrap.append(avatarBtn);
  avatarBtn.setAttribute('aria-haspopup','menu');
  avatarBtn.setAttribute('aria-expanded','false');

  const menu=document.createElement('div');
  menu.id='topAvatarMenu';
  menu.className='top-avatar-menu';
  menu.setAttribute('role','menu');
  menu.hidden=true;

  const head=document.createElement('div');
  head.className='top-avatar-menu-head';
  const nameEl=document.createElement('strong');
  nameEl.id='topAvatarMenuName';
  nameEl.textContent=getUserDisplayName();
  const accountEl=document.createElement('small');
  accountEl.id='topAvatarMenuAccount';
  accountEl.textContent=`${FolioAccounts.current().name} account`;
  head.append(nameEl,accountEl);
  menu.append(head);

  const addItem=(label,iconName,handler,extraClass='')=>{
    const item=document.createElement('button');
    item.type='button';
    item.className=`top-avatar-menu-item${extraClass?` ${extraClass}`:''}`;
    item.setAttribute('role','menuitem');
    const iconHtml=window.FolioIcons?FolioIcons.svg(iconName,15):'';
    item.innerHTML=`${iconHtml}<span></span>`;
    item.querySelector('span').textContent=label;
    item.addEventListener('click',()=>{
      closeMenu();
      handler(item);
    });
    menu.append(item);
    return item;
  };

  addItem('Switch account','users',()=>{if(accountDialog)accountDialog.showModal();});
  addItem('Settings & profile','settings',()=>{window.location.assign('settings.html');});

  const divider=document.createElement('div');
  divider.className='top-avatar-menu-divider';
  menu.append(divider);

  addItem('Log out','logOut',async (btn)=>{
    btn.disabled=true;
    if(window.FolioCloudSync?.signOut){
      const ok=await window.FolioCloudSync.signOut();
      if(!ok)btn.disabled=false;
      return;
    }
    localStorage.removeItem('folio-user-profile');
    window.location.replace('auth.html');
  },'danger');

  wrap.append(menu);

  function closeMenu(){
    menu.hidden=true;
    avatarBtn.setAttribute('aria-expanded','false');
  }
  function toggleMenu(event){
    event.stopPropagation();
    const opening=menu.hidden;
    menu.hidden=!opening;
    avatarBtn.setAttribute('aria-expanded',String(opening));
  }
  avatarBtn.addEventListener('click',toggleMenu);
  document.addEventListener('click',event=>{if(!menu.hidden&&!wrap.contains(event.target))closeMenu();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!menu.hidden)closeMenu();});
}

function setupBackToTopButton(){
  if(document.getElementById('folioBackToTop'))return;
  const host=document.querySelector('.main-content .footer')||document.querySelector('.main-content');
  if(!host)return;
  const btn=document.createElement('button');
  btn.id='folioBackToTop';
  btn.type='button';
  btn.className='back-to-top-btn';
  btn.setAttribute('aria-label','Back to top');
  btn.innerHTML=`<span>Back to top</span>${window.FolioIcons?FolioIcons.svg('arrowUp',14):'↑'}`;
  btn.addEventListener('click',()=>{
    window.scrollTo({top:0,behavior:'smooth'});
    document.documentElement.scrollTo({top:0,behavior:'smooth'});
  });
  host.append(btn);
}

function setupCalendarBar(){
  const todayEl=document.getElementById('todayLabel');
  const syncToday=()=>{
    if(!todayEl||!window.FolioCalendar)return;
    todayEl.textContent=FolioCalendar.formatToday();
    todayEl.title=FolioCalendar.formatOpposite(new Date());
  };
  syncToday();
  if(todayEl&&todayEl.parentElement&&!document.getElementById('calendarToggleBtn')&&window.FolioFormat){
    const btn=document.createElement('button');
    btn.id='calendarToggleBtn';
    btn.type='button';
    btn.className='calendar-pill-btn';
    const syncBtn=()=>{
      const isBS=FolioFormat.isBS();
      btn.textContent=isBS?'BS':'AD';
      btn.setAttribute('aria-pressed',String(isBS));
      btn.title=isBS?'Vikram Sambat (BS) active — click to switch to Gregorian (AD)':'Gregorian (AD) active — click to switch to Vikram Sambat (BS)';
    };
    syncBtn();
    btn.addEventListener('click',()=>{
      FolioFormat.set({calendar:FolioFormat.isBS()?'AD':'BS'});
    });
    todayEl.after(btn);
    window.addEventListener('folio-preferences-updated',syncBtn);
  }
  if(todayEl&&todayEl.parentElement&&!document.getElementById('stealthToggleBtn')&&window.FolioFormat){
    const sBtn=document.createElement('button');
    sBtn.id='stealthToggleBtn';
    sBtn.type='button';
    sBtn.className='stealth-pill-btn';
    const syncStealth=()=>{
      const on=FolioFormat.isStealth();
      sBtn.classList.toggle('is-active',on);
      sBtn.setAttribute('aria-pressed',String(on));
      sBtn.innerHTML=window.FolioIcons?FolioIcons.svg(on?'eyeOff':'eye',14):(on?'🙈':'👁');
      sBtn.title=on?'Stealth mode ON (amounts hidden) · Alt+S to reveal':'Stealth mode OFF · Alt+S to hide amounts';
      sBtn.setAttribute('aria-label',sBtn.title);
    };
    syncStealth();
    sBtn.addEventListener('click',()=>{
      FolioFormat.set({stealthMode:!FolioFormat.isStealth()});
    });
    document.addEventListener('keydown',event=>{
      if(event.altKey&&!event.ctrlKey&&!event.metaKey&&String(event.key).toLowerCase()==='s'){
        event.preventDefault();
        FolioFormat.set({stealthMode:!FolioFormat.isStealth()});
      }
    });
    const anchor=document.getElementById('calendarToggleBtn')||todayEl;
    anchor.after(sBtn);
    window.addEventListener('folio-preferences-updated',syncStealth);
  }
  window.addEventListener('folio-preferences-updated',syncToday);
  window.FolioCalendar?.enhanceAllDateInputs?.();
}

applyStaticIcons();
setupCalendarBar();
setupTopAvatarMenu();
setupBackToTopButton();
renderUserIdentity();
applyCurrencyPrefixes();
updateNotificationsButton();
renderAccounts();
document.getElementById('accountSwitcherButton')?.addEventListener('click',()=>accountDialog?.showModal());
document.querySelectorAll('.topbar-actions .icon-btn[aria-label="Notifications"]').forEach(btn=>btn.addEventListener('click',()=>{window.location.assign(btn.dataset.target||'reminders.html');}));
window.addEventListener('folio-user-profile-updated',renderUserIdentity);
window.addEventListener('folio-preferences-updated',applyCurrencyPrefixes);
window.addEventListener('folio-reminders-changed',updateNotificationsButton);
window.addEventListener('folio-recurring-changed',updateNotificationsButton);
window.addEventListener('storage',event=>{if(event.key==='folio-user-profile')renderUserIdentity();else if(event.key==='folio-preferences-v1'){applyCurrencyPrefixes();window.dispatchEvent(new CustomEvent('folio-preferences-updated'));}else if(event.key?.endsWith('-reminders')||event.key?.endsWith('-recurring'))updateNotificationsButton();});
document.querySelectorAll('[data-account-close]').forEach(button=>button.addEventListener('click',()=>accountDialog?.close()));
accountDialog?.addEventListener('click',event=>{if(event.target===accountDialog)accountDialog.close();});
document.getElementById('createAccountForm')?.addEventListener('submit',event=>{
  event.preventDefault();
  const account=FolioAccounts.add(document.getElementById('newAccountName').value);
  if(account){FolioAccounts.setActive(account.id);location.reload();}
});
