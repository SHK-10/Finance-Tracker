(() => {
  if (!window.FolioAccounts) return;
  const dataKey=FolioAccounts.dataKey(),key=`${dataKey}-reminders`,planSettingsKey=`${dataKey}-plan-settings`;
  let reminders=[];
  const alertQueue=[];
  let activeAlert=null;
  try { const saved=JSON.parse(localStorage.getItem(key));if(Array.isArray(saved))reminders=saved; } catch {}

  const money=value=>window.FolioFormat?FolioFormat.money(value):`Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(Number(value)||0)}`;
  const localDateKey=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  function readRoutineSettings(){
    try{
      const saved=JSON.parse(localStorage.getItem(planSettingsKey))||{};
      return {
        dailyMorningEnabled:saved.dailyMorningEnabled!==false,
        dailyEveningEnabled:saved.dailyEveningEnabled!==false
      };
    }catch{
      return {dailyMorningEnabled:true,dailyEveningEnabled:true};
    }
  }
  function nextOccurrenceAt(hour,minute){
    const now=new Date(),target=new Date(now.getFullYear(),now.getMonth(),now.getDate(),hour,minute,0,0);
    if(target.getTime()<=now.getTime())target.setDate(target.getDate()+1);
    return target;
  }
  function computeMorningSnapshot(){
    let finance={};try{finance=JSON.parse(localStorage.getItem(dataKey))||{};}catch{}
    const txs=(Array.isArray(finance.transactions)?finance.transactions:[]).filter(t=>t&&!t.demo);
    const budgets=Array.isArray(finance.budgets)?finance.budgets:[];
    const now=new Date(),monthPrefix=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
    const daysInMonth=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
    const daysLeft=Math.max(1,daysInMonth-now.getDate()+1);
    let monthIncome=0,monthExpense=0;
    for(const tx of txs){
      if(String(tx.date||'').slice(0,7)!==monthPrefix)continue;
      const amt=Number(tx.amount)||0;
      if(tx.type==='income')monthIncome+=amt;
      else if(tx.type==='expense')monthExpense+=amt;
    }
    const totalBudget=budgets.reduce((s,b)=>s+(Number(b.limit)||0),0);
    const pool=totalBudget>0?Math.max(0,totalBudget-monthExpense):Math.max(0,monthIncome-monthExpense);
    const safeDaily=pool/daysLeft;

    let nwData={items:[]},accounts=[],loans=[];
    try{nwData=JSON.parse(localStorage.getItem(`${dataKey}-net-worth`))||{items:[]};}catch{}
    try{const a=JSON.parse(localStorage.getItem(`${dataKey}-money-accounts`));if(Array.isArray(a))accounts=a;}catch{}
    try{const l=JSON.parse(localStorage.getItem(`${dataKey}-debt-tracker`));if(Array.isArray(l))loans=l;}catch{}
    const liabilityTypes=new Set(['loan','mortgage','personalLoan','autoLoan','studentLoan','creditCard','otherLiability']);
    const items=Array.isArray(nwData.items)?nwData.items:[];
    const manualAssets=items.filter(i=>!(i?.isLiability===true||liabilityTypes.has(i?.type))).reduce((s,i)=>s+(Number(i.amount)||0),0);
    const manualDebt=items.filter(i=>i?.isLiability===true||liabilityTypes.has(i?.type)).reduce((s,i)=>s+(Number(i.amount)||0),0);
    const loanDebt=loans.reduce((s,l)=>s+(Number(l.currentBalance)||0),0);
    const openingBal=accounts.reduce((s,a)=>s+(Number(a.openingBalance)||0),0);
    const netFlow=txs.reduce((s,t)=>s+(t.type==='income'?1:t.type==='expense'?-1:0)*(Number(t.amount)||0),0);
    const totalAssets=manualAssets+openingBal+netFlow;
    const totalDebt=manualDebt+loanDebt;
    const netWorth=totalAssets-totalDebt;
    return {safeDaily,pool,daysLeft,totalBudget,monthIncome,netWorth,totalAssets,totalDebt};
  }
  function computeEveningSnapshot(){
    let finance={};try{finance=JSON.parse(localStorage.getItem(dataKey))||{};}catch{}
    const todayIso=localDateKey();
    const todayTxs=(Array.isArray(finance.transactions)?finance.transactions:[]).filter(t=>t&&!t.demo&&t.date===todayIso);
    const todayIncome=todayTxs.filter(t=>t.type==='income').reduce((s,t)=>s+(Number(t.amount)||0),0);
    const todayExpense=todayTxs.filter(t=>t.type==='expense').reduce((s,t)=>s+(Number(t.amount)||0),0);
    return {count:todayTxs.length,todayIncome,todayExpense};
  }
  function formatMorningBriefCopy(){
    const s=computeMorningSnapshot();
    const dayWord=s.daysLeft===1?'day':'days';
    let dailyLine;
    if(s.safeDaily>0){
      dailyLine=`Safe to spend today: ${money(s.safeDaily)} (${money(s.pool)} left to last ${s.daysLeft} ${dayWord}).`;
    }else if(s.totalBudget>0||s.monthIncome>0){
      dailyLine=`Pause extra spending today — your ${s.totalBudget>0?'monthly budget':'monthly earnings'} for this month has been used up.`;
    }else{
      dailyLine='Add your monthly income or budget so Folio can guide your daily spending.';
    }
    let worthLine;
    if(s.netWorth>0){
      worthLine=s.totalDebt>0
        ?`Overall picture: You own ${money(s.totalAssets)} across cash, bank & savings and owe ${money(s.totalDebt)}, leaving you ahead by ${money(s.netWorth)}.`
        :`Overall picture: You’re debt-free with ${money(s.netWorth)} in cash, bank & savings — your money foundation is healthy.`;
    }else if(s.netWorth<0){
      worthLine=`Heads up: What you owe (${money(s.totalDebt)}) is ${money(Math.abs(s.netWorth))} more than what you currently hold (${money(s.totalAssets)}). Focus on lowering balances before extra spending.`;
    }else{
      worthLine=`Overall picture: What you own matches what you owe (${money(0)}).`;
    }
    const condition=s.netWorth<0?'Needs attention':(s.safeDaily>0?'Comfortable':'Watch today’s spending');
    return {
      snapshot:s,
      condition,
      dailyLine,
      worthLine,
      text:`${condition} · ${dailyLine} ${worthLine}`
    };
  }
  function prepareMorningBrief(reminder){
    const copy=formatMorningBriefCopy();
    reminder.title=`9 AM Money Check · ${copy.condition}`;
    reminder.amount=Number(copy.snapshot.safeDaily.toFixed(2));
    reminder.notes=`${copy.dailyLine} ${copy.worthLine}`;
    return true;
  }
  function prepareEveningRecord(reminder){
    const s=computeEveningSnapshot();
    reminder.title='9 PM Check-in · Record today’s income & expenses';
    reminder.amount=s.todayExpense>0?Number(s.todayExpense.toFixed(2)):0;
    reminder.notes=s.count>0
      ?`Today’s log: ${s.count} ${s.count===1?'entry':'entries'} (Income ${money(s.todayIncome)}, Expenses ${money(s.todayExpense)}). Review and add any remaining transactions from today.`
      :'No income or expenses recorded today yet. Log all cash, bank, and wallet transactions from your whole day.';
    return true;
  }
  function ensureDailyRoutines(){
    const prefs=readRoutineSettings();
    let changed=false;
    const syncOne=(srcKey,shouldEnable,hour,minute,builder)=>{
      let item=reminders.find(r=>r.sourceKey===srcKey);
      if(shouldEnable){
        if(!item){
          item={
            id:(typeof crypto!=='undefined'&&crypto.randomUUID)?crypto.randomUUID():`${srcKey}-${Date.now()}`,
            title:'',
            kind:'custom',
            amount:0,
            dueAt:nextOccurrenceAt(hour,minute).toISOString(),
            repeat:'daily',
            notes:'',
            sourceKey:srcKey,
            enabled:true,
            delivered:false,
            createdAt:new Date().toISOString()
          };
          builder(item);
          reminders.push(item);
          changed=true;
        }else if(!item.enabled||item.repeat!=='daily'){
          item.enabled=true;
          item.repeat='daily';
          if(new Date(item.dueAt).getTime()<=Date.now())item.dueAt=nextOccurrenceAt(hour,minute).toISOString();
          builder(item);
          changed=true;
        }else{
          const prevNotes=item.notes,prevAmt=item.amount;
          builder(item);
          if(item.notes!==prevNotes||item.amount!==prevAmt)changed=true;
        }
      }else if(item&&item.enabled){
        item.enabled=false;
        changed=true;
      }
    };
    syncOne('daily-morning-brief',prefs.dailyMorningEnabled,9,0,prepareMorningBrief);
    syncOne('daily-evening-record',prefs.dailyEveningEnabled,21,0,prepareEveningRecord);
    if(changed){
      persist();
      window.dispatchEvent(new CustomEvent('folio-reminders-changed',{detail:reminders}));
    }
  }
  window.FolioDailyReminders={
    computeMorningSnapshot,
    computeEveningSnapshot,
    formatMorningBriefCopy,
    syncRoutines:ensureDailyRoutines,
    preview(which){
      const srcKey=which==='evening'?'daily-evening-record':'daily-morning-brief';
      const draft={
        id:`preview-${srcKey}`,
        kind:'custom',
        sourceKey:srcKey,
        title:'',
        amount:0,
        notes:''
      };
      if(which==='evening')prepareEveningRecord(draft);
      else prepareMorningBrief(draft);
      notify(draft);
    },
    setRoutine(which,enabled){
      let existing={};
      try{existing=JSON.parse(localStorage.getItem(planSettingsKey))||{};}catch{}
      const field=which==='morning'?'dailyMorningEnabled':'dailyEveningEnabled';
      localStorage.setItem(planSettingsKey,JSON.stringify({...existing,[field]:Boolean(enabled)}));
      ensureDailyRoutines();
      window.dispatchEvent(new CustomEvent('folio-plan-settings-changed'));
    },
    readRoutineSettings
  };

  function persist(){localStorage.setItem(key,JSON.stringify(reminders));}
  function nextDate(date,repeat,desiredDay=null){
    const next=new Date(date);
    if(repeat==='daily')next.setDate(next.getDate()+1);
    else if(repeat==='weekly')next.setDate(next.getDate()+7);
    else if(repeat==='monthly'||repeat==='yearly'){
      const day=Number(desiredDay)||next.getDate();next.setDate(1);next.setMonth(next.getMonth()+(repeat==='monthly'?1:12));
      const lastDay=new Date(next.getFullYear(),next.getMonth()+1,0).getDate();next.setDate(Math.min(day,lastDay));
    }
    return next;
  }
  function showInApp(reminder){
    alertQueue.push(reminder);
    presentAlert();
  }
  function presentAlert(){
    if(activeAlert?.open||!alertQueue.length)return;
    const reminder=alertQueue.shift();
    let dialog=document.querySelector('.reminder-alert-dialog');
    if(!dialog){
      dialog=document.createElement('dialog');dialog.className='reminder-alert-dialog';dialog.setAttribute('aria-labelledby','reminderAlertTitle');dialog.setAttribute('aria-describedby','reminderAlertDescription');
      dialog.innerHTML=`<div class="reminder-alert-card"><div class="reminder-alert-kicker"><span class="reminder-alert-pulse"></span> REMINDER DUE NOW</div><div class="reminder-alert-icon" aria-hidden="true">${window.FolioIcons?FolioIcons.svg('reminders',26):'♧'}</div><p class="reminder-alert-kind"></p><h2 id="reminderAlertTitle" class="reminder-alert-title"></h2><p id="reminderAlertDescription" class="reminder-alert-description"></p><strong class="reminder-alert-amount"></strong><div class="reminder-alert-actions"><button type="button" class="reminder-alert-open">View reminders</button><button type="button" class="reminder-alert-snooze">Snooze +1 hr</button><button type="button" class="reminder-alert-dismiss">Got it</button></div></div>`;
      dialog.addEventListener('close',()=>{activeAlert=null;window.setTimeout(presentAlert,120);});
      dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
      document.body.appendChild(dialog);
    }
    const kindLabels={payment:'Payment reminder',bill:'Bill reminder',subscription:'Subscription reminder',custom:'Custom reminder'};
    dialog.querySelector('.reminder-alert-kind').textContent=kindLabels[reminder.kind]||'Scheduled reminder';
    dialog.querySelector('.reminder-alert-title').textContent=reminder.title;
    dialog.querySelector('.reminder-alert-description').textContent=reminder.notes||'Your scheduled reminder is due now.';
    const amount=dialog.querySelector('.reminder-alert-amount');amount.textContent=reminder.amount?(window.FolioFormat?FolioFormat.money(reminder.amount,0):`Nrs ${new Intl.NumberFormat('en-IN').format(reminder.amount)}`):'';amount.hidden=!reminder.amount;
    dialog.querySelector('.reminder-alert-dismiss').onclick=()=>dialog.close();
    dialog.querySelector('.reminder-alert-snooze').onclick=()=>{
      const target=reminders.find(item=>item.id===reminder.id);
      if(target){
        target.dueAt=new Date(Date.now()+60*60*1000).toISOString();
        target.enabled=true;
        target.delivered=false;
        persist();
        window.dispatchEvent(new CustomEvent('folio-reminders-changed',{detail:reminders}));
      }
      dialog.close();
    };
    const openBtn=dialog.querySelector('.reminder-alert-open');
    if(reminder.sourceKey==='daily-evening-record'){
      openBtn.textContent='Record transactions';
      openBtn.onclick=()=>{dialog.close();window.location.assign('transactions.html');};
    }else if(reminder.sourceKey==='daily-morning-brief'){
      openBtn.textContent='Open net worth';
      openBtn.onclick=()=>{dialog.close();window.location.assign('net-worth.html');};
    }else{
      openBtn.textContent='View reminders';
      openBtn.onclick=()=>{dialog.close();window.location.assign('reminders.html');};
    }
    activeAlert=dialog;
    if(!dialog.open)dialog.showModal();
  }
  function notify(reminder){
    let sent=false;
    if('Notification' in window&&Notification.permission==='granted'){
      try{
        const kindLabels={payment:'Payment',bill:'Bill',subscription:'Subscription',custom:'Custom reminder'};
        const details=[kindLabels[reminder.kind]||'Scheduled reminder',reminder.amount?(window.FolioFormat?FolioFormat.money(reminder.amount,0):`Nrs ${new Intl.NumberFormat('en-IN').format(reminder.amount)}`):'',reminder.notes||''].filter(Boolean).join(' · ');
        const notification=new Notification(reminder.title,{body:details,tag:`folio-${reminder.id}`});
        notification.onclick=()=>{window.focus();notification.close();};sent=true;
      }catch{}
    }
    showInApp(reminder);
    return sent;
  }
  function emergencyFundNotice(reminder){
    let goals=[];try{const saved=JSON.parse(localStorage.getItem(`${FolioAccounts.dataKey()}-goals`));if(Array.isArray(saved))goals=saved;}catch{}
    const fund=goals.find(goal=>goal.type==='emergency');if(!fund)return false;
    const target=Number(fund.target)||0,saved=Number(fund.saved)||0;
    if(target<=0||saved>=target)return false;
    reminder.title='Emergency fund is below its six-month income target';reminder.amount=target-saved;reminder.notes=`Your emergency fund has ${new Intl.NumberFormat('en-IN').format(saved)} saved. Add ${new Intl.NumberFormat('en-IN').format(target-saved)} to reach six months of average recorded income.`;
    return true;
  }
  function checkDue(){
    const now=Date.now();let changed=false;
    for(const reminder of reminders){
      if(!reminder.enabled||!reminder.dueAt)continue;
      const due=new Date(reminder.dueAt).getTime();if(!Number.isFinite(due)||due>now)continue;
      let shouldNotify=true;
      if(reminder.goalReminder==='emergency-fund')shouldNotify=emergencyFundNotice(reminder);
      else if(reminder.sourceKey==='daily-morning-brief')shouldNotify=prepareMorningBrief(reminder);
      else if(reminder.sourceKey==='daily-evening-record')shouldNotify=prepareEveningRecord(reminder);
      if(shouldNotify)notify(reminder);reminder.lastNotifiedAt=new Date(now).toISOString();changed=true;
      if(reminder.repeat&&reminder.repeat!=='none'){
        let next=new Date(reminder.dueAt);let guard=0;do{next=nextDate(next,reminder.repeat,reminder.salaryDay);guard++;}while(next.getTime()<=now&&guard<500);
        reminder.dueAt=next.toISOString();
      }else{reminder.enabled=false;reminder.delivered=true;}
    }
    if(changed){persist();window.dispatchEvent(new CustomEvent('folio-reminders-changed',{detail:reminders}));}
  }
  window.addEventListener('folio-reminders-changed',event=>{if(Array.isArray(event.detail))reminders=event.detail;});
  window.addEventListener('folio-finance-updated',ensureDailyRoutines);
  window.addEventListener('folio-preferences-updated',ensureDailyRoutines);
  window.addEventListener('storage',event=>{if(event.key===key){try{reminders=JSON.parse(event.newValue)||[];}catch{reminders=[];}}});
  ensureDailyRoutines();
  checkDue();window.setInterval(checkDue,15000);
})();
