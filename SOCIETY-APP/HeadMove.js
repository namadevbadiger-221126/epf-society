/**
 * Any receipt or payment put under its correct head (owner, 26-12-2026: "move from
 * shares to loan and loans to share only not enough other receipts and payment also
 * want to fix due to earlier insufficient option").
 *
 * One screen (LoanToSharesUI.html, action admin-payment-move) for every receipt and
 * payment recorded from 01-10-2026. From the loan: LoanToShares.js; to the loan:
 * SharesToLoan.js (both take any other head as input.head); every other pair, and
 * money paid out, is worked out here. Any administrator prepares it, a different
 * administrator or the Audit Cell approves it (Member Cleanup Requests, action
 * HEAD_MOVE). One Journal entry on the date of the receipt, no bank or cash in it.
 *
 * What goes with a head (epfHmSide_): shares → share register; share fee → the fee
 * noted as due is settled first; processing fee → the loan application; money kept
 * for the member → its credit; loan paid out → the member's loan. One correction
 * stands on an entry at a time; "Put back" undoes it.
 * Where a move is not possible the screen says why (EPF_HM_HEADS_ noTo / noFrom,
 * epfHmWhy_). Add a new head there, never a second screen.
 */
const EPF_HM_SHEET_ = 'Head Corrections';
const EPF_HM_SOURCE_ = 'HEAD_CORRECTION';
const EPF_HM_ACTIONS_ = ['LOAN_TO_SHARES', 'SHARES_TO_LOAN', 'HEAD_MOVE'];
const EPF_HM_HEADERS_ = ['Correction ID', 'Member ID', 'Payment Journal ID', 'Payment ID', 'Payment Date', 'Payment Amount', 'Put Back', 'From Head', 'To Head', 'Amount', 'Journal Entry ID', 'Details', 'Request ID', 'Reason', 'Corrected By', 'Corrected At'];
const EPF_HM_SCREEN_ = 'Finance and Registers → Correct the Head of a Receipt or Payment';

// key, words, Journal account, in / out (money received / paid), member (needs one).
const EPF_HM_HEADS_ = [
  { key: 'LOAN', label: 'Loan repayment (interest first, then principal)', receipt: 'Loan Principal', in: true, member: true },
  { key: 'SHARES', label: 'Share contribution', account: 'Share Capital', receipt: 'Share Contribution', in: true, out: true, member: true },
  { key: 'SHAREFEE', label: 'Share fee', account: 'Share Fee Income', receipt: 'Share Fee', in: true, member: true },
  { key: 'PROCFEE', label: 'Loan processing fee', account: 'Loan Processing Fee Income', receipt: 'Loan Processing Fee', in: true, member: true },
  { key: 'MEMBERFEE', label: 'Membership (entry) fee', account: 'Membership Fee Income', receipt: 'Membership Fee', in: true, member: true },
  { key: 'DEPOSIT', label: 'Fixed deposit of the member', account: 'Member Fixed Deposits', in: true, out: true, member: true },
  { key: 'LOANOUT', label: 'Loan paid to the member', account: 'Loans Receivable', out: true, member: true },
  { key: 'PENALTY', label: 'Late penalty', account: 'Penalty Income', in: true, noTo: 'Late penalty is never taken out of another payment. The member first asks for a waiver; what the Society decides is then paid as a separate payment (Payment Verification).',
    noFrom: 'Late penalty taken from a payment goes to the loan only: Payment Verification → Late penalty taken from payments → Move to loan EMI.' },
  { key: 'DOCPENALTY', label: 'Charge for late loan documents', account: 'Document Delay Penalty Income', in: true, noTo: 'This charge is decided first (Payment Verification → Late loan documents: waiver requests) and then paid as a separate payment.',
    noFrom: 'The Society decided this charge and the loan application shows it as paid. Void the payment in Payment Verification if it was not for the charge.' },
  { key: 'KEPT', label: 'Part payment kept for the member', in: true, noTo: 'Money is kept for a member only when a new payment is less than the full amount. A payment already recorded goes to the head it was for.' },
  { key: 'BANKCASH', label: 'Cash, PNB or KCC', in: true, out: true, noTo: 'Bank is proved by the statement and cash by the Cash Book, so they are not changed here. If cash was recorded as bank (or the other way), remove the entry in Cash & Bank and record it again.' },
  { key: 'WRONGMEMBER', label: 'Another member (it belongs to someone else)', in: true, out: true, member: true }
];

function epfHmHead_(key) {
  const k = String(key || '').trim(), found = EPF_HM_HEADS_.find(function (h) { return h.key === k; });
  if (found) return found;
  if (k.indexOf('A:') !== 0 || !k.slice(2)) throw new Error('Choose the head from the list.');
  const account = k.slice(2), kept = account.match(/^Member Payment Credits - (.+)$/);
  const own = { 'Loan Principal': 'Loan principal (office receipt, not on the loan record)', 'Interest on Loan': 'Interest on loan (office receipt, not on the loan record)', 'Share Contribution': 'Share contribution (office receipt, not in the share register)',
    'Share Fee': 'Share fee (office receipt)', 'Advance Payment': 'Loan or advance paid (office voucher, not on the loan record)' }[account];
  return { key: k, label: kept ? 'Part payment kept for the member: ' + kept[1] : own || account, account: account, receipt: kept ? 'Member Payment Credit: ' + kept[1] : account, kept: kept ? kept[1] : '' };
}

// The heads one can choose for money received (1) or paid (-1).
function epfHmHeadList_(dir) {
  const out = EPF_HM_HEADS_.filter(function (h) { return dir > 0 ? h.in : h.out; }).map(function (h) { return { key: h.key, label: h.label, why: h.noTo || '', member: !!h.member }; });
  const more = (dir > 0 ? ['Interest on Bank Deposits', 'Other Incomes'] : EPF_CB_EXPENSE_HEADS_).concat(['PNB FD Account', 'Suspense Account']);
  const open = out.filter(function (h) { return !h.why; }), shut = out.filter(function (h) { return h.why; });
  return open.concat(more.map(function (a) { return { key: 'A:' + a, label: a, why: '', member: false }; }), shut);
}

function epfHmMoney_(e) { return epfCbRound_((e.move.PNB || 0) + (e.move.CASH || 0) + (e.move.KCC || 0)); }
function epfHmName_(e) { return /^(PAYMENT_INTIMATION|ADMIN_RECEIPT|ADMIN_PAYMENT)$/.test(e.sourceType) ? e.sourceId : e.id; }

// Why an entry cannot be corrected here ('' = it can).
function epfHmWhy_(e) {
  const t = e.sourceType, money = epfHmMoney_(e);
  if (e.date < EPF_CB_BOOK_START_) return 'It is dated before 01-10-2026 and belongs to the Tally history. A Tally receipt divided wrongly is corrected in Mismatch & Duplicate Review.';
  if (/^CASHBANK_(CONTRA|CASH_DEPOSIT|CASH_WITHDRAWAL)$/.test(t) || Math.abs(money) < 0.005) return 'Money between the Society’s own cash and bank accounts has no head. If it is wrong, remove it in Cash & Bank and record it again.';
  if (t === 'LOAN_DISBURSEMENT' || (t === 'PNB_RESTORED_PAYOUT' && !epfMxIsBankLoan_(e))) return 'This is the payout of a loan sanctioned in the portal. It belongs to that loan application and has no other head.';
  if (t === 'NEW_MEMBERSHIP_PAYMENT') return 'This is the joining payment of a new member. It is corrected with the membership application.';
  if (t === 'CASHBANK_HELD_CASH') return 'This entry completes a part payment. Remove it in Cash & Bank; the kept part comes back and can then be corrected.';
  if (!/^(PAYMENT_INTIMATION|ADMIN_RECEIPT|ADMIN_PAYMENT|CASHBANK_(MEMBER_)?RECEIPT|CASHBANK_PAYMENT|CASHBANK_EXPENSE|CASHBANK_LOAN_PAID|PNB_RESTORED_PAYOUT)$/.test(t)) return 'It was made by another routine of the portal (' + t + ') and is corrected there.';
  return '';
}

// What the entry is recorded under: [{ key, label, amount, why }].
function epfHmParts_(e) {
  const dir = epfHmMoney_(e) < 0 ? -1 : 1, out = [], add = function (key, credit) {
    const amount = epfCbRound_(credit * dir);
    if (amount > 0.005) { const h = epfHmHead_(key); out.push({ key: key, label: h.label, amount: amount, why: h.noFrom || '' }); }
  };
  if (dir > 0) add('LOAN', epfLsCredit_(e, 'Loans Receivable') + epfLsCredit_(e, 'Interest Income')); else add('LOANOUT', epfLsCredit_(e, 'Loans Receivable'));
  add('SHARES', epfSlShares_(e)); add('SHAREFEE', epfSlFee_(e));
  const done = ['Loans Receivable', 'Interest Income', 'Share Capital', 'Share Fee Income', EPF_SHARE_FEE_DUE_ACCOUNT_].map(epfNormalize_);
  e.heads.forEach(function (h) {
    const k = epfNormalize_(h.account);
    if (done.indexOf(k) >= 0) return;
    done.push(k);
    const known = EPF_HM_HEADS_.find(function (x) { return x.account && epfNormalize_(x.account) === k; });
    add(known ? known.key : 'A:' + h.account, epfLsCredit_(e, h.account));
  });
  return out;
}

/* ---------------- The correction standing on an entry ---------------- */

function epfHmMoved_() {
  const out = Object.create(null), live = Object.create(null);
  if (!epfFindSheet_(EPF_HM_SHEET_)) return out;
  epfCbJournalEntries_().forEach(function (e) { live[e.id] = true; });
  epfReadTable_(EPF_HM_SHEET_, false).records.forEach(function (r) {
    if (!live[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()]) return;
    out[String(epfReadCell_(r, 'Payment Journal ID') || '').trim()] = String(epfReadCell_(r, 'Put Back')).toUpperCase() === 'YES' ? null : r;
  });
  return out;
}

function epfHmStandings_() {
  const a = epfLsMoved_(), b = epfSlMoved_(), c = epfHmMoved_(), m = epfRsMoney_;
  const sum = function (r) { return epfCbRound_((Number(epfReadCell_(r, 'Shares Amount')) || 0) + (Number(epfReadCell_(r, 'Share Fee')) || 0)); };
  return function (id) {
    const r = a[id] || b[id] || c[id];
    if (!r) return null;
    const kind = a[id] ? 'LOAN_TO_SHARES' : b[id] ? 'SHARES_TO_LOAN' : 'HEAD_MOVE', other = String(epfReadCell_(r, 'Other Head') || '').trim(), word = other ? epfHmHead_(other).label : 'shares and share fee';
    return { kind: kind, row: r, id: String(epfReadCell_(r, 'Correction ID')), memberId: String(epfReadCell_(r, 'Member ID') || '').trim(),
      text: kind === 'HEAD_MOVE' ? m(epfReadCell_(r, 'Amount')) + ' from ' + epfHmHead_(epfReadCell_(r, 'From Head')).label + ' to ' + epfHmHead_(epfReadCell_(r, 'To Head')).label
        : kind === 'LOAN_TO_SHARES' ? m(sum(r)) + ' from the loan to ' + word : m(sum(r)) + ' from ' + word + ' to the loan' };
  };
}

// Corrections made on these Journal entries (they go with them in a PNB reset).
function epfHmEntriesOf_(entries, entryIds) {
  if (!epfFindSheet_(EPF_HM_SHEET_)) return [];
  const mine = Object.create(null);
  epfReadTable_(EPF_HM_SHEET_, false).records.forEach(function (r) { if (entryIds[String(epfReadCell_(r, 'Payment Journal ID') || '').trim()]) mine[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()] = true; });
  return entries.filter(function (e) { return e.sourceType === EPF_HM_SOURCE_ && mine[e.id]; });
}

/* ---------------- What goes with a head ---------------- */

function epfHmApplication_(id) {
  const want = String(id || '').trim();
  return want ? epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.find(function (r) { return String(epfReadCell_(r, 'Application ID') || '').trim() === want; }) || null : null;
}
function epfHmFeeOpen_(app) { return epfNormalize_(epfReadCell_(app, 'Application Status')) === 'sanctionedpendingprocessingfee' && epfNormalize_(epfReadCell_(app, 'Processing Fee Status')) === 'pending'; }
function epfHmFeeApplications_(memberId) {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.filter(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && epfHmFeeOpen_(r) && !epfIsFestivalLoan_(r); });
}
function epfHmFeeMayGo_(app, id) {
  if (!epfHmFeeOpen_(app) && epfNormalize_(epfReadCell_(app, 'Application Status')) !== 'processingfeereceived') throw new Error('This processing fee belongs to loan application ' + id + ', which is already ' + String(epfReadCell_(app, 'Application Status') || 'further on').replace(/_/g, ' ').toLowerCase() + '. That loan went ahead because its fee was paid, so the fee cannot be taken away from it.');
}

// The entry changes this head by D (+ = credit). Writes nothing.
// → { key, label, lines, notes, rows, data }; data is what epfHmSideApply_ and the put-back need.
function epfHmSide_(e, memberId, key, D, input, other) {
  const h = epfHmHead_(key), r2 = epfCbRound_, m = epfRsMoney_, a = Math.abs(D), s = { key: key, label: h.label, lines: [[h.account, D]], notes: [], rows: [], data: { key: key } };
  if (h.member && !memberId) throw new Error('Choose the member this money belongs to.');
  if (key === 'SHARES') {
    const bal = epfShareBalance_(memberId);
    if (Math.abs(a / 100 - Math.round(a / 100)) > 1e-6) throw new Error('Shares are ₹100 each, so the amount must be a multiple of ₹100.');
    if (bal.openingSharesAsOfDate && bal.openingSharesAsOfDate >= e.date) throw new Error('The opening shares of this member are dated ' + epfRsDay_(bal.openingSharesAsOfDate) + ', after this entry, so the shares would not follow. Put that date right first.');
    if (bal.shares + D / 100 < -1e-6) throw new Error('The member has only ' + bal.shares + ' shares, so ' + a / 100 + ' cannot be taken off.');
    s.data.shares = r2(D); s.rows.push(['Number of shares of the member', String(bal.shares), String(r2(bal.shares + D / 100))]);
    if (D < 0 && epfHmMoney_(e) > 0) {
      // Shares paid without the fee: the fee noted as due for them is not due any more.
      const noted = epfCbJournalEntries_().find(function (x) { return x.sourceId === 'SFD-' + e.sourceId; });
      s.cancel = noted ? r2(Math.min(a * EPF_SHARE_FEE_PER_SHARE_ / 100, epfShareFeeDueOf_(memberId))) : 0;
      if (s.cancel) { s.lines.push(['Share Fee Income', -s.cancel], [EPF_SHARE_FEE_DUE_ACCOUNT_, s.cancel]); s.notes.push('The share fee of ' + m(s.cancel) + ' noted as due for these shares is taken off as well.'); }
    } else if (D > 0 && epfHmMoney_(e) > 0) s.notes.push('The share fee on these shares is ' + m(a * EPF_SHARE_FEE_PER_SHARE_ / 100) + '. If it is not paid yet, add it as due in Cash & Bank → Balances → share fees.');
  } else if (key === 'SHAREFEE') {
    // Received: a fee noted as due is settled first. Taken away: income first, then it is due again.
    const due = D > 0 ? r2(Math.min(a, Math.max(0, epfShareFeeDueOf_(memberId) - (other && other.cancel || 0)))) : -r2(Math.max(0, a - Math.max(0, epfLsCredit_(e, 'Share Fee Income'))));
    s.lines = [[EPF_SHARE_FEE_DUE_ACCOUNT_, due], ['Share Fee Income', r2(D - due)]];
    if (due) s.notes.push(D > 0 ? m(due) + ' of it settles the share fee noted as due for this member.' : m(-due) + ' of share fee is due from the member again.');
    else if (D > 0) s.notes.push('No share fee is noted as due for this member; it is taken as share fee income.');
  } else if (key === 'PROCFEE') {
    if (D > 0) {
      const list = epfHmFeeApplications_(memberId), pick = String(input.application || '').trim(), id = function (r) { return String(epfReadCell_(r, 'Application ID')).trim(); };
      if (list.length && !pick) throw new Error('A processing fee is due for ' + list.map(function (r) { return id(r) + ' (' + m(epfReadCell_(r, 'Processing Fee Due')) + ')'; }).join(', ') + '. Choose the loan application, or “no application”.');
      const app = pick && pick !== 'NONE' ? list.find(function (r) { return id(r) === pick; }) : null;
      if (pick && pick !== 'NONE' && !app) throw new Error('No processing fee is due for loan application ' + pick + '.');
      if (app) {
        const due = Number(epfReadCell_(app, 'Processing Fee Due')) || 0;
        if (a > due + 0.005) throw new Error('Only ' + m(due) + ' of processing fee is due for ' + pick + '.');
        s.data.app = pick; s.data.fee = a; s.rows.push(['Processing fee due (' + pick + ')', m(due), m(due - a)]);
      }
    } else {
      const base = String(e.sourceId || '').replace(/-S\d+$/, ''), alloc = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.find(function (r) { return [e.sourceId, base].indexOf(String(epfReadCell_(r, 'Intimation ID') || '').trim()) >= 0 && epfReadCell_(r, 'Loan Application ID'); });
      const id = String(e.loanApplicationId || alloc && epfReadCell_(alloc, 'Loan Application ID') || '').trim(), app = epfHmApplication_(id);
      if (app) {
        epfHmFeeMayGo_(app, id);
        const due = Number(epfReadCell_(app, 'Processing Fee Due')) || 0;
        s.data.app = id; s.data.fee = -a; s.rows.push(['Processing fee due (' + id + ')', m(due), m(due + a)]); s.notes.push('The processing fee of ' + id + ' is due again; the loan cannot be paid out before it is received.');
      }
    }
  } else if (h.kept) {
    const base = String(e.sourceId || '').replace(/-S\d+$/, ''), rows = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, false).records.filter(function (r) {
      return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), e.memberId) && epfNormalize_(epfReadCell_(r, 'Payment Category')) === epfNormalize_(h.kept) && (Number(epfReadCell_(r, 'Remaining Credit Amount')) || 0) > 0.005 &&
        (String(epfReadCell_(r, 'Journal Entry ID') || '').trim() === e.id || (base && epfBpBase_(epfReadCell_(r, 'Source Intimation ID')) === base.toUpperCase()));
    });
    if (rows.some(function (r) { return !epfEzCreditFree_(r, ''); })) throw new Error('This fee was paid with a Smart Loan application and belongs to it. If the loan does not go ahead, the member chooses what happens with the fee (Loans and Advances Management → Smart Loan: Fee Refunds).');
    let left = a; s.data.credits = [];
    rows.forEach(function (r) { const x = r2(Math.min(left, Number(epfReadCell_(r, 'Remaining Credit Amount')))); if (x > 0.004) { s.data.credits.push([String(epfReadCell_(r, 'Credit ID')), x]); left = r2(left - x); } });
    if (left > 0.005) throw new Error('Only ' + m(a - left) + ' of this part payment is still kept for the member; the rest is already used.');
  } else if (key === 'LOANOUT') {
    if (D < 0) {
      const p = epfLpPlan_(memberId, a, e.date);
      s.data.loan = 'PUT'; s.notes.push(p.loan ? p.text : (p.text || 'The member has no open loan in the portal, so only the books and the loan ledger are corrected.'));
      if (p.loan) s.rows.push(['Loan principal due (' + p.loan + ')', m(p.principalBefore), m(p.principalAfter)]);
    } else {
      if (Math.abs(a + epfHmMoney_(e)) > 0.005) throw new Error('A loan payment is corrected as a whole (' + m(-epfHmMoney_(e)) + ').');
      s.data.loan = 'TAKE';
      const on = epfLpRowsFor_(e.id).map(epfMxTakeOff_);
      if (!on.length) { s.data.booksOnly = true; s.notes.push('This payment was never on a loan record of the portal, so only the books and the loan ledger are corrected.'); }
      on.forEach(function (o) { s.notes.push(o.text); s.rows.push(['Loan principal due (' + o.loan + ')', m(o.principal), m(o.after)]); });
    }
  }
  s.lines = s.lines.map(function (x) { return [x[0], r2(x[1])]; }).filter(function (x) { return Math.abs(x[1]) > 0.004; });
  s.data.lines = s.lines;
  return s;
}

// The same the other way round, from what was noted when it was moved.
function epfHmSideBack_(e, memberId, d) {
  const m = epfRsMoney_, s = { key: d.key, label: epfHmHead_(d.key).label, lines: (d.lines || []).map(function (x) { return [x[0], -x[1]]; }), notes: [], rows: [], data: { key: d.key } };
  if (d.shares) {
    const bal = epfShareBalance_(memberId);
    if (bal.shares - d.shares / 100 < -1e-6) throw new Error('The member no longer has the ' + d.shares / 100 + ' shares to put back.');
    s.data.shares = -d.shares; s.rows.push(['Number of shares of the member', String(bal.shares), String(epfCbRound_(bal.shares - d.shares / 100))]);
  }
  if (d.app) {
    const app = epfHmApplication_(d.app), due = Number(app && epfReadCell_(app, 'Processing Fee Due')) || 0;
    if (!app) throw new Error('Loan application ' + d.app + ' was not found.');
    if (d.fee > 0) epfHmFeeMayGo_(app, d.app);
    else if (!epfHmFeeOpen_(app) || due < -d.fee - 0.005) throw new Error('The processing fee of ' + d.app + ' was paid with another payment meanwhile, so this one cannot go back to it.');
    s.data.app = d.app; s.data.fee = -d.fee; s.rows.push(['Processing fee due (' + d.app + ')', m(due), m(due + d.fee)]);
  }
  if (d.credits) s.data.credits = d.credits.map(function (x) { return [x[0], -x[1]]; });
  if (d.loan === 'PUT') { s.data.loan = 'TAKE'; epfLpRowsFor_(e.id).map(epfMxTakeOff_).forEach(function (o) { s.notes.push(o.text); s.rows.push(['Loan principal due (' + o.loan + ')', m(o.principal), m(o.after)]); }); }
  if (d.loan === 'TAKE' && d.booksOnly) { s.data.loan = 'PUT'; s.data.booksOnly = true; }
  else if (d.loan === 'TAKE') { const p = epfLpPlan_(memberId, -epfHmMoney_(e), e.date); s.data.loan = 'PUT'; s.notes.push(p.text || 'Only the books and the loan ledger are put back.'); if (p.loan) s.rows.push(['Loan principal due (' + p.loan + ')', m(p.principalBefore), m(p.principalAfter)]); }
  return s;
}

// c: { e, memberId, id, note, journalId }
function epfHmSideApply_(admin, s, c) {
  const S = EPF_PORTAL_SHEETS, d = s.data, e = c.e, r2 = epfCbRound_, mark = function (r, f) { return (String(epfReadCell_(r, f || 'Remarks') || '') + ' | ' + c.note).replace(/^ \| /, ''); };
  if (d.shares) {
    epfEnsureColumns_(S.SHARE_TRANSACTIONS, ['Transaction ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Number of Shares', 'Share Value', 'Total Amount', 'Receipt Number', 'Verification Status', 'Verified By', 'Remarks']);
    epfAppendRecordUnlocked_(S.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-' + c.id, 'Member ID': c.memberId, 'Transaction Date': e.date, 'Transaction Type': d.shares > 0 ? 'Purchase' : 'Share Correction (withdrawal)', 'Number of Shares': Math.abs(d.shares) / 100, 'Share Value': 100,
      'Total Amount': Math.abs(d.shares), 'Payment Mode': e.move.CASH ? 'Cash' : 'Bank', 'Bank/UPI Reference': e.reference, 'Receipt Number': c.journalId, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': c.note });
  }
  if (d.app && d.fee > 0) {
    if (Math.abs(epfMarkProcessingFeeReceived_(d.app, epfHmName_(e) + ' (' + c.id + ')', admin.userId, d.fee).applied - d.fee) > 0.01) throw new Error('The processing fee of ' + d.app + ' could not be marked as received.');
  } else if (d.app) {
    const t = epfEnsureColumns_(S.LOAN_APPLICATIONS, ['Application Status', 'Processing Fee Due', 'Processing Fee Status', 'Processing Fee Receipt Number', 'Processing Fee Received Date', 'Processing Fee Verified By']);
    const app = t.records.find(function (r) { return String(epfReadCell_(r, 'Application ID') || '').trim() === d.app; });
    epfSetRecordFields_(t, app, { 'Application Status': 'SANCTIONED_PENDING_PROCESSING_FEE', 'Processing Fee Due': r2((Number(epfReadCell_(app, 'Processing Fee Due')) || 0) - d.fee), 'Processing Fee Status': 'PENDING', 'Processing Fee Receipt Number': '', 'Processing Fee Received Date': '', 'Processing Fee Verified By': '' });
  }
  (d.credits || []).forEach(function (x) {
    const t = epfReadTable_(S.PAYMENT_CREDITS, true), r = t.records.find(function (y) { return String(epfReadCell_(y, 'Credit ID')) === x[0]; });
    if (!r) throw new Error('The kept part payment ' + x[0] + ' was not found.');
    const left = r2((Number(epfReadCell_(r, 'Remaining Credit Amount')) || 0) - x[1]);
    epfSetRecordFields_(t, r, { 'Remaining Credit Amount': left, 'Applied Credit Amount': Math.max(0, r2((Number(epfReadCell_(r, 'Applied Credit Amount')) || 0) + x[1])), 'Credit Status': left > 0.005 ? 'AVAILABLE' : 'APPLIED', 'Remarks': mark(r) });
  });
  if (d.loan === 'PUT') {
    const amount = -epfCbRound_((s.lines.find(function (x) { return x[0] === 'Loans Receivable'; }) || [0, 0])[1]), p = d.booksOnly ? {} : epfLpPlan_(c.memberId, amount, e.date), plan = p.loan || 'PLAN-' + String(c.memberId).replace(/^CS/i, '');
    // Under the number of the payment itself, so that a later removal or correction finds it.
    epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': 'CBL-' + c.id, 'Loan Account ID': plan, 'Member ID': c.memberId, 'Loan Type': 'Loan account (Tally)', 'Entry Type': 'DISBURSEMENT', 'Transaction Date': e.date, 'Principal Disbursed': amount, 'Principal Repaid': 0, 'Interest Paid': 0,
      'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': amount, 'Receipt Number': e.id, 'Payment Mode': e.move.CASH ? 'Cash' : 'Bank', 'Bank/UPI Reference': e.reference, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': c.note }, true);
    if (p.loan) epfLpApply_(admin, c.memberId, p, e.id, e.reference, c.note);
  } else if (d.loan === 'TAKE') {
    const before = EPF_MX_FIXING_; EPF_MX_FIXING_ = e.id;
    try { epfLpAfterRemove_(e.id, c.id); } finally { EPF_MX_FIXING_ = before; }
    const t = epfReadTable_(S.LOAN_ACCOUNT_LEDGER, false);
    (t.records || []).filter(function (r) { return String(epfReadCell_(r, 'Receipt Number') || '').trim() === e.id && epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified'; }).forEach(function (r) { epfSetRecordFields_(t, r, { 'Verification Status': 'REVERSED', 'Remarks': mark(r) }); });
  }
}

/* ---------------- Working it out ---------------- */

// input: { target, from, to, amount, member, application, loan, charge } or { target, back: true }.
function epfHmPlan_(input) {
  const r2 = epfCbRound_, m = epfRsMoney_, id = String(input.target || '').trim(), e = epfCbJournalEntries_().find(function (x) { return x.id === id; });
  if (!e) throw new Error('The entry ' + id + ' was not found in the books, or it was reversed. Reload the list.');
  const why = epfHmWhy_(e);
  if (why) throw new Error(why);
  const st = epfHmStandings_()(id), name = epfHmName_(e), dir = epfHmMoney_(e) < 0 ? -1 : 1;
  const inner = function (kind, x) {
    const p = kind === 'LOAN_TO_SHARES' ? epfLsPlan_(x) : epfSlPlan_(x);
    return { kind: kind, input: x, memberId: p.memberId, amount: input.back ? r2((Number(epfReadCell_(p.was, 'Shares Amount')) || 0) + (Number(epfReadCell_(p.was, 'Share Fee')) || 0)) : p.move, loan: p.account, key: p.key, text: p.text, rows: p.rows, notes: p.notes, interest: p.interest, rate: p.rate || 0,
      onAmount: kind === 'LOAN_TO_SHARES' ? p.fromPrincipal : p.toPrincipal, from: kind === 'LOAN_TO_SHARES' ? (p.txDate ? epfRsDay_(p.txDate) : '') : epfRsDay_(e.date), asOf: p.asOf ? epfRsDay_(p.asOf) : '', charge: p.charge };
  };
  let member = e.memberId || String(st ? st.memberId : (epfAlFind_(input.member)[0] || {}).id || input.member || '').trim(), a, sides, from, to, was = null;
  if (input.back) {
    if (!st) throw new Error('Nothing is moved on this entry.');
    if (st.kind !== 'HEAD_MOVE') return inner(st.kind, { target: id, share: 0, fee: 0, charge: false });
    was = st.row; a = r2(epfReadCell_(was, 'Amount')); from = epfReadCell_(was, 'From Head'); to = epfReadCell_(was, 'To Head');
    const d = JSON.parse(String(epfReadCell_(was, 'Details') || '{}'));
    sides = [epfHmSideBack_(e, member, d.from), epfHmSideBack_(e, member, d.to)];
  } else {
    if (st) throw new Error('This entry is already corrected (' + st.text + ', ' + st.id + '). Put it back first, then enter the right correction.');
    const parts = epfHmParts_(e), part = parts.find(function (x) { return x.key === input.from; }), target = epfHmHeadList_(dir).find(function (x) { return x.key === input.to; });
    if (!part) throw new Error('Choose the head the money is recorded under now.');
    if (part.why) throw new Error(part.why);
    if (!target) throw new Error('Choose the correct head.');
    if (target.why) throw new Error(target.why);
    from = part.key; to = target.key; a = r2(Number(input.amount));
    if (to === 'WRONGMEMBER') throw new Error('Another member: the whole payment moves. Open it in Audit of Accounted Records and press Another member….');
    if (from === to) throw new Error(from === 'LOAN' ? 'It is on the loan already. Within the loan the interest is always paid first; the Audit Cell can divide a receipt again (Audit of Accounted Records → Reallocate).' : 'Choose a different head.');
    if (!(a > 0)) throw new Error('Enter the amount to move.');
    if (a > part.amount + 0.005) throw new Error('Only ' + m(part.amount) + ' of this entry is recorded as ' + part.label + '.');
    if (a > Math.abs(epfHmMoney_(e)) + 0.005) throw new Error('Only ' + m(Math.abs(epfHmMoney_(e))) + ' came with this payment; the rest was paid earlier and cannot be moved with it.');
    if (member && !epfGetMemberRecord_(member)) throw new Error('Member ' + member + ' was not found.');
    if (from === 'LOAN') return inner('LOAN_TO_SHARES', { target: id, share: to === 'SHARES' ? a : 0, fee: to === 'SHARES' ? 0 : a, head: to === 'SHARES' || to === 'SHAREFEE' ? '' : to, application: input.application, charge: !!input.charge });
    if (to === 'LOAN') return inner('SHARES_TO_LOAN', { target: id, share: from === 'SHARES' ? a : 0, fee: from === 'SHARES' ? 0 : a, head: from === 'SHARES' || from === 'SHAREFEE' ? '' : from, member: member, loan: input.loan, charge: !!input.charge });
    const first = epfHmSide_(e, member, from, -dir * a, input);
    sides = [first, epfHmSide_(e, member, to, dir * a, input, first)];
    if (!epfHmHead_(to).member && !e.memberId) member = '';
  }
  const lines = [];
  sides[0].lines.concat(sides[1].lines).forEach(function (x) { const y = lines.find(function (z) { return epfNormalize_(z[0]) === epfNormalize_(x[0]); }); if (y) y[1] = r2(y[1] + x[1]); else lines.push([x[0], x[1]]); });
  const p = { kind: 'HEAD_MOVE', entry: e, id: id, name: name, memberId: member, amount: a, loan: '', back: !!input.back, was: was, from: from, to: to, sides: sides, lines: lines.filter(function (x) { return Math.abs(x[1]) > 0.004; }), interest: 0 };
  const now = function (key) { const x = epfHmParts_(e).find(function (y) { return y.key === key; }); return x ? x.amount : 0; }, part = [now(from), now(to)], lf = epfHmHead_(from).label, lt = epfHmHead_(to).label;
  p.rows = [[lf + ', in this entry', m(input.back ? part[0] - a : part[0]), m(input.back ? part[0] : part[0] - a)], [lt + ', in this entry', m(input.back ? part[1] + a : part[1]), m(input.back ? part[1] : part[1] + a)]].concat(sides[0].rows, sides[1].rows);
  p.notes = sides[0].notes.concat(sides[1].notes);
  p.text = (p.back ? 'Put back: ' : '') + (dir > 0 ? 'Receipt ' : 'Payment ') + name + ' of ' + epfRsDay_(e.date) + (e.reference ? ' (reference ' + e.reference + ')' : '') + ', ' + m(Math.abs(epfHmMoney_(e))) + ': ' + m(a) + (p.back ? ' goes back from ' + lt + ' to ' + lf : ' goes from ' + lf + ' to ' + lt) + '. Bank and cash do not change.' +
    sides[0].rows.concat(sides[1].rows).map(function (x) { return ' ' + x[0] + ': ' + x[1] + ' → ' + x[2] + '.'; }).join('') + (p.notes.length ? ' Note: ' + p.notes.join(' ') : '');
  p.key = JSON.stringify([id, from, to, a, member, p.back, p.lines, sides[0].data, sides[1].data, sides[0].rows, sides[1].rows, was ? epfReadCell_(was, 'Correction ID') : '']);
  return p;
}

function epfAdminHeadMovePreview(token, input) {
  try {
    epfAuditRun_(token, 'ANY', function (admin) { return admin; }); // the Audit Cell too
    const p = epfHmPlan_(input || {});
    return { success: true, rows: p.rows, interest: p.interest || 0, rate: p.rate || 0, onAmount: p.onAmount || 0, from: p.from && p.asOf ? p.from : '', asOf: p.asOf || '', charge: !!p.charge, notes: p.notes, text: p.text };
  } catch (error) { return { success: false, message: error.message || 'The correction could not be worked out.' }; }
}

// Carried out only from an approved request (epfAdminDecideCleanup).
function epfHmApply_(admin, input, reason, requestId) {
  if (!EPF_MT_APPROVING_) throw new Error('This correction needs the approval of a second administrator.');
  const first = epfHmPlan_(input);
  if (first.key !== String(input.key)) throw new Error('The records changed since this was prepared. Prepare it again.');
  if (first.kind === 'LOAN_TO_SHARES') return epfLsApply_(admin, Object.assign({}, first.input, { key: first.key }), reason, requestId);
  if (first.kind === 'SHARES_TO_LOAN') return epfSlApply_(admin, Object.assign({}, first.input, { key: first.key }), reason, requestId);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const p = epfHmPlan_(input), e = p.entry, id = epfNewId_('HDC'), m = epfRsMoney_, lf = epfHmHead_(p.from).label, lt = epfHmHead_(p.to).label;
    if (p.key !== first.key) throw new Error('The records changed since this was prepared. Prepare it again.');
    const note = id + ' ' + epfRsDay_(new Date()) + ': ' + m(p.amount) + ' of ' + p.name + (p.back ? ' put back from ' + lt + ' to ' + lf : ' moved from ' + lf + ' to ' + lt);
    if (!epfFindSheet_(EPF_HM_SHEET_)) {
      const sheet = epfGetSpreadsheet_().insertSheet(EPF_HM_SHEET_);
      sheet.getRange(1, 1, 1, EPF_HM_HEADERS_.length).setValues([EPF_HM_HEADERS_]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    epfEnsureColumns_(EPF_HM_SHEET_, EPF_HM_HEADERS_);
    const journalId = epfJournalPost_({ sourceType: EPF_HM_SOURCE_, sourceId: id, memberId: p.memberId, date: e.date, reference: e.reference, paymentMode: 'Administrator adjustment', preparedBy: admin.userId,
      description: (p.back ? 'Put back: ' : 'Correct head of ') + p.name + ', ' + (p.back ? lt + ' to ' + lf : lf + ' to ' + lt) + ': ' + reason, lines: p.lines.map(function (x) { return { accountName: x[0], debit: x[1] < 0 ? -x[1] : 0, credit: x[1] > 0 ? x[1] : 0 }; }) }, true);
    p.sides.forEach(function (s) { epfHmSideApply_(admin, s, { e: e, memberId: p.memberId, id: id, note: note, journalId: journalId }); });
    epfHmReceipts_(p, id, note, admin);
    epfAppendRecordUnlocked_(EPF_HM_SHEET_, { 'Correction ID': id, 'Member ID': p.memberId, 'Payment Journal ID': p.id, 'Payment ID': p.name, 'Payment Date': e.date, 'Payment Amount': epfHmMoney_(e), 'Put Back': p.back ? 'YES' : '', 'From Head': p.from, 'To Head': p.to, 'Amount': p.amount,
      'Journal Entry ID': journalId, 'Details': JSON.stringify(p.back ? {} : { from: p.sides[0].data, to: p.sides[1].data }), 'Request ID': requestId, 'Reason': reason, 'Corrected By': admin.userId, 'Corrected At': new Date() });
    epfCacheDirty_();
    return { success: true, message: 'Correction ' + id + ' posted (Journal ' + journalId + '). ' + p.text };
  } finally { lock.releaseLock(); }
}

// Receipts of a member payment follow: the old head gets less, the new head its own
// line (voided when put back). Office receipts and vouchers get a note.
function epfHmReceipts_(p, id, note, admin) {
  const e = p.entry, office = e.sourceType === 'ADMIN_RECEIPT' || e.sourceType === 'ADMIN_PAYMENT', name = e.sourceType === 'ADMIN_PAYMENT' ? EPF_PORTAL_SHEETS.PAYMENTS : EPF_PORTAL_SHEETS.RECEIPTS;
  if (!office && e.sourceType !== 'PAYMENT_INTIMATION') return;
  const table = epfReadTable_(name, false), src = e.sourceId, marker = 'Intimation ID: ' + src, mark = function (r) { return String(epfReadCell_(r, 'Remarks') || '') + ' | ' + note; }, num = function (r) { return Number(epfReadCell_(r, 'Amount')) || 0; };
  const mine = (table.records || []).filter(function (r) {
    if (office) return String(epfReadCell_(r, e.sourceType === 'ADMIN_PAYMENT' ? 'Voucher Number' : 'Receipt Number') || '').trim() === src;
    const rem = String(epfReadCell_(r, 'Remarks') || ''), i = rem.indexOf(marker);
    return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), e.memberId) && i >= 0 && !/[A-Za-z0-9-]/.test(rem.charAt(i + marker.length) || '');
  });
  if (!mine.length) return;
  if (office) { mine.forEach(function (r) { epfSetRecordFields_(table, r, { 'Remarks': mark(r) }); }); return; }
  const words = { SHAREFEE: ['Share Fee', 'Share Fee Due'] }[p.from] || [epfHmHead_(p.from).receipt || epfHmHead_(p.from).label];
  const old = mine.find(function (r) { return words.map(epfNormalize_).indexOf(epfNormalize_(epfReadCell_(r, 'Account Head'))) >= 0; });
  if (old) epfSetRecordFields_(table, old, { 'Amount': epfCbRound_(num(old) + (p.back ? p.amount : -p.amount)), 'Remarks': mark(old) });
  if (p.back) {
    mine.filter(function (r) { return /\(HDC-/.test(String(epfReadCell_(r, 'Particulars') || '')) && !/void/i.test(String(epfReadCell_(r, 'Verification Status') || '')); }).forEach(function (r) { epfSetRecordFields_(table, r, { 'Verification Status': 'VOIDED', 'Accounting Status': 'REVERSED', 'Remarks': mark(r) }); });
    return;
  }
  const like = mine[0], head = epfHmHead_(p.to).receipt || epfHmHead_(p.to).label;
  epfAppendRecordUnlocked_(name, { 'Receipt Number': epfNewId_('RCP'), 'Transaction Date': epfReadCell_(like, 'Transaction Date'), 'Member ID': e.memberId, 'Account Head': head, 'Particulars': head + ', moved from ' + epfHmHead_(p.from).label + ' of this payment (' + id + ')', 'Amount': p.amount,
    'Payment Mode': epfReadCell_(like, 'Payment Mode'), 'Bank/UPI Reference': epfReadCell_(like, 'Bank/UPI Reference'), 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Accounting Status': 'POSTED', 'Remarks': marker + ' | ' + note });
}

/* ---------------- The list ---------------- */

// who: a Member ID, 'SOCIETY' (entries without a member), or '' (moved or waiting).
function epfAdminHeadMoveList(token, who) {
  try {
    epfAuditRun_(token, 'ANY', function (admin) { return admin; }); // the Audit Cell too
    const want = String(who || '').trim(), society = want.toUpperCase() === 'SOCIETY', names = Object.create(null), key = epfRsMemberKey_, standing = epfHmStandings_();
    epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (m) { names[key(epfReadCell_(m, 'Member ID'))] = String(epfReadCell_(m, 'Full Name') || '').trim(); });
    if (want && !society && !names[key(want)]) throw new Error('No member was found for “' + want + '”. Choose the name from the list.');
    const rows = epfCbJournalEntries_().filter(function (e) {
      return e.date >= EPF_CB_BOOK_START_ && Math.abs(epfHmMoney_(e)) > 0.005 && !/REVERSAL|TALLY|OPENING/.test(e.sourceType) && (society ? !e.memberId : !want || epfMemberIdMatches_(e.memberId, want));
    }).map(function (e) {
      const st = standing(e.id), why = epfHmWhy_(e);
      return { id: e.id, sort: e.date.getTime(), memberId: e.memberId || (st ? st.memberId : ''), name: names[key(e.memberId || (st ? st.memberId : ''))] || '', date: epfRsDay_(e.date), payment: e.sourceId, reference: e.reference, by: e.move.CASH ? 'Cash' : 'Bank', about: e.memberId ? '' : e.description.slice(0, 120),
        dir: epfHmMoney_(e) < 0 ? -1 : 1, total: Math.abs(epfHmMoney_(e)), parts: epfHmParts_(e), why: why, member: !!e.memberId, waiting: why ? null : epfMtOpenCorrection_('HEAD_MOVE', e.id, []), moved: st ? { id: st.id, kind: st.kind, text: st.text } : null };
    }).filter(function (x) { return want || x.moved || x.waiting; }).sort(function (a, b) { return b.sort - a.sort; });
    const id = society ? '' : want;
    return { success: true, rows: rows.slice(0, 300), more: Math.max(0, rows.length - 300), heads: { in: epfHmHeadList_(1), out: epfHmHeadList_(-1) },
      loans: id ? epfSlLoans_(id).map(function (r) { return { id: String(epfReadCell_(r, 'Loan Account ID')).trim(), type: String(epfReadCell_(r, 'Loan Type') || ''), principal: epfCbRound_(epfReadCell_(r, 'Outstanding Principal')) }; }) : [],
      applications: id ? epfHmFeeApplications_(id).map(function (r) { return { id: String(epfReadCell_(r, 'Application ID')).trim(), due: Number(epfReadCell_(r, 'Processing Fee Due')) || 0 }; }) : [] };
  } catch (error) { return { success: false, message: error.message || 'The receipts and payments could not be read.' }; }
}
