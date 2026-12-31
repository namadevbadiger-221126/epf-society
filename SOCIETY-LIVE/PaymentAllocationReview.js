// Review a single received payment across verified Society heads.
// Each component has a stable child reference for safe accounting retries.
function epfAllocationMoney_(value,label,allowZero) {
  const n=Number(value);
  if(value===''||value==null||!Number.isFinite(n)||n<0||(!allowZero&&n===0)||
      Math.abs(n*100-Math.round(n*100))>0.00001)throw new Error('Enter a valid '+label+' with up to two decimal places.');
  return Math.round(n*100)/100;
}
function epfAllocationRecord_(id,source) {
  const isInt=String(source).toUpperCase()==='INTIMATION';
  if(!isInt&&String(source).toUpperCase()!=='REQUEST')throw new Error('Unknown payment source.');
  epfPnOne_(id,source);
  const name=isInt?EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS:EPF_PORTAL_SHEETS.MEMBER_REQUESTS;
  const table=epfEnsureColumns_(name,['Payment Allocation Plan','Payment Allocation State','Payment Allocation Started At',
    'Payment Allocation Error','Payment Allocation Email Attempted','Administrator Review Original','Administrator Review Accepted',
    'Administrator Review Reason','Administrator Reviewed By','Administrator Reviewed At','Administrator Review State']);
  const row=table.records.find(function(r){return String(epfReadCell_(r,isInt?'Intimation ID':'Request ID')).trim()===String(id).trim();});
  if(!row)throw new Error('Payment allocation record was not found.');
  const parentTable=epfReadTable_(isInt?EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS:EPF_PORTAL_SHEETS.MEMBER_REQUESTS,true);
  const parent=parentTable.records.find(function(r){return String(epfReadCell_(r,isInt?'Intimation ID':'Request ID')).trim()===String(id).trim();});
  if(!parent)throw new Error('Payment submission was not found.');
  return {isInt:isInt,table:table,row:row,parentTable:parentTable,parent:parent,
    memberId:String(epfReadCell_(parent,'Member ID')||'').trim(),
    status:epfNormalize_(epfReadCell_(parent,isInt?'Verification Status':'Request Status')),
    state:String(epfReadCell_(row,'Payment Allocation State')||'').toUpperCase()};
}
function epfAssertNoStartedPaymentPlan_(id,source) {
  const isInt=String(source).toUpperCase()==='INTIMATION';
  const table=epfReadTable_(isInt?EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS:EPF_PORTAL_SHEETS.MEMBER_REQUESTS,false);
  const row=table.records.find(function(r){return String(epfReadCell_(r,isInt?'Intimation ID':'Request ID')).trim()===String(id).trim();});
  if(row&&String(epfReadCell_(row,'Payment Allocation State')||'').trim())
    throw new Error('A split allocation has already started. Open the allocation review to resume or reconcile it.');
}
function epfLoanLegacyInterestDetails_(memberId,loan,date,due) {
  const member=epfGetMemberRecord_(memberId)||{},snapshot=epfLegacyLoanSnapshot_(memberId,member);
  const opening=epfParseLoanDate_(epfReadCell_(loan,'Opening Balance Date'));
  const open=epfGetMemberLoans_(memberId).filter(function(r){return !epfIsApartLoan_(r);});
  const useMember=!opening&&snapshot.valid&&Number(snapshot.value)>0&&open.length===1&&
    epfLoanAccountIdMatches_(epfReadCell_(open[0],'Loan Account ID'),epfReadCell_(loan,'Loan Account ID'));
  const record=useMember?member:loan;
  const through=epfParseLoanDate_(epfReadCell_(record,'Legacy Interest Through Date'));
  const closing=opening?new Date(opening.getFullYear(),opening.getMonth(),opening.getDate()-1):
    (useMember?epfParseLoanDate_(snapshot.date):epfParseLoanDate_(epfReadCell_(loan,'Outstanding As Of Date')));
  const start=through?new Date(through.getFullYear(),through.getMonth(),through.getDate()+1):null;
  const fmt=function(d){return d?Utilities.formatDate(d,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy'):'';};
  return {remaining:epfReviewLegacyInterest_(memberId,loan,date,due),bookedThrough:fmt(through),
    calculationFrom:fmt(start),calculationThrough:fmt(closing),
    baseAmount:epfReadCell_(record,'Legacy Interest Base Amount'),
    calculatedAddition:epfReadCell_(record,'Legacy Interest Calculated Addition')};
}
function epfAdminGetAllocationContext(token,id,source,account,dateInput) {
  try{
    const admin=epfRequireAdmin_(token),rec=epfAllocationRecord_(id,source);
    // Whose payment this is, for the head of the page.
    const who={memberId:rec.memberId,name:String(epfReadCell_(epfGetMemberRecord_(rec.memberId)||{},'Full Name')||'').trim()};
    if(rec.state&&rec.state!=='DRAFT'){
      const saved=String(epfReadCell_(rec.row,'Payment Allocation Plan')||'');
      return {success:true,who:who,locked:true,state:rec.state,saved:saved?JSON.parse(saved):null};
    }
    const original=epfReviewPaymentOriginal_(id,source).original;
    const loans=epfGetMemberLoans_(rec.memberId);
    const options=loans.map(function(l){return {id:String(epfReadCell_(l,'Loan Account ID')||''),type:String(epfReadCell_(l,'Loan Type')||'')};});
    const apps=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,false).records.filter(function(a){
      return epfMemberIdMatches_(epfReadCell_(a,'Member ID'),rec.memberId)&&
        epfNormalize_(epfReadCell_(a,'Application Status'))==='sanctionedpendingprocessingfee'&&
        epfNormalize_(epfReadCell_(a,'Processing Fee Status'))==='pending'&&Number(epfReadCell_(a,'Processing Fee Due'))>0;
    }).map(function(a){return {id:String(epfReadCell_(a,'Application ID')),due:Number(epfReadCell_(a,'Processing Fee Due'))};});
    let due=null;
    if(account){
      const loan=epfFindOpenMemberLoanByAccount_(loans,rec.memberId,account),date=epfParseLoanDate_(dateInput||original.paymentDate);
      if(!loan||!date)throw new Error('Select a valid member loan and date.');
      const snap=epfLoanDueSnapshot_(rec.memberId,loan,date),legacy=epfLoanLegacyInterestDetails_(rec.memberId,loan,date,snap);
      due={principal:snap.principal,interest:snap.interest,penalty:snap.penalty,legacy:legacy,
        months:(snap.emiPenaltyMonths||[]).map(function(m){return {key:m.monthKey,dueDate:m.dueDate,unpaid:m.unpaidAmount,penalty:m.pendingPenalty};})};
    }
    original.allocationMode=String(epfReadCell_(rec.row,'Loan Allocation Mode')||'');
    const parts=rec.isInt?epfPaParts_(id,rec.memberId):[];
    if(parts.length>1)original.category=parts.map(function(p){return p.category+' ₹'+p.amount.toLocaleString('en-IN');}).join(' + ');
    return {success:true,who:who,original:original,parts:parts.length>1?parts.map(function(p){return p.line;}):[],loans:options,applications:apps,due:due,
      bank:account?null:epfBpContext_(admin,rec,original),numberOfShares:Number(epfReadCell_(rec.row,'Number of Shares'))||0,shares:account?null:epfShareReviewContext_(rec.memberId),
      applicationId:String(epfReadCell_(rec.row,'Loan Application ID')||'')};
  }catch(e){return {success:false,message:e.message};}
}
function epfBuildPaymentAllocationPlan_(rec,input,adminId) {
  if(!input||!Array.isArray(input.lines)||!input.lines.length||input.lines.length>12)throw new Error('Add between 1 and 12 allocation lines.');
  const date=String(input.paymentDate||''),parsed=epfParseLoanDate_(date),today=epfParseLoanDate_(new Date());
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!parsed||parsed>today||
     Utilities.formatDate(parsed,Session.getScriptTimeZone()||'Asia/Kolkata','yyyy-MM-dd')!==date)throw new Error('Choose a valid payment date on or before today.');
  const total=epfAllocationMoney_(input.amount,'verified payment amount',false);
  const mode=String(input.paymentMode||'').trim(),reference=String(input.reference||'').trim().slice(0,120);
  const reason=String(input.reason||'').trim();
  if(!mode||!reference||reason.length<8||reason.length>1000)throw new Error('Enter payment mode, reference and a review reason of 8 to 1,000 characters.');
  const seen={},lines=[];
  input.lines.forEach(function(line,index){
    const kind=String(line.kind||''),amount=epfAllocationMoney_(line.amount,'component amount',false);
    let d={paymentDate:date,paymentMode:mode,reference:reference,amount:amount,totalReceivedAmount:amount,
      appliedAmount:amount,cashAppliedAmount:amount,creditAmount:0,priorCreditUsed:0,priorCreditApplications:[]};
    if(['LOAN_PAID','EMI','ADVANCE','LEGACY_INTEREST_ONLY','PENALTY_ONLY','LOAN_BALANCE','FORECLOSURE','CUSTOM'].indexOf(kind)>=0){
      const account=String(line.loanAccountId||'').trim(),key='loan:'+account.toUpperCase();
      if(seen[key])throw new Error('Use one allocation line per loan account. Combine its interest and principal in that line.');
      seen[key]=true;
      const loan=epfFindOpenMemberLoanByAccount_(epfGetMemberLoans_(rec.memberId),rec.memberId,account);
      if(!loan)throw new Error('Select an open loan belonging to this member.');
      if(kind==='ADVANCE'&&!epfIsFestivalLoan_(loan))throw new Error('The one-time advance option is for Festival Advance accounts.');
      if(kind==='EMI'&&epfIsFestivalLoan_(loan))throw new Error('Use the Festival Advance repayment option for this account.');
      const snap=epfLoanDueSnapshot_(rec.memberId,loan,parsed);
      // The portal works out what the money pays, as when the member sends it (epfPlanLoanPayment_).
      const paid=kind==='LOAN_PAID'?epfPaLoanPaid_(rec.memberId,account,amount,date):null;
      const months=paid?paid.emiMonths:kind==='EMI'?epfLoanEmiMonthKeys_({emiMonths:line.emiMonths||[]}):[];
      if(kind==='EMI'){
        const eligible=(snap.emiPenaltyMonths||[]).filter(function(m){
          const due=epfParseLoanDate_(m.dueDate);return due&&due<=parsed&&Number(m.unpaidAmount)>0;
        }).map(function(m){return String(m.monthKey);});
        if(!months.length||months.some(function(m,i){return eligible[i]!==m;}))throw new Error('Select the oldest unpaid EMI months whose due dates are on or before the payment date.');
      }
      d.paymentType=paid?paid.paymentType:kind==='EMI'?'Loan EMI':kind==='ADVANCE'?'Advance EMI':kind==='FORECLOSURE'?'Foreclosure of Loan Account':'Part Payment of Loan';
      d.loanAccountId=account;d.emiMonths=months;d.emiMonth=months[0]||'';
      d.reviewAllocationMode=paid?'':kind;d.reviewPreview=true;
      if(paid)d.shareNote=paid.text;
      if(kind==='CUSTOM'){
        const custom=line.custom||{},interest=epfAllocationMoney_(custom.interest,'interest allocation',true),
          penalty=epfAllocationMoney_(custom.penalty,'penalty allocation',true),principal=epfAllocationMoney_(custom.principal,'principal allocation',true);
        if(Math.abs(interest+penalty+principal-amount)>0.005)throw new Error('Custom interest, penalty and principal must equal the loan line amount.');
        d.reviewCustomAllocation={interest:interest,penalty:penalty,principal:principal,
          override:line.override===true,reason:reason,authorizedBy:adminId};
      }
      if(line.afterTopUp===true){
        // Owner's decision 21-12-2026: an old payment dated before a later loan
        // payout / top-up is recorded after the latest entry as a principal
        // reduction (epfAfterTopUpPlacement_ in PortalIntegration.js).
        if(kind!=='LOAN_BALANCE')throw new Error('"Record after the top-up" is for a Part payment of loan balance line.');
        if(Number(line.extraInterest)>0)throw new Error('Extra interest cannot be added to a payment recorded after the top-up.');
        d.reviewAfterTopUpBy=adminId;
      }
      const extra=epfAllocationMoney_(line.extraInterest||0,'extra interest',true);
      if(extra>0){
        if(['FORECLOSURE','LOAN_BALANCE','CUSTOM'].indexOf(kind)<0)throw new Error('Extra interest can be added only to a Foreclosure, Part payment or Administrator allocation line.');
        if(extra>amount+0.005)throw new Error('Extra interest cannot be more than the loan line amount.');
        const from=String(line.extraInterestFrom||''),to=String(line.extraInterestTo||'');
        const pf=epfParseLoanDate_(from),pt=epfParseLoanDate_(to);
        if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||!pf||!pt||pf>pt||pt>parsed)
          throw new Error('Enter the period the extra interest is for (From and To, To not after the payment date), e.g. 01-04-2026 to 31-07-2026.');
        d.reviewExtraInterest=extra;d.reviewExtraInterestBy=adminId;d.reviewExtraInterestFrom=from;d.reviewExtraInterestTo=to;
      }
      const a=epfLoanPaymentAllocation_(rec.memberId,paid?JSON.parse(JSON.stringify(d)):d);
      delete d.reviewPreview;
      d.previewBreakdown={interest:a.interestPaid,legacyInterest:a.legacyInterestPaid,penalty:a.penaltyPaid,
        principal:a.principalPaid,penaltyAdded:a.penaltyAdded};
      if(extra>0)d.previewExtraInterest=extra;
      if(a.afterTopUp)d.previewAfterTopUp=a.afterTopUp;
      if(kind==='EMI'&&Object.keys(a.emiMonthAllocations||{}).length===0)throw new Error('The payment leaves no amount for the selected EMI after interest and penalty. Choose legacy interest or a part payment.');
    }else if(kind==='SHARE'){
      if(seen.share)throw new Error('Use one share contribution line.');seen.share=true;
      epfShareReviewShares_(rec.memberId,line,amount,d);
    }else if(kind==='SHARE_FEE'){
      if(seen.shareFee)throw new Error('Use one share fee line.');seen.shareFee=true;
      epfShareReviewFee_(rec.memberId,line,amount,d);
    }else if(kind==='PROCESSING_FEE'){
      const app=String(line.applicationId||'').trim(),key='app:'+app;
      if(!app||seen[key])throw new Error('Select a distinct loan application for each processing fee.');seen[key]=true;
      const due=epfCurrentProcessingFeeDue_(app,rec.memberId);
      if(!(due>0)||amount>due+0.005)throw new Error('Processing fee exceeds the pending fee for the selected application.');
      d.paymentType='Loan Processing Fee';d.loanApplicationId=app;
    }else throw new Error('Choose a supported allocation component.');
    lines.push({kind:kind,amount:amount,details:d});
  });
  if(Math.abs(lines.reduce(function(s,l){return s+l.amount;},0)-total)>0.005)throw new Error('Allocation lines must add up to the verified payment amount.');
  return {paymentDate:date,amount:total,paymentMode:mode,reference:reference,reason:reason,lines:lines,asSent:input.asSent===true};
}
// What a loan amount pays on a day: whole EMIs due, then advance, the rest a part payment.
function epfPaLoanPaid_(memberId,account,amount,date) {
  const loan=epfPayOptions_(memberId,date,true).loans.find(function(l){return epfLoanAccountIdMatches_(l.ref,account);});
  if(!loan)throw new Error('Select an open loan belonging to this member.');
  return epfPlanLoanPayment_(loan,amount);
}
// A payment sent for two purposes (MemberPay.js): its parts, each as an allocation line.
function epfPaParts_(id,memberId) {
  const rows=epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS,false).records.filter(function(r){
    return String(epfReadCell_(r,'Intimation ID')||'').trim()===String(id).trim()&&epfMemberIdMatches_(epfReadCell_(r,'Member ID'),memberId);});
  if(rows.length<2)return [];
  return rows.map(function(r){
    const kind=epfPvKind_(r),amount=epfCbRound_(Number(epfReadCell_(r,'Component Amount'))||0);
    const line={kind:{LOAN:'LOAN_PAID',PENALTY:'PENALTY_ONLY',SHARES:'SHARE',SHAREFEE:'SHARE_FEE',FEE:'PROCESSING_FEE'}[kind]||'',amount:amount,
      loanAccountId:String(epfReadCell_(r,'Loan Account ID')||''),applicationId:String(epfReadCell_(r,'Loan Application ID')||''),numberOfShares:Number(epfReadCell_(r,'Number of Shares'))||0};
    if(String(epfReadCell_(r,'Loan Allocation Mode')||'').trim().toUpperCase()==='LEGACY_INTEREST_ONLY')line.kind='LEGACY_INTEREST_ONLY';
    // Less than the price of the shares: kept for the member, the rest stays due.
    if(kind==='SHARES'&&!(line.numberOfShares>0)){const h=epfPpHeld_(memberId,'SHARES');line.numberOfShares=h.held>0.005?Math.max(5,Math.round((h.full||525)/105)):5;line.shareRest='DUE';}
    return {category:String(epfReadCell_(r,'Payment Category')||''),amount:amount,line:line};
  });
}
// "Loan EMI ₹6,000 + Share Contribution ₹525" for the lists; empty for one purpose.
function epfPaPartsText_(rows) {
  return rows.length<2?'':rows.map(function(r){return String(epfReadCell_(r,'Payment Category')||'')+' ₹'+(Number(epfReadCell_(r,'Component Amount'))||0).toLocaleString('en-IN');}).join(' + ');
}
// Accepts a payment with two purposes exactly as the member divided it.
function epfPaAcceptAsSent_(token,id,parts,remarks,bankRowId) {
  const o=epfReviewPaymentOriginal_(id,'INTIMATION').original,sum=epfCbRound_(parts.reduce(function(s,p){return s+p.amount;},0));
  if(Math.abs(sum-o.amount)>0.005||parts.some(function(p){return !p.line.kind;}))throw new Error('This payment has two purposes, and their amounts do not make up ₹'+Number(o.amount).toLocaleString('en-IN')+'. Open “Review payment allocation” and enter them.');
  const input={paymentDate:o.paymentDate,amount:o.amount,paymentMode:o.paymentMode||'UPI',reference:String(o.reference||'').trim()||'NOT GIVEN',
    reason:'Accepted as the member divided it. '+String(remarks||'').trim().slice(0,600),bankRowId:bankRowId||'',lines:parts.map(function(p){return p.line;}),asSent:true};
  const seen=epfAdminPreviewPaymentAllocation(token,id,'INTIMATION',input);
  if(!seen.success)throw new Error(seen.message);
  input.previewFingerprint=seen.fingerprint;
  return epfAdminAcceptPaymentAllocation(token,id,'INTIMATION',input);
}
function epfAllocationEmailDetails_(plan,original,lines) {
  if(plan.asSent)return {paymentType:'Multiple verified components',totalReceivedAmount:plan.amount,paymentDate:plan.paymentDate,paymentMode:plan.paymentMode,reference:plan.reference,splitAllocations:lines};
  return {paymentType:'Multiple verified components',totalReceivedAmount:plan.amount,paymentDate:plan.paymentDate,
    paymentMode:plan.paymentMode,reference:plan.reference,splitAllocations:lines,
    adminReview:{original:original,accepted:{category:'Multiple verified components',amount:plan.amount,
      paymentDate:plan.paymentDate,paymentMode:plan.paymentMode,reference:plan.reference},reason:plan.reason}};
}
function epfAdminPreviewPaymentAllocation(token,id,source,input) {
  try{
    const admin=epfRequireAdmin_(token),rec=epfAllocationRecord_(id,source);
    if(rec.state&&rec.state!=='DRAFT')throw new Error('This allocation is already being processed. Resume the saved plan.');
    const original=epfReviewPaymentOriginal_(id,source).original;
    const plan=epfBuildPaymentAllocationPlan_(rec,input,admin.userId);
    epfBpRequire_(admin,epfBpOfPlan_(rec,plan),input&&input.bankRowId);
    const email=epfSendPaymentConfirmationEmail_(rec.memberId,'Assigned on acceptance',epfAllocationEmailDetails_(plan,original,plan.lines),true);
    return {success:true,plan:plan,email:email,fingerprint:epfHash_(JSON.stringify(plan))};
  }catch(e){return {success:false,message:e.message};}
}
function epfAdminAcceptPaymentAllocation(token,id,source,input) {
  let claimed=false,rec=null,plan=null,admin=null,bankHit=null;
  try{
    admin=epfRequireAdmin_(token);rec=epfAllocationRecord_(id,source);
    const lock=LockService.getScriptLock();lock.waitLock(15000);
    try{
      rec=epfAllocationRecord_(id,source);
      if(rec.state==='POSTED')return {success:true,message:'This payment was already recorded.'};
      const saved=String(epfReadCell_(rec.row,'Payment Allocation Plan')||'');
      if(rec.state==='PROCESSING'){
        const started=new Date(epfReadCell_(rec.row,'Payment Allocation Started At')).getTime();
        if(Date.now()-started<600000)throw new Error('This payment is being processed. Wait before retrying.');
      }
      if(saved){
        plan=JSON.parse(saved);
        if(!input||JSON.stringify(input)!==JSON.stringify(plan.input))throw new Error('A saved allocation exists. Resume that exact plan or reconcile it in the Society records.');
      }else{
        const original=epfReviewPaymentOriginal_(id,source).original;
        plan=epfBuildPaymentAllocationPlan_(rec,input,admin.userId);
        if(!input.previewFingerprint||input.previewFingerprint!==epfHash_(JSON.stringify(plan)))
          throw new Error('The allocation or loan balances changed after preview. Preview again before accepting.');
        plan.input=input;plan.original=original;
      }
      bankHit=epfBpRequire_(admin,epfBpOfPlan_(rec,plan),plan.input&&plan.input.bankRowId);
      epfSetRecordFields_(rec.table,rec.row,{'Payment Allocation Plan':JSON.stringify(plan),'Payment Allocation State':'PROCESSING',
        'Payment Allocation Started At':new Date(),'Payment Allocation Error':'',
        'Administrator Review Original':JSON.stringify(plan.original),'Administrator Review Accepted':JSON.stringify(plan),
        'Administrator Review Reason':plan.reason,'Administrator Reviewed By':admin.userId,'Administrator Reviewed At':new Date(),
        'Administrator Review State':'PREPARED'});
      SpreadsheetApp.flush();claimed=true;
    }finally{lock.releaseLock();}
    const receipts=[],acceptedLines=[];
    plan.lines.forEach(function(line,i){
      const child=String(id)+'-S'+String(i+1).padStart(2,'0');
      const d=JSON.parse(JSON.stringify(line.details));
      if(d.previewBreakdown)d.reviewExpectedBreakdown=d.previewBreakdown;
      epfShareReviewBefore_(child,rec.memberId,d,admin.userId);
      const receipt=epfCommitVerifiedPayment_(child,rec.memberId,d,admin.userId);
      if(d.journalWarning)throw new Error('Component '+(i+1)+' needs journal reconciliation: '+d.journalWarning);
      epfShareReviewAfter_(child,rec.memberId,d,admin);
      receipts.push(receipt);
      if(d.paymentBreakdown){
        const b=d.paymentBreakdown;
        d.previewBreakdown={interest:b.interestPaid,legacyInterest:b.legacyInterestPaid,penalty:b.penaltyPaid,
          principal:b.principalPaid,penaltyAdded:b.penaltyAdded};
      }
      acceptedLines.push({kind:line.kind,amount:line.amount,details:d});
    });
    rec=epfAllocationRecord_(id,source);
    epfSetRecordFields_(rec.parentTable,rec.parent,rec.isInt?
      {'Verification Status':'VERIFIED','Verified By':admin.userId,'Verification Date':new Date(),'Verification Remarks':'Split allocation accepted. Receipts: '+receipts.join(', ')}:
      {'Request Status':'VERIFIED','Decision By':admin.userId,'Decision Date':new Date(),'Verification Remarks':'Split allocation accepted. Receipts: '+receipts.join(', ')});
    const acceptedPlan=Object.assign({},plan,{lines:acceptedLines});
    // The other rows of a payment sent for two purposes; the plan stays on the first.
    if(rec.isInt)rec.table.records.filter(function(r){return r._rowNumber!==rec.row._rowNumber&&String(epfReadCell_(r,'Intimation ID')||'').trim()===String(id).trim()&&epfMemberIdMatches_(epfReadCell_(r,'Member ID'),rec.memberId);})
      .forEach(function(r){epfSetRecordFields_(rec.table,r,{'Accounting Status':'POSTED','Remarks':String(epfReadCell_(r,'Remarks')||'')+' | Accepted with '+id+': '+receipts.join(', ')});});
    if(rec.isInt)epfSetRecordFields_(rec.table,rec.row,{'Accounting Status':'POSTED'});
    epfSetRecordFields_(rec.table,rec.row,{'Payment Allocation State':'POSTED','Administrator Review State':'ACCEPTED',
      'Administrator Review Accepted':JSON.stringify(acceptedPlan),
      'Payment Allocation Email Attempted':new Date()});
    SpreadsheetApp.flush();
    const email=epfSendPaymentConfirmationEmail_(rec.memberId,receipts.join(', '),epfAllocationEmailDetails_(plan,plan.original,acceptedLines),false,rec.isInt?id:'');
    return {success:true,receiptNumber:receipts.join(', '),message:'Payment allocation recorded. Receipts: '+receipts.join(', ')+'.'+epfBpLink_(admin,bankHit,id,source)+' '+(email.message|| (email.sent?'The receipt email waits in Emails to be sent.':''))};
  }catch(e){
    if(claimed&&rec){try{rec=epfAllocationRecord_(id,source);epfSetRecordFields_(rec.table,rec.row,{
      'Payment Allocation State':'NEEDS_REVIEW','Payment Allocation Error':String(e.message).slice(0,1000)});}catch(ignore){}}
    return {success:false,message:(e.message||'Allocation could not be recorded.')+(claimed?' The saved plan must be reconciled or resumed without changes.':'')};
  }
}
