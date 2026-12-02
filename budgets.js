const $ = id => document.getElementById(id);
const DEFAULT_CATEGORIES=['Food & dining','Shopping','Transport','Housing','Entertainment','Health','Other'];
let budgetState;
let editingBudgetCategory=null;
let suggestionMode='history';
const expandedBudgetCategories=new Set();
function normalizeBudgetState(raw){
  const next=raw&&typeof raw==='object'?raw:{};
  if(!Array.isArray(next.budgets))next.budgets=[];
  if(!Array.isArray(next.transactions))next.transactions=[];
  next.transactions=next.transactions.filter(tx=>tx&&!tx.demo);
  if(!Array.isArray(next.categories)||next.categories.length===0){
    next.categories=[...new Set([...DEFAULT_CATEGORIES,...next.budgets.map(item=>item.category),...next.transactions.map(tx=>tx.category)].filter(Boolean))];
  }
  return next;
}
try{budgetState=normalizeBudgetState(JSON.parse(localStorage.getItem(FolioAccounts.dataKey())));}catch{budgetState=normalizeBudgetState({});}
const money=value=>window.FolioFormat?FolioFormat.money(value):`Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)}`;
const today=new Date();
const startToday=new Date(today.getFullYear(),today.getMonth(),today.getDate());
const endTomorrow=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1);
const categoryIcon={'Food & dining':'◒','Shopping':'◇','Transport':'↗','Housing':'⌂','Entertainment':'♫','Health':'✚','Other':'◈'};
function txDate(value){return new Date(`${value}T12:00:00`);}
function dateKey(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}
function monthStart(date){return new Date(date.getFullYear(),date.getMonth(),1);}
function currentMonthIncome(){const start=monthStart(today),end=new Date(today.getFullYear(),today.getMonth()+1,1);return budgetState.transactions.filter(tx=>tx.type==='income'&&txDate(tx.date)>=start&&txDate(tx.date)<end).reduce((sum,tx)=>sum+(Number(tx.amount)||0),0);}
function allocatedBudget(excludeCategory=null){return budgetState.budgets.filter(item=>item.category!==excludeCategory).reduce((sum,item)=>sum+(Number(item.limit)||0),0);}
function availableIncomeFor(category=null){return Math.max(0,currentMonthIncome()-allocatedBudget(category));}
function rolloverBalance(budget,forMonth=monthStart(today)){if(budget.rolloverMode!=='rollover'||!budget.rolloverStartedAt)return 0;let cursor=new Date(txDate(budget.rolloverStartedAt).getFullYear(),txDate(budget.rolloverStartedAt).getMonth(),1),carry=0,end=monthStart(forMonth);while(cursor<end){const next=new Date(cursor.getFullYear(),cursor.getMonth()+1,1),spent=budgetState.transactions.filter(tx=>tx.type==='expense'&&tx.category===budget.category&&txDate(tx.date)>=cursor&&txDate(tx.date)<next).reduce((sum,tx)=>sum+(Number(tx.amount)||0),0);carry=Math.max(0,(Number(budget.limit)||0)+carry-spent);cursor=next;}return carry;}
window.budgetRolloverBalance=rolloverBalance;
function periodKey(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;}
function goalsKey(){return `${FolioAccounts.dataKey()}-goals`;}
function readGoals(){try{const value=JSON.parse(localStorage.getItem(goalsKey()));return Array.isArray(value)?value:[];}catch{return [];}}
function readRecurring(){try{const value=JSON.parse(localStorage.getItem(`${FolioAccounts.dataKey()}-recurring`));return Array.isArray(value)?value:[];}catch{return [];}}
function readLoans(){try{const value=JSON.parse(localStorage.getItem(`${FolioAccounts.dataKey()}-debt-tracker`));return Array.isArray(value)?value:[];}catch{return [];}}
function monthlyFixedCostsByCategory(){
  const totals=new Map();
  for(const item of readRecurring()){
    if(!item||item.active===false||item.type==='income')continue;
    const amount=Number(item.amount)||0;if(amount<=0)continue;
    const factor=item.frequency==='weekly'?52/12:item.frequency==='yearly'?1/12:1;
    const cat=item.category||'Other';
    totals.set(cat,(totals.get(cat)||0)+amount*factor);
  }
  const emiTotal=readLoans().filter(loan=>Number(loan.currentBalance)>0&&Number(loan.monthlyPayment)>0).reduce((sum,loan)=>sum+(Number(loan.monthlyPayment)||0),0);
  if(emiTotal>0)totals.set('Loan repayment',(totals.get('Loan repayment')||0)+emiTotal);
  return totals;
}
function updateFixedCostsHint(){
  const hint=$('budgetFixedCostsHint');if(!hint)return;
  const select=$('budgetCategory');
  const category=select.value==='__new_custom__'?$('customBudgetCategory').value.trim():select.value;
  const fixed=monthlyFixedCostsByCategory().get(category)||0;
  if(fixed>0){hint.textContent=`Upcoming recurring bills & loan EMIs in ${category}: ${money(fixed)}/month.`;hint.hidden=false;}
  else{hint.hidden=true;hint.textContent='';}
}
function populateSavingsGoals(selected=''){const select=$('sweepGoalId');if(!select)return;select.replaceChildren();for(const goal of readGoals()){const option=new Option(goal.name||'Savings goal',goal.id);select.append(option);}if(selected&&[...select.options].some(option=>option.value===selected))select.value=selected;}
function updateIncomeHint(){const hint=$('budgetIncomeHint'),input=$('budgetLimit');if(!hint||!input)return;const income=currentMonthIncome(),available=availableIncomeFor(editingBudgetCategory);if(income>0)input.max=String(available);else input.removeAttribute('max');hint.textContent=income>0?`Income this month: ${money(income)}. Available to allocate: ${money(available)}.`:'No income recorded this month yet. You can still set budgets; add income to track allocation against it.';}
function getRange(mode){
  if(mode==='today')return {start:startToday,end:endTomorrow,label:'Today'};
  if(mode==='yesterday')return {start:new Date(today.getFullYear(),today.getMonth(),today.getDate()-1),end:startToday,label:'Yesterday'};
  if(mode==='week')return {start:new Date(today.getFullYear(),today.getMonth(),today.getDate()-6),end:endTomorrow,label:'One week'};
  if(mode==='month')return {start:new Date(today.getFullYear(),today.getMonth(),1),end:new Date(today.getFullYear(),today.getMonth()+1,1),label:'This month'};
  if(mode==='threeMonths')return {start:new Date(today.getFullYear(),today.getMonth()-2,1),end:new Date(today.getFullYear(),today.getMonth()+1,1),label:'Three months'};
  if(mode==='sixMonths')return {start:new Date(today.getFullYear(),today.getMonth()-5,1),end:new Date(today.getFullYear(),today.getMonth()+1,1),label:'Six months'};
  if(mode==='year')return {start:new Date(today.getFullYear(),today.getMonth()-11,1),end:new Date(today.getFullYear(),today.getMonth()+1,1),label:'One year'};
  const validDates=budgetState.transactions.map(tx=>txDate(tx.date)).filter(date=>!Number.isNaN(date.getTime()));
  const first=validDates.length?validDates.reduce((min,date)=>date<min?date:min):new Date(today.getFullYear(),today.getMonth(),1);
  return {start:new Date(first.getFullYear(),first.getMonth(),1),end:new Date(today.getFullYear(),today.getMonth()+1,1),label:'All time'};
}
function allowanceFor(limit,start,end){
  let total=0,cursor=new Date(start.getFullYear(),start.getMonth(),1);
  while(cursor<end){
    const next=new Date(cursor.getFullYear(),cursor.getMonth()+1,1);
    const from=Math.max(start.getTime(),cursor.getTime()),to=Math.min(end.getTime(),next.getTime());
    const daysInMonth=(next-cursor)/86400000;
    total+=limit*((to-from)/86400000)/daysInMonth;
    cursor=next;
  }
  return total;
}
function roundBudgetTarget(value){
  if(!(value>0))return 0;
  return value>=50?Math.ceil(value/50)*50:Math.ceil(value);
}
function focusCategoryRow(category){
  const target=[...document.querySelectorAll('.all-budget-row,.unbudgeted-row')].find(el=>el.dataset.category===category);
  if(!target)return;
  if(target.classList.contains('all-budget-row'))expandedBudgetCategories.add(category);
  renderBudgets();
  const updated=[...document.querySelectorAll('.all-budget-row,.unbudgeted-row')].find(el=>el.dataset.category===category);
  if(updated){updated.scrollIntoView({behavior:'smooth',block:'nearest'});updated.classList.add('is-highlighted');setTimeout(()=>updated.classList.remove('is-highlighted'),1400);}
}
function renderSpendingPie(rangeTx,totalSpent){
  const colors=['#557861','#806fd1','#d18b5b','#4d93a4','#ba6680','#8c9b45','#6797cf','#a675b7','#cbad4e','#4c9b78'];
  const categories=new Map();
  for(const tx of rangeTx)categories.set(tx.category,(categories.get(tx.category)||0)+(Number(tx.amount)||0));
  const entries=[...categories].sort((a,b)=>b[1]-a[1]);
  const section=$('budgetChartSection'),chart=$('budgetPieChart'),legend=$('budgetChartLegend');
  $('budgetPieTotal').textContent=money(totalSpent);legend.replaceChildren();
  section?.classList.toggle('is-empty',totalSpent<=0);
  if(totalSpent<=0){chart.style.background='conic-gradient(var(--line) 0deg 360deg)';chart.setAttribute('aria-label','No spending recorded for this period');const empty=document.createElement('p');empty.className='budget-chart-empty';empty.textContent='No spending recorded for this period. Expenses logged in Transactions will break down here automatically.';legend.append(empty);return;}
  let angle=0;
  const slices=entries.map(([category,amount],index)=>{const start=angle;angle+=amount/totalSpent*360;return {category,amount,index,start,end:angle};});
  chart.style.background=`conic-gradient(${slices.map(slice=>`${colors[slice.index%colors.length]} ${slice.start}deg ${slice.end}deg`).join(',')})`;
  chart.setAttribute('aria-label',`Spending breakdown by ${entries.length} categories, total ${money(totalSpent)}`);
  for(const slice of slices){
    const item=document.createElement('button');item.type='button';item.className='budget-legend-item';
    item.title=`Inspect ${slice.category} spending`;
    item.addEventListener('click',()=>focusCategoryRow(slice.category));
    const swatch=document.createElement('span');swatch.className='budget-legend-swatch';swatch.style.backgroundColor=colors[slice.index%colors.length];swatch.setAttribute('aria-hidden','true');
    const name=document.createElement('span');name.className='budget-legend-name';name.textContent=slice.category;
    const value=document.createElement('strong');value.className='budget-legend-value';value.textContent=`${money(slice.amount)} · ${Math.round(slice.amount/totalSpent*100)}%`;
    item.append(swatch,name,value);legend.append(item);
  }
}
function renderIncomeAllocationBar(){
  const incomeHint=$('budgetIncomeSummary'),pctEl=$('budgetIncomePct'),fill=$('budgetIncomeFill');
  if(!incomeHint||!pctEl||!fill)return;
  const income=currentMonthIncome(),allocated=allocatedBudget(),available=Math.max(0,income-allocated);
  if(income>0){
    const pct=Math.round(allocated/income*100);
    incomeHint.textContent=`This month’s income: ${money(income)} · Allocated: ${money(allocated)} · Unallocated: ${money(available)}`;
    incomeHint.classList.toggle('over-budget',allocated>income);
    pctEl.textContent=`${pct}% budgeted`;
    pctEl.classList.toggle('over-budget',allocated>income);
    fill.style.width=`${Math.min(100,Math.max(0,allocated/income*100)).toFixed(1)}%`;
    fill.classList.toggle('over',allocated>income);
  }else{
    incomeHint.textContent=`No income recorded this month yet · Allocated: ${money(allocated)}`;
    incomeHint.classList.remove('over-budget');
    pctEl.textContent='Add income in Transactions';
    pctEl.classList.remove('over-budget');
    fill.style.width='0%';
    fill.classList.remove('over');
  }
}
function renderDailyPaceStat(mode,range,totalAllowed,totalSpent){
  const label=$('dailyPaceLabel'),val=$('periodDailyPace'),caption=$('dailyPaceCaption');
  if(!label||!val||!caption)return;
  val.classList.remove('over-budget');
  if(mode==='month'){
    const daysInMonth=new Date(today.getFullYear(),today.getMonth()+1,0).getDate();
    const dayOfMonth=today.getDate();
    const daysLeft=Math.max(1,daysInMonth-dayOfMonth+1);
    const elapsedPct=Math.round(dayOfMonth/daysInMonth*100);
    label.textContent='SAFE TO SPEND / DAY';
    if(totalAllowed<=0){
      val.textContent=money(0);
      caption.textContent=`Day ${dayOfMonth} of ${daysInMonth} (${elapsedPct}% elapsed) · Set budgets to track`;
      return;
    }
    const remaining=totalAllowed-totalSpent;
    if(remaining<=0){
      val.textContent=money(0);
      val.classList.add('over-budget');
      caption.textContent=`Limit reached · ${daysLeft} ${daysLeft===1?'day':'days'} left this month`;
      return;
    }
    val.textContent=money(remaining/daysLeft);
    caption.textContent=`${daysLeft} ${daysLeft===1?'day':'days'} left · Day ${dayOfMonth}/${daysInMonth} (${elapsedPct}% elapsed)`;
    return;
  }
  const periodDays=Math.max(1,Math.round((range.end-range.start)/86400000));
  label.textContent='AVG SPENT / DAY';
  val.textContent=money(totalSpent/periodDays);
  caption.textContent=`Across ${periodDays} ${periodDays===1?'day':'days'} (${range.label.toLowerCase()})`;
}
function sortBudgetMetrics(metrics,sortBy){
  const list=[...metrics];
  if(sortBy==='used')return list.sort((a,b)=>(b.ratio-a.ratio)||(b.spent-a.spent));
  if(sortBy==='over')return list.sort((a,b)=>(a.remaining-b.remaining)||(b.ratio-a.ratio));
  if(sortBy==='limit')return list.sort((a,b)=>b.allowed-a.allowed);
  if(sortBy==='name')return list.sort((a,b)=>a.item.category.localeCompare(b.item.category));
  return list;
}
function renderUnbudgetedSection(rangeTx){
  const section=$('unbudgetedSection'),list=$('unbudgetedList'),totalEl=$('unbudgetedTotal');
  if(!section||!list||!totalEl)return;
  const budgeted=new Set(budgetState.budgets.map(b=>b.category));
  const grouped=new Map();
  for(const tx of rangeTx){
    if(tx.source==='budget_sweep'||tx.category==='Savings'||budgeted.has(tx.category))continue;
    const prev=grouped.get(tx.category)||{category:tx.category,spent:0,count:0};
    prev.spent+=Number(tx.amount)||0;
    prev.count+=1;
    grouped.set(tx.category,prev);
  }
  const entries=[...grouped.values()].sort((a,b)=>b.spent-a.spent);
  list.replaceChildren();
  if(!entries.length){section.hidden=true;return;}
  section.hidden=false;
  const unbudgetedSum=entries.reduce((sum,item)=>sum+item.spent,0);
  totalEl.textContent=money(unbudgetedSum);
  for(const entry of entries){
    const row=document.createElement('div');row.className='unbudgeted-row';row.dataset.category=entry.category;
    const left=document.createElement('div');left.className='all-budget-name';
    const icon=document.createElement('span');icon.className='budget-emoji';
    icon.innerHTML=window.FolioIcons?FolioIcons.category(entry.category,'expense',15):(categoryIcon[entry.category]||'◈');
    const copy=document.createElement('span');
    const name=document.createElement('strong');name.textContent=entry.category;
    const meta=document.createElement('small');meta.textContent=`${entry.count} ${entry.count===1?'expense':'expenses'} · ${money(entry.spent)} unbudgeted`;
    copy.append(name,meta);left.append(icon,copy);
    const btn=document.createElement('button');btn.type='button';btn.className='edit-budget';btn.textContent='＋ Set budget';
    btn.addEventListener('click',()=>openBudgetForm({category:entry.category,limit:roundBudgetTarget(entry.spent)}));
    row.append(left,btn);list.append(row);
  }
}
function renderBudgets(){
  const mode=$('periodSelect').value,range=getRange(mode),rangeTx=budgetState.transactions.filter(tx=>{const date=txDate(tx.date);return !tx.demo&&tx.type==='expense'&&date>=range.start&&date<range.end;});
  const totalSpent=rangeTx.reduce((sum,tx)=>sum+(Number(tx.amount)||0),0);
  const totalAllowed=budgetState.budgets.reduce((sum,item)=>sum+allowanceFor(item.limit,range.start,range.end)+(mode==='month'?rolloverBalance(item,range.start):0),0);
  $('rangeDescription').textContent=`Your budget and spending for ${range.label.toLowerCase()}.`;
  $('budgetStatPeriod').textContent=range.label;
  $('periodBudget').textContent=money(totalAllowed);
  $('periodSpent').textContent=money(totalSpent);
  $('periodRemaining').textContent=money(totalAllowed-totalSpent);
  $('periodRemaining').classList.toggle('over-budget',totalSpent>totalAllowed);
  $('remainingCaption').textContent=totalSpent>totalAllowed?'Over budget for this period':'Available for this period';
  renderDailyPaceStat(mode,range,totalAllowed,totalSpent);
  renderIncomeAllocationBar();
  renderSpendingPie(rangeTx,totalSpent);
  $('budgetCount').textContent=`${budgetState.budgets.length} ${budgetState.budgets.length===1?'category':'categories'}`;
  const isEmpty=budgetState.budgets.length===0;
  $('budgetPageEmpty').hidden=!isEmpty;
  if(isEmpty){
    const income=currentMonthIncome();
    const starterBtn=$('emptyStarterBudget'),emptyCopy=$('budgetEmptyCopy');
    if(starterBtn)starterBtn.hidden=!(income>0);
    if(emptyCopy)emptyCopy.textContent=income>0?`Start fast with a 50/30/20 plan from your ${money(income)} monthly income, or add custom category limits.`:'Add a category budget to start tracking your spending plan.';
  }
  const host=$('allBudgetList');host.innerHTML='';
  const monthRange=getRange('month');
  const daysInMonth=new Date(today.getFullYear(),today.getMonth()+1,0).getDate();
  const monthElapsedRatio=today.getDate()/daysInMonth,monthElapsedPct=Math.round(monthElapsedRatio*100);
  const goalNames=new Map(readGoals().map(goal=>[goal.id,goal.name||'Savings goal']));
  const monthSurpluses=budgetState.budgets.map(budget=>{
    const monthSpent=budgetState.transactions.filter(tx=>!tx.demo&&tx.type==='expense'&&tx.category===budget.category&&txDate(tx.date)>=monthRange.start&&txDate(tx.date)<monthRange.end).reduce((sum,tx)=>sum+(Number(tx.amount)||0),0);
    const available=Math.max(0,(Number(budget.limit)||0)+rolloverBalance(budget,monthRange.start)-monthSpent);
    return {category:budget.category,available:Math.min(available,Math.max(0,(Number(budget.limit)||0)-1))};
  });
  const metrics=budgetState.budgets.map(item=>{
    const categoryTx=rangeTx.filter(tx=>tx.category===item.category).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    const spent=categoryTx.reduce((sum,tx)=>sum+(Number(tx.amount)||0),0);
    const carry=mode==='month'?rolloverBalance(item,range.start):0,allowed=allowanceFor(item.limit,range.start,range.end)+carry,remaining=allowed-spent;
    const ratio=allowed>0?spent/allowed:0,pct=Math.round(ratio*100);
    return {item,categoryTx,spent,carry,allowed,remaining,ratio,pct};
  });
  const sorted=sortBudgetMetrics(metrics,$('budgetSort')?.value||'default');
  for(const entry of sorted){
    const {item,categoryTx,spent,carry,allowed,remaining,ratio,pct}=entry;
    const row=document.createElement('article');row.className='all-budget-row';row.dataset.category=item.category;
    const alertThreshold=Math.min(99,Math.max(1,Number(item.alertThreshold)||80));
    const canCover=mode==='month'&&remaining<0&&monthSurpluses.some(s=>s.category!==item.category&&s.available>=1);
    const barState=ratio>=1?'over':(ratio>=alertThreshold/100?'near':'ok');
    let paceLabel='On pace',paceTone='ok';
    if(ratio>=1){paceLabel='Over budget';paceTone='over';}
    else if(ratio>=alertThreshold/100){paceLabel='Near limit';paceTone='near';}
    else if(mode==='month'&&ratio>monthElapsedRatio+0.15&&pct>=25){paceLabel='Spending fast';paceTone='near';}
    const rolloverBadge=item.rolloverMode==='rollover'?'Carries over':(item.rolloverMode==='sweep'&&item.sweepGoalId?`Sweeps → ${goalNames.get(item.sweepGoalId)||'Goal'}`:'');
    const expanded=expandedBudgetCategories.has(item.category);
    row.innerHTML=`<div class="all-budget-main"><div class="all-budget-name"><span class="budget-emoji">${window.FolioIcons?FolioIcons.category(item.category,'expense',15):(categoryIcon[item.category]||'◈')}</span><span><span class="budget-name-line"><strong></strong><span class="budget-pace-pill ${paceTone}">${paceLabel}</span>${rolloverBadge?`<span class="budget-mode-pill">${rolloverBadge}</span>`:''}</span><small>Monthly limit ${money(item.limit)} · Alert at ${alertThreshold}%${carry>0?` · Carryover ${money(carry)}`:''}</small></span></div><div class="all-budget-numbers"><span>Spent<strong>${money(spent)}</strong></span><span>Budget<strong>${money(allowed)}</strong></span><span class="${remaining<0?'over-budget':''}">Remaining<strong>${money(remaining)}</strong></span><span class="budget-used">${pct}% used</span><div class="budget-row-actions"><button class="edit-budget tx-toggle-budget" type="button" aria-expanded="${expanded}">${categoryTx.length} tx ${expanded?'▴':'▾'}</button>${canCover?'<button class="edit-budget cover-budget" type="button">Cover</button>':''}<button class="edit-budget" type="button">Edit</button><button class="edit-budget delete-budget" type="button">Delete</button></div></div></div><div class="budget-progress-wrap"><div class="budget-progress-track"><div class="budget-progress-fill ${barState}" style="width:${Math.min(100,Math.max(0,pct))}%"></div>${mode==='month'?`<span class="budget-pace-tick" style="left:${monthElapsedPct}%" title="Month elapsed: ${monthElapsedPct}%"></span>`:''}</div></div><div class="budget-tx-drawer"${expanded?'':' hidden'}></div>`;
    row.querySelector('.all-budget-name strong').textContent=item.category;
    const modePill=row.querySelector('.budget-mode-pill');
    if(modePill)modePill.textContent=rolloverBadge;
    const drawer=row.querySelector('.budget-tx-drawer');
    if(expanded){
      if(!categoryTx.length){
        const empty=document.createElement('p');empty.className='budget-tx-empty';empty.textContent=`No ${item.category} expenses in this period.`;drawer.append(empty);
      }else{
        for(const tx of categoryTx.slice(0,6)){
          const itemEl=document.createElement('div');itemEl.className='budget-tx-item';
          const left=document.createElement('span');left.className='budget-tx-item-name';
          const txTitle=document.createElement('strong');txTitle.textContent=tx.name||tx.category;
          const txDateEl=document.createElement('small');txDateEl.textContent=tx.date?(window.FolioCalendar?FolioCalendar.formatDate(tx.date,'short'):tx.date):'';
          left.append(txTitle,txDateEl);
          const amt=document.createElement('strong');amt.textContent=money(Number(tx.amount)||0);
          itemEl.append(left,amt);drawer.append(itemEl);
        }
        const foot=document.createElement('div');foot.className='budget-tx-foot';
        foot.innerHTML=`<span>${categoryTx.length>6?`Showing 6 of ${categoryTx.length} expenses`:`${categoryTx.length} ${categoryTx.length===1?'expense':'expenses'} in period`}</span><a class="text-link" href="transactions.html">Open Transactions →</a>`;
        drawer.append(foot);
      }
    }
    row.querySelector('.tx-toggle-budget').addEventListener('click',()=>{
      if(expandedBudgetCategories.has(item.category))expandedBudgetCategories.delete(item.category);
      else expandedBudgetCategories.add(item.category);
      renderBudgets();
    });
    if(canCover)row.querySelector('.cover-budget').addEventListener('click',()=>openCoverDialog(item,Math.abs(remaining)));
    row.querySelector('.edit-budget:not(.cover-budget):not(.delete-budget):not(.tx-toggle-budget)').addEventListener('click',()=>openBudgetForm(item));
    row.querySelector('.delete-budget').addEventListener('click',()=>{
      if(!confirm(`Delete the “${item.category}” budget? Existing transactions will remain in your history.`))return;
      budgetState.budgets=budgetState.budgets.filter(entry=>entry.category!==item.category);
      expandedBudgetCategories.delete(item.category);
      saveBudgets();
    });
    host.appendChild(row);
  }
  renderUnbudgetedSection(rangeTx);
  renderBudgetAlerts($('budgetAlerts'),budgetState);
}
let coverTargetCategory=null;
function coverSourcesFor(targetCategory){
  const monthRange=getRange('month');
  return budgetState.budgets.filter(b=>b.category!==targetCategory).map(budget=>{
    const spent=budgetState.transactions.filter(tx=>tx.type==='expense'&&tx.category===budget.category&&txDate(tx.date)>=monthRange.start&&txDate(tx.date)<monthRange.end).reduce((sum,tx)=>sum+(Number(tx.amount)||0),0);
    const available=Math.min(Math.max(0,(Number(budget.limit)||0)+rolloverBalance(budget,monthRange.start)-spent),Math.max(0,(Number(budget.limit)||0)-1));
    return {category:budget.category,available:Number(available.toFixed(2))};
  }).filter(item=>item.available>=1);
}
function updateCoverAmountLimit(deficit){
  const sourceCategory=$('budgetCoverSource').value;
  const source=coverSourcesFor(coverTargetCategory).find(item=>item.category===sourceCategory);
  const max=source?source.available:0;
  $('budgetCoverAmount').max=String(max);
  $('budgetCoverAmount').value=max>0?String(Number(Math.min(deficit,max).toFixed(2))):'';
}
function openCoverDialog(targetBudget,deficit){
  const sources=coverSourcesFor(targetBudget.category);
  if(!sources.length){alert('No other budgets have available funds to reallocate this month.');return;}
  coverTargetCategory=targetBudget.category;
  $('budgetCoverDescription').textContent=`Reallocate funds from another budget to cover ${money(deficit)} overspending in ${targetBudget.category}.`;
  $('budgetCoverSource').replaceChildren(...sources.map(src=>new Option(`${src.category} (${money(src.available)} available)`,src.category)));
  $('budgetCoverSource').dataset.deficit=String(deficit);
  updateCoverAmountLimit(deficit);
  $('budgetCoverDialog').showModal();
}
function buildHistorySuggestions(){
  const start=new Date(today.getFullYear(),today.getMonth()-3,1),end=new Date(today.getFullYear(),today.getMonth(),1);
  const totals=new Map();
  for(const tx of budgetState.transactions){
    if(tx.demo||tx.type!=='expense'||tx.source==='budget_sweep'||tx.category==='Savings')continue;
    const date=txDate(tx.date);if(Number.isNaN(date.getTime())||date<start||date>=end)continue;
    const cat=tx.category||'Other';totals.set(cat,(totals.get(cat)||0)+(Number(tx.amount)||0));
  }
  const fixed=monthlyFixedCostsByCategory();
  const categories=[...new Set([...totals.keys(),...fixed.keys()])].sort((a,b)=>a.localeCompare(b));
  return categories.map(category=>{
    const avg=(totals.get(category)||0)/3,fixedAmt=fixed.get(category)||0,raw=Math.max(avg,fixedAmt);
    const amount=roundBudgetTarget(raw);
    const existing=budgetState.budgets.find(b=>b.category===category);
    const parts=[];
    if(avg>0)parts.push(`3-mo avg ${money(avg)}`);
    if(fixedAmt>0)parts.push(`Fixed ${money(fixedAmt)}`);
    if(existing)parts.push(`Current ${money(Number(existing.limit))}`);
    return {category,amount,detail:parts.join(' · ')||'Suggested limit'};
  }).filter(item=>item.amount>0);
}
function buildStarterSuggestions(){
  const income=currentMonthIncome();
  if(!(income>0))return [];
  const plan=[
    {category:'Housing',pct:0.30,bucket:'Needs (50%)'},
    {category:'Food & dining',pct:0.15,bucket:'Needs (50%)'},
    {category:'Transport',pct:0.05,bucket:'Needs (50%)'},
    {category:'Shopping',pct:0.15,bucket:'Wants (30%)'},
    {category:'Entertainment',pct:0.10,bucket:'Wants (30%)'},
    {category:'Health',pct:0.05,bucket:'Wants (30%)'}
  ];
  return plan.map(entry=>{
    const amount=Math.max(1,Math.round(income*entry.pct));
    const existing=budgetState.budgets.find(b=>b.category===entry.category);
    const parts=[`${entry.bucket} · ${Math.round(entry.pct*100)}% of income`];
    if(existing)parts.push(`Current ${money(Number(existing.limit))}`);
    return {category:entry.category,amount,detail:parts.join(' · ')};
  });
}
function renderSuggestionRows(mode){
  suggestionMode=mode;
  const income=currentMonthIncome();
  document.querySelectorAll('[data-suggestion-mode]').forEach(btn=>btn.classList.toggle('active',btn.dataset.suggestionMode===mode));
  const eyebrow=$('budgetSuggestionEyebrow'),copy=$('budgetSuggestionCopy'),empty=$('budgetSuggestionEmpty');
  if(mode==='starter'){
    if(eyebrow)eyebrow.textContent='50 / 30 / 20 INCOME FRAMEWORK';
    if(copy)copy.textContent=income>0?`Splits 80% of your ${money(income)} monthly income across Needs (50%) and Wants (30%), reserving 20% (${money(income*0.2)}) for savings and goals.`:'Record this month’s income in Transactions to generate a 50/30/20 starter budget.';
  }else{
    if(eyebrow)eyebrow.textContent='BASED ON YOUR HISTORY';
    if(copy)copy.textContent='Averages from the last three full months, adjusted for upcoming recurring bills and loan payments.';
  }
  const suggestions=mode==='starter'?buildStarterSuggestions():buildHistorySuggestions();
  const list=$('budgetSuggestionList');list.replaceChildren();
  if(empty){
    empty.hidden=suggestions.length>0;
    empty.textContent=mode==='starter'?'Add an income transaction this month to generate a 50/30/20 starter plan.':'No recent expenses or fixed monthly payments found yet. Try the 50 / 30 / 20 starter plan instead.';
  }
  $('applyBudgetSuggestions').disabled=!suggestions.length;
  for(const item of suggestions){
    const row=document.createElement('label');row.className='budget-suggestion-row';
    const check=document.createElement('input');check.type='checkbox';check.checked=true;check.dataset.category=item.category;
    const rowCopy=document.createElement('span');rowCopy.className='budget-suggestion-copy';
    const title=document.createElement('strong');title.textContent=item.category;
    const detail=document.createElement('small');detail.textContent=item.detail;
    rowCopy.append(title,detail);
    const input=document.createElement('input');input.type='number';input.min='1';input.step='1';input.className='input budget-suggestion-amount';input.value=String(item.amount);input.setAttribute('aria-label',`Suggested monthly limit for ${item.category}`);
    row.append(check,rowCopy,input);list.append(row);
  }
}
function openSuggestionsDialog(preferredMode=null){
  const historyList=buildHistorySuggestions();
  const mode=preferredMode||(historyList.length===0&&currentMonthIncome()>0?'starter':'history');
  renderSuggestionRows(mode);
  $('budgetSuggestionDialog').showModal();
}
function saveBudgets(){localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(budgetState));renderBudgets();}
function processBudgetSweeps(){
  const goals=readGoals(),nowMonth=monthStart(today);let goalsChanged=false,financeChanged=false,budgetsChanged=false;
  for(const budget of budgetState.budgets){if(budget.rolloverMode!=='sweep'||!budget.sweepGoalId||!budget.rolloverStartedAt)continue;const goal=goals.find(item=>item.id===budget.sweepGoalId);if(!goal)continue;if(!Array.isArray(budget.sweptMonths))budget.sweptMonths=[];
    let cursor=new Date(txDate(budget.rolloverStartedAt).getFullYear(),txDate(budget.rolloverStartedAt).getMonth(),1);cursor=new Date(cursor.getFullYear(),cursor.getMonth()+1,1);
    while(cursor<nowMonth){const period=periodKey(cursor);if(!budget.sweptMonths.includes(period)){const next=new Date(cursor.getFullYear(),cursor.getMonth()+1,1),spent=budgetState.transactions.filter(tx=>tx.type==='expense'&&tx.category===budget.category&&txDate(tx.date)>=cursor&&txDate(tx.date)<next).reduce((sum,tx)=>sum+(Number(tx.amount)||0),0),leftover=Math.max(0,(Number(budget.limit)||0)-spent),id=`budget-sweep-${encodeURIComponent(budget.category)}-${period}`;
        if(leftover>0&&!budgetState.transactions.some(tx=>tx.id===id)){goal.saved=Number(((Number(goal.saved)||0)+leftover).toFixed(2));if(goal.type==='emergency')goal.configured=true;budgetState.transactions.unshift({id,name:`Unused ${budget.category} budget → ${goal.name}`,amount:leftover,type:'expense',category:'Savings',date:dateKey(new Date(cursor.getFullYear(),cursor.getMonth()+1,0)),notes:`Unused monthly budget moved to ${goal.name}`,tags:['Budget sweep'],source:'budget_sweep',financialGoalId:goal.id,goalActivity:'add'});goalsChanged=true;financeChanged=true;}
        budget.sweptMonths.push(period);budgetsChanged=true;
      }cursor=new Date(cursor.getFullYear(),cursor.getMonth()+1,1);}
  }
  if(goalsChanged){localStorage.setItem(goalsKey(),JSON.stringify(goals));window.dispatchEvent(new CustomEvent('folio-financial-plan-changed',{detail:goals}));}
  if(financeChanged){localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(budgetState));window.dispatchEvent(new CustomEvent('folio-finance-updated',{detail:budgetState}));}
  if(budgetsChanged)localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(budgetState));
}
function toggleCustomBudgetCategory(){
  const custom=$('budgetCategory').value==='__new_custom__';$('customBudgetCategoryField').hidden=!custom;$('customBudgetCategory').required=custom;
}
function populateBudgetCategories(selected=''){
  const select=$('budgetCategory');select.replaceChildren();
  for(const category of budgetState.categories){const option=document.createElement('option');option.value=category;option.textContent=category;select.append(option);}
  const custom=document.createElement('option');custom.value='__new_custom__';custom.textContent='＋ Create new category…';select.append(custom);
  if(selected&&[...select.options].some(option=>option.value===selected))select.value=selected;
}
function openBudgetForm(item=null){
  $('budgetForm').reset();
  const isExisting=!!item&&budgetState.budgets.some(b=>b.category===item.category);
  editingBudgetCategory=isExisting?item.category:null;
  populateBudgetCategories(item?.category||budgetState.categories[0]||'__new_custom__');
  const known=!!item&&budgetState.categories.includes(item.category);
  $('budgetCategory').value=item?(known?item.category:'__new_custom__'):(budgetState.categories[0]||'__new_custom__');
  $('customBudgetCategory').value=item&&!known?item.category:'';
  $('budgetLimit').value=item?.limit??'';$('budgetAlertThreshold').value=item?Math.min(99,Math.max(1,Number(item.alertThreshold)||80)):80;
  toggleCustomBudgetCategory();populateSavingsGoals(item?.sweepGoalId||'');$('budgetRolloverMode').value=item?.rolloverMode||'none';$('sweepGoalField').hidden=$('budgetRolloverMode').value!=='sweep';$('budgetIncomeHint').hidden=false;updateIncomeHint();updateFixedCostsHint();$('budgetDialog').showModal();
}
function renderBudgetCategories(){
  const host=$('budgetCategoryList');host.replaceChildren();
  if(!budgetState.categories.length){const empty=document.createElement('p');empty.className='budget-category-empty';empty.textContent='No categories yet. Add a category to create a budget for it.';host.append(empty);return;}
  for(const category of [...budgetState.categories].sort((a,b)=>a.localeCompare(b))){
    const row=document.createElement('div');row.className='budget-category-row';const name=document.createElement('strong');name.textContent=category;
    const budget=budgetState.budgets.find(item=>item.category===category),detail=document.createElement('span');detail.textContent=budget?'Budget set':'No budget yet';
    const remove=document.createElement('button');remove.type='button';remove.className='budget-category-delete';remove.textContent='Delete';remove.setAttribute('aria-label',`Delete ${category} category`);
    remove.addEventListener('click',()=>{
      const warning=budget?`Delete “${category}” and its budget? Existing transactions will remain in your history.`:`Delete “${category}”? Existing transactions will remain in your history.`;
      if(!confirm(warning))return;
      budgetState.categories=budgetState.categories.filter(item=>item!==category);budgetState.budgets=budgetState.budgets.filter(item=>item.category!==category);saveBudgets();renderBudgetCategories();
    });
    row.append(name,detail,remove);host.append(row);
  }
}
function applyTheme(theme){
  document.documentElement.dataset.theme=theme;const dark=theme==='dark';
  if(window.FolioIcons)FolioIcons.setThemeIcon($('themeIcon'),dark);else $('themeIcon').textContent=dark?'☀':'☾';
  $('themeToggle').setAttribute('aria-label',dark?'Turn on light mode':'Turn on dark mode');$('themeToggle').title=dark?'Turn on light mode':'Turn on dark mode';
  document.querySelector('meta[name="theme-color"]').content=dark?'#0f1311':'#f6f7f5';
}
$('todayLabel').textContent=today.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
if($('activeAccountName'))$('activeAccountName').textContent=`${FolioAccounts.current().name} account`;
applyTheme(localStorage.getItem('folio-theme')==='dark'?'dark':'light');
$('themeToggle').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';localStorage.setItem('folio-theme',next);applyTheme(next);});
$('periodSelect').addEventListener('change',renderBudgets);
$('budgetSort')?.addEventListener('change',renderBudgets);
$('addBudget').addEventListener('click',()=>openBudgetForm());
$('emptyAddBudget').addEventListener('click',()=>openBudgetForm());
$('emptyStarterBudget')?.addEventListener('click',()=>openSuggestionsDialog('starter'));
$('suggestBudgets')?.addEventListener('click',()=>openSuggestionsDialog());
document.querySelectorAll('[data-suggestion-mode]').forEach(btn=>btn.addEventListener('click',()=>renderSuggestionRows(btn.dataset.suggestionMode)));
document.querySelectorAll('[data-budget-suggestion-close]').forEach(button=>button.addEventListener('click',()=>$('budgetSuggestionDialog').close()));
document.querySelectorAll('[data-budget-cover-close]').forEach(button=>button.addEventListener('click',()=>$('budgetCoverDialog').close()));
$('budgetCoverSource')?.addEventListener('change',()=>updateCoverAmountLimit(Number($('budgetCoverSource').dataset.deficit)||0));
$('budgetCoverForm')?.addEventListener('submit',event=>{
  event.preventDefault();
  const source=budgetState.budgets.find(b=>b.category===$('budgetCoverSource').value);
  const target=budgetState.budgets.find(b=>b.category===coverTargetCategory);
  const amount=Number($('budgetCoverAmount').value);
  const maxAllowed=Number($('budgetCoverAmount').max)||0;
  if(!source||!target||!(amount>0)||amount>maxAllowed+0.005){alert('Enter a valid amount within the source budget’s available balance.');return;}
  source.limit=Math.max(1,Number((Number(source.limit)-amount).toFixed(2)));
  target.limit=Number((Number(target.limit)+amount).toFixed(2));
  coverTargetCategory=null;
  saveBudgets();$('budgetCoverDialog').close();
});
$('applyBudgetSuggestions')?.addEventListener('click',()=>{
  const rows=[...$('budgetSuggestionList').querySelectorAll('.budget-suggestion-row')];
  const selected=rows.map(row=>({check:row.querySelector('input[type="checkbox"]'),amount:Number(row.querySelector('.budget-suggestion-amount').value)})).filter(item=>item.check.checked&&item.amount>0);
  if(!selected.length){alert('Select at least one suggested budget to apply.');return;}
  const income=currentMonthIncome();
  if(income>0){
    const selectedMap=new Map(selected.map(item=>[item.check.dataset.category,item.amount]));
    const projected=budgetState.budgets.reduce((sum,b)=>sum+(selectedMap.has(b.category)?0:(Number(b.limit)||0)),0)+selected.reduce((sum,item)=>sum+item.amount,0);
    if(projected>income){alert(`Selected budgets total ${money(projected)}, which exceeds this month’s recorded income (${money(income)}). Lower amounts or uncheck a category.`);return;}
  }
  for(const item of selected){
    const category=item.check.dataset.category;
    if(!budgetState.categories.includes(category))budgetState.categories.push(category);
    const existing=budgetState.budgets.find(b=>b.category===category);
    if(existing)existing.limit=item.amount;
    else budgetState.budgets.push({category,limit:item.amount,alertThreshold:80,rolloverMode:'none',sweepGoalId:null,rolloverStartedAt:null,sweptMonths:[]});
  }
  saveBudgets();$('budgetSuggestionDialog').close();
});
$('budgetCategory').addEventListener('change',toggleCustomBudgetCategory);
$('budgetCategory').addEventListener('change',updateIncomeHint);
$('budgetCategory').addEventListener('change',updateFixedCostsHint);
$('customBudgetCategory').addEventListener('input',updateFixedCostsHint);
$('budgetRolloverMode').addEventListener('change',()=>{$('sweepGoalField').hidden=$('budgetRolloverMode').value!=='sweep';$('sweepGoalId').required=$('budgetRolloverMode').value==='sweep';});
$('manageBudgetCategories').addEventListener('click',()=>{renderBudgetCategories();$('budgetCategoryDialog').showModal();});
$('closeBudgetCategoryDialog').addEventListener('click',()=>$('budgetCategoryDialog').close());
$('budgetCategoryDialog').addEventListener('click',event=>{if(event.target===$('budgetCategoryDialog'))$('budgetCategoryDialog').close();});
$('budgetCategoryForm').addEventListener('submit',event=>{
  event.preventDefault();const name=$('newBudgetCategory').value.trim();if(!name)return;
  if(budgetState.categories.some(category=>category.toLowerCase()===name.toLowerCase())){alert(`The category “${name}” already exists.`);return;}
  budgetState.categories.push(name);saveBudgets();renderBudgetCategories();event.currentTarget.reset();
});
document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();}));
$('budgetForm').addEventListener('submit',event=>{
  event.preventDefault();const creatingCategory=$('budgetCategory').value==='__new_custom__',category=creatingCategory?$('customBudgetCategory').value.trim():$('budgetCategory').value,limit=Number($('budgetLimit').value),alertThreshold=Number($('budgetAlertThreshold').value),rolloverMode=$('budgetRolloverMode').value,sweepGoalId=rolloverMode==='sweep'?$('sweepGoalId').value:null;
  if(!category){$('customBudgetCategory').focus();return;}
  if(!(limit>0)){alert('Enter a budget amount greater than zero.');return;}
  const maxAllowed=availableIncomeFor(editingBudgetCategory);
  if(currentMonthIncome()>0&&limit>maxAllowed){alert(`Your budget allocation cannot exceed this month’s income. You can allocate up to ${money(maxAllowed)} for this category.`);return;}
  if(rolloverMode==='sweep'&&!sweepGoalId){alert('Choose a savings or retirement goal for unused budget.');return;}
  const canonicalCategory=budgetState.categories.find(item=>item.toLowerCase()===category.toLowerCase());
  const finalCategory=canonicalCategory||category;
  const existing=editingBudgetCategory?budgetState.budgets.find(item=>item.category===editingBudgetCategory):budgetState.budgets.find(item=>item.category===finalCategory);
  const duplicate=budgetState.budgets.find(item=>item.category===finalCategory&&item!==existing);
  if(duplicate){alert(`A budget for ${finalCategory} already exists.`);return;}
  if(!canonicalCategory)budgetState.categories.push(category);
  if(existing){if(existing.category!==finalCategory){for(const tx of budgetState.transactions)if(tx.category===editingBudgetCategory)tx.category=finalCategory;budgetState.categories=budgetState.categories.filter(item=>item!==editingBudgetCategory);}const oldMode=existing.rolloverMode,limitChanged=Number(existing.limit)!==limit;existing.category=finalCategory;existing.limit=limit;existing.alertThreshold=alertThreshold;existing.rolloverMode=rolloverMode;existing.sweepGoalId=sweepGoalId;existing.rolloverStartedAt=['sweep','rollover'].includes(rolloverMode)&&oldMode===rolloverMode&&!limitChanged?(existing.rolloverStartedAt||dateKey(today)):['sweep','rollover'].includes(rolloverMode)?dateKey(today):null;existing.sweptMonths=rolloverMode==='sweep'&&oldMode==='sweep'&&!limitChanged&&Array.isArray(existing.sweptMonths)?existing.sweptMonths:[];}else budgetState.budgets.push({category:finalCategory,limit,alertThreshold,rolloverMode,sweepGoalId,rolloverStartedAt:['sweep','rollover'].includes(rolloverMode)?dateKey(today):null,sweptMonths:[]});
  editingBudgetCategory=null;
  saveBudgets();processBudgetSweeps();$('budgetDialog').close();event.currentTarget.reset();
});
function setMobileMenu(open){$('sidebar').classList.toggle('open',open);$('mobileBackdrop').hidden=!open;$('mobileMenu').setAttribute('aria-expanded',String(open));}
$('mobileMenu').addEventListener('click',()=>setMobileMenu(!$('sidebar').classList.contains('open')));
$('mobileBackdrop').addEventListener('click',()=>setMobileMenu(false));
document.addEventListener('keydown',event=>{if(event.key==='Escape')setMobileMenu(false);});
document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link=>link.addEventListener('click',()=>setMobileMenu(false)));
renderBudgets();
processBudgetSweeps();
window.addEventListener('folio-finance-updated',event=>{if(event.detail&&typeof event.detail==='object')budgetState=normalizeBudgetState(event.detail);else{try{budgetState=normalizeBudgetState(JSON.parse(localStorage.getItem(FolioAccounts.dataKey())));}catch{budgetState=normalizeBudgetState({});}}renderBudgets();processBudgetSweeps();updateIncomeHint();});
window.addEventListener('folio-financial-plan-changed',()=>populateSavingsGoals($('sweepGoalId').value));
window.addEventListener('folio-preferences-updated',renderBudgets);
window.addEventListener('storage',event=>{if(event.key===goalsKey()){populateSavingsGoals($('sweepGoalId').value);processBudgetSweeps();}});
