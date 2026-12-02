(() => {
  const $=id=>document.getElementById(id),key=`${FolioAccounts.dataKey()}-money-accounts`,money=value=>window.FolioFormat?FolioFormat.money(value):`Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)}`;
  const types={cash:'Cash',bank:'Bank account',card:'Card',mobile_wallet:'Mobile wallet',other:'Other'};
  let accounts=[],finance={};
  try{const saved=JSON.parse(localStorage.getItem(key));if(Array.isArray(saved))accounts=saved;}catch{}
  try{finance=JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||{};}catch{}
  if(!Array.isArray(finance.transactions))finance.transactions=[];
  const transactionNet=accountId=>finance.transactions.reduce((sum,tx)=>{
    const amount=Number(tx.amount)||0;
    if(tx.type==='transfer'){
      if(tx.paymentAccountId===accountId)sum-=amount;
      if(tx.toPaymentAccountId===accountId)sum+=amount;
      return sum;
    }
    if(tx.paymentAccountId!==accountId)return sum;
    return sum+(tx.type==='income'?1:-1)*amount;
  },0);
  const currentBalance=account=>Number(account.openingBalance||0)+transactionNet(account.id);
  const rules=window.FolioAccountRules;
  function save(){localStorage.setItem(key,JSON.stringify(accounts));window.dispatchEvent(new CustomEvent('folio-money-accounts-changed',{detail:accounts}));render();}
  function populatePaydaySelect(){
    const select=$('accountPaydaySelect');if(!select)return;
    const current=rules?rules.getSalaryDay():0;
    select.replaceChildren(new Option('Off', '0'));
    const ord=d=>{const r=d%100;if(r>=11&&r<=13)return `${d}th`;return `${d}${({1:'st',2:'nd',3:'rd'})[d%10]||'th'}`;};
    for(let d=1;d<=31;d++)select.append(new Option(`${ord(d)} of every month`,String(d)));
    select.value=String(current||0);
  }
  function renderDiversification(totalPositive){
    const bar=$('diversificationBar'),legend=$('diversificationLegend');
    if(!bar||!legend)return;
    const typeColors={bank:'#23784f',cash:'#4d93a4',mobile_wallet:'#806fd1',other:'#cbad4e'};
    const buckets=new Map();
    for(const acc of accounts){
      if(acc.type==='card')continue;
      const bal=Math.max(0,currentBalance(acc));
      if(bal<=0)continue;
      buckets.set(acc.type||'other',(buckets.get(acc.type||'other')||0)+bal);
    }
    bar.replaceChildren();legend.replaceChildren();
    if(totalPositive<=0||!buckets.size){
      bar.hidden=true;
      const empty=document.createElement('p');empty.className='budget-chart-empty';
      empty.textContent='Add income or diversify funds across Bank, Cash, and Mobile wallets to see your mix here.';
      legend.append(empty);
      return;
    }
    bar.hidden=false;
    for(const [type,amt] of [...buckets.entries()].sort((a,b)=>b[1]-a[1])){
      const pct=(amt/totalPositive)*100;
      const seg=document.createElement('i');seg.style.width=`${pct.toFixed(2)}%`;seg.style.background=typeColors[type]||typeColors.other;
      seg.title=`${types[type]||'Other'}: ${money(amt)} (${Math.round(pct)}%)`;
      bar.append(seg);
      const item=document.createElement('span');item.className='diversification-legend-item';
      const dot=document.createElement('i');dot.style.background=typeColors[type]||typeColors.other;
      const label=document.createElement('span');label.textContent=`${types[type]||'Other'}: ${money(amt)} (${Math.round(pct)}%)`;
      item.append(dot,label);legend.append(item);
    }
  }
  function renderOverviewAndPayday(){
    const sum=rules?rules.monthlySummary():{earned:0,spent:0,remaining:0};
    const positiveNonCard=accounts.filter(a=>a.type!=='card').reduce((acc,a)=>acc+Math.max(0,currentBalance(a)),0);
    if($('monthlyEarnedAmount'))$('monthlyEarnedAmount').textContent=money(sum.earned);
    if($('monthlySpentCaption'))$('monthlySpentCaption').textContent=`Spent this month: ${money(sum.spent)} · Unspent: ${money(sum.remaining)}`;
    const pct=sum.earned>0?Math.round((positiveNonCard/sum.earned)*100):0;
    if($('monthlyAllocationSummary'))$('monthlyAllocationSummary').textContent=sum.earned>0?`${pct}% of monthly earnings`:'No monthly income yet';
    if($('accountAllocationFill')){
      const fill=$('accountAllocationFill');
      fill.style.width=`${sum.earned>0?Math.min(100,Math.max(0,pct)):0}%`;
      fill.classList.toggle('over',positiveNonCard>sum.earned+0.005);
    }
    const remCap=Math.max(0,sum.earned-positiveNonCard);
    if($('monthlyRemainingToAdd')){
      $('monthlyRemainingToAdd').textContent=sum.earned>0?`Available to add across accounts: ${money(remCap)}`:'Add monthly income in Transactions to unlock account funding';
    }
    const paydayBanner=$('paydayBanner');
    if(paydayBanner&&rules){
      const isPayday=rules.isPaydayToday();
      const nonCardWithFunds=accounts.filter(a=>a.type!=='card'&&currentBalance(a)>0);
      const needsDiversify=isPayday||(sum.earned>0&&accounts.filter(a=>a.type!=='card').length<=1)||(isPayday&&nonCardWithFunds.length<=1);
      paydayBanner.hidden=!needsDiversify;
      if(isPayday){
        rules.ensurePaydayDiversifyReminder();
        if($('paydayBannerTitle'))$('paydayBannerTitle').textContent='Payday today — diversify your salary now';
        if($('paydayBannerText'))$('paydayBannerText').textContent=sum.earned>0?`You earned ${money(sum.earned)} this month. Spread funds across Bank, Cash, and Mobile wallets on payday.`:'Today is your scheduled payday. Once income is logged, split it across your accounts.';
      }else if(needsDiversify){
        if($('paydayBannerTitle'))$('paydayBannerTitle').textContent='Diversify your monthly earnings';
        if($('paydayBannerText'))$('paydayBannerText').textContent=`All positive funds are currently concentrated in one account. Add Cash or Wallet accounts and split your ${money(sum.earned)} safely.`;
      }
    }
    renderDiversification(positiveNonCard);
  }
  function render(){
    const host=$('moneyAccountList');host.replaceChildren();let total=0;
    for(const account of accounts){const balance=currentBalance(account);total+=balance;const card=document.createElement('article');card.className='money-account-card';const icon=document.createElement('span');icon.className=`money-account-icon ${account.type||'other'}`;const iconMap={cash:'banknote',bank:'landmark',card:'debt',mobile_wallet:'smartphone',other:'accounts'};if(window.FolioIcons)icon.innerHTML=FolioIcons.svg(iconMap[account.type]||'accounts',17);else icon.textContent=({cash:'◉',bank:'▤',card:'▣',mobile_wallet:'▧',other:'◈'})[account.type]||'◈';
      const copy=document.createElement('div');copy.className='money-account-copy';const title=document.createElement('strong');title.textContent=account.name;const subtitle=document.createElement('small');subtitle.textContent=types[account.type]||'Other';copy.append(title,subtitle);
      if(account.type==='card'&&(Number(account.creditLimit)>0||Number(account.dueDay)>0||Number(account.statementDay)>0)){
        const meta=document.createElement('div');meta.className='money-account-card-meta';
        const limit=Number(account.creditLimit)||0,used=Math.max(0,-balance);
        if(limit>0){
          const pct=Math.min(100,Math.round(used/limit*100));
          const track=document.createElement('div');track.className='progress-track';
          const fill=document.createElement('div');fill.className=`progress-fill${pct>=80?' over':''}`;fill.style.width=`${pct}%`;
          track.append(fill);
          const info=document.createElement('small');info.textContent=`Credit used: ${money(used)} / ${money(limit)} (${pct}%) · Available ${money(Math.max(0,limit-used))}`;
          meta.append(track,info);
        }
        const cycle=[account.statementDay?`Statement day ${account.statementDay}`:'',account.dueDay?`Due day ${account.dueDay}`:''].filter(Boolean).join(' · ');
        if(cycle){const cycleText=document.createElement('small');cycleText.textContent=cycle;meta.append(cycleText);}
        copy.append(meta);
      }
      const amount=document.createElement('strong');amount.className=`money-account-balance${balance<0?' over-budget':''}`;amount.textContent=money(balance);
      const actions=document.createElement('div');actions.className='money-account-actions';const menu=document.createElement('details');menu.className='money-account-menu';const trigger=document.createElement('summary');trigger.className='money-account-menu-trigger';trigger.setAttribute('aria-label',`Actions for ${account.name}`);trigger.title='Account actions';if(window.FolioIcons)trigger.innerHTML=FolioIcons.svg('moreVertical',15);else trigger.textContent='⋮';const choices=document.createElement('div');choices.className='money-account-menu-options';const addAction=(label,handler)=>{const button=document.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',()=>{menu.open=false;handler();});choices.append(button);};if(account.type!=='card'&&accounts.length>1)addAction('Diversify / transfer',()=>openDiversifyDialog(account.id));addAction('Edit',()=>openForm(account));addAction('Reconcile',()=>openReconcile(account));addAction('Delete',()=>{if(!confirm(`Delete ${account.name}? Existing transactions will keep their payment account name in history.`))return;accounts=accounts.filter(item=>item.id!==account.id);save();});menu.append(trigger,choices);actions.append(menu);card.append(icon,copy,amount,actions);host.append(card);
    }
    $('moneyAccountTotal').textContent=money(total);$('moneyAccountCount').textContent=`${accounts.length} ${accounts.length===1?'account':'accounts'}`;$('moneyAccountEmpty').hidden=accounts.length>0;
    renderOverviewAndPayday();
  }
  function updateCapHint(existingAccount=null){
    const hint=$('accountCapHint');if(!hint||!rules)return;
    const {earned}=rules.monthlySummary();
    const otherPositive=accounts.filter(a=>a.id!==existingAccount?.id&&a.type!=='card').reduce((s,a)=>s+Math.max(0,currentBalance(a)),0);
    const available=Math.max(0,earned-otherPositive);
    hint.textContent=earned>0
      ?`Earned this month: ${money(earned)} · Already in other accounts: ${money(otherPositive)} · Available to add: ${money(available)}.`
      :'No income earned this month yet. You can create accounts with 0.00 balance and fund them once salary/income is recorded.';
  }
  function toggleCardFields(){if($('cardDetailsFields'))$('cardDetailsFields').hidden=$('moneyAccountType').value!=='card';}
  function openForm(account=null){$('moneyAccountForm').reset();$('moneyAccountId').value=account?.id||'';$('moneyAccountDialogTitle').textContent=account?'Edit money account':'Add an account';$('moneyAccountName').value=account?.name||'';$('moneyAccountType').value=account?.type||'cash';$('moneyAccountOpeningBalance').value=account?String(currentBalance(account)):'0';if($('moneyAccountCreditLimit'))$('moneyAccountCreditLimit').value=account?.creditLimit||'';if($('moneyAccountStatementDay'))$('moneyAccountStatementDay').value=account?.statementDay||'';if($('moneyAccountDueDay'))$('moneyAccountDueDay').value=account?.dueDay||'';toggleCardFields();updateCapHint(account);$('moneyAccountDialog').showModal();}
  function openReconcile(account){$('reconcileAccountId').value=account.id;$('reconcileAccountName').textContent=account.name;$('reconcileBalance').value=Number(currentBalance(account)).toFixed(2);$('reconcileDialog').showModal();}
  function updateDiversifyBalanceHint(){
    const fromId=$('diversifyFromAccount')?.value,hint=$('diversifyFromBalance');
    if(!hint)return;
    const acc=accounts.find(a=>a.id===fromId);
    hint.textContent=acc?`Available in ${acc.name}: ${money(currentBalance(acc))}`:'';
  }
  function openDiversifyDialog(defaultFromId=''){
    if(accounts.length<2){alert('Create at least two accounts (for example Bank + Cash or Mobile wallet) before diversifying funds.');return;}
    $('diversifyForm').reset();
    const fromSel=$('diversifyFromAccount'),toSel=$('diversifyToAccount');
    const sorted=[...accounts].sort((a,b)=>currentBalance(b)-currentBalance(a));
    fromSel.replaceChildren(...sorted.map(a=>new Option(`${a.name} (${money(currentBalance(a))})`,a.id)));
    if(defaultFromId&&sorted.some(a=>a.id===defaultFromId))fromSel.value=defaultFromId;
    const toChoices=accounts.filter(a=>a.id!==fromSel.value);
    toSel.replaceChildren(...toChoices.map(a=>new Option(`${a.name} · ${types[a.type]||'Account'}`,a.id)));
    updateDiversifyBalanceHint();
    $('diversifyDialog').showModal();
  }
  $('diversifyFromAccount')?.addEventListener('change',()=>{
    const fromId=$('diversifyFromAccount').value,toSel=$('diversifyToAccount'),prev=toSel.value;
    const toChoices=accounts.filter(a=>a.id!==fromId);
    toSel.replaceChildren(...toChoices.map(a=>new Option(`${a.name} · ${types[a.type]||'Account'}`,a.id)));
    if(toChoices.some(a=>a.id===prev))toSel.value=prev;
    updateDiversifyBalanceHint();
  });
  $('diversifyAccountsBtn')?.addEventListener('click',()=>openDiversifyDialog());
  $('paydayDiversifyBtn')?.addEventListener('click',()=>openDiversifyDialog());
  $('closeDiversifyDialog')?.addEventListener('click',()=>$('diversifyDialog').close());
  $('diversifyForm')?.addEventListener('submit',event=>{
    event.preventDefault();
    const fromId=$('diversifyFromAccount').value,toId=$('diversifyToAccount').value,amount=Number($('diversifyAmount').value);
    const fromAcc=accounts.find(a=>a.id===fromId),toAcc=accounts.find(a=>a.id===toId);
    if(!fromAcc||!toAcc||fromAcc.id===toAcc.id){alert('Choose two different accounts to diversify funds.');return;}
    if(!(amount>0)){alert('Enter an amount greater than zero.');return;}
    if(rules){
      const check=rules.validateTransfer(amount,fromId);
      if(!check.ok){alert(check.message);return;}
    }
    const note=$('diversifyNote').value.trim()||'Payday diversification transfer';
    if(!Array.isArray(finance.transactions))finance.transactions=[];
    finance.transactions.unshift({
      id:crypto.randomUUID(),
      name:`Diversify · ${fromAcc.name} → ${toAcc.name}`,
      amount,
      type:'transfer',
      category:'Account transfer',
      date:rules?rules.localDateKey():new Date().toISOString().slice(0,10),
      notes:note,
      tags:['Diversification'],
      paymentAccountId:fromAcc.id,
      paymentAccountName:fromAcc.name,
      toPaymentAccountId:toAcc.id,
      toPaymentAccountName:toAcc.name
    });
    localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(finance));
    window.dispatchEvent(new CustomEvent('folio-finance-updated',{detail:finance}));
    $('diversifyDialog').close();
    render();
  });
  $('accountPaydaySelect')?.addEventListener('change',()=>{
    const day=Number($('accountPaydaySelect').value)||0;
    if(rules){
      rules.setSalaryDay(day);
      rules.ensurePaydayDiversifyReminder();
    }
    renderOverviewAndPayday();
  });
  $('moneyAccountType')?.addEventListener('change',toggleCardFields);
  $('todayLabel').textContent=new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});if($('activeAccountName'))$('activeAccountName').textContent=`${FolioAccounts.current().name} account`;
  const applyAccountsTheme=theme=>{document.documentElement.dataset.theme=theme;const dark=theme==='dark';if(window.FolioIcons)FolioIcons.setThemeIcon($('themeIcon'),dark);else $('themeIcon').textContent=dark?'☀':'☾';document.querySelector('meta[name="theme-color"]').content=dark?'#0f1311':'#f6f7f5';};
  applyAccountsTheme(localStorage.getItem('folio-theme')==='dark'?'dark':'light');$('themeToggle').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';localStorage.setItem('folio-theme',next);applyAccountsTheme(next);});
  $('addMoneyAccount').addEventListener('click',()=>openForm());$('emptyAddMoneyAccount').addEventListener('click',()=>openForm());$('closeMoneyAccountDialog').addEventListener('click',()=>$('moneyAccountDialog').close());$('moneyAccountDialog').addEventListener('click',event=>{if(event.target===$('moneyAccountDialog'))$('moneyAccountDialog').close();});
  $('moneyAccountForm').addEventListener('submit',event=>{event.preventDefault();const id=$('moneyAccountId').value||crypto.randomUUID(),old=accounts.find(item=>item.id===id),type=$('moneyAccountType').value,targetBalance=Number($('moneyAccountOpeningBalance').value)||0;if(rules){const check=rules.validateAccountAllocation(id,type,targetBalance,old||null);if(!check.ok){alert(check.message);return;}}const openingBalance=targetBalance-(old?transactionNet(id):0),creditLimit=type==='card'?Math.max(0,Number($('moneyAccountCreditLimit')?.value)||0):0,statementDay=type==='card'?(Number($('moneyAccountStatementDay')?.value)||0):0,dueDay=type==='card'?(Number($('moneyAccountDueDay')?.value)||0):0,account={id,name:$('moneyAccountName').value.trim(),type,openingBalance,...(creditLimit>0?{creditLimit}:{}),...(statementDay>=1&&statementDay<=31?{statementDay}:{}),...(dueDay>=1&&dueDay<=31?{dueDay}:{}),createdAt:old?.createdAt||new Date().toISOString()};accounts=old?accounts.map(item=>item.id===id?account:item):[account,...accounts];save();$('moneyAccountDialog').close();});
  window.addEventListener('folio-preferences-updated',render);
  window.addEventListener('folio-plan-settings-changed',()=>{populatePaydaySelect();renderOverviewAndPayday();});
  $('reconcileForm').addEventListener('submit',event=>{event.preventDefault();const id=$('reconcileAccountId').value,target=Number($('reconcileBalance').value),account=accounts.find(item=>item.id===id);if(!account||!Number.isFinite(target))return;if(rules){const check=rules.validateAccountAllocation(id,account.type,target,account);if(!check.ok){alert(check.message);return;}}account.openingBalance=target-transactionNet(id);account.reconciledAt=new Date().toISOString();save();$('reconcileDialog').close();});
  $('closeReconcileDialog').addEventListener('click',()=>$('reconcileDialog').close());
  window.addEventListener('folio-finance-updated',event=>{if(event.detail&&typeof event.detail==='object')finance=event.detail;else{try{finance=JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||{};}catch{finance={};}}if(!Array.isArray(finance.transactions))finance.transactions=[];render();});
  window.addEventListener('storage',event=>{if(event.key===key){try{const value=JSON.parse(event.newValue);accounts=Array.isArray(value)?value:[];}catch{accounts=[];}render();}else if(event.key===FolioAccounts.dataKey()){try{finance=JSON.parse(event.newValue)||{};}catch{finance={};}if(!Array.isArray(finance.transactions))finance.transactions=[];render();}});
  window.addEventListener('folio-money-accounts-changed',event=>{if(Array.isArray(event.detail))accounts=event.detail;render();});
  document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();}));
  function setMobileMenu(open){$('sidebar').classList.toggle('open',open);$('mobileBackdrop').hidden=!open;$('mobileMenu').setAttribute('aria-expanded',String(open));}
  $('mobileMenu').addEventListener('click',()=>setMobileMenu(!$('sidebar').classList.contains('open')));
  $('mobileBackdrop').addEventListener('click',()=>setMobileMenu(false));
  document.addEventListener('keydown',event=>{if(event.key==='Escape')setMobileMenu(false);});
  document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link=>link.addEventListener('click',()=>setMobileMenu(false)));
  populatePaydaySelect();
  render();
})();
