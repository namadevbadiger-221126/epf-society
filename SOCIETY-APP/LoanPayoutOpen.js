/**
 * Loans paid, not on the member's account (owner, 28-12-2026: "some member's disbursement not yet
 * reflecting with the respective accounts"). Screen: LoanPayoutOpenUI.html. Same file in both apps.
 *
 * Where such a payout stood until now, and what one press does here:
 *  - ASK     the bank payment waits in Suspense or is still open ("a loan or an expense?"): on the member's
 *            loan, or a Society expense;
 *  - PAYOUT  the same, and a sanctioned loan of exactly this amount waits for its payout: that payout is
 *            recorded from the bank line;
 *  - JOIN    the payout was recorded in the portal AND its bank line went to Suspense: the money out is
 *            counted twice, so the Suspense entry goes and the line is joined with the payout;
 *  - BOOKS   recorded as a loan in the books, not on the portal loan (LoanPayoutPlan.js). A member
 *            without an open portal loan gets the PLAN loan opened;
 *  - STOPPED a payout that stopped part-way: finished, or opened again when nothing had reached the loan.
 * Each change of a bank line is tried on a copy of the books first; a refusal changes nothing.
 */
const EPF_LO_DAYS_ = 15;
let EPF_LO_LINE_ = ''; // the bank line a payout is being recorded from

function epfLoIso_(d) { return Utilities.formatDate(d, 'Asia/Kolkata', 'yyyy-MM-dd'); }
function epfLoSame_(a, b) { return Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.01; }
function epfLoNear_(a, b) { return !!a && !!b && Math.abs(a - b) <= EPF_LO_DAYS_ * 86400000 + 3600000; }

// The money-out lines that are open, in Suspense, or recorded as a loan from the bank line itself.
function epfLoLines_(admin) {
  const lines = epfCbStatementRows_(epfFinanceBankQueueTables_(admin.userId, false)), entries = epfCbJournalEntries_(), moved = epfHmMoved_(), linked = Object.create(null);
  const tokens = function (s) { return String(s.linked || '').split(/[,\s]+/).filter(Boolean); };
  lines.forEach(function (s) { if (s.status !== 'PENDING') tokens(s).forEach(function (id) { linked[id] = true; }); });
  const out = lines.filter(function (s) { return s.direction === 'DEBIT'; }).map(function (s) {
    if (s.status === 'PENDING') return Object.assign(s, { kind: 'OPEN', entry: null });
    const own = tokens(s), found = entries.filter(function (e) { return own.indexOf(e.id) >= 0 || own.indexOf(e.sourceId) >= 0; });
    if (found.length !== 1 || own.length !== 1 || !epfLoSame_(-found[0].move.PNB, s.amount) || moved[found[0].id]) return null;
    const e = found[0];
    if (epfMxIsBankLoan_(e)) return Object.assign(s, { kind: 'LOAN', entry: e });
    return e.heads.length === 1 && e.heads[0].side === 'Dr' && /^suspense/i.test(e.heads[0].account) ? Object.assign(s, { kind: 'SUSPENSE', entry: e }) : null;
  }).filter(Boolean);
  const payouts = entries.filter(function (e) { return e.sourceType === 'LOAN_DISBURSEMENT' && e.move.PNB < -0.005 && !linked[e.id] && !linked[e.sourceId]; });
  return { lines: out, payouts: payouts };
}
function epfLoWho_(dir, s) {
  if (s.kind === 'LOAN') return s.entry.memberId;
  const who = epfSafeCall_(function () { return epfCbIdentify_(dir, epfCbParseNarration_(s.narration)); }, null);
  return who && who.member ? who.member.id : '';
}
// The typed cheque or transfer number stands on the bank line.
function epfLoRef_(reference, s) {
  const ref = epfCbDigits_(reference);
  return ref.length >= 6 && (epfCbDigits_(s.reference).indexOf(ref) >= 0 || (s.narration.match(/\d{6,}/g) || []).some(function (n) { return n.indexOf(ref) >= 0; }));
}

// The bank line of this payout, when the statement already has it.
function epfLoPaidLine_(admin, memberId, amount, reference, date, from) {
  const all = epfLoLines_(admin).lines.filter(function (s) { return epfLoSame_(s.amount, amount) && (!from || s.date >= from) && (!date || epfLoNear_(s.date, date)); });
  if (!all.length) return null;
  const dir = epfCbDirectory_();
  const mine = all.map(function (s) { return { s: s, who: epfLoWho_(dir, s), ref: epfLoRef_(reference, s) }; })
    .filter(function (x) { return x.who ? epfMemberIdMatches_(x.who, memberId) : x.ref; });
  const byRef = mine.filter(function (x) { return x.ref; }), list = byRef.length ? byRef : mine;
  if (!list.length || (list.length > 1 && !date)) return null;
  return list.sort(function (a, b) { return date ? Math.abs(a.s.date - date) - Math.abs(b.s.date - date) : 0; })[0].s;
}
// Regular loans that wait for a payout, none of them stopped half-way.
function epfLoReady_() {
  const stopped = epfLoStopped_().map(function (r) { return String(epfReadCell_(r, 'Application ID')).trim(); });
  return epfVchLoansReady_().filter(function (f) { return stopped.indexOf(f.app) < 0; }).map(function (f) {
    const state = epfLoanDisbursementState_(f.app);
    return state.festival ? null : { applicationId: f.app, member: f.member, amount: f.amount, from: epfLoAppFrom_(state.application) };
  }).filter(Boolean);
}
function epfLoAppFrom_(application) { return epfParseLoanDate_(epfReadCell_(application, 'Application Date')) || EPF_CB_BOOK_START_; }

// For the payout page and epfDisburseLoan: the line of this application's payout, or null.
function epfLoLineFor_(admin, state, amount, reference, date) {
  if (state.festival) return null; // paid from the KCC Bank
  return epfSafeCall_(function () { return epfLoPaidLine_(admin, String(epfReadCell_(state.application, 'Member ID') || '').trim(), amount, reference, date, epfLoAppFrom_(state.application)); }, null);
}

/* ---------- the payout page (owner, 29-12-2026) ---------- */

// Balance a payout leaves when entries of a later day are already on the loan: it stays on the day of the last
// entry, and the interest of the new money from the payout to that day is added once (as epfLpPlan_ does).
// Second part of a loan, paid after the last entry: the interest on the old principal up to the payout is added.
function epfLoPayoutBalance_(loan, plan, amount, rate, date) {
  const last = loan ? epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date')) : plan && plan.sources.length ? plan.balanceDate : null;
  const days = function (a, b) { return Math.max(0, Math.round((b - a) / 86400000)); };
  if (!last || last <= date) {
    const old = loan && last ? (Number(epfReadCell_(loan, 'Outstanding Principal')) || 0) * (Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0) / 36500 * days(last, date) : 0;
    return { asOf: date, interest: epfLpRound_(old), note: '' };
  }
  const interest = epfLpRound_(amount * (Number(rate) || 0) / 36500 * days(date, last));
  return { asOf: last, interest: interest, note: 'The running loan already has entries up to ' + epfPendingDay_(last) + '. They stay as they are. The payout is dated ' + epfPendingDay_(date) + ', and the interest on the new money between these two days (₹' + interest.toLocaleString('en-IN') + ') is added once.' };
}

// What each source holds, as in Cash & Bank → Balances. The Loan Fund Register was a list of its own: loans paid
// from the bank statement never reached it, so it did not agree. It is still written, and used for "Transfer of Loan Account".
function epfLoanFundsNow_() {
  const tally = epfCbTallyClosing_();
  if (tally.error) throw new Error('The Tally balances at 30-09-2026 could not be read: ' + tally.error);
  const today = new Date(), sum = Object.create(null);
  EPF_CB_ACCOUNTS_.forEach(function (a) { sum[a.key] = { received: 0, paid: 0 }; });
  epfCbJournalEntries_().forEach(function (e) {
    if (e.date < EPF_CB_BOOK_START_ || e.date > today) return;
    Object.keys(sum).forEach(function (k) { const m = epfCbRound_(e.move[k]); if (m > 0) sum[k].received += m; else sum[k].paid -= m; });
  });
  return epfLoanFundBalances_().map(function (f) {
    const key = epfCbAccountFor_(f.account) || (/kcc/i.test(f.account) ? 'KCC' : '');
    if (!key) return f;
    return { account: f.account, amountIn: epfCbRound_(sum[key].received), amountOut: epfCbRound_(sum[key].paid), available: Math.max(0, epfCbRound_(tally[key] + sum[key].received - sum[key].paid)), fromBooks: true };
  });
}

// Every change of a member's bank details. The sheet did not exist and nothing made it, so the first press on the
// payout page stopped with "Required worksheet … was not found".
function epfLoBankLog_(record) {
  const name = 'Bank Details Change Log', headers = Object.keys(record);
  if (!epfFindSheet_(name)) {
    const sheet = epfGetSpreadsheet_().insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.getRange('G:G').setNumberFormat('@'); sheet.getRange('J:J').setNumberFormat('@');
  } else epfEnsureColumns_(name, headers);
  epfAppendRecord_(name, record);
}

/* ---------- one bank line, changed ---------- */

function epfLoFind_(admin, bankRowId) {
  const s = epfLoLines_(admin).lines.find(function (x) { return x.id === String(bankRowId || '').trim(); });
  if (!s) throw new Error('This bank payment is not in the list any more. Press "Read the list again".');
  return s;
}
// Its present entry out (if any), the line open again.
function epfLoFree_(token, admin, s, why) {
  if (s.kind === 'OPEN') return;
  epfSuUndo_(token, admin, { key: s.entry.id, entry: s.entry }, why);
  const tables = epfFinanceBankQueueTables_(admin.userId, false);
  const row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === s.id; });
  epfFinanceSetBankReconciliationRecord_(tables, row, { 'Status': 'PENDING', 'Reconciliation Decision': '', 'Matched Portal Intimation ID': '', 'Member ID': '', 'Reviewed By': '', 'Reviewed At': '', 'Decision Reason': '', 'Notes': 'Opened again: ' + why });
  epfCacheDirty_();
}
// On a copy of the books first: when it is refused there, nothing is changed.
function epfLoTried_(fn) {
  const test = epfAuditSandbox_(fn);
  if (test.error) throw new Error(String(test.error.message || test.error) + ' Nothing was changed.');
  return fn();
}
function epfLoLink_(token, admin, s, journalId) { epfCbLinkExisting_(token, admin, { bankRowId: s.id, linkIds: [journalId], note: 'Loan payout' }); }

// The sanctioned loan, paid out from this bank line. details: what the payout page sent, if anything.
function epfLoPayFromLine_(token, admin, applicationId, s, details) {
  const d = details || {};
  return epfLoTried_(function () {
    epfLoFree_(token, admin, s, 'it is the payout of the sanctioned loan ' + applicationId);
    const state = epfLoanDisbursementState_(applicationId), iso = epfLoIso_(s.date), before = EPF_LO_LINE_;
    const plan = !state.loan && !state.festival ? epfLoanConsolidationPlan_(String(epfReadCell_(state.application, 'Member ID')).trim(), String(applicationId), iso) : null;
    let r;
    EPF_LO_LINE_ = s.id;
    try {
      r = epfDisburseLoan(token, applicationId, Object.assign({}, d, { fundAccount: 'Punjab National Bank', transferReference: String(d.transferReference || '').trim() || s.reference || s.narration.slice(0, 60) || s.id,
        disbursementDate: iso, confirmConsolidationBalances: true, consolidationSignature: plan ? plan.signature : '' }));
    } finally { EPF_LO_LINE_ = before; }
    if (!r || !r.success) throw new Error(r && r.message || 'The payout was not recorded.');
    epfCacheDirty_();
    const entry = epfCbJournalEntries_().filter(function (e) { return e.sourceType === 'LOAN_DISBURSEMENT' && e.loanApplicationId === String(applicationId) && epfLoSame_(-e.move.PNB, s.amount); }).pop();
    if (entry) epfLoLink_(token, admin, s, entry.id);
    r.message = 'Recorded from the bank statement, paid on ' + epfPendingDay_(s.date) + '. ' + r.message;
    return r;
  });
}

// The member's PLAN loan for a payout, when no regular loan is open: opened with nothing on it; the payout comes next.
function epfLoOpenPlan_(admin, memberId, date) {
  const target = epfLpTargetLoan_(memberId);
  if (target.problem) throw new Error(target.problem);
  if (target.row) return '';
  const why = epfLoCannotOpen_(memberId);
  if (why) throw new Error(why);
  const plan = epfMemberAccountNumbers_(memberId).plan, member = epfGetMemberRecord_(memberId);
  const fields = { 'Loan Account ID': plan, 'PLAN Number': plan, 'Member ID': memberId, 'Loan Status': 'ACTIVE', 'Closure Date': '', 'Loan Closure Date': '', 'Loan Closure Reason': '', 'Outstanding Principal': 0, 'Principal Outstanding': 0, 'Outstanding Interest': 0, 'Outstanding Penalty': 0,
    'EMI Amount': '', 'Repayment Period (Months)': '', 'First EMI Date': epfNextEmiDate_(date), 'Loan Amount Disbursed': 0, 'Disbursement Date': date, 'First Disbursement Date': date };
  const loans = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, Object.keys(fields).concat(['Application ID', 'Loan Type', 'Annual Interest Rate', 'Outstanding As Of Date', 'Opening Balance Date', 'Legacy Interest Through Date', 'Source', 'Remarks']));
  const row = loans.records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), plan) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); });
  if (row) {
    const asOf = epfCbDate_(epfReadCell_(row, 'Outstanding As Of Date'));
    epfSetRecordFields_(loans, row, Object.assign(fields, { 'Outstanding As Of Date': asOf && asOf > date ? asOf : date, 'Remarks': [String(epfReadCell_(row, 'Remarks') || ''), 'Opened again for a loan paid on ' + epfPendingDay_(date) + ' by ' + admin.userId].filter(Boolean).join(' · ') }));
  } else {
    epfAppendRecord_(EPF_PORTAL_SHEETS.LOANS, Object.assign(fields, { 'Application ID': '', 'Loan Type': 'Regular Loan', 'Annual Interest Rate': Number(epfReadCell_(member, 'Annual Interest Rate')) || EPF_TALLY_SETUP_DEFAULT_RATE_,
      'Outstanding As Of Date': date, 'Opening Balance Date': date, 'Legacy Interest Through Date': new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1), 'Source': 'Loan paid from the bank', 'Remarks': 'Opened by ' + admin.userId + ' for a loan paid on ' + epfPendingDay_(date) }));
  }
  epfCacheDirty_();
  return ' The loan account ' + plan + ' was opened. Enter its EMI under Member Records → Revise Monthly EMI.';
}
function epfLoCannotOpen_(memberId) {
  if (!epfGetMemberRecord_(memberId)) return 'No member was found with Member ID ' + memberId + '.';
  if (!epfMemberAccountNumbers_(memberId).plan) return 'The member has no PLAN number yet. Press Apply in Member Records → Member Accounts first.';
  const had = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.some(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && !epfIsApartLoan_(r); });
  const tally = had ? 0 : Number(epfCbDirectory_().loanBalance[String(memberId).toUpperCase()]) || 0;
  return tally > 1 ? 'The member also has a loan of ₹' + epfCbRound_(tally).toLocaleString('en-IN') + ' in Tally that is not opened in the portal. Press Apply in Member Records → Member Accounts first, then come back here.' : '';
}

/* ---------- a payout that stopped part-way ---------- */

function epfLoStopped_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.filter(function (r) { return epfNormalize_(epfReadCell_(r, 'Disbursement Status')) === 'disbursementinprogress'; });
}
function epfLoFinish_(admin, applicationId) {
  const id = String(applicationId || '').trim(), S = EPF_PORTAL_SHEETS, cell = epfReadCell_, text = function (r, f) { return String(cell(r, f) || '').trim(); };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let done;
  try {
    epfCacheDirty_();
    const apps = epfReadTable_(S.LOAN_APPLICATIONS, true), app = apps.records.find(function (r) { return text(r, 'Application ID') === id; });
    if (!app || epfNormalize_(cell(app, 'Disbursement Status')) !== 'disbursementinprogress') throw new Error('This payout is not standing half-way any more. Press "Read the list again".');
    const second = epfNormalize_(cell(app, 'Application Status')) === 'disbursed', memberId = text(app, 'Member ID'), festival = epfIsFestivalLoan_(app);
    const fund = epfEnsureLoanFundRegister_().records.filter(function (r) { return text(r, 'Application ID') === id && /^loandisbursement$/.test(epfNormalize_(cell(r, 'Entry Type'))); }).pop();
    const loan = epfReadTable_(S.LOANS, false).records.find(function (r) { return text(r, 'Application ID') === id; });
    const reached = !!loan && (!second || Number(cell(loan, 'Disbursement Spell')) >= 2), moves = epfEnsureLoanAccountLedger_().records.filter(function (r) { return text(r, 'Ledger Entry ID').indexOf(id + '-TRANSFER-') === 0; });
    const brought = loan ? Number(cell(loan, 'Existing Balance Consolidated at First Disbursement')) || 0 : 0, full = moves.some(function (r) { return text(r, 'Ledger Entry ID') === id + '-TRANSFER-IN'; });
    const otherOpen = loan ? epfGetMemberLoans_(memberId).filter(function (r) { return !epfIsApartLoan_(r) && r._rowNumber !== loan._rowNumber; }).length : 0;
    if (!second && !festival && ((!reached && moves.length) || (reached && ((moves.length && !full) || (brought > 0 && otherOpen))))) throw new Error('This payout stopped while the older loan was being joined with it. The balances have to be compared by hand: ' + (moves.map(function (r) { return text(r, 'Loan Account ID'); }).join(', ') || text(loan, 'Loan Account ID')) + '. Nothing was changed; please send this message to the technical support.');
    if (!reached) {
      if (fund) epfAppendRecordUnlocked_(S.LOAN_FUND_REGISTER, { 'Fund Entry ID': epfNewId_('FND'), 'Entry Date': new Date(), 'Fund Account': cell(fund, 'Fund Account'), 'Entry Type': 'Reversal', 'Amount In': Number(cell(fund, 'Amount Out')) || 0, 'Amount Out': 0,
        'Receipt / Transfer Reference': 'REVERSAL-' + text(fund, 'Fund Entry ID'), 'Particulars': 'Payout of ' + id + ' stopped before the loan account was written', 'Recorded By': admin.userId, 'Application ID': '', 'Accounting Status': 'MEMO' });
      epfSetRecordFields_(apps, app, { 'Disbursement Status': second ? 'DISBURSED' : '' });
      epfCacheDirty_();
      return { success: true, reopened: true, message: 'Nothing had reached the member’s loan account. The payout of ' + id + ' is open again: record it now.' };
    }
    const account = text(loan, 'Loan Account ID'), total = Number(cell(loan, 'Loan Amount Disbursed')) || 0, amount = fund ? Number(cell(fund, 'Amount Out')) || 0 : second ? epfLpRound_(total - (Number(cell(app, 'Total Disbursed Amount')) || 0)) : total;
    const date = epfParseLoanDate_(cell(loan, 'Last Disbursement Date')), source = text(loan, 'Disbursement Fund Account') || text(fund, 'Fund Account'), ref = text(loan, 'Cheque / Transfer Reference'), cash = epfNormalize_(source) === 'cashinhand';
    if (!(amount > 0) || !date || !source) throw new Error('The amount, date or bank of the stopped payout cannot be read. Nothing was changed; please send this message to the technical support.');
    const isLtx = function (r) { return epfMemberIdMatches_(cell(r, 'Member ID'), memberId) && epfLoanAccountIdMatches_(cell(r, 'Loan Account ID'), account) && epfNormalize_(cell(r, 'Transaction Type')) === 'loandisbursement' && epfNormalize_(cell(r, 'Verification Status')) === 'verified' && epfLoSame_(cell(r, 'Principal Amount'), amount) && text(r, 'Bank/UPI Reference') === ref; };
    const tx = epfReadTable_(S.LOAN_TRANSACTIONS, false).records.filter(isLtx).pop();
    const txId = tx ? text(tx, 'Transaction ID') : epfNewId_('LTX');
    if (!tx) epfAppendRecordUnlocked_(S.LOAN_TRANSACTIONS, { 'Transaction ID': txId, 'Loan Account ID': account, 'Member ID': memberId, 'Transaction Date': date, 'Transaction Type': 'Loan Disbursement', 'Principal Amount': amount, 'Interest Amount': 0, 'Penalty Amount': 0, 'Penalty Due': 0, 'Total Amount': amount,
      'Payment Mode': cash ? 'Cash' : 'Bank transfer / cheque', 'Bank/UPI Reference': ref, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': 'Payout that had stopped part-way, finished', 'Disbursement Fund Account': source, 'Accounting Status': 'PENDING', 'Accounting Reference': '' });
    const have = epfCbJournalEntries_().find(function (e) { return e.sourceType === 'LOAN_DISBURSEMENT' && e.sourceId === txId; });
    const journalId = have ? have.id : epfJournalPost_({ sourceType: 'LOAN_DISBURSEMENT', sourceId: txId, date: date, memberId: memberId, loanAccountId: account, loanApplicationId: id, description: cash ? 'Loan disbursement paid in cash to member' : 'Loan disbursement to registered member bank account',
      paymentMode: cash ? 'Cash' : source, reference: ref, preparedBy: admin.userId, lines: [{ accountName: 'Loans Receivable', debit: amount, credit: 0, description: 'Principal disbursed' }, { accountName: source, debit: 0, credit: amount, description: 'Loan proceeds paid to member' }] }, true);
    epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': txId, 'Loan Account ID': account, 'Application ID': id, 'Member ID': memberId, 'Loan Type': text(app, 'Loan Type'), 'Entry Type': 'DISBURSEMENT', 'Transaction Date': date, 'Principal Disbursed': amount, 'Principal Repaid': 0, 'Interest Paid': 0, 'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': amount,
      'Outstanding Principal After': cell(loan, 'Consolidated Principal at Latest Disbursement'), 'Outstanding Interest After': cell(loan, 'Consolidated Interest at Latest Disbursement'), 'Outstanding Penalty After': cell(loan, 'Consolidated Penalty at Latest Disbursement'), 'Payment Mode': source, 'Bank/UPI Reference': ref, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId }, true);
    const sanction = epfLoanCashSanction_(app), rest = Math.max(0, epfLpRound_(sanction - total)), first = epfParseLoanDate_(cell(loan, 'First Disbursement Date')) || date;
    const fields = { 'Application Status': 'DISBURSED', 'Disbursement Status': 'DISBURSED', 'Loan Account ID': account, 'Disbursement Date': first, 'First Disbursement Date': first, 'Last Disbursement Date': date, 'Cheque / Transfer Reference': ref, 'Disbursed By': admin.userId, 'EMI Amount': cell(loan, 'EMI Amount'),
      'Disbursement Spell': Number(cell(loan, 'Disbursement Spell')) || 1, 'Disbursement Amount This Spell': amount, 'Total Disbursed Amount': total, 'Remaining Sanctioned Amount': festival ? 0 : rest, 'Second Spell Eligible Date': !festival && rest > 0 ? epfAddLoanDays_(first, EPF_SECOND_SPELL_WAIT_DAYS_) : '' };
    ['Consolidated Sanction Exposure', 'Existing Balance Consolidated at First Disbursement', 'Consolidated Principal at Latest Disbursement', 'Consolidated Interest at Latest Disbursement', 'Consolidated Penalty at Latest Disbursement', 'Consolidated Total Outstanding at Latest Disbursement', 'Consolidated Balance As Of Date'].forEach(function (f) { fields[f] = cell(loan, f); });
    if (festival) Object.assign(fields, { 'Sanctioned Amount': amount }, epfNormalize_(cell(app, 'Processing Fee Status')) === 'received' ? {} : { 'Processing Fee Due': 0, 'Processing Fee Status': 'NOT APPLICABLE' });
    epfSetRecordFields_(epfEnsureColumns_(S.LOAN_APPLICATIONS, Object.keys(fields)), app, fields);
    done = { account: account, amount: amount, date: date, source: source, ref: ref, txId: txId, journalId: journalId, festival: festival, second: second, app: app, loan: loan, memberId: memberId };
  } finally { lock.releaseLock(); }
  epfCacheDirty_();
  epfSetAccountingStatus_(S.LOAN_TRANSACTIONS, 'Transaction ID', done.txId, 'POSTED', done.journalId);
  if (!done.festival && !epfIsDepositLoan_(done.app)) epfSafeCall_(function () { epfRecordPlanHistory_(done.memberId, done.account, id, done.date, done.amount, admin.userId, done.ref); }, null);
  const fee = done.festival ? '' : epfEzExcessFee_(id, done.memberId, done.account, done.date, admin.userId), member = epfGetMemberRecord_(done.memberId);
  epfSafeCall_(function () { epfPaperAfterPayout_(id, done.memberId, done.account, member, done.app, text(done.app, 'Loan Type'), done.date, done.second, null, [], admin.userId); }, null);
  epfSafeCall_(function () { epfVchAfterPayout_({ applicationId: id, spell: done.second ? 2 : 1, memberId: done.memberId, name: String(epfReadCell_(member, 'Full Name') || done.memberId), loanAccountId: done.account, loanType: text(done.app, 'Loan Type'), amount: done.amount, fundAccount: done.source, reference: done.ref, date: done.date, journalId: done.journalId,
    bankName: text(done.loan, 'Bank Name'), bankAccount: text(done.loan, 'Bank Account Number'), ifsc: text(done.loan, 'IFSC Code'), by: admin.userId }); }, null);
  return { success: true, message: 'The payout of ' + id + ' is finished: ₹' + done.amount.toLocaleString('en-IN') + ' stands on loan ' + done.account + '.' + fee + ' Now press "Regenerate member PDFs" on this application in Process Loan Applications.' };
}

/* ---------- the screen ---------- */

function epfAdminLoanPayoutsOpen(token) {
  const admin = epfRequireAdmin_(token), names = epfPendingNames_(), cases = [], day = epfPendingDay_;
  const name = function (id) { return names[id] || names[Object.keys(names).find(function (k) { return epfMemberIdMatches_(k, id); })] || ''; };
  epfLoStopped_().forEach(function (r) {
    const id = String(epfReadCell_(r, 'Application ID')).trim(), m = String(epfReadCell_(r, 'Member ID')).trim();
    cases.push({ type: 'STOPPED', id: id, applicationId: id, member: m, name: name(m), amount: epfSafeCall_(function () { return epfLoanCashSanction_(r); }, 0), date: '', text: 'The payout was started and stopped part-way.' });
  });
  epfLpMissingPayouts_(true).forEach(function (x) { cases.push({ type: 'BOOKS', id: x.journalId, journalId: x.journalId, member: x.memberId, name: name(x.memberId), amount: x.amount, date: x.date, reference: x.reference, blocked: !!x.problem, text: x.problem || x.text }); });
  let bank = '';
  try {
    const all = epfLoLines_(admin), ready = all.lines.length ? epfLoReady_() : [], dir = all.lines.length ? epfCbDirectory_() : null, earlier = Object.create(null);
    all.lines.sort(function (a, b) { return a.date - b.date; }).forEach(function (s) {
      const who = epfLoWho_(dir, s), mine = function (id) { return !who || epfMemberIdMatches_(id, who); };
      const joined = all.payouts.filter(function (e) { return !earlier[e.id] && epfLoSame_(-e.move.PNB, s.amount) && epfLoNear_(e.date, s.date) && (who ? mine(e.memberId) : epfLoRef_(e.reference, s)); });
      const apps = ready.filter(function (f) { return epfLoSame_(f.amount, s.amount) && mine(f.member) && s.date >= f.from; });
      const guess = s.kind === 'OPEN' ? epfSafeCall_(function () { return epfCbSuggest_(dir, s); }, null) : null;
      const c = { id: s.id, bankRowId: s.id, member: who, name: name(who), amount: s.amount, date: day(s.date), reference: s.reference, narration: s.narration, place: s.kind };
      if (s.kind === 'LOAN' && (joined.length || apps.length)) { const i = cases.findIndex(function (x) { return x.type === 'BOOKS' && x.id === s.entry.id; }); if (i >= 0) cases.splice(i, 1); } // listed once
      if (joined.length && s.kind !== 'OPEN') { earlier[joined[0].id] = true; cases.push(Object.assign(c, { type: 'JOIN', journalId: joined[0].id, member: joined[0].memberId, name: name(joined[0].memberId), text: 'The payout is recorded on the loan, and the same bank payment is recorded a second time' + (s.kind === 'SUSPENSE' ? ' in Suspense.' : ' as another loan.') })); return; }
      if (joined.length) return; // recorded; the line is joined with it when the statement is recorded
      if (apps.length) { cases.push(Object.assign(c, { type: 'PAYOUT', apps: apps.map(function (f) { return { id: f.applicationId, member: f.member, name: name(f.member) }; }), text: 'A sanctioned loan of exactly this amount waits for its payout.' })); return; }
      if (s.kind === 'LOAN') return;
      if (s.kind === 'OPEN' && !(guess && guess.kind === 'LOAN_PAID')) return;
      const why = who ? epfSafeCall_(function () { const p = epfLpPlan_(who, s.amount, s.date); return p.problem || (p.loan ? '' : epfLoCannotOpen_(who)); }, '') : '';
      cases.push(Object.assign(c, { type: 'ASK', text: (s.kind === 'OPEN' ? 'The bank paid this; it is not recorded yet.' : 'The bank paid this; it waits in Suspense, not on any member’s account.') + (why ? ' ' + why : '') }));
    });
  } catch (error) { bank = 'The bank statement could not be read, so its payments are missing in this list: ' + (error && error.message || error); }
  return epfClientSafe_({ success: true, cases: cases, bank: bank, heads: EPF_CB_EXPENSE_HEADS_, split: epfLpSplitLoans_().map(function (x) { x.name = name(x.memberId); return x; }),
    members: Object.keys(names).map(function (id) { return { id: id, name: names[id] }; }) });
}

function epfAdminLoanPayoutFix(token, input) {
  const admin = epfRequireAdmin_(token), req = input || {}, what = String(req.what || '');
  try {
    if (what === 'FINISH') return epfClientSafe_(epfLoFinish_(admin, req.applicationId));
    if (what === 'BOOKS') return epfClientSafe_(epfLpPutOnLoan_(admin, { journalId: req.journalId }));
    const s = epfLoFind_(admin, req.bankRowId), log = function (id, text) { epfCbWriteLog_(admin.userId, { 'Action': 'PAYOUT_' + what, 'Bank Row ID': s.id, 'Journal Entry ID': s.entry ? s.entry.id : '', 'Account': 'Punjab National Bank', 'Amount': -s.amount, 'Received From / Paid To': id, 'Note': text }); };
    let r;
    if (what === 'PAYOUT') {
      const state = epfLoanDisbursementState_(req.applicationId), f = epfLoReady_().find(function (x) { return x.applicationId === String(req.applicationId); });
      if (!f || !epfLoSame_(f.amount, s.amount)) throw new Error('The sanctioned loan and this bank payment do not have the same amount any more. Press "Read the list again".');
      r = epfLoPayFromLine_(token, admin, String(req.applicationId), s, {});
      log(String(epfReadCell_(state.application, 'Member ID')), r.message);
    } else if (what === 'JOIN') {
      const e = epfLoLines_(admin).payouts.find(function (x) { return x.id === String(req.journalId); });
      if (!e || !epfLoSame_(-e.move.PNB, s.amount)) throw new Error('The payout is not in the list any more. Press "Read the list again".');
      epfLoTried_(function () { epfLoFree_(token, admin, s, 'the payout ' + e.id + ' is this bank payment'); epfLoLink_(token, admin, s, e.id); });
      r = { success: true, message: 'The bank payment is joined with the payout on loan ' + e.loanAccountId + '. It is counted once now.' };
      log(e.memberId, r.message);
    } else if (what === 'LOAN') {
      const memberId = epfRequired_(req.memberId, 'Member');
      r = epfLoTried_(function () {
        epfLoFree_(token, admin, s, 'it is a loan paid to ' + memberId);
        const opened = epfLoOpenPlan_(admin, memberId, s.date), a = epfCbPostLoanPaid_(admin, { bankRowId: s.id, memberId: memberId, note: '' }, epfCbFindStatementRow_(admin, s.id));
        return { success: true, message: a.message + opened };
      });
      log(memberId, r.message);
    } else if (what === 'EXPENSE') {
      r = epfLoTried_(function () {
        epfLoFree_(token, admin, s, 'it is a Society expense');
        return epfCbPostBankRow_(token, admin, { bankRowId: s.id, kind: 'EXPENSE', expenseHead: req.head, paidTo: String(req.paidTo || ''), note: 'Chosen from the list of loans paid' });
      });
      log(String(req.head || ''), r.message);
    } else throw new Error('Choose what to do.');
    return epfClientSafe_(r);
  } catch (error) { epfCacheDirty_(); return { success: false, message: error && error.message || 'It was not recorded.' }; }
}

// Pending work on Administrator Home, from the books alone (the bank statement is read on the screen itself).
function epfLoCases_(me) {
  const turn = function (text) { return epfLvTurn_(me, '1', text); };
  const out = epfLoStopped_().map(function (r) { return { id: String(epfReadCell_(r, 'Application ID')).trim(), member: String(epfReadCell_(r, 'Member ID')).trim(), what: 'the payout stopped part-way', date: '', turn: turn('Press "Finish this payout".') }; });
  epfLpMissingPayouts_(true).forEach(function (x) { out.push({ id: x.journalId, member: x.memberId, what: '₹' + x.amount.toLocaleString('en-IN') + ' paid, not on the loan account', date: x.date, turn: turn('Put it on the member’s loan.') }); });
  const moved = epfHmMoved_();
  epfCbJournalEntries_().forEach(function (e) {
    if (!(e.move.PNB < -0.005) || e.date < EPF_CB_BOOK_START_ || moved[e.id] || e.heads.length !== 1 || !/^suspense/i.test(e.heads[0].account)) return;
    const says = (e.description.match(/To look at later: (.*)$/) || [])[1] || 'paid out, waits in Suspense';
    out.push({ id: String(e.sourceId || '').replace(/^BANKROW-/, '') || e.id, member: '', what: '₹' + epfLpRound_(-e.move.PNB).toLocaleString('en-IN') + ' · ' + says, date: epfPendingDay_(e.date), turn: turn('Say what it was: a loan or an expense.') });
  });
  return out;
}
