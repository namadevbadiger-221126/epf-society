/*
 * Administrator-only duplicate loan/application review.
 * Records are soft-voided, never physically deleted, so the original row and
 * financial evidence remain available for audit.
 */
const EPF_LOAN_DUPLICATE_AUDIT_SHEET_ = 'Loan Duplicate Resolution Log';

function epfLoanRecordIsDuplicateVoided_(record) {
  if (!record) return false;
  const status = epfNormalize_(epfReadCell_(record, 'Loan Status') || epfReadCell_(record, 'Application Status'));
  const integrity = epfNormalize_(epfReadCell_(record, 'Record Integrity Status'));
  return ['duplicatevoid', 'voidduplicate', 'voidedduplicate'].indexOf(status) >= 0 ||
    ['duplicatevoid', 'voidduplicate', 'voidedduplicate'].indexOf(integrity) >= 0 ||
    !!String(epfReadCell_(record, 'Duplicate Resolution ID') || '').trim();
}

// Verify / Process Loan Applications: the member's name for the list, and the
// member's other live applications, so a duplicate can be removed on the case.
function epfLoanQueueExtras_(result, visibleRows, allRows) {
  const names = Object.create(null), byMember = Object.create(null);
  const key = function (row) { const id = String(epfReadCell_(row, 'Member ID') || '').trim(); return epfMemberIdKey_(id) || id.toUpperCase(); };
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (row) { if (key(row)) names[key(row)] = String(epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'Member Name') || '').trim(); });
  allRows.forEach(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Application Status'));
    if (!key(row) || epfLoanRecordIsDuplicateVoided_(row) || !(epfIsActiveLoanApplicationStatus_(status) || status === 'disbursed')) return;
    (byMember[key(row)] = byMember[key(row)] || []).push(row);
  });
  result.rows.forEach(function (out, i) {
    const row = visibleRows[i];
    out._memberName = names[key(row)] || '';
    out._easy = epfEzAdminInfo_(row);
    out._row = Number(row._rowNumber) || 0;
    out._others = epfLoanRecordIsDuplicateVoided_(row) || !epfIsActiveLoanApplicationStatus_(epfReadCell_(row, 'Application Status')) ? [] : (byMember[key(row)] || []).filter(function (other) {
      return Number(other._rowNumber) !== Number(row._rowNumber) && epfIsFestivalLoan_(other) === epfIsFestivalLoan_(row) && epfIsDepositLoan_(other) === epfIsDepositLoan_(row);
    }).map(function (other) {
      return { row: Number(other._rowNumber) || 0, applicationId: String(epfReadCell_(other, 'Application ID') || '').trim(), loanAccountId: String(epfReadCell_(other, 'Loan Account ID') || '').trim(),
        memberId: String(epfReadCell_(other, 'Member ID') || '').trim(), loanType: String(epfReadCell_(other, 'Loan Type') || ''), purpose: String(epfReadCell_(other, 'Loan Purpose') || ''),
        amount: Number(epfReadCell_(other, 'Requested Loan Amount')) || 0, date: String(epfToClientValue_(epfReadCell_(other, 'Application Date')) || ''),
        status: String(epfReadCell_(other, 'Application Status') || ''), active: epfIsActiveLoanApplicationStatus_(epfReadCell_(other, 'Application Status')) };
    });
  });
}

function epfLoanDuplicateReviewEntry_(sourceType, row, memberName) {
  return {
    sourceType: sourceType,
    rowNumber: Number(row._rowNumber) || 0,
    memberId: String(epfReadCell_(row, 'Member ID') || '').trim(),
    memberName: String(memberName || ''),
    loanAccountId: String(epfReadCell_(row, 'Loan Account ID') || '').trim(),
    applicationId: String(epfReadCell_(row, 'Application ID') || '').trim(),
    loanType: String(epfReadCell_(row, 'Loan Type') || ''),
    loanPurpose: String(epfReadCell_(row, 'Loan Purpose') || epfReadCell_(row, 'Purpose') || '').trim(),
    status: String(epfReadCell_(row, 'Loan Status') || epfReadCell_(row, 'Application Status') || ''),
    date: epfToClientValue_(epfReadCell_(row, 'Sanction Date') || epfReadCell_(row, 'Application Date') || epfReadCell_(row, 'Disbursement Date')),
    sanctionedAmount: Number(epfReadCell_(row, 'Loan Amount Sanctioned') || epfReadCell_(row, 'Sanctioned Amount') || epfReadCell_(row, 'Requested Loan Amount')) || 0,
    requestedAmount: Number(epfReadCell_(row, 'Requested Loan Amount') || epfReadCell_(row, 'Loan Requested') || 0) || 0,
    disbursedAmount: Number(epfReadCell_(row, 'Loan Amount Disbursed') || epfReadCell_(row, 'Total Disbursed Amount') || epfReadCell_(row, 'Disbursement Amount This Spell')) || 0,
    outstandingPrincipal: Number(epfReadCell_(row, 'Outstanding Principal') || epfReadCell_(row, 'Principal Outstanding')) || 0,
    outstandingInterest: Number(epfReadCell_(row, 'Outstanding Interest')) || 0,
    outstandingPenalty: Number(epfReadCell_(row, 'Outstanding Penalty')) || 0
  };
}

function epfLoanDuplicateEntryMatches_(entry, search) {
  const text = [entry.memberId, entry.memberName, entry.loanAccountId, entry.applicationId, entry.loanType, entry.loanPurpose, entry.status].join(' ');
  return epfNormalize_(text).indexOf(search) >= 0;
}

function epfAdminGetLoanDuplicateReview(token, query) {
  const admin = epfRequireAdmin_(token);
  const search = epfNormalize_(String(query || '').trim());
  const members = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const memberNameById = {};
  members.forEach(function (row) {
    memberNameById[String(epfReadCell_(row, 'Member ID') || '').trim()] = String(epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'Member Name') || '');
  });

  const loanRows = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records;
  const appRows = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records;
  const linkedAccountIds = {};
  const linkedApplicationIds = {};
  loanRows.forEach(function (row) {
    if (epfLoanRecordIsDuplicateVoided_(row)) return;
    const accountId = String(epfReadCell_(row, 'Loan Account ID') || '').trim();
    const applicationId = String(epfReadCell_(row, 'Application ID') || '').trim();
    if (accountId) linkedAccountIds[accountId] = true;
    if (applicationId) linkedApplicationIds[applicationId] = true;
  });

  const groups = {};
  function add(sourceType, row) {
    const memberId = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!memberId || epfIsFestivalLoan_(row) || epfLoanRecordIsDuplicateVoided_(row)) return;
    if (sourceType === 'LOANS' && ['consolidated','merged'].indexOf(epfNormalize_(epfReadCell_(row, 'Loan Status'))) >= 0) return;
    const entry = epfLoanDuplicateReviewEntry_(sourceType, row, memberNameById[memberId] || '');
    if (!entry.loanAccountId && !entry.applicationId) return;
    // Existing loan accounts are reviewed together for reconciliation. Pending
    // applications are matched more narrowly: same member and same stated
    // purpose, so unrelated applications are not presented as duplicates.
    const purposeKey = epfNormalize_(entry.loanPurpose);
    if (sourceType === 'LOAN_APPLICATIONS' && !purposeKey) return;
    const key = sourceType === 'LOANS'
      ? sourceType + '|' + memberId + '|' + epfLoanTypeKey_(entry.loanType)
      : sourceType + '|' + memberId + '|' + purposeKey;
    if (!groups[key]) groups[key] = {
      sourceType: sourceType, memberId: memberId, memberName: entry.memberName,
      matchType: sourceType === 'LOAN_APPLICATIONS' ? 'SAME_PURPOSE_APPLICATION' : 'MULTIPLE_LOAN_ACCOUNTS',
      loanPurpose: entry.loanPurpose, records: []
    };
    groups[key].records.push(entry);
  }

  loanRows.forEach(function (row) { add('LOANS', row); });
  appRows.forEach(function (row) {
    if (epfLoanRecordIsDuplicateVoided_(row) || epfIsFestivalLoan_(row)) return;
    if (!epfIsActiveLoanApplicationStatus_(epfReadCell_(row, 'Application Status'))) return;
    const accountId = String(epfReadCell_(row, 'Loan Account ID') || '').trim();
    const applicationId = String(epfReadCell_(row, 'Application ID') || '').trim();
    if ((accountId && linkedAccountIds[accountId]) || (applicationId && linkedApplicationIds[applicationId])) return;
    add('LOAN_APPLICATIONS', row);
  });

  const resultGroups = Object.keys(groups).map(function (key) { return groups[key]; }).filter(function (group) {
    if (search) return group.records.some(function (entry) { return epfLoanDuplicateEntryMatches_(entry, search); });
    return group.records.length > 1;
  }).sort(function (a, b) {
    return a.memberName.localeCompare(b.memberName) || a.sourceType.localeCompare(b.sourceType);
  }).slice(0, 100).map(function (group) {
    group.records.sort(function (a, b) { return a.rowNumber - b.rowNumber; });
    return group;
  });

  return epfToClientValue_({
    success: true,
    adminId: String(admin.userId || ''),
    search: String(query || ''),
    groups: resultGroups,
    message: resultGroups.length ? '' : (search
      ? 'No possible duplicate loan records matched that search. Only accounts in the same member register are compared.'
      : 'No member has more than one countable regular-loan record in the loan or application registers.')
  });
}

function epfLoanDuplicateFindRow_(table, rowNumber, memberId, expectedAccountId, expectedApplicationId) {
  const row = table.records.find(function (item) { return Number(item._rowNumber) === Number(rowNumber); });
  if (!row) throw new Error('The selected row moved or was removed. Reload the duplicate review list before acting.');
  if (String(epfReadCell_(row, 'Member ID') || '').trim() !== String(memberId || '').trim()) throw new Error('The selected row no longer belongs to the displayed member. Reload the review list.');
  if (String(epfReadCell_(row, 'Loan Account ID') || '').trim() !== String(expectedAccountId || '').trim() ||
      String(epfReadCell_(row, 'Application ID') || '').trim() !== String(expectedApplicationId || '').trim()) {
    throw new Error('The selected row changed after it was displayed. Reload the duplicate review list before acting.');
  }
  return row;
}

function epfLoanDuplicateLinkedFinancialRefs_(record) {
  const accountId = String(epfReadCell_(record, 'Loan Account ID') || '').trim();
  const applicationId = String(epfReadCell_(record, 'Application ID') || '').trim();
  if (!accountId && !applicationId) return [];
  const linked = [];
  [EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, EPF_PORTAL_SHEETS.JOURNAL,
    EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, EPF_PORTAL_SHEETS.PAYMENTS, EPF_PORTAL_SHEETS.RECEIPTS].forEach(function (sheetName) {
    const table = epfReadTable_(sheetName, false);
    if (!table.sheet) return;
    const found = table.records.some(function (row) {
      return (accountId && String(epfReadCell_(row, 'Loan Account ID') || '').trim() === accountId) ||
        (applicationId && String(epfReadCell_(row, 'Application ID') || epfReadCell_(row, 'Loan Application ID') || '').trim() === applicationId);
    });
    if (found) linked.push(sheetName);
  });
  return linked;
}

function epfLoanDuplicateAuditSheet_() {
  const headers = ['Resolution ID', 'Resolution Status', 'Resolved At', 'Member ID', 'Member Name', 'Source Register', 'Kept Row Number', 'Kept Loan Account ID', 'Kept Application ID', 'Voided Row Number', 'Voided Loan Account ID', 'Voided Application ID', 'Previous Status', 'Reason', 'Resolved By', 'Linked Application Also Voided', 'Completed At'];
  const ss = epfGetSpreadsheet_();
  let sheet = ss.getSheetByName(EPF_LOAN_DUPLICATE_AUDIT_SHEET_);
  if (!sheet) sheet = ss.insertSheet(EPF_LOAN_DUPLICATE_AUDIT_SHEET_);
  const currentWidth = Math.max(1, sheet.getLastColumn());
  const current = sheet.getLastRow() ? sheet.getRange(1, 1, 1, currentWidth).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); }) : [];
  if (!current.some(Boolean)) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    headers.forEach(function (header) {
      if (current.map(epfNormalize_).indexOf(epfNormalize_(header)) < 0) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
        current.push(header);
      }
    });
  }
  return { sheet: sheet, headers: sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); }) };
}

function epfLoanDuplicateAppendAudit_(audit, values) {
  audit.sheet.appendRow(audit.headers.map(function (header) {
    const key = Object.keys(values).find(function (candidate) { return epfNormalize_(candidate) === epfNormalize_(header); });
    return key ? values[key] : '';
  }));
  return audit.sheet.getLastRow();
}

function epfLoanMergeAmount_(row, fields) {
  let firstNumeric = null;
  for (let i = 0; i < fields.length; i++) {
    const value = epfReadCell_(row, fields[i]);
    if (value === '' || value == null) continue;
    const parsed = Number(String(value).replace(/,/g, ''));
    if (!isFinite(parsed)) continue;
    if (firstNumeric == null) firstNumeric = parsed;
    // Some imported rows contain a zero in the preferred field while the
    // cumulative amount is populated in a later legacy field. Prefer a
    // positive value, then retain the first explicit zero if all are zero.
    if (parsed > 0) return parsed;
  }
  return firstNumeric == null ? 0 : firstNumeric;
}

function epfLoanMergeDate_(row, fields) {
  for (let i = 0; i < fields.length; i++) {
    const value = epfReadCell_(row, fields[i]);
    if (value === '' || value == null) continue;
    const parsed = typeof epfParseLoanDate_ === 'function' ? epfParseLoanDate_(value) : new Date(value);
    if (parsed && !isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function epfLoanMergeDateRange_(dates, chooseLatest) {
  const valid = (dates || []).filter(function (date) { return date instanceof Date && !isNaN(date.getTime()); });
  if (!valid.length) return null;
  return new Date((chooseLatest ? Math.max : Math.min).apply(null, valid.map(function (date) { return date.getTime(); })));
}

function epfLoanMergePlan_(memberId, keepAccountId, mergeAccountId, repaymentMonths, firstEmiDateInput) {
  if (!memberId || !keepAccountId || !mergeAccountId || keepAccountId === mergeAccountId) throw new Error('Select two different loan accounts for the same member.');
  const table = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
  const loans = table.records.filter(function (row) {
    return String(epfReadCell_(row, 'Member ID') || '').trim() === memberId &&
      [keepAccountId, mergeAccountId].indexOf(String(epfReadCell_(row, 'Loan Account ID') || '').trim()) >= 0;
  });
  const keep = loans.find(function (row) { return String(epfReadCell_(row, 'Loan Account ID') || '').trim() === keepAccountId; });
  const merge = loans.find(function (row) { return String(epfReadCell_(row, 'Loan Account ID') || '').trim() === mergeAccountId; });
  if (!keep || !merge || loans.length !== 2) throw new Error('Both loan account IDs must identify exactly one Loans register row for this member.');
  if (epfLoanRecordIsDuplicateVoided_(keep) || epfLoanRecordIsDuplicateVoided_(merge)) throw new Error('A duplicate-voided account cannot be merged.');
  if (epfIsFestivalLoan_(keep) || epfIsFestivalLoan_(merge)) throw new Error('Festival Advance accounts are excluded from this regular-loan merge.');
  const keepStatus = epfNormalize_(epfReadCell_(keep, 'Loan Status'));
  const mergeStatus = epfNormalize_(epfReadCell_(merge, 'Loan Status'));
  if (['consolidated','merged'].indexOf(keepStatus) >= 0 || ['consolidated','merged'].indexOf(mergeStatus) >= 0) throw new Error('A loan account already consolidated or merged cannot be selected again.');
  if (typeof epfLoanIsOpen_ === 'function' && (!epfLoanIsOpen_(keep) || !epfLoanIsOpen_(merge))) throw new Error('Both selected accounts must be open or have an outstanding balance before they can be consolidated.');
  const keepType = String(epfReadCell_(keep, 'Loan Type') || '').trim(), mergeType = String(epfReadCell_(merge, 'Loan Type') || '').trim();
  if (!keepType || epfLoanTypeKey_(keepType) !== epfLoanTypeKey_(mergeType)) throw new Error('Only accounts with the same recorded Loan Type can be merged.');
  const keepRateValue = epfReadCell_(keep, 'Annual Interest Rate'), mergeRateValue = epfReadCell_(merge, 'Annual Interest Rate');
  const keepRate = keepRateValue === '' || keepRateValue == null ? null : Number(keepRateValue);
  const mergeRate = mergeRateValue === '' || mergeRateValue == null ? null : Number(mergeRateValue);
  if ((keepRate == null) !== (mergeRate == null) || (keepRate != null && (!isFinite(keepRate) || !isFinite(mergeRate) || Math.abs(keepRate - mergeRate) > 0.0001))) {
    throw new Error('These same-type accounts have different or incomplete interest rates. Reconcile the loan terms before merging them.');
  }
  const amount = function (row) {
    return {
      sanctioned:epfLoanMergeAmount_(row, ['Loan Amount Sanctioned','Sanctioned Amount']),
      disbursed:epfLoanMergeAmount_(row, ['Loan Amount Disbursed','Total Disbursed Amount']),
      principal:epfLoanMergeAmount_(row, ['Outstanding Principal','Principal Outstanding']),
      interest:epfLoanMergeAmount_(row, ['Outstanding Interest']),
      penalty:epfLoanMergeAmount_(row, ['Outstanding Penalty']),
      emi:epfLoanMergeAmount_(row, ['EMI Amount']),
      months:epfLoanMergeAmount_(row, ['Repayment Period (Months)']),
      firstDisbursementDate:epfLoanMergeDate_(row, ['First Disbursement Date','Disbursement Date','Loan Availed Date','Sanction Date']),
      lastDisbursementDate:epfLoanMergeDate_(row, ['Last Disbursement Date','Disbursement Date','Loan Availed Date','Sanction Date']),
      outstandingAsOfDate:epfLoanMergeDate_(row, ['Outstanding As Of Date','Balance As Of Date'])
    };
  };
  const a = amount(keep), b = amount(merge);
  const balances=epfRegularLoanBalanceSources_(memberId);
  if(balances.unresolved)throw new Error(balances.unresolved);
  [[keepAccountId,a],[mergeAccountId,b]].forEach(function(pair){
    const current=balances.sources.find(function(row){return row.accountId===pair[0];});
    if(!current||!current.balanceDate)throw new Error('Verify a dated balance for both selected accounts before merging.');
    pair[1].principal=current.principal;pair[1].interest=current.interest;pair[1].penalty=current.penalty;
    pair[1].outstandingAsOfDate=epfParseLoanDate_(new Date());
  });
  [[keep,a],[merge,b]].forEach(function(pair){
    const record=pair[0],values=pair[1],status=epfNormalize_(epfReadCell_(record,'Loan Status'));
    if(['active','open','approved','sanctioned','disbursed'].indexOf(status)>=0&&values.disbursed>0&&values.principal<=0&&values.interest<=0&&values.penalty<=0){
      throw new Error('Loan account '+String(epfReadCell_(record,'Loan Account ID')||'')+' shows a disbursement but no current principal, interest or penalty balance. Update its current outstanding balance first so the new disbursement is not omitted from the merge.');
    }
  });
  const months=Number(repaymentMonths);
  if(!Number.isInteger(months)||months<1||months>120)throw new Error('Enter the approved new repayment term from 1 to 120 months.');
  if(!(keepRate>0))throw new Error('Verify the annual interest rate before calculating the new EMI.');
  if(!a.outstandingAsOfDate||!b.outstandingAsOfDate||a.outstandingAsOfDate.getTime()!==b.outstandingAsOfDate.getTime())
    throw new Error('Verify both outstanding balances as of the same date before merging.');
  const firstEmiDate=epfParseLoanDate_(firstEmiDateInput);
  if(!firstEmiDate||firstEmiDate.getTime()<=a.outstandingAsOfDate.getTime())
    throw new Error('Choose the approved first EMI date after the common balance date.');
  const lastMonth=new Date(firstEmiDate.getFullYear(),firstEmiDate.getMonth()+months-1,1);
  const lastEmiDate=new Date(lastMonth.getFullYear(),lastMonth.getMonth(),Math.min(firstEmiDate.getDate(),new Date(lastMonth.getFullYear(),lastMonth.getMonth()+1,0).getDate()));
  const sum = function (field) { return a[field] + b[field]; };
  const firstDisbursementDate = epfLoanMergeDateRange_([a.firstDisbursementDate,b.firstDisbursementDate], false);
  const lastDisbursementDate = epfLoanMergeDateRange_([a.lastDisbursementDate,b.lastDisbursementDate], true);
  const outstandingAsOfDate = epfLoanMergeDateRange_([a.outstandingAsOfDate,b.outstandingAsOfDate], true);
  const applicationTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false);
  const linkedApplications = applicationTable.sheet ? applicationTable.records.filter(function (row) {
    return String(epfReadCell_(row, 'Member ID') || '').trim() === memberId &&
      String(epfReadCell_(row, 'Loan Account ID') || '').trim() === mergeAccountId;
  }) : [];
  const transferHistory = epfLoanDuplicateLinkedFinancialRefs_(merge);
  const signature = JSON.stringify([memberId, keepAccountId, mergeAccountId, a, b, months, firstEmiDate, keepType, keepStatus, mergeStatus, linkedApplications.map(function (row) { return [row._rowNumber, epfReadCell_(row, 'Application ID')]; })]);
  return {
    table:table, keep:keep, merge:merge, keepValues:a, mergeValues:b,
    linkedApplications:linkedApplications, transferHistory:transferHistory, signature:signature,
    memberId:memberId, keepAccountId:keepAccountId, mergeAccountId:mergeAccountId, loanType:keepType,
    totals:{sanctioned:sum('sanctioned'),disbursed:sum('disbursed'),principal:sum('principal'),interest:sum('interest'),penalty:sum('penalty'),emi:epfRoundedLoanEmi_(sum('principal'),keepRate,months),months:months,firstEmiDate:firstEmiDate,lastEmiDate:lastEmiDate,firstDisbursementDate:firstDisbursementDate,lastDisbursementDate:lastDisbursementDate,outstandingAsOfDate:outstandingAsOfDate}
  };
}

function epfLoanMergeAuditHeaders_(sheet, requiredHeaders) {
  const lastColumn = Math.max(1, sheet.getLastColumn());
  let current = sheet.getLastRow() ? sheet.getRange(1, 1, 1, lastColumn).getDisplayValues()[0].map(function (value) { return String(value || '').trim(); }) : [];
  if (!current.some(Boolean)) {
    sheet.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
    current = requiredHeaders.slice();
  } else {
    requiredHeaders.forEach(function (header) {
      if (current.map(epfNormalize_).indexOf(epfNormalize_(header)) >= 0) return;
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue(header);
      current.push(header);
    });
  }
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
}

function epfLoanMergeAuditAppend_(sheet, headers, values) {
  const row = headers.map(function (header) {
    const key = Object.keys(values).find(function (candidate) { return epfNormalize_(candidate) === epfNormalize_(header); });
    return key ? values[key] : '';
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
  return sheet.getLastRow();
}

function epfLoanMergeAuditSet_(sheet, headers, rowNumber, header, value) {
  const index = headers.map(epfNormalize_).indexOf(epfNormalize_(header));
  if (index >= 0) sheet.getRange(rowNumber, index + 1).setValue(value);
}

function epfAdminPreviewSameTypeLoanMerge(token, payload) {
  epfRequireAdmin_(token);
  const data = payload || {};
  const plan = epfLoanMergePlan_(String(data.memberId || '').trim(), String(data.keepLoanAccountId || '').trim(), String(data.mergeLoanAccountId || '').trim(), data.repaymentMonths, data.firstEmiDate);
  return JSON.parse(JSON.stringify({
    success:true, signature:plan.signature, memberId:plan.memberId, loanType:plan.loanType,
    keepLoanAccountId:plan.keepAccountId, mergeLoanAccountId:plan.mergeAccountId,
    keep:plan.keepValues, merge:plan.mergeValues, totals:plan.totals,
    linkedApplicationCount:plan.linkedApplications.length, historicalRegisters:plan.transferHistory,
    firstDisbursementDate:epfToClientValue_(plan.totals.firstDisbursementDate),
    latestDisbursementDate:epfToClientValue_(plan.totals.lastDisbursementDate),
    outstandingAsOfDate:epfToClientValue_(plan.totals.outstandingAsOfDate),
    firstEmiDate:epfToClientValue_(plan.totals.firstEmiDate),lastEmiDate:epfToClientValue_(plan.totals.lastEmiDate),
    message:'The retained account will include both accounts’ disbursed amounts and recorded outstanding balances. The new EMI is calculated on combined principal using the selected term and recorded rate. Its first disbursement date will be the earliest date and its disbursement date will be updated to the latest recorded date. The source row and its original transactions remain available for audit.'
  }));
}

function epfAdminMergeSameTypeLoanAccounts(token, payload) {
  const admin = epfRequireAdmin_(token), data = payload || {};
  const memberId = epfRequired_(data.memberId, 'Member ID');
  const keepAccountId = epfRequired_(data.keepLoanAccountId, 'Account to retain');
  const mergeAccountId = epfRequired_(data.mergeLoanAccountId, 'Account to merge');
  const reason = epfLimit_(epfRequired_(data.reason, 'Merge reason'), 1000, 'Merge reason');
  if (reason.length < 20) throw new Error('Enter a specific audit reason of at least 20 characters.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const plan = epfLoanMergePlan_(memberId, keepAccountId, mergeAccountId, data.repaymentMonths, data.firstEmiDate);
    if (String(data.signature || '') !== plan.signature) throw new Error('The loan account values changed after preview. Reload the review and preview the merge again.');
    const ss = epfGetSpreadsheet_();
    const auditName = 'Loan Account Merge Log';
    let auditSheet = ss.getSheetByName(auditName);
    const auditHeaders = ['Merge ID','Status','Merged At','Member ID','Loan Type','Retained Loan Account ID','Source Loan Account ID','Retained Row','Source Row','Retained Sanctioned Before','Source Sanctioned Before','Combined Sanctioned','Retained Disbursed Before','Source Disbursed Before','Combined Disbursed','Retained Principal Before','Source Principal Before','Combined Principal','Retained Interest Before','Source Interest Before','Combined Interest','Retained Penalty Before','Source Penalty Before','Combined Penalty','Combined EMI','Repayment Months Retained','Linked Applications Reassigned','Historical Registers Retained','Reason','Merged By','Completed At','Combined First Disbursement Date','Combined Latest Disbursement Date','Combined Balance As Of Date','Member Email Status','Member Email Sent At','Member Email Error'];
    if (!auditSheet) auditSheet = ss.insertSheet(auditName);
    const actualAuditHeaders = epfLoanMergeAuditHeaders_(auditSheet, auditHeaders);
    const mergeId = epfNewId_('LMRG'), now = new Date(), t = plan.totals;
    const applicationTable = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false);
    const appRefs = [];
    if (applicationTable.sheet && plan.linkedApplications.length) {
      const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Loan Account ID','Account Merge ID','Merged From Loan Account ID','Admin Correction History']);
      plan.linkedApplications.forEach(function (record) {
        const current = appTable.records.find(function (row) { return Number(row._rowNumber) === Number(record._rowNumber); });
        if (!current || String(epfReadCell_(current,'Loan Account ID') || '').trim() !== mergeAccountId) throw new Error('A linked loan application changed after preview. Refresh the merge review.');
        appRefs.push(String(epfReadCell_(current,'Application ID') || ''));
      });
    }
    const auditRow = epfLoanMergeAuditAppend_(auditSheet, actualAuditHeaders, {
      'Merge ID':mergeId,'Status':'PENDING','Merged At':now,'Member ID':memberId,'Loan Type':plan.loanType,
      'Retained Loan Account ID':keepAccountId,'Source Loan Account ID':mergeAccountId,
      'Retained Row':Number(plan.keep._rowNumber),'Source Row':Number(plan.merge._rowNumber),
      'Retained Sanctioned Before':plan.keepValues.sanctioned,'Source Sanctioned Before':plan.mergeValues.sanctioned,'Combined Sanctioned':t.sanctioned,
      'Retained Disbursed Before':plan.keepValues.disbursed,'Source Disbursed Before':plan.mergeValues.disbursed,'Combined Disbursed':t.disbursed,
      'Retained Principal Before':plan.keepValues.principal,'Source Principal Before':plan.mergeValues.principal,'Combined Principal':t.principal,
      'Retained Interest Before':plan.keepValues.interest,'Source Interest Before':plan.mergeValues.interest,'Combined Interest':t.interest,
      'Retained Penalty Before':plan.keepValues.penalty,'Source Penalty Before':plan.mergeValues.penalty,'Combined Penalty':t.penalty,
      'Combined EMI':t.emi,'Repayment Months Retained':t.months,'Linked Applications Reassigned':JSON.stringify(appRefs),
      'Historical Registers Retained':JSON.stringify(plan.transferHistory),'Reason':reason,'Merged By':String(admin.userId || ''),'Completed At':'',
      'Combined First Disbursement Date':t.firstDisbursementDate || '',
      'Combined Latest Disbursement Date':t.lastDisbursementDate || '',
      'Combined Balance As Of Date':t.outstandingAsOfDate || '',
      'Member Email Status':'PENDING','Member Email Sent At':'','Member Email Error':''
    });

    const loans = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Loan Amount Sanctioned','Loan Amount Disbursed','Outstanding Principal','Principal Outstanding','Outstanding Interest','Outstanding Penalty','EMI Amount','Repayment Period (Months)','First EMI Date','Last EMI Date','First Disbursement Date','Last Disbursement Date','Disbursement Date','Outstanding As Of Date','Merged Source Loan Account IDs','Last Merge ID','Last Merge Date','Last Merge By','Last Merge Reason','Merged Into Loan Account ID','Balance Before Consolidation','Loan Status','Refreshed Terms Notice Required']);
    const target = loans.records.find(function (row) { return Number(row._rowNumber) === Number(plan.keep._rowNumber); });
    const source = loans.records.find(function (row) { return Number(row._rowNumber) === Number(plan.merge._rowNumber); });
    if (!target || !source) throw new Error('A loan row changed during merge. Reload and preview again.');
    const sourceSnapshot = JSON.stringify({accountId:mergeAccountId,applicationId:String(epfReadCell_(source,'Application ID')||''),sanctioned:plan.mergeValues.sanctioned,disbursed:plan.mergeValues.disbursed,principal:plan.mergeValues.principal,interest:plan.mergeValues.interest,penalty:plan.mergeValues.penalty,emi:plan.mergeValues.emi});
    const priorSources = String(epfReadCell_(target,'Merged Source Loan Account IDs') || '').trim();
    epfSetRecordFields_(loans, target, {
      'Loan Amount Sanctioned':t.sanctioned, 'Loan Amount Disbursed':t.disbursed,
      'Outstanding Principal':t.principal, 'Principal Outstanding':t.principal,
      'Outstanding Interest':t.interest, 'Outstanding Penalty':t.penalty,
      'EMI Amount':t.emi, 'Repayment Period (Months)':t.months, 'First EMI Date':t.firstEmiDate, 'Last EMI Date':t.lastEmiDate,
      'First Disbursement Date':t.firstDisbursementDate || epfReadCell_(target,'First Disbursement Date') || '',
      'Last Disbursement Date':t.lastDisbursementDate || epfReadCell_(target,'Last Disbursement Date') || epfReadCell_(target,'Disbursement Date') || '',
      'Disbursement Date':t.lastDisbursementDate || epfReadCell_(target,'Disbursement Date') || '',
      'Outstanding As Of Date':t.outstandingAsOfDate || epfReadCell_(target,'Outstanding As Of Date') || '',
      'Merged Source Loan Account IDs':(priorSources ? priorSources + ', ' : '') + mergeAccountId,
      'Last Merge ID':mergeId,'Last Merge Date':now,'Last Merge By':String(admin.userId||''),'Last Merge Reason':reason,
      'Refreshed Terms Notice Required':'YES'
    });
    epfSetRecordFields_(loans, source, {
      'Outstanding Principal':0,'Principal Outstanding':0,'Outstanding Interest':0,'Outstanding Penalty':0,
      'Loan Status':'CONSOLIDATED','Merged Into Loan Account ID':keepAccountId,
      'Balance Before Consolidation':sourceSnapshot,'Last Merge ID':mergeId,'Last Merge Date':now,'Last Merge By':String(admin.userId||''),'Last Merge Reason':reason
    });
    if (applicationTable.sheet && plan.linkedApplications.length) {
      const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, ['Loan Account ID','Account Merge ID','Merged From Loan Account ID','Admin Correction History','First Disbursement Date','Last Disbursement Date','Disbursement Date']);
      plan.linkedApplications.forEach(function (record) {
        const current = appTable.records.find(function (row) { return Number(row._rowNumber) === Number(record._rowNumber); });
        const history = String(epfReadCell_(current,'Admin Correction History') || '').trim();
        epfSetRecordFields_(appTable,current,{'Loan Account ID':keepAccountId,'Account Merge ID':mergeId,'Merged From Loan Account ID':mergeAccountId,'First Disbursement Date':t.firstDisbursementDate || epfReadCell_(current,'First Disbursement Date') || '', 'Last Disbursement Date':t.lastDisbursementDate || epfReadCell_(current,'Last Disbursement Date') || '', 'Disbursement Date':t.lastDisbursementDate || epfReadCell_(current,'Disbursement Date') || '', 'Admin Correction History':(history?history+'\n':'')+now.toISOString()+' | Loan account '+mergeAccountId+' linked to retained same-type account '+keepAccountId+' by '+admin.userId+'. Latest disbursement date '+(t.lastDisbursementDate?epfToClientValue_(t.lastDisbursementDate):'not available')+'. Merge ID '+mergeId+'.'});
      });
    }
    const transferDate = new Date();
    epfWriteLoanAccountLedgerEntry_({'Ledger Entry ID':mergeId+'-OUT','Loan Account ID':mergeAccountId,'Application ID':String(epfReadCell_(source,'Application ID')||''),'Member ID':memberId,'Loan Type':plan.loanType,'Entry Type':'BALANCE TRANSFER OUT','Transaction Date':transferDate,'Principal Disbursed':0,'Principal Repaid':0,'Interest Paid':0,'Penalty Paid':0,'Total Amount':0,'Outstanding Principal After':0,'Outstanding Interest After':0,'Outstanding Penalty After':0,'Verification Status':'VERIFIED','Verified By':admin.userId,'Remarks':'Account merged into '+keepAccountId+'; audit '+mergeId+'. Source account and historical transactions retained.'}, true);
    epfWriteLoanAccountLedgerEntry_({'Ledger Entry ID':mergeId+'-IN','Loan Account ID':keepAccountId,'Application ID':String(epfReadCell_(target,'Application ID')||''),'Member ID':memberId,'Loan Type':plan.loanType,'Entry Type':'BALANCE TRANSFER IN','Transaction Date':transferDate,'Principal Disbursed':0,'Principal Repaid':0,'Interest Paid':0,'Penalty Paid':0,'Total Amount':0,'Outstanding Principal After':t.principal,'Outstanding Interest After':t.interest,'Outstanding Penalty After':t.penalty,'Verification Status':'VERIFIED','Verified By':admin.userId,'Remarks':'Same-type account '+mergeAccountId+' balances merged; audit '+mergeId+'. No new disbursement or payment.'}, true);
    SpreadsheetApp.flush();
    epfLoanMergeAuditSet_(auditSheet,actualAuditHeaders,auditRow,'Status','COMPLETED');
    epfLoanMergeAuditSet_(auditSheet,actualAuditHeaders,auditRow,'Completed At',new Date());
    SpreadsheetApp.flush();
    let emailSent = false, emailError = '';
    try {
      const member = epfGetMemberRecord_(memberId);
      const email = String(member && (epfReadCell_(member,'Email ID') || epfReadCell_(member,'Email')) || '').trim();
      if (!email || email.indexOf('@') < 1) throw new Error('No valid member email is recorded.');
      const latestText = t.lastDisbursementDate ? Utilities.formatDate(t.lastDisbursementDate,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy') : 'not recorded';
      const asOfText = t.outstandingAsOfDate ? Utilities.formatDate(t.outstandingAsOfDate,Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy') : 'not recorded';
      const memberName = String(epfReadCell_(member,'Full Name') || epfReadCell_(member,'Member Name') || 'Member');
      epfSendSocietyEmail_({to:email,subject:'Your loan accounts were consolidated – '+keepAccountId,body:'Date: '+Utilities.formatDate(new Date(),Session.getScriptTimeZone()||'Asia/Kolkata','dd MMMM yyyy')+'\n\nDear '+memberName+',\n\nThe Society consolidated the two reviewed '+plan.loanType+' account records into one portal loan account.\n\nSingle loan account ID for future payment intimations: '+keepAccountId+'\nTotal sanctioned amount recorded: ₹'+Number(t.sanctioned||0).toLocaleString('en-IN')+'\nTotal disbursed amount recorded: ₹'+Number(t.disbursed||0).toLocaleString('en-IN')+'\nLatest recorded disbursement date: '+latestText+'\nOutstanding principal recorded: ₹'+Number(t.principal||0).toLocaleString('en-IN')+' (as of '+asOfText+')\nOutstanding interest: ₹'+Number(t.interest||0).toLocaleString('en-IN')+'\nOutstanding penalty: ₹'+Number(t.penalty||0).toLocaleString('en-IN')+'\nCombined monthly EMI currently recorded: ₹'+Number(t.emi||0).toLocaleString('en-IN')+'\n\nThis is an account-register consolidation of the disbursements already recorded; it is not a new disbursement. Please quote loan account '+keepAccountId+' in future payment intimations. The source account reference and transaction history remain retained for audit. After the Society reconciles related bank and member payment records, an updated repayment notice with the EMI schedule beginning 05 January 2027 will be available for review and email. Review the account details in the Member Portal and contact the Society if any amount or date needs correction.'});
      emailSent = true;
    } catch (sendError) { emailError = String(sendError && sendError.message || sendError || 'Email could not be sent.'); }
    epfLoanMergeAuditSet_(auditSheet,actualAuditHeaders,auditRow,'Member Email Status',emailSent?'SENT':'FAILED');
    epfLoanMergeAuditSet_(auditSheet,actualAuditHeaders,auditRow,'Member Email Sent At',emailSent?new Date():'');
    epfLoanMergeAuditSet_(auditSheet,actualAuditHeaders,auditRow,'Member Email Error',emailSent?'':emailError);
    SpreadsheetApp.flush();
    return {success:true,mergeId:mergeId,retainedLoanAccountId:keepAccountId,consolidatedLoanAccountId:mergeAccountId,emailSent:emailSent,emailError:emailError,message:'The same-type accounts were consolidated into '+keepAccountId+'. The combined disbursed amount and outstanding balances are recorded, and the retained account now shows the latest disbursement date. '+(emailSent?'A member email was sent with the new single account ID, recorded EMI and balance.':'The account update succeeded, but member email was not sent: '+emailError+' The failure is recorded in Loan Account Merge Log.')+' The source row and its historical transactions remain available for audit.'};
  } finally { lock.releaseLock(); }
}

function epfAdminResolveLoanDuplicate(token, payload) {
  const admin = epfRequireAdmin_(token);
  const data = payload || {};
  const sourceType = String(data.sourceType || '').trim().toUpperCase();
  if (['LOANS', 'LOAN_APPLICATIONS'].indexOf(sourceType) < 0) throw new Error('Choose a valid loan register.');
  const memberId = epfRequired_(data.memberId, 'Member ID');
  const keepRowNumber = Number(data.keepRowNumber);
  const voidRowNumber = Number(data.voidRowNumber);
  const reason = epfLimit_(epfRequired_(data.reason, 'Duplicate resolution reason'), 1000, 'Reason');
  if (reason.length < 12) throw new Error('Enter a specific audit reason of at least 12 characters.');
  if (!Number.isInteger(keepRowNumber) || !Number.isInteger(voidRowNumber) || keepRowNumber < 2 || voidRowNumber < 2 || keepRowNumber === voidRowNumber) throw new Error('Select two different valid rows.');

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheetName = sourceType === 'LOANS' ? EPF_PORTAL_SHEETS.LOANS : EPF_PORTAL_SHEETS.LOAN_APPLICATIONS;
    const auditColumns = ['Record Integrity Status', 'Duplicate Resolution ID', 'Duplicate Of Loan Account ID', 'Duplicate Of Application ID', 'Duplicate Resolution Reason', 'Duplicate Resolved By', 'Duplicate Resolved At'];
    const table = epfEnsureColumns_(sheetName, auditColumns.concat(sourceType === 'LOANS' ? ['Loan Status'] : ['Application Status']));
    const keep = epfLoanDuplicateFindRow_(table, keepRowNumber, memberId, data.keepLoanAccountId, data.keepApplicationId);
    const duplicate = epfLoanDuplicateFindRow_(table, voidRowNumber, memberId, data.voidLoanAccountId, data.voidApplicationId);
    if (epfLoanRecordIsDuplicateVoided_(keep)) throw new Error('The selected record to retain is already marked as a duplicate. Choose a live record to keep.');
    if (epfLoanRecordIsDuplicateVoided_(duplicate)) throw new Error('The selected duplicate is already voided. Reload the review list.');
    if (sourceType === 'LOANS' ? epfIsFestivalLoan_(keep) || epfIsFestivalLoan_(duplicate) : epfIsFestivalLoan_(keep) !== epfIsFestivalLoan_(duplicate)) throw new Error('A Festival Advance and a regular loan are never duplicates of each other.');

    if (sourceType === 'LOAN_APPLICATIONS' && (data.samePurposeOnly === true || String(data.samePurposeOnly) === 'true')) {
      const keepPurpose = epfNormalize_(epfReadCell_(keep, 'Loan Purpose') || epfReadCell_(keep, 'Purpose'));
      const duplicatePurpose = epfNormalize_(epfReadCell_(duplicate, 'Loan Purpose') || epfReadCell_(duplicate, 'Purpose'));
      if (!keepPurpose || keepPurpose !== duplicatePurpose) throw new Error('These applications do not have the same recorded loan purpose. Reload the duplicate review list.');
      if (!epfIsActiveLoanApplicationStatus_(epfReadCell_(keep, 'Application Status')) || !epfIsActiveLoanApplicationStatus_(epfReadCell_(duplicate, 'Application Status'))) {
        throw new Error('Only two active applications awaiting action can be resolved from this same-purpose queue.');
      }
    }

    const keepAccountId = String(epfReadCell_(keep, 'Loan Account ID') || '').trim();
    const keepApplicationId = String(epfReadCell_(keep, 'Application ID') || '').trim();
    const duplicateAccountId = String(epfReadCell_(duplicate, 'Loan Account ID') || '').trim();
    const duplicateApplicationId = String(epfReadCell_(duplicate, 'Application ID') || '').trim();
    if (sourceType === 'LOANS') {
      const disbursed = Number(epfReadCell_(duplicate, 'Loan Amount Disbursed')) || 0;
      const principal = Number(epfReadCell_(duplicate, 'Outstanding Principal') || epfReadCell_(duplicate, 'Principal Outstanding')) || 0;
      const interest = Number(epfReadCell_(duplicate, 'Outstanding Interest')) || 0;
      const penalty = Number(epfReadCell_(duplicate, 'Outstanding Penalty')) || 0;
      const status = epfNormalize_(epfReadCell_(duplicate, 'Loan Status'));
      if (disbursed > 0 || principal > 0 || interest > 0 || penalty > 0 || status === 'disbursed') throw new Error('This loan row has a disbursement or outstanding balance. It cannot be voided here; reconcile its ledger and use an authorised reversal/correction process.');
    } else {
      const linkedAccountId = String(epfReadCell_(duplicate, 'Loan Account ID') || '').trim();
      const disbursementStatus = epfNormalize_(epfReadCell_(duplicate, 'Disbursement Status'));
      const disbursed = Number(epfReadCell_(duplicate, 'Total Disbursed Amount') || epfReadCell_(duplicate, 'Disbursement Amount This Spell')) || 0;
      if (linkedAccountId || disbursed > 0 || ['disbursed', 'disbursementinprogress'].indexOf(disbursementStatus) >= 0) throw new Error('This application is linked to a loan account or disbursement. It cannot be voided here. Reconcile the loan account first.');
    }

    // Two rows with the same application ID: any payment belongs to the row kept.
    const sameApplicationRow = sourceType === 'LOAN_APPLICATIONS' && duplicateApplicationId && duplicateApplicationId === keepApplicationId;
    const linkedRegisters = sameApplicationRow ? [] : epfLoanDuplicateLinkedFinancialRefs_(duplicate);
    if (sourceType === 'LOAN_APPLICATIONS' && !sameApplicationRow) {
      // The processing fee, or a payment the member sent for it that is still waiting.
      if (['received', 'verified', 'paid'].indexOf(epfNormalize_(epfReadCell_(duplicate, 'Processing Fee Status'))) >= 0) linkedRegisters.push('Processing Fee Status');
      const paid = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.some(function (row) {
        return duplicateApplicationId && String(epfReadCell_(row, 'Loan Application ID') || '').trim() === duplicateApplicationId &&
          ['rejected', 'voided', 'withdrawn', 'cancelled'].indexOf(epfNormalize_(epfReadCell_(row, 'Verification Status'))) < 0;
      });
      if (paid) linkedRegisters.push(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS);
    }
    if (linkedRegisters.length && sourceType === 'LOAN_APPLICATIONS') throw new Error('Money is already recorded on application ' + duplicateApplicationId + ' (for example its processing fee, in ' + linkedRegisters.join(', ') + '), so it cannot be removed. Keep this one and remove the other application instead.');
    if (linkedRegisters.length) throw new Error('This record has linked financial entries in ' + linkedRegisters.join(', ') + '. It cannot be voided here; preserve the ledger and reconcile it first.');
    if (duplicateAccountId && duplicateAccountId === keepAccountId && (duplicateApplicationId !== keepApplicationId || !duplicateApplicationId)) {
      const txCheck = epfLoanDuplicateLinkedFinancialRefs_(keep);
      if (txCheck.length) throw new Error('The selected rows share a Loan Account ID with financial entries in ' + txCheck.join(', ') + '. Row-level voiding would make the ledger ambiguous. Reconcile the account before continuing.');
    }

    const resolutionId = epfNewId_('LDUP');
    const now = new Date();
    const audit = epfLoanDuplicateAuditSheet_();
    const auditRow = epfLoanDuplicateAppendAudit_(audit, {
      'Resolution ID': resolutionId, 'Resolution Status': 'PENDING', 'Resolved At': now,
      'Member ID': memberId, 'Member Name': String(epfReadCell_(keep, 'Member Name') || epfReadCell_(keep, 'Full Name') || ''),
      'Source Register': sheetName, 'Kept Row Number': keepRowNumber, 'Kept Loan Account ID': keepAccountId,
      'Kept Application ID': keepApplicationId, 'Voided Row Number': voidRowNumber,
      'Voided Loan Account ID': duplicateAccountId, 'Voided Application ID': duplicateApplicationId,
      'Previous Status': String(epfReadCell_(duplicate, sourceType === 'LOANS' ? 'Loan Status' : 'Application Status') || ''),
      'Reason': reason, 'Resolved By': String(admin.userId || '')
    });

    const auditNote = Utilities.formatDate(now, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm') + ' | ' + resolutionId + ' | Kept row ' + keepRowNumber + '; duplicate row ' + voidRowNumber + ' marked void by ' + admin.userId + '. Reason: ' + reason;
    epfSetRecordFields_(table, duplicate, {
      'Record Integrity Status': 'DUPLICATE VOID', 'Duplicate Resolution ID': resolutionId,
      'Duplicate Of Loan Account ID': keepAccountId, 'Duplicate Of Application ID': keepApplicationId,
      'Duplicate Resolution Reason': reason, 'Duplicate Resolved By': String(admin.userId || ''), 'Duplicate Resolved At': now,
      'Loan Status': sourceType === 'LOANS' ? 'DUPLICATE VOID' : epfReadCell_(duplicate, 'Loan Status'),
      'Application Status': sourceType === 'LOAN_APPLICATIONS' ? 'DUPLICATE_VOID' : epfReadCell_(duplicate, 'Application Status'),
      'Admin Correction History': sourceType === 'LOAN_APPLICATIONS'
        ? (String(epfReadCell_(duplicate, 'Admin Correction History') || '').trim() ? String(epfReadCell_(duplicate, 'Admin Correction History')).trim() + '\n' : '') + auditNote
        : epfReadCell_(duplicate, 'Admin Correction History')
    });

    if (sourceType === 'LOANS' && duplicateApplicationId && duplicateApplicationId !== keepApplicationId) {
      const appTable = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, auditColumns.concat(['Application Status', 'Admin Correction History']));
      const matchingApps = appTable.records.filter(function (row) {
        return String(epfReadCell_(row, 'Member ID') || '').trim() === memberId &&
          String(epfReadCell_(row, 'Application ID') || '').trim() === duplicateApplicationId &&
          (!duplicateAccountId || !String(epfReadCell_(row, 'Loan Account ID') || '').trim() || String(epfReadCell_(row, 'Loan Account ID') || '').trim() === duplicateAccountId);
      });
      const activeLoanLinks = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.some(function (row) {
        return Number(row._rowNumber) !== voidRowNumber && !epfLoanRecordIsDuplicateVoided_(row) &&
          String(epfReadCell_(row, 'Member ID') || '').trim() === memberId &&
          String(epfReadCell_(row, 'Application ID') || '').trim() === duplicateApplicationId;
      });
      if (matchingApps.length === 1 && !activeLoanLinks && !epfLoanRecordIsDuplicateVoided_(matchingApps[0]) &&
          !String(epfReadCell_(matchingApps[0], 'Loan Account ID') || '').trim() &&
          ['disbursed', 'disbursementinprogress'].indexOf(epfNormalize_(epfReadCell_(matchingApps[0], 'Disbursement Status'))) < 0) {
        const appNote = auditNote + ' Linked application row marked duplicate with the selected duplicate loan row.';
        epfSetRecordFields_(appTable, matchingApps[0], {
          'Record Integrity Status': 'DUPLICATE VOID', 'Duplicate Resolution ID': resolutionId,
          'Duplicate Of Loan Account ID': keepAccountId, 'Duplicate Of Application ID': keepApplicationId,
          'Duplicate Resolution Reason': reason, 'Duplicate Resolved By': String(admin.userId || ''), 'Duplicate Resolved At': now,
          'Application Status': 'DUPLICATE_VOID',
          'Admin Correction History': (String(epfReadCell_(matchingApps[0], 'Admin Correction History') || '').trim() ? String(epfReadCell_(matchingApps[0], 'Admin Correction History')).trim() + '\n' : '') + appNote
        });
        audit.sheet.getRange(auditRow, audit.headers.indexOf('Linked Application Also Voided') + 1).setValue('YES');
      }
    }

    SpreadsheetApp.flush();
    audit.sheet.getRange(auditRow, audit.headers.indexOf('Resolution Status') + 1).setValue('COMPLETED');
    audit.sheet.getRange(auditRow, audit.headers.indexOf('Completed At') + 1).setValue(new Date());
    SpreadsheetApp.flush();
    return {
      success: true,
      resolutionId: resolutionId,
      message: 'The selected duplicate was marked DUPLICATE VOID. Its source row and audit record are retained; it is excluded from regular-loan counts and member balances. No financial transaction was deleted.'
    };
  } finally {
    lock.releaseLock();
  }
}
