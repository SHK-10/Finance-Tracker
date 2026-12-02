(() => {
  const money=value=>window.FolioFormat?FolioFormat.money(value):`Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)}`;
  window.renderBudgetAlerts=(host,state)=>{
    if(!host)return;
    const now=new Date(),monthStart=new Date(now.getFullYear(),now.getMonth(),1),tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
    const alerts=[];
    for(const budget of state.budgets||[]){
      const spent=(state.transactions||[]).filter(tx=>{const date=new Date(`${tx.date}T12:00:00`);return !tx.demo&&tx.type==='expense'&&tx.category===budget.category&&date>=monthStart&&date<tomorrow;}).reduce((sum,tx)=>sum+(Number(tx.amount)||0),0);
      const rollover=window.budgetRolloverBalance?window.budgetRolloverBalance(budget,monthStart):0,limit=(Number(budget.limit)||0)+rollover;
      const ratio=limit>0?spent/limit:0,threshold=Math.min(99,Math.max(1,Number(budget.alertThreshold)||80))/100;
      if(ratio>=1)alerts.push({level:'over',category:budget.category,spent,limit,message:`${budget.category} is over budget by ${money(spent-limit)}.`});
      else if(ratio>=threshold)alerts.push({level:'near',category:budget.category,spent,limit,message:`${budget.category} has used ${Math.floor(ratio*100)}% of its budget (alert set at ${Math.round(threshold*100)}%). ${money(limit-spent)} remaining.`});
    }
    host.replaceChildren();
    if(!alerts.length){host.hidden=true;return;}
    host.hidden=false;
    host.className='budget-alert-list';host.setAttribute('role','status');host.setAttribute('aria-live','polite');
    for(const alert of alerts){
      const item=document.createElement('div');item.className=`budget-alert ${alert.level}`;
      const icon=document.createElement('span');icon.className='budget-alert-icon';if(window.FolioIcons)icon.innerHTML=FolioIcons.svg(alert.level==='over'?'alert':'trendingUp',14);else icon.textContent=alert.level==='over'?'!':'↗';icon.setAttribute('aria-hidden','true');
      const copy=document.createElement('span');copy.className='budget-alert-copy';
      const title=document.createElement('strong');title.textContent=alert.level==='over'?'Budget limit exceeded':'Budget nearly reached';
      const detail=document.createElement('span');detail.textContent=alert.message;
      copy.append(title,detail);item.append(icon,copy);host.append(item);
    }
  };
})();
