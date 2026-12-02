const $ = (id) => document.getElementById(id);
const money = (value) => window.FolioFormat ? FolioFormat.money(value) : `Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)}`;
const THEME_KEY = 'folio-theme';
let emiMethod = 'reducing';
let lastComputedEmi = { principal: 0, rate: 0, months: 0, emi: 0, method: 'reducing' };

function applyTheme(theme){
  document.documentElement.dataset.theme=theme;
  const dark=theme==='dark';
  if(window.FolioIcons)FolioIcons.setThemeIcon($('themeIcon'),dark);else $('themeIcon').textContent=dark?'☀':'☾';
  $('themeToggle').setAttribute('aria-label',dark?'Turn on light mode':'Turn on dark mode');
  $('themeToggle').title=dark?'Turn on light mode':'Turn on dark mode';
  document.querySelector('meta[name="theme-color"]').content=dark?'#0f1311':'#f6f7f5';
}

function setRatioBar(primaryEl, secondaryEl, primaryPctEl, secondaryPctEl, primaryVal, secondaryVal){
  const total=Math.max(0,primaryVal)+Math.max(0,secondaryVal);
  const pPct=total>0?Math.round((Math.max(0,primaryVal)/total)*100):50;
  const sPct=total>0?100-pPct:50;
  if(primaryEl)primaryEl.style.width=`${total>0?pPct:0}%`;
  if(secondaryEl)secondaryEl.style.width=`${total>0?sPct:0}%`;
  if(primaryPctEl)primaryPctEl.textContent=`${total>0?pPct:0}%`;
  if(secondaryPctEl)secondaryPctEl.textContent=`${total>0?sPct:0}%`;
}

function simulateLoan(principal, monthlyRate, basePayment, extraPayment, maxMonths){
  let balance=principal, totalInterest=0, month=0;
  const yearly=[];
  while(balance>0.01 && month<maxMonths*2+600){
    month++;
    const interest=balance*monthlyRate;
    let payment=basePayment+extraPayment;
    if(payment>balance+interest)payment=balance+interest;
    const principalPaid=Math.max(0,payment-interest);
    balance=Math.max(0,balance-principalPaid);
    totalInterest+=interest;
    const yearIdx=Math.floor((month-1)/12);
    if(!yearly[yearIdx])yearly[yearIdx]={year:yearIdx+1,principal:0,interest:0,balance:0};
    yearly[yearIdx].principal+=principalPaid;
    yearly[yearIdx].interest+=interest;
    yearly[yearIdx].balance=balance;
    if(principalPaid<=0 && interest>=payment)break;
  }
  return {months:month, totalInterest, totalPaid:principal+totalInterest, yearly};
}

function formatMonthSpan(months){
  const y=Math.floor(months/12), m=months%12;
  const parts=[];
  if(y>0)parts.push(`${y} ${y===1?'year':'years'}`);
  if(m>0)parts.push(`${m} ${m===1?'month':'months'}`);
  return parts.join(' ')||'0 months';
}

function simulateFlatLoan(principal, totalInterest, months, extraPayment){
  const yearly=[];
  if(principal<=0){return {months:0,totalInterest:0,totalPaid:0,yearly};}
  const baseTotal=principal+totalInterest;
  const baseEmi=baseTotal/months;
  const paymentPerMonth=baseEmi+Math.max(0,extraPayment);
  let remainingTotal=baseTotal, remainingPrincipal=principal, month=0;
  const interestShare=baseTotal>0?totalInterest/baseTotal:0;
  while(remainingTotal>0.01 && month<months*2+600){
    month++;
    const pay=Math.min(remainingTotal,paymentPerMonth);
    const interestPaid=Math.min(remainingTotal,pay*interestShare);
    const principalPaid=Math.max(0,Math.min(remainingPrincipal,pay-interestPaid));
    remainingPrincipal=Math.max(0,remainingPrincipal-principalPaid);
    remainingTotal=Math.max(0,remainingTotal-pay);
    const yearIdx=Math.floor((month-1)/12);
    if(!yearly[yearIdx])yearly[yearIdx]={year:yearIdx+1,principal:0,interest:0,balance:0};
    yearly[yearIdx].principal+=principalPaid;
    yearly[yearIdx].interest+=interestPaid;
    yearly[yearIdx].balance=remainingPrincipal;
  }
  return {months:month,totalInterest,totalPaid:baseTotal,yearly};
}

function estimateEffectiveReducingRate(principal, emi, months){
  if(!(principal>0 && emi>0 && months>0) || emi*months<=principal)return 0;
  let low=0, high=1;
  for(let i=0;i<50;i++){
    const mid=(low+high)/2;
    const guess=mid===0?principal/months:principal*mid*Math.pow(1+mid,months)/(Math.pow(1+mid,months)-1);
    if(guess>emi)high=mid; else low=mid;
  }
  return ((low+high)/2)*1200;
}

function calculateEMI(){
  const principal=Math.max(0,Number($('loanAmount').value)||0);
  const annualRate=Math.max(0,Number($('loanRate').value)||0);
  const monthlyRate=annualRate/1200;
  const rawTerm=Math.max(1,Number($('loanYears').value)||1);
  const months=Math.max(1,Math.round($('loanTermUnit').value==='months'?rawTerm:rawTerm*12));
  const extra=Math.max(0,Number($('loanExtraMonthly').value)||0);

  const hint=$('emiMethodHint');
  if(hint)hint.textContent=emiMethod==='flat'?'Interest on original principal for full term':'Interest on remaining principal';
  document.querySelectorAll('[data-emi-method]').forEach(btn=>{
    const active=btn.dataset.emiMethod===emiMethod;
    btn.classList.toggle('active',active);
    btn.setAttribute('aria-selected',String(active));
  });

  const reducingEmi=principal===0?0:monthlyRate===0?principal/months:principal*monthlyRate*Math.pow(1+monthlyRate,months)/(Math.pow(1+monthlyRate,months)-1);
  const reducingInterest=Math.max(0,reducingEmi*months-principal);
  const flatInterest=principal*(annualRate/100)*(months/12);
  const flatEmi=principal===0?0:(principal+flatInterest)/months;

  const emi=emiMethod==='flat'?flatEmi:reducingEmi;
  const baseTotalPaid=emi*months;
  const baseInterest=emiMethod==='flat'?flatInterest:reducingInterest;

  lastComputedEmi={principal,rate:annualRate,months,emi,method:emiMethod,rawTerm,unit:$('loanTermUnit').value};
  $('emiResult').textContent=money(emi);

  const sim=emiMethod==='flat'
    ? simulateFlatLoan(principal,flatInterest,months,extra)
    : simulateLoan(principal,monthlyRate,reducingEmi,extra,months);

  const displayInterest=emiMethod==='reducing'&&extra>0?sim.totalInterest:baseInterest;
  const displayTotal=emiMethod==='reducing'&&extra>0?sim.totalPaid:baseTotalPaid;

  $('emiInterest').textContent=money(displayInterest);
  $('emiTotal').textContent=money(displayTotal);
  setRatioBar($('emiPrincipalBar'),$('emiInterestBar'),$('emiPrincipalPct'),$('emiInterestPct'),principal,displayInterest);

  const banner=$('emiPrepayBanner');
  if(banner){
    if(emiMethod==='flat' && principal>0){
      const messages=[];
      if(annualRate>0){
        const effRate=estimateEffectiveReducingRate(principal,flatEmi,months);
        const diffInterest=Math.max(0,flatInterest-reducingInterest);
        messages.push(`Equivalent reducing-balance rate: ~${effRate.toFixed(1)}%/yr (${money(diffInterest)} more total interest than ${annualRate}% reducing balance).`);
      }
      if(extra>0 && sim.months<months){
        messages.push(`Paying ${money(extra)}/month extra shortens payoff by ${formatMonthSpan(months-sim.months)} (flat-rate interest usually stays fixed unless rebated by lender).`);
      }
      if(messages.length){banner.textContent=messages.join(' ');banner.hidden=false;}
      else{banner.hidden=true;banner.textContent='';}
    }else if(extra>0&&principal>0&&sim.months<months){
      const interestSaved=Math.max(0,baseInterest-sim.totalInterest);
      const monthsSaved=months-sim.months;
      banner.textContent=`Adding ${money(extra)}/month saves ${money(interestSaved)} in interest and pays off your loan ${formatMonthSpan(monthsSaved)} early.`;
      banner.hidden=false;
    }else{
      banner.hidden=true;
      banner.textContent='';
    }
  }

  const tbody=$('emiScheduleRows');
  if(tbody){
    tbody.replaceChildren();
    for(const row of sim.yearly){
      const tr=document.createElement('tr');
      for(const [val,cls] of [[`Year ${row.year}`,''],[money(row.principal),'align-right'],[money(row.interest),'align-right'],[money(row.balance),'align-right']]){
        const td=document.createElement('td');
        if(cls)td.className=cls;
        td.textContent=val;
        tr.append(td);
      }
      tbody.append(tr);
    }
  }
}

async function trackCurrentLoan(){
  calculateEMI();
  const {principal,rate,months,emi,method,rawTerm,unit}=lastComputedEmi;
  if(!(principal>0)){
    alert('Enter a loan amount greater than zero before tracking this loan.');
    $('loanAmount')?.focus();
    return;
  }
  const btn=$('trackLoanBtn');
  if(btn){btn.disabled=true;btn.textContent='Adding to loan tracker…';}
  const debtKey=`${FolioAccounts.dataKey()}-debt-tracker`;
  let loans=[];
  try{const stored=JSON.parse(localStorage.getItem(debtKey));if(Array.isArray(stored))loans=stored;}catch{}
  const id=typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():`loan-${Date.now()}`;
  const methodLabel=method==='flat'?'flat rate':'reducing';
  const termLabel=unit==='months'?`${months} mo`:`${rawTerm} yr`;
  const record={
    id,
    name:`Loan · ${rate}% ${methodLabel} (${termLabel})`,
    originalAmount:Number(principal.toFixed(2)),
    currentBalance:Number(principal.toFixed(2)),
    interestRate:Number(rate.toFixed(2)),
    monthlyPayment:Number(emi.toFixed(2)),
    interestMethod:method,
    tenureMonths:months,
    dueDay:0,
    payments:[],
    createdAt:new Date().toISOString()
  };
  loans=[record,...loans];
  localStorage.setItem(debtKey,JSON.stringify(loans));
  window.dispatchEvent(new CustomEvent('folio-debts-updated',{detail:loans}));
  try{
    if(window.FolioCloudSync?.flush){
      await Promise.race([window.FolioCloudSync.flush(),new Promise(resolve=>setTimeout(resolve,900))]);
    }
  }catch{}
  window.location.assign(`debt-tracker.html?tracked=${encodeURIComponent(id)}`);
}

function calculateSIP(){
  const monthly=Math.max(0,Number($('sipMonthly').value)||0);
  const annualRate=Math.max(0,Number($('sipRate').value)||0);
  const years=Math.max(0,Number($('sipYears').value)||0);
  const stepUp=Math.max(0,Math.min(100,Number($('sipStepUp')?.value)||0));
  const inflation=Math.max(0,Math.min(50,Number($('sipInflation')?.value)||0));
  const months=Math.max(0,Math.round(years*12));
  const monthlyRate=annualRate/1200;

  let future=0, invested=0, currentMonthly=monthly;
  for(let m=1;m<=months;m++){
    if(m>1&&(m-1)%12===0&&stepUp>0)currentMonthly*=(1+stepUp/100);
    future=future*(1+monthlyRate)+currentMonthly;
    invested+=currentMonthly;
  }
  const returns=Math.max(0,future-invested);

  $('sipFutureValue').textContent=money(future);
  $('sipInvested').textContent=money(invested);
  $('sipReturns').textContent=money(returns);
  setRatioBar($('sipInvestedBar'),$('sipReturnsBar'),$('sipInvestedPct'),$('sipReturnsPct'),invested,returns);

  const infBanner=$('sipInflationBanner');
  if(infBanner){
    if(inflation>0&&years>0&&future>0){
      const realValue=future/Math.pow(1+inflation/100,years);
      infBanner.textContent=`In today’s purchasing power (at ${inflation}% annual inflation), ${money(future)} equals ${money(realValue)}.`;
      infBanner.hidden=false;
    }else{
      infBanner.hidden=true;
      infBanner.textContent='';
    }
  }
}

function calculateFD(){
  const principal=Math.max(0,Number($('fdPrincipal')?.value)||0);
  const rate=Math.max(0,Number($('fdRate')?.value)||0);
  const rawTerm=Math.max(1,Number($('fdTerm')?.value)||1);
  const years=$('fdTermUnit')?.value==='months'?rawTerm/12:rawTerm;
  const n=Math.max(1,Number($('fdCompounding')?.value)||4);
  const maturity=principal*Math.pow(1+(rate/100)/n,n*years);
  const interest=Math.max(0,maturity-principal);
  const apy=(Math.pow(1+(rate/100)/n,n)-1)*100;

  if($('fdMaturity'))$('fdMaturity').textContent=money(maturity);
  if($('fdInterest'))$('fdInterest').textContent=money(interest);
  if($('fdApy'))$('fdApy').textContent=`${apy.toFixed(2)}%`;
  setRatioBar($('fdPrincipalBar'),$('fdInterestBar'),$('fdPrincipalPct'),$('fdInterestPct'),principal,interest);
}

function calculateGoalPlanner(){
  const target=Math.max(0,Number($('goalTargetAmt')?.value)||0);
  const current=Math.max(0,Number($('goalCurrentAmt')?.value)||0);
  const years=Math.max(0.1,Number($('goalHorizonYears')?.value)||0.5);
  const annualRate=Math.max(0,Number($('goalReturnRate')?.value)||0);
  const months=Math.max(1,Math.round(years*12));
  const r=annualRate/1200;

  const compoundedCurrent=current*Math.pow(1+r,months);
  const gap=Math.max(0,target-compoundedCurrent);
  const monthlyNeeded=gap===0?0:(r===0?gap/months:gap*r/(Math.pow(1+r,months)-1));
  const totalContrib=current+monthlyNeeded*months;
  const growth=Math.max(0,Math.max(target,compoundedCurrent)-totalContrib);

  if($('goalMonthlyNeeded'))$('goalMonthlyNeeded').textContent=money(monthlyNeeded);
  if($('goalTotalContrib'))$('goalTotalContrib').textContent=money(totalContrib);
  if($('goalGrowthAmt'))$('goalGrowthAmt').textContent=money(growth);
  if($('goalPlannerNote')){
    $('goalPlannerNote').textContent=gap===0&&target>0
      ?'Your existing savings alone are projected to reach this target.'
      :'Includes compounding of your current savings toward the goal.';
  }
}

function calculateCAGR(){
  const start=Math.max(0,Number($('cagrStart').value)||0);
  const end=Math.max(0,Number($('cagrEnd').value)||0);
  const years=Math.max(0,Number($('cagrYears').value)||0);
  const valid=start>0&&years>0&&end>=0;
  const rate=valid?(end===0?-100:(Math.pow(end/start,1/years)-1)*100):0;
  const totalGrowth=start>0?(end/start-1)*100:0;
  const change=end-start;
  const isLoss=valid&&change<0;

  $('cagrResult').textContent=valid?`${rate.toFixed(2)}%`:'Enter valid values';
  $('cagrGrowth').textContent=start>0?`${totalGrowth.toFixed(2)}%`:'—';
  $('cagrChange').textContent=money(change);
  $('cagrResult').classList.toggle('negative-value',isLoss);
  $('cagrGrowth').classList.toggle('negative-value',isLoss);
  $('cagrChange').classList.toggle('negative-value',isLoss);
}

function calculateInflation(){
  const mode=$('inflationMode')?.value||'futureCost';
  const amount=Math.max(0,Number($('inflationAmount')?.value)||0);
  const rate=Math.max(0,Number($('inflationRate')?.value)||0);
  const years=Math.max(0,Number($('inflationYears')?.value)||0);
  const factor=Math.pow(1+rate/100,years);
  const futureMode=mode==='futureCost';

  if($('inflationAmountLabel'))$('inflationAmountLabel').textContent=futureMode?'Amount today':'Future amount';
  if($('inflationResultLabel'))$('inflationResultLabel').textContent=futureMode?'ESTIMATED FUTURE COST':'TODAY’S PURCHASING POWER';
  if($('inflationDiffLabel')){
    const labelEl=$('inflationDiffLabel');
    const valSpan=labelEl.querySelector('strong');
    labelEl.firstChild.textContent=futureMode?'Price increase ':'Value eroded ';
    if(valSpan&&!labelEl.contains(valSpan))labelEl.append(valSpan);
  }

  const result=futureMode?amount*factor:(factor>0?amount/factor:0);
  const diff=Math.abs(result-amount);
  const pct=amount>0?(futureMode?(factor-1)*100:(1-1/factor)*100):0;

  if($('inflationResult'))$('inflationResult').textContent=money(result);
  if($('inflationDiff'))$('inflationDiff').textContent=money(diff);
  if($('inflationPct'))$('inflationPct').textContent=`${futureMode?'+':'−'}${pct.toFixed(1)}%`;
}

function bindSlider(inputId, sliderId, handler){
  const input=$(inputId), slider=$(sliderId);
  if(!input||!slider)return;
  slider.addEventListener('input',()=>{input.value=slider.value;handler();});
  input.addEventListener('input',()=>{
    const v=Number(input.value);
    if(Number.isFinite(v))slider.value=String(Math.min(Number(slider.max),Math.max(Number(slider.min),v)));
    handler();
  });
}

function syncPresetStates(){
  document.querySelectorAll('.calc-presets').forEach(group=>{
    const target=$(group.dataset.target);
    const unitEl=group.dataset.unitTarget?$(group.dataset.unitTarget):null;
    const activeVal=target?target.value:'';
    const isYears=!unitEl||unitEl.value==='years';
    group.querySelectorAll('.calc-preset-btn').forEach(btn=>{
      btn.classList.toggle('active',isYears&&btn.dataset.value===activeVal);
    });
  });
}

document.querySelectorAll('.calc-presets').forEach(group=>{
  const target=$(group.dataset.target);
  const unitEl=group.dataset.unitTarget?$(group.dataset.unitTarget):null;
  group.querySelectorAll('.calc-preset-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{
      if(unitEl)unitEl.value='years';
      if(target){
        target.value=btn.dataset.value;
        target.dispatchEvent(new Event('input',{bubbles:true}));
      }
      syncPresetStates();
    });
  });
});

function renderAll(){
  calculateEMI();
  calculateSIP();
  calculateFD();
  calculateGoalPlanner();
  calculateCAGR();
  calculateInflation();
  syncPresetStates();
}

$('todayLabel').textContent=new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
const activeAccountEl=document.getElementById('activeAccountName');if(activeAccountEl)activeAccountEl.textContent=`${FolioAccounts.current().name} account`;
applyTheme(localStorage.getItem(THEME_KEY)==='dark'?'dark':'light');
$('themeToggle').addEventListener('click',()=>{
  const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  localStorage.setItem(THEME_KEY,next);
  applyTheme(next);
});

bindSlider('loanAmount','loanAmountSlider',calculateEMI);
bindSlider('loanRate','loanRateSlider',calculateEMI);
['loanYears','loanExtraMonthly'].forEach(id=>$(id)?.addEventListener('input',()=>{calculateEMI();syncPresetStates();}));
$('loanTermUnit')?.addEventListener('change',()=>{calculateEMI();syncPresetStates();});
document.querySelectorAll('[data-emi-method]').forEach(btn=>btn.addEventListener('click',()=>{emiMethod=btn.dataset.emiMethod==='flat'?'flat':'reducing';calculateEMI();}));
$('trackLoanBtn')?.addEventListener('click',trackCurrentLoan);

bindSlider('sipMonthly','sipMonthlySlider',calculateSIP);
bindSlider('sipRate','sipRateSlider',calculateSIP);
['sipYears','sipStepUp','sipInflation'].forEach(id=>$(id)?.addEventListener('input',()=>{calculateSIP();syncPresetStates();}));

bindSlider('fdPrincipal','fdPrincipalSlider',calculateFD);
bindSlider('fdRate','fdRateSlider',calculateFD);
$('fdTerm')?.addEventListener('input',calculateFD);
['fdTermUnit','fdCompounding'].forEach(id=>$(id)?.addEventListener('change',calculateFD));

bindSlider('goalTargetAmt','goalTargetSlider',calculateGoalPlanner);
bindSlider('goalHorizonYears','goalHorizonSlider',()=>{calculateGoalPlanner();syncPresetStates();});
['goalCurrentAmt','goalReturnRate'].forEach(id=>$(id)?.addEventListener('input',calculateGoalPlanner));

bindSlider('cagrYears','cagrYearsSlider',calculateCAGR);
['cagrStart','cagrEnd'].forEach(id=>$(id)?.addEventListener('input',calculateCAGR));

bindSlider('inflationRate','inflationRateSlider',calculateInflation);
bindSlider('inflationYears','inflationYearsSlider',calculateInflation);
$('inflationAmount')?.addEventListener('input',calculateInflation);
$('inflationMode')?.addEventListener('change',calculateInflation);

window.addEventListener('folio-preferences-updated',renderAll);

function setMobileMenu(open){$('sidebar').classList.toggle('open',open);$('mobileBackdrop').hidden=!open;$('mobileMenu').setAttribute('aria-expanded',String(open));}
$('mobileMenu').addEventListener('click',()=>setMobileMenu(!$('sidebar').classList.contains('open')));
$('mobileBackdrop').addEventListener('click',()=>setMobileMenu(false));
document.addEventListener('keydown',event=>{if(event.key==='Escape')setMobileMenu(false);});
document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link=>link.addEventListener('click',()=>setMobileMenu(false)));
renderAll();
