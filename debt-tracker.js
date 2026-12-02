(() => {
  const $=id=>document.getElementById(id),key=`${FolioAccounts.dataKey()}-debt-tracker`,moneyAccountsKey=`${FolioAccounts.dataKey()}-money-accounts`;
  function moneyAccounts(){try{const value=JSON.parse(localStorage.getItem(moneyAccountsKey));return Array.isArray(value)?value:[];}catch{return [];}}
  function populatePaymentAccounts(selected=''){const accounts=moneyAccounts(),select=$('debtPaymentAccount');select.replaceChildren(new Option(accounts.length?'Choose an account':'Add a money account first',''),...accounts.map(account=>new Option(`${account.name} · ${({cash:'Cash',bank:'Bank',card:'Card',mobile_wallet:'Wallet',other:'Account'})[account.type]||'Account'}`,account.id)));if(selected&&accounts.some(account=>account.id===selected))select.value=selected;}
  const money=value=>window.FolioFormat?FolioFormat.money(value):`Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(Number(value)||0)}`;
  const localDateKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  let loans=[];
  try{const stored=JSON.parse(localStorage.getItem(key));if(Array.isArray(stored))loans=stored;}catch{}
  let trackedLoanId=new URLSearchParams(window.location.search).get('tracked')||'';
  let activeScheduleLoanId='';
  let scheduleView='yearly';
  let currentBalanceTouched=false;
  let principalReductionTouched=false;
  const monthlyInterestFor=(loan)=>{const rate=Math.max(0,Number(loan.interestRate)||0)/1200;const basis=loan.interestMethod==='flat'?Math.max(0,Number(loan.originalAmount)||0):Math.max(0,Number(loan.currentBalance)||0);return basis*rate;};
  const formatMonthSpan=(months)=>{if(!(months>0))return 'Paid off';const y=Math.floor(months/12),m=months%12;const parts=[];if(y>0)parts.push(`${y} ${y===1?'yr':'yrs'}`);if(m>0)parts.push(`${m} ${m===1?'mo':'mos'}`);return parts.join(' ');};
  const solveEmi=(balance,annualRate,months,method,original=balance)=>{if(!(balance>0&&months>0))return 0;if(method==='flat'){const basis=Math.max(balance,Number(original)||balance);return (balance/months)+(basis*(Math.max(0,annualRate)/100)/12);}const r=Math.max(0,annualRate)/1200;return r===0?balance/months:balance*r*Math.pow(1+r,months)/(Math.pow(1+r,months)-1);};
  function buildLoanSchedule(loan,customBalance=null,customEmi=null){
    let balance=Math.max(0,customBalance!=null?Number(customBalance):Number(loan.currentBalance)||0);
    const original=Math.max(balance,Number(loan.originalAmount)||balance);
    const rate=Math.max(0,Number(loan.interestRate)||0);
    const emi=Math.max(0,customEmi!=null?Number(customEmi):Number(loan.monthlyPayment)||0);
    const method=loan.interestMethod==='flat'?'flat':'reducing';
    if(balance<=0.01)return {months:0,totalInterest:0,totalPaid:0,noEmi:false,shortfallWarning:false,minRequiredEmi:0,monthly:[],yearly:[]};
    if(emi<=0)return {months:0,totalInterest:0,totalPaid:balance,noEmi:true,shortfallWarning:false,minRequiredEmi:0,monthly:[],yearly:[]};
    const flatInterest=original*(rate/100)/12;
    const firstInterest=method==='flat'?flatInterest:balance*(rate/1200);
    if(rate>0&&emi<=firstInterest+0.01){
      return {months:0,totalInterest:0,totalPaid:balance,noEmi:false,shortfallWarning:true,minRequiredEmi:Math.ceil(firstInterest+1),monthly:[],yearly:[]};
    }
    let totalInterest=0,totalPaid=0,month=0;
    const monthly=[],yearly=[];
    while(balance>0.01&&month<600){
      month++;
      const interest=method==='flat'?flatInterest:balance*(rate/1200);
      let principalPaid=Math.max(0,emi-interest);
      if(principalPaid>balance)principalPaid=balance;
      const pay=principalPaid+interest;
      balance=Math.max(0,balance-principalPaid);
      totalInterest+=interest;
      totalPaid+=pay;
      monthly.push({period:`Month ${month}`,payment:pay,principal:principalPaid,interest,balance});
      const yIdx=Math.floor((month-1)/12);
      if(!yearly[yIdx])yearly[yIdx]={period:`Year ${yIdx+1}`,payment:0,principal:0,interest:0,balance:0};
      yearly[yIdx].payment+=pay;
      yearly[yIdx].principal+=principalPaid;
      yearly[yIdx].interest+=interest;
      yearly[yIdx].balance=balance;
      if(principalPaid<=0.0001)break;
    }
    return {months:month,totalInterest,totalPaid,noEmi:false,shortfallWarning:false,minRequiredEmi:0,monthly,yearly};
  }
  const inferOriginalMonths=(loan)=>{
    if(Number(loan.tenureMonths)>0)return Math.round(Number(loan.tenureMonths));
    if(Number(loan.originalAmount)>0&&Number(loan.monthlyPayment)>0){
      const sched=buildLoanSchedule(loan,Number(loan.originalAmount),Number(loan.monthlyPayment));
      return sched.months||0;
    }
    return 0;
  };
  function syncPaymentTransaction(loan,payment,remove=false){
    let finance={};try{finance=JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||{};}catch{}
    if(!Array.isArray(finance.transactions))finance.transactions=[];
    const id=`loan-payment-${payment.id}`;
    if(remove)finance.transactions=finance.transactions.filter(tx=>tx.id!==id);
    else{
      const breakdown=payment.isEmi?`Principal ${money(payment.principalAmount??payment.amount)}, interest ${money(payment.interestAmount||0)}`:'';
      const transaction={id,name:`${payment.isEmi?'EMI payment':'Loan repayment'} · ${loan.name}`,amount:Number(payment.amount)||0,type:'expense',category:'Loan repayment',date:payment.date,notes:[breakdown,payment.note].filter(Boolean).join(' · '),tags:[payment.isEmi?'EMI':'Extra repayment'],source:'loan_tracker',loanId:loan.id,loanPaymentId:payment.id,...(payment.paymentAccountId?{paymentAccountId:payment.paymentAccountId,paymentAccountName:payment.paymentAccountName||''}:{})};
      const existing=finance.transactions.findIndex(tx=>tx.id===id);
      if(existing>=0)finance.transactions[existing]=transaction;else finance.transactions.unshift(transaction);
    }
    localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(finance));
    window.dispatchEvent(new CustomEvent('folio-finance-updated',{detail:finance}));
  }
  $('todayLabel').textContent=new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  if($('activeAccountName'))$('activeAccountName').textContent=`${FolioAccounts.current().name} account`;
  const applyTheme=theme=>{document.documentElement.dataset.theme=theme;const dark=theme==='dark';if(window.FolioIcons)FolioIcons.setThemeIcon($('themeIcon'),dark);else $('themeIcon').textContent=dark?'☀':'☾';$('themeToggle').setAttribute('aria-label',dark?'Turn on light mode':'Turn on dark mode');$('themeToggle').title=dark?'Turn on light mode':'Turn on dark mode';document.querySelector('meta[name="theme-color"]').content=dark?'#0f1311':'#f6f7f5';};
  applyTheme(localStorage.getItem('folio-theme')==='dark'?'dark':'light');
  $('themeToggle').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';localStorage.setItem('folio-theme',next);applyTheme(next);});
  const setMobileMenu=open=>{$('sidebar').classList.toggle('open',open);$('mobileBackdrop').hidden=!open;$('mobileMenu').setAttribute('aria-expanded',String(open));};
  $('mobileMenu').addEventListener('click',()=>setMobileMenu(!$('sidebar').classList.contains('open')));$('mobileBackdrop').addEventListener('click',()=>setMobileMenu(false));document.addEventListener('keydown',event=>{if(event.key==='Escape')setMobileMenu(false);});
  document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link=>link.addEventListener('click',()=>setMobileMenu(false)));
  const monthKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
  function emiPaidForMonth(loan,period=monthKey(new Date())){return (loan.payments||[]).filter(payment=>payment.isEmi&&String(payment.date||'').slice(0,7)===period).reduce((sum,payment)=>sum+(Number(payment.amount)||0),0);}
  function emiDueInfo(loan){
    const emi=Number(loan.monthlyPayment)||0,dueDay=Number(loan.dueDay)||0,now=new Date(),remaining=Math.max(0,emi-emiPaidForMonth(loan));
    if(Number(loan.currentBalance)<=0)return {label:'Loan paid off',detail:'No further EMI is scheduled for this loan.',tone:'paid'};
    if(!emi)return {label:'No EMI set',detail:dueDay?`Due day ${dueDay}`:'Set an EMI and due day to track your schedule.',tone:'neutral'};
    if(remaining===0)return {label:'EMI paid this month',detail:`Next installment: ${money(emi)}${dueDay?` · due day ${dueDay}`:''}`,tone:'paid'};
    if(!dueDay)return {label:`${money(remaining)} remaining this month`,detail:'Set a due day to see when the EMI is due.',tone:'neutral'};
    const dueDate=new Date(now.getFullYear(),now.getMonth(),Math.min(dueDay,new Date(now.getFullYear(),now.getMonth()+1,0).getDate())),days=Math.ceil((new Date(dueDate.getFullYear(),dueDate.getMonth(),dueDate.getDate())-new Date(now.getFullYear(),now.getMonth(),now.getDate()))/86400000),formatted=window.FolioCalendar?FolioCalendar.formatDate(dueDate,'short'):dueDate.toLocaleDateString('en-US',{month:'short',day:'numeric'}),partial=emiPaidForMonth(loan)>0?` · ${money(remaining)} left`:'';
    if(days<0)return {label:`EMI overdue${partial}`,detail:`Due ${formatted} · ${money(remaining)} still due`,tone:'overdue'};
    if(days===0)return {label:`EMI due today${partial}`,detail:`${money(remaining)} remaining for this month`,tone:'due'};
    if(days<=7)return {label:`EMI due in ${days} ${days===1?'day':'days'}${partial}`,detail:`${money(remaining)} due on ${formatted}`,tone:'due'};
    return {label:`EMI due ${formatted}${partial}`,detail:`${money(remaining)} scheduled this month`,tone:'neutral'};
  }

  function save(){localStorage.setItem(key,JSON.stringify(loans));window.dispatchEvent(new CustomEvent('folio-debts-updated',{detail:loans}));render();}
  function renderLoan(loan){
    const balance=Math.max(0,Number(loan.currentBalance)||0),original=Math.max(balance,Number(loan.originalAmount)||balance),paid=Math.max(0,original-balance),percent=original?Math.min(100,paid/original*100):0;
    const card=document.createElement('article');card.className=`debt-loan-card${balance<=0?' paid-off':''}${trackedLoanId&&loan.id===trackedLoanId?' is-highlighted':''}`;
    const methodLabel=loan.interestMethod==='flat'?'Flat rate':'Reducing balance';
    const header=document.createElement('div');header.className='debt-loan-header';const identity=document.createElement('div');identity.className='debt-loan-identity';const icon=document.createElement('span');icon.className='debt-loan-icon';if(window.FolioIcons)icon.innerHTML=FolioIcons.svg('debt',16);else icon.textContent='↘';icon.setAttribute('aria-hidden','true');const title=document.createElement('div');title.className='debt-loan-title';const name=document.createElement('strong');name.textContent=loan.name;const status=document.createElement('small');status.textContent=balance<=0?`Paid off · ${methodLabel}`:`Loan balance · ${methodLabel}`;title.append(name,status);identity.append(icon,title);const balanceLabel=document.createElement('div');balanceLabel.className='debt-loan-balance';balanceLabel.innerHTML='<span>OUTSTANDING</span>';const balanceAmount=document.createElement('strong');balanceAmount.textContent=money(balance);balanceLabel.append(balanceAmount);header.append(identity,balanceLabel);
    const emiInfo=emiDueInfo(loan),emiStatus=document.createElement('div');emiStatus.className=`debt-emi-status ${emiInfo.tone}`;const emiLabel=document.createElement('strong');emiLabel.textContent=emiInfo.label;const emiDetail=document.createElement('small');emiDetail.textContent=emiInfo.detail;emiStatus.append(emiLabel,emiDetail);
    const progress=document.createElement('div');progress.className='debt-progress-track';const fill=document.createElement('div');fill.className='debt-progress-fill';fill.style.width=`${percent}%`;fill.setAttribute('role','progressbar');fill.setAttribute('aria-valuemin','0');fill.setAttribute('aria-valuemax','100');fill.setAttribute('aria-valuenow',String(Math.round(percent)));fill.setAttribute('aria-label',`${Math.round(percent)} percent repaid`);progress.append(fill);
    const sched=balance>0&&Number(loan.monthlyPayment)>0?buildLoanSchedule(loan):null;
    const payoffText=balance<=0?'Paid off':(sched?(sched.shortfallWarning?'EMI below interest':formatMonthSpan(sched.months)):'Set EMI');
    const stats=document.createElement('div');stats.className='debt-loan-stats';for(const [label,value] of [['Original loan',money(original)],['Repaid',money(paid)],['Annual interest',Number(loan.interestRate)>0?`${Number(loan.interestRate)}%`:'—'],['Monthly EMI',Number(loan.monthlyPayment)>0?money(loan.monthlyPayment):'—'],['Est. payoff',payoffText]]){const item=document.createElement('div'),caption=document.createElement('span'),amount=document.createElement('strong');caption.textContent=label;amount.textContent=value;item.append(caption,amount);stats.append(item);}
    const actions=document.createElement('div');actions.className='debt-loan-actions';
    if(Number(loan.monthlyPayment)>0){const emiButton=document.createElement('button');emiButton.type='button';emiButton.className='primary-btn debt-repay-button';emiButton.textContent=balance>0?'Record EMI':'Paid in full';emiButton.disabled=balance<=0;emiButton.addEventListener('click',()=>openPaymentForm(loan,true));actions.append(emiButton);}
    const repay=document.createElement('button');repay.type='button';repay.className=Number(loan.monthlyPayment)>0?'secondary-btn':'primary-btn debt-repay-button';repay.textContent=balance>0?(Number(loan.monthlyPayment)>0?'Extra repayment':'＋ Record repayment'):'Paid in full';repay.disabled=balance<=0;repay.addEventListener('click',()=>openPaymentForm(loan,false));const schedBtn=document.createElement('button');schedBtn.type='button';schedBtn.className='secondary-btn';schedBtn.textContent='Amortization schedule';schedBtn.addEventListener('click',()=>openScheduleDialog(loan));const edit=document.createElement('button');edit.type='button';edit.className='secondary-btn';edit.textContent='Edit';edit.addEventListener('click',()=>openLoanForm(loan));const remove=document.createElement('button');remove.type='button';remove.className='secondary-btn debt-delete-button';remove.textContent='Delete';remove.addEventListener('click',()=>{if(!confirm(`Delete the ${loan.name} loan and its repayment history?`))return;loans=loans.filter(item=>item.id!==loan.id);save();});actions.append(repay,schedBtn,edit,remove);
    card.append(header,emiStatus,progress,stats,actions);
    if(Array.isArray(loan.payments)&&loan.payments.length){const history=document.createElement('details');history.className='debt-payment-history';const summary=document.createElement('summary');summary.textContent=`Repayment history · ${loan.payments.length}`;const list=document.createElement('div');list.className='debt-payment-list';
      [...loan.payments].sort((a,b)=>String(b.date).localeCompare(String(a.date))).forEach(payment=>{const row=document.createElement('div');row.className='debt-payment-row';const info=document.createElement('span');info.className='debt-payment-info';const date=document.createElement('strong');date.textContent=payment.date?(window.FolioCalendar?FolioCalendar.formatDate(payment.date,'long'):new Date(`${payment.date}T12:00:00`).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})):'Repayment';const note=document.createElement('small');const unpaidNote=Number(payment.unpaidInterest)>0?`, unpaid interest added +${money(payment.unpaidInterest)}`:'';const breakdown=payment.isEmi?` · principal ${money(payment.principalAmount??payment.amount)}, interest ${money(payment.interestAmount||0)}${unpaidNote}`:'';note.textContent=`${payment.isPartial?'Partial EMI':(payment.isEmi?'EMI payment':'Extra repayment')}${payment.note?` · ${payment.note}`:''}${breakdown}`;info.append(date,note);const amount=document.createElement('strong');amount.textContent=money(payment.amount);const undo=document.createElement('button');undo.type='button';undo.className='debt-undo-payment';undo.textContent='Remove';undo.setAttribute('aria-label',`Remove repayment of ${money(payment.amount)}`);undo.addEventListener('click',()=>{if(!confirm('Remove this repayment, its transaction, and restore the loan balance?'))return;const restored=Math.max(0,(Number(loan.currentBalance)||0)+(Number(payment.principalAmount??payment.amount)||0)-(Number(payment.unpaidInterest)||0));loan.currentBalance=Number(restored.toFixed(2));if(payment.previousMonthlyPayment>0)loan.monthlyPayment=Number(payment.previousMonthlyPayment);loan.payments=loan.payments.filter(item=>item.id!==payment.id);save();syncPaymentTransaction(loan,payment,true);});row.append(info,amount,undo);list.append(row);});history.append(summary,list);card.append(history);
    }
    return card;
  }
  function render(){
    loans=loans.map(loan=>({...loan,currentBalance:Math.max(0,Number(loan.currentBalance)||0),originalAmount:Math.max(0,Number(loan.originalAmount)||0),payments:Array.isArray(loan.payments)?loan.payments:[]}));
    const active=loans.filter(loan=>Number(loan.currentBalance)>0),outstanding=loans.reduce((sum,loan)=>sum+(Number(loan.currentBalance)||0),0),now=new Date(),monthStart=localDateKey(new Date(now.getFullYear(),now.getMonth(),1)),todayKey=localDateKey(now);
    const paidThisMonth=loans.flatMap(loan=>loan.payments).filter(payment=>payment.date>=monthStart&&payment.date<=todayKey).reduce((sum,payment)=>sum+(Number(payment.amount)||0),0);
    const emiDue=active.reduce((sum,loan)=>sum+Math.max(0,(Number(loan.monthlyPayment)||0)-emiPaidForMonth(loan)),0);
    $('debtTotalOutstanding').textContent=money(outstanding);$('debtActiveCount').textContent=String(active.length);$('debtPaidThisMonth').textContent=money(paidThisMonth);$('debtEmiDueThisMonth').textContent=money(emiDue);
    const host=$('debtLoanList');host.replaceChildren(...[...loans].sort((a,b)=>String(a.name).localeCompare(String(b.name))).map(renderLoan));$('debtEmpty').hidden=loans.length>0;
    const trackedBanner=$('debtTrackedBanner');
    if(trackedBanner){
      const found=trackedLoanId&&loans.find(loan=>loan.id===trackedLoanId);
      if(found){
        trackedBanner.textContent=`Added “${found.name}” from the EMI calculator. Click Edit to rename it or set an EMI due day.`;
        trackedBanner.hidden=false;
      }else{
        trackedBanner.hidden=true;
      }
    }
  }
  function renderScheduleDialog(){
    const loan=loans.find(item=>item.id===activeScheduleLoanId);
    if(!loan)return;
    const sched=buildLoanSchedule(loan);
    const origMonths=inferOriginalMonths(loan);
    const emiCount=(loan.payments||[]).filter(p=>p.isEmi).length;
    const expectedRem=origMonths>0?Math.max(0,origMonths-emiCount):0;
    const hasPartialAdjustments=(loan.payments||[]).some(p=>p.isPartial||Number(p.unpaidInterest)>0);
    $('debtScheduleTitle').textContent=`${loan.name} · Amortization schedule`;
    $('debtScheduleSubtitle').textContent=`${loan.interestMethod==='flat'?'Flat rate':'Reducing balance'} · ${Number(loan.interestRate)||0}% annual interest${origMonths>0?` · Original term ${formatMonthSpan(origMonths)}`:''}`;
    $('schedBalance').textContent=money(loan.currentBalance);
    $('schedEmi').textContent=Number(loan.monthlyPayment)>0?money(loan.monthlyPayment):'—';
    if(sched.noEmi)$('schedPeriod').textContent='Set EMI';
    else if(sched.shortfallWarning)$('schedPeriod').textContent='Uncapped';
    else{
      let periodLabel=formatMonthSpan(sched.months);
      if(expectedRem>0&&sched.months>0&&sched.months!==expectedRem){
        const diff=sched.months-expectedRem;
        periodLabel+=` (${diff>0?`+${diff}`:diff} mo vs plan)`;
      }
      $('schedPeriod').textContent=periodLabel;
    }
    $('schedInterest').textContent=sched.shortfallWarning?'—':money(sched.totalInterest);
    $('schedTotalPayable').textContent=sched.noEmi||sched.shortfallWarning?'':`Remaining total payable: ${money(sched.totalPaid)}`;
    const alertBox=$('schedAlert');
    if(sched.shortfallWarning){
      alertBox.textContent=`Monthly EMI (${money(loan.monthlyPayment)}) does not cover one month of interest. Increase EMI above ${money(sched.minRequiredEmi)} so your loan balance decreases.`;
      alertBox.hidden=false;
    }else if(hasPartialAdjustments){
      alertBox.textContent=`Schedule automatically reflects partial EMI payments and adjusted loan balance (${money(loan.currentBalance)} over ${formatMonthSpan(sched.months)}).`;
      alertBox.hidden=false;
    }else{
      alertBox.hidden=true;
      alertBox.textContent='';
    }
    document.querySelectorAll('[data-sched-view]').forEach(btn=>btn.classList.toggle('active',btn.dataset.schedView===scheduleView));
    $('schedPeriodCol').textContent=scheduleView==='monthly'?'MONTH':'YEAR';
    const rows=scheduleView==='monthly'?sched.monthly:sched.yearly;
    const tbody=$('debtScheduleRows');tbody.replaceChildren();
    if(!rows.length){
      const tr=document.createElement('tr'),td=document.createElement('td');
      td.colSpan=5;td.className='budget-tx-empty';
      td.textContent=Number(loan.currentBalance)<=0?'This loan is paid off.':'Set a monthly EMI above accrued monthly interest to generate the amortization table.';
      tr.append(td);tbody.append(tr);return;
    }
    for(const row of rows){
      const tr=document.createElement('tr');
      for(const [val,cls] of [[row.period,''],[money(row.payment),'align-right'],[money(row.principal),'align-right'],[money(row.interest),'align-right'],[money(row.balance),'align-right']]){
        const td=document.createElement('td');if(cls)td.className=cls;td.textContent=val;tr.append(td);
      }
      tbody.append(tr);
    }
  }
  function openScheduleDialog(loan){
    activeScheduleLoanId=loan.id;
    renderScheduleDialog();
    $('debtScheduleDialog').showModal();
  }
  function updatePaymentAdjustmentPreview(){
    const loan=loans.find(item=>item.id===$('debtPaymentLoanId').value);
    const box=$('debtAdjustmentBox'),summary=$('debtAdjustmentSummary'),modeWrap=$('debtAdjustmentModeWrap');
    if(!loan||!box||!summary||!modeWrap)return;
    const isEmi=$('debtPaymentIsEmi').value==='true';
    const amount=Number($('debtPaymentAmount').value)||0;
    if(!isEmi||!(amount>0)){box.hidden=true;modeWrap.hidden=true;return;}
    const fullEmi=Math.max(0,Number(loan.monthlyPayment)||0);
    const interest=monthlyInterestFor(loan);
    const principalReduction=Math.min(Number(loan.currentBalance),Math.max(0,Number($('debtPrincipalReduction').value)||0));
    const unpaidInterest=Math.max(0,Number((interest-amount).toFixed(2)));
    const newBalance=Math.max(0,Number((Number(loan.currentBalance)-principalReduction+unpaidInterest).toFixed(2)));
    const origMonths=inferOriginalMonths(loan);
    const emiCount=(loan.payments||[]).filter(p=>p.isEmi).length;
    const remOrigMonths=origMonths>0?Math.max(1,origMonths-emiCount-1):0;
    const lines=[];
    if(unpaidInterest>0.01){
      lines.push(`Paying ${money(amount)} leaves ${money(unpaidInterest)} of monthly interest unpaid. Loan balance auto-adjusts to ${money(newBalance)}.`);
    }else if(fullEmi>0&&amount<fullEmi-0.01){
      const share=Math.round((amount/fullEmi)*100);
      lines.push(`Partial EMI (${share}% of ${money(fullEmi)}): principal drops by ${money(principalReduction)}, adjusting balance to ${money(newBalance)}.`);
    }else if(fullEmi>0&&amount>fullEmi+0.01){
      lines.push(`Paying ${money(amount-fullEmi)} extra reduces loan balance to ${money(newBalance)}.`);
    }else{
      lines.push(`Full EMI covered: principal drops by ${money(principalReduction)}, adjusted balance ${money(newBalance)}.`);
    }
    const showMode=fullEmi>0&&Math.abs(amount-fullEmi)>0.01&&newBalance>0.01&&remOrigMonths>0;
    modeWrap.hidden=!showMode;
    if(newBalance>0.01&&fullEmi>0){
      const periodSched=buildLoanSchedule(loan,newBalance,fullEmi);
      const periodText=periodSched.shortfallWarning?'EMI too low to pay down':formatMonthSpan(periodSched.months);
      if(showMode){
        const adjustedEmi=solveEmi(newBalance,loan.interestRate,remOrigMonths,loan.interestMethod,loan.originalAmount);
        lines.push(`Keep ${money(fullEmi)}/mo → ${periodText} remaining · Or adjust EMI to ${money(adjustedEmi)}/mo (${formatMonthSpan(remOrigMonths)}).`);
      }else if(!periodSched.shortfallWarning){
        lines.push(`Estimated remaining payoff: ${periodText}.`);
      }
    }
    summary.textContent=lines.join(' ');
    box.hidden=false;
  }
  function openLoanForm(loan=null){
    $('debtLoanForm').reset();currentBalanceTouched=!!loan;$('debtLoanId').value=loan?.id||'';$('debtLoanDialogTitle').textContent=loan?'Edit loan':'Add loan';$('debtLoanName').value=loan?.name||'';$('debtOriginalAmount').value=loan?.originalAmount??'';$('debtCurrentBalance').value=loan?.currentBalance??'';$('debtInterestRate').value=loan?.interestRate??'';$('debtMonthlyPayment').value=loan?.monthlyPayment??'';if($('debtInterestMethod'))$('debtInterestMethod').value=loan?.interestMethod==='flat'?'flat':'reducing';if($('debtTenureMonths'))$('debtTenureMonths').value=loan?.tenureMonths??'';$('debtDueDay').value=loan?.dueDay??'';$('debtLoanDialog').showModal();
  }
  function openPaymentForm(loan,isEmi=false){
    $('debtPaymentForm').reset();populatePaymentAccounts();principalReductionTouched=false;$('debtPaymentLoanId').value=loan.id;$('debtPaymentIsEmi').value=String(isEmi);$('debtPaymentEyebrow').textContent=isEmi?'RECORD MONTHLY EMI':'RECORD EXTRA REPAYMENT';$('debtPaymentTitle').textContent=`${isEmi?'EMI':'Repayment'} · ${loan.name}`;
    const maxPay=isEmi?Math.max(Number(loan.currentBalance)+monthlyInterestFor(loan),Number(loan.monthlyPayment)||0):Number(loan.currentBalance);
    $('debtPaymentAmount').max=String(Number(maxPay.toFixed(2)));
    $('debtPaymentAmount').value=isEmi?Math.min(Number(loan.monthlyPayment)||0,Number(maxPay.toFixed(2))):'';
    if($('debtQuickPayRow'))$('debtQuickPayRow').hidden=!(isEmi&&Number(loan.monthlyPayment)>0);
    if($('debtAdjustmentMode'))$('debtAdjustmentMode').value='period';
    $('debtPrincipalField').hidden=!isEmi;$('debtPrincipalReduction').required=isEmi;$('debtPrincipalReduction').max=String(loan.currentBalance);$('debtPaymentDate').value=localDateKey(new Date());$('debtPaymentDate').max=localDateKey(new Date());$('debtPaymentNote').value=isEmi?'Monthly EMI':'';$('debtPaymentBalance').textContent=`Outstanding balance: ${money(loan.currentBalance)}`;$('debtPaymentSubmit').innerHTML=isEmi?'Save EMI payment <span>→</span>':'Save extra repayment <span>→</span>';
    if(isEmi){const amount=Number($('debtPaymentAmount').value)||0,interest=monthlyInterestFor(loan);$('debtPrincipalReduction').value=Math.min(Number(loan.currentBalance),Math.max(0,amount-interest)).toFixed(2);}
    updatePaymentAdjustmentPreview();
    $('debtPaymentDialog').showModal();
  }
  $('addTrackedLoan').addEventListener('click',()=>openLoanForm());$('debtEmptyAdd').addEventListener('click',()=>openLoanForm());
  $('debtOriginalAmount').addEventListener('input',()=>{if(!$('debtLoanId').value&&!currentBalanceTouched)$('debtCurrentBalance').value=$('debtOriginalAmount').value;});
  $('debtCurrentBalance').addEventListener('input',()=>{currentBalanceTouched=true;});
  document.querySelectorAll('[data-pay-fraction]').forEach(btn=>btn.addEventListener('click',()=>{
    const loan=loans.find(item=>item.id===$('debtPaymentLoanId').value);if(!loan)return;
    const fraction=Number(btn.dataset.payFraction)||1;
    const val=Math.max(0.01,Number((Number(loan.monthlyPayment)*fraction).toFixed(2)));
    $('debtPaymentAmount').value=String(val);
    principalReductionTouched=false;
    $('debtPaymentAmount').dispatchEvent(new Event('input',{bubbles:true}));
  }));
  $('debtPaymentAmount').addEventListener('input',()=>{
    const loan=loans.find(item=>item.id===$('debtPaymentLoanId').value),amount=Number($('debtPaymentAmount').value)||0;
    if(!loan)return;
    if($('debtPaymentIsEmi').value==='true'&&!principalReductionTouched){
      const interest=monthlyInterestFor(loan);
      $('debtPrincipalReduction').value=Math.min(Number(loan.currentBalance),Math.max(0,amount-interest)).toFixed(2);
    }
    updatePaymentAdjustmentPreview();
  });
  $('debtPrincipalReduction').addEventListener('input',()=>{principalReductionTouched=true;updatePaymentAdjustmentPreview();});
  $('debtAdjustmentMode')?.addEventListener('change',updatePaymentAdjustmentPreview);
  document.querySelectorAll('[data-sched-view]').forEach(btn=>btn.addEventListener('click',()=>{scheduleView=btn.dataset.schedView==='monthly'?'monthly':'yearly';renderScheduleDialog();}));
  $('debtLoanForm').addEventListener('submit',event=>{
    event.preventDefault();const id=$('debtLoanId').value,original=Number($('debtOriginalAmount').value),current=Number($('debtCurrentBalance').value);
    const existing=loans.find(loan=>loan.id===id);
    if(!existing&&current>original){alert('Current outstanding balance cannot exceed the original loan amount.');return;}
    const tenureRaw=Number($('debtTenureMonths')?.value);
    const tenureMonths=Number.isFinite(tenureRaw)&&tenureRaw>0?Math.round(tenureRaw):(existing?.tenureMonths||null);
    const interestMethod=$('debtInterestMethod')?.value==='flat'?'flat':'reducing',record={...(existing||{}),id:id||crypto.randomUUID(),name:$('debtLoanName').value.trim(),originalAmount:original,currentBalance:current,interestRate:Math.max(0,Number($('debtInterestRate').value)||0),monthlyPayment:Math.max(0,Number($('debtMonthlyPayment').value)||0),interestMethod,...(tenureMonths?{tenureMonths}:{}),dueDay:Math.max(0,Number($('debtDueDay').value)||0),payments:Array.isArray(existing?.payments)?existing.payments:[],createdAt:existing?.createdAt||new Date().toISOString()};
    loans=id?loans.map(loan=>loan.id===id?record:loan):[record,...loans];save();$('debtLoanDialog').close();
  });
  $('debtPaymentForm').addEventListener('submit',event=>{
    event.preventDefault();const loan=loans.find(item=>item.id===$('debtPaymentLoanId').value),amount=Number($('debtPaymentAmount').value),date=$('debtPaymentDate').value;
    const isEmi=$('debtPaymentIsEmi').value==='true';
    const maxPay=isEmi?Math.max(Number(loan?.currentBalance||0)+monthlyInterestFor(loan||{}),Number(loan?.monthlyPayment||0)):Number(loan?.currentBalance||0);
    if(!loan||amount<=0||amount>maxPay+0.01){alert('Enter a valid repayment amount.');return;}
    const principalAmount=isEmi?Number($('debtPrincipalReduction').value):amount;
    if(!Number.isFinite(principalAmount)||principalAmount<0||principalAmount>amount||principalAmount>Number(loan.currentBalance)+0.01){alert('Principal reduction must be between zero, the payment amount, and the current loan balance.');return;}
    const paymentAccount=moneyAccounts().find(account=>account.id===$('debtPaymentAccount').value);if(!paymentAccount){alert('Choose the account used for this loan payment. Add an account first if needed.');return;}
    if(window.FolioAccountRules){const check=FolioAccountRules.validateExpense(amount,date,paymentAccount.id);if(!check.ok){alert(check.message);return;}}
    const accruedInterest=isEmi?monthlyInterestFor(loan):0;
    const interestAmount=isEmi?Math.min(amount,accruedInterest):0;
    const unpaidInterest=isEmi?Math.max(0,Number((accruedInterest-amount).toFixed(2))):0;
    const fullEmi=Number(loan.monthlyPayment)||0;
    const isPartial=isEmi&&fullEmi>0&&amount<fullEmi-0.01;
    const newBalance=Math.max(0,Number((Number(loan.currentBalance)-principalAmount+unpaidInterest).toFixed(2)));
    const adjMode=$('debtAdjustmentMode')?.value||'period';
    let previousMonthlyPayment=null;
    if(isEmi&&adjMode==='emi'&&fullEmi>0&&Math.abs(amount-fullEmi)>0.01&&newBalance>0.01){
      const origMonths=inferOriginalMonths(loan);
      const emiCount=(loan.payments||[]).filter(p=>p.isEmi).length;
      const remOrigMonths=origMonths>0?Math.max(1,origMonths-emiCount-1):0;
      if(remOrigMonths>0){
        previousMonthlyPayment=fullEmi;
        loan.monthlyPayment=Number(solveEmi(newBalance,loan.interestRate,remOrigMonths,loan.interestMethod,loan.originalAmount).toFixed(2));
      }
    }
    const payment={id:crypto.randomUUID(),amount,principalAmount:Number(principalAmount.toFixed(2)),interestAmount:Number(interestAmount.toFixed(2)),unpaidInterest,isPartial,adjustmentMode:adjMode,...(previousMonthlyPayment?{previousMonthlyPayment}:{}),date,note:$('debtPaymentNote').value.trim(),isEmi,paymentAccountId:paymentAccount.id,paymentAccountName:paymentAccount.name};
    loan.currentBalance=newBalance;loan.payments.push(payment);save();syncPaymentTransaction(loan,payment);$('debtPaymentDialog').close();
  });
  document.querySelectorAll('[data-debt-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
  document.querySelectorAll('#debtLoanDialog,#debtPaymentDialog,#debtScheduleDialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();}));
  window.addEventListener('folio-debts-updated',event=>{if(event.detail===loans)return;if(Array.isArray(event.detail))loans=event.detail;else{try{const saved=JSON.parse(localStorage.getItem(key));loans=Array.isArray(saved)?saved:[];}catch{loans=[];}}render();});
  window.addEventListener('folio-money-accounts-changed',()=>populatePaymentAccounts($('debtPaymentAccount').value));
  window.addEventListener('folio-preferences-updated',render);
  window.addEventListener('storage',event=>{if(event.key===key){try{const saved=JSON.parse(event.newValue);loans=Array.isArray(saved)?saved:[];}catch{loans=[];}render();}else if(event.key===moneyAccountsKey){populatePaymentAccounts($('debtPaymentAccount').value);}});
  render();
})();
