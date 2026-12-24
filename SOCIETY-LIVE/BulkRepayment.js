/*
 * Bulk repayment (owner, 21-12-2026): some members repay their loan in lump
 * sums when they can, not as a monthly EMI. For such a loan the administrator
 * sets "Repayment Pattern" = BULK on its Loans row (Member Records → Bulk
 * repayment loans). Then:
 *   - the member (My Permanent Accounts, Upload a Payment) and the office (Cash &
 *     Bank, Payment Verification) choose the payment date and the portal
 *     works out the interest up to that date: legacy interest balance from
 *     Tally first (its own line), then interest from the last interest date
 *     to the payment date (daily simple interest on the principal at the
 *     loan's rate), and the rest of the payment reduces the principal;
 *   - no EMI months are asked for, no EMI is shown as overdue, no monthly
 *     EMI reminder is sent and no late EMI penalty is worked out.
 * The figures come from epfLoanPaymentAllocation_ (the routine that posts a
 * verified loan payment) in preview mode, so the quote and the posting agree.
 */

const EPF_BULK_COLUMNS_ = ['Repayment Pattern', 'Repayment Pattern Set By', 'Repayment Pattern Set At', 'Repayment Pattern Reason'];

function epfLoanIsBulk_(loan) {
  if (!loan) return false;
  // A loan against deposit has no EMI either: one payment by its last day (EasyLoanDeposit.js).
  return (epfIsDepositLoan_(loan) || /^bulk/i.test(String(epfReadCell_(loan, 'Repayment Pattern') || '').trim())) && !epfIsFestivalLoan_(loan);
}

function epfBulkFmt_(d) { return d ? Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : ''; }
function epfBulkRound_(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function epfBulkMoney_(n) { return '₹' + epfBulkRound_(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }

// The day interest was last settled on this loan up to `date`: the latest
// verified repayment on or before it, else the loan's balance date.
function epfBulkLastInterestDate_(memberId, loan, date) {
  const account = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
  let last = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  const opening = epfParseLoanDate_(epfReadCell_(loan, 'Opening Balance Date'));
  if (!last && opening) last = new Date(opening.getFullYear(), opening.getMonth(), opening.getDate() - 1);
  if (!last) last = epfParseLoanDate_(epfReadCell_(loan, 'Disbursement Date'));
  const rows = epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records; }, []) || [];
  rows.forEach(function (r) {
    if (!epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), account) || !epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId)) return;
    const status = epfNormalize_(epfReadCell_(r, 'Verification Status'));
    if (status && status !== 'verified') return;
    const type = epfNormalize_(epfReadCell_(r, 'Transaction Type'));
    if (!/emi|repayment|partpayment|advance|foreclosure|disburs/.test(type)) return;
    const d = epfParseLoanDate_(epfReadCell_(r, 'Transaction Date'));
    if (d && d <= date && (!last || d > last)) last = d;
  });
  return last;
}

// Interest to `dateInput` and how `amountInput` (optional) would be used.
// A date after today is a plan: interest up to today as recorded, plus the
// same daily interest on the principal for the days after today.
function epfBulkRepaymentQuote_(memberId, loan, dateInput, amountInput) {
  if (!loan) throw new Error('Choose the loan.');
  if (epfIsFestivalLoan_(loan)) throw new Error('Festival Advance is repaid in its own instalments; bulk repayment is for regular loans.');
  const date = epfParseLoanDate_(dateInput);
  if (!date) throw new Error('Choose the payment date.');
  const today = epfParseLoanDate_(new Date());
  const calcDate = date > today ? today : date;
  const account = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
  let base;
  try {
    base = epfLoanPaymentAllocation_(memberId, { intimationId: 'BULK-QUOTE-' + account, loanAccountId: account, paymentDate: calcDate,
      amount: 0, paymentType: 'Part Payment of Loan', reviewPreview: true });
  } catch (e) {
    const msg = String(e && e.message || e);
    if (/dated after this payment/.test(msg) || /earlier than this loan account/.test(msg)) {
      const last = epfBulkLastInterestDate_(memberId, loan, new Date(2100, 0, 1));
      throw new Error('A payment on this loan is already recorded ' + (last ? 'on ' + epfBulkFmt_(last) : 'after this date') + '. Choose a payment date on or after that day.');
    }
    throw e;
  }
  const rate = Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0;
  const principal = epfBulkRound_(base.outstandingPrincipal);
  const futureDays = Math.max(0, Math.round((date.getTime() - calcDate.getTime()) / 86400000));
  const futureInterest = epfBulkRound_(principal * rate / 100 * futureDays / 365);
  const interest = epfBulkRound_(base.outstandingInterest + futureInterest);
  let legacy = epfSafeCall_(function () { return epfReviewLegacyInterest_(memberId, loan, calcDate, { interest: base.outstandingInterest }); }, null);
  legacy = Math.min(interest, Math.max(0, Number(legacy) || 0));
  const lastDate = epfBulkLastInterestDate_(memberId, loan, calcDate);
  const from = lastDate ? new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate() + 1) : null;
  const days = from ? Math.max(0, Math.round((date.getTime() - lastDate.getTime()) / 86400000)) : 0;
  const recent = epfBulkRound_(interest - legacy);
  const payoff = epfBulkRound_(principal + interest);
  const quote = {
    loanRef: account, loanType: String(epfReadCell_(loan, 'Loan Type') || 'Loan'), bulk: epfLoanIsBulk_(loan),
    date: epfBulkFmt_(date), iso: Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'),
    future: futureDays > 0, rate: rate, principal: principal, legacyInterest: epfBulkRound_(legacy),
    interestFrom: epfBulkFmt_(from), interestDays: days, interest: recent, interestTotal: interest, payoff: payoff,
    penaltyPending: epfBulkRound_(Number(epfReadCell_(loan, 'Outstanding Penalty')) || 0)
  };
  const amount = epfBulkRound_(amountInput);
  if (amount > 0) {
    const toLegacy = Math.min(amount, quote.legacyInterest);
    const toInterest = Math.min(amount - toLegacy, recent);
    const toPrincipal = Math.min(amount - toLegacy - toInterest, principal);
    quote.amount = amount;
    quote.split = { legacyInterest: epfBulkRound_(toLegacy), interest: epfBulkRound_(toInterest), principal: epfBulkRound_(toPrincipal),
      over: epfBulkRound_(amount - toLegacy - toInterest - toPrincipal) };
    quote.principalAfter = epfBulkRound_(principal - toPrincipal);
    quote.interestLeft = epfBulkRound_(interest - toLegacy - toInterest);
    quote.closes = amount >= payoff - 0.005;
  }
  quote.lines = epfBulkQuoteLines_(quote);
  quote.text = epfBulkQuoteText_(quote);
  return quote;
}

function epfBulkQuoteLines_(q) {
  const lines = [];
  if (q.legacyInterest > 0.005) lines.push({ label: 'Legacy interest balance (from Tally)', amount: q.legacyInterest, paid: q.split ? q.split.legacyInterest : null });
  lines.push({ label: 'Interest' + (q.interestFrom ? ' from ' + q.interestFrom : '') + ' to ' + q.date + (q.interestDays ? ' (' + q.interestDays + ' days at ' + q.rate + '%)' : ''), amount: q.interest, paid: q.split ? q.split.interest : null });
  lines.push({ label: 'Principal outstanding', amount: q.principal, paid: q.split ? q.split.principal : null });
  return lines;
}

function epfBulkQuoteText_(q) {
  const parts = [];
  if (q.legacyInterest > 0.005) parts.push('legacy interest balance ' + epfBulkMoney_(q.split ? q.split.legacyInterest : q.legacyInterest));
  parts.push('interest' + (q.interestFrom ? ' ' + q.interestFrom + ' to ' + q.date : ' to ' + q.date) + ' ' + epfBulkMoney_(q.split ? q.split.interest : q.interest));
  if (!q.split) return 'To close on ' + q.date + ': ' + epfBulkMoney_(q.payoff) + ' (' + parts.join(' + ') + ' + principal ' + epfBulkMoney_(q.principal) + ').';
  parts.push('principal ' + epfBulkMoney_(q.split.principal));
  let text = 'Bulk repayment on ' + q.date + ': ' + parts.join(' + ') + '.';
  if (q.closes) text += ' This closes the loan.';
  else text += ' Principal after it: ' + epfBulkMoney_(q.principalAfter) + (q.interestLeft > 0.005 ? '; interest still due ' + epfBulkMoney_(q.interestLeft) : '') + '.';
  if (q.split.over > 0.5) text += ' ' + epfBulkMoney_(q.split.over) + ' is more than the loan needs.';
  if (q.penaltyPending > 0.5) text += ' Late penalty of ' + epfBulkMoney_(q.penaltyPending) + ' recorded earlier is not taken from this payment; the Society decides it separately.';
  return text;
}

/* ---------------------------- Member call ---------------------------- */

// My Permanent Accounts → "Work out the interest to a payment date".
function epfGetMyBulkRepaymentQuote(token, loanRef, dateInput, amount) {
  try {
    const member = epfRequireMember_(token);
    const loans = epfGetMemberLoans_(member.memberId).filter(function (l) { return !epfIsFestivalLoan_(l); });
    const loan = loanRef ? epfFindOpenMemberLoanByAccount_(loans, member.memberId, loanRef) : (loans.length === 1 ? loans[0] : null);
    if (!loan) throw new Error(loans.length ? 'Choose the loan.' : 'You have no running loan in the portal.');
    return { success: true, quote: epfBulkRepaymentQuote_(member.memberId, loan, dateInput, amount) };
  } catch (error) {
    return { success: false, message: error && error.message || 'The interest could not be worked out.' };
  }
}

/* ------------------------- Administrator calls ------------------------- */

// Every open regular loan with its repayment pattern.
function epfAdminBulkRepaymentList(token) {
  try {
    epfRequireAdmin_(token);
    const members = {};
    (epfSafeCall_(function () { return epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records; }, []) || []).forEach(function (m) {
      const id = String(epfReadCell_(m, 'Member ID') || '').trim().toUpperCase();
      if (id) members[id] = String(epfReadCell_(m, 'Full Name') || epfReadCell_(m, 'Member Name') || '').trim();
    });
    const rows = (epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records || []).filter(function (l) {
      return epfLoanIsOpen_(l) && !epfIsFestivalLoan_(l);
    }).map(function (l) {
      const memberId = String(epfReadCell_(l, 'Member ID') || '').trim();
      return {
        memberId: memberId, name: members[memberId.toUpperCase()] || '', loanRef: String(epfReadCell_(l, 'Loan Account ID') || '').trim(),
        loanType: String(epfReadCell_(l, 'Loan Type') || ''), principal: epfBulkRound_(epfReadCell_(l, 'Outstanding Principal')),
        emi: epfBulkRound_(epfReadCell_(l, 'EMI Amount')), rate: Number(epfReadCell_(l, 'Annual Interest Rate')) || 0,
        bulk: epfLoanIsBulk_(l), setBy: String(epfReadCell_(l, 'Repayment Pattern Set By') || ''),
        setAt: epfToClientValue_(epfReadCell_(l, 'Repayment Pattern Set At')), reason: String(epfReadCell_(l, 'Repayment Pattern Reason') || '')
      };
    }).sort(function (a, b) { return (b.bulk - a.bulk) || a.name.localeCompare(b.name) || a.memberId.localeCompare(b.memberId); });
    return { success: true, rows: rows };
  } catch (error) {
    return { success: false, message: error && error.message || 'The loans could not be loaded.' };
  }
}

// input: { memberId, loanRef, pattern: 'BULK' | 'MONTHLY', reason }
function epfAdminSetRepaymentPattern(token, input) {
  const lock = LockService.getScriptLock();
  try {
    const admin = epfRequireAdmin_(token);
    const d = input || {};
    const pattern = String(d.pattern || '').toUpperCase();
    if (['BULK', 'MONTHLY'].indexOf(pattern) < 0) throw new Error('Choose Bulk repayment or Monthly EMI.');
    const reason = String(d.reason || '').trim();
    if (reason.length < 10) throw new Error('Write the reason (at least 10 letters), e.g. "Member repays in lump sums from salary arrears".');
    lock.waitLock(20000);
    const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, EPF_BULK_COLUMNS_);
    const loan = epfFindOpenMemberLoanByAccount_(table.records, d.memberId, d.loanRef);
    if (!loan) throw new Error('This open loan was not found for the member.');
    if (epfIsFestivalLoan_(loan)) throw new Error('Festival Advance cannot be set to bulk repayment.');
    if (epfIsDepositLoan_(loan)) throw new Error('A loan against deposit is repaid in one payment by its last day; it has no monthly EMI.');
    const was = epfLoanIsBulk_(loan) ? 'BULK' : 'MONTHLY';
    if (was === pattern) throw new Error('This loan is already set to ' + (pattern === 'BULK' ? 'bulk repayment' : 'monthly EMI') + '.');
    epfSetRecordFields_(table, loan, { 'Repayment Pattern': pattern === 'BULK' ? 'BULK' : '', 'Repayment Pattern Set By': admin.userId,
      'Repayment Pattern Set At': new Date(), 'Repayment Pattern Reason': reason });
    try {
      epfAppendRecord_('Audit Log', { 'Log ID': epfNewId_('LOG'), 'Date & Time': new Date(), 'User ID': admin.userId, 'Member ID': String(d.memberId || ''),
        'Action Performed': 'Repayment pattern ' + was + ' → ' + pattern + ': ' + reason, 'Module': 'Bulk repayment', 'Record ID': String(d.loanRef || '') });
    } catch (ignoreAudit) {}
    return { success: true, message: String(d.loanRef) + ' is now ' + (pattern === 'BULK' ? 'a bulk repayment loan: no monthly EMI is expected; interest is worked out to each payment date.' : 'back on monthly EMI.') };
  } catch (error) {
    return { success: false, message: error && error.message || 'The repayment pattern could not be changed.' };
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function epfAdminBulkRepaymentQuote(token, memberId, loanRef, dateInput, amount) {
  try {
    epfRequireAdmin_(token);
    const loan = epfFindOpenMemberLoanByAccount_(epfGetMemberLoans_(memberId), memberId, loanRef);
    if (!loan) throw new Error('This open loan was not found for the member.');
    return { success: true, quote: epfBulkRepaymentQuote_(memberId, loan, dateInput, amount) };
  } catch (error) {
    return { success: false, message: error && error.message || 'The interest could not be worked out.' };
  }
}
