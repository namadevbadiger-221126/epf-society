/* Society governance finance: attendance-linked dividends, meeting fees and expenses. */
const EPF_GOV_FINANCE_SHEETS_ = {
  ATTENDANCE: 'Governance Attendance',
  DIVIDENDS: 'Dividend Distribution',
  SITTING_FEES: 'Sitting Fee Register',
  EXPENSES: 'Governance Expense Register'
};

function epfGovFinanceEnsureSheets_() {
  epfMeetingEnsureSheet_(EPF_GOV_FINANCE_SHEETS_.ATTENDANCE, ['Attendance ID','Meeting ID','Meeting Type','Meeting Date','Member ID','Member Name','Attendance Status','Recorded By','Recorded At']);
  epfMeetingEnsureSheet_(EPF_GOV_FINANCE_SHEETS_.DIVIDENDS, ['Dividend ID','Financial Year','AGM Meeting ID','Member ID','Member Name','Eligible Shares','Rate Per Share','Dividend Amount','Distributable Profit Approved','Approval Reference','Payment Status','Payment Voucher','Payment Date','Recorded By','Recorded At']);
  epfMeetingEnsureSheet_(EPF_GOV_FINANCE_SHEETS_.SITTING_FEES, ['Fee ID','Meeting ID','Meeting Type','Meeting Date','Member ID','Member Name','Approved Rate','Amount Paid','Approval Reference','Payment Reference','Payment Voucher','Payment Date','Recorded By','Recorded At']);
  epfMeetingEnsureSheet_(EPF_GOV_FINANCE_SHEETS_.EXPENSES, ['Expense ID','Date','Category','Payee','Particulars','Amount','Approval Reference','Invoice / Receipt Reference','Payment Reference','Payment Voucher','Recorded By','Recorded At']);
}

function epfGovFinanceActiveMember_(memberId) {
  const record = epfGetMemberRecord_(memberId);
  if (!record || epfNormalize_(epfReadCell_(record, 'Membership Status')) !== 'active') throw new Error('Member ID ' + memberId + ' is not an active member in Members.');
  return record;
}

function epfGovFinanceIds_(value) {
  return Array.from(new Set(String(value || '').split(/[\s,;]+/).map(function (id) { return id.trim().toUpperCase(); }).filter(Boolean)));
}

function epfGetGovernanceFinance(token) {
  try {
    epfRequireAdmin_(token);
    epfMeetingEnsureSheets_();
    epfGovFinanceEnsureSheets_();
    const meetings = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).map(epfMeetingFormat_);
    const readRecent = function (sheet, limit) {
      return epfMeetingSheetRows_(sheet).slice(-limit).reverse().map(function (row) {
        const out = {};
        Object.keys(row).forEach(function (key) { if (key.charAt(0) !== '_') out[key] = row[key] instanceof Date ? epfMeetingDateText_(row[key], 'yyyy-MM-dd') : row[key]; });
        return out;
      });
    };
    return { success:true, meetings:meetings, attendance:readRecent(EPF_GOV_FINANCE_SHEETS_.ATTENDANCE, 50), dividends:readRecent(EPF_GOV_FINANCE_SHEETS_.DIVIDENDS, 50), sittingFees:readRecent(EPF_GOV_FINANCE_SHEETS_.SITTING_FEES, 50), expenses:readRecent(EPF_GOV_FINANCE_SHEETS_.EXPENSES, 50) };
  } catch (error) { return { success:false, message:error.message || 'Governance finance records could not be loaded.' }; }
}

function epfRecordGovernanceAttendance(token, data) {
  const admin = epfRequireAdmin_(token); epfGovFinanceEnsureSheets_();
  const input = data || {}, meetingId = epfRequired_(input.meetingId, 'Meeting');
  const meeting = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).find(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === meetingId; });
  if (!meeting) throw new Error('Select a saved Society meeting.');
  const ids = epfGovFinanceIds_(input.memberIds);
  if (!ids.length) throw new Error('Enter at least one Member ID recorded as present.');
  const table = epfReadTable_(EPF_GOV_FINANCE_SHEETS_.ATTENDANCE, true);
  const already = table.records.map(function (r) { return String(epfReadCell_(r, 'Meeting ID')) + '|' + String(epfReadCell_(r, 'Member ID')).toUpperCase(); });
  let saved = 0;
  ids.forEach(function (id) {
    if (already.indexOf(meetingId + '|' + id) >= 0) return;
    const member = epfGovFinanceActiveMember_(id);
    epfAppendRecord_(EPF_GOV_FINANCE_SHEETS_.ATTENDANCE, { 'Attendance ID':epfNewId_('ATT'), 'Meeting ID':meetingId, 'Meeting Type':epfReadCell_(meeting, 'Meeting Type'), 'Meeting Date':epfReadCell_(meeting, 'Meeting Date'), 'Member ID':id, 'Member Name':epfReadCell_(member, 'Full Name'), 'Attendance Status':'PRESENT', 'Recorded By':admin.userId, 'Recorded At':new Date() });
    saved++;
  });
  return { success:true, message:saved + ' attendance record(s) saved. Existing records were left unchanged.' };
}

function epfGovFinancePaidEntry_(admin, category, particulars, amount, payee, date, paymentReference, approvalReference) {
  const result = epfAddAccountingEntry_(admin, 'admin-other-payments', {
    accountHead:category, amount:amount, transactionDate:date || new Date(), memberId:'',
    particulars:particulars + (payee ? ' — ' + payee : ''), paymentMode:'Bank', reference:paymentReference || '',
    remarks:'Governance finance entry; approval: ' + (approvalReference || '')
  });
  if (!result || !result.success) throw new Error(result && result.message || 'Accounting payment could not be recorded.');
  return result.recordId;
}

function epfRecordSittingFeeBatch(token, data) {
  const admin = epfRequireAdmin_(token); epfGovFinanceEnsureSheets_();
  const input = data || {}, meetingId = epfRequired_(input.meetingId, 'Meeting');
  const meeting = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).find(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === meetingId; });
  if (!meeting) throw new Error('Select a saved Board or Loan Sanction Committee meeting.');
  const type = String(epfReadCell_(meeting, 'Meeting Type') || '');
  if (!/board.*meeting|loan sanction committee/i.test(type)) throw new Error('Sitting fees can be linked only to a Board of Directors Meeting or Loan Sanction Committee Meeting.');
  const authority = epfRequired_(input.approvalReference, 'Bye-law clause / approved resolution reference');
  const rate = Number(input.ratePerMember);
  if (!isFinite(rate) || rate <= 0) throw new Error('Enter the approved fee per attendee.');
  const ids = epfGovFinanceIds_(input.memberIds);
  if (!ids.length) throw new Error('Enter Member IDs of attendees.');
  const paymentReference = epfRequired_(input.paymentReference, 'Bank payment reference');
  const paymentDate = input.paymentDate ? new Date(input.paymentDate) : null;
  if (!paymentDate || isNaN(paymentDate.getTime())) throw new Error('Enter the actual sitting-fee payment date.');
  const attendance = epfMeetingSheetRows_(EPF_GOV_FINANCE_SHEETS_.ATTENDANCE);
  const date = epfReadCell_(meeting, 'Meeting Date'), dateObj = date instanceof Date ? date : new Date(date);
  const register = epfReadTable_(EPF_GOV_FINANCE_SHEETS_.SITTING_FEES, true);
  const paidKeys = register.records.map(function (row) { return meetingId + '|' + String(epfReadCell_(row, 'Member ID')).toUpperCase(); });
  let count = 0, skipped = 0;
  ids.forEach(function (id) {
    if (!attendance.some(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === meetingId && String(epfReadCell_(row, 'Member ID')).toUpperCase() === id && epfMeetingStatus_(row, 'Attendance Status') === 'PRESENT'; })) throw new Error(id + ' has no PRESENT attendance record for this meeting.');
    if (paidKeys.indexOf(meetingId + '|' + id) >= 0) { skipped++; return; }
    const member = epfGovFinanceActiveMember_(id), amount = Math.round(rate * 100) / 100;
    const voucher = epfGovFinancePaidEntry_(admin, 'Board / Committee Sitting Fees', type + ' sitting fee for ' + meetingId, amount, epfReadCell_(member, 'Full Name') + ' (' + id + ')', paymentDate, paymentReference, authority);
    epfAppendRecord_(EPF_GOV_FINANCE_SHEETS_.SITTING_FEES, { 'Fee ID':epfNewId_('FEE'), 'Meeting ID':meetingId, 'Meeting Type':type, 'Meeting Date':dateObj, 'Member ID':id, 'Member Name':epfReadCell_(member, 'Full Name'), 'Approved Rate':rate, 'Amount Paid':amount, 'Approval Reference':authority, 'Payment Reference':paymentReference, 'Payment Voucher':voucher, 'Payment Date':paymentDate, 'Recorded By':admin.userId, 'Recorded At':new Date() });
    count++;
  });
  return { success:true, message:count + ' sitting-fee payment(s) journaled.' + (skipped ? ' ' + skipped + ' existing payment(s) were skipped.' : '') };
}

function epfRecordGovernanceExpense(token, data) {
  const admin = epfRequireAdmin_(token); epfGovFinanceEnsureSheets_();
  const input = data || {}, allowed = ['Meeting Expenses','Statutory Audit Fees','Miscellaneous Expenditure','Professional Tax','Income Tax','Other Approved Society Expense'];
  const category = epfRequired_(input.category, 'Expense category');
  if (allowed.indexOf(category) < 0) throw new Error('Choose an approved expense category.');
  const amount = Number(input.amount);
  if (!isFinite(amount) || amount <= 0) throw new Error('Enter an amount greater than zero.');
  const approval = epfRequired_(input.approvalReference, 'Approval / statutory reference');
  const date = input.date ? new Date(input.date) : new Date();
  if (isNaN(date.getTime())) throw new Error('Enter a valid payment date.');
  const particulars = epfRequired_(input.particulars, 'Particulars'), payee = epfRequired_(input.payee, 'Payee');
  const invoiceRef = epfLimit_(input.invoiceReference, 160, 'Invoice / receipt reference');
  const paymentReference = epfRequired_(input.paymentReference, 'Bank payment reference');
  const voucher = epfGovFinancePaidEntry_(admin, category, particulars + (invoiceRef ? ' · Invoice/receipt ' + invoiceRef : ''), amount, payee, date, paymentReference, approval);
  epfAppendRecord_(EPF_GOV_FINANCE_SHEETS_.EXPENSES, { 'Expense ID':epfNewId_('EXP'), 'Date':date, 'Category':category, 'Payee':payee, 'Particulars':particulars, 'Amount':amount, 'Approval Reference':approval, 'Invoice / Receipt Reference':invoiceRef, 'Payment Reference':paymentReference, 'Payment Voucher':voucher, 'Recorded By':admin.userId, 'Recorded At':new Date() });
  return { success:true, message:'Expense recorded in Payments, Journal and Governance Expense Register.', recordId:voucher };
}

function epfCreateDividendDistribution(token, data) {
  const admin = epfRequireAdmin_(token); epfGovFinanceEnsureSheets_();
  const input = data || {}, meetingId = epfRequired_(input.agmMeetingId, 'AGM meeting');
  const meeting = epfMeetingSheetRows_(EPF_MEETING_SHEETS_.MEETINGS).find(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === meetingId; });
  if (!meeting || !/annual general body meeting.*agm/i.test(String(epfReadCell_(meeting, 'Meeting Type') || ''))) throw new Error('Select a saved Annual General Body Meeting (AGM).');
  const year = epfRequired_(input.financialYear, 'Financial year'), approval = epfRequired_(input.approvalReference, 'AGM dividend resolution reference');
  const perShare = Number(input.ratePerShare), distributable = Number(input.distributableProfit);
  if (!isFinite(perShare) || perShare <= 0) throw new Error('Enter the AGM-approved dividend amount per share.');
  if (!isFinite(distributable) || distributable <= 0) throw new Error('Enter the approved distributable dividend ceiling.');
  const prior = epfMeetingSheetRows_(EPF_GOV_FINANCE_SHEETS_.DIVIDENDS);
  if (prior.some(function (row) { return String(epfReadCell_(row, 'Financial Year')) === year; })) throw new Error('A dividend distribution is already registered for ' + year + '. Use the Society’s approved correction/reversal process before creating another.');
  const attendees = epfMeetingSheetRows_(EPF_GOV_FINANCE_SHEETS_.ATTENDANCE).filter(function (row) { return String(epfReadCell_(row, 'Meeting ID')) === meetingId && epfMeetingStatus_(row, 'Attendance Status') === 'PRESENT'; });
  const attendedIds = Array.from(new Set(attendees.map(function (row) { return String(epfReadCell_(row, 'Member ID')).trim(); }).filter(Boolean)));
  const memberTable = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true);
  const attendedOnly = String(input.attendanceRequired || '').toLowerCase() === 'true';
  const eligible = memberTable.records.filter(function (member) {
    return epfNormalize_(epfReadCell_(member, 'Membership Status')) === 'active' && (!attendedOnly || attendedIds.indexOf(String(epfReadCell_(member, 'Member ID')).trim()) >= 0);
  });
  const schedule = eligible.map(function (member) {
    const id = String(epfReadCell_(member, 'Member ID')).trim(), balance = epfShareBalance_(id);
    return { member:member, id:id, shares:balance.shares, amount:Math.round(balance.shares * perShare * 100) / 100 };
  }).filter(function (item) { return item.shares > 0 && item.amount > 0; });
  const total = schedule.reduce(function (sum, item) { return sum + item.amount; }, 0);
  if (!schedule.length) throw new Error('No active members with eligible share balances match the selected AGM attendance rule.');
  if (total > distributable) throw new Error('Calculated distribution ₹' + total.toFixed(2) + ' exceeds the approved distributable amount ₹' + distributable.toFixed(2) + '. Reduce the approved rate or verify share data.');
  const existing = epfReadTable_(EPF_GOV_FINANCE_SHEETS_.DIVIDENDS, true).records;
  const duplicateAttendee = schedule.some(function (item) { return existing.some(function (row) { return String(epfReadCell_(row, 'Financial Year')) === year && String(epfReadCell_(row, 'Member ID')) === item.id; }); });
  if (duplicateAttendee) throw new Error('Some member/year dividend rows already exist. Reconcile the Dividend Distribution tab before retrying.');
  schedule.forEach(function (item) {
    epfAppendRecord_(EPF_GOV_FINANCE_SHEETS_.DIVIDENDS, { 'Dividend ID':epfNewId_('DIV'), 'Financial Year':year, 'AGM Meeting ID':meetingId, 'Member ID':item.id, 'Member Name':epfReadCell_(item.member, 'Full Name'), 'Eligible Shares':item.shares, 'Rate Per Share':perShare, 'Dividend Amount':item.amount, 'Distributable Profit Approved':distributable, 'Approval Reference':approval, 'Payment Status':'APPROVED FOR PAYMENT', 'Payment Voucher':'', 'Payment Date':'', 'Recorded By':admin.userId, 'Recorded At':new Date() });
  });
  return { success:true, message:'Prepared dividend schedule for ' + schedule.length + ' member(s), total ₹' + total.toFixed(2) + '. Records are APPROVED FOR PAYMENT; actual payments must be entered through Other Payments and reconciled to these rows.', count:schedule.length, total:total };
}

function epfPayDividendDistribution(token, data) {
  const admin = epfRequireAdmin_(token); epfGovFinanceEnsureSheets_();
  const input = data || {}, year = epfRequired_(input.financialYear, 'Financial year'), paymentReference = epfRequired_(input.paymentReference, 'Bank payment batch / reference');
  const date = input.paymentDate ? new Date(input.paymentDate) : new Date();
  if (isNaN(date.getTime())) throw new Error('Enter a valid payment date.');
  const table = epfReadTable_(EPF_GOV_FINANCE_SHEETS_.DIVIDENDS, true);
  const pending = table.records.filter(function (row) { return String(epfReadCell_(row, 'Financial Year')) === year && epfMeetingStatus_(row, 'Payment Status') === 'APPROVED FOR PAYMENT'; });
  if (!pending.length) throw new Error('No approved, unpaid dividend rows were found for ' + year + '.');
  let paid = 0, failures = [];
  pending.forEach(function (row) {
    try {
      const amount = Number(epfReadCell_(row, 'Dividend Amount')) || 0;
      if (!(amount > 0)) throw new Error('Invalid dividend amount.');
      const voucher = epfGovFinancePaidEntry_(admin, 'Dividend Distribution', 'Dividend ' + year + ' · AGM ' + epfReadCell_(row, 'AGM Meeting ID'), amount, epfReadCell_(row, 'Member Name') + ' (' + epfReadCell_(row, 'Member ID') + ')', date, paymentReference, epfReadCell_(row, 'Approval Reference'));
      epfSetRecordFields_(table, row, { 'Payment Status':'PAID', 'Payment Voucher':voucher, 'Payment Date':date });
      paid++;
    } catch (error) { failures.push(String(epfReadCell_(row, 'Member ID')) + ': ' + (error.message || error)); }
  });
  return { success:paid > 0, message:paid + ' dividend payment(s) journaled.' + (failures.length ? ' Unprocessed rows: ' + failures.join('; ') : '') + (paid ? ' Payment batch reference: ' + paymentReference + '.' : '') };
}
