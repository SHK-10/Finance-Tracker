const STORE_KEY = 'folio-finance-v1';
const defaults = { transactions: [], budgets: [] };
let state;
try { state = JSON.parse(localStorage.getItem(FolioAccounts.dataKey())) || structuredClone(defaults); } catch { state = structuredClone(defaults); }
if (!Array.isArray(state.transactions)) state.transactions = [];
if (state.transactions.some(tx => tx.demo)) {
  state.transactions = state.transactions.filter(tx => !tx.demo);
  try { localStorage.setItem(FolioAccounts.dataKey(), JSON.stringify(state)); } catch {}
}
const $ = (id) => document.getElementById(id);
const moneyAccountsKey=`${FolioAccounts.dataKey()}-money-accounts`;
function getMoneyAccounts(){try{const value=JSON.parse(localStorage.getItem(moneyAccountsKey));return Array.isArray(value)?value:[];}catch{return [];}}
function refreshPaymentAccountOptions(selected='',selectedTo=''){
  const accounts=getMoneyAccounts();
  const build=(select,value)=>{if(!select)return;select.replaceChildren(new Option(accounts.length?'Choose an account':'Add a money account first',''),...accounts.map(account=>new Option(`${account.name} · ${({cash:'Cash',bank:'Bank',card:'Card',mobile_wallet:'Wallet',other:'Other'})[account.type]||'Account'}`,account.id)));if(value&&accounts.some(account=>account.id===value))select.value=value;};
  build($('txPaymentAccount'),selected);
  build($('txToPaymentAccount'),selectedTo);
  updatePaymentAccountRequirement();
}
function updatePaymentAccountRequirement(){
  const type=$('txType').value,income=type==='income',transfer=type==='transfer';
  $('txPaymentAccount').required=!income;
  if($('txToPaymentAccountField'))$('txToPaymentAccountField').hidden=!transfer;
  if($('txToPaymentAccount'))$('txToPaymentAccount').required=transfer;
  if($('txPaymentAccountLabel'))$('txPaymentAccountLabel').textContent=transfer?'From account':'Paid from / deposited to';
  $('txPaymentAccountHint').textContent=transfer?'Choose the source account sending this transfer.':income?'Choose an account if you want to track where this income is deposited.':'Choose the cash, bank, card, or wallet used to pay.';
}
const THEME_KEY = 'folio-theme';
function applyTheme(theme){
  document.documentElement.dataset.theme = theme;
  const dark = theme === 'dark';
  if(window.FolioIcons) FolioIcons.setThemeIcon($('themeIcon'), dark);
  else $('themeIcon').textContent = dark ? '☀' : '☾';
  $('themeToggle').setAttribute('aria-label', dark ? 'Turn on light mode' : 'Turn on dark mode');
  $('themeToggle').title = dark ? 'Turn on light mode' : 'Turn on dark mode';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0f1311' : '#f6f7f5';
}
const money = (value) => window.FolioFormat ? FolioFormat.money(value) : `Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)}`;
const today = new Date();
const dateKey = (date) => { const d = new Date(date); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const monthMatch = (date, offset=0) => { const d = new Date(`${date}T12:00:00`); const target = new Date(today.getFullYear(),today.getMonth()+offset,1); return d.getMonth()===target.getMonth() && d.getFullYear()===target.getFullYear(); };
function save(){ localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(state)); render(); }
function emoji(category,type='expense'){
  if(window.FolioIcons)return FolioIcons.category(category,type,15);
  if(type==='transfer')return '⇄';
  return ({'Food & dining':'◒','Shopping':'◇','Transport':'↗','Housing':'⌂','Entertainment':'♫','Health':'✚','Salary':'↙','Transfer':'⇄','Other':'◈'})[category] || '◈';
}
function renderBalanceSparkline(openingBalances){
  const path=document.querySelector('.balance-spark path');
  if(!path)return;
  const sorted=[...state.transactions].filter(t=>t.date&&t.type!=='transfer').sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  let points=[];
  if(sorted.length>=2){
    let running=openingBalances;
    points.push(running);
    for(const tx of sorted){
      running+=(tx.type==='income'?1:-1)*(Number(tx.amount)||0);
      points.push(running);
    }
    if(points.length>14)points=points.slice(-14);
  }
  if(points.length<2){
    path.setAttribute('d','M0 34 C40 34 80 34 120 34 S200 34 240 34');
    return;
  }
  const min=Math.min(...points),max=Math.max(...points),span=Math.max(1,max-min);
  const coords=points.map((v,i)=>{
    const x=(i/(points.length-1))*240;
    const y=46-((v-min)/span)*38;
    return [Number(x.toFixed(1)),Number(y.toFixed(1))];
  });
  let d=`M${coords[0][0]} ${coords[0][1]}`;
  for(let i=1;i<coords.length;i++){
    const [x0,y0]=coords[i-1],[x1,y1]=coords[i],cx=((x0+x1)/2).toFixed(1);
    d+=` C${cx} ${y0} ${cx} ${y1} ${x1} ${y1}`;
  }
  path.setAttribute('d',d);
}
function renderSummary(){
  const openingBalances=getMoneyAccounts().reduce((s,a)=>s+(Number(a.openingBalance)||0),0);
  const income=state.transactions.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const expenses=state.transactions.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const thisMonth=state.transactions.filter(t=>monthMatch(t.date));
  const monthIncome=thisMonth.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const monthSpend=thisMonth.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  $('totalBalance').textContent=money(openingBalances+income-expenses); $('monthlyIncome').textContent=money(monthIncome); $('monthlySpend').textContent=money(monthSpend);
  $('savingsRate').textContent=monthIncome?Math.max(0,Math.round((monthIncome-monthSpend)/monthIncome*100)):0;
  $('balanceTrend').textContent=(state.transactions.length||getMoneyAccounts().length)?'Your tracked balance':'Add your first transaction';
  renderBalanceSparkline(openingBalances);
}
function renderTransactions(){
  const tbody=$('transactionRows'); tbody.innerHTML=''; const list=[...state.transactions].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
  $('emptyState').classList.toggle('show',!list.length); tbody.style.display=list.length?'':'none';
  $('clearDemoData').hidden=!state.transactions.some(tx=>tx.demo);
  for(const tx of list){const tr=document.createElement('tr'); const date=window.FolioCalendar?FolioCalendar.formatDate(tx.date,'long'):new Date(`${tx.date}T12:00:00`).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}); const sign=tx.type==='income'?'+':tx.type==='transfer'?'⇄ ':'−'; const route=tx.type==='transfer'&&tx.paymentAccountName&&tx.toPaymentAccountName?` <small class="muted">(${escapeHtml(tx.paymentAccountName)} → ${escapeHtml(tx.toPaymentAccountName)})</small>`:''; tr.innerHTML=`<td><div class="transaction-info"><span class="tx-icon ${tx.type}">${emoji(tx.category,tx.type)}</span>${escapeHtml(tx.name)}${route}${tx.demo?'<span class="demo-badge">DEMO</span>':''}</div></td><td><span class="category-chip">${escapeHtml(tx.category)}</span></td><td>${date}</td><td class="tx-amount ${tx.type==='income'?'income':''}">${sign}${money(tx.amount)}</td>`; tbody.appendChild(tr); }
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderBudgets(){
  const host=$('budgetList'); host.innerHTML=''; if(!state.budgets.length){host.innerHTML='<div class="budget-empty">No budgets yet. Add one to start tracking.</div>';return;}
  for(const b of state.budgets){const spent=state.transactions.filter(t=>t.type==='expense'&&t.category===b.category&&monthMatch(t.date)).reduce((s,t)=>s+t.amount,0);const pct=Math.min(100,b.limit?spent/b.limit*100:0);const row=document.createElement('div');row.className='budget-item';row.innerHTML=`<div class="budget-head"><div class="budget-name"><span class="budget-emoji">${emoji(b.category)}</span>${escapeHtml(b.category)}</div><span class="budget-values"><strong>${money(spent)}</strong> / ${money(b.limit)}</span></div><div class="progress-track"><div class="progress-fill ${spent>b.limit?'over':''}" style="width:${pct}%"></div></div>`;host.appendChild(row);}
}
function renderSmartInsights(){
  const host=$('smartInsights');if(!host)return;host.replaceChildren();
  const period=(offset)=>{const start=new Date(today.getFullYear(),today.getMonth()+offset,1),days=new Date(start.getFullYear(),start.getMonth()+1,0).getDate(),through=Math.min(today.getDate(),days);return {start,end:new Date(start.getFullYear(),start.getMonth(),through+1)};};
  const inPeriod=range=>state.transactions.filter(tx=>{const date=new Date(`${tx.date}T12:00:00`);return !Number.isNaN(date.getTime())&&date>=range.start&&date<range.end;});
  const current=inPeriod(period(0)),previous=inPeriod(period(-1)),currentExpenses=current.filter(tx=>tx.type==='expense'),previousExpenses=previous.filter(tx=>tx.type==='expense');
  const insights=[];
  const spendByCategory=list=>{const totals=new Map();for(const tx of list){const category=tx.category||'Other';totals.set(category,(totals.get(category)||0)+(Number(tx.amount)||0));}return totals;};
  const currentByCategory=spendByCategory(currentExpenses),previousByCategory=spendByCategory(previousExpenses);
  const foodCategory=[...new Set([...currentByCategory.keys(),...previousByCategory.keys()])].find(category=>/food|dining/i.test(category));
  if(foodCategory){
    const currentFood=currentByCategory.get(foodCategory)||0,previousFood=previousByCategory.get(foodCategory)||0;
    if(previousFood>0){const percent=Math.round(Math.abs((currentFood-previousFood)/previousFood)*100);insights.push({icon:currentFood>previousFood?'↑':currentFood<previousFood?'↓':'→',title:currentFood>previousFood?`You spent ${percent}% more on ${foodCategory} this month`:currentFood<previousFood?`You spent ${percent}% less on ${foodCategory} this month`:`Your ${foodCategory.toLowerCase()} spending is unchanged`,detail:`${money(currentFood)} so far, compared with ${money(previousFood)} for the same dates last month.`,tone:currentFood>previousFood?'watch':'good'});}
    else if(currentFood>0)insights.push({icon:'✳',title:`${foodCategory} spending is showing up this month`,detail:`You’ve recorded ${money(currentFood)} so far. There was no ${foodCategory.toLowerCase()} spending in the comparison period.`,tone:'neutral'});
  }
  const top=[...currentByCategory].sort((a,b)=>b[1]-a[1])[0];
  if(top)insights.push({icon:'◆',title:`${top[0]} is your biggest spending category`,detail:`You’ve spent ${money(top[1])} on it this month.`,tone:'neutral'});
  if(current.length&&previous.length){
    const net=list=>list.reduce((sum,tx)=>sum+(tx.type==='income'?1:tx.type==='expense'?-1:0)*(Number(tx.amount)||0),0),currentNet=net(current),previousNet=net(previous),difference=currentNet-previousNet;
    if(difference>0&&currentNet>0)insights.push({icon:'↗',title:`You saved ${money(difference)} more than last month`,detail:`Net savings are ${money(currentNet)} so far, compared with ${money(previousNet)} for the same dates last month.`,tone:'good'});
    else if(difference>0)insights.push({icon:'↗',title:'Your net cash flow improved this month',detail:`It is up by ${money(difference)} compared with the same dates last month.`,tone:'good'});
    else if(difference<0)insights.push({icon:'↘',title:'Your net savings are lower this month',detail:`Net savings changed by −${money(Math.abs(difference))} compared with the same dates last month.`,tone:'watch'});
  }
  if(!insights.length){const empty=document.createElement('p');empty.className='smart-insights-empty';empty.textContent=currentExpenses.length?'Add more transaction history to unlock month-to-month insights.':'No spending recorded yet this month. Add transactions to see your money patterns.';host.append(empty);return;}
  for(const insight of insights){const item=document.createElement('article');item.className=`smart-insight ${insight.tone}`;const icon=document.createElement('span');icon.className='smart-insight-icon';const iconName=insight.tone==='good'?'trendingUp':insight.tone==='watch'?'trendingDown':'tag';if(window.FolioIcons)icon.innerHTML=FolioIcons.svg(iconName,15);else icon.textContent=insight.icon;icon.setAttribute('aria-hidden','true');const copy=document.createElement('div');copy.className='smart-insight-copy';const title=document.createElement('strong');title.textContent=insight.title;const detail=document.createElement('span');detail.textContent=insight.detail;copy.append(title,detail);item.append(icon,copy);host.append(item);}
}
function renderNetWorthPreview(){
  const totals=FolioNetWorth.summarize(FolioNetWorth.read());
  $('overviewNetWorth').textContent=money(totals.netWorth);$('overviewAssets').textContent=money(totals.assets);$('overviewLoans').textContent=money(totals.loans);
  $('overviewNetWorth').classList.toggle('negative-value',totals.netWorth<0);
}
function renderChart(){
  const mode=$('periodSelect').value;
  const startOfDay=date=>new Date(date.getFullYear(),date.getMonth(),date.getDate());
  const addDays=(date,amount)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+amount);
  const todayStart=startOfDay(today);
  let buckets=[];
  let rangeStart=null;
  if(mode==='today'||mode==='yesterday'){
    rangeStart=addDays(todayStart,mode==='today'?0:-1);
    buckets=[{start:rangeStart,end:addDays(rangeStart,1),label:mode==='today'?'Today':'Yesterday',income:0,expense:0}];
  }else if(mode==='week'||mode==='month'){
    const days=mode==='week'?7:todayStart.getDate();
    rangeStart=mode==='week'?addDays(todayStart,1-days):new Date(todayStart.getFullYear(),todayStart.getMonth(),1);
    const bucketCount=mode==='week'?7:Math.min(6,days);
    buckets=Array.from({length:bucketCount},(_,index)=>{
      const offset=Math.floor(index*days/bucketCount),endOffset=Math.floor((index+1)*days/bucketCount);
      const start=addDays(rangeStart,offset),end=addDays(rangeStart,endOffset);
      return {start,end,label:mode==='week'?start.toLocaleDateString('en-US',{weekday:'short'}):(window.FolioCalendar?FolioCalendar.formatDate(start,'short'):start.toLocaleDateString('en-US',{month:'short',day:'numeric'})),income:0,expense:0};
    });
  }else{
    const monthCount=mode==='threeMonths'?3:mode==='sixMonths'?6:mode==='year'?12:0;
    const monthStart=date=>new Date(date.getFullYear(),date.getMonth(),1);
    if(mode==='all'){
      const dates=state.transactions.map(tx=>new Date(`${tx.date}T12:00:00`)).filter(date=>!Number.isNaN(date.getTime()));
      const earliest=dates.length?monthStart(dates.reduce((min,date)=>date<min?date:min)):new Date(today.getFullYear(),today.getMonth()-5,1);
      const totalMonths=(today.getFullYear()-earliest.getFullYear())*12+today.getMonth()-earliest.getMonth()+1;
      const count=Math.min(12,Math.max(1,totalMonths));
      rangeStart=new Date(today.getFullYear(),today.getMonth()-count+1,1);
      buckets=Array.from({length:count},(_,index)=>{const start=new Date(rangeStart.getFullYear(),rangeStart.getMonth()+index,1),end=new Date(start.getFullYear(),start.getMonth()+1,1);return {start,end,label:window.FolioCalendar?FolioCalendar.formatDate(start,'monthShort'):start.toLocaleDateString('en-US',{month:'short'}),income:0,expense:0};});
    }else{
      rangeStart=new Date(today.getFullYear(),today.getMonth()-monthCount+1,1);
      buckets=Array.from({length:monthCount},(_,index)=>{const start=new Date(rangeStart.getFullYear(),rangeStart.getMonth()+index,1),end=new Date(start.getFullYear(),start.getMonth()+1,1);return {start,end,label:window.FolioCalendar?FolioCalendar.formatDate(start,'monthShort'):start.toLocaleDateString('en-US',{month:'short'}),income:0,expense:0};});
    }
  }
  const endOfRange=addDays(todayStart,1);
  const selectedTransactions=state.transactions.filter(tx=>{const date=new Date(`${tx.date}T12:00:00`);return mode==='all'||(date>=rangeStart&&date<endOfRange);});
  for(const tx of selectedTransactions){const date=new Date(`${tx.date}T12:00:00`),bucket=buckets.find(item=>date>=item.start&&date<item.end);if(bucket&&Object.hasOwn(bucket,tx.type))bucket[tx.type]+=tx.amount;}
  const max=Math.max(100,...buckets.flatMap(bucket=>[bucket.income,bucket.expense]));
  $('barChart').innerHTML='';$('chartLabels').innerHTML='';$('chartYAxis').innerHTML='';
  for(let tick=4;tick>=0;tick--){const value=max*tick/4,label=document.createElement('span');label.textContent=window.FolioFormat?FolioFormat.shortMoney(value):`Nrs ${value>=1000?`${(value/1000).toFixed(value%1000?1:0)}k`:Math.round(value)}`;$('chartYAxis').appendChild(label);}
  for(const bucket of buckets){const group=document.createElement('div');group.className='bar-group';group.innerHTML=`<div class="bar expense-bar" style="height:${Math.max(bucket.expense?2:0,bucket.expense/max*92)}%" title="Expenses ${money(bucket.expense)}"></div><div class="bar income-bar" style="height:${Math.max(bucket.income?2:0,bucket.income/max*92)}%" title="Income ${money(bucket.income)}"></div>`;$('barChart').appendChild(group);const label=document.createElement('span');label.textContent=bucket.label;$('chartLabels').appendChild(label);}
  $('chartTotal').textContent=money(selectedTransactions.filter(tx=>tx.type==='expense').reduce((sum,tx)=>sum+tx.amount,0));
}
function render(){renderSummary();renderTransactions();renderBudgets();renderChart();renderBudgetAlerts($('budgetAlerts'),state);renderSmartInsights();renderNetWorthPreview();}
function toast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2400);}
function openDialog(dialog){dialog.showModal();}
$('todayLabel').textContent=today.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
$('txDate').value=dateKey(today);
applyTheme(localStorage.getItem(THEME_KEY)==='dark'?'dark':'light');
$('themeToggle').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';localStorage.setItem(THEME_KEY,next);applyTheme(next);});
$('addTransaction').addEventListener('click',()=>openTransactionDialog('expense'));
$('addIncome').addEventListener('click',()=>openTransactionDialog('income'));
$('txType').addEventListener('change',e=>setTransactionCategories(e.target.value));
function setTransactionCategories(type){
  const category=$('txCategory'), current=category.value;
  const base=type==='transfer'?['Account transfer','Credit card payment','Wallet top-up','Savings transfer','Other']:type==='income'?['Salary','Freelance','Business','Investment','Gift','Other']:['Housing','Utilities','Internet','Food & dining','Transport','Entertainment','Health','Shopping','Subscription','Other'];
  const custom=(Array.isArray(state.categories)?state.categories:[]).filter(value=>!base.includes(value));
  const past=state.transactions.filter(tx=>tx.type===type).map(tx=>tx.category).filter(Boolean);
  const choices=[...new Set([...base,...custom,...past])];
  category.replaceChildren(...choices.map(value=>{const option=document.createElement('option');option.value=value;option.textContent=value;return option;}));
  category.value=choices.includes(current)?current:choices[0];
}
function openTransactionDialog(type){
  $('txType').value=type;setTransactionCategories(type);
  refreshPaymentAccountOptions();
  updatePaymentAccountRequirement();
  $('transactionDialogTitle').textContent=type==='income'?'Add income':'Add transaction';
  $('transactionSubmit').firstChild.textContent=type==='income'?'Save income ':'Save transaction ';
  openDialog($('transactionDialog'));
}
$('emptyAdd').addEventListener('click',()=>openTransactionDialog('expense'));
$('txType').addEventListener('change',updatePaymentAccountRequirement);
function populateBudgetDialogCategories(){
  const select=$('budgetCategory'),current=select.value;
  const base=['Food & dining','Shopping','Transport','Housing','Entertainment','Health','Other'];
  const custom=(Array.isArray(state.categories)?state.categories:[]).filter(c=>!base.includes(c));
  const choices=[...new Set([...base,...custom])];
  select.replaceChildren(...choices.map(value=>new Option(value,value)));
  if(choices.includes(current))select.value=current;
}
$('addBudget').addEventListener('click',()=>{populateBudgetDialogCategories();openDialog($('budgetDialog'));});
document.querySelectorAll('[data-close]').forEach(btn=>btn.addEventListener('click',()=>btn.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d)d.close();}));
$('transactionForm').addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.currentTarget),type=data.get('type'),txAmount=Number(data.get('amount')),txDateVal=String(data.get('date')||''),paymentAccountId=String(data.get('paymentAccountId')||''),toPaymentAccountId=String(data.get('toPaymentAccountId')||''),accounts=getMoneyAccounts(),paymentAccount=accounts.find(account=>account.id===paymentAccountId),toAccount=accounts.find(account=>account.id===toPaymentAccountId);if(type==='expense'&&!paymentAccount){toast('Add a money account before recording an expense');return;}if(type==='transfer'){if(!paymentAccount||!toAccount){toast('Choose both source and destination accounts');return;}if(paymentAccount.id===toAccount.id){toast('Source and destination accounts must be different');return;}}if(window.FolioAccountRules){if(type==='expense'){const check=FolioAccountRules.validateExpense(txAmount,txDateVal,paymentAccountId||null);if(!check.ok){toast(check.message);return;}}else if(type==='transfer'){const check=FolioAccountRules.validateTransfer(txAmount,paymentAccountId);if(!check.ok){toast(check.message);return;}}}const tags=[...new Set(String(data.get('tags')||'').split(',').map(tag=>tag.trim()).filter(Boolean))];state.transactions.unshift({id:crypto.randomUUID(),name:data.get('name').trim(),amount:txAmount,type,category:data.get('category'),date:txDateVal,notes:String(data.get('notes')||'').trim(),tags,...(paymentAccount?{paymentAccountId,paymentAccountName:paymentAccount.name}:{}),...(type==='transfer'&&toAccount?{toPaymentAccountId,toPaymentAccountName:toAccount.name}:{})});save();if(type==='income')window.FolioAccountRules?.ensurePaydayDiversifyReminder?.();e.currentTarget.reset();$('txDate').value=dateKey(today);$('transactionDialog').close();toast(type==='income'?'Income added':type==='transfer'?'Transfer recorded':'Transaction added');});
$('budgetForm').addEventListener('submit',e=>{e.preventDefault();const category=$('budgetCategory').value,limit=Number($('budgetLimit').value);const existing=state.budgets.find(b=>b.category===category);if(existing)existing.limit=limit;else state.budgets.push({category,limit});save();e.currentTarget.reset();$('budgetDialog').close();toast('Budget saved');});
$('periodSelect').addEventListener('change',renderChart);
$('clearDemoData').addEventListener('click',()=>{if(confirm('Remove the demo transactions from this account?')){state.transactions=state.transactions.filter(tx=>!tx.demo);save();toast('Demo transactions removed');}});
window.addEventListener('folio-money-accounts-changed',()=>{refreshPaymentAccountOptions($('txPaymentAccount').value,$('txToPaymentAccount')?.value);renderSummary();renderNetWorthPreview();});
window.addEventListener('storage',event=>{if(event.key===moneyAccountsKey){refreshPaymentAccountOptions($('txPaymentAccount').value,$('txToPaymentAccount')?.value);renderSummary();renderNetWorthPreview();}});
function setMobileMenu(open){$('sidebar').classList.toggle('open',open);$('mobileBackdrop').hidden=!open;$('mobileMenu').setAttribute('aria-expanded',String(open));}
$('mobileMenu').addEventListener('click',()=>setMobileMenu(!$('sidebar').classList.contains('open')));
$('mobileBackdrop').addEventListener('click',()=>setMobileMenu(false));
document.addEventListener('keydown',event=>{if(event.key==='Escape')setMobileMenu(false);});
document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link=>link.addEventListener('click',()=>{setMobileMenu(false);document.querySelectorAll('.nav-link,.nav-sublink').forEach(n=>n.classList.remove('active'));link.classList.add('active');}));
render();
window.addEventListener('folio-finance-updated',event=>{if(event.detail&&typeof event.detail==='object')state=event.detail;else{try{state=JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||structuredClone(defaults);}catch{state=structuredClone(defaults);}}if(Array.isArray(state.transactions))state.transactions=state.transactions.filter(tx=>!tx.demo);render();});
window.addEventListener('folio-preferences-updated',render);
window.addEventListener('folio-net-worth-updated',renderNetWorthPreview);
window.addEventListener('folio-debts-updated',renderNetWorthPreview);
window.addEventListener('storage',event=>{if(event.key===`${FolioAccounts.dataKey()}-debt-tracker`)renderNetWorthPreview();});
