const EPF_RECOVERY_CASES_SHEET = 'Loan Recovery Cases';
const EPF_RECOVERY_ACTIVITY_SHEET = 'Loan Recovery Activity Log';
const EPF_RECOVERY_TZ = 'Asia/Kolkata';

function epfEnsureRecoverySheet_(name, headers) {
  const spreadsheet = epfGetSpreadsheet_();
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else {
    const width = Math.max(1, sheet.getLastColumn());
    const existing = sheet.getRange(1, 1, 1, width).getDisplayValues()[0].map(function (value) { return String(value || '').trim(); });
    if (!existing.some(function (value) { return !!value; })) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    } else {
      const missing = headers.filter(function (header) { return epfColumn_(existing, header) < 0; });
      if (missing.length) sheet.getRange(1, width + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    }
  }
  return epfReadTable_(name, true);
}

function epfEnsureRecoverySheets_() {
  const cases = epfEnsureRecoverySheet_(EPF_RECOVERY_CASES_SHEET, [
    'Case ID','Loan Account ID','Application ID','Member ID','Member Name','Case Status',
    'Assigned Officer User ID','Assigned Officer Name','Assigned Officer Email','Assigned By','Assigned Date',
    'Consecutive Unpaid Instalments','Oldest Unpaid Due Date','Latest Due Date','Arrears Amount','Overdue Instalment Details',
    'Ledger Principal','Ledger Interest','Ledger Penalty','Confirmed Outstanding Amount','Outstanding Confirmed As Of',
    'Review Confirmed By','Review Remarks','Response Deadline','Next Follow-up Date','Last Reminder Sent Date',
    'Reminder Email Status','Payment Promise Date','Payment Promise Amount','Dispute Summary',
    'Legal Basis Reference','Legal Notice Body','Legal Notice Response Deadline','Legal Notice Payment Instructions',
    'Legal Notice Recipients','Legal Notice Matter Unresolved Confirmed','Legal Notice Contract Terms Confirmed','Legal Notice Recipients Confirmed',
    'Legal Process Confirmed','Legal Notice PDF URL','Legal Notice Dispatch Status','Legal Notice Dispatch Date',
    'Legal Notice Service Status','Legal Notice Service Method','Legal Notice Service Date','Legal Notice Service Reference',
    'Legal Notice Service Evidence URL','Case Closed Date','Case Notes'
  ]);
  const activity = epfEnsureRecoverySheet_(EPF_RECOVERY_ACTIVITY_SHEET, [
    'Activity ID','Case ID','Loan Account ID','Application ID','Member ID','Event Date','Actor User ID','Actor Role',
    'Activity Type','Recipients','Subject','Details','Response','Payment Promise Date','Payment Promise Amount',
    'Dispute Summary','Follow-up Date','Delivery / Dispatch Status','File URL','Service Method','Service Reference'
  ]);
  return { cases:cases, activity:activity };
}

function epfRecoveryOfficerAllowed_(record) {
  const role = epfNormalize_(epfReadCell_(record, 'User Role'));
  const access = epfNormalize_(epfReadCell_(record, 'Access Level'));
  const login = epfNormalize_(epfReadCell_(record, 'Login Status'));
  const session = epfNormalize_(epfReadCell_(record, 'Session Status'));
  const roleAllowed = ['recoveryofficer','recoveryadvocate','advocate'].indexOf(role) >= 0;
  const accessAllowed = access.indexOf('recovery') >= 0 || access.indexOf('advocate') >= 0;
  return roleAllowed && accessAllowed && login === 'active' && (!session || session === 'active');
}

function epfRecoveryOfficerIdentifierKey_(identifier) {
  return 'EPF_RECOVERY_OTP_' + epfHash_(epfNormalize_(identifier));
}

function epfFindRecoveryOfficer_(identifier) {
  const needle = epfNormalize_(identifier);
  const table = epfAdminRows_();
  const record = table.records.find(function (row) {
    return (epfNormalize_(epfReadCell_(row, 'Email ID')) === needle || epfNormalize_(epfReadCell_(row, 'Mobile Number')) === needle) && epfRecoveryOfficerAllowed_(row);
  });
  return record ? { table:table, record:record } : null;
}

function epfGenerateRecoveryOfficerOTP(identifier) {
  try {
    const match = epfFindRecoveryOfficer_(identifier);
    if (!match) return { success:false, message:'An active Recovery Officer account was not found. Ask the Society administrator to activate your Users & Access row.' };
    const email = String(epfReadCell_(match.record, 'Email ID') || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('A valid email is required for Recovery Officer sign-in.');
    epfReserveOtpRequest_('RECOVERY_EMAIL', email);
    const otp = epfNewOtpCode_();
    const salt = Utilities.getUuid();
    CacheService.getScriptCache().put(epfRecoveryOfficerIdentifierKey_(identifier), JSON.stringify({ hash:epfHash_(otp + salt), salt:salt, attempts:0 }), 600);
    epfSendSocietyEmail_({ to:email, subject:'EPF Society Recovery Officer sign-in OTP', includePortalLink:false, body:'Your Recovery Officer sign-in code is ' + otp + '. It expires in 10 minutes. If you did not request it, ignore this email.' });
    return { success:true, message:'OTP sent to the email registered for this Recovery Officer account.' };
  } catch (error) { return { success:false, message:error.message || 'Recovery Officer OTP could not be sent.' }; }
}

function epfCreateRecoveryOfficerSession(identifier, enteredOtp) {
  try {
    epfOtpCheckAttempts_('RECOVERY_EMAIL', identifier);
    const cache = CacheService.getScriptCache();
    const key = epfRecoveryOfficerIdentifierKey_(identifier);
    const cached = cache.get(key);
    if (!cached) return { success:false, message:'The OTP has expired. Request a new code.' };
    const data = JSON.parse(cached);
    if (Number(data.attempts) >= 5) { cache.remove(key); return { success:false, message:'Too many incorrect attempts. Request a new code.' }; }
    if (epfHash_(String(enteredOtp || '').trim() + data.salt) !== data.hash) {
      epfOtpFailed_('RECOVERY_EMAIL', identifier);
      data.attempts = Number(data.attempts) + 1;
      cache.put(key, JSON.stringify(data), 600);
      return { success:false, message:'The OTP is incorrect.' };
    }
    const match = epfFindRecoveryOfficer_(identifier);
    if (!match) { cache.remove(key); return { success:false, message:'This Recovery Officer account is no longer active.' }; }
    const userId = String(epfReadCell_(match.record, 'User ID') || epfReadCell_(match.record, 'Email ID')).trim();
    const token = Utilities.getUuid();
    cache.put('EPF_RECOVERY_SESSION_' + token, JSON.stringify({ userId:userId }), 21600);
    cache.remove(key);
    epfOtpSucceeded_('RECOVERY_EMAIL', identifier);
    return { success:true, token:token, message:'Recovery Officer authenticated successfully.' };
  } catch (error) { return { success:false, message:error.message || 'Recovery Officer sign-in failed.' }; }
}

function epfRequireRecoveryOfficer_(token) {
  if (!token) throw new Error('Recovery Officer session not found. Please sign in again.');
  const cache = CacheService.getScriptCache();
  const cached = cache.get('EPF_RECOVERY_SESSION_' + token);
  if (!cached) throw new Error('Recovery Officer session expired. Please sign in again.');
  const session = JSON.parse(cached);
  const record = epfAdminRows_().records.find(function (row) { return String(epfReadCell_(row, 'User ID') || epfReadCell_(row, 'Email ID')).trim() === session.userId; });
  if (!record || !epfRecoveryOfficerAllowed_(record)) {
    cache.remove('EPF_RECOVERY_SESSION_' + token);
    throw new Error('Recovery Officer access is no longer active.');
  }
  return { userId:session.userId, email:String(epfReadCell_(record, 'Email ID') || '').trim(), name:String(epfReadCell_(record, 'Full Name') || epfReadCell_(record, 'User Name') || session.userId), role:'RECOVERY_OFFICER' };
}

function epfRecoveryNextDue_(firstDue, index) {
  return new Date(firstDue.getFullYear(), firstDue.getMonth() + index, 5);
}

function epfRecoverySchedule_(loan) {
  const loanType = String(epfReadCell_(loan, 'Loan Type') || '').trim();
  if (epfIsFestivalLoan_(loan) || loanType.toLowerCase() === 'festival advance') return { eligible:false, reason:'Festival Advance has a single repayment date, not monthly instalments.' };
  const firstDue = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date'));
  const principal = Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || Number(epfReadCell_(loan, 'Loan Amount Sanctioned')) || 0;
  const rate = Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0;
  const months = Math.max(0, Math.min(120, Number(epfReadCell_(loan, 'Repayment Period (Months)')) || 0));
  const emi = Number(epfReadCell_(loan, 'EMI Amount')) || 0;
  if (!firstDue || !(principal > 0) || !(rate > 0) || !(months > 0) || !(emi > 0) || !String(epfReadCell_(loan, 'Application ID') || '').trim()) {
    return { eligible:false, reason:'No complete individual loan schedule is recorded. Reconcile the loan and EMI schedule before recovery review.' };
  }
  let balance = principal;
  const installments = [];
  for (let i = 0; i < months && balance > 0.005; i++) {
    const interest = Math.round(balance * rate / 1200 * 100) / 100;
    const principalComponent = Math.min(balance, Math.max(0, emi - interest));
    const finalAmount = i === months - 1 || principalComponent >= balance ? interest + balance : emi;
    const actualPrincipal = Math.min(balance, Math.max(0, finalAmount - interest));
    installments.push({ date:epfRecoveryNextDue_(firstDue, i), amount:Math.round(finalAmount * 100) / 100, principal:Math.round(actualPrincipal * 100) / 100, interest:interest, paid:0 });
    balance = Math.max(0, Math.round((balance - actualPrincipal) * 100) / 100);
  }
  return { eligible:true, installments:installments, principal:principal, rate:rate, emi:emi };
}

function epfRecoveryIsRepaymentType_(value) {
  const type = epfNormalize_(value);
  return type.indexOf('emipayment') >= 0 || type.indexOf('advanceemipayment') >= 0 || type === 'repayment' || type === 'loanemi' || type === 'partpayment' || type === 'foreclosurepayment';
}

function epfRecoveryCandidateForLoan_(loan, transactions, asOf) {
  const schedule = epfRecoverySchedule_(loan);
  if (!schedule.eligible) return { eligible:false, reason:schedule.reason };
  const accountId = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
  const memberId = String(epfReadCell_(loan, 'Member ID') || '').trim();
  const accountRows = transactions.filter(function (row) {
    return String(epfReadCell_(row, 'Loan Account ID') || '').trim() === accountId && String(epfReadCell_(row, 'Member ID') || '').trim() === memberId;
  });
  const repaymentRows = accountRows.filter(function (row) {
    return epfRecoveryIsRepaymentType_(epfReadCell_(row,'Transaction Type'));
  });
  const pendingTransactionCount = repaymentRows.filter(function (row) {
    const status = epfNormalize_(epfReadCell_(row,'Verification Status'));
    return status !== 'verified' && ['rejected','cancelled','canceled','void','voided'].indexOf(status) < 0;
  }).length;
  const incompleteRepaymentCount = repaymentRows.filter(function (row) {
    if (epfNormalize_(epfReadCell_(row,'Verification Status')) !== 'verified') return false;
    const components = (Number(epfReadCell_(row,'Principal Amount')) || 0) + (Number(epfReadCell_(row,'Interest Amount')) || 0);
    return !(components > 0) && !(Number(epfReadCell_(row,'Total Amount')) > 0);
  }).length;
  if (pendingTransactionCount || incompleteRepaymentCount) return { eligible:false, reason:'There are unverified or incomplete loan repayment transactions. Reconcile those entries before classifying this account.', pendingTransactionCount:pendingTransactionCount + incompleteRepaymentCount };
  const payments = repaymentRows.filter(function (row) {
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    return status === 'verified';
  }).map(function (row) {
    return {
      date:epfParseLoanDate_(epfReadCell_(row, 'Transaction Date')),
      amount:((Number(epfReadCell_(row, 'Principal Amount')) || 0) + (Number(epfReadCell_(row, 'Interest Amount')) || 0)) || (Number(epfReadCell_(row,'Total Amount')) || 0),
      advance:epfNormalize_(epfReadCell_(row, 'Transaction Type')).indexOf('advance') >= 0 || epfNormalize_(epfReadCell_(row, 'Transaction Type')) === 'foreclosurepayment'
    };
  }).filter(function (payment) { return payment.date && payment.amount > 0 && payment.date.getTime() <= asOf.getTime(); }).sort(function (a,b) { return a.date - b.date; });
  payments.forEach(function (payment) {
    let remainder = payment.amount;
    for (let i = 0; i < schedule.installments.length && remainder > 0.01; i++) {
      const instalment = schedule.installments[i];
      if (!payment.advance && instalment.date.getTime() > payment.date.getTime()) continue;
      const dueRemaining = Math.max(0, instalment.amount - instalment.paid);
      const allocated = Math.min(dueRemaining, remainder);
      instalment.paid = Math.round((instalment.paid + allocated) * 100) / 100;
      remainder = Math.round((remainder - allocated) * 100) / 100;
    }
  });
  const dueRows = schedule.installments.filter(function (row) { return row.date.getTime() <= asOf.getTime(); });
  let consecutive = 0;
  for (let i = dueRows.length - 1; i >= 0; i--) {
    if (dueRows[i].amount - dueRows[i].paid <= 0.01) break;
    consecutive++;
  }
  if (consecutive < 3) return { eligible:false, consecutive:consecutive, dueRows:dueRows };
  const loanTable = epfReadCell_(loan, 'Loan Account ID');
  const member = epfGetMemberRecord_(memberId);
  const outstandingPrincipal = Number(epfReadCell_(loan, 'Outstanding Principal')) || Number(epfReadCell_(loan, 'Principal Outstanding')) || 0;
  const outstandingInterest = Number(epfReadCell_(loan, 'Outstanding Interest')) || 0;
  const outstandingPenalty = Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0;
  const unpaidDueRows = dueRows.filter(function (row) { return row.amount - row.paid > 0.01; });
  const consecutiveDueRows = dueRows.slice(Math.max(0,dueRows.length-consecutive)).map(function (row) { return { date:row.date, scheduled:row.amount, credited:row.paid, remaining:Math.max(0,row.amount-row.paid) }; });
  return {
    eligible:true, loanAccountId:String(loanTable || ''), applicationId:String(epfReadCell_(loan, 'Application ID') || ''), memberId:memberId,
    memberName:String(member && epfReadCell_(member, 'Full Name') || ''), loanType:String(epfReadCell_(loan, 'Loan Type') || ''),
    consecutive:consecutive, oldestUnpaid:unpaidDueRows.length ? unpaidDueRows[0].date : null,
    latestDue:dueRows.length ? dueRows[dueRows.length - 1].date : null,
    arrearsAmount:Math.round(unpaidDueRows.reduce(function (sum,row) { return sum + Math.max(0,row.amount-row.paid); },0)*100)/100,
    consecutiveDueRows:consecutiveDueRows,
    principal:outstandingPrincipal, interest:outstandingInterest, penalty:outstandingPenalty,
    outstanding:Math.round((outstandingPrincipal+outstandingInterest+outstandingPenalty)*100)/100,
    asOf:asOf, dueRows:dueRows, pendingTransactionCount:0
  };
}

function epfRecoveryActiveOfficers_() {
  return epfAdminRows_().records.filter(epfRecoveryOfficerAllowed_).map(function (row) {
    return { userId:String(epfReadCell_(row,'User ID') || epfReadCell_(row,'Email ID')).trim(), name:String(epfReadCell_(row,'Full Name') || epfReadCell_(row,'User Name') || epfReadCell_(row,'Email ID') || '').trim(), email:String(epfReadCell_(row,'Email ID') || '').trim() };
  }).filter(function (officer) { return officer.userId && officer.email; });
}

function epfGetAdminRecoveryReview(token) {
  try {
    epfRequireAdmin_(token);
    const tables = epfEnsureRecoverySheets_();
    const asOf = epfRecoveryToday_();
    const transactions = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true).records;
    const existingByLoan = {};
    tables.cases.records.forEach(function (row) {
      const accountId = String(epfReadCell_(row,'Loan Account ID') || '').trim();
      if (accountId && epfNormalize_(epfReadCell_(row,'Case Status')) !== 'closed') existingByLoan[accountId] = row;
    });
    const holds = [];
    const candidates = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.filter(function (loan) { return epfNormalize_(epfReadCell_(loan,'Loan Status')) === 'active'; }).map(function (loan) {
      const candidate = epfRecoveryCandidateForLoan_(loan, transactions, asOf);
      if (!candidate.eligible) {
        if (candidate.pendingTransactionCount || /No complete individual loan schedule|unverified loan transactions/i.test(candidate.reason || '')) {
          const memberId = String(epfReadCell_(loan,'Member ID') || '').trim();
          const member = epfGetMemberRecord_(memberId);
          holds.push({ loanAccountId:String(epfReadCell_(loan,'Loan Account ID') || '').trim(),memberId:memberId,memberName:String(member && epfReadCell_(member,'Full Name') || ''),reason:candidate.reason || 'This account needs ledger reconciliation before recovery screening.',pendingTransactionCount:Number(candidate.pendingTransactionCount) || 0 });
        }
        return null;
      }
      const existing = existingByLoan[candidate.loanAccountId];
      candidate.caseId = existing ? String(epfReadCell_(existing,'Case ID') || '') : '';
      candidate.caseStatus = existing ? String(epfReadCell_(existing,'Case Status') || '') : '';
      candidate.assignedOfficer = existing ? String(epfReadCell_(existing,'Assigned Officer Name') || '') : '';
      return candidate;
    }).filter(Boolean);
    const cases = tables.cases.records.slice().reverse().map(function (row) {
      const result = {};
      tables.cases.headers.forEach(function (field) { result[field] = epfToClientValue_(epfReadCell_(row,field)); });
      return result;
    });
    return { success:true, asOf:Utilities.formatDate(asOf,EPF_RECOVERY_TZ,'dd-MMM-yyyy'), candidates:candidates.map(function (candidate) {
      const data = Object.assign({}, candidate);
      data.oldestUnpaid = candidate.oldestUnpaid ? Utilities.formatDate(candidate.oldestUnpaid,EPF_RECOVERY_TZ,'dd-MMM-yyyy') : '';
      data.latestDue = candidate.latestDue ? Utilities.formatDate(candidate.latestDue,EPF_RECOVERY_TZ,'dd-MMM-yyyy') : '';
      return data;
    }), holds:holds, cases:cases, officers:epfRecoveryActiveOfficers_(), message:candidates.length ? '' : 'No scheduled regular loans currently meet the three-consecutive-unpaid-instalment review threshold.' };
  } catch (error) { return { success:false, message:error.message || 'Recovery review could not be loaded.' }; }
}

function epfRecoveryToday_() {
  const parts = Utilities.formatDate(new Date(), EPF_RECOVERY_TZ, 'yyyy-MM-dd').split('-').map(Number);
  return new Date(parts[0],parts[1]-1,parts[2]);
}

function epfRecoveryCase_(caseId) {
  const tables = epfEnsureRecoverySheets_();
  const row = tables.cases.records.find(function (record) { return String(epfReadCell_(record,'Case ID') || '').trim() === String(caseId || '').trim(); });
  if (!row) throw new Error('Recovery case was not found.');
  return { tables:tables, row:row };
}

function epfRecoveryCaseAssignedTo_(row, officer) {
  return String(epfReadCell_(row,'Assigned Officer User ID') || '').trim() === String(officer.userId).trim() && epfNormalize_(epfReadCell_(row,'Case Status')) !== 'closed';
}

function epfRecoveryContacts_(row) {
  const memberId = String(epfReadCell_(row,'Member ID') || '').trim();
  const member = epfGetMemberRecord_(memberId);
  const appId = String(epfReadCell_(row,'Application ID') || '').trim();
  const app = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, true).records.find(function (record) { return String(epfReadCell_(record,'Application ID') || '').trim() === appId; });
  const memberEmail = String(member && (epfReadCell_(member,'Email ID') || epfReadCell_(member,'Email')) || '').trim();
  const nominees = epfMemberNomineeRows_(memberId, true).map(function (record) { return { name:String(epfReadCell_(record,'Nominee Name') || '').trim(), email:String(epfReadCell_(record,'Email ID') || '').trim(), role:'Nominee' }; }).filter(function (record) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email); });
  const suretyId = String(app && epfReadCell_(app,'Surety Member ID') || '').trim();
  const surety = suretyId ? epfGetMemberRecord_(suretyId) : null;
  const suretyEmail = String(surety && (epfReadCell_(surety,'Email ID') || epfReadCell_(surety,'Email')) || '').trim();
  const contacts = [];
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberEmail)) contacts.push({ role:'Member', name:String(member && epfReadCell_(member,'Full Name') || 'Member'), email:memberEmail });
  nominees.forEach(function (nominee) { contacts.push(nominee); });
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suretyEmail)) contacts.push({ role:'Surety', name:String(surety && epfReadCell_(surety,'Full Name') || 'Surety'), email:suretyEmail });
  return contacts.filter(function (contact,index) { return contacts.findIndex(function (other) { return epfNormalize_(other.email) === epfNormalize_(contact.email); }) === index; });
}

function epfRecoveryLog_(tables, row, officer, activity) {
  epfAppendRecord_(EPF_RECOVERY_ACTIVITY_SHEET, Object.assign({
    'Activity ID':epfNewId_('RCA'), 'Case ID':epfReadCell_(row,'Case ID'),
    'Loan Account ID':epfReadCell_(row,'Loan Account ID'), 'Application ID':epfReadCell_(row,'Application ID'),
    'Member ID':epfReadCell_(row,'Member ID'), 'Event Date':new Date(), 'Actor User ID':officer.userId,
    'Actor Role':officer.role
  }, activity));
}

function epfAdminAssignRecoveryCase(token, loanAccountId, confirmedAmount, officerUserId, confirmedLedger, reviewRemarks) {
  try {
    const admin = epfRequireAdmin_(token);
    const tables = epfEnsureRecoverySheets_();
    const accountId = epfRequired_(loanAccountId,'Loan account ID');
    if (String(confirmedLedger || '').toLowerCase() !== 'true') throw new Error('Confirm that you reviewed the loan ledger and verified payments before assigning this case.');
    const note = epfLimit_(epfRequired_(reviewRemarks,'Ledger review note'),500,'Ledger review note');
    const loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.find(function (row) { return String(epfReadCell_(row,'Loan Account ID') || '').trim() === accountId; });
    if (!loan || epfNormalize_(epfReadCell_(loan,'Loan Status')) !== 'active') throw new Error('An active loan account was not found.');
    const candidate = epfRecoveryCandidateForLoan_(loan,epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,true).records,epfRecoveryToday_());
    if (!candidate.eligible) throw new Error(candidate.reason || 'The account no longer meets the three-consecutive-unpaid-instalment threshold. Refresh the recovery list.');
    const amount = Number(confirmedAmount);
    if (!isFinite(amount) || Math.abs(amount - candidate.outstanding) > 0.01) throw new Error('Confirmed outstanding must match the current Loans ledger total of ₹' + candidate.outstanding.toLocaleString('en-IN') + '. Reconcile the ledger first if it differs.');
    const officer = epfRecoveryActiveOfficers_().find(function (entry) { return entry.userId === String(officerUserId || '').trim(); });
    if (!officer) throw new Error('Choose an active Recovery Officer / advocate account.');
    let record = tables.cases.records.slice().reverse().find(function (row) { return String(epfReadCell_(row,'Loan Account ID') || '').trim() === accountId && epfNormalize_(epfReadCell_(row,'Case Status')) !== 'closed'; });
    const wasExisting = Boolean(record);
    const caseId = record ? String(epfReadCell_(record,'Case ID')) : epfNewId_('REC');
    const updates = {
      'Case ID':caseId,'Loan Account ID':accountId,'Application ID':candidate.applicationId,'Member ID':candidate.memberId,'Member Name':candidate.memberName,
      'Case Status':'ASSIGNED','Assigned Officer User ID':officer.userId,'Assigned Officer Name':officer.name,'Assigned Officer Email':officer.email,
      'Assigned By':admin.userId,'Assigned Date':new Date(),'Consecutive Unpaid Instalments':candidate.consecutive,
      'Oldest Unpaid Due Date':candidate.oldestUnpaid,'Latest Due Date':candidate.latestDue,'Arrears Amount':candidate.arrearsAmount,
      'Overdue Instalment Details':JSON.stringify(candidate.consecutiveDueRows.map(function (entry) { return { date:Utilities.formatDate(entry.date,EPF_RECOVERY_TZ,'yyyy-MM-dd'), scheduled:entry.scheduled, credited:entry.credited, remaining:entry.remaining }; })),
      'Ledger Principal':candidate.principal,'Ledger Interest':candidate.interest,'Ledger Penalty':candidate.penalty,
      'Confirmed Outstanding Amount':amount,'Outstanding Confirmed As Of':candidate.asOf,'Review Confirmed By':admin.userId,
      'Review Remarks':note,'Case Notes':String(epfReadCell_(record || {},'Case Notes') || '')
    };
    if (record) epfSetRecordFields_(tables.cases,record,updates);
    else { epfAppendRecord_(EPF_RECOVERY_CASES_SHEET,updates); record = epfEnsureRecoverySheets_().cases.records.slice(-1)[0]; }
    epfAppendRecord_(EPF_RECOVERY_ACTIVITY_SHEET, { 'Activity ID':epfNewId_('RCA'),'Case ID':caseId,'Loan Account ID':accountId,'Application ID':candidate.applicationId,'Member ID':candidate.memberId,'Event Date':new Date(),'Actor User ID':admin.userId,'Actor Role':'ADMIN','Activity Type':wasExisting ? 'CASE ASSIGNED / REASSIGNED' : 'CASE ASSIGNED','Details':'Ledger and verified payment transactions reviewed. Confirmed outstanding ₹' + amount.toLocaleString('en-IN') + '. Review: ' + note,'Follow-up Date':'','Delivery / Dispatch Status':'' });
    return { success:true,message:'Recovery case ' + caseId + ' assigned to ' + officer.name + '. The verified ledger snapshot was recorded.',caseId:caseId };
  } catch (error) { return { success:false,message:error.message || 'Recovery case could not be assigned.' }; }
}

function epfGetRecoveryOfficerCases(token) {
  try {
    const officer = epfRequireRecoveryOfficer_(token);
    const tables = epfEnsureRecoverySheets_();
    const cases = tables.cases.records.filter(function (row) { return epfRecoveryCaseAssignedTo_(row,officer); }).map(function (row) {
      const result = {};
      tables.cases.headers.forEach(function (field) { result[field] = epfToClientValue_(epfReadCell_(row,field)); });
      result.contacts = epfRecoveryContacts_(row);
      return result;
    });
    return { success:true,cases:cases,officerName:officer.name };
  } catch (error) { return { success:false,message:error.message || 'Assigned recovery cases could not be loaded.' }; }
}

function epfGetRecoveryCaseDetail(token, caseId) {
  try {
    const officer = epfRequireRecoveryOfficer_(token);
    const found = epfRecoveryCase_(caseId);
    if (!epfRecoveryCaseAssignedTo_(found.row,officer)) throw new Error('This case is not assigned to your Recovery Officer account.');
    const activity = found.tables.activity.records.filter(function (row) { return String(epfReadCell_(row,'Case ID') || '').trim() === String(caseId).trim(); }).map(function (row) {
      const result = {}; found.tables.activity.headers.forEach(function (field) { result[field] = epfToClientValue_(epfReadCell_(row,field)); }); return result;
    });
    const detail = {};
    found.tables.cases.headers.forEach(function (field) { detail[field] = epfToClientValue_(epfReadCell_(found.row,field)); });
    let snapshotReadinessMessage = '';
    try { epfRecoveryAssertCurrentSnapshot_(found.row); }
    catch (snapshotError) { snapshotReadinessMessage = snapshotError.message || 'The confirmed arrears snapshot must be refreshed.'; }
    let noticeReadinessMessage = epfRecoveryNoticeReadinessError_(found.row,'true');
    if (!noticeReadinessMessage) noticeReadinessMessage = snapshotReadinessMessage;
    detail.recoverySnapshotCurrent = !snapshotReadinessMessage;
    detail.recoverySnapshotMessage = snapshotReadinessMessage;
    detail.noticeCanPrepare = !noticeReadinessMessage;
    detail.noticeReadinessMessage = noticeReadinessMessage;
    const loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.find(function (row) { return String(epfReadCell_(row,'Loan Account ID') || '').trim() === String(epfReadCell_(found.row,'Loan Account ID') || '').trim(); });
    detail.currentLedgerOutstanding = loan ? epfLoanOutstandingAmount_(loan) : null;
    return { success:true,case:detail,contacts:epfRecoveryContacts_(found.row),activity:activity };
  } catch (error) { return { success:false,message:error.message || 'Recovery case details could not be loaded.' }; }
}

function epfRecoverySelectedContacts_(row, selectedEmails) {
  const available = epfRecoveryContacts_(row);
  const selected = Array.isArray(selectedEmails) ? selectedEmails.map(function (email) { return String(email || '').trim(); }) : [];
  if (!selected.length) throw new Error('Select at least the member as a recipient.');
  const contacts = selected.map(function (email) { return available.find(function (item) { return epfNormalize_(item.email) === epfNormalize_(email); }); });
  if (contacts.some(function (item) { return !item; })) throw new Error('A selected recipient does not match the current member, nominee, or surety record.');
  if (!contacts.some(function (item) { return item.role === 'Member'; })) throw new Error('The member must be included as a recipient.');
  return contacts;
}

function epfRecoveryRecipients_(contacts) {
  const member = contacts.find(function (item) { return item.role === 'Member'; });
  return { to:member.email,bcc:contacts.filter(function (item) { return item.email !== member.email; }).map(function (item) { return item.email; }).join(',') };
}

function epfRecoveryNoticeReadinessError_(row, unresolvedConfirmed) {
  if (epfNormalize_(epfReadCell_(row,'Case Status')) === 'closed') return 'This recovery case is closed.';
  if (!epfParseLoanDate_(epfReadCell_(row,'Last Reminder Sent Date'))) return 'Send and record a polite reminder before considering a legal notice.';
  const deadline = epfParseLoanDate_(epfReadCell_(row,'Response Deadline'));
  const today = epfRecoveryToday_();
  const deadlinePassed = Boolean(deadline && deadline.getTime() < today.getTime());
  const caseStatus = epfNormalize_(epfReadCell_(row,'Case Status'));
  const unresolvedResponse = ['responsereceived','disputed','promisemissed'].indexOf(caseStatus) >= 0;
  const confirmed = String(unresolvedConfirmed || epfReadCell_(row,'Legal Notice Matter Unresolved Confirmed') || '').toLowerCase() === 'true' || epfNormalize_(unresolvedConfirmed || epfReadCell_(row,'Legal Notice Matter Unresolved Confirmed')) === 'yes';
  if (!deadlinePassed && !(unresolvedResponse && confirmed)) return 'The reminder deadline has not passed. A notice can be considered earlier only for a recorded unresolved response or dispute confirmed by the advocate.';
  const promiseDate = epfParseLoanDate_(epfReadCell_(row,'Payment Promise Date'));
  if (promiseDate && Number(epfReadCell_(row,'Payment Promise Amount')) > 0 && promiseDate.getTime() >= today.getTime()) return 'A payment promise is still within its recorded date. Review the case after that date if it remains unresolved.';
  return '';
}

function epfRecoveryAssertCurrentSnapshot_(row) {
  const accountId = String(epfReadCell_(row,'Loan Account ID') || '').trim();
  const loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.find(function (record) { return String(epfReadCell_(record,'Loan Account ID') || '').trim() === accountId; });
  if (!loan) throw new Error('Loan account ledger row could not be reloaded. Return the case to Society administration.');
  const candidate = epfRecoveryCandidateForLoan_(loan,epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,true).records,epfRecoveryToday_());
  if (!candidate.eligible) throw new Error(candidate.reason || 'The account no longer meets the recovery review threshold. Return the case to Society administration.');
  const confirmedAmount = Number(epfReadCell_(row,'Confirmed Outstanding Amount')) || 0;
  if (Math.abs(candidate.outstanding-confirmedAmount) > 0.01) throw new Error('The current ledger differs from the administrator-confirmed amount. Return the case to Society administration for reconciliation and reconfirmation.');
  const savedAsOf = epfParseLoanDate_(epfReadCell_(row,'Outstanding Confirmed As Of'));
  const today = epfRecoveryToday_();
  const savedDay = savedAsOf ? Utilities.formatDate(savedAsOf,EPF_RECOVERY_TZ,'yyyy-MM-dd') : '';
  const todayText = Utilities.formatDate(today,EPF_RECOVERY_TZ,'yyyy-MM-dd');
  if (savedDay !== todayText || Number(epfReadCell_(row,'Consecutive Unpaid Instalments')) !== candidate.consecutive || Math.abs((Number(epfReadCell_(row,'Arrears Amount')) || 0)-candidate.arrearsAmount) > 0.01) {
    throw new Error('The arrears snapshot is out of date. Ask Society administration to refresh and reconfirm the loan ledger before contacting recipients or preparing a notice.');
  }
  return { loan:loan,candidate:candidate };
}

function epfCreateRecoveryArrearsStatement_(row, officer) {
  let instalments = [];
  try { instalments = JSON.parse(String(epfReadCell_(row,'Overdue Instalment Details') || '[]')); } catch (ignore) {}
  const caseId = String(epfReadCell_(row,'Case ID') || '');
  const doc = DocumentApp.create('Verified Arrears Statement – ' + caseId);
  const body = doc.getBody(); body.clear(); body.setMarginTop(48).setMarginBottom(48).setMarginLeft(54).setMarginRight(54);
  body.appendParagraph('THE EPF EMPLOYEES’ CO-OPERATIVE CREDIT SOCIETY LIMITED').setAlignment(DocumentApp.HorizontalAlignment.CENTER).editAsText().setBold(true).setFontSize(12).setForegroundColor('#17365D');
  body.appendParagraph('SOCIETY-VERIFIED ARREARS STATEMENT').setAlignment(DocumentApp.HorizontalAlignment.CENTER).editAsText().setBold(true).setFontSize(14).setForegroundColor('#17365D');
  body.appendParagraph('Recovery case: ' + caseId + ' | Loan account: ' + epfReadCell_(row,'Loan Account ID'));
  body.appendParagraph('Member ID: ' + epfReadCell_(row,'Member ID') + ' | Member: ' + epfReadCell_(row,'Member Name'));
  body.appendParagraph('Prepared: ' + Utilities.formatDate(new Date(),EPF_RECOVERY_TZ,'dd MMMM yyyy') + ' | Ledger confirmed by: ' + epfReadCell_(row,'Review Confirmed By') + ' on ' + Utilities.formatDate(epfParseLoanDate_(epfReadCell_(row,'Outstanding Confirmed As Of')) || new Date(),EPF_RECOVERY_TZ,'dd MMMM yyyy'));
  body.appendParagraph('Consecutive unpaid instalments: ' + epfReadCell_(row,'Consecutive Unpaid Instalments'));
  const rows = [['Due date','Scheduled instalment (₹)','Amount credited (₹)','Unpaid amount (₹)']];
  instalments.forEach(function (entry) { const due=epfParseLoanDate_(entry.date); rows.push([due ? Utilities.formatDate(due,EPF_RECOVERY_TZ,'dd-MM-yyyy') : '',Number(entry.scheduled||0).toFixed(2),Number(entry.credited||0).toFixed(2),Number(entry.remaining||0).toFixed(2)]); });
  const table = body.appendTable(rows); table.setBorderWidth(0.5);
  for (let r=0;r<table.getNumRows();r++) for (let c=0;c<table.getRow(r).getNumCells();c++) { const cell=table.getCell(r,c); cell.setPaddingTop(5).setPaddingBottom(5).setPaddingLeft(5).setPaddingRight(5); if (r===0) { cell.setBackgroundColor('#17365D'); cell.editAsText().setBold(true).setForegroundColor('#FFFFFF'); } }
  body.appendParagraph('Overdue scheduled instalment amount: ₹' + (Number(epfReadCell_(row,'Arrears Amount'))||0).toLocaleString('en-IN'));
  body.appendParagraph('Ledger outstanding as of the confirmed date: ₹' + (Number(epfReadCell_(row,'Confirmed Outstanding Amount'))||0).toLocaleString('en-IN'));
  body.appendParagraph('Principal: ₹' + (Number(epfReadCell_(row,'Ledger Principal'))||0).toLocaleString('en-IN') + ' | Interest: ₹' + (Number(epfReadCell_(row,'Ledger Interest'))||0).toLocaleString('en-IN') + ' | Penalty recorded: ₹' + (Number(epfReadCell_(row,'Ledger Penalty'))||0).toLocaleString('en-IN'));
  body.appendParagraph('This statement reflects the Society-confirmed loan ledger snapshot and verified instalment entries recorded above. Contact the Society promptly if you believe a payment is missing or an entry is disputed.');
  body.appendParagraph('Prepared by Recovery Officer: ' + officer.name);
  epfJustifyDocument_(doc); doc.saveAndClose();
  const folderIter=DriveApp.getFoldersByName('EPF Society Recovery Records');
  const folder=folderIter.hasNext()?folderIter.next():DriveApp.createFolder('EPF Society Recovery Records');
  const source=DriveApp.getFileById(doc.getId());
  const pdf=folder.createFile(source.getAs(MimeType.PDF).setName('Verified Arrears Statement - ' + caseId + '.pdf'));
  folder.addFile(source); DriveApp.getRootFolder().removeFile(source);
  const societySetting=epfSettingRecord_(['SOCIETY_EMAIL','SECRETARY_EMAIL']);
  if (societySetting && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(societySetting.value||'').trim())) pdf.addViewer(String(societySetting.value).trim());
  if (officer.email) pdf.addViewer(officer.email);
  return pdf;
}

function epfRecoverySendReminder(token, caseId, reminderData) {
  const officer = epfRequireRecoveryOfficer_(token);
  const found = epfRecoveryCase_(caseId);
  if (!epfRecoveryCaseAssignedTo_(found.row,officer)) return { success:false,message:'This case is not assigned to your Recovery Officer account.' };
  epfRecoveryAssertCurrentSnapshot_(found.row);
  const data = reminderData || {};
  let emailStatus = 'SEND_FAILED';
  let errorText = '';
  const contacts = epfRecoverySelectedContacts_(found.row,data.recipients);
  const deadline = epfParseLoanDate_(data.responseDeadline);
  const today = epfRecoveryToday_();
  if (!deadline || deadline.getTime() <= today.getTime()) throw new Error('Set a response deadline after today, in line with Society policy.');
  const instructions = epfLimit_(epfRequired_(data.paymentInstructions,'Payment instructions'),1200,'Payment instructions');
  const extra = epfLimit_(data.message || '',1000,'Additional reminder text');
  const outstanding = Number(epfReadCell_(found.row,'Confirmed Outstanding Amount')) || 0;
  const recipients = epfRecoveryRecipients_(contacts);
  const deadlineText = Utilities.formatDate(deadline,EPF_RECOVERY_TZ,'dd MMMM yyyy');
  const subject = 'Society loan account reminder – ' + String(epfReadCell_(found.row,'Loan Account ID'));
  const body = 'Date: ' + Utilities.formatDate(new Date(),EPF_RECOVERY_TZ,'dd MMMM yyyy') + '\nCase reference: ' + caseId + '\nLoan account: ' + epfReadCell_(found.row,'Loan Account ID') + '\n\nDear Member,\n\nOn behalf of The EPF Employees’ Co-operative Credit Society Limited, this is a polite reminder regarding the overdue loan instalments shown in the Society-verified account statement below. Please review the figures and contact the Society or the undersigned if you believe any item is incorrect.\n\nConsecutive unpaid instalments recorded: ' + epfReadCell_(found.row,'Consecutive Unpaid Instalments') + '\nOldest unpaid due date: ' + Utilities.formatDate(epfParseLoanDate_(epfReadCell_(found.row,'Oldest Unpaid Due Date')),EPF_RECOVERY_TZ,'dd MMMM yyyy') + '\nUnpaid scheduled instalment amount: ₹' + (Number(epfReadCell_(found.row,'Arrears Amount')) || 0).toLocaleString('en-IN') + '\nVerified ledger outstanding as of ' + Utilities.formatDate(epfParseLoanDate_(epfReadCell_(found.row,'Outstanding Confirmed As Of')) || new Date(),EPF_RECOVERY_TZ,'dd MMMM yyyy') + ': ₹' + outstanding.toLocaleString('en-IN') + '\n  Principal: ₹' + (Number(epfReadCell_(found.row,'Ledger Principal')) || 0).toLocaleString('en-IN') + '\n  Interest: ₹' + (Number(epfReadCell_(found.row,'Ledger Interest')) || 0).toLocaleString('en-IN') + '\n  Penalty recorded: ₹' + (Number(epfReadCell_(found.row,'Ledger Penalty')) || 0).toLocaleString('en-IN') + '\n\nPayment instructions:\n' + instructions + '\n\nPlease contact the Society / Recovery Officer and respond by ' + deadlineText + '. If payment has already been made, share the date and receipt or bank reference so the Society can reconcile it. This is a reminder and request for discussion; it is not a legal notice or a determination of disputed liability.' + (extra ? '\n\n' + extra : '') + '\n\nYours faithfully,\n' + officer.name + '\nRecovery Officer on behalf of The EPF Employees’ Co-operative Credit Society Limited';
  const arrearsPdf = epfCreateRecoveryArrearsStatement_(found.row,officer);
  try { epfSendSocietyEmail_({ to:recipients.to,bcc:recipients.bcc,subject:subject,body:body,attachments:[arrearsPdf.getBlob()],name:'The EPF Employees’ Co-operative Credit Society Limited',recoveryOfficerCorrespondence:true }); emailStatus = 'EMAIL_ACCEPTED_BY_GMAIL'; }
  catch (error) { errorText = error.message || 'Email could not be submitted.'; }
  const statusText = emailStatus === 'EMAIL_ACCEPTED_BY_GMAIL' ? 'Email accepted by Gmail for sending; inbox delivery is not confirmed.' : errorText;
  const update = { 'Case Status':emailStatus === 'EMAIL_ACCEPTED_BY_GMAIL' ? 'REMINDER_SENT' : 'REMINDER_SEND_FAILED','Response Deadline':deadline,'Next Follow-up Date':deadline,'Last Reminder Sent Date':emailStatus === 'EMAIL_ACCEPTED_BY_GMAIL' ? new Date() : '', 'Reminder Email Status':emailStatus + (errorText ? ': ' + errorText : '') };
  epfSetRecordFields_(found.tables.cases,found.row,update);
  epfRecoveryLog_(found.tables,found.row,officer,{ 'Activity Type':'POLITE REMINDER','Recipients':contacts.map(function (item) { return item.role + ': ' + item.email; }).join('; '),'Subject':subject,'Details':body,'Follow-up Date':deadline,'Delivery / Dispatch Status':statusText,'File URL':arrearsPdf.getUrl() });
  return { success:emailStatus === 'EMAIL_ACCEPTED_BY_GMAIL',message:statusText };
}

function epfRecoveryRecordFollowUp(token, caseId, followUpData) {
  try {
    const officer = epfRequireRecoveryOfficer_(token);
    const found = epfRecoveryCase_(caseId);
    if (!epfRecoveryCaseAssignedTo_(found.row,officer)) throw new Error('This case is not assigned to your Recovery Officer account.');
    const data = followUpData || {};
    const kind = String(data.kind || '').trim().toUpperCase();
    if (['REPLY','PAYMENT PROMISE','DISPUTE','FOLLOW-UP'].indexOf(kind) < 0) throw new Error('Choose reply, payment promise, dispute, or follow-up.');
    const details = epfLimit_(epfRequired_(data.details,'Follow-up details'),2000,'Follow-up details');
    const response = epfLimit_(data.response || '',1500,'Response');
    const dispute = kind === 'DISPUTE' ? epfLimit_(epfRequired_(data.disputeSummary || details,'Dispute summary'),1200,'Dispute summary') : '';
    const promiseDate = kind === 'PAYMENT PROMISE' ? epfParseLoanDate_(data.promiseDate) : null;
    const promiseAmount = kind === 'PAYMENT PROMISE' ? Number(data.promiseAmount) : 0;
    if (kind === 'PAYMENT PROMISE' && (!promiseDate || promiseDate.getTime() < epfRecoveryToday_().getTime() || !(promiseAmount > 0))) throw new Error('Enter a valid future payment-promise date and amount.');
    const followDate = data.nextFollowUpDate ? epfParseLoanDate_(data.nextFollowUpDate) : null;
    if (data.nextFollowUpDate && !followDate) throw new Error('Enter a valid next follow-up date.');
    let status = kind === 'PAYMENT PROMISE' ? 'PAYMENT_PROMISE' : (kind === 'DISPUTE' ? 'DISPUTED' : (kind === 'FOLLOW-UP' ? 'FOLLOW_UP' : 'RESPONSE_RECEIVED'));
    epfSetRecordFields_(found.tables.cases,found.row,{
      'Case Status':status,'Next Follow-up Date':followDate || epfReadCell_(found.row,'Next Follow-up Date'),
      'Payment Promise Date':promiseDate || epfReadCell_(found.row,'Payment Promise Date'),
      'Payment Promise Amount':promiseAmount || epfReadCell_(found.row,'Payment Promise Amount'),
      'Dispute Summary':dispute || epfReadCell_(found.row,'Dispute Summary')
    });
    epfRecoveryLog_(found.tables,found.row,officer,{ 'Activity Type':kind,'Details':details,'Response':response,'Payment Promise Date':promiseDate || '', 'Payment Promise Amount':promiseAmount || '', 'Dispute Summary':dispute,'Follow-up Date':followDate || '' });
    return { success:true,message:'Recovery follow-up was saved to the case log.' };
  } catch (error) { return { success:false,message:error.message || 'Recovery follow-up could not be saved.' }; }
}

function epfGenerateRecoveryNoticeDraft(token, caseId, noticeData) {
  try {
    const officer = epfRequireRecoveryOfficer_(token);
    const found = epfRecoveryCase_(caseId);
    if (!epfRecoveryCaseAssignedTo_(found.row,officer)) throw new Error('This case is not assigned to your Recovery Officer account.');
    const data = noticeData || {};
    if (String(data.unresolvedConfirmed || '').toLowerCase() !== 'true') throw new Error('Confirm that the response or non-response remains unresolved under Society policy.');
    const readinessError = epfRecoveryNoticeReadinessError_(found.row,'true');
    if (readinessError) throw new Error(readinessError);
    const contacts = epfRecoverySelectedContacts_(found.row,data.recipients);
    if (String(data.contractTermsConfirmed || '').toLowerCase() !== 'true' || String(data.recipientsConfirmed || '').toLowerCase() !== 'true' || String(data.legalProcessConfirmed || '').toLowerCase() !== 'true') throw new Error('Confirm the current amount and contract terms, recipients, and proper legal process before preparing a notice.');
    const legalBasis = epfLimit_(epfRequired_(data.legalBasisReference,'Contract / bye-law reference checked'),500,'Legal basis reference');
    const noticeBody = epfLimit_(epfRequired_(data.noticeBody,'Legal notice text prepared by the advocate'),5000,'Legal notice text');
    const instructions = epfLimit_(epfRequired_(data.paymentInstructions,'Payment instructions'),1200,'Payment instructions');
    const deadline = epfParseLoanDate_(data.responseDeadline);
    if (!deadline || deadline.getTime() <= epfRecoveryToday_().getTime()) throw new Error('Set a notice response deadline after today in accordance with the applicable process.');
    const currentSnapshot = epfRecoveryAssertCurrentSnapshot_(found.row);
    const loan = currentSnapshot.loan;
    const confirmedAmount = Number(epfReadCell_(found.row,'Confirmed Outstanding Amount')) || 0;
    const member = epfGetMemberRecord_(String(epfReadCell_(found.row,'Member ID') || '').trim());
    const loanType = String(epfReadCell_(loan,'Loan Type') || 'Loan');
    const dateText = Utilities.formatDate(new Date(),EPF_RECOVERY_TZ,'dd MMMM yyyy');
    const deadlineText = Utilities.formatDate(deadline,EPF_RECOVERY_TZ,'dd MMMM yyyy');
    const contactsText = contacts.map(function (item) { return item.role + ': ' + item.name + ' <' + item.email + '>'; }).join('\n');
    const doc = DocumentApp.create('Recovery Legal Notice Draft – ' + caseId);
    const body = doc.getBody(); body.clear(); body.setMarginTop(48).setMarginBottom(48).setMarginLeft(54).setMarginRight(54);
    const title = body.appendParagraph('DRAFT FOR ADVOCATE REVIEW'); title.setAlignment(DocumentApp.HorizontalAlignment.CENTER); title.editAsText().setBold(true).setFontSize(14).setForegroundColor('#17365D');
    body.appendParagraph('THE EPF EMPLOYEES’ CO-OPERATIVE CREDIT SOCIETY LIMITED').setAlignment(DocumentApp.HorizontalAlignment.CENTER).editAsText().setBold(true).setFontSize(12);
    body.appendParagraph('Date: ' + dateText + ' | Recovery Case: ' + caseId + ' | Loan Account: ' + epfReadCell_(found.row,'Loan Account ID'));
    body.appendParagraph('To:\n' + contactsText);
    body.appendParagraph('Subject: Loan account demand / notice for advocate review'); body.appendParagraph('');
    body.appendParagraph('Reference checked: ' + legalBasis);
    body.appendParagraph('Loan type: ' + loanType + ' | Society-recorded member ID: ' + epfReadCell_(found.row,'Member ID'));
    body.appendParagraph('Outstanding confirmed by the Society: ₹' + confirmedAmount.toLocaleString('en-IN') + ' as of ' + Utilities.formatDate(epfParseLoanDate_(epfReadCell_(found.row,'Outstanding Confirmed As Of')) || new Date(),EPF_RECOVERY_TZ,'dd MMMM yyyy'));
    body.appendParagraph('Principal: ₹' + (Number(epfReadCell_(found.row,'Ledger Principal')) || 0).toLocaleString('en-IN') + ' | Interest: ₹' + (Number(epfReadCell_(found.row,'Ledger Interest')) || 0).toLocaleString('en-IN') + ' | Penalty recorded: ₹' + (Number(epfReadCell_(found.row,'Ledger Penalty')) || 0).toLocaleString('en-IN'));
    body.appendParagraph(noticeBody);
    body.appendParagraph('Payment instructions:\n' + instructions);
    body.appendParagraph('Response deadline: ' + deadlineText);
    body.appendParagraph('Prepared by the assigned Recovery Officer / advocate: ' + officer.name);
    body.appendParagraph('This draft must be checked, signed as appropriate, and sent only after the advocate confirms its amount, contract terms, recipients, and applicable legal process.');
    epfJustifyDocument_(doc); doc.saveAndClose();
    const folderIter = DriveApp.getFoldersByName('EPF Society Recovery Records');
    const folder = folderIter.hasNext() ? folderIter.next() : DriveApp.createFolder('EPF Society Recovery Records');
    const source = DriveApp.getFileById(doc.getId());
    const pdf = folder.createFile(source.getAs(MimeType.PDF).setName('Recovery Legal Notice Draft - ' + caseId + '.pdf'));
    folder.addFile(source); DriveApp.getRootFolder().removeFile(source);
    pdf.addViewer(officer.email);
    const societySetting = epfSettingRecord_(['SOCIETY_EMAIL','SECRETARY_EMAIL']);
    if (societySetting && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(societySetting.value || '').trim())) pdf.addViewer(String(societySetting.value).trim());
    const savedRecipients = contacts.map(function (item) { return item.role + ': ' + item.email; }).join('; ');
    epfSetRecordFields_(found.tables.cases,found.row,{
      'Case Status':'NOTICE_DRAFTED','Legal Basis Reference':legalBasis,'Legal Notice Body':noticeBody,
      'Legal Notice Response Deadline':deadline,'Legal Notice Payment Instructions':instructions,
      'Legal Notice Recipients':savedRecipients,'Legal Notice Matter Unresolved Confirmed':'YES','Legal Notice Contract Terms Confirmed':'YES','Legal Notice Recipients Confirmed':'YES',
      'Legal Process Confirmed':'YES','Legal Notice PDF URL':pdf.getUrl(),'Legal Notice Dispatch Status':'DRAFT - NOT SENT'
    });
    epfRecoveryLog_(found.tables,found.row,officer,{ 'Activity Type':'LEGAL NOTICE DRAFT GENERATED','Recipients':savedRecipients,'Details':'Advocate-confirmed reference: ' + legalBasis + '. Draft generated; not sent.','Follow-up Date':deadline,'Delivery / Dispatch Status':'DRAFT - NOT SENT','File URL':pdf.getUrl() });
    return { success:true,message:'Legal notice draft PDF saved to the case. It has not been sent.',pdfUrl:pdf.getUrl() };
  } catch (error) { return { success:false,message:error.message || 'Legal notice draft could not be prepared.' }; }
}

function epfDispatchRecoveryLegalNotice(token, caseId, confirmDispatch) {
  try {
    const officer = epfRequireRecoveryOfficer_(token);
    const found = epfRecoveryCase_(caseId);
    if (!epfRecoveryCaseAssignedTo_(found.row,officer)) throw new Error('This case is not assigned to your Recovery Officer account.');
    const readinessError = epfRecoveryNoticeReadinessError_(found.row);
    if (readinessError) throw new Error(readinessError);
    if (String(confirmDispatch || '').toLowerCase() !== 'true') throw new Error('Confirm that the final notice and required legal checks are complete before dispatch.');
    const pdfUrl = String(epfReadCell_(found.row,'Legal Notice PDF URL') || '').trim();
    if (!pdfUrl || epfNormalize_(epfReadCell_(found.row,'Legal Notice Dispatch Status')) !== 'draftnotsent') throw new Error('Generate a current notice draft before dispatch.');
    if (epfNormalize_(epfReadCell_(found.row,'Legal Notice Matter Unresolved Confirmed')) !== 'yes' || epfNormalize_(epfReadCell_(found.row,'Legal Notice Contract Terms Confirmed')) !== 'yes' || epfNormalize_(epfReadCell_(found.row,'Legal Notice Recipients Confirmed')) !== 'yes' || epfNormalize_(epfReadCell_(found.row,'Legal Process Confirmed')) !== 'yes') throw new Error('The unresolved matter, amount / contract, recipients, and legal-process confirmations are required.');
    epfRecoveryAssertCurrentSnapshot_(found.row);
    const saved = String(epfReadCell_(found.row,'Legal Notice Recipients') || '').split(';').map(function (item) { return item.trim(); }).filter(Boolean);
    const current = epfRecoveryContacts_(found.row);
    const contacts = saved.map(function (item) { const email = item.substring(item.indexOf(':')+1).trim(); return current.find(function (contact) { return epfNormalize_(contact.email) === epfNormalize_(email); }); }).filter(Boolean);
    if (!contacts.length || !contacts.some(function (item) { return item.role === 'Member'; })) throw new Error('The saved recipients no longer match the current records. Regenerate the notice after rechecking recipient details.');
    const recipients = epfRecoveryRecipients_(contacts);
    const fileIdMatch = pdfUrl.match(/[-\w]{25,}/);
    if (!fileIdMatch) throw new Error('The saved notice PDF link is not a valid Drive file URL.');
    const pdf = DriveApp.getFileById(fileIdMatch[0]);
    epfSendSocietyEmail_({ to:recipients.to,bcc:recipients.bcc,subject:'Legal notice – Society loan account ' + epfReadCell_(found.row,'Loan Account ID'),body:'Please find attached the legal notice for the above Society loan account. This email dispatch will be recorded in the recovery case. Any separate postal or personal service should also be documented in the case service record.\n\nFor The EPF Employees’ Co-operative Credit Society Limited\nRecovery Officer / Advocate: ' + officer.name,attachments:[pdf.getBlob()],name:'The EPF Employees’ Co-operative Credit Society Limited',recoveryOfficerCorrespondence:true });
    const sentAt = new Date();
    epfSetRecordFields_(found.tables.cases,found.row,{ 'Case Status':'LEGAL_NOTICE_SENT','Legal Notice Dispatch Status':'EMAIL_ACCEPTED_BY_GMAIL - DELIVERY NOT CONFIRMED','Legal Notice Dispatch Date':sentAt });
    epfRecoveryLog_(found.tables,found.row,officer,{ 'Activity Type':'LEGAL NOTICE DISPATCHED BY EMAIL','Recipients':contacts.map(function (item) { return item.role + ': ' + item.email; }).join('; '),'Subject':'Legal notice – Society loan account ' + epfReadCell_(found.row,'Loan Account ID'),'File URL':pdfUrl,'Delivery / Dispatch Status':'Email accepted by Gmail; delivery/service not confirmed.' });
    return { success:true,message:'Notice email was accepted by Gmail for sending. This does not prove delivery or legal service; record any separate service evidence in the case.' };
  } catch (error) { return { success:false,message:error.message || 'Legal notice could not be dispatched.' }; }
}

function epfRecordRecoveryService(token, caseId, serviceData) {
  try {
    const officer = epfRequireRecoveryOfficer_(token);
    const found = epfRecoveryCase_(caseId);
    if (!epfRecoveryCaseAssignedTo_(found.row,officer)) throw new Error('This case is not assigned to your Recovery Officer account.');
    if (epfNormalize_(epfReadCell_(found.row,'Legal Notice Dispatch Status')).indexOf('emailacceptedbygmail') < 0) throw new Error('Record service only after a notice dispatch has been recorded.');
    const data = serviceData || {};
    const method = epfLimit_(epfRequired_(data.method,'Service method'),100,'Service method');
    const serviceDate = epfParseLoanDate_(data.serviceDate);
    if (!serviceDate || serviceDate.getTime() > epfRecoveryToday_().getTime()) throw new Error('Enter a valid service date that is not in the future.');
    const reference = epfLimit_(epfRequired_(data.reference,'Service tracking / reference'),300,'Service reference');
    const evidenceUrl = epfLimit_(data.evidenceUrl || '',500,'Service evidence link');
    const status = String(data.status || 'RECORDED').trim().toUpperCase();
    if (['SERVED','ATTEMPTED','RETURNED','RECORDED'].indexOf(status) < 0) throw new Error('Choose served, attempted, returned, or recorded.');
    epfSetRecordFields_(found.tables.cases,found.row,{ 'Legal Notice Service Status':status,'Legal Notice Service Method':method,'Legal Notice Service Date':serviceDate,'Legal Notice Service Reference':reference,'Legal Notice Service Evidence URL':evidenceUrl });
    epfRecoveryLog_(found.tables,found.row,officer,{ 'Activity Type':'LEGAL NOTICE SERVICE RECORD','Details':'Status: ' + status,'Service Method':method,'Service Reference':reference,'File URL':evidenceUrl });
    return { success:true,message:'Legal notice service details were saved to the case.' };
  } catch (error) { return { success:false,message:error.message || 'Legal notice service record could not be saved.' }; }
}

function epfAdminRefreshRecoveryCase(token, caseId, confirmedAmount, confirmedLedger, reviewRemarks) {
  try {
    const admin = epfRequireAdmin_(token);
    const found = epfRecoveryCase_(caseId);
    if (String(confirmedLedger || '').toLowerCase() !== 'true') throw new Error('Confirm that the current loan ledger and verified payments were reviewed.');
    const note = epfLimit_(epfRequired_(reviewRemarks,'Ledger review note'),500,'Ledger review note');
    const loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS,true).records.find(function (row) { return String(epfReadCell_(row,'Loan Account ID') || '').trim() === String(epfReadCell_(found.row,'Loan Account ID') || '').trim(); });
    if (!loan) throw new Error('Loan account ledger row was not found.');
    const amount = Number(confirmedAmount), current = epfLoanOutstandingAmount_(loan);
    if (!isFinite(amount) || Math.abs(amount-current) > 0.01) throw new Error('Confirmed outstanding must match the current loan ledger total of ₹' + current.toLocaleString('en-IN') + '.');
    const candidate = epfRecoveryCandidateForLoan_(loan,epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS,true).records,epfRecoveryToday_());
    if (!candidate.eligible) throw new Error(candidate.reason || 'This loan no longer meets the review threshold. Ask the administrator to close or resolve the case.');
    epfSetRecordFields_(found.tables.cases,found.row,{
      'Consecutive Unpaid Instalments':candidate.consecutive,'Oldest Unpaid Due Date':candidate.oldestUnpaid,'Latest Due Date':candidate.latestDue,
      'Arrears Amount':candidate.arrearsAmount,'Overdue Instalment Details':JSON.stringify(candidate.consecutiveDueRows.map(function (entry) { return { date:Utilities.formatDate(entry.date,EPF_RECOVERY_TZ,'yyyy-MM-dd'), scheduled:entry.scheduled, credited:entry.credited, remaining:entry.remaining }; })),'Ledger Principal':candidate.principal,'Ledger Interest':candidate.interest,'Ledger Penalty':candidate.penalty,
      'Confirmed Outstanding Amount':amount,'Outstanding Confirmed As Of':candidate.asOf,'Review Confirmed By':admin.userId,'Review Remarks':note
    });
    epfAppendRecord_(EPF_RECOVERY_ACTIVITY_SHEET,{ 'Activity ID':epfNewId_('RCA'),'Case ID':caseId,'Loan Account ID':epfReadCell_(found.row,'Loan Account ID'),'Application ID':epfReadCell_(found.row,'Application ID'),'Member ID':epfReadCell_(found.row,'Member ID'),'Event Date':new Date(),'Actor User ID':admin.userId,'Actor Role':'ADMIN','Activity Type':'LEDGER RECONFIRMED','Details':'Current ledger and verified payments reviewed. Confirmed ₹' + amount.toLocaleString('en-IN') + '. ' + note });
    return { success:true,message:'Current ledger and arrears were reconfirmed in the recovery case.' };
  } catch (error) { return { success:false,message:error.message || 'Recovery ledger could not be reconfirmed.' }; }
}

function epfAdminCloseRecoveryCase(token, caseId, reason) {
  try {
    const admin = epfRequireAdmin_(token);
    const found = epfRecoveryCase_(caseId);
    const note = epfLimit_(epfRequired_(reason,'Closure / resolution note'),800,'Closure note');
    epfSetRecordFields_(found.tables.cases,found.row,{ 'Case Status':'CLOSED','Case Closed Date':new Date(),'Case Notes':(String(epfReadCell_(found.row,'Case Notes')||'')+'\n'+Utilities.formatDate(new Date(),EPF_RECOVERY_TZ,'dd-MMM-yyyy')+' | Closed by '+admin.userId+': '+note).trim() });
    epfAppendRecord_(EPF_RECOVERY_ACTIVITY_SHEET,{ 'Activity ID':epfNewId_('RCA'),'Case ID':caseId,'Loan Account ID':epfReadCell_(found.row,'Loan Account ID'),'Application ID':epfReadCell_(found.row,'Application ID'),'Member ID':epfReadCell_(found.row,'Member ID'),'Event Date':new Date(),'Actor User ID':admin.userId,'Actor Role':'ADMIN','Activity Type':'CASE CLOSED','Details':note });
    return { success:true,message:'Recovery case closed and the reason was logged.' };
  } catch (error) { return { success:false,message:error.message || 'Recovery case could not be closed.' }; }
}
