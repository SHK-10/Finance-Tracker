(() => {
  const $=id=>document.getElementById(id),money=value=>window.FolioFormat?FolioFormat.money(value):`Nrs\u00a0${new Intl.NumberFormat('en-IN',{maximumFractionDigits:2,minimumFractionDigits:2}).format(value)}`;
  const icons={'Food & dining':'◒',Shopping:'◇',Transport:'↗',Transportation:'↗',Housing:'⌂',Entertainment:'♫',Health:'✚',Salary:'↙','Account transfer':'⇄','Credit card payment':'⇄','Wallet top-up':'⇄','Savings transfer':'⇄',Transfer:'⇄',Other:'◈'};
  let finance={};try{finance=JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||{};}catch{}
  if(!Array.isArray(finance.transactions))finance.transactions=[];
  if(finance.transactions.some(tx=>tx.demo)){
    finance.transactions=finance.transactions.filter(tx=>!tx.demo);
    try{localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(finance));}catch{}
  }
  const transactions=()=>finance.transactions;
  const goalsKey=`${FolioAccounts.dataKey()}-goals`;
  const moneyAccountsKey=`${FolioAccounts.dataKey()}-money-accounts`;
  const moneyAccounts=()=>{try{const value=JSON.parse(localStorage.getItem(moneyAccountsKey));return Array.isArray(value)?value:[];}catch{return [];}};
  let selectedIds=new Set();
  let currentPage=1;
  let parsedCsvRows=[];

  function populateAccountSelect(select,selected='',emptyLabel='Choose an account'){
    if(!select)return;
    const accounts=moneyAccounts();
    select.replaceChildren(new Option(accounts.length?emptyLabel:'Add a money account first',''),...accounts.map(account=>new Option(`${account.name} · ${({cash:'Cash',bank:'Bank',card:'Card',mobile_wallet:'Wallet',other:'Other'})[account.type]||'Account'}`,account.id)));
    if(selected&&accounts.some(account=>account.id===selected))select.value=selected;
  }
  function setPaymentAccounts(selected='',selectedTo=''){
    populateAccountSelect($('managedTransactionPaymentAccount'),selected);
    populateAccountSelect($('managedTransactionToPaymentAccount'),selectedTo);
    populateAccountSelect($('csvDefaultAccount'),$('csvDefaultAccount')?.value||'','None (leave unassigned)');
  }
  function updatePaymentAccountRequirement(tx=null){
    const linked=tx?.source==='financial_goal',type=$('managedTransactionType').value,income=type==='income',transfer=type==='transfer';
    $('managedTransactionPaymentAccount').required=!linked&&!income;
    $('managedTransactionPaymentAccount').disabled=linked;
    $('managedTransactionPaymentAccount').closest('.transaction-payment-field').hidden=linked;
    if($('managedTransactionToPaymentField'))$('managedTransactionToPaymentField').hidden=linked||!transfer;
    if($('managedTransactionToPaymentAccount')){
      $('managedTransactionToPaymentAccount').required=!linked&&transfer;
      $('managedTransactionToPaymentAccount').disabled=linked||!transfer;
    }
    if($('managedTransactionPaymentLabel'))$('managedTransactionPaymentLabel').textContent=transfer?'From account':'Paid from / deposited to';
    $('managedTransactionPaymentHint').textContent=transfer?'Choose the source account sending this transfer.':income?'Choose an account if you want to track where income is deposited.':'Choose the account used for this expense.';
  }
  function syncLinkedGoal(oldTx,nextTx=null){
    if(oldTx?.source!=='financial_goal'||!oldTx.financialGoalId||!['add','withdraw'].includes(oldTx.goalActivity))return;
    let goals=[];try{const value=JSON.parse(localStorage.getItem(goalsKey));if(Array.isArray(value))goals=value;}catch{}
    const goal=goals.find(item=>item.id===oldTx.financialGoalId);if(!goal)return;
    const sign=oldTx.goalActivity==='add'?1:-1,oldAmount=Number(oldTx.amount)||0,newAmount=nextTx?Number(nextTx.amount)||0:0;
    const delta=nextTx?sign*(newAmount-oldAmount):-sign*oldAmount;
    if(Math.abs(delta)<0.005)return;
    goal.saved=Math.max(0,Number(((Number(goal.saved)||0)+delta).toFixed(2)));
    if(goal.type==='emergency'&&goal.saved>0)goal.configured=true;
    localStorage.setItem(goalsKey,JSON.stringify(goals));
    window.dispatchEvent(new CustomEvent('folio-financial-plan-changed',{detail:goals}));
  }
  const categoryNames=()=>[...new Set([...(Array.isArray(finance.categories)?finance.categories:['Food & dining','Shopping','Transport','Housing','Entertainment','Health','Salary','Utilities','Internet','Subscription','Account transfer','Credit card payment','Other']),...transactions().map(tx=>tx.category||'Other')])].sort((a,b)=>a.localeCompare(b));
  const dateKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const setTheme=theme=>{document.documentElement.dataset.theme=theme;const dark=theme==='dark';if(window.FolioIcons)FolioIcons.setThemeIcon($('themeIcon'),dark);else $('themeIcon').textContent=dark?'☀':'☾';$('themeToggle').setAttribute('aria-label',dark?'Turn on light mode':'Turn on dark mode');$('themeToggle').title=dark?'Turn on light mode':'Turn on dark mode';document.querySelector('meta[name="theme-color"]').content=dark?'#0f1311':'#f6f7f5';};
  $('todayLabel').textContent=new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});if($('activeAccountName'))$('activeAccountName').textContent=`${FolioAccounts.current().name} account`;
  setTheme(localStorage.getItem('folio-theme')==='dark'?'dark':'light');
  $('themeToggle').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';localStorage.setItem('folio-theme',next);setTheme(next);});
  function refreshCategoryFilter(){const select=$('transactionCategoryFilter'),selected=select.value;select.replaceChildren(new Option('All categories','all'),...categoryNames().map(name=>new Option(name,name)));if(categoryNames().includes(selected))select.value=selected;}
  function refreshBulkCategories(){const select=$('bulkCategorySelect');if(!select)return;const current=select.value,names=categoryNames();select.replaceChildren(...names.map(name=>new Option(name,name)));if(names.includes(current))select.value=current;}
  function addCell(row,content,className=''){const cell=document.createElement('td');if(className)cell.className=className;if(content instanceof Node)cell.append(content);else cell.textContent=content;row.append(cell);return cell;}

  function filteredTransactions(){
    const query=$('transactionSearch').value.trim().toLowerCase(),type=$('transactionTypeFilter').value,category=$('transactionCategoryFilter').value,from=$('transactionDateFrom').value,to=$('transactionDateTo').value;
    return transactions().filter(tx=>{
      const searchable=[tx.name,tx.category,tx.paymentAccountName,tx.toPaymentAccountName,tx.notes,...(Array.isArray(tx.tags)?tx.tags:[])].join(' ').toLowerCase();
      return (!query||searchable.includes(query))&&(type==='all'||tx.type===type)&&(category==='all'||(tx.category||'Other')===category)&&(!from||tx.date>=from)&&(!to||tx.date<=to);
    }).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  }

  function updateBulkBar(pageItems){
    const validIds=new Set(transactions().map(tx=>tx.id));
    selectedIds=new Set([...selectedIds].filter(id=>validIds.has(id)));
    const bar=$('transactionBulkBar');
    if(bar){
      bar.hidden=selectedIds.size===0;
      $('transactionSelectedCount').textContent=`${selectedIds.size} selected`;
    }
    const selectAll=$('selectAllTransactions');
    if(selectAll){
      selectAll.checked=pageItems.length>0&&pageItems.every(tx=>selectedIds.has(tx.id));
      selectAll.indeterminate=pageItems.some(tx=>selectedIds.has(tx.id))&&!selectAll.checked;
    }
  }

  function render(){
    refreshCategoryFilter();refreshBulkCategories();
    const visible=filteredTransactions();
    const pageSizeValue=$('transactionPageSize')?.value||'25';
    const pageSize=pageSizeValue==='all'?Math.max(1,visible.length):Number(pageSizeValue)||25;
    const totalPages=Math.max(1,Math.ceil(visible.length/pageSize));
    if(currentPage>totalPages)currentPage=totalPages;
    if(currentPage<1)currentPage=1;
    const startIndex=pageSizeValue==='all'?0:(currentPage-1)*pageSize;
    const pageItems=pageSizeValue==='all'?visible:visible.slice(startIndex,startIndex+pageSize);

    const host=$('managedTransactionRows');host.replaceChildren();
    for(const tx of pageItems){
      const row=document.createElement('tr');
      const checkCell=document.createElement('td');checkCell.className='tx-select-col';
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.className='tx-row-select';checkbox.checked=selectedIds.has(tx.id);checkbox.setAttribute('aria-label',`Select ${tx.name}`);
      checkbox.addEventListener('change',()=>{if(checkbox.checked)selectedIds.add(tx.id);else selectedIds.delete(tx.id);updateBulkBar(pageItems);});
      checkCell.append(checkbox);row.append(checkCell);

      const nameCell=document.createElement('td'),nameLine=document.createElement('div');nameLine.className='managed-transaction-name';
      const icon=document.createElement('span');icon.className=`tx-icon ${tx.type==='income'?'income':''}`;if(window.FolioIcons)icon.innerHTML=FolioIcons.category(tx.category,tx.type,15);else icon.textContent=tx.type==='transfer'?'⇄':(icons[tx.category]||icons.Other);icon.setAttribute('aria-hidden','true');
      const name=document.createElement('strong');name.textContent=tx.name;nameLine.append(icon,name);nameCell.append(nameLine);
      if(tx.notes){const note=document.createElement('small');note.className='managed-transaction-note';note.textContent=tx.notes;nameCell.append(note);}
      row.append(nameCell);
      const categoryCell=document.createElement('td'),categoryChip=document.createElement('span');categoryChip.className='category-chip';categoryChip.textContent=tx.category||'Other';categoryCell.append(categoryChip);
      if(Array.isArray(tx.tags)&&tx.tags.length){const tags=document.createElement('span');tags.className='transaction-tag-list';for(const value of tx.tags){const tag=document.createElement('span');tag.className='transaction-tag';tag.textContent=value;tags.append(tag);}categoryCell.append(tags);}
      row.append(categoryCell);
      const accountText=tx.type==='transfer'?`${tx.paymentAccountName||'—'} → ${tx.toPaymentAccountName||'—'}`:(tx.paymentAccountName||'—');
      addCell(row,accountText,'transaction-payment-account');
      addCell(row,tx.type==='income'?'Income':tx.type==='transfer'?'Transfer':'Expense');
      const parsed=new Date(`${tx.date}T12:00:00`);addCell(row,Number.isNaN(parsed.getTime())?'':(window.FolioCalendar?FolioCalendar.formatDate(tx.date,'long'):parsed.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})));
      const sign=tx.type==='income'?'+':tx.type==='transfer'?'⇄ ':'−';
      addCell(row,`${sign}${money(Number(tx.amount)||0)}`,`tx-amount ${tx.type==='income'?'income':''}`);
      const actions=document.createElement('td'),edit=document.createElement('button');edit.className='secondary-btn transaction-action';edit.type='button';edit.textContent='Edit';edit.addEventListener('click',()=>openForm(tx));
      const remove=document.createElement('button');remove.className='secondary-btn transaction-action';remove.type='button';remove.textContent='Delete';remove.addEventListener('click',()=>{if(!confirm(`Delete “${tx.name}”?`))return;syncLinkedGoal(tx);selectedIds.delete(tx.id);finance.transactions=transactions().filter(item=>item.id!==tx.id);save();});actions.append(edit,remove);row.append(actions);host.append(row);
    }
    updateBulkBar(pageItems);
    $('managedTransactionCount').textContent=`${visible.length} ${visible.length===1?'record':'records'}`;
    $('managedTransactionSummary').textContent=visible.length===transactions().length?'Search by name, note, or tag.':`Showing ${visible.length} of ${transactions().length} transactions.`;
    $('managedTransactionsEmpty').hidden=visible.length>0;
    const pagination=$('transactionPagination');
    if(pagination){
      pagination.hidden=visible.length===0;
      $('txPageInfo').textContent=`Page ${currentPage} of ${totalPages}`;
      $('txPrevPage').disabled=currentPage<=1;
      $('txNextPage').disabled=currentPage>=totalPages;
    }
  }
  function setFormCategories(selected){const values=categoryNames();$('managedTransactionCategory').replaceChildren(...values.map(value=>new Option(value,value)));if(selected&&values.includes(selected))$('managedTransactionCategory').value=selected;}
  function openForm(tx=null){
    $('managedTransactionForm').reset();$('managedTransactionId').value=tx?.id||'';$('managedTransactionDialogTitle').textContent=tx?'Edit transaction':'Add transaction';
    $('managedTransactionName').value=tx?.name||'';$('managedTransactionAmount').value=tx?.amount??'';$('managedTransactionType').value=tx?.type||'expense';setFormCategories(tx?.category||'Food & dining');setPaymentAccounts(tx?.paymentAccountId||'',tx?.toPaymentAccountId||'');$('managedTransactionDate').value=tx?.date||dateKey(new Date());$('managedTransactionNotes').value=tx?.notes||'';$('managedTransactionTags').value=Array.isArray(tx?.tags)?tx.tags.join(', '):'';updatePaymentAccountRequirement(tx);$('managedTransactionDialog').showModal();
  }
  function save(){localStorage.setItem(FolioAccounts.dataKey(),JSON.stringify(finance));window.dispatchEvent(new CustomEvent('folio-finance-updated',{detail:finance}));render();}
  $('newTransactionButton').addEventListener('click',()=>openForm());$('closeManagedTransactionDialog').addEventListener('click',()=>$('managedTransactionDialog').close());
  $('managedTransactionDialog').addEventListener('click',event=>{if(event.target===$('managedTransactionDialog'))$('managedTransactionDialog').close();});
  $('managedTransactionForm').addEventListener('submit',event=>{
    event.preventDefault();const id=$('managedTransactionId').value,existing=transactions().find(tx=>tx.id===id),tags=[...new Set($('managedTransactionTags').value.split(',').map(value=>value.trim()).filter(Boolean))];
    const type=existing?.source==='financial_goal'?existing.type:$('managedTransactionType').value,accounts=moneyAccounts(),paymentAccountId=existing?.source==='financial_goal'?existing.paymentAccountId:$('managedTransactionPaymentAccount').value,paymentAccount=accounts.find(account=>account.id===paymentAccountId);
    const toPaymentAccountId=type==='transfer'?$('managedTransactionToPaymentAccount').value:'',toAccount=accounts.find(account=>account.id===toPaymentAccountId);
    if(type==='expense'&&existing?.source!=='financial_goal'&&!paymentAccount){alert('Choose which money account paid for this expense. Add an account first if needed.');return;}
    if(type==='transfer'){
      if(!paymentAccount||!toAccount){alert('Choose both source and destination money accounts.');return;}
      if(paymentAccount.id===toAccount.id){alert('Source and destination accounts must be different.');return;}
    }
    const txAmount=Number($('managedTransactionAmount').value),txDateVal=$('managedTransactionDate').value;
    if(window.FolioAccountRules){
      if(type==='expense'){
        const check=FolioAccountRules.validateExpense(txAmount,txDateVal,paymentAccountId||null,id||null);
        if(!check.ok){alert(check.message);return;}
      }else if(type==='transfer'){
        const check=FolioAccountRules.validateTransfer(txAmount,paymentAccountId,id||null);
        if(!check.ok){alert(check.message);return;}
      }
    }
    const entry={...(existing||{}),id:id||crypto.randomUUID(),name:$('managedTransactionName').value.trim(),amount:txAmount,type,category:existing?.source==='financial_goal'?existing.category:$('managedTransactionCategory').value,date:txDateVal,notes:$('managedTransactionNotes').value.trim(),tags,...(paymentAccount?{paymentAccountId,paymentAccountName:paymentAccount.name}:existing?.source==='financial_goal'?{}:{paymentAccountId:null,paymentAccountName:null}),...(type==='transfer'&&toAccount?{toPaymentAccountId,toPaymentAccountName:toAccount.name}:{toPaymentAccountId:null,toPaymentAccountName:null})};
    if(existing)syncLinkedGoal(existing,entry);
    finance.transactions=existing?transactions().map(tx=>tx.id===id?entry:tx):[entry,...transactions()];save();if(type==='income')window.FolioAccountRules?.ensurePaydayDiversifyReminder?.();$('managedTransactionDialog').close();
  });
  ['transactionSearch','transactionTypeFilter','transactionCategoryFilter','transactionDateFrom','transactionDateTo'].forEach(id=>$(id).addEventListener(id==='transactionSearch'?'input':'change',()=>{currentPage=1;render();}));
  $('clearTransactionFilters').addEventListener('click',()=>{$('transactionSearch').value='';$('transactionTypeFilter').value='all';$('transactionCategoryFilter').value='all';$('transactionDateFrom').value='';$('transactionDateTo').value='';currentPage=1;render();});
  $('transactionPageSize')?.addEventListener('change',()=>{currentPage=1;render();});
  $('txPrevPage')?.addEventListener('click',()=>{if(currentPage>1){currentPage--;render();}});
  $('txNextPage')?.addEventListener('click',()=>{currentPage++;render();});
  $('selectAllTransactions')?.addEventListener('change',event=>{
    const visible=filteredTransactions();
    const pageSizeValue=$('transactionPageSize')?.value||'25';
    const pageSize=pageSizeValue==='all'?Math.max(1,visible.length):Number(pageSizeValue)||25;
    const pageItems=pageSizeValue==='all'?visible:visible.slice((currentPage-1)*pageSize,currentPage*pageSize);
    for(const tx of pageItems){if(event.target.checked)selectedIds.add(tx.id);else selectedIds.delete(tx.id);}
    render();
  });
  $('bulkClearSelection')?.addEventListener('click',()=>{selectedIds.clear();render();});
  $('bulkApplyCategory')?.addEventListener('click',()=>{
    const category=$('bulkCategorySelect').value;if(!category||!selectedIds.size)return;
    finance.transactions=transactions().map(tx=>selectedIds.has(tx.id)&&tx.source!=='financial_goal'?{...tx,category}:tx);
    selectedIds.clear();save();
  });
  $('bulkDeleteSelected')?.addEventListener('click',()=>{
    if(!selectedIds.size)return;
    if(!confirm(`Delete ${selectedIds.size} selected ${selectedIds.size===1?'transaction':'transactions'}?`))return;
    for(const tx of transactions())if(selectedIds.has(tx.id))syncLinkedGoal(tx);
    finance.transactions=transactions().filter(tx=>!selectedIds.has(tx.id));
    selectedIds.clear();save();
  });

  // CSV parsing and import
  function parseCsv(text){
    const rows=[];let row=[],field='',inQuotes=false;
    const clean=String(text||'').replace(/^\uFEFF/,'');
    for(let i=0;i<clean.length;i++){
      const ch=clean[i],next=clean[i+1];
      if(inQuotes){
        if(ch==='"'&&next==='"'){field+='"';i++;}
        else if(ch==='"')inQuotes=false;
        else field+=ch;
      }else{
        if(ch==='"')inQuotes=true;
        else if(ch===','){row.push(field.trim());field='';}
        else if(ch==='\r'&&next==='\n'){row.push(field.trim());if(row.some(Boolean))rows.push(row);row=[];field='';i++;}
        else if(ch==='\n'||ch==='\r'){row.push(field.trim());if(row.some(Boolean))rows.push(row);row=[];field='';}
        else field+=ch;
      }
    }
    row.push(field.trim());
    if(row.some(Boolean))rows.push(row);
    return rows;
  }
  function normalizeCsvDate(raw){
    const str=String(raw||'').trim();
    if(/^\d{4}-\d{2}-\d{2}$/.test(str))return str;
    const parsed=new Date(str);
    if(!Number.isNaN(parsed.getTime()))return dateKey(parsed);
    return null;
  }
  function buildImportPreview(){
    if(parsedCsvRows.length<2)return [];
    const colDate=Number($('csvColDate').value),colName=Number($('csvColName').value),colAmount=Number($('csvColAmount').value);
    const colType=$('csvColType').value===''?-1:Number($('csvColType').value);
    const colCat=$('csvColCategory').value===''?-1:Number($('csvColCategory').value);
    const existingKeys=new Set(transactions().map(tx=>`${tx.date}|${String(tx.name||'').trim().toLowerCase()}|${Number(tx.amount).toFixed(2)}`));
    const results=[];
    for(let i=1;i<parsedCsvRows.length;i++){
      const r=parsedCsvRows[i];
      const date=normalizeCsvDate(r[colDate]);
      const name=String(r[colName]||'').trim().slice(0,70);
      const rawAmount=Number(String(r[colAmount]||'').replace(/[^0-9.-]/g,''));
      if(!date||!name||!Number.isFinite(rawAmount)||rawAmount===0)continue;
      let type=rawAmount<0?'expense':'income';
      if(colType>=0){
        const t=String(r[colType]||'').trim().toLowerCase();
        if(t.includes('income')||t.includes('credit')||t==='cr')type='income';
        else if(t.includes('transfer'))type='transfer';
        else if(t.includes('expense')||t.includes('debit')||t==='dr')type='expense';
      }else if(!String(r[colAmount]||'').includes('-')){
        type='expense';
      }
      const amount=Math.abs(Number(rawAmount.toFixed(2)));
      const category=colCat>=0&&r[colCat]?String(r[colCat]).trim():(type==='income'?'Salary':'Other');
      const duplicate=existingKeys.has(`${date}|${name.toLowerCase()}|${amount.toFixed(2)}`);
      results.push({date,name,amount,type,category,duplicate});
    }
    return results;
  }
  function renderImportPreview(){
    const items=buildImportPreview();
    const skipDups=$('csvSkipDuplicates').checked;
    const willImport=items.filter(item=>!skipDups||!item.duplicate);
    const dups=items.filter(item=>item.duplicate).length;
    $('csvPreviewSummary').textContent=`Detected ${items.length} valid rows (${dups} potential duplicates). ${willImport.length} will be imported.`;
    $('csvImportSubmit').disabled=willImport.length===0;
    const host=$('csvPreviewList');host.replaceChildren();
    for(const item of items.slice(0,20)){
      const row=document.createElement('div');row.className='csv-preview-row';
      const left=document.createElement('span');left.textContent=`${item.date} · ${item.name} (${item.category})`;
      const right=document.createElement('span');
      if(item.duplicate){const dup=document.createElement('span');dup.className='csv-dup-badge';dup.textContent='Duplicate · ';right.append(dup);}
      right.append(document.createTextNode(`${item.type==='income'?'+':'−'}${money(item.amount)}`));
      row.append(left,right);host.append(row);
    }
  }
  $('importCsvButton')?.addEventListener('click',()=>{
    $('csvImportForm').reset();$('csvMappingSection').hidden=true;$('csvPreviewList').replaceChildren();
    populateAccountSelect($('csvDefaultAccount'),'','None (leave unassigned)');
    $('csvImportDialog').showModal();
  });
  $('closeCsvImportDialog')?.addEventListener('click',()=>$('csvImportDialog').close());
  $('csvImportDialog')?.addEventListener('click',event=>{if(event.target===$('csvImportDialog'))$('csvImportDialog').close();});
  $('csvFileInput')?.addEventListener('change',async event=>{
    const file=event.target.files?.[0];if(!file)return;
    parsedCsvRows=parseCsv(await file.text());
    if(parsedCsvRows.length<2){alert('CSV needs a header row and at least one transaction row.');$('csvMappingSection').hidden=true;return;}
    const headers=parsedCsvRows[0];
    const fillSelect=(id,optional=false,patterns=[])=>{
      const sel=$(id);sel.replaceChildren(...(optional?[new Option('— None —','')]:[]),...headers.map((h,idx)=>new Option(h||`Column ${idx+1}`,String(idx))));
      const match=headers.findIndex(h=>patterns.some(p=>h.toLowerCase().includes(p)));
      if(match>=0)sel.value=String(match);
    };
    fillSelect('csvColDate',false,['date','time','posted']);
    fillSelect('csvColName',false,['description','name','merchant','memo','particular','title']);
    fillSelect('csvColAmount',false,['amount','value','total','sum','debit']);
    fillSelect('csvColType',true,['type','dr/cr','kind']);
    fillSelect('csvColCategory',true,['category','group','tag']);
    $('csvMappingSection').hidden=false;
    renderImportPreview();
  });
  ['csvColDate','csvColName','csvColAmount','csvColType','csvColCategory','csvSkipDuplicates'].forEach(id=>$(id)?.addEventListener('change',renderImportPreview));
  $('csvImportForm')?.addEventListener('submit',event=>{
    event.preventDefault();
    const skipDups=$('csvSkipDuplicates').checked;
    const items=buildImportPreview().filter(item=>!skipDups||!item.duplicate);
    if(!items.length)return;
    const account=moneyAccounts().find(a=>a.id===$('csvDefaultAccount').value);
    const created=items.map(item=>({
      id:crypto.randomUUID(),name:item.name,amount:item.amount,type:item.type,category:item.category,date:item.date,notes:'Imported from CSV',tags:['CSV import'],
      ...(account&&item.type!=='transfer'?{paymentAccountId:account.id,paymentAccountName:account.name}:{})
    }));
    finance.transactions=[...created,...transactions()];
    save();$('csvImportDialog').close();
  });

  $('managedTransactionType').addEventListener('change',()=>updatePaymentAccountRequirement(transactions().find(tx=>tx.id===$('managedTransactionId').value)||null));
  window.addEventListener('folio-finance-updated',event=>{if(event.detail&&typeof event.detail==='object')finance=event.detail;else{try{finance=JSON.parse(localStorage.getItem(FolioAccounts.dataKey()))||{};}catch{finance={};}}if(!Array.isArray(finance.transactions))finance.transactions=[];render();});
  window.addEventListener('folio-money-accounts-changed',()=>setPaymentAccounts($('managedTransactionPaymentAccount').value,$('managedTransactionToPaymentAccount')?.value));
  window.addEventListener('folio-preferences-updated',render);
  window.addEventListener('storage',event=>{if(event.key===moneyAccountsKey)setPaymentAccounts($('managedTransactionPaymentAccount').value,$('managedTransactionToPaymentAccount')?.value);});
  function setMobileMenu(open){$('sidebar').classList.toggle('open',open);$('mobileBackdrop').hidden=!open;$('mobileMenu').setAttribute('aria-expanded',String(open));}
  $('mobileMenu').addEventListener('click',()=>setMobileMenu(!$('sidebar').classList.contains('open')));$('mobileBackdrop').addEventListener('click',()=>setMobileMenu(false));document.addEventListener('keydown',event=>{if(event.key==='Escape')setMobileMenu(false);});
  document.querySelectorAll('.main-nav > .nav-link,.nav-sublink').forEach(link=>link.addEventListener('click',()=>setMobileMenu(false)));
  render();
})();
