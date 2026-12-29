/**
 * Loan paid out from the bank joins the member's running PLAN loan
 * (owner, 22-12-2026: "who have availed new loan after 30-09-2026 and already
 * the loan account is active … it did not added with the new disbursement
 * amount and therefore interest calculation is also calculating in wrong
 * method. The PLAN account plan is to avoid such situation only").
 *
 * Cause found in the code: a loan paid from a PNB line with "Loan paid to a
 * member…" / Quick entry "Loan paid out (into PLAN)" posted only the Journal
 * entry and the loan ledger row. The member's open portal loan (Loans row)
 * kept its old principal, so EMIs and interest after the payout were worked
 * out on the old principal.
 *
 * Now the payout is also added to the member's open regular portal loan:
 *  - a Loan Transactions "Disbursement" row (VERIFIED, Receipt Number = the
 *    payout Journal entry), so every later calculation sees it;
 *  - the Loans row: principal + payout. When the payout is the latest entry,
 *    the balance moves to the payout date (interest on the old principal up
 *    to that day is added first). When payments after the payout are already
 *    recorded, the interest on the payout from its date to the loan's balance
 *    date is added once (catch-up), so it is not missed;
 *  - removing the payout (Cash & Bank → Remove) takes both back.
 * A member with no open portal loan (loan kept only in Tally) is unchanged.
 */

function epfLpRound_(v) { return Math.round((Number(v) || 0) * 100) / 100; }

// The member's open regular (not Festival) portal loan the payout belongs to.
function epfLpTargetLoan_(memberId) {
  const open = (epfSafeCall_(function () { return epfGetMemberLoans_(memberId); }, []) || []).filter(function (r) { return !epfIsApartLoan_(r); });
  if (!open.length) return { row: null, text: 'no open portal loan (the loan is kept only in Tally): only the Journal and loan ledger are written, as before' };
  const member = epfSafeCall_(function () { return epfGetMemberRecord_(memberId); }, null);
  const plan = String(member && epfReadCell_(member, 'PLAN Number') || '').trim();
  const onPlan = open.filter(function (r) { const id = String(epfReadCell_(r, 'Loan Account ID') || ''); return plan ? epfLoanAccountIdMatches_(id, plan) : /^PLAN-/i.test(id); });
  if (onPlan.length === 1) return { row: onPlan[0] };
  if (open.length === 1) return { row: open[0] };
  return { row: null, problem: 'The member has ' + open.length + ' open loans (' + open.map(function (r) { return epfReadCell_(r, 'Loan Account ID'); }).join(', ') + '); the payout cannot be put on one of them by itself. Join them into PLAN first.' };
}

// What adding the payout to the loan does, without writing anything.
function epfLpPlan_(memberId, amount, date) {
  const t = epfLpTargetLoan_(memberId);
  if (!t.row) return { loan: null, problem: t.problem || '', text: t.text || t.problem || '' };
  const row = t.row, tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const ref = String(epfReadCell_(row, 'Loan Account ID') || '').trim();
  const p = Number(epfReadCell_(row, 'Outstanding Principal')) || 0, i = Number(epfReadCell_(row, 'Outstanding Interest')) || 0;
  const rate = Number(epfReadCell_(row, 'Annual Interest Rate')) || 0;
  const asOf = epfCbDate_(epfReadCell_(row, 'Outstanding As Of Date'));
  const day = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const days = function (a, b) { return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000)); };
  const out = { loan: ref, row: row, principalBefore: p, interestBefore: i, asOfBefore: asOf, rate: rate, amount: epfLpRound_(amount), date: date };
  if (!asOf || date.getTime() >= asOf.getTime()) {
    out.addInterest = asOf ? epfLpRound_(p * rate / 100 / 365 * days(asOf, date)) : 0;
    out.asOfAfter = date;
    out.text = '₹' + out.amount.toLocaleString('en-IN') + ' added to loan ' + ref + ' on ' + day(date) + ': principal ₹' + epfLpRound_(p).toLocaleString('en-IN') + ' → ₹' + epfLpRound_(p + amount).toLocaleString('en-IN') +
      (out.addInterest ? '; interest on the old principal from ' + day(asOf) + ' to ' + day(date) + ' ₹' + out.addInterest.toLocaleString('en-IN') + ' added first' : '') + '. Interest from ' + day(date) + ' is on the new principal.';
  } else {
    out.addInterest = epfLpRound_(amount * rate / 100 / 365 * days(date, asOf));
    out.asOfAfter = asOf;
    out.catchUp = true;
    out.text = '₹' + out.amount.toLocaleString('en-IN') + ' added to loan ' + ref + ': principal ₹' + epfLpRound_(p).toLocaleString('en-IN') + ' → ₹' + epfLpRound_(p + amount).toLocaleString('en-IN') +
      '. Payments up to ' + day(asOf) + ' were already worked out without this payout, so its interest from ' + day(date) + ' to ' + day(asOf) + ' (₹' + out.addInterest.toLocaleString('en-IN') + ') is added to the interest due once; the next payment pays it.';
  }
  out.principalAfter = epfLpRound_(p + amount);
  out.interestAfter = epfLpRound_(i + out.addInterest);
  return out;
}

// Writes the payout onto the loan. journalId = the payout's Journal entry.
function epfLpApply_(admin, memberId, plan, journalId, reference, note) {
  if (!plan || !plan.row) return '';
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Transaction ID', 'Loan Account ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Principal Amount', 'Interest Amount', 'Penalty Amount', 'Total Amount', 'Receipt Number', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By', 'Remarks', 'Accounting Status', 'Accounting Reference']);
  const undo = { asOf: plan.asOfBefore ? Utilities.formatDate(plan.asOfBefore, tz, 'yyyy-MM-dd') : '', addInterest: plan.addInterest, amount: plan.amount, catchUp: !!plan.catchUp };
  epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, {
    'Transaction ID': epfNewId_('LTX'), 'Loan Account ID': plan.loan, 'Member ID': memberId, 'Transaction Date': plan.date, 'Transaction Type': 'Disbursement',
    'Principal Amount': plan.amount, 'Interest Amount': 0, 'Penalty Amount': 0, 'Total Amount': plan.amount, 'Receipt Number': journalId, 'Payment Mode': 'Bank transfer',
    'Bank/UPI Reference': reference || '', 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Accounting Status': 'POSTED', 'Accounting Reference': journalId,
    'Remarks': 'Loan paid from PNB, added to ' + plan.loan + ' (PLAN top-up). ' + plan.text + (note ? ' · ' + note : '') + ' | PAYOUT_UNDO ' + JSON.stringify(undo) });
  const loans = epfEnsureColumns_(EPF_PORTAL_SHEETS.LOANS, ['Loan Amount Disbursed', 'Last Disbursement Date']);
  const row = loans.records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), plan.loan) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); });
  if (!row) throw new Error('Loan ' + plan.loan + ' was not found again. Reload and retry.');
  epfSetRecordFields_(loans, row, { 'Outstanding Principal': plan.principalAfter, 'Outstanding Interest': plan.interestAfter, 'Outstanding As Of Date': plan.asOfAfter,
    'Loan Amount Disbursed': epfLpRound_((Number(epfReadCell_(row, 'Loan Amount Disbursed')) || 0) + plan.amount), 'Last Disbursement Date': plan.date });
  return plan.text;
}

// Cash & Bank → Remove of a payout entry: take it back off the loan.
function epfLpBeforeRemove_(journalId) {
  const rows = epfLpRowsFor_(journalId);
  if (!rows.length || EPF_MX_FIXING_ === journalId) return; // later entries handled by MemberExpense.js
  const all = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records;
  rows.forEach(function (r) {
    const d = epfCbDate_(epfReadCell_(r, 'Transaction Date'));
    const later = all.filter(function (x) {
      return epfLoanAccountIdMatches_(epfReadCell_(x, 'Loan Account ID'), epfReadCell_(r, 'Loan Account ID')) && epfNormalize_(epfReadCell_(x, 'Verification Status')) === 'verified' &&
        String(epfReadCell_(x, 'Transaction ID')) !== String(epfReadCell_(r, 'Transaction ID')) && d && (epfCbDate_(epfReadCell_(x, 'Transaction Date')) || 0) > d;
    });
    if (later.length && !(epfLpUndoInfo_(r) || {}).catchUp) throw new Error('Loan ' + epfReadCell_(r, 'Loan Account ID') + ' has ' + later.length + ' entr' + (later.length > 1 ? 'ies' : 'y') + ' recorded after this payout (' + later.map(function (x) { return epfReadCell_(x, 'Transaction ID'); }).join(', ') + '). Remove those first (newest first), then the payout.');
  });
}

function epfLpAfterRemove_(journalId, reversalId) {
  epfLpRowsFor_(journalId).forEach(function (r) {
    const off = EPF_MX_FIXING_ === journalId ? epfMxTakeOff_(r) : null;
    if (off && off.later.length) { epfMxShiftLater_(String(epfReadCell_(r, 'Transaction ID')), off, reversalId); return; }
    const t = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
    const tx = t.records.find(function (x) { return String(epfReadCell_(x, 'Transaction ID')) === String(epfReadCell_(r, 'Transaction ID')); });
    const undo = epfLpUndoInfo_(r) || {};
    epfSetRecordFields_(t, tx, { 'Verification Status': 'REVERSED', 'Remarks': String(epfReadCell_(tx, 'Remarks') || '') + ' · Reversed by ' + reversalId });
    const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    const row = loans.records.find(function (x) { return epfLoanAccountIdMatches_(epfReadCell_(x, 'Loan Account ID'), epfReadCell_(r, 'Loan Account ID')) && epfMemberIdMatches_(epfReadCell_(x, 'Member ID'), epfReadCell_(r, 'Member ID')); });
    if (!row) return;
    const f = { 'Outstanding Principal': Math.max(0, epfLpRound_((Number(epfReadCell_(row, 'Outstanding Principal')) || 0) - (Number(undo.amount) || Number(epfReadCell_(r, 'Principal Amount')) || 0))),
      'Outstanding Interest': Math.max(0, epfLpRound_((Number(epfReadCell_(row, 'Outstanding Interest')) || 0) - (Number(undo.addInterest) || 0))),
      'Loan Amount Disbursed': Math.max(0, epfLpRound_((Number(epfReadCell_(row, 'Loan Amount Disbursed')) || 0) - (Number(undo.amount) || 0))) };
    if (undo.asOf && epfLpAsOfIs_(r, row)) f['Outstanding As Of Date'] = epfParseLoanDate_(undo.asOf);
    epfSetRecordFields_(loans, row, f);
  });
}

function epfLpRowsFor_(journalId) {
  if (!epfFindSheet_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)) return [];
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.filter(function (r) {
    return String(epfReadCell_(r, 'Receipt Number') || '').trim() === journalId && /disburs/i.test(String(epfReadCell_(r, 'Transaction Type') || '')) &&
      epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified' && /PAYOUT_UNDO /.test(String(epfReadCell_(r, 'Remarks') || ''));
  });
}
function epfLpUndoInfo_(r) {
  const m = String(epfReadCell_(r, 'Remarks') || '').match(/PAYOUT_UNDO (\{[^}]*\})/);
  try { return m ? JSON.parse(m[1]) : null; } catch (e) { return null; }
}
// Is the loan's balance date still the payout date (nothing recorded after it)?
function epfLpAsOfIs_(tx, loanRow) {
  const row = loanRow || epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.find(function (x) { return epfLoanAccountIdMatches_(epfReadCell_(x, 'Loan Account ID'), epfReadCell_(tx, 'Loan Account ID')); });
  const a = row && epfCbDate_(epfReadCell_(row, 'Outstanding As Of Date')), d = epfCbDate_(epfReadCell_(tx, 'Transaction Date'));
  return !!(a && d && a.getTime() === d.getTime());
}

/* ---------- Payouts already recorded without the loan (to put right) ---------- */

// Loan payouts from 01-10-2026 recorded Tally-style (Journal only) for a
// member who has an open portal loan, not yet on that loan. Read only.
// all: also those of a member without an open portal loan (LoanPayoutOpen.js opens it).
function epfLpMissingPayouts_(all) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const onLoan = Object.create(null);
  if (epfFindSheet_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS)) epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.forEach(function (r) {
    if (!/disburs/i.test(String(epfReadCell_(r, 'Transaction Type') || '')) || epfNormalize_(epfReadCell_(r, 'Verification Status')) !== 'verified') return;
    [epfReadCell_(r, 'Receipt Number'), epfReadCell_(r, 'Accounting Reference')].forEach(function (v) { v = String(v || '').trim(); if (v) onLoan[v] = true; });
  });
  const out = [], moved = epfHmMoved_(); // not a loan any more: its head was corrected
  (epfCbJournalEntries_() || []).forEach(function (e) {
    if (!(e.move.PNB < -0.005) || e.date < EPF_CB_BOOK_START_ || !e.memberId || onLoan[e.id] || moved[e.id]) return;
    if (e.sourceType !== 'CASHBANK_LOAN_PAID' && e.sourceType !== 'PNB_RESTORED_PAYOUT') return;
    if (!e.heads.some(function (h) { return /loans? ?receivable|loans and advances/i.test(h.account) && h.side === 'Dr'; })) return;
    const amount = epfLpRound_(-e.move.PNB);
    const plan = epfLpPlan_(e.memberId, amount, e.date);
    if (!plan.loan && !plan.problem) {
      if (!all) return;
      plan.problem = epfLoCannotOpen_(e.memberId);
      plan.text = 'The member has no open loan in the portal. The loan account is opened with this payout.';
    }
    out.push({ journalId: e.id, memberId: e.memberId, date: Utilities.formatDate(e.date, tz, 'dd-MM-yyyy'), amount: amount, reference: e.reference,
      loan: plan.loan || '', problem: plan.problem || '', text: plan.text, addInterest: plan.addInterest || 0, principalBefore: plan.principalBefore || 0, principalAfter: plan.principalAfter || 0 });
  });
  return out.sort(function (a, b) { return a.memberId.localeCompare(b.memberId) || a.date.localeCompare(b.date); });
}

// Members with two or more open regular portal loans (a new loan opened as a
// separate LA- account beside the PLAN loan). Listed only.
function epfLpSplitLoans_() {
  const by = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.forEach(function (r) {
    if (epfIsApartLoan_(r) || !epfLoanIsOpen_(r)) return;
    const id = String(epfReadCell_(r, 'Member ID') || '').trim().toUpperCase();
    if (!id) return;
    (by[id] = by[id] || []).push({ loan: String(epfReadCell_(r, 'Loan Account ID') || ''), type: String(epfReadCell_(r, 'Loan Type') || ''), principal: Number(epfReadCell_(r, 'Outstanding Principal')) || 0, emi: Number(epfReadCell_(r, 'EMI Amount')) || 0 });
  });
  return Object.keys(by).filter(function (k) { return by[k].length > 1; }).map(function (k) { return { memberId: k, loans: by[k] }; });
}

function epfAdminLoanPayoutCheck(token) {
  epfRequireAdmin_(token);
  const names = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim().toUpperCase();
    if (id) names[id] = String(epfReadCell_(row, 'Full Name') || '').trim();
  });
  const name = function (x) { x.name = names[String(x.memberId).toUpperCase()] || ''; return x; };
  return { success: true, missing: epfLpMissingPayouts_().map(name), split: epfLpSplitLoans_().map(name) };
}

// Cash & Bank action PAYOUT_TO_LOAN: put one listed payout on the loan.
function epfLpPutOnLoan_(admin, req) {
  const journalId = epfRequired_(req.journalId, 'Journal entry');
  const item = epfLpMissingPayouts_(true).find(function (x) { return x.journalId === journalId; });
  if (!item) throw new Error('This payout is not in the list any more (already on the loan, or removed). Reload.');
  if (item.problem) throw new Error(item.problem);
  const date = epfParseLoanDate_(item.date.split('-').reverse().join('-'));
  if (req.preview) return { success: true, preview: true, message: item.memberId + ': ' + item.text };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const opened = epfLoOpenPlan_(admin, item.memberId, date), plan = epfLpPlan_(item.memberId, item.amount, date);
    const text = epfLpApply_(admin, item.memberId, plan, journalId, item.reference, 'Put right by ' + admin.userId) + opened;
    epfCbWriteLog_(admin.userId, { 'Action': 'PAYOUT_TO_LOAN', 'Journal Entry ID': journalId, 'Account': 'Punjab National Bank', 'Amount': -item.amount, 'Received From / Paid To': item.memberId, 'Note': text });
    return { success: true, message: item.memberId + ': ' + text };
  } finally { lock.releaseLock(); }
}
