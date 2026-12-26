// Administrator review of payment allocations. Original submissions remain intact.
function epfReviewPaymentOriginal_(id, source) {
  if(['INTIMATION','REQUEST'].indexOf(String(source).toUpperCase())<0)throw new Error('Unknown payment source.');
  epfPnOne_(id,source);
  const isIntimation=String(source).toUpperCase()==='INTIMATION';
  const table=epfReadTable_(isIntimation?EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS:EPF_PORTAL_SHEETS.MEMBER_REQUESTS,true);
  const record=table.records.find(function(r){return String(epfReadCell_(r,isIntimation?'Intimation ID':'Request ID')).trim()===String(id).trim();});
  if(!record)throw new Error('Payment submission was not found.');
  const status=epfNormalize_(epfReadCell_(record,isIntimation?'Verification Status':'Request Status'));
  if(['pending','pendingverification','submitted','underreview'].indexOf(status)<0)throw new Error('Only a pending payment can be edited. Refresh the queue.');
  if(!isIntimation&&epfNormalize_(epfReadCell_(record,'Request Type'))!=='paymentintimation')throw new Error('This request is not a payment.');
  const marker='Payment Intimation: '+String(id).trim(),receiptMarker='Intimation ID: '+String(id).trim();
  const posted=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,false).records.some(function(r){
    const note=String(epfReadCell_(r,'Remarks')||'');
    return note===marker||note.indexOf(marker+' |')===0;
  });
  const receipted=epfReadTable_(EPF_PORTAL_SHEETS.RECEIPTS,false).records.some(function(r){
    const note=String(epfReadCell_(r,'Remarks')||'');
    return note===receiptMarker||note.indexOf(receiptMarker+' |')===0;
  });
  if(posted||receipted)throw new Error('A posting or receipt already exists for this submission. Reconcile it before editing or accepting again.');
  const at=isIntimation?epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS,true):null;
  const allocation=at&&at.records.find(function(r){return String(epfReadCell_(r,'Intimation ID')).trim()===String(id).trim();});
  const d=isIntimation?(allocation||{}):epfTransactionDetails_(record);
  const read=function(key){return isIntimation?epfReadCell_(d,key):'';};
  const date=epfParseLoanDate_(isIntimation?epfReadCell_(record,'Payment Date'):(d.paymentDate||epfReadCell_(record,'Request Date')));
  let months=isIntimation?read('EMI Months'):d.emiMonths;
  months=epfLoanEmiMonthKeys_({emiMonths:months,emiMonth:isIntimation?read('EMI Month'):d.emiMonth});
  return {memberId:String(epfReadCell_(record,'Member ID')||''),table:table,record:record,allocationTable:at,allocation:allocation,
    original:{category:isIntimation?(read('Payment Category')||'Other'):(d.paymentType||'Other'),
      loanAccountId:isIntimation?read('Loan Account ID'):(d.loanAccountId||''),emiMonths:months,
      paymentDate:date?Utilities.formatDate(date,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'):'',
      amount:Number(isIntimation?epfReadCell_(record,'Total Amount'):(d.totalReceivedAmount||d.amount))||0,
      paymentMode:isIntimation?epfReadCell_(record,'Payment Mode'):(d.paymentMode||''),
      reference:isIntimation?epfReadCell_(record,'UPI Transaction ID / UTR'):(d.reference||'')}};
}

function epfPaymentReviewAccepted_(input) {
  return {category:input.paymentType,allocationMode:input.reviewAllocationMode,loanAccountId:input.loanAccountId,
    emiMonths:input.emiMonths||[],paymentDate:input.paymentDate,amount:input.amount,
    paymentMode:input.paymentMode,reference:input.reference};
}

function epfPaymentReviewDescription_(r) {
  r=r||{};
  return [r.category||'Payment',r.allocationMode||'',r.loanAccountId||'',
    (r.emiMonths||[]).join(', '),r.paymentDate||'', '₹'+Number(r.amount||0).toLocaleString('en-IN'),
    r.paymentMode||'',r.reference||''].filter(Boolean).join(' · ');
}

// Legacy interest is identifiable only against a dated opening balance.
// Earlier verified interest payments reduce this balance first.
function epfReviewLegacyInterest_(memberId,loan,date,due) {
  const member=epfGetMemberRecord_(memberId)||{},snapshot=epfLegacyLoanSnapshot_(memberId,member);
  const snapshotDate=snapshot.valid?epfParseLoanDate_(snapshot.date):null;
  const account=String(epfReadCell_(loan,'Loan Account ID')||'').trim();
  const open=epfGetMemberLoans_(memberId).filter(function(r){return !epfIsApartLoan_(r);});
  const start=epfParseLoanDate_(epfReadCell_(loan,'Disbursement Date')||epfReadCell_(loan,'Sanction Date'));
  let base=null,baseDate=null,includeBaseDay=false;
  const raw=epfReadCell_(loan,'Legacy Interest Balance at Opening');
  const opening=epfParseLoanDate_(epfReadCell_(loan,'Opening Balance Date'));
  if(raw!==''&&raw!=null&&opening&&isFinite(Number(raw))&&Number(raw)>=0){
    base=Number(raw);baseDate=opening;includeBaseDay=true;
  }
  // A dated September closing interest is also a valid opening balance when
  // older imported loan rows lack the separate legacy opening fields.
  const closing=epfParseLoanDate_(epfReadCell_(loan,'Outstanding As Of Date'));
  const closingInterest=epfReadCell_(loan,'Outstanding Interest');
  if(base===null&&closing&&closing.getFullYear()===2026&&closing.getMonth()===8&&closing.getDate()===30&&
     closingInterest!==''&&closingInterest!=null&&isFinite(Number(closingInterest))&&Number(closingInterest)>=0){
    base=Number(closingInterest);baseDate=closing;includeBaseDay=false;
  }
  if(base===null&&snapshotDate&&Number(snapshot.value)>0&&open.length===1&&
     epfLoanAccountIdMatches_(epfReadCell_(open[0],'Loan Account ID'),account)&&start&&start<=snapshotDate&&
     String(snapshot.source||'').indexOf('transferred to')<0){
    base=epfMemberOpeningInterest_(member,snapshotDate);baseDate=snapshotDate;
  }
  if(base===null||!baseDate||!date||date<baseDate)return null;
  const tx=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,false).records;
  const paid=tx.filter(function(r){
    const d=epfParseLoanDate_(epfReadCell_(r,'Transaction Date'));
    return epfLoanAccountIdMatches_(epfReadCell_(r,'Loan Account ID'),account)&&
      epfMemberIdMatches_(epfReadCell_(r,'Member ID'),memberId)&&
      epfNormalize_(epfReadCell_(r,'Verification Status'))==='verified'&&d&&
      (includeBaseDay?d>=baseDate:d>baseDate)&&d<=date;
  }).reduce(function(sum,r){const marked=epfReadCell_(r,'Legacy Interest Paid');return sum+Math.max(0,Number(marked===''||marked==null?epfReadCell_(r,'Interest Amount'):marked)||0);},0);
  return Math.round(Math.max(0,Math.min(base-paid,Number(due.interest)||0))*100)/100;
}

function epfAdminGetPaymentEdit(token,id,source,accountId,dateInput) {
  try {
    epfRequireAdmin_(token);
    const data=epfReviewPaymentOriginal_(id,source);
    const date=epfParseLoanDate_(dateInput||data.original.paymentDate);
    if(!date)throw new Error('Choose a valid payment date.');
    const loans=epfGetMemberLoans_(data.memberId);
    const options=loans.map(function(r){return {id:String(epfReadCell_(r,'Loan Account ID')||''),type:String(epfReadCell_(r,'Loan Type')||'')};});
    const loan=accountId?epfFindOpenMemberLoanByAccount_(loans,data.memberId,accountId):null;
    let due=null;
    if(loan){
      const snap=epfLoanDueSnapshot_(data.memberId,loan,date);
      due={principal:snap.principal,interest:snap.interest,recordedInterest:snap.recordedInterest,
        penalty:snap.penalty,legacyInterest:epfReviewLegacyInterest_(data.memberId,loan,date,snap),
        months:(snap.emiPenaltyMonths||[]).map(function(m){return {key:m.monthKey,unpaid:m.unpaidAmount};})};
    }
    return {success:true,memberId:data.memberId,original:data.original,loans:options,due:due};
  }catch(e){return {success:false,message:e.message||'Payment review could not be loaded.'};}
}

function epfApplyPaymentReviewEdits_(data,memberId,edit) {
  if(!edit)return data;
  const date=epfParseLoanDate_(edit.paymentDate),today=epfParseLoanDate_(new Date());
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(edit.paymentDate||''))||!date||date>today||
    Utilities.formatDate(date,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd')!==edit.paymentDate)
    throw new Error('Choose a valid payment date on or before today.');
  const amount=Number(edit.amount);
  if(!isFinite(amount)||amount<=0||Math.abs(amount*100-Math.round(amount*100))>0.00001)throw new Error('Enter a positive verified amount with up to two decimal places.');
  const mode=String(edit.mode||'');
  if(['EMI','LEGACY_INTEREST_ONLY','LOAN_BALANCE','FORECLOSURE'].indexOf(mode)<0)throw new Error('Choose the payment allocation type.');
  const account=String(edit.loanAccountId||'').trim();
  const loan=epfFindOpenMemberLoanByAccount_(epfGetMemberLoans_(memberId),memberId,account);
  if(!loan)throw new Error('Choose an open loan account belonging to this member.');
  const months=mode==='EMI'?epfLoanEmiMonthKeys_({emiMonths:edit.emiMonths||[]}):[];
  if(mode==='EMI'&&!months.length)throw new Error('Select the EMI month or months covered.');
  const reason=String(edit.reason||'').trim();
  if(reason.length<8||reason.length>1000)throw new Error('Enter a review reason of 8 to 1,000 characters.');
  const reference=String(edit.reference||'').trim().slice(0,120);
  const paymentMode=String(edit.paymentMode||'').trim();
  if(!paymentMode||!reference)throw new Error('Enter the verified payment mode and receipt or transaction reference.');
  const category=mode==='EMI'?'Loan EMI':mode==='FORECLOSURE'?'Foreclosure of Loan Account':'Part Payment of Loan';
  return Object.assign({},data,{paymentType:category,loanAccountId:account,emiMonths:months,emiMonth:months[0]||'',
    paymentDate:Utilities.formatDate(date,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd'),
    amount:amount,paymentMode:paymentMode,reference:reference,reviewAllocationMode:mode});
}

function epfStorePaymentReviewAudit_(data,source,original,accepted,reason,adminId,state) {
  const isIntimation=String(source).toUpperCase()==='INTIMATION';
  const table=isIntimation
    ?epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS,['Administrator Review Original','Administrator Review Accepted','Administrator Review Reason','Administrator Reviewed By','Administrator Reviewed At','Administrator Review State'])
    :epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBER_REQUESTS,['Administrator Review Original','Administrator Review Accepted','Administrator Review Reason','Administrator Reviewed By','Administrator Reviewed At','Administrator Review State']);
  const row=table.records.find(function(r){return String(epfReadCell_(r,isIntimation?'Intimation ID':'Request ID')).trim()===String(data).trim();});
  if(!row)throw new Error('The payment allocation is missing. Reconcile the submission before accepting it.');
  const saved=String(epfReadCell_(row,'Administrator Review Original')||'');
  epfSetRecordFields_(table,row,{'Administrator Review Original':saved||JSON.stringify(original),
    'Administrator Review Accepted':JSON.stringify(accepted),'Administrator Review Reason':reason,
    'Administrator Reviewed By':adminId,'Administrator Reviewed At':new Date(),'Administrator Review State':state});
}
