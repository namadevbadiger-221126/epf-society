// Historical rows and Tally snapshots are retained. Balance transfers below
// occur only after an administrator confirms a new Rebond/Additional payout.
function epfLoanTypeKey_(value) {
  const key=String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/s$/,'');
  return key==='salarysecuredloan'?'salariedsecuredloan':key;
}

// Resolve a dated member snapshot to an account only when ownership is clear.
// A snapshot is an opening balance, never another disbursement.
// Owner, 22-12-2026: every new regular loan joins the member's PLAN loan,
// whatever its loan type; only a Festival Advance stays apart (FLAN).
function epfLoanJoinsPlan_(newKey, rowType) {
  if (newKey === 'loanagainstdeposit' || epfLoanTypeKey_(rowType) === 'loanagainstdeposit') return false; // secured by a deposit (EasyLoan.js)
  return newKey === 'festivaladvance' ? epfLoanTypeKey_(rowType) === newKey : epfLoanTypeKey_(rowType) !== 'festivaladvance';
}
function epfRegularLoanBalanceSources_(memberId, excludeApplicationId, asOfInput) {
  const member=epfGetMemberRecord_(memberId)||{};
  const snapshot=epfLegacyLoanSnapshot_(memberId,member);
  const snapshotAmount=snapshot.valid?Math.max(0,Number(snapshot.value)||0):0;
  const snapshotDate=snapshotAmount?epfParseLoanDate_(snapshot.date):null;
  const loans=epfGetMemberLoans_(memberId).filter(function(row){
    return !epfIsApartLoan_(row)&&(!excludeApplicationId||String(epfReadCell_(row,'Application ID')||'')!==String(excludeApplicationId));
  });
  const sources=loans.map(function(row){
    return {accountId:String(epfReadCell_(row,'Loan Account ID')||'').trim(),
      loanType:String(epfReadCell_(row,'Loan Type')||'').trim(),
      principal:Math.max(0,Number(epfReadCell_(row,'Outstanding Principal'))||Number(epfReadCell_(row,'Principal Outstanding'))||0),
      interest:Math.max(0,Number(epfReadCell_(row,'Outstanding Interest'))||0),
      penalty:Math.max(0,Number(epfReadCell_(row,'Outstanding Penalty'))||0),
      balanceDate:epfParseLoanDate_(epfReadCell_(row,'Outstanding As Of Date')),
      balanceDated:!!epfParseLoanDate_(epfReadCell_(row,'Outstanding As Of Date')),
      memberSnapshotUsed:false, row:row};
  });
  let unresolved='';
  if(sources.some(function(row){return !row.accountId||!row.loanType;}))unresolved='An open loan is missing its account ID or loan type. Complete its mapping before consolidation.';
  if(snapshotAmount>0){
    if(sources.length!==1||!snapshotDate){
      unresolved='The member-level closing balance needs an account-specific Tally mapping before consolidation.';
    }else{
      const source=sources[0],row=source.row;
      const start=epfParseLoanDate_(epfReadCell_(row,'Disbursement Date'))||epfParseLoanDate_(epfReadCell_(row,'Sanction Date'));
      const dated=epfParseLoanDate_(epfReadCell_(row,'Outstanding As Of Date'));
      if(!start||start.getTime()>snapshotDate.getTime()){
        unresolved='The member closing balance cannot be linked to the available loan account by date.';
      }else if(dated&&dated.getTime()>=snapshotDate.getTime()){
        // The dated loan row supersedes the member snapshot.
        source.memberSnapshotUsed=true;
      }else if(source.principal===0||Math.abs(source.principal-snapshotAmount)<0.01){
        source.principal=snapshotAmount;
        source.balanceDate=snapshotDate;
        source.balanceDated=true;
        const mappedInterest=epfMemberOpeningInterest_(member,snapshotDate);
        if(mappedInterest!==null)source.interest=mappedInterest;
        source.memberSnapshotUsed=true;
      }else{
        unresolved='The loan register and member closing balance differ without a reliable balance date. Reconcile them before consolidation.';
      }
    }
  }
  // Apply verified movements after each dated balance once. Interest and
  // penalty allocations remain separate from principal.
  const asOf=epfParseLoanDate_(asOfInput||new Date());
  if(!asOf)unresolved='Choose a valid balance date for the loan review.';
  if(sources.some(function(row){return !row.balanceDate&&row.principal+row.interest+row.penalty>0;}))
    unresolved='An open account has an undated balance. Verify its balance date before consolidation.';
  if(!unresolved&&sources.length&&asOf){
    const transactions=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,false).records||[];
    sources.forEach(function(source){
      if(!source.balanceDate)return;
      if(source.balanceDate.getTime()>asOf.getTime()){unresolved='Loan '+source.accountId+' already has entries up to '+Utilities.formatDate(source.balanceDate,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy')+'. Choose a date on or after that day.';return;}
      const events=transactions.filter(function(row){
        return String(epfReadCell_(row,'Loan Account ID')||'').trim()===source.accountId&&
          epfMemberIdMatches_(epfReadCell_(row,'Member ID'),memberId)&&
          epfNormalize_(epfReadCell_(row,'Verification Status'))==='verified';
      }).map(function(row){return {row:row,date:epfParseLoanDate_(epfReadCell_(row,'Transaction Date'))};})
        .filter(function(event){return event.date&&event.date>source.balanceDate&&event.date<=asOf;})
        .sort(function(a,b){return a.date-b.date;});
      events.forEach(function(event){
        const row=event.row,type=epfNormalize_(epfReadCell_(row,'Transaction Type'));
        source.movedTo=event.date;
        const principal=Math.max(0,Number(epfReadCell_(row,'Principal Amount'))||0);
        const interest=Math.max(0,Number(epfReadCell_(row,'Interest Amount'))||0);
        const penalty=Math.abs(Number(epfReadCell_(row,'Penalty Amount'))||0);
        if(type.indexOf('disbursement')>=0||type.indexOf('disbursed')>=0){source.principal+=principal;return;}
        if(['emi','repayment','partpayment','advance','foreclosure'].some(function(k){return type.indexOf(k)>=0;})){
          source.principal=Math.max(0,source.principal-principal);
          source.interest=Math.max(0,source.interest-interest);
          source.penalty=Math.max(0,source.penalty-penalty);
        }
      });
    });
  }
  return {sources:sources,unresolved:unresolved,snapshotAmount:snapshotAmount};
}

function epfLoanConsolidationPlan_(memberId, applicationId, asOfInput) {
  const app=epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS,true).records.find(function(row){
    return String(epfReadCell_(row,'Application ID')||'').trim()===String(applicationId).trim();
  });
  if(!app||!epfMemberIdMatches_(epfReadCell_(app,'Member ID'),memberId))throw new Error('The loan application was not found for this member.');
  const loanType=String(epfReadCell_(app,'Loan Type')||'').trim();
  const key=epfLoanTypeKey_(loanType);
  if(!key)throw new Error('The application needs a loan type before consolidation.');
  let balances=epfRegularLoanBalanceSources_(memberId,applicationId,asOfInput);
  // Paid before entries already on the running loan (28-12-2026): its balance is
  // taken on the day of the last entry; epfLoPayoutBalance_ adds the interest of the new money.
  const paidOn=epfParseLoanDate_(asOfInput||new Date());
  const latest=balances.sources.reduce(function(max,row){return epfLoanJoinsPlan_(key,row.loanType)&&row.balanceDate&&row.balanceDate>max?row.balanceDate:max;},paidOn);
  if(latest>paidOn){asOfInput=latest;balances=epfRegularLoanBalanceSources_(memberId,applicationId,latest);}
  if(balances.unresolved&&key!=='loanagainstdeposit')throw new Error(balances.unresolved);
  if(balances.sources.some(function(row){return epfLoanJoinsPlan_(key,row.loanType)&&!row.balanceDated&&!row.memberSnapshotUsed&&row.principal+row.interest+row.penalty===0;}))
    throw new Error('An open regular loan account has no dated balance. Verify its balance before consolidation.');
  const sources=balances.sources.filter(function(row){return epfLoanJoinsPlan_(key,row.loanType);}).map(function(row){
    // Interest on the old principal from its last balance date to the payout
    // date is carried in too; after the payout the loan starts from that date.
    const from=row.movedTo||row.balanceDate,to=epfParseLoanDate_(asOfInput||new Date());
    const rate=Math.max(0,Number(epfReadCell_(row.row,'Annual Interest Rate'))||0);
    const days=from&&to?Math.max(0,Math.round((to.getTime()-from.getTime())/86400000)):0;
    const added=Math.round(row.principal*rate/100/365*days*100)/100;
    const day=function(d){return d?Utilities.formatDate(d,Session.getScriptTimeZone()||'Asia/Kolkata','dd-MM-yyyy'):'';};
    return {accountId:row.accountId,loanType:row.loanType,principal:row.principal,interest:Math.round((row.interest+added)*100)/100,penalty:row.penalty,memberSnapshotUsed:row.memberSnapshotUsed,
      interestRecorded:row.interest,interestAdded:added,interestDays:days,interestRate:rate,interestFrom:day(from),interestTo:day(to)};
  });
  if(sources.some(function(row){return !row.accountId;}))throw new Error('An existing regular loan has no account ID. Map it before consolidation.');
  const principal=sources.reduce(function(sum,row){return sum+row.principal;},0);
  const interest=sources.reduce(function(sum,row){return sum+row.interest;},0);
  const penalty=sources.reduce(function(sum,row){return sum+row.penalty;},0);
  return {balanceDate:latest,memberId:memberId,applicationId:applicationId,loanType:loanType,sources:sources,legacyOpening:0,
    memberSnapshotUsed:sources.some(function(row){return row.memberSnapshotUsed;}),snapshotAmount:balances.snapshotAmount,
    principal:principal,interest:interest,penalty:penalty,total:principal+interest+penalty,
    signature:JSON.stringify([key,balances.snapshotAmount,sources.slice().sort(function(a,b){return a.accountId.localeCompare(b.accountId);})])};
}

// Why an approved loan cannot be paid out on top of the member's running loan
// ('' = it can). The new money stays as sanctioned. EMIs paid since the
// sanction only make the total smaller, so they do not stop the payout.
function epfLoanConsolidationProblem_(plan, application, cashSanction) {
  if (!plan) return '';
  const rupees = function (v) { return '₹' + (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('en-IN'); };
  if (!epfLoanPolicyRecord_(application)) return plan.total > 0 ? 'This older sanction has no verified consolidated repayment terms. Review and update its sanction before disbursement.' : '';
  const atSanction = (Number(epfReadCell_(application, 'Consolidated Loan Amount')) || 0) - cashSanction;
  if (plan.principal - atSanction > 0.01) return 'The existing PLAN loan principal or sanction changed: it was ' + rupees(atSanction) + ' when this loan was sanctioned and is ' + rupees(plan.principal) + ' on the payout date. A payout added later, or a payment taken off, raised it. Check the loan in Member Portfolio before disbursement.';
  return '';
}

function epfTransferLoanBalances_(plan, targetId, adminId, transferDate) {
  const fresh = epfLoanConsolidationPlan_(plan.memberId, plan.applicationId, transferDate);
  if (fresh.signature !== plan.signature) throw new Error('The existing loan balances changed. Reconcile this disbursement before retrying.');
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Consolidated Into Account','Balance Before Consolidation','Consolidation Date','Consolidated By','Outstanding Principal','Principal Outstanding','Outstanding Interest','Outstanding Penalty','Loan Status']);
  plan.sources.forEach(function (source) {
    const record = table.records.find(function (r) {return String(epfReadCell_(r,'Loan Account ID')) === source.accountId;});
    if (!record) throw new Error('The source loan account disappeared during consolidation.');
    epfSetRecordFields_(table, record, {'Balance Before Consolidation':JSON.stringify(source), 'Consolidated Into Account':targetId, 'Consolidation Date':transferDate, 'Consolidated By':adminId, 'Outstanding Principal':0, 'Principal Outstanding':0, 'Outstanding Interest':0, 'Outstanding Penalty':0, 'Loan Status':'CONSOLIDATED'});
    epfWriteLoanAccountLedgerEntry_({'Ledger Entry ID':plan.applicationId+'-TRANSFER-'+source.accountId, 'Loan Account ID':source.accountId, 'Application ID':plan.applicationId, 'Member ID':plan.memberId, 'Entry Type':'BALANCE TRANSFER OUT', 'Transaction Date':transferDate, 'Principal Disbursed':0, 'Principal Repaid':0, 'Interest Paid':0, 'Penalty Paid':0, 'Total Amount':0, 'Outstanding Principal After':0, 'Outstanding Interest After':0, 'Outstanding Penalty After':0, 'Verification Status':'VERIFIED', 'Verified By':adminId, 'Remarks':'Internal transfer to '+targetId+'; not a receipt or payment. Original balances: '+JSON.stringify(source)}, true);
  });
  if (plan.memberSnapshotUsed) {
    const table = epfEnsureColumns_('Members', ['Regular Loan Snapshot Transferred To','Regular Loan Snapshot Transfer Amount','Regular Loan Snapshot Transfer Date']);
    const member = table.records.find(function(r){return String(epfReadCell_(r,'Member ID'))===String(plan.memberId);});
    if (!member) throw new Error('Member record is unavailable for the opening-balance transfer.');
    epfSetRecordFields_(table,member,{'Regular Loan Snapshot Transferred To':targetId,'Regular Loan Snapshot Transfer Amount':plan.snapshotAmount,'Regular Loan Snapshot Transfer Date':transferDate});
  }
  epfWriteLoanAccountLedgerEntry_({'Ledger Entry ID':plan.applicationId+'-TRANSFER-IN', 'Loan Account ID':targetId, 'Application ID':plan.applicationId, 'Member ID':plan.memberId, 'Entry Type':'BALANCE TRANSFER IN', 'Transaction Date':transferDate, 'Principal Disbursed':0, 'Principal Repaid':0, 'Interest Paid':0, 'Penalty Paid':0, 'Total Amount':0, 'Outstanding Principal After':plan.principal, 'Outstanding Interest After':plan.interest, 'Outstanding Penalty After':plan.penalty, 'Verification Status':'VERIFIED', 'Verified By':adminId, 'Remarks':'Existing balance transferred internally; not a receipt, payment, or fresh disbursement. Principal '+plan.principal+', interest '+plan.interest+', penalty '+plan.penalty+'. Sources '+JSON.stringify(plan.sources)}, true);
}
