// Correct only the month attribution of an already verified receipt. This never
// reposts money or changes the principal, interest, penalty or receipt amount.
function epfVerifiedEmiReconciliationContext_(memberId,accountId,transactionId,input) {
  const loans=epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.filter(function(r){
    return epfMemberIdMatches_(epfReadCell_(r,'Member ID'),memberId)&&epfLoanAccountIdMatches_(epfReadCell_(r,'Loan Account ID'),accountId);
  });
  if(loans.length!==1)throw new Error('The member and loan account must match exactly one loan record.');
  const loan=loans[0],emi=Number(epfReadCell_(loan,'EMI Amount'))||0,emiOf=epfLoanEmiOf_(loan);
  const first=epfParseLoanDate_(epfReadCell_(loan,'First EMI Date')),baseline=epfLoanEmiScheduleBaseline_(loan);
  if(!first||!(emi>0))throw new Error('Complete the first EMI date and monthly EMI on the loan record first.');
  const table=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,true);
  const rows=table.records.filter(function(r){return epfMemberIdMatches_(epfReadCell_(r,'Member ID'),memberId)&&
    epfLoanAccountIdMatches_(epfReadCell_(r,'Loan Account ID'),accountId)&&epfNormalize_(epfReadCell_(r,'Verification Status'))==='verified'&&
    /emi|repayment|partpayment|foreclosure/.test(epfNormalize_(epfReadCell_(r,'Transaction Type')));});
  const candidates=rows.filter(function(r){return !!String(epfReadCell_(r,'Transaction ID')||'').trim();}).map(function(r){
    const d=epfParseLoanDate_(epfReadCell_(r,'Transaction Date'));
    return {id:String(epfReadCell_(r,'Transaction ID')),date:d?Utilities.formatDate(d,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy'):'',
      type:String(epfReadCell_(r,'Transaction Type')),amount:Number(epfReadCell_(r,'Total Amount'))||0,receipt:String(epfReadCell_(r,'Receipt Number')||'')};
  });
  if(!transactionId)return {candidates:candidates};
  const matches=rows.filter(function(r){return String(epfReadCell_(r,'Transaction ID'))===String(transactionId);});
  if(matches.length!==1)throw new Error('Select one verified transaction for this member and loan.');
  const row=matches[0],date=epfParseLoanDate_(epfReadCell_(row,'Transaction Date'));
  if(!date)throw new Error('The verified transaction needs a valid payment date.');
  const total=Number(epfReadCell_(row,'Total Amount'))||0,penalty=Math.max(0,Number(epfReadCell_(row,'Penalty Amount'))||0),
    legacy=Math.max(0,Number(epfReadCell_(row,'Legacy Interest Paid'))||0),capacity=Math.max(0,total-penalty-legacy);
  const allowed={},tz=Session.getScriptTimeZone()||'Asia/Kolkata';
  let d=new Date(first.getFullYear(),first.getMonth(),first.getDate()),guard=0;
  while(d<=date&&guard++<600){
    if(!baseline||d>baseline)allowed[Utilities.formatDate(d,tz,'yyyy-MM')]=true;
    const m=d.getMonth()+1;d=new Date(d.getFullYear(),m,Math.min(first.getDate(),new Date(d.getFullYear(),m+1,0).getDate()));
  }
  const used={};
  rows.forEach(function(r){
    if(r===row||!epfVerifiedEmiDesignation_(r,epfNormalize_(epfReadCell_(r,'Transaction Type'))))return;
    const allocations=epfVerifiedEmiMonthAllocations_(r,emiOf,Number(epfReadCell_(r,'Total Amount'))||0,Number(epfReadCell_(r,'Penalty Amount'))||0);
    Object.keys(allocations).forEach(function(k){used[k]=(used[k]||0)+allocations[k];});
  });
  const existing=epfVerifiedEmiMonthAllocations_(row,emiOf,total,penalty);
  const options=Object.keys(allowed).sort().map(function(k){return {key:k,available:Math.max(0,Math.round((emiOf(k)-(used[k]||0))*100)/100)};}).filter(function(o){return o.available>0.005;});
  if(!input)return {candidates:candidates,options:options,existing:existing,capacity:capacity,emi:emi};
  if(input.confirm!==true||String(input.reason||'').trim().length<8)throw new Error('Confirm the source review and enter a reason of at least 8 characters.');
  const allocations={},available={};options.forEach(function(o){available[o.key]=o.available;});
  let sum=0;
  (Array.isArray(input.allocations)?input.allocations:[]).forEach(function(a){
    const key=String(a.month||''),n=Number(a.amount);
    if(!available[key]||allocations[key]||!Number.isFinite(n)||n<=0||Math.abs(n*100-Math.round(n*100))>0.00001||n>available[key]+0.005)
      throw new Error('Each month must be eligible, unique and within its remaining EMI amount.');
    allocations[key]=Math.round(n*100)/100;sum+=allocations[key];
  });
  if(!Object.keys(allocations).length||sum>capacity+0.005)throw new Error('Allocated EMI cannot exceed the receipt after recorded legacy interest and penalty.');
  const revision=JSON.stringify(['EMI Month','EMI Months','EMI Month Allocation Details','Total Amount','Penalty Amount','Legacy Interest Paid','Verification Status'].map(function(k){return epfReadCell_(row,k);}));
  return {table:table,row:row,allocations:allocations,total:Math.round(sum*100)/100,capacity:capacity,existing:existing,revision:revision};
}

function epfAdminGetVerifiedEmiReconciliation(token,memberId,accountId,transactionId) {
  try{epfRequireAdmin_(token);const c=epfVerifiedEmiReconciliationContext_(String(memberId||'').trim(),String(accountId||'').trim(),String(transactionId||'').trim());
    return {success:true,candidates:c.candidates,options:c.options,existing:c.existing,capacity:c.capacity,emi:c.emi};
  }catch(e){return {success:false,message:e.message};}
}

function epfAdminSaveVerifiedEmiReconciliation(token,memberId,accountId,transactionId,input,save) {
  let lock;
  try{
    const admin=epfRequireAdmin_(token);
    memberId=String(memberId||'').trim();accountId=String(accountId||'').trim();transactionId=String(transactionId||'').trim();
    if(save!==true){const p=epfVerifiedEmiReconciliationContext_(memberId,accountId,transactionId,input||{});
      return {success:true,total:p.total,capacity:p.capacity,allocations:p.allocations,revision:p.revision};}
    epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,['EMI Month','EMI Months','EMI Month Allocation Details']);
    const auditName='Verified EMI Allocation Audit';
    lock=LockService.getScriptLock();lock.waitLock(15000);
    const p=epfVerifiedEmiReconciliationContext_(memberId,accountId,transactionId,input||{}),auditId=epfNewId_('EMIA');
    if(!input.revision||input.revision!==p.revision)throw new Error('The receipt changed after preview. Preview the allocation again.');
    if(!epfFindSheet_(auditName)) {
      const sheet=epfGetSpreadsheet_().insertSheet(auditName);
      const headers=['Audit ID','Recorded At','Administrator','Member ID','Loan Account ID','Transaction ID','Previous Allocation','New Allocation','Reason','Status'];
      sheet.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold');sheet.setFrozenRows(1);
    }
    epfEnsureColumns_(auditName,['Audit ID','Recorded At','Administrator','Member ID','Loan Account ID','Transaction ID','Previous Allocation','New Allocation','Reason','Status']);
    epfAppendRecordUnlocked_(auditName,{'Audit ID':auditId,'Recorded At':new Date(),'Administrator':admin.userId,'Member ID':memberId,
      'Loan Account ID':accountId,'Transaction ID':transactionId,'Previous Allocation':JSON.stringify(['EMI Month','EMI Months','EMI Month Allocation Details'].reduce(function(o,k){o[k]=epfReadCell_(p.row,k);return o;},{})),
      'New Allocation':JSON.stringify(p.allocations),'Reason':String(input.reason).trim(),'Status':'PREPARED'});
    const months=Object.keys(p.allocations).sort();
    epfSetRecordFields_(p.table,p.row,{'EMI Month':months[0],'EMI Months':months.join(', '),'EMI Month Allocation Details':JSON.stringify(p.allocations)});
    const audit=epfReadTable_(auditName,true),entry=audit.records.find(function(r){return String(epfReadCell_(r,'Audit ID'))===auditId;});
    if(entry)epfSetRecordFields_(audit,entry,{'Status':'APPLIED'});
    return {success:true,message:'EMI month allocation saved. The original receipt and financial balances were unchanged.',auditId:auditId};
  }catch(e){return {success:false,message:e.message};}finally{if(lock)lock.releaseLock();}
}
