/**
 * A payment recorded in the portal as a loan repayment, although some or all of
 * it was for shares and share fee (owner, 23-12-2026: "the amount paid for share
 * and share fee credited to loan account … be diverted to share account, is
 * there provision in admin-2"). Receipts in Tally up to 30-09-2026 are corrected
 * in ReceiptSplit.js; this is for payments from 01-10-2026.
 *
 * Any administrator prepares it, a different administrator approves it (Member
 * Cleanup Requests, action LOAN_TO_SHARES). The payment is not removed and
 * recorded again, so it also works when the loan has later payments:
 *  - One Journal entry on the payment's own date, no bank or cash in it:
 *    Dr Loans Receivable (and Interest Income) / Cr Share Capital, Share Fee
 *    Income (or Share Fee Receivable for a fee noted as due).
 *  - The amount comes off the principal first; only what is more than the
 *    principal of that payment comes off its interest (a loan receipt pays
 *    interest first, so a smaller receipt would have paid the same interest).
 *  - The loan payment, its ledger row, its receipts and the balances after it
 *    are put right; shares go to the share register.
 *  - Interest on the principal since the payment is shown, and added to the
 *    interest due only when ticked.
 * Moving 0 puts the payment back as it was. While something is moved, the
 * payment cannot be voided, removed or reallocated (epfLsRequireNotMoved_).
 * The other way round (shares to the loan) is SharesToLoan.js. input.head = another head
 * than shares and share fee, amount in `fee` (HeadMove.js).
 * Screen: LoanToSharesUI.html: Finance and Registers → Correct the Head, and at the
 * end of Mismatch & Duplicate Review.
 */
const EPF_LS_SHEET_ = 'Loan To Shares Corrections';
const EPF_LS_SOURCE_ = 'LOAN_TO_SHARES';
const EPF_LS_MOVED_ = 'MOVED_TO_SHARES';
const EPF_LS_HEADERS_ = ['Correction ID', 'Member ID', 'Payment Journal ID', 'Payment ID', 'Payment Date', 'Payment Amount', 'Put Back', 'Shares Amount', 'Share Fee',
  'Share Fee Due Settled', 'From Principal', 'From Interest', 'Interest Shown', 'Interest Added', 'Loan Account ID', 'Loan Transaction ID', 'Journal Entry ID', 'Details',
  'Request ID', 'Reason', 'Corrected By', 'Corrected At', 'Other Head'];

function epfLsIsPayment_(e) {
  return e.date >= EPF_CB_BOOK_START_ && !!e.memberId && ((e.move.PNB || 0) + (e.move.CASH || 0) + (e.move.KCC || 0)) > 0.005 &&
    /^(PAYMENT_INTIMATION|ADMIN_RECEIPT|CASHBANK_(MEMBER_)?RECEIPT)$/.test(e.sourceType) && epfLsCredit_(e, 'Loans Receivable') + epfLsCredit_(e, 'Interest Income') > 0.005;
}
function epfLsCredit_(e, account) {
  const want = epfNormalize_(account);
  return epfCbRound_(e.heads.reduce(function (s, h) { return s + (epfNormalize_(h.account) === want ? (h.side === 'Cr' ? h.amount : -h.amount) : 0); }, 0));
}

// The correction now standing on each payment (by its Journal entry), or none.
// Corrections whose own Journal entry was reversed (PNB reset) do not count.
function epfLsMoved_() {
  const out = Object.create(null);
  if (!epfFindSheet_(EPF_LS_SHEET_)) return out;
  const live = Object.create(null);
  epfCbJournalEntries_().forEach(function (e) { live[e.id] = true; });
  epfReadTable_(EPF_LS_SHEET_, false).records.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Payment Journal ID') || '').trim();
    if (!live[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()]) return;
    out[id] = String(epfReadCell_(r, 'Put Back')).toUpperCase() === 'YES' ? null : r;
  });
  return out;
}

// ids: Journal, payment or receipt numbers of a payment about to be reversed.
function epfLsRequireNotMoved_(ids) {
  const base = function (x) { return String(x || '').trim().replace(/-S\d+$/, ''); }, want = [].concat(ids).map(base).filter(Boolean), moved = epfLsMoved_(), other = epfSlMoved_(), heads = epfHmMoved_();
  Object.keys(heads).forEach(function (k) {
    const r = heads[k];
    if (r && (want.indexOf(k) >= 0 || want.indexOf(base(epfReadCell_(r, 'Payment ID'))) >= 0))
      throw new Error('The head of this entry was corrected (' + epfReadCell_(r, 'Correction ID') + '). Put that back first: ' + EPF_HM_SCREEN_ + '.');
  });
  Object.keys(other).forEach(function (k) {
    const r = other[k];
    if (r && (want.indexOf(k) >= 0 || want.indexOf(base(epfReadCell_(r, 'Payment ID'))) >= 0))
      throw new Error('Part of this payment was moved to the loan (' + epfReadCell_(r, 'Correction ID') + '). Put that back first: ' + EPF_HM_SCREEN_ + '.');
  });
  Object.keys(moved).forEach(function (k) {
    const r = moved[k];
    if (r && (want.indexOf(k) >= 0 || want.indexOf(base(epfReadCell_(r, 'Payment ID'))) >= 0))
      throw new Error('Part of this payment was moved from the loan to shares (' + epfReadCell_(r, 'Correction ID') + '). Put that back first: ' + EPF_HM_SCREEN_ + '.');
  });
}

function epfLsLoanTx_(records, entry) {
  const find = function (id) {
    return records.filter(function (r) {
      const rem = String(epfReadCell_(r, 'Remarks') || ''), i = rem.indexOf('Payment Intimation: ' + id), next = i < 0 ? '' : rem.charAt(i + 20 + id.length);
      return i >= 0 && (!next || /[\s|,.]/.test(next)) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), entry.memberId) && ['verified', epfNormalize_(EPF_LS_MOVED_)].indexOf(epfNormalize_(epfReadCell_(r, 'Verification Status'))) >= 0;
    });
  };
  if (entry.sourceType !== 'PAYMENT_INTIMATION') return null;
  const exact = find(entry.sourceId);
  if (exact.length > 1) throw new Error('More than one loan transaction belongs to payment ' + entry.sourceId + '.');
  return exact[0] || null;
}

// Payments of one member, or (no member) those whose amount looks like shares:
// the whole amount, or what is left after the EMI, is a multiple of ₹525.
function epfAdminLoanToSharesList(token, memberId) {
  try {
    epfAuditRun_(token, 'ANY', function (admin) { return admin; }); // the Audit Cell too
    const want = String(memberId || '').trim(), names = Object.create(null), emi = Object.create(null), moved = epfLsMoved_(), key = epfRsMemberKey_;
    epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (m) { names[key(epfReadCell_(m, 'Member ID'))] = String(epfReadCell_(m, 'Full Name') || '').trim(); });
    epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.forEach(function (r) { const v = Number(epfReadCell_(r, 'EMI Amount')) || 0; if (v && !epfIsFestivalLoan_(r)) emi[key(epfReadCell_(r, 'Member ID'))] = v; });
    const rows = epfCbJournalEntries_().filter(epfLsIsPayment_).filter(function (e) { return !want || epfMemberIdMatches_(e.memberId, want); }).map(function (e) {
      const total = epfCbRound_(epfLsCredit_(e, 'Loans Receivable') + epfLsCredit_(e, 'Interest Income')), m = moved[e.id], due = emi[key(e.memberId)] || 0;
      const sets = [total, due ? epfCbRound_(total - due) : 0].filter(function (v) { return v >= 525 && Math.abs(v / 525 - Math.round(v / 525)) < 1e-6; });
      const groups = sets.length ? Math.round(sets[sets.length - 1] / 525) : 0;
      return { id: e.id, sort: e.date.getTime(), memberId: e.memberId, name: names[key(e.memberId)] || '', date: epfRsDay_(e.date), payment: e.sourceId, reference: e.reference, by: e.move.CASH ? 'Cash' : 'Bank', loan: total, account: e.loanAccountId,
        suggest: !m && groups ? { share: groups * 500, fee: groups * 25 } : null,
        waiting: epfMtOpenCorrection_('LOAN_TO_SHARES', e.id, []),
        moved: m ? { id: String(epfReadCell_(m, 'Correction ID')), head: epfReadCell_(m, 'Other Head') ? epfHmHead_(epfReadCell_(m, 'Other Head')).label : '', share: Number(epfReadCell_(m, 'Shares Amount')) || 0, fee: Number(epfReadCell_(m, 'Share Fee')) || 0 } : null };
    }).filter(function (x) { return want || x.suggest || x.moved || x.waiting; }).sort(function (a, b) { return a.memberId.localeCompare(b.memberId) || a.sort - b.sort; });
    return { success: true, rows: rows };
  } catch (error) { return { success: false, message: error.message || 'The loan payments could not be read.' }; }
}

// input: { target: Journal entry of the payment, share, fee, charge }. Writes nothing.
function epfLsPlan_(input) {
  const r2 = epfCbRound_, m = epfRsMoney_, id = String(input.target || '').trim(), S = EPF_PORTAL_SHEETS, num = function (r, f) { return Number(epfReadCell_(r, f)) || 0; };
  const e = epfCbJournalEntries_().find(function (x) { return x.id === id; });
  if (!e || !epfLsIsPayment_(e)) throw new Error('Loan payment ' + (id || '') + ' was not found in the books, or it was reversed. Reload the list.');
  const amount = function (v, what) { const n = Number(v === '' || v == null ? 0 : v); if (!isFinite(n) || n < 0) throw new Error(what + ': enter 0 or more.'); return r2(n); };
  const was = epfLsMoved_()[id] || null, share = amount(input.share, 'Shares'), fee = amount(input.fee, 'Share fee'), move = r2(share + fee);
  const other = String(was ? epfReadCell_(was, 'Other Head') || '' : input.head || '').trim(); // not shares or share fee
  const p = { head: other, entry: e, id: id, memberId: e.memberId, share: share, fee: fee, move: move, back: !move, was: was, charge: !!input.charge, notes: [], interest: 0, added: 0, feeDue: 0 };
  if (p.back && !was) throw new Error('Enter how much of this payment was for shares and for the share fee.');
  if (!p.back && was) throw new Error('Part of this payment is already moved from the loan (' + epfReadCell_(was, 'Correction ID') + '). Put it back first (0 and 0), then enter the right amounts.');
  if (!p.back && epfHmMoved_()[id]) throw new Error('The head of this payment was corrected. Put that back first.');
  if (!p.back && epfSlMoved_()[id]) throw new Error('Part of this payment was moved to the loan. Put that back first.');
  if (Math.abs(share / 100 - Math.round(share / 100)) > 1e-6) throw new Error('Shares are ₹100 each, so the share amount must be a multiple of ₹100. Put the share fee in its own box.');
  const bal = epfShareBalance_(p.memberId), oldShare = was ? num(was, 'Shares Amount') : 0, oldFee = was ? num(was, 'Share Fee') : 0;
  p.shareChange = r2(share - oldShare); p.feeChange = r2(fee - oldFee);
  if (share && bal.openingSharesAsOfDate && bal.openingSharesAsOfDate >= e.date) throw new Error('The opening shares of this member are dated ' + epfRsDay_(bal.openingSharesAsOfDate) + ', after this payment, so the shares would not count. Put that date right first.');
  p.countBefore = bal.shares; p.countAfter = r2(bal.shares + p.shareChange / 100);
  if (p.countAfter < 0) throw new Error('The member no longer has the ' + oldShare / 100 + ' shares to put back.');
  const loanCr = epfLsCredit_(e, 'Loans Receivable'), interestCr = epfLsCredit_(e, 'Interest Income');
  if (!p.back) {
    if (move > r2(loanCr + interestCr) + 0.005) throw new Error('This payment put ' + m(loanCr + interestCr) + ' on the loan; ' + (other ? 'more than that cannot be moved' : 'shares and share fee together cannot be more') + '.');
    // A fee above ₹5 for each share moved is for shares taken before: it settles a due already noted.
    p.feeDue = other ? 0 : r2(Math.min(Math.max(0, fee - share * EPF_SHARE_FEE_PER_SHARE_ / 100), epfShareFeeDueOf_(p.memberId)));
    const short = r2(share * EPF_SHARE_FEE_PER_SHARE_ / 100 - fee);
    if (short > 0.005 && !other) p.notes.push('The share fee on these shares is ' + m(share * EPF_SHARE_FEE_PER_SHARE_ / 100) + '; ' + m(short) + ' is not in this payment. Add it as due in Cash & Bank → Balances → share fees.');
  } else p.feeDue = num(was, 'Share Fee Due Settled');

  const txTable = epfReadTable_(S.LOAN_TRANSACTIONS, false), tx = epfLsLoanTx_(txTable.records, e);
  if (e.sourceType === 'PAYMENT_INTIMATION' && !tx) throw new Error('The loan transaction of payment ' + e.sourceId + ' was not found, so the loan cannot be put right here.');
  p.tx = tx; p.account = e.loanAccountId || '';
  if (tx) {
    p.account = String(epfReadCell_(tx, 'Loan Account ID') || '').trim();
    const loan = epfReadTable_(S.LOANS, false).records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), p.account) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId); });
    if (!loan) throw new Error('Loan ' + p.account + ' is not in the Loans register.');
    const status = epfNormalize_(epfReadCell_(loan, 'Loan Status')), closed = !/^(active|open|disbursed)$/.test(status);
    if (closed && !String(epfReadCell_(loan, 'Loan Closure Transaction ID') || '').trim()) throw new Error('Loan ' + p.account + ' is ' + (epfReadCell_(loan, 'Loan Status') || 'not open') + ' (not closed by a payment), so its balance cannot be corrected here.');
    p.loan = loan; p.txDate = epfCbDate_(epfReadCell_(tx, 'Transaction Date')); p.asOf = epfCbDate_(epfReadCell_(loan, 'Outstanding As Of Date')); p.rate = num(loan, 'Annual Interest Rate');
    p.principalBefore = r2(num(loan, 'Outstanding Principal')); p.interestBefore = r2(num(loan, 'Outstanding Interest'));
    const order = function (r) { return [epfCbDate_(epfReadCell_(r, 'Transaction Date')), r._rowNumber]; }, own = order(tx);
    p.after = txTable.records.filter(function (r) {
      const o = order(r);
      return r === tx || (epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), p.account) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId) && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified' && o[0] && (o[0] > own[0] || (+o[0] === +own[0] && o[1] > own[1])));
    }).sort(function (a, b) { const x = order(a), y = order(b); return x[0] - y[0] || x[1] - y[1]; });
    if (!p.back) {
      p.fromPrincipal = r2(Math.min(move, num(tx, 'Principal Amount'))); p.fromInterest = r2(move - p.fromPrincipal);
      if (p.fromInterest > epfLoanTxInterestTaken_(tx) + 0.005) throw new Error('Only ' + m(num(tx, 'Principal Amount') + epfLoanTxInterestTaken_(tx)) + ' of this payment can be moved; the rest was late penalty or a legacy interest balance entered with the payment.');
      const days = p.asOf ? Math.max(0, Math.round((p.asOf - p.txDate) / 86400000)) : 0;
      p.interest = r2(p.fromPrincipal * p.rate / 100 * days / 365); p.added = p.charge ? p.interest : 0;
      p.principalChange = p.fromPrincipal; p.interestChange = r2(p.fromInterest + p.added); p.journalInterest = p.fromInterest;
      if (closed) { p.reopen = true; p.notes.push('The loan is closed; it is opened again with this balance.'); }
    } else {
      // What a later receipt has already taken as interest cannot come off the
      // interest due any more: that part comes off the principal instead.
      const sum = r2(num(was, 'From Interest') + num(was, 'Interest Added')), can = r2(Math.min(sum, p.interestBefore)), taken = r2(sum - can);
      p.fromPrincipal = num(was, 'From Principal'); p.fromInterest = num(was, 'From Interest'); p.added = num(was, 'Interest Added');
      p.principalChange = -r2(p.fromPrincipal + taken); p.interestChange = -can; p.journalInterest = r2(taken - p.fromInterest);
      // The later receipts that took it now show that part as principal.
      p.shift = Object.create(null);
      let left = taken;
      p.after.forEach(function (r) {
        if (r === tx || !(left > 0.004) || /disbursement/.test(epfNormalize_(epfReadCell_(r, 'Transaction Type')))) return;
        const x = r2(Math.min(left, Math.max(0, num(r, 'Interest Amount') - num(r, 'Legacy Interest Paid')))); if (x) { p.shift[r._rowNumber] = x; left = r2(left - x); }
      });
      if (left > 0.05) throw new Error('The interest of this payment cannot be put back: ' + m(left) + ' of it is not found in the later receipts of loan ' + p.account + '.');
      if (taken) p.notes.push(m(taken) + ' of the interest was already paid by a later receipt; it comes off the principal instead.');
    }
    p.principalAfter = r2(p.principalBefore + p.principalChange); p.interestAfter = r2(p.interestBefore + p.interestChange);
    if (p.principalAfter < 0) throw new Error('Loan ' + p.account + ' has only ' + m(p.principalBefore) + ' principal left, so ' + m(-p.principalChange) + ' cannot be put back on it. The Society has to decide what happens with the difference.');
  } else {
    // Office receipt or a receipt credited to the loan ledger as in Tally: no
    // loan record was changed by it, so only the books and the ledger row are.
    p.fromPrincipal = p.back ? num(was, 'From Principal') : r2(Math.min(move, loanCr)); p.fromInterest = p.back ? num(was, 'From Interest') : r2(move - p.fromPrincipal);
    p.principalChange = p.back ? -p.fromPrincipal : p.fromPrincipal; p.interestChange = 0; p.journalInterest = p.back ? -p.fromInterest : p.fromInterest;
    p.notes.push('This payment is not on a loan record of the portal, so only the books' + (e.sourceType === 'ADMIN_RECEIPT' ? '' : ' and the loan ledger') + ' are corrected.');
  }
  if (other) {
    p.side = p.back ? epfHmSideBack_(e, p.memberId, (JSON.parse(String(epfReadCell_(was, 'Details') || '{}')) || {}).side || {}) : epfHmSide_(e, p.memberId, other, fee, input);
    p.notes = p.notes.concat(p.side.notes);
  }
  // Journal lines, + = credit.
  p.lines = [['Loans Receivable', -r2((p.back ? -move - (oldShare + oldFee) : move) - p.journalInterest)], ['Interest Income', -p.journalInterest], ['Share Capital', p.shareChange],
    ['Share Fee Income', p.back ? -r2(oldFee - p.feeDue) : r2(fee - p.feeDue)], [EPF_SHARE_FEE_DUE_ACCOUNT_, p.back ? -p.feeDue : p.feeDue]].filter(function (x) { return Math.abs(x[1]) > 0.004; });
  if (other) p.lines = p.lines.slice(0, 2).filter(function (x) { return /^(Loans Receivable|Interest Income)$/.test(x[0]); }).concat(p.side.lines);

  const whole = r2(loanCr + interestCr), sign = function (n) { return (n < 0 ? '−' : '+') + m(Math.abs(n)); };
  p.rows = [['This payment on the loan', m(whole - oldShare - oldFee), m(whole - move)], ['Shares from this payment', m(oldShare), m(share)], ['Share fee from this payment', m(oldFee), m(fee)], ['Number of shares of the member', String(p.countBefore), String(p.countAfter)]];
  if (other) p.rows = [p.rows[0], [p.side.label + ' from this payment', m(oldFee), m(fee)]].concat(p.side.rows);
  if (p.loan) p.rows.push(['Loan principal due (' + p.account + ')', m(p.principalBefore), m(p.principalAfter)], ['Loan interest due', m(p.interestBefore), m(p.interestAfter)]);
  const name = e.sourceType === 'PAYMENT_INTIMATION' || e.sourceType === 'ADMIN_RECEIPT' ? e.sourceId : e.id;
  p.name = name;
  p.text = (p.back ? 'Put back: payment ' : 'Payment ') + name + ' of ' + epfRsDay_(e.date) + (e.reference ? ' (reference ' + e.reference + ')' : '') + ', ' + m(whole) + ' recorded on the loan. ' +
    (p.back ? m(oldShare + oldFee) + ' goes back from ' + (other ? p.side.label : 'shares and share fee') + ' to the loan.' : other ? 'Of this ' + m(fee) + ' was for: ' + p.side.label + '; ' : 'Of this ' + m(share) + ' was for shares and ' + m(fee) + ' for the share fee; ' + m(whole - move) + ' stays on the loan.') +
    ' Bank and cash do not change.' + (other ? '' : ' Shares ' + p.countBefore + ' → ' + p.countAfter + '.') +
    (p.loan ? ' Loan ' + p.account + ': principal ' + m(p.principalBefore) + ' → ' + m(p.principalAfter) + ', interest due ' + m(p.interestBefore) + ' → ' + m(p.interestAfter) + '.' : '') +
    (p.interest ? ' Interest on ' + m(p.fromPrincipal) + ' from ' + epfRsDay_(p.txDate) + ' to ' + epfRsDay_(p.asOf) + ' is ' + m(p.interest) + ': ' + (p.charge ? 'added to the interest due.' : 'not charged.') : '') +
    (p.notes.length ? ' Note: ' + p.notes.join(' ') : '');
  p.key = JSON.stringify([id, share, fee, p.charge, p.principalBefore, p.interestBefore, p.interest, p.countBefore, p.lines, was ? String(epfReadCell_(was, 'Correction ID')) : '', (p.after || []).length, tx ? [num(tx, 'Principal Amount'), num(tx, 'Interest Amount')] : ''].concat(other ? [other, p.side.data] : []));
  return p;
}

function epfAdminLoanToSharesPreview(token, input) {
  try {
    epfAuditRun_(token, 'ANY', function (admin) { return admin; }); // the Audit Cell too
    const p = epfLsPlan_(input || {});
    return { success: true, rows: p.rows, interest: p.interest, rate: p.rate || 0, onAmount: p.fromPrincipal, from: p.txDate ? epfRsDay_(p.txDate) : '', asOf: p.asOf ? epfRsDay_(p.asOf) : '', charge: p.charge, notes: p.notes, text: p.text };
  } catch (error) { return { success: false, message: error.message || 'The correction could not be worked out.' }; }
}

// EMI months of the payment after `less` is taken off it: money beyond whole
// EMIs goes first, then the latest month; a month short of its EMI does not count.
function epfLsTrimMonths_(tx, paidNow) {
  let a = {};
  try { a = JSON.parse(String(epfReadCell_(tx, 'EMI Month Allocation Details') || '{}')) || {}; } catch (ignore) { a = {}; }
  const keys = Object.keys(a).filter(function (k) { return /^\d{4}-\d{2}$/.test(k); }).sort(), had = keys.length;
  let sum = epfCbRound_(keys.reduce(function (s, k) { return s + (Number(a[k]) || 0); }, 0));
  while (keys.length && sum > paidNow + 0.5) { const k = keys.pop(); sum = epfCbRound_(sum - (Number(a[k]) || 0)); delete a[k]; }
  if (!had || keys.length === had) return {};
  const f = { 'EMI Month': keys[0] || '', 'EMI Months': keys.join(', '), 'EMI Month Allocation Details': JSON.stringify(a) };
  if (!keys.length) f['Transaction Type'] = 'Part Payment';
  return f;
}

// Carried out only from an approved request (epfAdminDecideCleanup).
function epfLsApply_(admin, input, reason, requestId) {
  if (!EPF_MT_APPROVING_) throw new Error('This correction needs the approval of a second administrator.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const p = epfLsPlan_(input), S = EPF_PORTAL_SHEETS, r2 = epfCbRound_, num = function (r, f) { return Number(epfReadCell_(r, f)) || 0; }, e = p.entry, s = p.back ? -1 : 1;
    if (p.key !== String(input.key)) throw new Error('The records changed since this was prepared. Prepare it again.');
    const id = epfNewId_('LTS'), note = id + ' ' + epfRsDay_(new Date()) + ': ' + (p.back ? 'put back from ' + (p.head ? p.side.label : 'shares') + ' to the loan' : p.head ? epfRsMoney_(p.fee) + ' (' + p.side.label + ') moved out of this payment' : epfRsMoney_(p.share) + ' shares and ' + epfRsMoney_(p.fee) + ' share fee moved out of this payment');
    const addNote = function (r) { return String(epfReadCell_(r, 'Remarks') || '') + ' | ' + note; };
    if (!epfFindSheet_(EPF_LS_SHEET_)) {
      const sheet = epfGetSpreadsheet_().insertSheet(EPF_LS_SHEET_);
      sheet.getRange(1, 1, 1, EPF_LS_HEADERS_.length).setValues([EPF_LS_HEADERS_]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    epfEnsureColumns_(EPF_LS_SHEET_, EPF_LS_HEADERS_);
    const journalId = epfJournalPost_({ sourceType: EPF_LS_SOURCE_, sourceId: id, memberId: p.memberId, loanAccountId: p.account, date: e.date, reference: e.reference, paymentMode: 'Administrator adjustment', preparedBy: admin.userId,
      description: (p.back ? 'Put back to the loan: payment ' : (p.head ? p.side.label : 'Shares and share fee') + ' in loan payment ') + p.name + ': ' + reason,
      lines: p.lines.map(function (x) { return { accountName: x[0], debit: x[1] < 0 ? -x[1] : 0, credit: x[1] > 0 ? x[1] : 0 }; }) }, true);
    if (p.shareChange) {
      epfEnsureColumns_(S.SHARE_TRANSACTIONS, ['Transaction ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Number of Shares', 'Share Value', 'Total Amount', 'Receipt Number', 'Verification Status', 'Verified By', 'Remarks']);
      epfAppendRecordUnlocked_(S.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-' + id, 'Member ID': p.memberId, 'Transaction Date': e.date, 'Transaction Type': p.back ? 'Share Correction (withdrawal)' : 'Purchase', 'Number of Shares': Math.abs(p.shareChange) / 100, 'Share Value': 100,
        'Total Amount': Math.abs(p.shareChange), 'Payment Mode': e.move.CASH ? 'Cash' : 'Bank', 'Bank/UPI Reference': e.reference, 'Receipt Number': journalId, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': 'Payment ' + p.name + ' · ' + note });
    }
    let details = {};
    if (p.back) { try { details = JSON.parse(String(epfReadCell_(p.was, 'Details') || '{}')); } catch (ignore) { details = {}; } }

    if (p.head) { epfHmSideApply_(admin, p.side, { e: e, memberId: p.memberId, id: id, note: note, journalId: journalId }); if (!p.back) details.side = p.side.data; }

    if (p.tx) {
      const table = epfReadTable_(S.LOAN_TRANSACTIONS, true), txId = String(epfReadCell_(p.tx, 'Transaction ID') || '').trim(), rowOf = function (r) { return table.records.find(function (x) { return x._rowNumber === r._rowNumber; }); };
      const tx = rowOf(p.tx), total = r2(num(tx, 'Total Amount') - s * (p.back ? num(p.was, 'Shares Amount') + num(p.was, 'Share Fee') : p.move)), interest = r2(num(tx, 'Interest Amount') - s * p.fromInterest);
      const f = { 'Principal Amount': r2(num(tx, 'Principal Amount') - s * p.fromPrincipal), 'Interest Amount': interest, 'Total Amount': total };
      const kept = ['Transaction Type', 'EMI Month', 'EMI Months', 'EMI Month Allocation Details', 'Legacy Interest Paid'], text = function (r, k) { const v = epfReadCell_(r, k); return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM') : (v == null ? '' : v); };
      if (!p.back) {
        if (num(tx, 'Legacy Interest Paid') > interest) f['Legacy Interest Paid'] = interest;
        Object.assign(f, epfLsTrimMonths_(tx, r2(total - num(tx, 'Penalty Amount') - (f['Legacy Interest Paid'] == null ? num(tx, 'Legacy Interest Paid') : f['Legacy Interest Paid']))));
        details.before = {}; details.after = {};
        kept.forEach(function (k) { if (f[k] == null) return; details.before[k] = text(tx, k); details.after[k] = f[k]; });
        if (!(total > 0.005)) { f['Verification Status'] = EPF_LS_MOVED_; f['Accounting Status'] = 'REVERSED'; }
      } else {
        // The EMI months come back only when nobody changed them in between.
        const b = details.before || {}, a = details.after || {};
        if (Object.keys(a).every(function (k) { return String(text(tx, k)) === String(a[k]); })) Object.assign(f, b);
        f['Verification Status'] = 'VERIFIED'; f['Accounting Status'] = 'POSTED';
      }
      const change = { principal: p.principalChange, interest: p.interestChange }, last = p.after[p.after.length - 1], shifted = p.shift || {};
      let taken = 0; // interest of later receipts turned into principal so far
      p.after.forEach(function (r0) {
        const r = rowOf(r0), u = r0 === p.tx ? Object.assign({}, f) : {}, isLast = r0 === last, np = epfReadCell_(r, 'New Outstanding Principal'), ni = epfReadCell_(r, 'New Outstanding Interest');
        // Interest charged or already taken since the payment belongs to the latest balance only.
        const x = shifted[r._rowNumber] || 0; taken = r2(taken + x);
        if (x) {
          const to = { 'Interest Amount': r2(num(r, 'Interest Amount') - x), 'Principal Amount': r2(num(r, 'Principal Amount') + x) };
          Object.assign(u, to);
          epfLsShiftLedger_(String(epfReadCell_(r, 'Transaction ID') || '').trim(), x, id);
        }
        const dp = isLast ? change.principal : r2(s * p.fromPrincipal - taken), di = isLast ? change.interest : r2(s * p.fromInterest + taken);
        if (np !== '' && np != null && isFinite(Number(np))) u['New Outstanding Principal'] = Math.max(0, r2(Number(np) + dp));
        if (ni !== '' && ni != null && isFinite(Number(ni))) u['New Outstanding Interest'] = Math.max(0, r2(Number(ni) + di));
        u.Remarks = r0 === p.tx ? addNote(r) : String(epfReadCell_(r, 'Remarks') || '') + ' | Balance after changed by ' + id + ' (payment ' + p.name + ')';
        epfSetRecordFields_(table, r, u);
      });
      const loans = epfReadTable_(S.LOANS, true), loan = loans.records.find(function (r) { return r._rowNumber === p.loan._rowNumber; });
      const lf = { 'Outstanding Principal': p.principalAfter, 'Outstanding Interest': p.interestAfter };
      if (p.reopen) Object.assign(lf, { 'Loan Status': 'ACTIVE', 'Loan Closure Date': '', 'Loan Closure Transaction ID': '', 'Loan Closure Reason': '', 'Loan Closed By': '' });
      epfSetRecordFields_(loans, loan, lf);
      epfLsLedgerRow_(function (r) { return String(epfReadCell_(r, 'Ledger Entry ID') || '').trim() === txId; }, p, s, addNote, f);
      const pi = [e.sourceId, e.sourceId.replace(/-S\d+$/, '')], alloc = epfReadTable_(S.PAYMENT_ALLOCATIONS, false);
      const row = pi.map(function (x) { return (alloc.records || []).find(function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === x; }); }).filter(Boolean)[0];
      if (row) epfSetRecordFields_(alloc, row, { 'Principal Amount': r2(num(row, 'Principal Amount') - s * p.fromPrincipal), 'Interest Amount': r2(num(row, 'Interest Amount') - s * p.fromInterest), 'Remarks': addNote(row) });
    } else if (e.sourceType !== 'ADMIN_RECEIPT') {
      epfLsLedgerRow_(function (r) { return String(epfReadCell_(r, 'Receipt Number') || '').trim() === e.id; }, p, s, addNote, {});
    }
    epfLsReceipts_(p, s, id, note, admin);
    epfAppendRecordUnlocked_(EPF_LS_SHEET_, { 'Correction ID': id, 'Member ID': p.memberId, 'Payment Journal ID': p.id, 'Payment ID': p.name, 'Payment Date': e.date, 'Payment Amount': r2(epfLsCredit_(e, 'Loans Receivable') + epfLsCredit_(e, 'Interest Income')), 'Put Back': p.back ? 'YES' : '',
      'Shares Amount': p.share, 'Share Fee': p.fee, 'Share Fee Due Settled': p.back ? 0 : p.feeDue, 'From Principal': p.back ? 0 : p.fromPrincipal, 'From Interest': p.back ? 0 : p.fromInterest, 'Interest Shown': p.interest, 'Interest Added': p.back ? 0 : p.added,
      'Loan Account ID': p.account, 'Loan Transaction ID': p.tx ? epfReadCell_(p.tx, 'Transaction ID') : '', 'Journal Entry ID': journalId, 'Details': JSON.stringify(p.back ? {} : details), 'Request ID': requestId, 'Reason': reason, 'Corrected By': admin.userId, 'Corrected At': new Date(), 'Other Head': p.head });
    epfCacheDirty_();
    return { success: true, message: 'Correction ' + id + ' posted (Journal ' + journalId + '). ' + p.text };
  } finally { lock.releaseLock(); }
}

function epfLsLedgerRow_(test, p, s, addNote, txFields) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, false), row = (table.records || []).find(test), num = function (f) { return Number(epfReadCell_(row, f)) || 0; }, r2 = epfCbRound_;
  if (!row) { if (p.tx) return; throw new Error('The loan ledger row of ' + p.name + ' was not found.'); }
  const f = { 'Principal Repaid': r2(num('Principal Repaid') - s * p.fromPrincipal), 'Interest Paid': r2(num('Interest Paid') - s * p.fromInterest), 'Total Amount': r2(num('Total Amount') - s * (p.fromPrincipal + p.fromInterest)), 'Remarks': addNote(row) };
  ['Principal', 'Interest'].forEach(function (k) { const c = 'Outstanding ' + k + ' After', v = epfReadCell_(row, c); if (p.tx && v !== '' && v != null) f[c] = Math.max(0, r2(Number(v) + s * p['from' + k])); });
  if (txFields['Verification Status']) f['Verification Status'] = txFields['Verification Status'];
  epfSetRecordFields_(table, row, f);
}

function epfLsShiftLedger_(txId, amount, id) {
  const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, false), row = (table.records || []).find(function (r) { return String(epfReadCell_(r, 'Ledger Entry ID') || '').trim() === txId; });
  if (row) epfSetRecordFields_(table, row, { 'Interest Paid': epfCbRound_((Number(epfReadCell_(row, 'Interest Paid')) || 0) - amount), 'Principal Repaid': epfCbRound_((Number(epfReadCell_(row, 'Principal Repaid')) || 0) + amount),
    'Remarks': String(epfReadCell_(row, 'Remarks') || '') + ' | ' + epfRsMoney_(amount) + ' of the interest is principal now (' + id + ')' });
}

// Receipts of the payment: interest and principal lines get the right amounts,
// and the shares and the share fee get their own lines (voided when put back).
function epfLsReceipts_(p, s, id, note, admin) {
  const S = EPF_PORTAL_SHEETS, table = epfReadTable_(S.RECEIPTS, false), num = function (r) { return Number(epfReadCell_(r, 'Amount')) || 0; }, src = p.entry.sourceId;
  if (!table.sheet || !/^(PAYMENT_INTIMATION|ADMIN_RECEIPT)$/.test(p.entry.sourceType)) return;
  const own = p.entry.sourceType === 'ADMIN_RECEIPT', marker = 'Intimation ID: ' + src;
  const mine = table.records.filter(function (r) {
    if (!epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId)) return false;
    if (own && String(epfReadCell_(r, 'Receipt Number') || '').trim() === src) return true;
    const rem = String(epfReadCell_(r, 'Remarks') || ''), i = rem.indexOf(marker);
    return !own && i >= 0 && !/[A-Za-z0-9-]/.test(rem.charAt(i + marker.length) || '');
  });
  if (!mine.length) return;
  const mark = function (r) { return String(epfReadCell_(r, 'Remarks') || '') + ' | ' + note; };
  if (own) { mine.forEach(function (r) { epfSetRecordFields_(table, r, { 'Remarks': mark(r) }); }); return; }
  [['Loan Principal', p.fromPrincipal], ['Interest on Loan', p.fromInterest]].forEach(function (x) {
    const r = x[1] ? mine.find(function (y) { return epfNormalize_(epfReadCell_(y, 'Account Head')) === epfNormalize_(x[0]); }) : null;
    if (r) epfSetRecordFields_(table, r, { 'Amount': epfCbRound_(num(r) - s * x[1]), 'Remarks': mark(r) });
  });
  if (p.back) {
    mine.filter(function (r) { return /\bLTS-/.test(String(epfReadCell_(r, 'Particulars') || '')); }).forEach(function (r) { epfSetRecordFields_(table, r, { 'Verification Status': 'VOIDED', 'Accounting Status': 'REVERSED', 'Remarks': mark(r) }); });
    return;
  }
  const like = mine[0];
  [['Share Contribution', p.share], [p.head ? epfHmHead_(p.head).receipt : 'Share Fee', p.fee]].forEach(function (x) {
    if (!x[1]) return;
    epfAppendRecordUnlocked_(S.RECEIPTS, { 'Receipt Number': epfNewId_('RCP'), 'Transaction Date': epfReadCell_(like, 'Transaction Date'), 'Member ID': p.memberId, 'Account Head': x[0], 'Particulars': x[0] + ', moved from the loan part of this payment (' + id + ')', 'Amount': x[1],
      'Payment Mode': epfReadCell_(like, 'Payment Mode'), 'Bank/UPI Reference': epfReadCell_(like, 'Bank/UPI Reference'), 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Accounting Status': 'POSTED', 'Remarks': marker + ' | ' + note });
  });
}

// Corrections made on these Journal entries (they go with them in a PNB reset).
function epfLsEntriesOf_(entries, entryIds) {
  if (!epfFindSheet_(EPF_LS_SHEET_)) return [];
  const mine = Object.create(null);
  epfReadTable_(EPF_LS_SHEET_, false).records.forEach(function (r) { if (entryIds[String(epfReadCell_(r, 'Payment Journal ID') || '').trim()]) mine[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()] = true; });
  return entries.filter(function (e) { return e.sourceType === EPF_LS_SOURCE_ && mine[e.id]; });
}
