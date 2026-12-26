/**
 * Society expense paid to a member (owner, 23-12-2026: a cheque given to a
 * member who had spent money for a Society meeting was shown as a loan
 * payment). Cause: every PNB payment out whose narration named a member was
 * proposed as "Loan paid to …", and Accept in the Guided restart posted it to
 * the member's PLAN loan; the Expenditure entry made before the PNB reset had
 * been reversed by the reset like every other PNB entry.
 *
 * Now:
 *  - an expense recorded for the same bank payment before is proposed again;
 *  - words such as "meeting" or "travel" in the narration propose an expense;
 *  - otherwise the administrator chooses: loan or Society expense. A loan is
 *    never recorded from a proposal without that choice;
 *  - a payment already recorded as a loan can be changed to an expense
 *    (Cash & Bank action PAYOUT_TO_EXPENSE): the loan entry is reversed, the
 *    loan balance goes back and the same bank line is recorded as the expense.
 */

const EPF_MX_WORDS_ = [
  [/\b(REFRESH\w*|CATERING|LUNCH|SNACKS)\b/, 'Refreshment Expenses'], [/\bSITTING\b/, 'Sitting Fee'], [/\bHONORAR\w*/, 'Honorarium'],
  [/\b(MEETING|MTG|AGM|AGBM)\b/, 'Meeting Expenses'], [/\b(TRAVEL\w*|CONVEYANCE)\b/, 'Travelling Expenses'],
  [/\b(STATIONERY|PRINTING)\b/, 'Printing and Stationery'], [/\b(POSTAGE|COURIER)\b/, 'Postage and Courier'],
  [/\bAUDIT FEES?\b/, 'Audit Fee'], [/\b(EXPENSES?|EXPENDITURE|REIMB\w*)\b/, 'Other Expenses']
];

// Expenses paid from PNB that were later reversed (the PNB reset, or removed).
// Used only to propose the same expense again for the same bank payment.
function epfMxEarlierExpenses_() {
  const by = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false).records.forEach(function (r) {
    if (!String(epfReadCell_(r, 'Reversal Entry ID') || '').trim()) return;
    const id = String(epfReadCell_(r, 'Journal Entry ID') || '').trim();
    const e = by[id] = by[id] || { id: id, date: epfCbDate_(epfReadCell_(r, 'Entry Date')), reference: String(epfReadCell_(r, 'Bank/UPI Reference') || '').trim(), heads: [], out: 0, other: false };
    const account = String(epfReadCell_(r, 'Account Name') || '').trim(), dr = Number(epfReadCell_(r, 'Debit')) || 0, cr = Number(epfReadCell_(r, 'Credit')) || 0;
    if (epfCbAccountFor_(account) === 'PNB') { if (cr > 0) e.out += cr; else e.other = true; return; }
    const head = EPF_CB_EXPENSE_HEADS_.find(function (h) { return epfNormalize_(h) === epfNormalize_(account); }) || (/sitting fee/i.test(account) ? 'Sitting Fee' : '');
    if (dr > 0 && head) e.heads.push(head); else e.other = true;
  });
  return Object.keys(by).map(function (k) { return by[k]; }).filter(function (e) { return !e.other && e.heads.length === 1 && e.out > 0 && e.date; });
}

// What a payment out of PNB is likely to be, before a loan is thought of.
function epfMxSuggest_(dir, s) {
  if (dir && !dir.earlierExpenses) dir.earlierExpenses = epfSafeCall_(function () { return epfMxEarlierExpenses_(); }, []) || [];
  const refs = function (x) { return String(x || '').match(/\d{6,}/g) || []; };
  const mine = refs(s.reference).concat(refs(s.narration)), when = s.date ? s.date.getTime() : 0;
  const same = (dir && dir.earlierExpenses || []).filter(function (e) {
    return Math.abs(e.out - s.amount) < 0.01 && Math.abs(e.date.getTime() - when) <= 5 * 86400000;
  }).map(function (e) { return { e: e, ref: refs(e.reference).some(function (x) { return mine.indexOf(x) >= 0; }) }; })
    .sort(function (a, b) { return (b.ref ? 1 : 0) - (a.ref ? 1 : 0); })[0];
  if (same) return { kind: 'EXPENSE', expenseHead: same.e.heads[0], text: 'Society expense: ' + same.e.heads[0], confidence: same.ref ? 'medium' : 'low',
    reason: 'this amount was recorded as ' + same.e.heads[0] + ' before (' + same.e.id + ', since reversed)' };
  const text = String(s.narration || '').toUpperCase();
  const word = EPF_MX_WORDS_.find(function (w) { return w[0].test(text); });
  return word ? { kind: 'EXPENSE', expenseHead: word[1], text: 'Society expense: ' + word[1], confidence: 'low', reason: '"' + text.match(word[0])[0] + '" in the narration' } : null;
}

// "paid to NAME (CS…)" for the entry's description; '' when nobody is named.
function epfMxPaidTo_(value) {
  const id = String(value || '').trim();
  if (!id) return '';
  const member = epfSafeCall_(function () { return epfGetMemberRecord_(id); }, null);
  const name = member ? String(epfReadCell_(member, 'Full Name') || '').trim() : '';
  return epfLimit_('paid to ' + (name ? name + ' (' + id + ')' : id), 120, 'Paid to');
}

/* ---------- recorded as a loan, but it was an expense ---------- */

// While set, Cash & Bank Remove may take this one payout off the loan even
// when later payments are recorded (LoanPayoutPlan.js).
let EPF_MX_FIXING_ = null;

// How the payout comes off the loan. Writes nothing.
function epfMxTakeOff_(ltx) {
  const all = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records;
  const loanId = String(epfReadCell_(ltx, 'Loan Account ID') || '').trim(), amount = epfLpRound_(epfReadCell_(ltx, 'Principal Amount'));
  const loan = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (r) {
    return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), loanId) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), epfReadCell_(ltx, 'Member ID'));
  });
  if (!loan) throw new Error('Loan ' + loanId + ' was not found, so the loan payment cannot be taken off it. Nothing was changed.');
  const principal = Number(epfReadCell_(loan, 'Outstanding Principal')) || 0;
  if (!epfLoanIsOpen_(loan) || principal + 0.01 < amount) throw new Error('Loan ' + loanId + ' is closed or has less principal left (₹' + principal.toLocaleString('en-IN') + ') than this payment (₹' + amount.toLocaleString('en-IN') + '): later receipts already repaid part of it. Correct those receipts first. Nothing was changed.');
  // Loan entries written after the payout carry it in their balances.
  const later = all.filter(function (r) {
    return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), loanId) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), epfReadCell_(ltx, 'Member ID')) &&
      epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified' && Number(r._rowNumber) > Number(ltx._rowNumber);
  });
  const rate = Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0, from = epfCbDate_(epfReadCell_(ltx, 'Transaction Date')), asOf = epfCbDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  const days = later.length && from && asOf ? Math.max(0, Math.round((asOf.getTime() - from.getTime()) / 86400000)) : 0;
  const out = { loan: loanId, amount: amount, principal: principal, after: epfLpRound_(principal - amount), later: later, days: days, extraInterest: epfLpRound_(amount * rate / 100 / 365 * days) };
  out.text = 'Loan ' + loanId + ' principal ₹' + principal.toLocaleString('en-IN') + ' → ₹' + out.after.toLocaleString('en-IN') + '.' +
    (later.length ? ' ' + later.length + ' later loan entr' + (later.length === 1 ? 'y keeps its place; its balance goes' : 'ies keep their place; their balances go') + ' down by ₹' + amount.toLocaleString('en-IN') + '.' : '') +
    (out.extraInterest > 0.5 ? ' Interest of about ₹' + out.extraInterest.toLocaleString('en-IN') + ' was worked out on this amount for ' + days + ' day(s) and is not changed here: the Society should decide on giving it back to the member.' : '');
  return out;
}

// Called by epfLpAfterRemove_ when later loan entries carry the payout.
function epfMxShiftLater_(ltxId, off, reversalId) {
  const t = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
  const row = t.records.find(function (r) { return String(epfReadCell_(r, 'Transaction ID')) === ltxId; });
  epfSetRecordFields_(t, row, { 'Verification Status': 'REVERSED', 'Remarks': String(epfReadCell_(row, 'Remarks') || '') + ' · Reversed by ' + reversalId + ' (it was a Society expense)' });
  const ids = off.later.map(function (r) { return String(epfReadCell_(r, 'Transaction ID')); });
  t.records.filter(function (r) { return ids.indexOf(String(epfReadCell_(r, 'Transaction ID'))) >= 0; }).forEach(function (r) {
    const was = epfReadCell_(r, 'New Outstanding Principal');
    if (was === '' || was == null || !isFinite(Number(was))) return;
    epfSetRecordFields_(t, r, { 'New Outstanding Principal': Math.max(0, epfLpRound_(Number(was) - off.amount)),
      'Remarks': String(epfReadCell_(r, 'Remarks') || '') + ' · Balance after −₹' + off.amount + ' principal: ' + ltxId + ' was a Society expense, not a loan' });
  });
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
  const loan = loans.records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), off.loan) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), epfReadCell_(row, 'Member ID')); });
  epfSetRecordFields_(loans, loan, { 'Outstanding Principal': off.after, 'Loan Amount Disbursed': Math.max(0, epfLpRound_((Number(epfReadCell_(loan, 'Loan Amount Disbursed')) || 0) - off.amount)) });
}

// Was this Journal entry a loan paid from a bank line (not a loan sanctioned
// through a portal application)? Also a payout put back after the PNB reset.
function epfMxIsBankLoan_(entry) {
  if (!entry) return false;
  if (entry.sourceType === 'CASHBANK_LOAN_PAID') return true;
  if (entry.sourceType !== 'PNB_RESTORED_PAYOUT') return false;
  const line = epfSafeCall_(function () {
    return epfReadTable_(EPF_PR_REGISTER_, false).records.find(function (r) { return String(epfReadCell_(r, 'Reset Line ID')) === entry.sourceId; });
  }, null);
  try { return JSON.parse(String(epfReadCell_(line, 'Before') || '{}')).sourceType === 'CASHBANK_LOAN_PAID'; } catch (e) { return false; }
}

// For the PNB Statement tab: a recorded money-out line that is on the books as
// a loan ('LOAN'), or whose entry is no longer in the books ('MISSING').
function epfMxLineState_(s, entries) {
  if (s.direction !== 'DEBIT' || s.status === 'PENDING' || s.status === 'DUPLICATE' || s.status === 'RESET' || !/^JRN-[^,\s]+$/i.test(String(s.linked || '').trim())) return '';
  const id = String(s.linked).trim(), entry = entries.find(function (e) { return e.id === id; });
  if (!entry) return 'MISSING';
  return epfMxIsBankLoan_(entry) ? 'LOAN' : '';
}

// Cash & Bank action PAYOUT_TO_EXPENSE.
function epfMxChangeToExpense_(token, admin, req) {
  const head = epfRequired_(req.expenseHead, 'Expense head');
  if (EPF_CB_EXPENSE_HEADS_.indexOf(head) < 0) throw new Error('Choose an expense head from the list.');
  const find = function () {
    const tables = epfFinanceBankQueueTables_(admin.userId, false);
    const row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === String(req.bankRowId || '').trim(); });
    if (!row) throw new Error('The statement line was not found. Reload the screen.');
    return { tables: tables, row: row };
  };
  const found = find(), row = found.row;
  if (epfNormalize_(epfReadCell_(row, 'Status')) !== 'reconciled') throw new Error('This statement line is not recorded. Use "Record…" on the line.');
  if (epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) !== 'debit') throw new Error('An expense is money paid out of the bank (debit).');
  const journalId = String(epfReadCell_(row, 'Matched Portal Intimation ID') || '').trim();
  if (!/^JRN-[^,\s]+$/i.test(journalId)) throw new Error('This line is linked to more than one entry, or to a payment. It cannot be changed here.');
  const copy = epfCbOtherCopyProblem_(found.tables, row);
  if (copy) throw new Error(copy);
  const amount = Number(epfReadCell_(row, 'Amount')) || 0;
  const entry = epfCbJournalEntries_().find(function (e) { return e.id === journalId; });
  if (entry && !epfMxIsBankLoan_(entry)) throw new Error('Entry ' + journalId + ' is not a loan paid from a bank line' + (entry.loanApplicationId || entry.sourceType === 'LOAN_DISBURSEMENT' ? ' (it is a loan sanctioned in the portal)' : '') + ', so it is not changed here.');
  if (entry && Math.abs(-entry.move.PNB - amount) > 0.01) throw new Error('Entry ' + journalId + ' and this bank line have different amounts. Nothing was changed.');
  const onLoan = epfLpRowsFor_(journalId);
  const off = onLoan.map(epfMxTakeOff_);
  const paidTo = epfMxPaidTo_(req.paidTo);
  const text = (entry ? 'The loan entry ' + journalId + ' (₹' + amount.toLocaleString('en-IN') + ') is reversed.' : 'Entry ' + journalId + ' is not in the books any more, so nothing is reversed.') +
    (off.length ? ' ' + off.map(function (o) { return o.text; }).join(' ') : ' No portal loan balance is changed.') +
    ' The bank line is recorded as ' + head + (paidTo ? ', ' + paidTo : '') + '.';
  if (req.preview) return { success: true, preview: true, message: text };
  const reason = epfLimit_(epfRequired_(req.reason, 'Reason'), 500, 'Reason');
  if (reason.length < 10) throw new Error('Enter at least 10 characters explaining the change.');
  EPF_MX_FIXING_ = journalId;
  try {
    if (entry) epfSfFree_(function () { epfCbCashRemove_(token, admin, { journalId: journalId, reason: 'Society expense (' + head + '), not a loan: ' + reason }); });
    else {
      epfLpAfterRemove_(journalId, 'the correction of bank line ' + req.bankRowId);
      const ledger = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, false);
      ledger.records.filter(function (r) { return String(epfReadCell_(r, 'Receipt Number') || '').trim() === journalId && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified'; }).forEach(function (r) {
        epfSetRecordFields_(ledger, r, { 'Verification Status': 'REVERSED', 'Remarks': String(epfReadCell_(r, 'Remarks') || '') + ' · It was a Society expense: ' + reason });
      });
    }
  } finally { EPF_MX_FIXING_ = null; }
  const again = find();
  epfFinanceSetBankReconciliationRecord_(again.tables, again.row, { 'Status': 'PENDING', 'Reconciliation Decision': '', 'Matched Portal Intimation ID': '', 'Member ID': '', 'Reviewed By': '', 'Reviewed At': '',
    'Notes': 'Opened again: ' + journalId + ' was a Society expense, not a loan' });
  let res;
  try { res = epfCbPostBankRow_(token, admin, { bankRowId: req.bankRowId, kind: 'EXPENSE', expenseHead: head, paidTo: req.paidTo, note: epfLimit_(reason, 300, 'Reason') }); }
  catch (error) { throw new Error('The loan entry was taken out, but the expense was not recorded: ' + (error && error.message || error) + ' The bank line is open again: record it with "Society expense…".'); }
  epfCbWriteLog_(admin.userId, { 'Action': 'LOAN_TO_EXPENSE', 'Journal Entry ID': journalId, 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': -amount, 'Received From / Paid To': head, 'Note': text + ' Reason: ' + reason, 'Result Journal ID': res.journalId || '' });
  return { success: true, message: res.message + ' ' + text, journalId: res.journalId };
}
