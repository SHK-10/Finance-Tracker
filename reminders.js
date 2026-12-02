(() => {
  const $=id=>document.getElementById(id);
  const key=`${FolioAccounts.dataKey()}-reminders`;
  const kindLabels={payment:'Payment',bill:'Bill',subscription:'Subscription',custom:'Custom reminder'};
  const repeatLabels={none:'Does not repeat',daily:'Every day',weekly:'Every week',monthly:'Every month',yearly:'Every year'};
  const TEMPLATES={
    'bill-utilities':{title:'Electricity & internet bill',kind:'bill',repeat:'monthly',notes:'Monthly utility payment'},
    'bill-rent':{title:'Monthly rent payment',kind:'bill',repeat:'monthly',notes:'Home or apartment rent'},
    'emi-due':{title:'Monthly loan EMI',kind:'payment',repeat:'monthly',notes:'Loan installment due'},
    'insurance':{title:'Health / life insurance premium',kind:'payment',repeat:'yearly',notes:'Policy renewal check'}
  };
  let reminders=[];
  try{const saved=JSON.parse(localStorage.getItem(key));if(Array.isArray(saved))reminders=saved;}catch{}
  const money=value=>window.FolioFormat?FolioFormat.money(value):`Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)}`;
  const localDateKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const formatDate=value=>{const d=new Date(value);if(window.FolioCalendar&&window.FolioFormat?.isBS())return `${FolioCalendar.formatDate(d,'long')} · ${d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}`;return d.toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});};
  function save(){localStorage.setItem(key,JSON.stringify(reminders));window.dispatchEvent(new CustomEvent('folio-reminders-changed',{detail:reminders}));render();}
  function localInputValue(date){const offset=date.getTimezoneOffset()*60000;return new Date(date.getTime()-offset).toISOString().slice(0,16);}
  function countdownBadge(reminder){
    if(!reminder.enabled)return {text:reminder.delivered?'Sent':'Completed',tone:'done'};
    const diffMs=new Date(reminder.dueAt).getTime()-Date.now();
    if(diffMs<=0)return {text:'Due now',tone:'over'};
    const hours=diffMs/3600000;
    if(hours<24){
      const sameDay=new Date(reminder.dueAt).toDateString()===new Date().toDateString();
      return {text:sameDay?(hours<2?'Due soon':'Today'):'Tomorrow',tone:'soon'};
    }
    const days=Math.ceil(diffMs/86400000);
    if(days===1)return {text:'Tomorrow',tone:'soon'};
    if(days<=7)return {text:`In ${days} days`,tone:'soon'};
    return {text:`In ${days} days`,tone:'ok'};
  }
  function updateDueBsHint(){
    const hint=$('reminderDueBsHint');if(!hint)return;
    const raw=$('reminderDue')?.value;
    if(!raw){hint.textContent='';return;}
    const d=new Date(raw);
    if(Number.isNaN(d.getTime())||!window.FolioCalendar){hint.textContent='';return;}
    const time=d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
    hint.textContent=window.FolioFormat?.isBS()
      ?`BS: ${FolioCalendar.formatDate(d,'long')} · ${time}`
      :`${FolioCalendar.formatOpposite(d)} · ${time}`;
  }
  function advanceDue(date,repeat){
    const next=new Date(date);
    if(repeat==='daily')next.setDate(next.getDate()+1);
    else if(repeat==='weekly')next.setDate(next.getDate()+7);
    else if(repeat==='monthly')next.setMonth(next.getMonth()+1);
    else if(repeat==='yearly')next.setFullYear(next.getFullYear()+1);
    return next;
  }
  function logReminderPayment(reminder){
    const amount=Number(reminder.amount)||0;
    if(!(amount>0))return;
    const dataKey=FolioAccounts.dataKey();
    let finance={};try{finance=JSON.parse(localStorage.getItem(dataKey))||{};}catch{}
    if(!Array.isArray(finance.transactions))finance.transactions=[];
    const cat=reminder.kind==='subscription'?'Entertainment':(reminder.kind==='bill'?'Housing':'Other');
    finance.transactions.unshift({
      id:`reminder-pay-${crypto.randomUUID()}`,
      name:reminder.title,
      amount,
      type:'expense',
      category:cat,
      date:localDateKey(new Date()),
      notes:reminder.notes||'Logged from Reminders',
      tags:['Reminder payment'],
      source:'reminder'
    });
    localStorage.setItem(dataKey,JSON.stringify(finance));
    window.dispatchEvent(new CustomEvent('folio-finance-updated',{detail:finance}));
    if(reminder.repeat&&reminder.repeat!=='none'){
      reminder.dueAt=advanceDue(reminder.dueAt,reminder.repeat).toISOString();
      reminder.delivered=false;
    }else{
      reminder.enabled=false;
      reminder.delivered=true;
    }
    save();
  }
  function readWorkspaceObligations(){
    const dataKey=FolioAccounts.dataKey(),items=[];
    let recurring=[],loans=[];
    try{const r=JSON.parse(localStorage.getItem(`${dataKey}-recurring`));if(Array.isArray(r))recurring=r;}catch{}
    try{const l=JSON.parse(localStorage.getItem(`${dataKey}-debt-tracker`));if(Array.isArray(l))loans=l;}catch{}
    const existingKeys=new Set(reminders.filter(r=>r.enabled).map(r=>r.sourceKey||String(r.title||'').toLowerCase()));
    const now=new Date(),horizon=new Date(now.getFullYear(),now.getMonth(),now.getDate()+35);
    for(const rec of recurring){
      if(!rec||rec.active===false||rec.type==='income'||!rec.nextDue)continue;
      const dueDate=new Date(`${rec.nextDue}T09:00:00`);
      if(Number.isNaN(dueDate.getTime())||dueDate>horizon)continue;
      const srcKey=`recurring:${rec.id}`;
      if(existingKeys.has(srcKey)||existingKeys.has(String(rec.name||'').toLowerCase()))continue;
      items.push({
        sourceKey:srcKey,
        title:rec.name||'Recurring payment',
        kind:rec.category==='Entertainment'?'subscription':'bill',
        amount:Number(rec.amount)||0,
        dueDate,
        repeat:rec.frequency==='weekly'||rec.frequency==='monthly'||rec.frequency==='yearly'?rec.frequency:'monthly',
        meta:`Recurring · ${FolioCalendar?FolioCalendar.formatDate(rec.nextDue,'medium'):rec.nextDue}`
      });
    }
    for(const loan of loans){
      const balance=Number(loan?.currentBalance)||0,emi=Number(loan?.monthlyPayment)||0,dueDay=Number(loan?.dueDay)||0;
      if(balance<=0||emi<=0||dueDay<=0)continue;
      let year=now.getFullYear(),month=now.getMonth();
      let candidate=new Date(year,month,Math.min(dueDay,new Date(year,month+1,0).getDate()),9,0,0);
      if(candidate.getTime()<now.getTime()){
        month+=1;
        candidate=new Date(year,month,Math.min(dueDay,new Date(year,month+1,0).getDate()),9,0,0);
      }
      const srcKey=`loan:${loan.id}`;
      const title=`EMI · ${loan.name}`;
      if(existingKeys.has(srcKey)||existingKeys.has(title.toLowerCase()))continue;
      items.push({
        sourceKey:srcKey,
        title,
        kind:'payment',
        amount:emi,
        dueDate:candidate,
        repeat:'monthly',
        meta:`Loan EMI · ${FolioCalendar?FolioCalendar.formatDate(candidate,'medium'):`Due day ${dueDay}`}`
      });
    }
    return items.sort((a,b)=>a.dueDate-b.dueDate);
  }
  function renderObligations(){
    const panel=$('reminderObligationsPanel'),list=$('reminderObligationsList');
    if(!panel||!list)return;
    const obligations=readWorkspaceObligations();
    list.replaceChildren();
    panel.hidden=obligations.length===0;
    for(const item of obligations){
      const row=document.createElement('div');row.className='reminder-obligation-row';
      const info=document.createElement('div');info.className='reminder-obligation-copy';
      const title=document.createElement('strong');title.textContent=item.title;
      const meta=document.createElement('small');meta.textContent=`${item.meta} · ${money(item.amount)}`;
      info.append(title,meta);
      const btn=document.createElement('button');btn.type='button';btn.className='secondary-btn';btn.textContent='＋ Remind me';
      btn.addEventListener('click',()=>{
        const due=item.dueDate.getTime()<=Date.now()?new Date(Date.now()+60*60*1000):item.dueDate;
        reminders.push({
          id:crypto.randomUUID(),
          title:item.title,
          kind:item.kind,
          amount:item.amount,
          dueAt:due.toISOString(),
          repeat:item.repeat,
          notes:`Synced from ${item.sourceKey.startsWith('loan:')?'EMI & loan tracker':'Recurring transactions'}`,
          sourceKey:item.sourceKey,
          enabled:true,
          delivered:false,
          createdAt:new Date().toISOString()
        });
        save();
      });
      row.append(info,btn);list.append(row);
    }
  }
  function setPermissionStatus(){
    const button=$('notificationPermission'),status=$('notificationStatus'),testBtn=$('testNotificationButton');
    if(!('Notification' in window)){status.textContent='This browser does not support desktop notifications. In-app alerts still work while Folio is open.';button.disabled=true;button.textContent='Not supported';if(testBtn)testBtn.hidden=true;return;}
    if(Notification.permission==='granted'){status.textContent='Notifications are enabled for this browser.';button.textContent='Notifications enabled';button.disabled=true;if(testBtn)testBtn.hidden=false;}
    else if(Notification.permission==='denied'){status.textContent='Notifications are blocked. Change this site’s notification permission in your browser settings.';button.textContent='Blocked in browser';button.disabled=true;if(testBtn)testBtn.hidden=true;}
    else{status.textContent='Allow notifications so Folio can alert you when a reminder is due.';button.textContent='Enable notifications';button.disabled=false;if(testBtn)testBtn.hidden=true;}
  }
  function renderDailyRoutines(){
    const api=window.FolioDailyReminders;
    if(!api)return;
    const settings=api.readRoutineSettings();
    if($('morningRoutineToggle'))$('morningRoutineToggle').checked=settings.dailyMorningEnabled;
    if($('eveningRoutineToggle'))$('eveningRoutineToggle').checked=settings.dailyEveningEnabled;
    if($('morningRoutinePreview')){
      if(typeof api.formatMorningBriefCopy==='function'){
        $('morningRoutinePreview').textContent=api.formatMorningBriefCopy().text;
      }else{
        const m=api.computeMorningSnapshot();
        $('morningRoutinePreview').textContent=`Safe to spend today: ${money(m.safeDaily)} · Overall balance: ${money(m.netWorth)}.`;
      }
    }
    if($('eveningRoutinePreview')){
      const e=api.computeEveningSnapshot();
      $('eveningRoutinePreview').textContent=e.count>0
        ?`Today’s log: ${e.count} ${e.count===1?'entry':'entries'} (${money(e.todayIncome)} in, ${money(e.todayExpense)} out). Next check-in at 9:00 PM.`
        :'No transactions logged today yet. Reminds you at 9:00 PM daily to log the whole day.';
    }
  }
  function render(){
    try{const latest=JSON.parse(localStorage.getItem(key));if(Array.isArray(latest))reminders=latest;}catch{}
    renderDailyRoutines();
    const enabled=reminders.filter(item=>item.enabled),repeat=enabled.filter(item=>item.repeat&&item.repeat!=='none');
    const upcomingAmount=enabled.reduce((sum,item)=>sum+(Number(item.amount)||0),0);
    $('upcomingCount').textContent=enabled.length;$('repeatingCount').textContent=repeat.length;
    if($('upcomingAmountTotal'))$('upcomingAmountTotal').textContent=money(upcomingAmount);
    const next=[...enabled].sort((a,b)=>new Date(a.dueAt)-new Date(b.dueAt))[0];
    $('nextReminderDate').textContent=next?(window.FolioCalendar?FolioCalendar.formatDate(next.dueAt,'short'):new Date(next.dueAt).toLocaleDateString('en-US',{month:'short',day:'numeric'})):'—';
    $('nextReminderTitle').textContent=next?.title||'Nothing scheduled yet';
    const filter=$('reminderFilter').value,kindFilter=$('reminderKindFilter')?.value||'all';
    const visible=reminders.filter(item=>(filter==='all'||(filter==='completed'?(!item.enabled):item.enabled))&&(kindFilter==='all'||item.kind===kindFilter)).sort((a,b)=>{
      if(a.enabled!==b.enabled)return a.enabled?-1:1;
      return new Date(a.dueAt)-new Date(b.dueAt);
    });
    const host=$('reminderList');host.innerHTML='';$('reminderEmpty').hidden=visible.length>0;
    for(const reminder of visible){
      const card=document.createElement('article');card.className=`reminder-card${reminder.enabled?'':' reminder-card-done'}`;
      const badge=countdownBadge(reminder);
      const canPayLog=reminder.enabled&&Number(reminder.amount)>0&&reminder.kind!=='custom';
      card.innerHTML=`<span class="reminder-type-icon">${window.FolioIcons?FolioIcons.svg('reminders',16):'♧'}</span><div class="reminder-card-main"><div class="reminder-card-title-row"><h3 class="reminder-card-title"></h3><span class="reminder-status reminder-status-${badge.tone}"></span></div><div class="reminder-card-meta"><span class="reminder-due"></span><span class="reminder-repeat"></span><span class="reminder-kind"></span></div><p class="reminder-note"></p></div><div class="reminder-card-amount"></div><div class="reminder-card-actions">${canPayLog?'<button type="button" class="reminder-pay-log">Mark paid &amp; log</button>':''}${reminder.enabled?'<button type="button" class="reminder-snooze">Snooze +1d</button>':''}<button type="button" class="reminder-edit">Edit</button><button type="button" class="reminder-complete"></button><button type="button" class="reminder-delete" aria-label="Delete reminder">Delete</button></div>`;
      card.querySelector('.reminder-card-title').textContent=reminder.title;
      card.querySelector('.reminder-status').textContent=badge.text;
      card.querySelector('.reminder-due').textContent=formatDate(reminder.dueAt);
      card.querySelector('.reminder-repeat').textContent=repeatLabels[reminder.repeat]||repeatLabels.none;
      card.querySelector('.reminder-kind').textContent=kindLabels[reminder.kind]||kindLabels.custom;
      card.querySelector('.reminder-note').textContent=reminder.notes||'';
      card.querySelector('.reminder-card-amount').textContent=Number(reminder.amount)>0?money(Number(reminder.amount)):'';
      card.querySelector('.reminder-note').hidden=!reminder.notes;
      if(canPayLog)card.querySelector('.reminder-pay-log').addEventListener('click',()=>logReminderPayment(reminder));
      if(reminder.enabled)card.querySelector('.reminder-snooze').addEventListener('click',()=>{reminder.dueAt=new Date(Math.max(Date.now(),new Date(reminder.dueAt).getTime())+24*60*60*1000).toISOString();reminder.delivered=false;save();});
      card.querySelector('.reminder-edit').addEventListener('click',()=>openReminder(reminder));
      const complete=card.querySelector('.reminder-complete');complete.textContent=reminder.enabled?'Mark complete':'Reopen';
      complete.addEventListener('click',()=>{
        reminder.enabled=!reminder.enabled;reminder.delivered=false;
        if(reminder.sourceKey==='daily-morning-brief')window.FolioDailyReminders?.setRoutine('morning',reminder.enabled);
        else if(reminder.sourceKey==='daily-evening-record')window.FolioDailyReminders?.setRoutine('evening',reminder.enabled);
        else save();
      });
      card.querySelector('.reminder-delete').addEventListener('click',()=>{
        reminders=reminders.filter(item=>item.id!==reminder.id);save();
        if(reminder.sourceKey==='daily-morning-brief')window.FolioDailyReminders?.setRoutine('morning',false);
        else if(reminder.sourceKey==='daily-evening-record')window.FolioDailyReminders?.setRoutine('evening',false);
      });
      host.appendChild(card);
    }
    renderObligations();
  }
  function openReminder(reminder=null,templateKey=null){
    $('reminderForm').reset();$('reminderId').value=reminder?.id||'';
    const tpl=templateKey?TEMPLATES[templateKey]:null;
    $('reminderTitle').value=reminder?.title||tpl?.title||'';$('reminderKind').value=reminder?.kind||tpl?.kind||'payment';$('reminderAmount').value=reminder?.amount||'';$('reminderNotes').value=reminder?.notes||tpl?.notes||'';$('reminderRepeat').value=reminder?.repeat||tpl?.repeat||'none';
    const due=reminder?new Date(reminder.dueAt):new Date(Date.now()+(tpl?24:1)*60*60*1000);if(!reminder){due.setHours(tpl?9:due.getHours(),0,0,0);}
    $('reminderDue').value=localInputValue(due);$('reminderDue').min=localInputValue(new Date());$('reminderDialogTitle').textContent=reminder?'Edit reminder':'Create a reminder';
    if($('reminderDialogPresets'))$('reminderDialogPresets').hidden=!!reminder;
    updateDueBsHint();
    $('reminderDialog').showModal();
  }
  $('todayLabel').textContent=new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  const applyTheme=theme=>{document.documentElement.dataset.theme=theme;const dark=theme==='dark';if(window.FolioIcons)FolioIcons.setThemeIcon($('themeIcon'),dark);else $('themeIcon').textContent=dark?'☀':'☾';$('themeToggle').setAttribute('aria-label',dark?'Turn on light mode':'Turn on dark mode');$('themeToggle').title=dark?'Turn on light mode':'Turn on dark mode';document.querySelector('meta[name="theme-color"]').content=dark?'#0f1311':'#f6f7f5';};
  applyTheme(localStorage.getItem('folio-theme')==='dark'?'dark':'light');
  $('themeToggle').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';localStorage.setItem('folio-theme',next);applyTheme(next);});
  $('newReminderButton').addEventListener('click',()=>openReminder(null));
  $('emptyNewReminderBtn')?.addEventListener('click',()=>openReminder(null));
  $('morningRoutineToggle')?.addEventListener('change',()=>{window.FolioDailyReminders?.setRoutine('morning',$('morningRoutineToggle').checked);renderDailyRoutines();});
  $('eveningRoutineToggle')?.addEventListener('change',()=>{window.FolioDailyReminders?.setRoutine('evening',$('eveningRoutineToggle').checked);renderDailyRoutines();});
  $('previewMorningBrief')?.addEventListener('click',()=>window.FolioDailyReminders?.preview('morning'));
  $('previewEveningRecord')?.addEventListener('click',()=>window.FolioDailyReminders?.preview('evening'));
  document.querySelectorAll('[data-reminder-template]').forEach(btn=>btn.addEventListener('click',()=>openReminder(null,btn.dataset.reminderTemplate)));
  $('reminderDue')?.addEventListener('input',updateDueBsHint);
  $('reminderDue')?.addEventListener('change',updateDueBsHint);
  $('reminderFilter').addEventListener('change',render);
  $('reminderKindFilter')?.addEventListener('change',render);
  $('notificationPermission').addEventListener('click',async()=>{if(!('Notification' in window))return;try{await Notification.requestPermission();}catch{}setPermissionStatus();});
  $('testNotificationButton')?.addEventListener('click',()=>{
    if(!('Notification' in window)||Notification.permission!=='granted')return;
    try{new Notification('Folio test reminder',{body:'Desktop alerts are working on this browser.'});}catch{}
  });
  $('reminderForm').addEventListener('submit',event=>{
    event.preventDefault();const id=$('reminderId').value,due=new Date($('reminderDue').value);if(Number.isNaN(due.getTime())||due.getTime()<=Date.now()){alert('Choose a reminder time in the future.');return;}
    const data={title:$('reminderTitle').value.trim(),kind:$('reminderKind').value,amount:Math.max(0,Number($('reminderAmount').value)||0),dueAt:due.toISOString(),repeat:$('reminderRepeat').value,notes:$('reminderNotes').value.trim(),enabled:true,delivered:false};if(!data.title)return;
    if(id){const item=reminders.find(reminder=>reminder.id===id);if(item)Object.assign(item,data);}
    else reminders.push({id:crypto.randomUUID(),...data,createdAt:new Date().toISOString()});
    save();$('reminderDialog').close();
  });
  document.querySelectorAll('[data-reminder-close]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
  $('reminderDialog').addEventListener('click',event=>{if(event.target===$('reminderDialog'))$('reminderDialog').close();});
  window.addEventListener('folio-reminders-changed',event=>{if(Array.isArray(event.detail))reminders=event.detail;render();});
  window.addEventListener('folio-recurring-changed',renderObligations);
  window.addEventListener('folio-debts-updated',renderObligations);
  window.addEventListener('folio-preferences-updated',()=>{render();updateDueBsHint();});
  window.addEventListener('storage',event=>{if(event.key===key){try{reminders=JSON.parse(event.newValue)||[];}catch{reminders=[];}render();}});
  function setMobileMenu(open){$('sidebar').classList.toggle('open',open);$('mobileBackdrop').hidden=!open;$('mobileMenu').setAttribute('aria-expanded',String(open));}
  $('mobileMenu').addEventListener('click',()=>setMobileMenu(!$('sidebar').classList.contains('open')));$('mobileBackdrop').addEventListener('click',()=>setMobileMenu(false));document.addEventListener('keydown',event=>{if(event.key==='Escape')setMobileMenu(false);});
  document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link=>link.addEventListener('click',()=>setMobileMenu(false)));
  setPermissionStatus();render();
})();
