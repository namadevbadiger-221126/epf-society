/**
 * Loan against deposit: one payment by its last day, else adjusted with the
 * deposit (owner, 24-12-2026: "repaid by the deposit's option be given to
 * member but one time maximum three months term from date of disbursal
 * otherwise the same will be adjusted with the deposit").
 *
 * The member chooses 1, 2 or 3 months and from where the loan is repaid: own
 * money, or the deposit on the last day. There is no EMI; epfLoanIsBulk_ is
 * true for these loans, so interest is worked out to the day of payment and
 * no EMI is overdue.
 *
 * The adjustment is prepared by one administrator (Smart Loan: Deposit Loans)
 * and approved by another one or the Audit Cell (Member Cleanup Requests,
 * action DEPOSIT_ADJUST). No bank or cash: Dr Member Fixed Deposits,
 * Cr Interest Income and Loans Receivable. Tally's own figures stay; the
 * deposit goes down by the portal's entry (epfEzdDepositMoves_), as the Tally
 * Download also carries it. (KCS Act, 1959, section 35: charge and set-off.)
 */
const EPF_EZD_ACCOUNT_ = 'Member Fixed Deposits';
const EPF_EZD_REMIND_DAYS_ = 15;

function epfEzdToday_() { return epfParseLoanDate_(new Date()); }

// Last day and source of the repayment; null for every other loan.
function epfEzDepositTerms_(loan) {
  if (!loan || !epfIsDepositLoan_(loan)) return null;
  let by = epfParseLoanDate_(epfReadCell_(loan, 'Repay By Date'));
  if (!by) {
    const paid = epfParseLoanDate_(epfReadCell_(loan, 'Disbursement Date'));
    if (!paid) return null;
    by = epfEzLastDay_(paid, epfEzdMonths_(epfReadCell_(loan, 'Repayment Period (Months)')));
  }
  const from = String(epfReadCell_(loan, 'Repay From') || '').trim().toUpperCase() === 'DEPOSIT' ? 'DEPOSIT' : 'OWN', day = epfEzStamp_(by);
  return { by: day, iso: epfEzStamp_(by, 'yyyy-MM-dd'), from: from, text: from === 'DEPOSIT'
    ? 'This loan is taken from your fixed deposit on ' + day + ', as you chose.'
    : 'Repay this loan in one payment by ' + day + '. If it is not repaid by then, it is adjusted with your fixed deposit.' };
}
function epfEzdMonths_(months) { const n = Math.round(Number(months)) || EPF_EZ_DEPOSIT_MONTHS_; return Math.min(EPF_EZ_DEPOSIT_MONTHS_, Math.max(1, n)); }

// Deposit entries posted in the portal after the Tally cut-over.
function epfEzdDepositMoves_() {
  const out = [], want = epfNormalize_(EPF_EZD_ACCOUNT_);
  epfCbJournalEntries_().forEach(function (e) {
    if (!e.memberId || e.date <= EPF_PORTFOLIO_CUTOVER_) return;
    e.heads.forEach(function (h) {
      if (epfNormalize_(h.account) !== want) return;
      out.push({ memberId: e.memberId, date: e.date, debit: h.side === 'Dr' ? h.amount : 0, credit: h.side === 'Dr' ? 0 : h.amount, id: e.id,
        reference: e.sourceId, particulars: e.sourceType === 'DEPOSIT_ADJUSTMENT' ? 'Adjusted with the loan against deposit' : 'Deposit entry' });
    });
  });
  return out;
}

function epfEzdOpenLoans_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.filter(function (r) { return epfIsDepositLoan_(r) && epfLoanIsOpen_(r); });
}
// From when it may be adjusted: on the last day if the member chose so, else the day after it.
function epfEzdDue_(terms, today) {
  const by = epfParseLoanDate_(terms.iso);
  return terms.from === 'DEPOSIT' ? today >= by : today > by;
}

/* ---------------- administrators ---------------- */

function epfAdminDepositLoans(token) {
  try {
    epfRequireAdmin_(token);
    const today = epfEzdToday_();
    const rows = epfEzdOpenLoans_().map(function (loan) {
      const id = String(epfReadCell_(loan, 'Loan Account ID')).trim(), memberId = String(epfReadCell_(loan, 'Member ID')).trim(), terms = epfEzDepositTerms_(loan), member = epfGetMemberRecord_(memberId);
      const quote = epfSafeCall_(function () { return epfBulkRepaymentQuote_(memberId, loan, today); }, null);
      const due = !!terms && epfEzdDue_(terms, today), waiting = epfMtOpenCorrection_('DEPOSIT_ADJUST', id, []);
      return { id: id, memberId: memberId, name: String(member && epfReadCell_(member, 'Full Name') || ''), paidOut: epfEzStamp_(epfReadCell_(loan, 'Disbursement Date')), by: terms ? terms.by : '', iso: terms ? terms.iso : '',
        from: terms ? terms.from : '', payoff: quote ? quote.payoff : null, principal: epfEzRound_(epfReadCell_(loan, 'Outstanding Principal')), deposit: epfEzDeposit_(memberId).balance, due: due, waiting: waiting };
    }).sort(function (a, b) { return a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0; });
    return epfClientSafe_({ success: true, rows: rows });
  } catch (error) { return { success: false, message: error.message || 'The deposit loans could not be loaded.' }; }
}

function epfAdminDepositAdjustPreview(token, loanId) {
  try { epfRequireAdmin_(token); const p = epfEzdPlan_({ target: loanId }); return epfClientSafe_({ success: true, text: p.text, amount: p.amount }); }
  catch (error) { return { success: false, message: error.message || 'It could not be worked out.' }; }
}

// What the adjustment does. The date is fixed when it is prepared, so the
// approval carries out exactly what was shown.
function epfEzdPlan_(input) {
  const id = String(input.target || '').trim(), loan = epfEzdOpenLoans_().find(function (r) { return String(epfReadCell_(r, 'Loan Account ID')).trim() === id; });
  if (!loan) throw new Error('The open loan against deposit ' + id + ' was not found. It may be repaid already.');
  const memberId = String(epfReadCell_(loan, 'Member ID')).trim(), terms = epfEzDepositTerms_(loan), today = epfEzdToday_();
  if (!terms) throw new Error('The disbursement date of ' + id + ' is missing.');
  const by = epfParseLoanDate_(terms.iso);
  if (!epfEzdDue_(terms, today)) throw new Error('The member has time to repay until ' + terms.by + '. The loan can be adjusted with the deposit ' + (terms.from === 'DEPOSIT' ? 'on that day.' : 'only after that day.'));
  const sent = epfSafeCall_(function () { return epfPvLoanMoney_(memberId, id); }, 0);
  if (sent > 0.5) throw new Error('A payment of ' + epfPayRupees_(sent) + ' for this loan waits in Payment Verification. Decide it first.');
  let day = input.date ? epfParseLoanDate_(input.date) : null, quote = null;
  if (day && (day < by || day > today)) throw new Error('The date must be from ' + terms.by + ' to today.');
  // The member who chose the deposit pays no interest for the office's delay.
  if (!day && terms.from === 'DEPOSIT') { quote = epfSafeCall_(function () { return epfBulkRepaymentQuote_(memberId, loan, by); }, null); if (quote) day = by; }
  if (!day) day = today;
  if (!quote) quote = epfBulkRepaymentQuote_(memberId, loan, day);
  const deposit = epfEzDeposit_(memberId).balance, amount = epfEzRound_(Math.min(quote.payoff, deposit));
  if (!(amount > 0)) throw new Error(deposit > 0 ? 'Nothing is left to pay on this loan.' : 'No fixed deposit balance is recorded for this member.');
  const member = epfGetMemberRecord_(memberId), left = epfEzRound_(quote.payoff - amount), iso = epfEzStamp_(day, 'yyyy-MM-dd');
  input.date = iso; input.memberId = memberId;
  return { loan: loan, loanId: id, memberId: memberId, name: String(member && epfReadCell_(member, 'Full Name') || ''), email: String(member && epfReadCell_(member, 'Email ID') || '').trim(), iso: iso, day: day, by: terms.by, from: terms.from, amount: amount, left: left, depositLeft: epfEzRound_(deposit - amount),
    key: [id, iso, amount, quote.payoff, deposit].join('|'),
    text: 'Loan against deposit ' + id + ', last day ' + terms.by + ': on ' + epfEzStamp_(day) + ' ' + epfPayRupees_(quote.principal) + ' principal and ' + epfPayRupees_(quote.interestTotal) + ' interest are due, together ' + epfPayRupees_(quote.payoff) + '. ' + epfPayRupees_(amount) + ' is taken from the fixed deposit: ' + epfPayRupees_(deposit) + ' → ' + epfPayRupees_(deposit - amount) + '. ' +
      (left > 0 ? epfPayRupees_(left) + ' stays on the loan, because the deposit is not enough.' : 'The loan is closed.') + ' No bank or cash entry.' };
}

function epfEzdApply_(admin, details, reason, requestId) {
  if (!EPF_MT_APPROVING_) throw new Error('This is carried out only after a second approval.');
  const p = epfEzdPlan_(Object.assign({}, details)), sourceId = 'DEPADJ-' + requestId;
  const a = epfPostLoanPayment_(sourceId, p.memberId, { paymentType: p.left > 0 ? 'Part Payment of Loan' : 'Foreclosure of Loan Account', paymentDate: p.iso, amount: p.amount, loanAccountId: p.loanId, paymentMode: 'Deposit adjustment', reference: requestId }, sourceId, epfAuditWho_(admin));
  const interest = epfEzRound_(a.interestPaid), principal = epfEzRound_(p.amount - interest), words = 'Loan against deposit ' + p.loanId + ' adjusted with the member’s fixed deposit (' + requestId + ')';
  const lines = [{ accountName: EPF_EZD_ACCOUNT_, debit: p.amount, credit: 0, description: words }];
  if (interest > 0) lines.push({ accountName: 'Interest Income', debit: 0, credit: interest, description: 'Interest on loan' });
  if (principal > 0) lines.push({ accountName: 'Loans Receivable', debit: 0, credit: principal, description: 'Loan principal' });
  const journal = epfJournalPost_({ sourceType: 'DEPOSIT_ADJUSTMENT', sourceId: sourceId, date: p.day, memberId: p.memberId, loanAccountId: p.loanId, loanApplicationId: String(epfReadCell_(p.loan, 'Application ID') || ''), description: words + '. ' + reason, paymentMode: 'Deposit adjustment', preparedBy: epfAuditWho_(admin), lines: lines });
  if (a.transactionId) epfSafeCall_(function () { epfSetAccountingStatus_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, 'Transaction ID', a.transactionId, 'POSTED', journal); }, null);
  // Not a correction: the member is told, although other approvals send no email.
  let told = '';
  const quiet = EPF_SUPPRESS_EMAIL_;
  EPF_SUPPRESS_EMAIL_ = false;
  try {
    if (p.email) {
      epfSendSocietyEmail_({ to: p.email, subject: 'Loan against deposit adjusted with your fixed deposit – ' + p.loanId, body: 'Dear ' + (p.name || 'Member') + ',\n\n' + (p.from === 'DEPOSIT' ? 'As you chose, your loan against deposit was taken from your fixed deposit.' : 'Your loan against deposit was to be repaid by ' + p.by + '. As agreed in your application, it is now adjusted with your fixed deposit.') +
        '\n\nLoan: ' + p.loanId + '\nDate: ' + epfEzStamp_(p.day) + '\nPrincipal: ' + epfPayRupees_(principal) + '\nInterest: ' + epfPayRupees_(interest) + '\nTaken from the deposit: ' + epfPayRupees_(p.amount) + '\nDeposit now: ' + epfPayRupees_(p.depositLeft) + '\n' + (p.left > 0 ? 'Still to pay on the loan: ' + epfPayRupees_(p.left) : 'The loan is closed.') +
        '\n\nIf something is not right, please tell the Society office or use Enquiry / Grievance in the portal.\n\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited' });
      told = ' The email to the member waits in Emails to be sent.';
    }
  } catch (error) { told = ' The email to the member could not be sent; please tell the member.'; }
  finally { EPF_SUPPRESS_EMAIL_ = quiet; }
  return { success: true, journalId: journal, message: p.text + ' Journal ' + journal + '.' + told };
}

/* ---------------- the member is reminded ---------------- */

// Once up to 15 days before the last day, and once after it when it was not repaid.
function epfEzDepositReminders_() {
  const today = epfEzdToday_(), loans = epfEzdOpenLoans_();
  if (!loans.length) return 0;
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Deposit Loan Reminders Sent']);
  let sent = 0;
  table.records.filter(function (r) { return epfIsDepositLoan_(r) && epfLoanIsOpen_(r); }).forEach(function (loan) {
    epfSafeCall_(function () {
      const terms = epfEzDepositTerms_(loan); if (!terms) return;
      const by = epfParseLoanDate_(terms.iso), done = String(epfReadCell_(loan, 'Deposit Loan Reminders Sent') || ''), days = Math.round((by - today) / 86400000);
      const kind = days >= 0 && days <= EPF_EZD_REMIND_DAYS_ ? 'BEFORE' : days < 0 && terms.from === 'OWN' ? 'AFTER' : '';
      if (!kind || done.indexOf(kind) >= 0) return;
      const memberId = String(epfReadCell_(loan, 'Member ID')).trim(), id = String(epfReadCell_(loan, 'Loan Account ID')).trim(), member = epfGetMemberRecord_(memberId), email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
      if (!email || epfPvLoanMoney_(memberId, id) > 0.5) return;
      const quote = epfBulkRepaymentQuote_(memberId, loan, kind === 'BEFORE' ? by : today);
      const body = 'Dear ' + String(epfReadCell_(member, 'Full Name') || 'Member') + ',\n\n' + (kind === 'AFTER' ? 'Your loan against deposit was to be repaid by ' + terms.by + ' and is not repaid yet. It will be adjusted with your fixed deposit. If you have just paid, please upload the receipt now.' :
        terms.from === 'DEPOSIT' ? 'Your loan against deposit is taken from your fixed deposit on ' + terms.by + ', as you chose. You may also repay it yourself before that day.' : 'Please repay your loan against deposit in one payment by ' + terms.by + '. If it is not repaid by then, it is adjusted with your fixed deposit.') +
        '\n\nLoan: ' + id + '\nPrincipal: ' + epfPayRupees_(quote.principal) + '\nInterest up to ' + quote.date + ': ' + epfPayRupees_(quote.interestTotal) + '\nTo pay on ' + quote.date + ': ' + epfPayRupees_(quote.payoff) +
        '\n\nTo pay, open Upload a Payment in the portal and choose this loan.\n\nThe Employees’ Provident Fund Staff Co-operative Credit Society Limited';
      epfSendSocietyEmail_({ to: email, subject: (kind === 'AFTER' ? 'Loan against deposit not repaid – ' : 'Loan against deposit: last day ' + terms.by + ' – ') + id, body: body });
      epfSetRecordFields_(table, loan, { 'Deposit Loan Reminders Sent': (done ? done + ', ' : '') + kind });
      sent++;
    }, null);
  });
  return sent;
}
