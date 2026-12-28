/*
 * Permanent member account numbers and the member loan home.
 *
 * Every member has one share account (SPAN) and one loan account (PLAN), both
 * built from the member's 10-digit mobile number:
 *   SPAN-9876543210   PLAN-9876543210
 * The numbers are written to the Members tab once and never changed, even if
 * the member's mobile number changes later. Every loan the member takes
 * (regular loan, spells, rebond, additional loan, Festival Advance) sits
 * inside the same PLAN account. The older per-loan "LA-..." IDs remain in the
 * Loans tab as internal references so ledgers and history stay intact.
 */

const EPF_ACCOUNT_COLUMNS_ = ['SPAN Number', 'PLAN Number', 'FIXD Number', 'FLAN Number', 'Account Numbers Assigned On'];
// Every member has four accounts on the same number (decided 19-12-2026):
// SPAN share, PLAN loan (all regular loans), FIXD fixed deposit, FLAN
// Festival Loan. Active members: CS + mobile; closed members: CLM-0001 etc.
const EPF_ACCOUNT_KINDS_ = [['SPAN Number', 'span'], ['PLAN Number', 'plan'], ['FIXD Number', 'fixd'], ['FLAN Number', 'flan']];

function epfIsNotSocietyMember_(member) {
  return /not\s*a\s*member/i.test(String(epfReadCell_(member || {}, 'Membership Status') || ''));
}
// Closed members (decided 19-12-2026): their share and loan accounts stay,
// visible to administrators only, and they cannot sign in as members. A
// member counts as closed when the Member ID is a CLM number, or the
// Membership Status says closed / withdrawn / resigned / retired / deceased /
// inactive / ceased / terminated / expelled. (The status words are a guess
// at what the Members sheet uses; "Not a member" rows are not closed.)
const EPF_CLOSED_STATUS_RE_ = /closed|withdr[ae]wn|resign|retire|decease|death|died|inactive|ceased|terminat|expel|removed|left/i;
function epfClmKey_(value) {
  const m = String(value == null ? '' : value).trim().match(/^CLM\s*-?\s*(\d+)$/i);
  return m ? 'CLM' + ('0000' + Number(m[1])).slice(-Math.max(4, String(Number(m[1])).length)) : '';
}
function epfIsClosedMember_(member) {
  if (!member) return false;
  if (epfClmKey_(epfReadCell_(member, 'Member ID'))) return true;
  if (epfIsNotSocietyMember_(member)) return false;
  return EPF_CLOSED_STATUS_RE_.test(String(epfReadCell_(member, 'Membership Status') || ''));
}

const EPF_ACCOUNT_BULK_FLAG_ = 'EPF_ACCOUNT_NUMBERS_BULK_V2';

function epfAccountDigits_(member) {
  const clm = String(epfReadCell_(member || {}, 'Member ID') || '').trim().match(/^CLM\s*-?\s*(\d+)$/i);
  if (clm) return 'CLM' + clm[1];
  const fromId = epfMemberIdKey_(epfReadCell_(member || {}, 'Member ID'));
  if (fromId) return fromId;
  let mobile = String(epfMemberFieldValue_(member || {}, ['Mobile Number', 'Mobile', 'Phone Number']) || '').replace(/\D/g, '');
  if (mobile.length === 12 && mobile.slice(0, 2) === '91') mobile = mobile.slice(2);
  return mobile.length === 10 ? mobile : '';
}

function epfAccountNumbersFor_(digits) {
  return digits ? { span: 'SPAN-' + digits, plan: 'PLAN-' + digits, fixd: 'FIXD-' + digits, flan: 'FLAN-' + digits } : { span: '', plan: '', fixd: '', flan: '' };
}

// Assigns numbers to every member that has none, in one sheet write, and
// copies each member's PLAN number onto their rows in the Loans tab.
function epfAssignAccountNumbersBulk_() {
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, EPF_ACCOUNT_COLUMNS_);
  const sheet = table.sheet, headers = table.headers;
  const cols = EPF_ACCOUNT_KINDS_.map(function (k) { return epfColumn_(headers, k[0]); });
  const planCol = epfColumn_(headers, 'PLAN Number'), dateCol = epfColumn_(headers, 'Account Numbers Assigned On');
  const lastRow = sheet.getLastRow();
  const report = { assigned: 0, alreadyHad: 0, missingMobile: [], duplicates: [], notMembers: 0 };
  if (lastRow < 2) return report;
  const width = Math.max.apply(null, cols.concat([dateCol])) + 1;
  const range = sheet.getRange(2, 1, lastRow - 1, width);
  const values = range.getValues();
  const byRow = {};
  table.records.forEach(function (record) { byRow[record._rowNumber] = record; });
  const taken = {};
  values.forEach(function (row) { const plan = String(row[planCol] || '').trim(); if (plan) taken[plan.toUpperCase()] = true; });
  const memberPlans = {};
  const now = new Date();
  let changed = false;
  values.forEach(function (row, index) {
    const record = byRow[index + 2];
    if (!record) return;
    const memberId = String(epfReadCell_(record, 'Member ID') || '').trim();
    if (!memberId) return;
    if (epfIsNotSocietyMember_(record)) { report.notMembers++; return; }
    const existingPlan = String(row[planCol] || '').trim();
    const missing = cols.filter(function (c) { return !String(row[c] || '').trim(); });
    if (!missing.length) { report.alreadyHad++; memberPlans[memberId] = existingPlan; return; }
    const digits = epfAccountDigits_(record);
    if (!digits) { report.missingMobile.push(memberId); return; }
    const numbers = epfAccountNumbersFor_(digits);
    if (!existingPlan && taken[numbers.plan.toUpperCase()]) { report.duplicates.push(memberId); return; }
    EPF_ACCOUNT_KINDS_.forEach(function (k, i) { if (!String(row[cols[i]] || '').trim()) row[cols[i]] = numbers[k[1]]; });
    row[dateCol] = row[dateCol] || now;
    taken[String(row[planCol]).toUpperCase()] = true;
    memberPlans[memberId] = row[planCol];
    report.assigned++;
    changed = true;
  });
  if (changed) range.setValues(values);
  report.loanRowsLinked = epfLinkLoanRowsToPlan_(memberPlans);
  epfProps_().setProperty(EPF_ACCOUNT_BULK_FLAG_, new Date().toISOString());
  return report;
}

function epfLinkLoanRowsToPlan_(memberPlans) {
  const loans = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['PLAN Number']);
  const column = epfColumn_(loans.headers, 'PLAN Number');
  const lastRow = loans.sheet.getLastRow();
  if (lastRow < 2 || column < 0) return 0;
  const range = loans.sheet.getRange(2, column + 1, lastRow - 1, 1);
  const values = range.getValues();
  const keyed = {};
  Object.keys(memberPlans).forEach(function (id) { const key = epfMemberIdKey_(id) || id.toUpperCase(); keyed[key] = memberPlans[id]; });
  let linked = 0;
  loans.records.forEach(function (record) {
    const cell = values[record._rowNumber - 2];
    if (!cell || String(cell[0] || '').trim() || epfIsDepositLoan_(record)) return;
    const id = String(epfReadCell_(record, 'Member ID') || '').trim();
    const plan = keyed[epfMemberIdKey_(id) || id.toUpperCase()];
    if (plan) { cell[0] = plan; linked++; }
  });
  if (linked) range.setValues(values);
  return linked;
}

function epfEnsureAccountNumbersOnce_() {
  if (epfProps_().getProperty(EPF_ACCOUNT_BULK_FLAG_)) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    if (!epfProps_().getProperty(EPF_ACCOUNT_BULK_FLAG_)) epfAssignAccountNumbersBulk_();
  } finally { lock.releaseLock(); }
}

// Returns the member's permanent numbers, assigning them if this member has
// none yet (for example a member admitted after the bulk assignment).
function epfMemberAccountNumbers_(memberId) {
  epfEnsureAccountNumbersOnce_();
  const blank = { span: '', plan: '', fixd: '', flan: '' };
  const member = epfGetMemberRecord_(memberId);
  if (!member || epfIsNotSocietyMember_(member)) return blank;
  const current = {};
  EPF_ACCOUNT_KINDS_.forEach(function (k) { current[k[1]] = String(epfReadCell_(member, k[0]) || '').trim(); });
  if (current.span && current.plan && current.fixd && current.flan) return current;
  let numbers = epfAccountNumbersFor_(epfAccountDigits_(member));
  if (!numbers.plan) return Object.assign(blank, current);
  // A member whose Member ID was corrected keeps the numbers made from the old one.
  if (epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.some(function (m) { return m._rowNumber !== member._rowNumber && String(epfReadCell_(m, 'PLAN Number') || '').trim().toUpperCase() === numbers.plan.toUpperCase(); })) numbers = epfAccountNumbersFor_(epfAccountDigits_(member) + '-2');
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, EPF_ACCOUNT_COLUMNS_);
  const fresh = table.records.find(function (row) { return row._rowNumber === member._rowNumber; }) || member;
  const result = {}, updates = { 'Account Numbers Assigned On': epfReadCell_(fresh, 'Account Numbers Assigned On') || new Date() };
  EPF_ACCOUNT_KINDS_.forEach(function (k) { result[k[1]] = current[k[1]] || numbers[k[1]]; updates[k[0]] = result[k[1]]; });
  epfSetRecordFields_(table, fresh, updates);
  const memberPlans = {}; memberPlans[String(memberId)] = result.plan;
  epfLinkLoanRowsToPlan_(memberPlans);
  return result;
}

// Accepts a PLAN number or an internal LA-... ID and returns the member's
// open loans it refers to (all open loans for a PLAN number).
function epfOpenLoansForAccountRef_(memberId, ref) {
  const text = String(ref || '').trim();
  const loans = epfGetMemberLoans_(memberId);
  if (!text) return loans;
  if (/^PLAN-/i.test(text)) {
    const numbers = epfMemberAccountNumbers_(memberId);
    return epfLoanAccountIdMatches_(numbers.plan, text) ? loans : [];
  }
  return loans.filter(function (loan) { return epfLoanAccountIdMatches_(epfReadCell_(loan, 'Loan Account ID'), text); });
}

function epfAdminAssignAccountNumbers(token) {
  try {
    epfRequireAdmin_(token);
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const report = epfAssignAccountNumbersBulk_();
      return { success: true, report: report, message: report.assigned + ' member(s) received their SPAN, PLAN, FIXD and FLAN numbers. ' + report.alreadyHad + ' already had them. ' + report.loanRowsLinked + ' loan row(s) were linked to PLAN numbers.' };
    } finally { lock.releaseLock(); }
  } catch (error) { return { success: false, message: error.message || 'Account numbers could not be assigned.' }; }
}

/* ------------------------------------------------------------------------
 * Member loan home: one page with the PLAN account, dues, repayment record,
 * applications, consent, surety and the member's part in Society affairs.
 * ---------------------------------------------------------------------- */

function epfFriendlyApplicationStatus_(status) {
  const key = epfNormalize_(status);
  const map = {
    pendingconsent: ['Waiting for consent', 'Consent from you, your nominee and your surety is needed. Open the links sent by email, or use Track application.'],
    pendingthreepartyconsent: ['Waiting for consent', 'Consent from you, your nominee and your surety is needed. Open the links sent by email, or use Track application.'],
    pendingsocietyscrutiny: ['Under Society review', 'Nothing to do now. The Society is checking your application.'],
    incompletedetails: ['Details needed', 'The Society needs more details. Open Track application to see what is missing.'],
    verified: ['Verified', 'Your application is verified and waiting for sanction.'],
    processing: ['Being processed', 'Your application is being processed.'],
    sanctionedpendingprocessingfee: ['Sanctioned: pay processing fee', 'Pay the processing fee, then upload the payment receipt.'],
    processingfeereceived: ['Fee received', 'The processing fee is received. Disbursement is being arranged.'],
    disbursementinprogress: ['Disbursement in progress', 'The loan amount is being transferred to your bank account.']
  };
  const entry = map[key];
  return entry ? { label: entry[0], next: entry[1], needsAction: ['pendingconsent', 'pendingthreepartyconsent', 'incompletedetails', 'sanctionedpendingprocessingfee'].indexOf(key) >= 0 } : { label: String(status || 'Recorded'), next: '', needsAction: false };
}

function epfSafeCall_(fn, fallback) {
  try { return fn(); } catch (ignore) { return fallback; }
}

function epfMemberNameById_(memberId) {
  return epfSafeCall_(function () {
    const record = epfGetMemberRecord_(memberId);
    return String(epfMemberFieldValue_(record || {}, ['Full Name', 'Member Name', 'Name']) || '').trim();
  }, '');
}

// Repayment record from verified portal payments that name EMI months. An
// EMI counts as on time when it was paid by the loan's due day of its month
// (the 5th, or the day the member chose).
function epfMemberRepaymentRecord_(memberId, loans, dueByLoan) {
  const allocations = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records; }, []);
  const intimations = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records; }, []);
  const verified = {};
  intimations.forEach(function (row) {
    if (!epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId)) return;
    if (epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'verified') return;
    verified[String(epfReadCell_(row, 'Intimation ID') || '').trim()] = epfParseLoanDate_(epfReadCell_(row, 'Payment Date'));
  });
  const since = new Date(); since.setFullYear(since.getFullYear() - 1);
  const dayOf = {};
  (loans || []).forEach(function (loan) { dayOf[String(epfReadCell_(loan, 'Loan Account ID') || '').trim()] = epfEmiDay_(loan); });
  let onTime = 0, late = 0;
  allocations.forEach(function (row) {
    const paidOn = verified[String(epfReadCell_(row, 'Intimation ID') || '').trim()];
    if (!paidOn || paidOn.getTime() < since.getTime()) return;
    // The sheet may hold a JSON list, "2026-10, 2026-11", a single month, or a
    // month the sheet turned into a date; all are read as yyyy-MM keys.
    const asKey = function (value) {
      return value instanceof Date && !isNaN(value.getTime())
        ? Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM') : value;
    };
    const months = epfSafeCall_(function () {
      return epfLoanEmiMonthKeys_({ 'EMI Months': asKey(epfReadCell_(row, 'EMI Months')), emiMonth: asKey(epfReadCell_(row, 'EMI Month')) });
    }, []);
    (Array.isArray(months) ? months : []).forEach(function (key) {
      const match = String(key).match(/^(\d{4})-(\d{2})$/);
      if (!match) return;
      const limit = new Date(Number(match[1]), Number(match[2]) - 1, dayOf[String(epfReadCell_(row, 'Loan Account ID') || '').trim()] || EPF_EMI_DAY_USUAL_);
      if (paidOn.getTime() <= limit.getTime()) onTime++; else late++;
    });
  });
  let overdueMonths = 0, overdueAmount = 0;
  Object.keys(dueByLoan).forEach(function (id) {
    const due = dueByLoan[id];
    if (!due) return;
    const today = epfParseLoanDate_(new Date());
    // Overdue = total EMI due less total paid (LoanOverdue.js); pending penalty still by month.
    (Array.isArray(due.overdueMonths) ? due.overdueMonths : []).forEach(function (item) {
      const date = epfParseLoanDate_(item.dueDate);
      if (date && date.getTime() < today.getTime()) { overdueMonths++; overdueAmount += Number(item.unpaidAmount) || 0; }
    });
    (Array.isArray(due.emiPenaltyMonths) ? due.emiPenaltyMonths : []).forEach(function (item) {
      const date = epfParseLoanDate_(item.dueDate);
      if (date && date.getTime() < today.getTime()) overdueAmount += Number(item.pendingPenalty) || 0;
    });
  });
  const counted = onTime + late;
  let rating = 'none', headline = 'No repayment history in the portal yet';
  if (!loans.length && !counted) { rating = 'clear'; headline = 'No loan running'; }
  else if (overdueMonths >= 3) { rating = 'overdue'; headline = overdueMonths + ' EMIs are overdue'; }
  else if (overdueMonths > 0) { rating = 'attention'; headline = overdueMonths === 1 ? 'One EMI is overdue' : overdueMonths + ' EMIs are overdue'; }
  else if (counted && late === 0) { rating = 'excellent'; headline = 'Every EMI on time'; }
  else if (counted && onTime / counted >= 0.8) { rating = 'good'; headline = 'Mostly on time'; }
  else if (counted) { rating = 'fair'; headline = 'Some EMIs were paid late'; }
  else if (loans.length) { rating = 'current'; headline = 'Nothing overdue'; }
  return { rating: rating, headline: headline, onTime: onTime, late: late, overdueMonths: overdueMonths, overdueAmount: Math.round(overdueAmount * 100) / 100 };
}

function epfMemberSocietyContribution_(memberId, member) {
  const shares = epfSafeCall_(function () { return epfShareBalance_(memberId); }, { shares: 0, credit: 0 });
  const admitted = epfParseLoanDate_(epfMemberFieldValue_(member || {}, ['Society Admission Date', 'Membership Date', 'Date of Admission', 'Member Since', 'Society Joining Date', 'Date of Society Admission', 'Date of Joining the Society']));
  const years = admitted ? Math.max(0, Math.floor((Date.now() - admitted.getTime()) / (365.25 * 86400000))) : null;
  const referrals = epfSafeCall_(function () {
    return epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Referral Member ID') || epfReadCell_(row, 'Referrer Member ID'), memberId);
    });
  }, []);
  const joinedReferrals = referrals.filter(function (row) { return /accept|approv|admit|complete|active/i.test(String(epfReadCell_(row, 'Application Status') || epfReadCell_(row, 'Status') || '')); }).length;
  const meetings = epfSafeCall_(function () {
    if (typeof EPF_GOV_FINANCE_SHEETS_ === 'undefined') return 0;
    return epfReadTable_(EPF_GOV_FINANCE_SHEETS_.ATTENDANCE, false).records.filter(function (row) {
      return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && /present|attend/i.test(String(epfReadCell_(row, 'Attendance Status') || ''));
    }).length;
  }, 0);
  const surety = epfSafeCall_(function () { return epfGetSuretySummary_(memberId); }, { count: 0, limit: 4, guaranteedLoans: [] });
  return {
    shares: shares.shares || 0, shareValue: shares.credit || 0, years: years,
    admittedOn: admitted ? epfToClientValue_(admitted) : '',
    referrals: referrals.length, referralsJoined: joinedReferrals,
    meetingsAttended: meetings, suretyCount: surety.count || 0, suretyLimit: surety.limit || 4,
    suretyLoans: (Array.isArray(surety.guaranteedLoans) ? surety.guaranteedLoans : []).map(function (loan) {
      return { borrower: epfMemberNameById_(loan.borrowerMemberId) || 'A Society member', loanType: String(loan.loanType || 'Loan'), outstanding: Number(loan.outstanding) || 0, status: String(loan.status || '') };
    })
  };
}

function epfMemberAppreciation_(record, contribution, loans) {
  const notes = [];
  if (record.rating === 'excellent') notes.push({ tone: 'praise', title: 'Thank you for repaying on time', text: 'Every EMI recorded in the last 12 months was paid by its due date. Regular repayment keeps loans available for all members.' });
  if (record.rating === 'good') notes.push({ tone: 'praise', title: 'Good repayment record', text: 'Most EMIs were paid on time. Paying by the due date avoids the ₹100-a-day late charge.' });
  if (contribution.years != null && contribution.years >= 5) notes.push({ tone: 'praise', title: contribution.years + ' years with the Society', text: 'Thank you for being a long-standing member since ' + contribution.admittedOn + '.' });
  if (contribution.suretyCount > 0) notes.push({ tone: 'praise', title: 'You support fellow members', text: 'You stand surety for ' + contribution.suretyCount + (contribution.suretyCount === 1 ? ' member.' : ' members.') + ' Your trust helps colleagues get loans.' });
  if (contribution.referralsJoined > 0) notes.push({ tone: 'praise', title: 'You helped the Society grow', text: contribution.referralsJoined + (contribution.referralsJoined === 1 ? ' colleague you referred has' : ' colleagues you referred have') + ' joined the Society.' });
  if (contribution.meetingsAttended > 0) notes.push({ tone: 'praise', title: 'Active in Society meetings', text: 'You attended ' + contribution.meetingsAttended + (contribution.meetingsAttended === 1 ? ' meeting.' : ' meetings.') + ' Your voice shapes Society decisions.' });
  if (record.rating === 'attention' || record.rating === 'overdue') notes.unshift({ tone: 'care', title: record.headline, text: 'Please pay ₹' + Math.round(record.overdueAmount).toLocaleString('en-IN') + ' as soon as you can, then upload the receipt. If you are facing difficulty, contact the Society office; a penalty waiver can be requested.' });
  const ways = [];
  ways.push({ action: 'upload-payment', title: 'Add to your shares', text: 'Buy shares in groups of 5 (₹525). Shares build your loan eligibility and earn dividend.' });
  ways.push({ action: 'referral', title: 'Refer a colleague', text: 'Bring an EPFO colleague into the Society.' });
  if (contribution.suretyCount < contribution.suretyLimit && record.rating !== 'overdue') ways.push({ action: '', title: 'Stand surety for a member', text: 'You can support up to ' + contribution.suretyLimit + ' loans as surety. You have ' + (contribution.suretyLimit - contribution.suretyCount) + ' place(s) left.' });
  ways.push({ action: 'member-meetings', title: 'Attend the next meeting', text: 'See Society meetings, rules and the AGM schedule.' });
  ways.push({ action: 'nominee', title: 'Keep your nominee up to date', text: 'Check that your nominee details are correct.' });
  return { notes: notes, ways: ways };
}

function epfGetMemberLoanHub(token) {
  try {
    const memberId = epfRequireMember_(token).memberId;
    const member = epfGetMemberRecord_(memberId) || {};
    const numbers = epfMemberAccountNumbers_(memberId);
    const loans = epfGetMemberLoans_(memberId);
    const dueByLoan = {};
    // Payments subject to the bank check (ProvisionalPayments.js).
    const provisional = epfSafeCall_(function () { return epfPvView_(memberId); }, null) || { items: [], waiting: [], removed: [], loans: {}, shares: null };
    const today = epfParseLoanDate_(new Date());
    const lines = loans.map(function (loan) {
      const id = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
      const due = epfSafeCall_(function () { return epfLoanDueSnapshot_(memberId, loan, new Date()); }, null);
      // Bulk repayment loan (BulkRepayment.js): no monthly EMI, nothing overdue.
      const bulk = typeof epfLoanIsBulk_ === 'function' && epfLoanIsBulk_(loan);
      const quote = bulk ? epfSafeCall_(function () { return epfBulkRepaymentQuote_(memberId, loan, new Date()); }, null) : null;
      dueByLoan[id] = bulk ? null : due;
      const months = due && Array.isArray(due.emiPenaltyMonths) ? due.emiPenaltyMonths : [];
      // Overdue = total EMI due less total paid (LoanOverdue.js); pending penalty still by month.
      const waiting = provisional.loans[id] || null;
      const cover = epfPvCoverMonths_((due && Array.isArray(due.overdueMonths) ? due.overdueMonths : []).filter(function (item) { const d = epfParseLoanDate_(item.dueDate); return d && d.getTime() < today.getTime(); }), waiting ? waiting.amount : 0, 'unpaidAmount');
      const overdue = cover.months;
      // The repayment record and its notes ask for the same amount.
      if (waiting && dueByLoan[id]) dueByLoan[id] = Object.assign({}, due, { overdueMonths: overdue });
      const penaltyDue = months.filter(function (item) { const d = epfParseLoanDate_(item.dueDate); return d && d.getTime() < today.getTime(); }).reduce(function (s, item) { return s + (Number(item.pendingPenalty) || 0); }, 0);
      const next = epfPvCoverMonths_(months.filter(function (item) { const d = epfParseLoanDate_(item.dueDate); return d && d.getTime() >= today.getTime(); }), cover.left, 'unpaidAmount').months[0] || null;
      return {
        ref: id,
        loanType: String(epfReadCell_(loan, 'Loan Type') || 'Loan'),
        festival: epfIsFestivalLoan_(loan),
        sanctioned: Number(epfReadCell_(loan, 'Loan Amount Sanctioned')) || Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || 0,
        principal: due ? due.principal : (Number(epfReadCell_(loan, 'Outstanding Principal')) || 0),
        interest: due ? due.interest : 0,
        penalty: due ? due.penalty : 0,
        payoff: quote ? quote.payoff : (due ? due.totalDue : epfLoanOutstandingAmount_(loan)),
        repayBy: epfEzDepositTerms_(loan), bulk: bulk, quote: quote, provisional: waiting,
        emi: Number(epfReadCell_(loan, 'EMI Amount')) || (due ? due.emi : 0) || 0,
        disbursedOn: epfToClientValue_(epfReadCell_(loan, 'Disbursement Date')),
        overdueCount: bulk ? 0 : overdue.length,
        overdueAmount: Math.round((overdue.reduce(function (sum, item) { return sum + (Number(item.unpaidAmount) || 0); }, 0) + (overdue.length ? penaltyDue : 0)) * 100) / 100,
        nextDue: next && !bulk ? { month: next.month, date: next.dueDate, amount: next.unpaidAmount } : null,
        lastPaid: due && due.lastEmiPaidDate ? { date: due.lastEmiPaidDate, amount: due.lastEmiPaidAmount } : null
      };
    });
    const summary = epfSafeCall_(function () { return epfMemberBalanceSummary_(memberId); }, null);
    const opening = summary && summary.loans && summary.loans.tallyOpeningPrincipal > 0 && !loans.length ? { amount: summary.loans.tallyOpeningPrincipal, asOf: summary.loans.tallyOpeningAsOfDate } : null;

    const applications = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records; }, []);
    const consentRows = epfSafeCall_(function () { return epfReadTable_(APP_CONFIG.SHEETS.LOAN_CONSENTS, false).records; }, []);
    const consentFor = function (app) {
      return epfSafeCall_(function () { return epfLoanEmailConsentState_(epfReadCell_(app, 'Application ID'), epfReadCell_(app, 'Member ID'), consentRows); }, null);
    };
    const pendingFees = {};
    epfSafeCall_(function () {
      const pendingIds = {};
      epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (row) {
        if (epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && epfNormalize_(epfReadCell_(row, 'Verification Status')) === 'pending') pendingIds[String(epfReadCell_(row, 'Intimation ID')).trim()] = true;
      });
      epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.forEach(function (row) {
        if (pendingIds[String(epfReadCell_(row, 'Intimation ID')).trim()] && epfNormalize_(epfReadCell_(row, 'Payment Category')) === 'loanprocessingfee') pendingFees[String(epfReadCell_(row, 'Loan Application ID')).trim()] = String(epfReadCell_(row, 'Intimation ID')).trim();
      });
    }, null);
    const mine = applications.filter(function (app) {
      return epfMemberIdMatches_(epfReadCell_(app, 'Member ID'), memberId) && epfIsActiveLoanApplicationStatus_(epfReadCell_(app, 'Application Status'));
    }).map(function (app) {
      const flag = epfSafeCall_(function () { return epfFlagLoanApplication_(app, epfFlagAudit_()); }, '');
      const status = epfFriendlyApplicationStatus_(epfReadCell_(app, 'Application Status'));
      const feePi = pendingFees[String(epfReadCell_(app, 'Application ID') || '').trim()];
      if (feePi && epfNormalize_(epfReadCell_(app, 'Application Status')) === 'sanctionedpendingprocessingfee') {
        status.label = 'Fee payment being checked'; status.next = 'Your processing-fee payment ' + feePi + ' is with the Society for verification.'; status.needsAction = false;
      }
      const consent = /consent/i.test(String(epfReadCell_(app, 'Application Status'))) ? consentFor(app) : null;
      const suretyId = String(epfReadCell_(app, 'Surety Member ID') || '').trim();
      return {
        applicationId: String(epfReadCell_(app, 'Application ID') || ''),
        loanType: String(epfReadCell_(app, 'Loan Type') || 'Loan'),
        amount: Number(epfReadCell_(app, 'Sanctioned Amount')) || Number(epfReadCell_(app, 'Requested Loan Amount')) || 0,
        flag: flag, status: status.label, next: status.next, needsAction: status.needsAction,
        feeDue: !feePi && epfNormalize_(epfReadCell_(app, 'Application Status')) === 'sanctionedpendingprocessingfee' ? (Number(epfReadCell_(app, 'Processing Fee Due')) || 0) : 0,
        consent: consent ? { member: consent.member.status, nominee: consent.nominee.status, surety: consent.surety.status } : null,
        surety: suretyId ? (epfMemberNameById_(suretyId) || 'Recorded') : ''
      };
    });
    const asSurety = applications.filter(function (app) {
      return epfMemberIdMatches_(epfReadCell_(app, 'Surety Member ID'), memberId) && /consent/i.test(String(epfReadCell_(app, 'Application Status') || ''));
    }).map(function (app) {
      const consent = consentFor(app);
      return { borrower: epfMemberNameById_(epfReadCell_(app, 'Member ID')) || 'A Society member', loanType: String(epfReadCell_(app, 'Loan Type') || 'Loan'), amount: Number(epfReadCell_(app, 'Requested Loan Amount')) || 0, consent: consent ? consent.surety.status : 'PENDING' };
    }).filter(function (row) { return row.consent !== 'CONFIRMED'; });

    const record = epfMemberRepaymentRecord_(memberId, loans, dueByLoan);
    const contribution = epfMemberSocietyContribution_(memberId, member);
    const appreciation = epfMemberAppreciation_(record, contribution, loans);
    const totals = lines.reduce(function (sum, line) {
      sum.principal += line.principal || 0; sum.payoff += line.payoff || 0; sum.emi += line.festival ? 0 : (line.emi || 0);
      sum.overdue += line.overdueAmount || 0; return sum;
    }, { principal: 0, payoff: 0, emi: 0, overdue: 0 });
    return {
      success: true,
      name: String(epfMemberFieldValue_(member, ['Full Name', 'Member Name', 'Name']) || ''),
      span: numbers.span, plan: numbers.plan, fixd: numbers.fixd, flan: numbers.flan,
      loans: lines, opening: opening, totals: totals,
      applications: mine, suretyRequests: asSurety,
      record: record, contribution: contribution,
      notes: appreciation.notes, ways: appreciation.ways
    };
  } catch (error) {
    return { success: false, message: error && error.message || 'Your accounts could not be loaded.' };
  }
}
