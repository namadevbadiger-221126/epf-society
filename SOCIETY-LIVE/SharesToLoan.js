/**
 * A payment recorded as share contribution although some or all of it was meant
 * for the member's loan (owner, 26-12-2026: "make an option for such diversion
 * as move from share to contribution or contribution to share"). The other way
 * round is LoanToShares.js; both are on one screen (LoanToSharesUI.html).
 *
 * input.head = another head than shares and share fee, amount in `fee`; input.member for
 * an entry without a member (HeadMove.js).
 *
 * Any administrator prepares it, a different administrator or the Audit Cell
 * approves it (Member Cleanup Requests, action SHARES_TO_LOAN). Only payments
 * from 01-10-2026; receipts in Tally are corrected in ReceiptSplit.js.
 *  - One Journal entry on the payment's own date, no bank or cash in it:
 *    Dr Share Capital, Share Fee Income (or Share Fee Receivable) / Cr Loans
 *    Receivable, Interest Income.
 *  - No later entry on the loan: worked out like any loan receipt, interest to
 *    the payment date first, then principal.
 *  - Later entries on the loan: the interest due now first, then principal; the
 *    balances after the later entries go down with it. Interest charged on that
 *    principal meanwhile is shown, and given back only when ticked.
 *  - The money is a part payment on the loan. "Put EMI months in date order" on
 *    Member-wise Transactions can count it as an EMI afterwards.
 * Moving 0 puts the payment back as it was. While something is moved, the
 * payment cannot be voided, removed or reallocated (epfLsRequireNotMoved_).
 */
const EPF_SL_SHEET_ = 'Shares To Loan Corrections';
const EPF_SL_SOURCE_ = 'SHARES_TO_LOAN';
const EPF_SL_BACK_ = 'REVERSED_BACK_TO_SHARES';
const EPF_SL_HEADERS_ = ['Correction ID', 'Member ID', 'Payment Journal ID', 'Payment ID', 'Payment Date', 'Payment Amount', 'Put Back', 'Shares Amount', 'Share Fee', 'Fee From Due', 'Fee Due Cancelled',
  'To Principal', 'To Interest', 'Interest Shown', 'Interest Given Back', 'Loan Account ID', 'Loan Transaction ID', 'Journal Entry ID', 'Details', 'Request ID', 'Reason', 'Corrected By', 'Corrected At', 'Other Head'];

function epfSlMoney_(e) { return epfCbRound_((e.move.PNB || 0) + (e.move.CASH || 0) + (e.move.KCC || 0)); }
function epfSlShares_(e) { return epfLsCredit_(e, 'Share Capital'); }
function epfSlFee_(e) { return epfCbRound_(epfLsCredit_(e, 'Share Fee Income') + epfLsCredit_(e, EPF_SHARE_FEE_DUE_ACCOUNT_)); }
function epfSlIsPayment_(e) {
  return e.date >= EPF_CB_BOOK_START_ && !!e.memberId && epfSlMoney_(e) > 0.005 && /^(PAYMENT_INTIMATION|ADMIN_RECEIPT|CASHBANK_(MEMBER_)?RECEIPT)$/.test(e.sourceType) && epfSlShares_(e) + epfSlFee_(e) > 0.005;
}

// The correction now standing on each payment (by its Journal entry), or none.
function epfSlMoved_() {
  const out = Object.create(null), live = Object.create(null);
  if (!epfFindSheet_(EPF_SL_SHEET_)) return out;
  epfCbJournalEntries_().forEach(function (e) { live[e.id] = true; });
  epfReadTable_(EPF_SL_SHEET_, false).records.forEach(function (r) {
    if (!live[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()]) return;
    out[String(epfReadCell_(r, 'Payment Journal ID') || '').trim()] = String(epfReadCell_(r, 'Put Back')).toUpperCase() === 'YES' ? null : r;
  });
  return out;
}

// Corrections made on these Journal entries (they go with them in a PNB reset).
function epfSlEntriesOf_(entries, entryIds) {
  if (!epfFindSheet_(EPF_SL_SHEET_)) return [];
  const mine = Object.create(null);
  epfReadTable_(EPF_SL_SHEET_, false).records.forEach(function (r) { if (entryIds[String(epfReadCell_(r, 'Payment Journal ID') || '').trim()]) mine[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()] = true; });
  return entries.filter(function (e) { return e.sourceType === EPF_SL_SOURCE_ && mine[e.id]; });
}

// Whose receipts to open to correct the head of a recorded bank line (Cash & Bank):
// the Member ID, or SOCIETY for an entry without a member.
function epfSlLineMember_(line, entries) {
  if (line.status === 'DUPLICATE' || line.status === 'RESET' || !line.linked) return '';
  const ids = String(line.linked).split(/[,\s]+/).filter(Boolean), base = function (v) { return String(v || '').replace(/-S\d+$/, ''); };
  const e = entries.find(function (x) { return (ids.indexOf(x.id) >= 0 || ids.indexOf(x.sourceId) >= 0 || ids.indexOf(base(x.sourceId)) >= 0) && !epfHmWhy_(x); });
  return e ? e.memberId || 'SOCIETY' : '';
}

function epfSlLoans_(memberId) {
  return epfGetMemberLoans_(memberId).filter(function (r) { return !epfIsApartLoan_(r); });
}

function epfAdminSharesToLoanList(token, memberId) {
  try {
    epfAuditRun_(token, 'ANY', function (admin) { return admin; }); // the Audit Cell too
    const want = String(memberId || '').trim(), names = Object.create(null), moved = epfSlMoved_(), key = epfRsMemberKey_;
    epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (m) { names[key(epfReadCell_(m, 'Member ID'))] = String(epfReadCell_(m, 'Full Name') || '').trim(); });
    const rows = epfCbJournalEntries_().filter(epfSlIsPayment_).filter(function (e) { return !want || epfMemberIdMatches_(e.memberId, want); }).map(function (e) {
      const m = moved[e.id];
      return { id: e.id, sort: e.date.getTime(), memberId: e.memberId, name: names[key(e.memberId)] || '', date: epfRsDay_(e.date), payment: e.sourceId, reference: e.reference, by: e.move.CASH ? 'Cash' : 'Bank',
        share: epfSlShares_(e), fee: epfSlFee_(e), waiting: epfMtOpenCorrection_('SHARES_TO_LOAN', e.id, []),
        moved: m ? { id: String(epfReadCell_(m, 'Correction ID')), share: Number(epfReadCell_(m, 'Shares Amount')) || 0, fee: Number(epfReadCell_(m, 'Share Fee')) || 0, loan: String(epfReadCell_(m, 'Loan Account ID')) } : null };
      // Without a member only what is moved or waiting: every share payment would be a long list.
    }).filter(function (x) { return want || x.moved || x.waiting; }).sort(function (a, b) { return a.memberId.localeCompare(b.memberId) || a.sort - b.sort; });
    const loans = want ? epfSlLoans_(want).map(function (r) { return { id: String(epfReadCell_(r, 'Loan Account ID')).trim(), type: String(epfReadCell_(r, 'Loan Type') || ''), principal: epfCbRound_(epfReadCell_(r, 'Outstanding Principal')) }; }) : [];
    return { success: true, rows: rows, loans: loans };
  } catch (error) { return { success: false, message: error.message || 'The share payments could not be read.' }; }
}

// input: { target: Journal entry of the payment, share, fee, loan, charge }.
// charge = give back the interest charged meanwhile. Writes nothing.
function epfSlPlan_(input) {
  const r2 = epfCbRound_, m = epfRsMoney_, id = String(input.target || '').trim(), S = EPF_PORTAL_SHEETS, num = function (r, f) { return Number(epfReadCell_(r, f)) || 0; };
  const e = epfCbJournalEntries_().find(function (x) { return x.id === id; });
  const other = String(input.head || '').trim() || String(epfReadCell_(epfSlMoved_()[id] || {}, 'Other Head') || '').trim(); // not shares or share fee
  if (!e || !(other ? !epfHmWhy_(e) && epfHmMoney_(e) > 0 : epfSlIsPayment_(e))) throw new Error('Share payment ' + (id || '') + ' was not found in the books, or it was reversed. Reload the list.');
  const amount = function (v, what) { const n = Number(v === '' || v == null ? 0 : v); if (!isFinite(n) || n < 0) throw new Error(what + ': enter 0 or more.'); return r2(n); };
  const was = epfSlMoved_()[id] || null, share = amount(input.share, 'Shares'), fee = amount(input.fee, 'Share fee'), move = r2(share + fee);
  const p = { head: other, entry: e, id: id, memberId: e.memberId || String(was ? epfReadCell_(was, 'Member ID') : input.member || '').trim(), share: share, fee: fee, move: move, back: !move, was: was, charge: !!input.charge, notes: [], interest: 0, added: 0, addedInterest: 0, addedPrincipal: 0 };
  if (p.back && !was) throw new Error('Enter how much of the share value and of the share fee was meant for the loan.');
  if (!p.back && was) throw new Error('Part of this payment is already moved to the loan (' + epfReadCell_(was, 'Correction ID') + '). Put it back first (0 and 0), then enter the right amounts.');
  if (!p.memberId) throw new Error('Choose the member this money belongs to.');
  if (!p.back && epfHmMoved_()[id]) throw new Error('The head of this payment was corrected. Put that back first.');
  if (!p.back && epfLsMoved_()[id]) throw new Error('Part of this payment was moved from the loan. Put that back first.');
  if (Math.abs(share / 100 - Math.round(share / 100)) > 1e-6) throw new Error('Shares are ₹100 each, so the share amount must be a multiple of ₹100. Put the share fee in its own box.');
  const bal = epfShareBalance_(p.memberId), oldShare = was ? num(was, 'Shares Amount') : 0, oldFee = was ? num(was, 'Share Fee') : 0;
  const shareCr = other ? 0 : epfSlShares_(e), feeCr = other ? ((epfHmParts_(e).find(function (x) { return x.key === other; }) || {}).amount || 0) : epfSlFee_(e), incomeCr = epfLsCredit_(e, 'Share Fee Income');
  p.name = e.sourceType === 'PAYMENT_INTIMATION' || e.sourceType === 'ADMIN_RECEIPT' ? e.sourceId : e.id;
  if ((share || oldShare) && bal.openingSharesAsOfDate && bal.openingSharesAsOfDate >= e.date) throw new Error('The opening shares of this member are dated ' + epfRsDay_(bal.openingSharesAsOfDate) + ', after this payment, so the shares would not follow. Put that date right first.');
  p.shareChange = r2(oldShare - share); // + = shares come back to the member
  p.countBefore = bal.shares; p.countAfter = r2(bal.shares + p.shareChange / 100);

  const loans = epfSlLoans_(p.memberId), all = epfReadTable_(S.LOANS, false).records;
  let loan = null;
  if (p.back) {
    p.account = String(epfReadCell_(was, 'Loan Account ID')).trim();
    loan = all.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), p.account) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId); });
    if (!loan) throw new Error('Loan ' + p.account + ' is not in the Loans register.');
  } else {
    if (share > shareCr + 0.005) throw new Error('This payment has ' + m(shareCr) + ' of share value.');
    if (fee > feeCr + 0.005) throw new Error('This payment has ' + m(feeCr) + ' of ' + (other ? epfHmHead_(other).label : 'share fee') + '.');
    if (move > epfSlMoney_(e) + 0.005) throw new Error('Only ' + m(epfSlMoney_(e)) + ' came with this payment; the rest of its shares was paid earlier and cannot be moved with it.');
    if (p.countAfter < 0) throw new Error('The member has only ' + p.countBefore + ' shares, so ' + share / 100 + ' cannot be taken off.');
    if (!loans.length) throw new Error('This member has no open loan to move the money to.');
    const pick = String(input.loan || '').trim();
    loan = pick ? loans.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), pick); }) : (loans.length === 1 ? loans[0] : null);
    if (!loan) throw new Error('This member has more than one open loan (' + loans.map(function (r) { return epfReadCell_(r, 'Loan Account ID'); }).join(', ') + '). Choose the loan.');
    p.account = String(epfReadCell_(loan, 'Loan Account ID')).trim();
    // The fee came from income, or it settled a fee that was due (then it is due again).
    p.feeDue = other ? 0 : r2(Math.max(0, fee - Math.max(0, incomeCr)));
    // Shares paid without the fee: the fee noted as due for them is not due any more.
    const noted = epfCbJournalEntries_().find(function (x) { return x.sourceId === 'SFD-' + e.sourceId; });
    p.dueCancelled = noted && share ? r2(Math.min(share * EPF_SHARE_FEE_PER_SHARE_ / 100, epfShareFeeDueOf_(p.memberId))) : 0;
    if (p.dueCancelled) p.notes.push('The share fee of ' + m(p.dueCancelled) + ' noted as due for these shares is taken off as well.');
    const keep = r2((shareCr - share) * EPF_SHARE_FEE_PER_SHARE_ / 100), left = r2(feeCr - fee);
    if (incomeCr > 0.005 && share && left > keep + 0.005) p.notes.push('The share fee on the shares that stay is ' + m(keep) + ', but ' + m(left) + ' stays as share fee. Enter ' + m(r2(feeCr - keep)) + ' for the fee if that part was for the loan too.');
  }
  p.loan = loan; p.rate = num(loan, 'Annual Interest Rate'); p.asOf = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  p.principalBefore = r2(num(loan, 'Outstanding Principal')); p.interestBefore = r2(num(loan, 'Outstanding Interest'));
  const txTable = epfReadTable_(S.LOAN_TRANSACTIONS, false), order = function (r) { return [epfCbDate_(epfReadCell_(r, 'Transaction Date')), r._rowNumber]; };
  const mine = txTable.records.filter(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), p.account) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId) && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified' && order(r)[0]; })
    .sort(function (a, b) { const x = order(a), y = order(b); return x[0] - y[0] || x[1] - y[1]; });

  if (!p.back) {
    const opened = epfParseLoanDate_(epfReadCell_(loan, 'Opening Balance Date')), from = opened ? opened : epfParseLoanDate_(epfReadCell_(loan, 'First Disbursement Date') || epfReadCell_(loan, 'Disbursement Date'));
    if (from && from > e.date) throw new Error('Loan ' + p.account + ' starts on ' + epfRsDay_(from) + ', after this payment of ' + epfRsDay_(e.date) + '. The Society has to decide how the money is used.');
    p.later = mine.filter(function (r) { return order(r)[0] > e.date; });
    if (!p.later.length && p.asOf && p.asOf <= e.date) {
      const a = epfLoanPaymentAllocation_(p.memberId, { loanAccountId: p.account, paymentDate: epfRsDay_(e.date, 'yyyy-MM-dd'), paymentType: 'Part Payment of Loan', amount: move, reviewPreview: true, intimationId: 'PREVIEW-' + id });
      p.toInterest = r2(a.interestPaid); p.toPrincipal = r2(a.principalPaid); p.legacy = a.legacyInterestPaid;
      p.principalAfter = r2(a.outstandingPrincipal); p.interestAfter = r2(a.outstandingInterest); p.newAsOf = e.date;
    } else {
      if (!p.asOf) throw new Error('The balance date of loan ' + p.account + ' is not recorded. Put it right first.');
      p.toInterest = r2(Math.min(move, p.interestBefore)); p.toPrincipal = r2(move - p.toInterest); p.legacy = null;
      if (p.toPrincipal > p.principalBefore + 0.005) throw new Error('Loan ' + p.account + ' has only ' + m(p.principalBefore + p.interestBefore) + ' left, so ' + m(move) + ' is too much for it.');
      const days = Math.max(0, Math.round((p.asOf - e.date) / 86400000));
      p.interest = r2(p.toPrincipal * p.rate / 100 * days / 365);
      const back = p.charge ? p.interest : 0, offInterest = r2(Math.min(back, p.interestBefore - p.toInterest));
      p.added = back; p.addedInterest = offInterest; p.addedPrincipal = r2(back - offInterest);
      p.principalAfter = r2(p.principalBefore - p.toPrincipal - p.addedPrincipal); p.interestAfter = r2(p.interestBefore - p.toInterest - offInterest);
      if (p.principalAfter < 0) throw new Error('Loan ' + p.account + ' has only ' + m(p.principalBefore) + ' principal left.');
      p.notes.push('The loan has later entries, so the balances after them go down by the same amount.');
    }
    if (p.principalAfter < 0.01 && p.interestAfter < 0.01) { p.close = true; p.notes.push('This pays the loan in full, so it is closed.'); }
  } else {
    let d = {};
    try { d = JSON.parse(String(epfReadCell_(was, 'Details') || '{}')); } catch (ignore) { d = {}; }
    const txId = String(epfReadCell_(was, 'Loan Transaction ID')).trim(), tx = mine.find(function (r) { return String(epfReadCell_(r, 'Transaction ID')).trim() === txId; });
    if (!tx) throw new Error('The loan transaction ' + txId + ' of this correction was not found, so it cannot be put back here.');
    const closed = !epfLoanIsOpen_(loan), closing = String(epfReadCell_(loan, 'Loan Closure Transaction ID') || '').trim();
    if (closed && closing !== txId) throw new Error('Loan ' + p.account + ' was closed by another payment, so this money cannot be taken off it any more.');
    p.reopen = closed; p.tx = tx; p.toPrincipal = num(was, 'To Principal'); p.toInterest = num(was, 'To Interest'); p.feeDue = num(was, 'Fee From Due'); p.dueCancelled = num(was, 'Fee Due Cancelled');
    p.addedInterest = Number(d.addedInterest) || 0; p.addedPrincipal = Number(d.addedPrincipal) || 0; p.added = r2(p.addedInterest + p.addedPrincipal);
    const own = order(tx);
    p.later = mine.filter(function (r) { const o = order(r); return r !== tx && (o[0] > own[0] || (+o[0] === +own[0] && o[1] > own[1])); });
    if (!p.later.length && d.asOf && d.after && Math.abs(d.after[0] - p.principalBefore) < 0.005 && Math.abs(d.after[1] - p.interestBefore) < 0.005 && p.asOf && +p.asOf === +e.date) {
      // Nothing happened on the loan since: exactly as it was.
      p.principalAfter = d.before[0]; p.interestAfter = d.before[1]; p.newAsOf = epfParseLoanDate_(d.asOf);
    } else {
      p.principalAfter = r2(p.principalBefore + p.toPrincipal + p.addedPrincipal); p.interestAfter = r2(p.interestBefore + p.toInterest + p.addedInterest);
      const days = p.asOf ? Math.max(0, Math.round((p.asOf - e.date) / 86400000)) : 0, less = r2((p.toPrincipal + p.addedPrincipal) * p.rate / 100 * days / 365);
      if (less > 0.5) p.notes.push('Interest of ' + m(less) + ' was not charged meanwhile because the loan was lower. It is not added here; the Society decides.');
    }
  }
  const s = p.back ? -1 : 1, sh = p.back ? oldShare : share, fe = p.back ? oldFee : fee;
  if (other) {
    p.side = p.back ? epfHmSideBack_(e, p.memberId, (JSON.parse(String(epfReadCell_(was, 'Details') || '{}')) || {}).side || {}) : epfHmSide_(e, p.memberId, other, -fee, input);
    p.notes = p.notes.concat(p.side.notes);
  }
  // Journal lines, + = credit. Interest given back lowers income and the loan.
  p.lines = [['Share Capital', -s * sh], ['Share Fee Income', -s * r2(fe - p.feeDue + p.dueCancelled)], [EPF_SHARE_FEE_DUE_ACCOUNT_, s * r2(p.dueCancelled - p.feeDue)],
    ['Loans Receivable', s * r2(p.toPrincipal + p.addedPrincipal)], ['Interest Income', s * r2(p.toInterest - p.addedPrincipal)]].filter(function (x) { return Math.abs(x[1]) > 0.004; });
  if (other) p.lines = p.side.lines.concat(p.lines.filter(function (x) { return /^(Loans Receivable|Interest Income)$/.test(x[0]); }));

  p.rows = [['Shares from this payment', m(shareCr - oldShare), m(shareCr - share)], ['Share fee from this payment', m(feeCr - oldFee), m(feeCr - fee)], ['This payment on the loan', m(oldShare + oldFee), m(move)],
    ['Number of shares of the member', String(p.countBefore), String(p.countAfter)], ['Loan principal due (' + p.account + ')', m(p.principalBefore), m(p.principalAfter)], ['Loan interest due', m(p.interestBefore), m(p.interestAfter)]];
  if (other) p.rows = [[p.side.label + ', in this entry', m(feeCr - oldFee), m(feeCr - fee)], p.rows[2]].concat(p.side.rows, p.rows.slice(4));
  p.text = (p.back ? 'Put back: payment ' : 'Payment ') + p.name + ' of ' + epfRsDay_(e.date) + (e.reference ? ' (reference ' + e.reference + ')' : '') + ', recorded as ' + (other ? m(feeCr) + ' ' + p.side.label : m(shareCr) + ' shares and ' + m(feeCr) + ' share fee') + '. ' +
    (p.back ? m(oldShare + oldFee) + ' goes back from the loan to ' + (other ? p.side.label : 'shares and share fee') + '.' : (other ? m(fee) + ' of it goes to loan ' : m(share) + ' of the shares and ' + m(fee) + ' of the share fee go to loan ') + p.account + ': ' + m(p.toInterest) + ' interest, ' + m(p.toPrincipal) + ' principal.') +
    ' Bank and cash do not change.' + (other ? '' : ' Shares ' + p.countBefore + ' → ' + p.countAfter + '.') + ' Loan ' + p.account + ': principal ' + m(p.principalBefore) + ' → ' + m(p.principalAfter) + ', interest due ' + m(p.interestBefore) + ' → ' + m(p.interestAfter) + '.' +
    (p.interest ? ' Interest charged meanwhile on ' + m(p.toPrincipal) + ' from ' + epfRsDay_(e.date) + ' to ' + epfRsDay_(p.asOf) + ' is ' + m(p.interest) + ': ' + (p.charge ? 'given back on the loan.' : 'not given back.') : '') + (p.notes.length ? ' Note: ' + p.notes.join(' ') : '');
  p.key = JSON.stringify([id, share, fee, p.charge, p.account, p.principalBefore, p.interestBefore, p.interest, p.countBefore, p.lines, was ? String(epfReadCell_(was, 'Correction ID')) : '', p.later.length].concat(other ? [other, p.memberId, p.side.data] : []));
  return p;
}

function epfAdminSharesToLoanPreview(token, input) {
  try {
    epfAuditRun_(token, 'ANY', function (admin) { return admin; }); // the Audit Cell too
    const p = epfSlPlan_(input || {});
    return { success: true, rows: p.rows, interest: p.interest, rate: p.rate || 0, onAmount: p.toPrincipal, from: epfRsDay_(p.entry.date), asOf: p.asOf ? epfRsDay_(p.asOf) : '', charge: p.charge, notes: p.notes, text: p.text };
  } catch (error) { return { success: false, message: error.message || 'The correction could not be worked out.' }; }
}

// Carried out only from an approved request (epfAdminDecideCleanup).
function epfSlApply_(admin, input, reason, requestId) {
  if (!EPF_MT_APPROVING_) throw new Error('This correction needs the approval of a second administrator.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const p = epfSlPlan_(input), S = EPF_PORTAL_SHEETS, r2 = epfCbRound_, num = function (r, f) { return Number(epfReadCell_(r, f)) || 0; }, e = p.entry, s = p.back ? -1 : 1, today = new Date();
    if (p.key !== String(input.key)) throw new Error('The records changed since this was prepared. Prepare it again.');
    const id = epfNewId_('STL'), note = id + ' ' + epfRsDay_(today) + ': ' + (p.back ? 'put back from the loan to ' + (p.head ? p.side.label : 'shares') : p.head ? epfRsMoney_(p.fee) + ' (' + p.side.label + ') of this payment moved to loan ' + p.account : epfRsMoney_(p.share) + ' shares and ' + epfRsMoney_(p.fee) + ' share fee of this payment moved to loan ' + p.account);
    const addNote = function (r) { return (String(epfReadCell_(r, 'Remarks') || '') + ' | ' + note).replace(/^ \| /, ''); };
    if (!epfFindSheet_(EPF_SL_SHEET_)) {
      const sheet = epfGetSpreadsheet_().insertSheet(EPF_SL_SHEET_);
      sheet.getRange(1, 1, 1, EPF_SL_HEADERS_.length).setValues([EPF_SL_HEADERS_]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    epfEnsureColumns_(EPF_SL_SHEET_, EPF_SL_HEADERS_);
    const journalId = epfJournalPost_({ sourceType: EPF_SL_SOURCE_, sourceId: id, memberId: p.memberId, loanAccountId: p.account, date: e.date, reference: e.reference, paymentMode: 'Administrator adjustment', preparedBy: admin.userId,
      description: (p.back ? 'Put back from the loan: payment ' : 'Loan repayment in payment ') + p.name + ': ' + reason,
      lines: p.lines.map(function (x) { return { accountName: x[0], debit: x[1] < 0 ? -x[1] : 0, credit: x[1] > 0 ? x[1] : 0 }; }) }, true);
    if (p.shareChange) {
      epfEnsureColumns_(S.SHARE_TRANSACTIONS, ['Transaction ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Number of Shares', 'Share Value', 'Total Amount', 'Receipt Number', 'Verification Status', 'Verified By', 'Remarks']);
      epfAppendRecordUnlocked_(S.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-' + id, 'Member ID': p.memberId, 'Transaction Date': e.date, 'Transaction Type': p.back ? 'Purchase' : 'Share Correction (withdrawal)', 'Number of Shares': Math.abs(p.shareChange) / 100, 'Share Value': 100,
        'Total Amount': Math.abs(p.shareChange), 'Payment Mode': e.move.CASH ? 'Cash' : 'Bank', 'Bank/UPI Reference': e.reference, 'Receipt Number': journalId, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': 'Payment ' + p.name + ' · ' + note });
    }
    if (p.head) epfHmSideApply_(admin, p.side, { e: e, memberId: p.memberId, id: id, note: note, journalId: journalId });
    epfEnsureLoanAccountLedger_();
    const txTable = epfEnsureColumns_(S.LOAN_TRANSACTIONS, ['Transaction ID', 'Loan Account ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'EMI Month', 'EMI Months', 'EMI Month Allocation Details', 'Principal Amount', 'Interest Amount', 'Legacy Interest Paid', 'Penalty Amount', 'Penalty Due', 'Total Amount', 'Receipt Number', 'Payment Mode', 'Bank/UPI Reference',
      'Verification Status', 'Verified By', 'Accounting Status', 'Accounting Reference', 'New Outstanding Principal', 'New Outstanding Interest', 'New Outstanding Penalty', 'Remarks']);
    const rowOf = function (r) { return txTable.records.find(function (x) { return x._rowNumber === r._rowNumber; }); }, penalty = num(p.loan, 'Outstanding Penalty');
    // Balances after the later entries; what changes the interest due now belongs to the latest one only.
    p.later.forEach(function (r0, i) {
      const r = rowOf(r0), last = i === p.later.length - 1, u = { 'Remarks': String(epfReadCell_(r, 'Remarks') || '') + ' | Balance after changed by ' + id + ' (payment ' + p.name + ')' }, np = epfReadCell_(r, 'New Outstanding Principal');
      if (np !== '' && np != null && isFinite(Number(np))) u['New Outstanding Principal'] = last ? p.principalAfter : Math.max(0, r2(Number(np) - s * p.toPrincipal));
      if (last) u['New Outstanding Interest'] = p.interestAfter;
      epfSetRecordFields_(txTable, r, u);
    });
    let txId = '', details = {};
    if (!p.back) {
      txId = epfNewId_('LTX');
      const own = p.later.length ? (function () {
        // The balance after it, as it would have been then: the first later entry's balance before it.
        const f = p.later[0], repaid = /disbursement/.test(epfNormalize_(epfReadCell_(f, 'Transaction Type'))) ? -num(f, 'Principal Amount') : num(f, 'Principal Amount'), np = epfReadCell_(f, 'New Outstanding Principal');
        return np === '' || np == null ? '' : Math.max(0, r2(Number(np) + repaid - p.toPrincipal));
      })() : p.principalAfter;
      const marker = e.sourceType === 'PAYMENT_INTIMATION' ? 'Payment Intimation: ' + e.sourceId + ' | ' : 'From ' + p.name + ' | ';
      epfAppendRecordUnlocked_(S.LOAN_TRANSACTIONS, { 'Transaction ID': txId, 'Loan Account ID': p.account, 'Member ID': p.memberId, 'Transaction Date': e.date, 'Transaction Type': 'Part Payment', 'EMI Month': '', 'EMI Months': '', 'EMI Month Allocation Details': '{}',
        'Principal Amount': p.toPrincipal, 'Interest Amount': p.toInterest, 'Legacy Interest Paid': p.legacy == null ? '' : p.legacy, 'Penalty Amount': 0, 'Penalty Due': 0, 'Total Amount': p.move, 'Receipt Number': journalId, 'Payment Mode': e.move.CASH ? 'Cash' : 'Bank', 'Bank/UPI Reference': e.reference,
        'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Accounting Status': 'POSTED', 'Accounting Reference': journalId, 'New Outstanding Principal': own, 'New Outstanding Interest': p.later.length ? '' : p.interestAfter, 'New Outstanding Penalty': penalty, 'Remarks': marker + note });
      epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': txId, 'Loan Account ID': p.account, 'Application ID': epfReadCell_(p.loan, 'Application ID') || '', 'Member ID': p.memberId, 'Loan Type': epfReadCell_(p.loan, 'Loan Type') || '', 'Entry Type': 'REPAYMENT', 'Transaction Date': e.date,
        'Principal Disbursed': 0, 'Principal Repaid': p.toPrincipal, 'Interest Paid': p.toInterest, 'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': p.move, 'Outstanding Principal After': own, 'Outstanding Interest After': p.later.length ? '' : p.interestAfter, 'Outstanding Penalty After': penalty,
        'Bank/UPI Reference': e.reference, 'Receipt Number': journalId, 'Verification Status': 'VERIFIED', 'Accounting Status': 'POSTED', 'Remarks': note }, true);
      details = { before: [p.principalBefore, p.interestBefore], after: [p.principalAfter, p.interestAfter], asOf: p.newAsOf && p.asOf ? epfRsDay_(p.asOf, 'yyyy-MM-dd') : '', addedInterest: p.addedInterest || 0, addedPrincipal: p.addedPrincipal || 0 };
      if (p.head) details.side = p.side.data;
    } else {
      txId = String(epfReadCell_(p.tx, 'Transaction ID')).trim();
      const f = { 'Verification Status': EPF_SL_BACK_, 'Accounting Status': 'REVERSED', 'EMI Month': '', 'EMI Months': '', 'EMI Month Allocation Details': '{}' };
      epfSetRecordFields_(txTable, rowOf(p.tx), Object.assign({ 'Remarks': addNote(rowOf(p.tx)) }, f));
      const ledger = epfReadTable_(S.LOAN_ACCOUNT_LEDGER, false), row = ledger.records.find(function (r) { return String(epfReadCell_(r, 'Ledger Entry ID') || '').trim() === txId; });
      if (row) epfSetRecordFields_(ledger, row, { 'Verification Status': EPF_SL_BACK_, 'Accounting Status': 'REVERSED', 'Remarks': addNote(row) });
    }
    const loans = epfEnsureColumns_(S.LOANS, ['Outstanding As Of Date', 'Loan Closure Date', 'Loan Closure Transaction ID', 'Loan Closure Reason', 'Loan Closed By']), loan = loans.records.find(function (r) { return r._rowNumber === p.loan._rowNumber; });
    const lf = { 'Outstanding Principal': p.principalAfter, 'Outstanding Interest': p.interestAfter };
    if (p.newAsOf) lf['Outstanding As Of Date'] = p.newAsOf;
    if (p.close) Object.assign(lf, { 'Loan Status': 'CLOSED', 'Loan Closure Date': e.date, 'Loan Closure Transaction ID': txId, 'Loan Closure Reason': 'Paid in full with money moved from payment ' + p.name + ' (' + id + ').', 'Loan Closed By': admin.userId });
    if (p.reopen) Object.assign(lf, { 'Loan Status': 'ACTIVE', 'Loan Closure Date': '', 'Loan Closure Transaction ID': '', 'Loan Closure Reason': '', 'Loan Closed By': '' });
    epfSetRecordFields_(loans, loan, lf);
    epfSlReceipts_(p, s, id, note, admin);
    epfAppendRecordUnlocked_(EPF_SL_SHEET_, { 'Correction ID': id, 'Member ID': p.memberId, 'Payment Journal ID': p.id, 'Payment ID': p.name, 'Payment Date': e.date, 'Payment Amount': epfSlMoney_(e), 'Put Back': p.back ? 'YES' : '', 'Shares Amount': p.share, 'Share Fee': p.fee,
      'Fee From Due': p.back ? 0 : p.feeDue, 'Fee Due Cancelled': p.back ? 0 : p.dueCancelled, 'To Principal': p.back ? 0 : p.toPrincipal, 'To Interest': p.back ? 0 : p.toInterest, 'Interest Shown': p.interest, 'Interest Given Back': p.back ? 0 : p.added,
      'Loan Account ID': p.account, 'Loan Transaction ID': txId, 'Journal Entry ID': journalId, 'Details': JSON.stringify(details), 'Request ID': requestId, 'Reason': reason, 'Corrected By': admin.userId, 'Corrected At': today, 'Other Head': p.head });
    epfCacheDirty_();
    return { success: true, message: 'Correction ' + id + ' posted (Journal ' + journalId + '). ' + p.text };
  } finally { lock.releaseLock(); }
}

// Receipts of a member payment: the share and fee lines get what stays, and the
// loan part its own lines (voided when put back). Others only get a note.
function epfSlReceipts_(p, s, id, note, admin) {
  const S = EPF_PORTAL_SHEETS, table = epfReadTable_(S.RECEIPTS, false), num = function (r) { return Number(epfReadCell_(r, 'Amount')) || 0; }, src = p.entry.sourceId;
  if (!table.sheet || !/^(PAYMENT_INTIMATION|ADMIN_RECEIPT)$/.test(p.entry.sourceType)) return;
  const own = p.entry.sourceType === 'ADMIN_RECEIPT', marker = 'Intimation ID: ' + src;
  const mine = table.records.filter(function (r) {
    if (!epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId)) return false;
    if (own) return String(epfReadCell_(r, 'Receipt Number') || '').trim() === src;
    const rem = String(epfReadCell_(r, 'Remarks') || ''), i = rem.indexOf(marker);
    return i >= 0 && !/[A-Za-z0-9-]/.test(rem.charAt(i + marker.length) || '');
  });
  const mark = function (r) { return String(epfReadCell_(r, 'Remarks') || '') + ' | ' + note; };
  if (own) { mine.forEach(function (r) { epfSetRecordFields_(table, r, { 'Remarks': mark(r) }); }); return; }
  if (!mine.length) return;
  [[['sharecontribution', 'sharecapital'], p.back ? Number(epfReadCell_(p.was, 'Shares Amount')) || 0 : p.share], [p.head ? [epfNormalize_(epfHmHead_(p.head).receipt)] : ['sharefee', 'sharefeeincome', 'sharefeedue'], p.back ? Number(epfReadCell_(p.was, 'Share Fee')) || 0 : p.fee]].forEach(function (x) {
    const r = x[1] ? mine.find(function (y) { return x[0].indexOf(epfNormalize_(epfReadCell_(y, 'Account Head'))) >= 0; }) : null;
    if (r) epfSetRecordFields_(table, r, { 'Amount': epfCbRound_(num(r) - s * x[1]), 'Remarks': mark(r) });
  });
  if (p.back) {
    mine.filter(function (r) { return /\(STL-/.test(String(epfReadCell_(r, 'Particulars') || '')) && !/void/i.test(String(epfReadCell_(r, 'Verification Status') || '')); }).forEach(function (r) { epfSetRecordFields_(table, r, { 'Verification Status': 'VOIDED', 'Accounting Status': 'REVERSED', 'Remarks': mark(r) }); });
    return;
  }
  const like = mine[0];
  [['Interest on Loan', p.toInterest], ['Loan Principal', p.toPrincipal]].forEach(function (x) {
    if (!x[1]) return;
    epfAppendRecordUnlocked_(S.RECEIPTS, { 'Receipt Number': epfNewId_('RCP'), 'Transaction Date': epfReadCell_(like, 'Transaction Date'), 'Member ID': p.memberId, 'Account Head': x[0], 'Particulars': x[0] + ', moved from the ' + (p.head ? p.side.label : 'share') + ' part of this payment (' + id + ')', 'Amount': x[1],
      'Payment Mode': epfReadCell_(like, 'Payment Mode'), 'Bank/UPI Reference': epfReadCell_(like, 'Bank/UPI Reference'), 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Accounting Status': 'POSTED', 'Remarks': marker + ' | ' + note });
  });
}
