(() => {
  const LIST_KEY='folio-accounts-v1';
  const ACTIVE_KEY='folio-active-account-v1';
  const DATA_PREFIX='folio-finance-v1-';
  const PREFS_KEY='folio-preferences-v1';
  const CURRENCY_PRESETS={
    NPR:{code:'NPR',symbol:'Nrs',locale:'en-IN',label:'Nepalese Rupee (Nrs)'},
    USD:{code:'USD',symbol:'$',locale:'en-US',label:'US Dollar ($)'},
    INR:{code:'INR',symbol:'₹',locale:'en-IN',label:'Indian Rupee (₹)'},
    EUR:{code:'EUR',symbol:'€',locale:'en-US',label:'Euro (€)'},
    GBP:{code:'GBP',symbol:'£',locale:'en-GB',label:'British Pound (£)'},
    AUD:{code:'AUD',symbol:'A$',locale:'en-AU',label:'Australian Dollar (A$)'}
  };
  let accounts;
  try { accounts=JSON.parse(localStorage.getItem(LIST_KEY)); } catch { accounts=null; }
  if(!Array.isArray(accounts)||!accounts.length) accounts=[{id:'personal',name:'Personal'},{id:'family',name:'Family'}];
  if(!accounts.some(account=>account.id==='personal')) accounts.unshift({id:'personal',name:'Personal'});
  if(!accounts.some(account=>account.id==='family')) accounts.push({id:'family',name:'Family'});
  const legacy=localStorage.getItem('folio-finance-v1');
  if(legacy&&!localStorage.getItem(`${DATA_PREFIX}personal`)) localStorage.setItem(`${DATA_PREFIX}personal`,legacy);
  localStorage.setItem(LIST_KEY,JSON.stringify(accounts));
  let activeId=localStorage.getItem(ACTIVE_KEY);
  if(!accounts.some(account=>account.id===activeId)) { activeId='personal'; localStorage.setItem(ACTIVE_KEY,activeId); }
  window.FolioAccounts={
    list:()=>accounts,
    currentId:()=>activeId,
    current:()=>accounts.find(account=>account.id===activeId)||accounts[0],
    dataKey:(id=activeId)=>`${DATA_PREFIX}${id}`,
    setActive(id){ if(accounts.some(account=>account.id===id)){activeId=id;localStorage.setItem(ACTIVE_KEY,id);} },
    add(name){
      const clean=name.trim().slice(0,32);
      if(!clean) return null;
      const id=`account-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
      const account={id,name:clean};accounts.push(account);localStorage.setItem(LIST_KEY,JSON.stringify(accounts));
      localStorage.setItem(`${DATA_PREFIX}${id}`,JSON.stringify({transactions:[],budgets:[]}));
      return account;
    },
    rename(id,name){
      const clean=String(name||'').trim().slice(0,32);
      const target=accounts.find(account=>account.id===id);
      if(!clean||!target) return false;
      target.name=clean;
      localStorage.setItem(LIST_KEY,JSON.stringify(accounts));
      return true;
    },
    remove(id){
      if(id==='personal'||id==='family') return false;
      if(!accounts.some(account=>account.id===id)) return false;
      accounts=accounts.filter(account=>account.id!==id);
      localStorage.setItem(LIST_KEY,JSON.stringify(accounts));
      const prefix=`${DATA_PREFIX}${id}`;
      for(let i=localStorage.length-1;i>=0;i--){
        const k=localStorage.key(i);
        if(k&&(k===prefix||k.startsWith(`${prefix}-`)||k===`folio-demo-seeded-${id}`)) localStorage.removeItem(k);
      }
      if(activeId===id){ activeId='personal'; localStorage.setItem(ACTIVE_KEY,activeId); }
      return true;
    }
  };

  function readPrefs(){
    try{
      const saved=JSON.parse(localStorage.getItem(PREFS_KEY))||{};
      const code=CURRENCY_PRESETS[saved.currencyCode]?saved.currencyCode:'NPR';
      const base=CURRENCY_PRESETS[code];
      return {
        currencyCode:saved.currencyCode==='CUSTOM'?'CUSTOM':code,
        currencySymbol:String(saved.currencySymbol||base.symbol).trim().slice(0,8)||'Nrs',
        locale:saved.locale==='en-US'||saved.locale==='en-IN'||saved.locale==='en-GB'||saved.locale==='en-AU'?saved.locale:base.locale,
        calendar:saved.calendar==='AD'?'AD':'BS',
        stealthMode:saved.stealthMode===true,
        stealthOnStartup:saved.stealthOnStartup===true
      };
    }catch{
      return {currencyCode:'NPR',currencySymbol:'Nrs',locale:'en-IN',calendar:'BS',stealthMode:false,stealthOnStartup:false};
    }
  }
  try{
    const initialPrefs=readPrefs();
    if(initialPrefs.stealthOnStartup&&typeof sessionStorage!=='undefined'&&sessionStorage.getItem('folio-stealth-session-init')!=='1'){
      sessionStorage.setItem('folio-stealth-session-init','1');
      if(!initialPrefs.stealthMode){
        localStorage.setItem(PREFS_KEY,JSON.stringify({...initialPrefs,stealthMode:true}));
      }
    }
  }catch{}
  const syncStealthAttr=stealth=>{try{if(document?.documentElement)document.documentElement.dataset.stealth=stealth?'true':'false';}catch{}};
  syncStealthAttr(readPrefs().stealthMode);
  window.FolioFormat={
    presets:CURRENCY_PRESETS,
    get:readPrefs,
    set(next){
      const current=readPrefs();
      const merged={...current,...next};
      localStorage.setItem(PREFS_KEY,JSON.stringify(merged));
      syncStealthAttr(merged.stealthMode===true);
      window.dispatchEvent(new CustomEvent('folio-preferences-updated',{detail:merged}));
      return merged;
    },
    calendar:()=>readPrefs().calendar,
    isBS:()=>readPrefs().calendar==='BS',
    isStealth:()=>readPrefs().stealthMode===true,
    symbol:()=>readPrefs().currencySymbol,
    moneyExact(value,decimals=2){
      const {currencySymbol,locale}=readPrefs();
      const amount=Number(value)||0;
      const formatted=new Intl.NumberFormat(locale,{maximumFractionDigits:decimals,minimumFractionDigits:decimals}).format(amount);
      return `${currencySymbol}\u00a0${formatted}`;
    },
    money(value,decimals=2){
      const {currencySymbol,stealthMode}=readPrefs();
      if(stealthMode)return `${currencySymbol}\u00a0•••••`;
      return this.moneyExact(value,decimals);
    },
    shortMoney(value){
      const {currencySymbol,stealthMode}=readPrefs();
      if(stealthMode)return `${currencySymbol} •••`;
      const n=Number(value)||0;
      const short=n>=1000000?`${(n/1000000).toFixed(n%1000000?1:0)}m`:n>=1000?`${(n/1000).toFixed(n%1000?1:0)}k`:Math.round(n);
      return `${currencySymbol} ${short}`;
    }
  };

  (() => {
    const BS_MONTHS=['Baisakh','Jestha','Ashadh','Shrawan','Bhadra','Ashwin','Kartik','Mangsir','Poush','Magh','Falgun','Chaitra'];
    const BS_MONTHS_SHORT=['Bai','Jes','Ash','Shr','Bha','Asw','Kar','Man','Pou','Mag','Fal','Cha'];
    const WEEKDAYS_SHORT=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const ANCHOR_BS_YEAR=2075;
    const ANCHOR_AD_UTC=Date.UTC(2018,3,14);
    const BS_TABLE={
      2075:[31,31,32,31,31,31,30,29,30,29,30,30],
      2076:[31,32,31,32,31,30,30,30,29,29,30,30],
      2077:[31,32,31,32,31,30,30,30,29,30,29,31],
      2078:[31,31,31,32,31,31,30,29,30,29,30,30],
      2079:[31,31,32,31,31,31,30,29,30,29,30,30],
      2080:[31,32,31,32,31,30,30,30,29,29,30,30],
      2081:[31,32,31,32,31,30,30,30,29,30,29,31],
      2082:[31,31,32,31,31,31,30,29,30,29,30,30],
      2083:[31,31,32,31,31,31,30,29,30,29,30,30],
      2084:[31,31,32,31,31,30,30,30,29,30,30,30],
      2085:[31,32,31,32,30,31,30,30,29,30,30,30],
      2086:[31,31,32,31,31,30,30,30,29,30,30,30]
    };
    const isAdLeap=y=>(y%4===0&&y%100!==0)||y%400===0;
    function getMonthLengths(bsYear){
      if(BS_TABLE[bsYear])return BS_TABLE[bsYear];
      const chaitra=isAdLeap(bsYear-56)?31:30;
      return [31,31,32,31,31,30,30,30,29,30,29,chaitra];
    }
    const yearDays=y=>getMonthLengths(y).reduce((a,b)=>a+b,0);
    function parseToUtc(input){
      if(typeof input==='number'&&Number.isFinite(input))return input;
      if(input instanceof Date){
        if(Number.isNaN(input.getTime()))return null;
        return Date.UTC(input.getFullYear(),input.getMonth(),input.getDate());
      }
      const str=String(input||'').trim();
      const match=str.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if(match)return Date.UTC(Number(match[1]),Number(match[2])-1,Number(match[3]));
      const d=new Date(str);
      if(Number.isNaN(d.getTime()))return null;
      return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
    }
    function adIsoFromUtc(utc){
      const d=new Date(utc);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`;
    }
    function adToBs(input){
      const utc=parseToUtc(input);
      if(utc==null)return null;
      let diff=Math.round((utc-ANCHOR_AD_UTC)/86400000);
      let year=ANCHOR_BS_YEAR;
      if(diff>=0){
        while(true){
          const span=yearDays(year);
          if(diff<span)break;
          diff-=span;year++;
        }
      }else{
        while(diff<0){
          year--;
          diff+=yearDays(year);
        }
      }
      const lengths=getMonthLengths(year);
      let month=1;
      for(let i=0;i<12;i++){
        if(diff<lengths[i]){month=i+1;break;}
        diff-=lengths[i];
      }
      const day=diff+1;
      const weekday=new Date(utc).getUTCDay();
      return {
        year,month,day,weekday,
        weekdayShort:WEEKDAYS_SHORT[weekday],
        monthName:BS_MONTHS[month-1],
        shortMonth:BS_MONTHS_SHORT[month-1],
        iso:`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`
      };
    }
    function bsToAdUtc(bsYear,bsMonth,bsDay){
      const y=Math.trunc(Number(bsYear)||ANCHOR_BS_YEAR);
      const m=Math.min(12,Math.max(1,Math.trunc(Number(bsMonth)||1)));
      const lengths=getMonthLengths(y);
      const d=Math.min(lengths[m-1],Math.max(1,Math.trunc(Number(bsDay)||1)));
      let days=0;
      if(y>=ANCHOR_BS_YEAR){
        for(let cur=ANCHOR_BS_YEAR;cur<y;cur++)days+=yearDays(cur);
      }else{
        for(let cur=y;cur<ANCHOR_BS_YEAR;cur++)days-=yearDays(cur);
      }
      for(let i=0;i<m-1;i++)days+=lengths[i];
      days+=d-1;
      return ANCHOR_AD_UTC+days*86400000;
    }
    function bsToAdIso(bsYear,bsMonth,bsDay){
      return adIsoFromUtc(bsToAdUtc(bsYear,bsMonth,bsDay));
    }
    function formatDate(input,style='medium'){
      const utc=parseToUtc(input);
      if(utc==null)return '';
      if(window.FolioFormat.isBS()){
        const bs=adToBs(utc);
        if(!bs)return '';
        if(style==='weekday')return `${bs.weekdayShort}, ${bs.monthName} ${bs.day}, ${bs.year} BS`;
        if(style==='long')return `${bs.monthName} ${bs.day}, ${bs.year} BS`;
        if(style==='short')return `${bs.shortMonth} ${bs.day}`;
        if(style==='month')return `${bs.monthName} ${bs.year}`;
        if(style==='monthShort')return `${bs.shortMonth} '${String(bs.year).slice(-2)}`;
        return `${bs.shortMonth} ${bs.day}, ${bs.year}`;
      }
      const d=new Date(utc);
      if(style==='weekday')return d.toLocaleDateString('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});
      if(style==='long')return d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
      if(style==='short')return d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
      if(style==='month')return d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',year:'numeric'});
      if(style==='monthShort')return d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',year:'2-digit'});
      return d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
    }
    function formatOpposite(input){
      const utc=parseToUtc(input);
      if(utc==null)return '';
      if(window.FolioFormat.isBS()){
        const d=new Date(utc);
        return `${d.toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})} AD`;
      }
      const bs=adToBs(utc);
      return bs?`${bs.monthName} ${bs.day}, ${bs.year} BS`:'';
    }
    function enhanceDateInput(input){
      if(!input||input.tagName!=='INPUT'||input.type!=='date'||input.dataset.bsSkip==='true')return;
      let wrap=input.nextElementSibling;
      if(!wrap||!wrap.classList.contains('bs-date-assist')){
        wrap=document.createElement('div');
        wrap.className='bs-date-assist';
        const row=document.createElement('div');row.className='bs-date-selects';
        const yrSel=document.createElement('select');yrSel.className='select-control bs-sel-year';yrSel.setAttribute('aria-label','BS year');
        const moSel=document.createElement('select');moSel.className='select-control bs-sel-month';moSel.setAttribute('aria-label','BS month');
        const dySel=document.createElement('select');dySel.className='select-control bs-sel-day';dySel.setAttribute('aria-label','BS day');
        for(let y=2070;y<=2090;y++)yrSel.append(new Option(`${y} BS`,String(y)));
        BS_MONTHS.forEach((name,idx)=>moSel.append(new Option(name,String(idx+1))));
        const note=document.createElement('small');note.className='bs-date-note';
        row.append(yrSel,moSel,dySel);wrap.append(row,note);
        input.after(wrap);

        const populateDays=(y,m,selectedDay)=>{
          const maxDays=getMonthLengths(y)[m-1];
          dySel.replaceChildren();
          for(let d=1;d<=maxDays;d++)dySel.append(new Option(String(d),String(d)));
          dySel.value=String(Math.min(maxDays,Math.max(1,selectedDay)));
        };
        const syncFromAd=()=>{
          const isBS=window.FolioFormat.isBS();
          wrap.classList.toggle('is-bs',isBS);
          row.hidden=!isBS;
          const val=input.value||adIsoFromUtc(Date.UTC(new Date().getFullYear(),new Date().getMonth(),new Date().getDate()));
          const bs=adToBs(val);
          if(!bs){note.textContent='';return;}
          if(![...yrSel.options].some(o=>Number(o.value)===bs.year))yrSel.append(new Option(`${bs.year} BS`,String(bs.year)));
          yrSel.value=String(bs.year);
          moSel.value=String(bs.month);
          populateDays(bs.year,bs.month,bs.day);
          note.textContent=isBS
            ?(input.value?`AD: ${new Date(parseToUtc(input.value)).toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'})}`:'Select BS date above')
            :`BS: ${bs.monthName} ${bs.day}, ${bs.year}`;
        };
        const syncToAd=()=>{
          const y=Number(yrSel.value)||2083,m=Number(moSel.value)||1;
          populateDays(y,m,Number(dySel.value)||1);
          const iso=bsToAdIso(y,m,Number(dySel.value)||1);
          if(input.value!==iso){
            input.value=iso;
            input.dispatchEvent(new Event('input',{bubbles:true}));
            input.dispatchEvent(new Event('change',{bubbles:true}));
          }else syncFromAd();
        };
        yrSel.addEventListener('change',syncToAd);
        moSel.addEventListener('change',syncToAd);
        dySel.addEventListener('change',syncToAd);
        input.addEventListener('change',syncFromAd);
        input.addEventListener('input',syncFromAd);
        window.addEventListener('folio-preferences-updated',syncFromAd);
        wrap._syncFromAd=syncFromAd;
      }
      wrap._syncFromAd?.();
    }
    function enhanceAllDateInputs(root=document){
      root.querySelectorAll('input[type="date"]').forEach(enhanceDateInput);
    }
    if(typeof HTMLDialogElement!=='undefined'&&HTMLDialogElement.prototype?.showModal){
      const origShowModal=HTMLDialogElement.prototype.showModal;
      HTMLDialogElement.prototype.showModal=function(){
        origShowModal.call(this);
        enhanceAllDateInputs(this);
      };
    }
    window.FolioCalendar={
      MONTHS:BS_MONTHS,
      MONTHS_SHORT:BS_MONTHS_SHORT,
      daysInMonth:(y,m)=>getMonthLengths(y)[Math.min(11,Math.max(0,(Number(m)||1)-1))],
      adToBs,bsToAdIso,bsToAdDate:(y,m,d)=>new Date(bsToAdUtc(y,m,d)),
      formatDate,formatOpposite,
      formatToday:()=>formatDate(new Date(),'weekday'),
      enhanceDateInput,enhanceAllDateInputs
    };
  })();

  const ICON_PATHS={
    overview:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    transactions:'<path d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4"/>',
    accounts:'<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/><path d="M16 12h5"/>',
    budgets:'<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M21 12c0-4.97-4.03-9-9-9v9h9z"/>',
    goals:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    reminders:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    recurring:'<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    netWorth:'<path d="M3 20h18"/><path d="M5 20V9l7-5 7 5v11"/><path d="M9 20v-6h6v6"/>',
    analytics:'<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    debt:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/><path d="M6 15h4"/>',
    calculators:'<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>',
    settings:'<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    chevronDown:'<path d="m6 9 6 6 6-6"/>',
    moreVertical:'<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
    arrowDownLeft:'<path d="M17 7 7 17"/><path d="M17 17H7V7"/>',
    arrowUpRight:'<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
    arrowUp:'<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
    arrowRight:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    logOut:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    percent:'<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    trendingUp:'<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    trendingDown:'<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>',
    utensils:'<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    shopping:'<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    car:'<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
    home:'<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    film:'<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M17 3v18M3 7.5h4M3 12h18M3 16.5h4M17 7.5h4M17 16.5h4"/>',
    heart:'<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    briefcase:'<rect width="20" height="14" x="2" y="7" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    plane:'<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z"/>',
    book:'<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/>',
    banknote:'<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    landmark:'<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
    smartphone:'<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
    zap:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    tag:'<path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z"/><path d="M7 7h.01"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    minus:'<path d="M5 12h14"/>',
    alert:'<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
    eye:'<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff:'<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>',
    database:'<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>'
  };

  function svg(name, size = 16, className = '') {
    const body = ICON_PATHS[name] || ICON_PATHS.tag;
    const cls = className ? ` class="folio-svg ${className}"` : ' class="folio-svg"';
    return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  function categoryIconName(category, type = 'expense') {
    if (type === 'transfer') return 'recurring';
    const key = String(category || '').toLowerCase();
    if (/food|dining|grocer|coffee/.test(key)) return 'utensils';
    if (/shop/.test(key)) return 'shopping';
    if (/transport|ride|car|fuel/.test(key)) return 'car';
    if (/hous|rent|home/.test(key)) return 'home';
    if (/entertain|movie|music/.test(key)) return 'film';
    if (/health|med/.test(key)) return 'heart';
    if (/util|internet|electric|bill/.test(key)) return 'zap';
    if (/salary|freelance|business|income/.test(key)) return 'briefcase';
    if (/saving|goal|invest/.test(key)) return 'goals';
    if (/loan|emi|debt/.test(key)) return 'debt';
    if (/sub/.test(key)) return 'recurring';
    return 'tag';
  }

  window.FolioIcons = {
    svg,
    category(category, type = 'expense', size = 15) {
      return svg(categoryIconName(category, type), size);
    },
    setThemeIcon(el, dark) {
      if (!el) return;
      el.innerHTML = svg(dark ? 'sun' : 'moon', 15);
    }
  };

  (() => {
    const localDateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const monthPrefix = (dateStr) => {
      const s = String(dateStr || '').trim();
      return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : localDateKey().slice(0, 7);
    };
    const readFinance = () => {
      try {
        const parsed = JSON.parse(localStorage.getItem(window.FolioAccounts.dataKey())) || {};
        if (!Array.isArray(parsed.transactions)) parsed.transactions = [];
        parsed.transactions = parsed.transactions.filter(tx => tx && !tx.demo);
        return parsed;
      } catch {
        return { transactions: [] };
      }
    };
    const readAccounts = () => {
      try {
        const list = JSON.parse(localStorage.getItem(`${window.FolioAccounts.dataKey()}-money-accounts`));
        return Array.isArray(list) ? list : [];
      } catch {
        return [];
      }
    };
    const txNetForAccount = (accountId, transactions, excludeTxId = null) => transactions.reduce((sum, tx) => {
      if (!tx || tx.demo || (excludeTxId && tx.id === excludeTxId)) return sum;
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'transfer') {
        if (tx.paymentAccountId === accountId) sum -= amount;
        if (tx.toPaymentAccountId === accountId) sum += amount;
        return sum;
      }
      if (tx.paymentAccountId !== accountId) return sum;
      return sum + (tx.type === 'income' ? 1 : -1) * amount;
    }, 0);
    const accountBalance = (account, transactions = null, excludeTxId = null) => {
      if (!account) return 0;
      const list = transactions || readFinance().transactions;
      return Number(account.openingBalance || 0) + txNetForAccount(account.id, list, excludeTxId);
    };
    const monthlySummary = (dateStr = localDateKey(), excludeTxId = null) => {
      const mKey = monthPrefix(dateStr);
      const { transactions } = readFinance();
      let earned = 0, spent = 0;
      for (const tx of transactions) {
        if (!tx || tx.demo || (excludeTxId && tx.id === excludeTxId)) continue;
        if (String(tx.date || '').slice(0, 7) !== mKey) continue;
        const amount = Number(tx.amount) || 0;
        if (tx.type === 'income') earned += amount;
        else if (tx.type === 'expense') spent += amount;
      }
      return { monthKey: mKey, earned, spent, remaining: Math.max(0, earned - spent) };
    };
    const validateAccountAllocation = (accountId, type, targetBalance, existingAccount = null) => {
      if (type === 'card') return { ok: true };
      const nextBal = Number(targetBalance) || 0;
      const { transactions } = readFinance();
      const prevBal = existingAccount ? accountBalance(existingAccount, transactions) : 0;
      if (existingAccount && nextBal <= prevBal + 0.005) return { ok: true };
      if (nextBal <= 0) return { ok: true };
      const { earned } = monthlySummary();
      const accounts = readAccounts();
      const otherPositive = accounts
        .filter(a => a && a.id !== accountId && a.type !== 'card')
        .reduce((sum, a) => sum + Math.max(0, accountBalance(a, transactions)), 0);
      if (otherPositive + nextBal > earned + 0.005) {
        const available = Math.max(0, earned - otherPositive);
        const m = v => window.FolioFormat.moneyExact(v);
        return {
          ok: false,
          earned,
          available,
          message: earned <= 0
            ? 'Record your monthly income in Transactions before adding positive balances to Money accounts.'
            : `Total money held across accounts (${m(otherPositive + nextBal)}) cannot exceed this month’s earned income (${m(earned)}). Available to allocate: ${m(available)}.`
        };
      }
      return { ok: true };
    };
    const validateExpense = (amount, dateStr, paymentAccountId = null, excludeTxId = null) => {
      const val = Number(amount) || 0;
      if (!(val > 0)) return { ok: true };
      const { earned, spent, remaining } = monthlySummary(dateStr, excludeTxId);
      const m = v => window.FolioFormat.moneyExact(v);
      if (spent + val > earned + 0.005) {
        return {
          ok: false,
          message: earned <= 0
            ? 'No income recorded for this month yet. Add earned income before recording expenses.'
            : `Monthly expenses cannot exceed what you earned this month (${m(earned)} earned · ${m(spent)} spent · ${m(remaining)} remaining).`
        };
      }
      if (paymentAccountId) {
        const account = readAccounts().find(a => a.id === paymentAccountId);
        if (account && account.type !== 'card') {
          const bal = accountBalance(account, null, excludeTxId);
          if (bal < val - 0.005) {
            return {
              ok: false,
              message: `Insufficient balance in ${account.name} (${m(Math.max(0, bal))} available). Transfer/diversify funds from another account or choose a different source.`
            };
          }
        }
      }
      return { ok: true };
    };
    const validateTransfer = (amount, fromAccountId, excludeTxId = null) => {
      const val = Number(amount) || 0;
      const account = readAccounts().find(a => a.id === fromAccountId);
      if (!account || account.type === 'card' || !(val > 0)) return { ok: true };
      const bal = accountBalance(account, null, excludeTxId);
      if (bal < val - 0.005) {
        const m = v => window.FolioFormat.moneyExact(v);
        return {
          ok: false,
          message: `Cannot diversify more than available balance in ${account.name} (${m(Math.max(0, bal))} available).`
        };
      }
      return { ok: true };
    };
    const planSettingsKey = () => `${window.FolioAccounts.dataKey()}-plan-settings`;
    const getSalaryDay = () => {
      try {
        const parsed = JSON.parse(localStorage.getItem(planSettingsKey())) || {};
        const day = Number(parsed.salaryDay);
        return day >= 1 && day <= 31 ? day : 0;
      } catch {
        return 0;
      }
    };
    const setSalaryDay = (day) => {
      const clean = day >= 1 && day <= 31 ? Math.round(day) : null;
      let existing = {};
      try { existing = JSON.parse(localStorage.getItem(planSettingsKey())) || {}; } catch {}
      localStorage.setItem(planSettingsKey(), JSON.stringify({ ...existing, salaryDay: clean }));
      window.dispatchEvent(new CustomEvent('folio-plan-settings-changed', { detail: { ...existing, salaryDay: clean } }));
      return clean || 0;
    };
    const isPaydayToday = () => {
      const now = new Date(), todayIso = localDateKey(now), salaryDay = getSalaryDay();
      if (salaryDay > 0) {
        const maxDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        if (now.getDate() === Math.min(salaryDay, maxDay)) return true;
      }
      const { transactions } = readFinance();
      return transactions.some(tx => tx.type === 'income' && tx.date === todayIso && /salary|payday|wage/i.test(`${tx.name} ${tx.category}`));
    };
    const ensurePaydayDiversifyReminder = () => {
      if (!isPaydayToday()) return false;
      const remindersKey = `${window.FolioAccounts.dataKey()}-reminders`;
      let list = [];
      try { const saved = JSON.parse(localStorage.getItem(remindersKey)); if (Array.isArray(saved)) list = saved; } catch {}
      const mKey = monthPrefix(localDateKey());
      const srcKey = `payday-diversify-${mKey}`;
      if (list.some(item => item.sourceKey === srcKey)) return false;
      const { earned } = monthlySummary();
      const nonCard = readAccounts().filter(a => a.type !== 'card');
      const needsSpread = earned > 0 && nonCard.length <= 1;
      list.push({
        id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `payday-${Date.now()}`,
        title: 'Payday: diversify your monthly earnings across accounts',
        kind: 'custom',
        amount: earned > 0 ? Number(earned.toFixed(2)) : 0,
        dueAt: new Date(Date.now() + 2000).toISOString(),
        repeat: 'none',
        notes: needsSpread
          ? 'Split your salary across Bank, Cash, Mobile wallet, and Savings in Money accounts.'
          : 'Review and diversify today’s salary across your Bank, Cash, and Wallet accounts.',
        sourceKey: srcKey,
        enabled: true,
        delivered: false,
        createdAt: new Date().toISOString()
      });
      localStorage.setItem(remindersKey, JSON.stringify(list));
      window.dispatchEvent(new CustomEvent('folio-reminders-changed', { detail: list }));
      return true;
    };
    window.FolioAccountRules = {
      localDateKey, monthPrefix, readFinance, readAccounts,
      accountBalance, monthlySummary,
      validateAccountAllocation, validateExpense, validateTransfer,
      getSalaryDay, setSalaryDay, isPaydayToday, ensurePaydayDiversifyReminder
    };
    ensurePaydayDiversifyReminder();
  })();
})();
