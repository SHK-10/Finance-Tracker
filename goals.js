const $ = id => document.getElementById(id);
const GOALS_KEY = `${FolioAccounts.dataKey()}-goals`;
const PLAN_SETTINGS_KEY = `${GOALS_KEY}-settings`;
const EMERGENCY_DELETED_KEY = `${GOALS_KEY}-emergency-deleted`;
const REMINDERS_KEY = `${FolioAccounts.dataKey()}-reminders`;
const MONEY_ACCOUNTS_KEY = `${FolioAccounts.dataKey()}-money-accounts`;
const DEBT_KEY = `${FolioAccounts.dataKey()}-debt-tracker`;
const money = value => window.FolioFormat ? FolioFormat.money(value) : `Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)}`;
const icons = {emergency:'shield',health:'heart',life:'shield',debt:'debt',retirement:'trendingUp',home:'home',vehicle:'car',travel:'plane',education:'book',business:'briefcase',custom:'goals'};
const labels = {emergency:'Emergency fund',health:'Health insurance',life:'Life insurance',debt:'Debt payoff',retirement:'Retirement / investing',home:'Home',vehicle:'Vehicle',travel:'Travel',education:'Education',business:'Business',custom:'Custom goal'};
const priorityOrder = {high:0,medium:1,low:2};
const priorityLabels = {high:'High priority',medium:'Medium',low:'Low'};
const today = new Date();
let activeFilter = 'all';
let finance = {};
try { finance = JSON.parse(localStorage.getItem(FolioAccounts.dataKey())) || {}; } catch {}
let goals;
try { goals = JSON.parse(localStorage.getItem(GOALS_KEY)); } catch { goals = null; }
if (!Array.isArray(goals)) goals = [{id:'emergency-fund',name:'Emergency fund',type:'emergency',target:0,saved:0,targetMonths:6,createdAt:new Date().toISOString()}];
if(!goals.some(goal=>goal.type==='emergency')&&localStorage.getItem(EMERGENCY_DELETED_KEY)!=='true')goals.unshift({id:'emergency-fund',name:'Emergency fund',type:'emergency',target:0,saved:0,targetMonths:6,createdAt:new Date().toISOString()});

let planSettings={salaryDay:null,emergencyMonths:6,emergencyBasis:'income'};
try{planSettings={...planSettings,...JSON.parse(localStorage.getItem(PLAN_SETTINGS_KEY))};}catch{}
if(![3,6,9,12].includes(Number(planSettings.emergencyMonths)))planSettings.emergencyMonths=6;
if(!['income','expenses','custom'].includes(planSettings.emergencyBasis))planSettings.emergencyBasis='income';

function saveGoals(syncLedger=false){localStorage.setItem(GOALS_KEY,JSON.stringify(goals));if(syncLedger)reconcileGoalTransactions();window.dispatchEvent(new CustomEvent('folio-financial-plan-changed',{detail:goals}));renderGoals();}
function savePlanSettings(){localStorage.setItem(PLAN_SETTINGS_KEY,JSON.stringify(planSettings));}
function moneyAccounts(){try{const value=JSON.parse(localStorage.getItem(MONEY_ACCOUNTS_KEY));return Array.isArray(value)?value:[];}catch{return [];}}
function readLoans(){try{const value=JSON.parse(localStorage.getItem(DEBT_KEY));return Array.isArray(value)?value:[];}catch{return [];}}
function populateContributionAccounts(selected=''){const accounts=moneyAccounts(),select=$('contributionPaymentAccount');select.replaceChildren(new Option(accounts.length?'Choose an account':'Add a money account first',''),...accounts.map(account=>new Option(`${account.name} · ${({cash:'Cash',bank:'Bank',card:'Card',mobile_wallet:'Wallet',other:'Account'})[account.type]||'Account'}`,account.id)));if(selected&&accounts.some(account=>account.id===selected))select.value=selected;}

function recordGoalCashflow(goal,amount,mode,paymentAccount=null){
  let current={};try{current=JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||{};}catch{}
  if(!Array.isArray(current.transactions))current.transactions=[];
  const date=new Date(),dateKey=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`,adding=mode==='add';
  current.transactions.unshift({id:`goal-cashflow-${crypto.randomUUID()}`,name:`${adding?'Contribution to':'Withdrawal from'} ${goal.name}`,amount,type:adding?'expense':'income',category:'Savings',date:dateKey,notes:adding?'Financial goal contribution':'Financial goal withdrawal',tags:['Financial goal'],source:'financial_goal',financialGoalId:goal.id,goalActivity:mode,...(paymentAccount?{paymentAccountId:paymentAccount.id,paymentAccountName:paymentAccount.name}:{})});
  localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(current));finance=current;window.dispatchEvent(new CustomEvent('folio-finance-updated',{detail:current}));
}

function goalTransactionsFor(goal){
  const list=Array.isArray(finance.transactions)?finance.transactions:[];
  return list.filter(tx=>(tx.source==='financial_goal'||tx.source==='budget_sweep')&&tx.financialGoalId===goal.id).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
}

function sweepBudgetsFor(goalId){
  const budgets=Array.isArray(finance.budgets)?finance.budgets:[];
  return budgets.filter(b=>b.rolloverMode==='sweep'&&b.sweepGoalId===goalId).map(b=>b.category);
}

function reconcileGoalTransactions(){
  const current=(()=>{try{return JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||{};}catch{return {};}})();
  const entries=Array.isArray(current.transactions)?current.transactions:[];let changed=false;
  for(const goal of goals){
    const linked=entries.filter(tx=>(tx.source==='financial_goal'&&tx.financialGoalId===goal.id&&['add','withdraw'].includes(tx.goalActivity))||(!tx.financialGoalId&&tx.category==='Savings'&&Array.isArray(tx.tags)&&tx.tags.includes('Financial goal')&&String(tx.name||'').toLowerCase().includes(String(goal.name||'').toLowerCase())));
    for(const tx of linked){if(tx.source!=='financial_goal'||tx.financialGoalId!==goal.id||!['add','withdraw'].includes(tx.goalActivity)){tx.source='financial_goal';tx.financialGoalId=goal.id;if(!['add','withdraw'].includes(tx.goalActivity))tx.goalActivity=/^withdrawal from /i.test(String(tx.name||''))?'withdraw':'add';changed=true;}}
    const recorded=linked.reduce((sum,tx)=>sum+(tx.goalActivity==='add'?1:-1)*(Number(tx.amount)||0),0);
    const difference=Number(((Number(goal.saved)||0)-recorded).toFixed(2));
    if(Math.abs(difference)>0.005){const adding=difference>0,amount=Math.abs(difference),date=new Date(),dateString=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`,activity=adding?'add':'withdraw';entries.unshift({id:`goal-opening-${goal.id}-${crypto.randomUUID()}`,name:`${adding?'Contribution to':'Withdrawal from'} ${goal.name}`,amount,type:adding?'expense':'income',category:'Savings',date:dateString,notes:adding?'Financial goal contribution':'Financial goal withdrawal',tags:['Financial goal'],source:'financial_goal',financialGoalId:goal.id,goalActivity:activity});changed=true;}
  }
  if(changed){current.transactions=entries;localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(current));finance=current;window.dispatchEvent(new CustomEvent('folio-finance-updated',{detail:current}));}
}

let contributionMode='add';
function openContributionDialog(goal,mode='add'){
  contributionMode=mode;$('contributionForm').reset();$('contributionGoalId').value=goal.id;
  const withdrawing=mode==='withdraw';
  $('contributionTitle').textContent=`${withdrawing?'Withdraw from':'Add to'} ${goal.name}`;
  $('contributionAmountLabel').textContent=withdrawing?'Amount to withdraw':'Amount to add';
  $('contributionAmount').max=withdrawing?String(Math.max(0,Number(goal.saved)||0)):'';
  $('contributionSubmit').innerHTML=withdrawing?'Withdraw amount <span>→</span>':'Add savings <span>→</span>';
  populateContributionAccounts(goal.lastPaymentAccountId||'');$('contributionPaymentAccount').required=!withdrawing;$('contributionPaymentHint').textContent=withdrawing?'Choose where to deposit this withdrawal, if you want it tracked.':'Choose the account used to add money to this goal.';
  $('contributionError').hidden=true;$('contributionError').textContent='';
  $('contributionDialog').showModal();
}

function averageMonthlyFor(txType){
  const now=new Date(),firstMonth=new Date(now.getFullYear(),now.getMonth()-5,1),monthly=new Map();
  for(const tx of Array.isArray(finance.transactions)?finance.transactions:[]){
    if(tx.type!==txType||!tx.date||tx.category==='Savings'||tx.source==='budget_sweep'||/^withdrawal from /i.test(String(tx.name||'')))continue;
    const date=new Date(`${tx.date}T12:00:00`);if(Number.isNaN(date.getTime())||date<firstMonth||date>now)continue;
    const key=`${date.getFullYear()}-${date.getMonth()}`;monthly.set(key,(monthly.get(key)||0)+(Number(tx.amount)||0));
  }
  if(!monthly.size)return 0;
  return [...monthly.values()].reduce((sum,value)=>sum+value,0)/monthly.size;
}
function currentMonthlyFor(txType){
  const start=new Date(today.getFullYear(),today.getMonth(),1),end=new Date(today.getFullYear(),today.getMonth()+1,1);
  const amount=(Array.isArray(finance.transactions)?finance.transactions:[]).filter(tx=>tx.type===txType&&tx.category!=='Savings'&&tx.source!=='budget_sweep'&&!/^withdrawal from /i.test(String(tx.name||''))).filter(tx=>{const date=new Date(`${tx.date}T12:00:00`);return !Number.isNaN(date.getTime())&&date>=start&&date<end;}).reduce((sum,tx)=>sum+(Number(tx.amount)||0),0);
  return amount||averageMonthlyFor(txType);
}
const currentMonthlyIncome=()=>currentMonthlyFor('income');
const currentMonthlyExpenses=()=>currentMonthlyFor('expense');

function nextPayday(day,immediateIfToday=false){
  const now=new Date(),candidate=new Date(now.getFullYear(),now.getMonth(),Math.min(day,new Date(now.getFullYear(),now.getMonth()+1,0).getDate()),9,0,0,0);
  if(immediateIfToday&&day===now.getDate())return now;
  if(candidate>now)return candidate;
  return new Date(now.getFullYear(),now.getMonth()+1,Math.min(day,new Date(now.getFullYear(),now.getMonth()+2,0).getDate()),9,0,0,0);
}
function syncPaydayReminder(){
  let reminders=[];try{const saved=JSON.parse(localStorage.getItem(REMINDERS_KEY));if(Array.isArray(saved))reminders=saved;}catch{}
  const id=`financial-plan-emergency-payday-${FolioAccounts.currentId()}`,existing=reminders.find(item=>item.id===id),day=Number(planSettings.salaryDay),emergency=goals.find(goal=>goal.type==='emergency');
  if(!day||!emergency){if(existing){reminders=reminders.filter(item=>item.id!==id);localStorage.setItem(REMINDERS_KEY,JSON.stringify(reminders));window.dispatchEvent(new CustomEvent('folio-reminders-changed',{detail:reminders}));}return;}
  if(existing&&Number(existing.salaryDay)===day)return;
  reminders=reminders.filter(item=>item.id!==id);const due=nextPayday(day,!existing&&day===today.getDate());
  reminders.push({id,title:'Emergency fund salary-day check-in',kind:'custom',goalReminder:'emergency-fund',salaryDay:day,dueAt:due.toISOString(),repeat:'monthly',amount:0,notes:'We will remind you if your emergency fund is below your target coverage.',enabled:true,delivered:false,createdAt:new Date().toISOString()});
  localStorage.setItem(REMINDERS_KEY,JSON.stringify(reminders));window.dispatchEvent(new CustomEvent('folio-reminders-changed',{detail:reminders}));
}

function recentMonthlySavings(){
  const transactions=Array.isArray(finance.transactions)?finance.transactions:[];
  const cutoff=new Date(today.getFullYear(),today.getMonth()-2,1);
  const endOfToday=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1);
  const months=new Map();
  for(const tx of transactions){
    if(!tx.date||!Number.isFinite(Number(tx.amount))||(tx.type!=='income'&&tx.type!=='expense'))continue;
    const date=new Date(`${tx.date}T12:00:00`);
    if(Number.isNaN(date.getTime())||date<cutoff||date>=endOfToday)continue;
    const key=`${date.getFullYear()}-${date.getMonth()}`;
    const bucket=months.get(key)||{income:0,expense:0};
    bucket[tx.type==='income'?'income':'expense']+=Number(tx.amount);
    months.set(key,bucket);
  }
  if(!months.size)return 0;
  return Math.max(0,[...months.values()].reduce((sum,month)=>sum+month.income-month.expense,0)/months.size);
}

function monthsUntil(monthStr){
  if(!monthStr||!/^\d{4}-\d{2}/.test(monthStr))return null;
  const [y,m]=monthStr.split('-').map(Number);
  return Math.max(1,(y-today.getFullYear())*12+(m-(today.getMonth()+1)));
}

function estimatedDate(goal,accountRate){
  const target=Math.max(0,Number(goal.target)||0),saved=Math.max(0,Number(goal.saved)||0);
  if(target<=0)return 'Set a target';
  const remaining=Math.max(0,target-saved);
  if(remaining<=0)return 'Goal reached';
  const monthlyRate=Number(goal.monthlyContribution)>0?Number(goal.monthlyContribution):accountRate;
  if(monthlyRate<=0)return 'Set a monthly plan';
  const months=Math.ceil(remaining/monthlyRate);
  if(months>1200)return 'More than 100 years';
  const date=new Date(today.getFullYear(),today.getMonth()+months,1);
  return `Around ${window.FolioCalendar?FolioCalendar.formatDate(date,'month'):date.toLocaleDateString('en-US',{month:'short',year:'numeric'})}`;
}

function emergencyTargetFromSettings(existingTarget=0){
  const months=Number(planSettings.emergencyMonths)||6;
  const basis=planSettings.emergencyBasis||'income';
  if(basis==='custom')return Math.max(0,Number(existingTarget)||0);
  const base=basis==='expenses'?currentMonthlyExpenses():currentMonthlyIncome();
  return Number((base*months).toFixed(2));
}

function updateEmergencyGoal(){
  let emergency=goals.find(goal=>goal.type==='emergency'),changed=false;
  if(!emergency&&localStorage.getItem(EMERGENCY_DELETED_KEY)==='true')return {emergency:null,baseMonthly:currentMonthlyIncome(),months:Number(planSettings.emergencyMonths)||6};
  if(!emergency){emergency={id:'emergency-fund',name:'Emergency fund',type:'emergency',target:0,saved:0,targetMonths:Number(planSettings.emergencyMonths)||6,createdAt:new Date().toISOString()};goals.unshift(emergency);changed=true;}
  const months=Number(planSettings.emergencyMonths)||6;
  const basis=planSettings.emergencyBasis||'income';
  const baseMonthly=basis==='expenses'?currentMonthlyExpenses():currentMonthlyIncome();
  if(basis!=='custom'){
    const target=Number((baseMonthly*months).toFixed(2));
    if(Number(emergency.targetMonths)!==months){emergency.targetMonths=months;changed=true;}
    if(Math.abs((Number(emergency.target)||0)-target)>0.01){emergency.target=target;changed=true;}
    if(emergency.customTarget){emergency.customTarget=false;changed=true;}
  }else{
    if(!emergency.customTarget){emergency.customTarget=true;changed=true;}
  }
  if((Number(emergency.target)||0)>0&&!emergency.configured){emergency.configured=true;changed=true;}
  if(changed)localStorage.setItem(GOALS_KEY,JSON.stringify(goals));
  return {emergency,baseMonthly,months,basis};
}

function renderEmergencyPlanner(info){
  const panel=$('emergencyPlanPanel');
  if(!panel)return;
  if(!info.emergency){panel.hidden=true;return;}
  panel.hidden=false;
  $('emergencyTargetBasis').value=planSettings.emergencyBasis||'income';
  $('emergencyCoverageMonths').value=String(Number(planSettings.emergencyMonths)||6);
  $('emergencyMonthsWrap').hidden=(planSettings.emergencyBasis==='custom');

  const salarySelect=$('emergencySalaryDay');
  if(salarySelect&&salarySelect.options.length<=1){
    for(let day=1;day<=31;day++){
      const suffix=day%10===1&&day!==11?'st':day%10===2&&day!==12?'nd':day%10===3&&day!==13?'rd':'th';
      salarySelect.append(new Option(`${day}${suffix} of every month`,String(day)));
    }
  }
  if(salarySelect)salarySelect.value=String(Number(planSettings.salaryDay)||0);

  const saved=Number(info.emergency.saved)||0, target=Number(info.emergency.target)||0;
  const badge=$('emergencyStatusBadge');
  badge.className='emergency-fund-status';
  if(target<=0){
    badge.classList.add('neutral');badge.textContent='Needs target';
    $('emergencyBasisSummary').textContent=planSettings.emergencyBasis==='custom'
      ?'Edit your Emergency fund card to enter a custom target amount.'
      :`No recent ${planSettings.emergencyBasis==='expenses'?'expenses':'income'} recorded yet. Record transactions or switch to a custom target.`;
  }else if(saved>=target){
    badge.classList.add('ready');badge.textContent='Funded ✓';
    $('emergencyBasisSummary').textContent=`Covers ${info.months} months of ${planSettings.emergencyBasis==='custom'?'your target':planSettings.emergencyBasis} (${money(target)}).`;
  }else if(saved>=target*0.5){
    badge.classList.add('building');badge.textContent=`${Math.round(saved/target*100)}% funded`;
    $('emergencyBasisSummary').textContent=`${money(target-saved)} more to reach ${info.months} months of ${planSettings.emergencyBasis==='custom'?'your target':planSettings.emergencyBasis}.`;
  }else{
    badge.classList.add('insufficient');badge.textContent=`${Math.round(saved/target*100)}% funded`;
    $('emergencyBasisSummary').textContent=`Targeting ${info.months} months (${money(target)}) based on ${planSettings.emergencyBasis==='custom'?'custom amount':planSettings.emergencyBasis}.`;
  }
}

const suggestedPlans=[
  {type:'emergency',name:'Emergency fund',stage:'Safety first',tier:'safety',priority:'high',detail:'Build a 3–12 month cash buffer before taking on investment goals.'},
  {type:'health',name:'Health insurance',stage:'Safety first',tier:'safety',priority:'high',detail:'Protect your savings from unexpected medical and hospital expenses.'},
  {type:'life',name:'Life insurance',stage:'Safety first',tier:'safety',priority:'high',detail:'Secure term life coverage so your family and dependents stay protected.'},
  {type:'debt',name:'Pay off high-interest debt',stage:'Next step',tier:'growth',priority:'high',detail:'Reduce costly debt and free up future monthly income.'},
  {type:'retirement',name:'Retirement and investing',stage:'Wealth & investing',tier:'growth',priority:'medium',detail:'Grow long-term wealth once your core safety net is in place.'},
  {type:'home',name:'Home or housing',stage:'Long-term goal',tier:'growth',priority:'medium',detail:'Save toward a home purchase or long-term housing stability.'},
  {type:'education',name:'Education and skills',stage:'Growth',tier:'growth',priority:'medium',detail:'Invest in learning, certifications, and career opportunities.'},
  {type:'custom',name:'Custom goal',stage:'Personal milestone',tier:'growth',priority:'medium',detail:'Create your own tailored savings milestone for travel, business, or anything else.'}
];

function renderSuggestions(){
  const host=$('suggestedGoals');host.replaceChildren();
  const activeLoans=readLoans().filter(l=>Number(l.currentBalance)>0);
  const loanTotal=activeLoans.reduce((s,l)=>s+(Number(l.currentBalance)||0),0);

  const available=suggestedPlans.filter(plan=>plan.type==='custom'||!goals.some(goal=>goal.type===plan.type));
  const safetyRemaining=available.some(plan=>plan.tier==='safety');
  const subtitle=$('suggestedGoalsSubtitle');
  if(subtitle){
    subtitle.textContent=safetyRemaining
      ?'Start with core safety (Emergency fund, Health & Life insurance) before investments and custom goals.'
      :'Safety foundation covered — prioritize debt payoff, investments, and custom milestones.';
  }

  const section=$('suggestedGoalsSection');
  if(section)section.hidden=false;

  for(const plan of available){
    const card=document.createElement('article');card.className='suggested-goal-card';
    const top=document.createElement('div');top.className='suggested-goal-top';
    const icon=document.createElement('span');icon.className='suggested-goal-icon';
    if(window.FolioIcons)icon.innerHTML=FolioIcons.svg(icons[plan.type]||'goals',16);else icon.textContent='✳';
    const stage=document.createElement('span');stage.className=`suggested-goal-stage ${plan.tier==='safety'?'safety':''}`;
    stage.textContent=plan.stage;
    top.append(icon,stage);
    const title=document.createElement('strong');title.textContent=plan.name;
    const detail=document.createElement('p');
    if(plan.type==='debt'&&activeLoans.length){
      detail.textContent=`You have ${activeLoans.length} active ${activeLoans.length===1?'loan':'loans'} totaling ${money(loanTotal)}.`;
    }else{
      detail.textContent=plan.detail;
    }
    const button=document.createElement('button');button.type='button';button.className='secondary-btn';button.textContent=plan.type==='custom'?'＋ Add custom goal':'＋ Add goal';
    button.addEventListener('click',()=>{
      if(plan.type==='emergency')localStorage.removeItem(EMERGENCY_DELETED_KEY);
      openGoalEditor(null,plan);
    });
    card.append(top,title,detail,button);host.append(card);
  }
}

function renderGoals(){
  const emergencyInfo=updateEmergencyGoal();
  renderEmergencyPlanner(emergencyInfo);
  renderSuggestions();

  const sectionsHost=$('goalsSections');
  if(sectionsHost)sectionsHost.classList.toggle('empty-first',goals.length===0);

  const rate=recentMonthlySavings();
  const totalSaved=goals.reduce((sum,goal)=>sum+Math.max(0,Number(goal.saved)||0),0);
  const totalTarget=goals.reduce((sum,goal)=>sum+Math.max(0,Number(goal.target)||0),0);
  const plannedMonthly=goals.reduce((sum,goal)=>sum+Math.max(0,Number(goal.monthlyContribution)||0),0);
  const completedGoals=goals.filter(goal=>(Number(goal.target)||0)>0&&(Number(goal.saved)||0)>=(Number(goal.target)||0));
  const inProgressGoals=goals.filter(goal=>(Number(goal.target)||0)<=0||(Number(goal.saved)||0)<(Number(goal.target)||0));

  $('totalSaved').textContent=money(totalSaved);
  $('goalCount').textContent=totalTarget>0
    ?`of ${money(totalTarget)} total · ${Math.min(100,Math.round(totalSaved/totalTarget*100))}% funded`
    :`Across ${goals.length} ${goals.length===1?'goal':'goals'}`;
  if($('totalProgressWrap')&&$('totalProgressFill')){
    $('totalProgressWrap').hidden=totalTarget<=0;
    $('totalProgressFill').style.width=`${totalTarget>0?Math.min(100,totalSaved/totalTarget*100):0}%`;
  }

  $('monthlySavingsRate').textContent=money(rate);
  const allocEl=$('monthlyAllocationSummary');
  if(allocEl){
    if(plannedMonthly>0){
      allocEl.textContent=`Planned across goals: ${money(plannedMonthly)} / mo`;
      allocEl.classList.toggle('over-budget',rate>0&&plannedMonthly>rate);
    }else{
      allocEl.textContent='Based on recent recorded transactions';
      allocEl.classList.remove('over-budget');
    }
  }

  $('activeGoalCount').textContent=String(inProgressGoals.length);
  if($('completedGoalCount'))$('completedGoalCount').textContent=`${completedGoals.length} completed · ${goals.length} total`;

  const visibleGoals=goals
    .filter(goal=>{
      const isDone=(Number(goal.target)||0)>0&&(Number(goal.saved)||0)>=(Number(goal.target)||0);
      if(activeFilter==='active')return !isDone;
      if(activeFilter==='completed')return isDone;
      return true;
    })
    .sort((a,b)=>(priorityOrder[a.priority||'medium']??1)-(priorityOrder[b.priority||'medium']??1));

  const host=$('goalList');host.replaceChildren();
  const emptyCard=$('goalEmptyState');
  if(emptyCard){
    emptyCard.hidden=visibleGoals.length>0;
    if(!visibleGoals.length){
      $('goalEmptyTitle').textContent=goals.length===0?'No active goals yet':activeFilter==='completed'?'No completed goals yet':'All goals are completed!';
      $('goalEmptyText').textContent=goals.length===0
        ?'Pick a recommended template above or create a custom goal to start tracking savings from your money accounts.'
        :activeFilter==='completed'?'Keep contributing to reach your first milestone.'
        :'Switch filter to view completed goals or create a new milestone.';
    }
  }

  visibleGoals.forEach(goal=>{
    const target=Math.max(0,Number(goal.target)||0),saved=Math.max(0,Number(goal.saved)||0),pct=target>0?Math.min(100,saved/target*100):0;
    const isCompleted=target>0&&saved>=target;
    const priority=goal.priority||'medium';
    const sweeps=sweepBudgetsFor(goal.id);
    const history=goalTransactionsFor(goal).slice(0,5);
    const planned=Math.max(0,Number(goal.monthlyContribution)||0);
    const monthsLeft=monthsUntil(goal.targetDate);
    const remaining=Math.max(0,target-saved);
    const requiredMonthly=(monthsLeft&&target>0&&remaining>0)?remaining/monthsLeft:0;

    let paceBadge='';
    if(!isCompleted&&requiredMonthly>0){
      const currentPace=planned>0?planned:rate;
      if(currentPace>=requiredMonthly)paceBadge=`<span class="goal-pace-badge on-track">On track</span>`;
      else paceBadge=`<span class="goal-pace-badge behind">Needs +${money(requiredMonthly-currentPace)}/mo</span>`;
    }

    const card=document.createElement('article');card.className=`goal-card${goal.type==='emergency'?' emergency-goal':''}`;
    card.innerHTML=`
      <div class="goal-card-top">
        <span class="goal-icon">${window.FolioIcons?FolioIcons.svg(icons[goal.type]||'goals',16):'◎'}</span>
        <span class="goal-type">${labels[goal.type]||labels.custom}</span>
        <div class="goal-badges">
          ${isCompleted?'<span class="goal-status-badge">Completed ✓</span>':goal.type==='emergency'?'<span class="goal-featured">ESSENTIAL</span>':''}
          ${priority!=='medium'?`<span class="goal-priority-badge ${priority}">${priorityLabels[priority]}</span>`:''}
        </div>
      </div>
      <h3 class="goal-name"></h3>
      <div class="goal-amounts"><strong>${money(saved)}</strong><span>${target>0?`of ${money(target)}`:'· no target set yet'}</span></div>
      ${sweeps.length?'<p class="goal-sweep-note"></p>':''}
      <div class="goal-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${Math.round(pct)} percent saved">
        <div class="goal-progress-fill" style="width:${pct}%"></div>
        <div class="goal-milestone-ticks" aria-hidden="true"><i></i><i></i><i></i></div>
      </div>
      <div class="goal-progress-meta"><span>${target>0?`${Math.round(pct)}% saved`:'Set a target to track %'}</span><span>${target>0?`${money(remaining)} to go`:'—'}</span></div>
      <div class="goal-meta-grid">
        <div class="goal-meta-row"><span>${goal.targetDate?`Target (${goal.targetDate})`:'Estimated completion'}</span><strong>${goal.targetDate&&!isCompleted?`Need ${money(requiredMonthly)}/mo`:estimatedDate(goal,rate)}</strong></div>
        ${planned>0||paceBadge?`<div class="goal-meta-row"><span>${planned>0?'Monthly plan':'Target pace'}</span><span style="display:inline-flex;align-items:center;gap:6px">${planned>0?`<strong>${money(planned)}/mo</strong>`:''}${paceBadge}</span></div>`:''}
      </div>
      <div class="goal-card-actions"><button class="secondary-btn goal-add" type="button">＋ Add savings</button><button class="goal-withdraw" type="button" aria-label="Withdraw from goal" ${saved<=0?'disabled':''}>Withdraw</button><button class="goal-edit" type="button" aria-label="Edit goal">Edit</button><button class="goal-delete" type="button" aria-label="Delete goal">Delete</button></div>
    `;
    card.querySelector('.goal-name').textContent=goal.name;
    if(sweeps.length)card.querySelector('.goal-sweep-note').textContent=`Auto-funded by ${sweeps.join(', ')} budget sweep`;
    card.querySelector('.goal-add').addEventListener('click',()=>openContributionDialog(goal,'add'));
    card.querySelector('.goal-withdraw').addEventListener('click',()=>openContributionDialog(goal,'withdraw'));
    card.querySelector('.goal-edit').addEventListener('click',()=>openGoalEditor(goal));
    card.querySelector('.goal-delete').addEventListener('click',()=>{
      if(!confirm(`Delete the “${goal.name}” goal? Linked transactions remain in history.`))return;
      goals=goals.filter(item=>item.id!==goal.id);
      if(goal.type==='emergency')localStorage.setItem(EMERGENCY_DELETED_KEY,'true');
      saveGoals();
    });

    if(history.length){
      const details=document.createElement('details');details.className='goal-history-details';
      const summary=document.createElement('summary');summary.innerHTML=`<span>Recent activity · ${history.length}</span><span>▾</span>`;
      const list=document.createElement('div');list.className='goal-history-list';
      for(const tx of history){
        const row=document.createElement('div');row.className='goal-history-row';
        const isWithdrawal=tx.goalActivity==='withdraw';
        const left=document.createElement('span');left.textContent=`${tx.date} · ${tx.paymentAccountName||tx.notes||tx.name}`;
        const right=document.createElement('strong');right.className=isWithdrawal?'':'income';right.textContent=`${isWithdrawal?'−':'+'}${money(tx.amount)}`;
        row.append(left,right);list.append(row);
      }
      details.append(summary,list);card.append(details);
    }

    host.appendChild(card);
  });
}

function updateGoalDialogEmergencyFields(){
  const isEmergency=$('goalType').value==='emergency';
  const basis=planSettings.emergencyBasis||'income';
  const autoMode=isEmergency&&basis!=='custom';
  $('goalTarget').readOnly=autoMode;
  $('emergencyTargetHint').hidden=!autoMode;
  $('goalTargetLabel').textContent=autoMode?`Automatic target (${Number(planSettings.emergencyMonths)||6} months of ${basis})`:'Target amount';
  if(autoMode)$('goalTarget').value=String(emergencyTargetFromSettings());
}

function openGoalEditor(goal,suggestion=null){
  $('goalForm').reset();$('goalId').value=goal?.id||'';$('goalName').value=goal?.name||'';$('goalType').value=goal?.type||'custom';$('goalPriority').value=goal?.priority||suggestion?.priority||'medium';
  if(suggestion){$('goalName').value=suggestion.type==='custom'?'':suggestion.name;$('goalType').value=suggestion.type;}
  $('goalCurrent').value=goal?.saved||0;
  $('goalMonthlyContribution').value=goal?.monthlyContribution||'';
  $('goalTargetDate').value=goal?.targetDate||'';
  $('goalTarget').value=goal?.target||'';
  updateGoalDialogEmergencyFields();
  $('goalDialogTitle').textContent=goal?'Edit financial goal':'Create a financial goal';$('goalDialogEyebrow').textContent=goal?'UPDATE YOUR PLAN':'YOUR NEXT MILESTONE';$('goalName').readOnly=goal?.type==='emergency';$('goalType').disabled=goal?.type==='emergency';$('goalDialog').showModal();
}

function applyTheme(theme){document.documentElement.dataset.theme=theme;const dark=theme==='dark';if(window.FolioIcons)FolioIcons.setThemeIcon($('themeIcon'),dark);else $('themeIcon').textContent=dark?'☀':'☾';$('themeToggle').setAttribute('aria-label',dark?'Turn on light mode':'Turn on dark mode');$('themeToggle').title=dark?'Turn on light mode':'Turn on dark mode';document.querySelector('meta[name="theme-color"]').content=dark?'#0f1311':'#f6f7f5';}
$('todayLabel').textContent=today.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
applyTheme(localStorage.getItem('folio-theme')==='dark'?'dark':'light');
$('themeToggle').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';localStorage.setItem('folio-theme',next);applyTheme(next);});
$('createGoalButton').addEventListener('click',()=>openGoalEditor(null));
$('emptyCreateGoalButton')?.addEventListener('click',()=>openGoalEditor(null));

document.querySelectorAll('[data-goal-filter]').forEach(btn=>{
  btn.addEventListener('click',()=>{
    activeFilter=btn.dataset.goalFilter||'all';
    document.querySelectorAll('[data-goal-filter]').forEach(tab=>tab.classList.toggle('active',tab===btn));
    renderGoals();
  });
});

$('emergencyTargetBasis')?.addEventListener('change',()=>{
  planSettings.emergencyBasis=$('emergencyTargetBasis').value;
  savePlanSettings();renderGoals();
});
$('emergencyCoverageMonths')?.addEventListener('change',()=>{
  planSettings.emergencyMonths=Number($('emergencyCoverageMonths').value)||6;
  savePlanSettings();renderGoals();
});
$('emergencySalaryDay')?.addEventListener('change',()=>{
  const val=Number($('emergencySalaryDay').value);
  planSettings.salaryDay=val>=1&&val<=31?val:null;
  savePlanSettings();syncPaydayReminder();
});

$('goalType').addEventListener('change',()=>{
  if(!$('goalId').value)$('goalName').value=$('goalType').value==='custom'?'':labels[$('goalType').value]||'';
  if($('goalType').value!=='emergency')$('goalTarget').value='';
  updateGoalDialogEmergencyFields();
});

$('goalForm').addEventListener('submit',event=>{
  event.preventDefault();const id=$('goalId').value,name=$('goalName').value.trim(),type=$('goalType').value,target=Number($('goalTarget').value),saved=Number($('goalCurrent').value),monthlyContribution=Math.max(0,Number($('goalMonthlyContribution').value)||0),targetDate=$('goalTargetDate').value||'',priority=$('goalPriority').value||'medium';
  const emergency=type==='emergency',basis=planSettings.emergencyBasis||'income',months=emergency?(Number(planSettings.emergencyMonths)||6):undefined,autoTarget=emergency&&basis!=='custom'?emergencyTargetFromSettings():target;
  if(!name||(!emergency&&target<=0)||(emergency&&basis==='custom'&&target<=0)||saved<0)return;
  if(!id&&emergency&&goals.some(goal=>goal.type==='emergency')){alert('An emergency fund tracker already exists. Edit that tracker to change it.');return;}
  if(id){const goal=goals.find(item=>item.id===id);if(goal){goal.name=goal.type==='emergency'?'Emergency fund':name;goal.type=goal.type==='emergency'?'emergency':type;goal.target=goal.type==='emergency'?autoTarget:target;goal.customTarget=goal.type==='emergency'&&basis==='custom';goal.configured=goal.type==='emergency'||goal.configured;goal.targetMonths=goal.type==='emergency'?months:undefined;goal.saved=saved;goal.monthlyContribution=monthlyContribution;goal.targetDate=targetDate||undefined;goal.priority=priority;}}
  else{goals.push({id:crypto.randomUUID(),name,type,target:emergency?autoTarget:target,saved,targetMonths:months,customTarget:emergency&&basis==='custom',configured:emergency||undefined,monthlyContribution,targetDate:targetDate||undefined,priority,createdAt:new Date().toISOString()});if(emergency)localStorage.removeItem(EMERGENCY_DELETED_KEY);}
  saveGoals(true);$('goalDialog').close();
});

$('contributionForm').addEventListener('submit',event=>{event.preventDefault();const goal=goals.find(item=>item.id===$('contributionGoalId').value),amount=Number($('contributionAmount').value),account=moneyAccounts().find(item=>item.id===$('contributionPaymentAccount').value);if(!goal||amount<=0)return;if(contributionMode==='add'&&!account){alert('Choose the money account used for this contribution. Add an account first if needed.');return;}if(contributionMode==='add'&&window.FolioAccountRules){const check=FolioAccountRules.validateExpense(amount,FolioAccountRules.localDateKey(),account.id);if(!check.ok){$('contributionError').textContent=check.message;$('contributionError').hidden=false;return;}}const saved=Number(goal.saved)||0;if(contributionMode==='withdraw'&&amount>saved){$('contributionError').textContent=`You can withdraw up to ${money(saved)}.`;$('contributionError').hidden=false;return;}goal.saved=Math.max(0,Number((saved+(contributionMode==='withdraw'?-amount:amount)).toFixed(2)));if(account)goal.lastPaymentAccountId=account.id;if(goal.type==='emergency')goal.configured=true;recordGoalCashflow(goal,amount,contributionMode,account||null);saveGoals();$('contributionDialog').close();event.currentTarget.reset();});
document.querySelectorAll('[data-goal-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();}));
function setMobileMenu(open){$('sidebar').classList.toggle('open',open);$('mobileBackdrop').hidden=!open;$('mobileMenu').setAttribute('aria-expanded',String(open));}
$('mobileMenu').addEventListener('click',()=>setMobileMenu(!$('sidebar').classList.contains('open')));$('mobileBackdrop').addEventListener('click',()=>setMobileMenu(false));
document.addEventListener('keydown',event=>{if(event.key==='Escape')setMobileMenu(false);});
document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link=>link.addEventListener('click',()=>setMobileMenu(false)));
renderGoals();
if(window.FolioCloudSync){window.addEventListener('folio-cloud-sync-ready',reconcileGoalTransactions,{once:true});window.addEventListener('folio-cloud-sync-error',reconcileGoalTransactions,{once:true});}else reconcileGoalTransactions();
window.addEventListener('folio-finance-updated',event=>{if(event.detail&&typeof event.detail==='object')finance=event.detail;else{try{finance=JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||{};}catch{finance={};}}renderGoals();});
window.addEventListener('folio-debts-updated',renderGoals);
window.addEventListener('folio-preferences-updated',renderGoals);
window.addEventListener('storage',event=>{if(event.key===FolioAccounts.dataKey()){try{finance=JSON.parse(event.newValue)||{};}catch{finance={};}renderGoals();}else if(event.key===GOALS_KEY){try{const updated=JSON.parse(event.newValue);if(Array.isArray(updated))goals=updated;}catch{}renderGoals();}else if(event.key===PLAN_SETTINGS_KEY){try{planSettings={...planSettings,...JSON.parse(event.newValue)};}catch{}renderGoals();}else if(event.key===DEBT_KEY){renderGoals();}});
