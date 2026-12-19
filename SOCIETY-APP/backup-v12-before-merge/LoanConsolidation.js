// Historical rows and Tally snapshots are retained. Balance transfers below
// occur only after an administrator confirms a new Rebond/Additional payout.
function epfLoanConsolidationPlan_(memberId, applicationId) {
  const member = epfGetMemberRecord_(memberId);
  const legacy = epfLegacyLoanSnapshot_(memberId, member);
  const sources = epfGetMemberLoans_(memberId).filter(function (row) {
    return !epfIsFestivalLoan_(row) && String(epfReadCell_(row, 'Application ID')) !== String(applicationId);
  }).map(function (row) {
    return {accountId:String(epfReadCell_(row, 'Loan Account ID') || ''), principal:Math.max(0, Number(epfReadCell_(row, 'Outstanding Principal')) || Number(epfReadCell_(row, 'Principal Outstanding')) || 0), interest:Math.max(0, Number(epfReadCell_(row, 'Outstanding Interest')) || 0), penalty:Math.max(0, Number(epfReadCell_(row, 'Outstanding Penalty')) || 0)};
  }).filter(function (row) { return row.principal + row.interest + row.penalty > 0; });
  if (sources.some(function (row) { return !row.accountId; })) throw new Error('An existing regular loan has no account ID. The Society must map it before consolidation.');
  const opening = legacy.valid ? Number(legacy.value) || 0 : 0;
  const principal = opening + sources.reduce(function (sum, row) { return sum + row.principal; }, 0);
  const interest = sources.reduce(function (sum, row) { return sum + row.interest; }, 0);
  const penalty = sources.reduce(function (sum, row) { return sum + row.penalty; }, 0);
  return {memberId:memberId, applicationId:applicationId, sources:sources, legacyOpening:opening, principal:principal, interest:interest, penalty:penalty, total:principal+interest+penalty, signature:JSON.stringify([opening,sources.slice().sort(function(a,b){return a.accountId.localeCompare(b.accountId);})])};
}

function epfTransferLoanBalances_(plan, targetId, adminId, transferDate) {
  const fresh = epfLoanConsolidationPlan_(plan.memberId, plan.applicationId);
  if (fresh.signature !== plan.signature) throw new Error('The existing loan balances changed. Reconcile this disbursement before retrying.');
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Consolidated Into Account','Balance Before Consolidation','Consolidation Date','Consolidated By','Outstanding Principal','Principal Outstanding','Outstanding Interest','Outstanding Penalty','Loan Status']);
  plan.sources.forEach(function (source) {
    const record = table.records.find(function (r) {return String(epfReadCell_(r,'Loan Account ID')) === source.accountId;});
    if (!record) throw new Error('The source loan account disappeared during consolidation.');
    epfSetRecordFields_(table, record, {'Balance Before Consolidation':JSON.stringify(source), 'Consolidated Into Account':targetId, 'Consolidation Date':transferDate, 'Consolidated By':adminId, 'Outstanding Principal':0, 'Principal Outstanding':0, 'Outstanding Interest':0, 'Outstanding Penalty':0, 'Loan Status':'CONSOLIDATED'});
    epfWriteLoanAccountLedgerEntry_({'Ledger Entry ID':plan.applicationId+'-TRANSFER-'+source.accountId, 'Loan Account ID':source.accountId, 'Application ID':plan.applicationId, 'Member ID':plan.memberId, 'Entry Type':'BALANCE TRANSFER OUT', 'Transaction Date':transferDate, 'Principal Disbursed':0, 'Principal Repaid':0, 'Interest Paid':0, 'Penalty Paid':0, 'Total Amount':0, 'Outstanding Principal After':0, 'Outstanding Interest After':0, 'Outstanding Penalty After':0, 'Verification Status':'VERIFIED', 'Verified By':adminId, 'Remarks':'Internal transfer to '+targetId+'; not a receipt or payment. Original balances: '+JSON.stringify(source)}, true);
  });
  if (plan.legacyOpening > 0) {
    const table = epfEnsureColumns_('Members', ['Regular Loan Snapshot Transferred To','Regular Loan Snapshot Transfer Amount','Regular Loan Snapshot Transfer Date']);
    const member = table.records.find(function(r){return String(epfReadCell_(r,'Member ID'))===String(plan.memberId);});
    if (!member) throw new Error('Member record is unavailable for the opening-balance transfer.');
    epfSetRecordFields_(table,member,{'Regular Loan Snapshot Transferred To':targetId,'Regular Loan Snapshot Transfer Amount':plan.legacyOpening,'Regular Loan Snapshot Transfer Date':transferDate});
  }
  epfWriteLoanAccountLedgerEntry_({'Ledger Entry ID':plan.applicationId+'-TRANSFER-IN', 'Loan Account ID':targetId, 'Application ID':plan.applicationId, 'Member ID':plan.memberId, 'Entry Type':'BALANCE TRANSFER IN', 'Transaction Date':transferDate, 'Principal Disbursed':0, 'Principal Repaid':0, 'Interest Paid':0, 'Penalty Paid':0, 'Total Amount':0, 'Outstanding Principal After':plan.principal, 'Outstanding Interest After':plan.interest, 'Outstanding Penalty After':plan.penalty, 'Verification Status':'VERIFIED', 'Verified By':adminId, 'Remarks':'Existing balance transferred internally; not a receipt, payment, or fresh disbursement. Principal '+plan.principal+', interest '+plan.interest+', penalty '+plan.penalty+'. Sources '+JSON.stringify(plan.sources)}, true);
}
