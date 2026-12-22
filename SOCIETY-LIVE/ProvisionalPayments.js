/*
 * Provisional entries (owner, 22-12-2026, option A): a payment the member sent
 * after the receipt check shows in the member's own account at once as
 * "Received, subject to bank check", with the balance after it.
 *
 * Nothing is written to the books for it. The entry is worked out from the
 * waiting payment itself (Payment Intimations, PENDING), so it disappears by
 * itself when the payment is accepted (the real entry takes its place, never
 * both), rejected, sent back for correction, or not found in the bank
 * statement. Journal, Loans, Share Transactions, Tally export, interest
 * statement and reconciliation never read it.
 *
 * Bank check: after a PNB statement covering the payment date (and the next
 * EPF_PAY_MATCH_DAYS_ days) is uploaded, a payment that is not in it gets
 * Bank Check = NOT_FOUND on its own row, or DIFFERS when the bank has another
 * amount for the same reference. The administrator still decides it.
 */

const EPF_PV_LABEL_ = 'Received, subject to bank check';
const EPF_PV_REMOVED_DAYS_ = 60;   // how long the reason of a removed entry is shown

function epfPvAllocations_() {
  const by = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.forEach(function (a) {
    const id = String(epfReadCell_(a, 'Intimation ID') || '').trim();
    if (id) (by[id] = by[id] || []).push(a);
  });
  return by;
}

// One submitted payment: { state, text }. Only PROVISIONAL counts in a balance.
function epfPvState_(row, allocations) {
  const status = epfNormalize_(epfReadCell_(row, 'Verification Status')), note = String(epfReadCell_(row, 'Member Note') || '');
  if (status === 'rejected') return { state: 'REJECTED', text: 'Not accepted. ' + String(epfReadCell_(row, 'Verification Remarks') || 'Ask the Society office for the reason.') };
  if (status === 'correctionrequested') return { state: 'CORRECT', text: 'Sent back to you to correct. ' + String(epfReadCell_(row, 'Verification Remarks') || '') };
  if (status !== 'pending') return { state: '', text: '' };
  const bank = String(epfReadCell_(row, 'Bank Check') || '').trim().toUpperCase();
  if (bank === 'NOT_FOUND') return { state: 'NOT_IN_BANK', text: 'This payment is not in the Society’s bank statement, so it is not counted in your account. The Society office is checking it. If your bank account was debited, contact the office with the payment number.' };
  if (bank === 'DIFFERS') return { state: 'NOT_IN_BANK', text: 'The Society’s bank statement shows another amount for this bank reference, so it is not counted in your account. The Society office is checking it.' };
  const again = /Sent again by the member/.test(note), history = again ? String(epfReadCell_(row, 'Correction History') || '') : '';
  const checked = /Uploaded receipt read as:/.test(note) || (again && /Uploaded receipt read as:/.test(history));
  const known = (allocations || []).some(function (a) { return epfPvKind_(a) !== ''; });
  if (!checked || !known || /OFFICE CHECK/.test(note) || (!/Uploaded receipt read as:/.test(note) && /OFFICE CHECK/.test(history)) || epfNormalize_(epfReadCell_(row, 'Payment Mode')) === 'cash')
    return { state: 'OFFICE', text: 'The Society office is checking this payment first. It is counted in your account after that.' };
  return { state: 'PROVISIONAL', text: EPF_PV_LABEL_ };
}

function epfPvKind_(allocation) {
  const c = epfNormalize_(epfReadCell_(allocation, 'Payment Category'));
  if (['loanemi', 'advanceemi', 'partpaymentofloan', 'foreclosureofloanaccount'].indexOf(c) >= 0) return String(epfReadCell_(allocation, 'Loan Allocation Mode') || '').trim().toUpperCase() === 'PENALTY_ONLY' ? 'PENALTY' : 'LOAN';
  return { sharecontribution: 'SHARES', sharefeedue: 'SHAREFEE', loanprocessingfee: 'FEE' }[c] || '';
}

// Waiting payments of one member (or of everybody), oldest first, and the
// reasons of the entries taken away lately.
function epfPvList_(memberId) {
  const by = epfPvAllocations_(), out = { items: [], waiting: [], removed: [] }, since = Date.now() - EPF_PV_REMOVED_DAYS_ * 86400000;
  epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (row) {
    if (memberId && !epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId)) return;
    const pi = String(epfReadCell_(row, 'Intimation ID') || '').trim(), mine = by[pi] || [], s = epfPvState_(row, mine);
    if (!s.state) return;
    const date = epfParseLoanDate_(epfReadCell_(row, 'Payment Date'));
    const item = { pi: pi, memberId: String(epfReadCell_(row, 'Member ID') || '').trim(), at: date, date: epfPayDay_(date), amount: epfCbRound_(Number(epfReadCell_(row, 'Total Amount')) || 0), state: s.state, text: s.text,
      purpose: mine.map(function (a) { return String(epfReadCell_(a, 'Payment Category') || ''); }).filter(Boolean).join(' + ') || 'Payment',
      parts: mine.map(function (a) {
        return { kind: epfPvKind_(a), loan: String(epfReadCell_(a, 'Loan Account ID') || '').trim(), amount: epfCbRound_(Number(epfReadCell_(a, 'Component Amount')) || 0), shares: Number(epfReadCell_(a, 'Number of Shares')) || 0,
          months: epfLoanEmiMonthKeys_({ emiMonths: epfReadCell_(a, 'EMI Months'), emiMonth: epfReadCell_(a, 'EMI Month') }) };
      }) };
    if (s.state === 'PROVISIONAL' && date) { out.items.push(item); return; }
    if (s.state === 'OFFICE') { out.waiting.push(item); return; }
    if (s.state === 'REJECTED') {
      const decided = epfParseLoanDate_(epfReadCell_(row, 'Verification Date')) || date;
      if (!decided || decided.getTime() < since || epfNormalize_(epfReadCell_(row, 'Member Notice Status')) === 'closedbymember' ||
        String(epfReadCell_(row, 'Member Correction Closure Status') || '').trim().toUpperCase() === 'CLOSED_CORRECTED_SEPARATELY') return;
    }
    out.removed.push(item);
  });
  out.items.sort(function (a, b) { return a.at - b.at; });
  return out;
}

function epfPvLoanParts_(list, account) {
  const out = [];
  list.items.forEach(function (x) {
    x.parts.forEach(function (p) { if (p.kind === 'LOAN' && p.amount > 0 && epfLoanAccountIdMatches_(p.loan, account)) out.push({ pi: x.pi, at: x.at, date: x.date, amount: p.amount, months: p.months, item: x }); });
  });
  return out;
}

// Money sent towards one loan and not yet confirmed by the bank.
function epfPvLoanMoney_(memberId, account) {
  return epfSafeCall_(function () { return epfCbRound_(epfPvLoanParts_(epfPvList_(memberId), account).reduce(function (s, p) { return s + p.amount; }, 0)); }, 0);
}

// The loan balance as it would be with the waiting payments: interest to each
// payment date first, the rest from the principal, then interest to `asOf` on
// the smaller principal. A payment dated before the last recorded balance is
// taken from the present balance.
function epfPvLoanAfter_(memberId, loan, parts, asOf) {
  if (!parts.length) return null;
  const balanceDate = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  const last = parts[parts.length - 1].at, end = asOf && asOf > last ? asOf : last;
  const first = balanceDate && parts[0].at < balanceDate ? balanceDate : parts[0].at;
  const due = epfLoanDueSnapshot_(memberId, loan, first), rate = Math.max(0, Number(due.annualInterestRate) || 0);
  let principal = Number(due.principal) || 0, interest = Number(due.interest) || 0, cursor = first, paid = 0;
  const grow = function (to) { if (to > cursor) { interest += principal * rate / 100 * Math.round((to - cursor) / 86400000) / 365; cursor = to; } };
  parts.forEach(function (p) {
    grow(p.at);
    const toInterest = Math.min(interest, p.amount);
    interest -= toInterest; principal = Math.max(0, principal - (p.amount - toInterest)); paid += p.amount;
    p.item.after = p.item.after || {}; p.item.after.loan = epfCbRound_(principal + interest);
  });
  grow(end);
  return { amount: epfCbRound_(paid), principal: epfCbRound_(principal), interest: epfCbRound_(interest), after: epfCbRound_(principal + interest) };
}

// Takes money off a list of months, oldest first. Returns what is left over.
function epfPvCoverMonths_(months, money, field) {
  let left = Number(money) || 0;
  const rows = months.map(function (m) {
    const need = Number(m[field]) || 0, used = Math.min(need, left), copy = Object.assign({}, m);
    left = epfCbRound_(left - used); copy[field] = epfCbRound_(need - used);
    return copy;
  }).filter(function (m) { return m[field] > 0.5; });
  return { months: rows, left: left };
}

// For the member's own payment screens (epfPayOptions_): balances and dues
// after the waiting payments, so nobody is asked twice for the same money.
// The recorded balance stays in recordedPayoff.
function epfPvApplyToOptions_(memberId, options, asOf) {
  const list = epfPvList_(memberId), loans = epfGetMemberLoans_(memberId);
  options.loans.forEach(function (l) {
    const parts = epfPvLoanParts_(list, l.ref);
    if (!parts.length) return;
    const loan = loans.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), l.ref); });
    const after = loan && epfPvLoanAfter_(memberId, loan, parts, asOf);
    if (!after) return;
    l.recordedPayoff = l.payoff; l.payoff = after.after; l.provisional = after;
    const due = (l.months || []).filter(function (m) { return m.isDue; }), cover = epfPvCoverMonths_(due, after.amount, 'amount');
    l.dueNow = l.festival || l.bulk ? l.dueNow : epfCbRound_(cover.months.reduce(function (s, m) { return s + m.amount; }, 0));
    // Months these payments already pay are not offered or booked again.
    const taken = parts.reduce(function (all, p) { return all.concat(p.months); }, []);
    l.months = (l.months || []).filter(function (m) { return taken.indexOf(m.monthKey) < 0 && (!m.isDue || cover.months.some(function (c) { return c.monthKey === m.monthKey; })); });
  });
  const count = list.items.reduce(function (s, x) { return s + x.parts.reduce(function (n, p) { return n + (p.kind === 'SHARES' ? p.shares : 0); }, 0); }, 0);
  if (count) options.shares.provisional = { shares: count, after: (Number(options.shares.current) || 0) + count };
  return options;
}

// Everything the member's account pages show about waiting payments.
function epfPvView_(memberId) {
  const list = epfPvList_(memberId), today = epfParseLoanDate_(new Date()), loans = {};
  epfGetMemberLoans_(memberId).forEach(function (loan) {
    const ref = String(epfReadCell_(loan, 'Loan Account ID') || '').trim(), parts = epfPvLoanParts_(list, ref);
    const after = parts.length ? epfSafeCall_(function () { return epfPvLoanAfter_(memberId, loan, parts, today); }, null) : null;
    if (after) loans[ref] = after;
  });
  let held = null, shares = 0;
  list.items.forEach(function (x) {
    x.parts.forEach(function (p) {
      if (p.kind !== 'SHARES' || !p.shares) return;
      if (held === null) held = Number(epfShareBalance_(memberId).shares) || 0;
      shares += p.shares; x.after = x.after || {}; x.after.shares = held + shares; x.shares = (x.shares || 0) + p.shares;
    });
  });
  const tidy = function (x) {
    return { pi: x.pi, date: x.date, amount: x.amount, purpose: x.purpose, state: x.state, text: x.text, shares: x.shares || 0, after: x.after || null,
      loans: x.parts.filter(function (p) { return p.kind === 'LOAN'; }).map(function (p) { return p.loan; }), forShares: x.parts.some(function (p) { return p.kind === 'SHARES'; }) };
  };
  return { items: list.items.map(tidy).reverse(), waiting: list.waiting.map(tidy).reverse(), removed: list.removed.map(tidy).reverse(), loans: loans, shares: shares ? { shares: shares, after: held + shares } : null };
}

// Text for lists of waiting payments (member home, reminders).
function epfPvWaitingWords_(row, allocations) {
  const s = epfSafeCall_(function () { return epfPvState_(row, allocations); }, { state: '' });
  return s.state === 'PROVISIONAL' ? ' is received, subject to bank check.' : s.state === 'NOT_IN_BANK' ? ' is not confirmed by the bank statement. The Society office is checking it.' : ' is awaiting Society verification.';
}

// Compares waiting payments with the uploaded PNB statement. Called after a
// statement upload, after "Accept matched member payments" and for one payment
// when it is sent. Writes only the Bank Check columns of the payment's row.
function epfPvBankCheck_(userId, onlyPi) {
  const waiting = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.filter(function (r) {
    return epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'pending' && epfNormalize_(epfReadCell_(r, 'Payment Mode')) !== 'cash' &&
      /receipt read as:|Sent again by the member/.test(String(epfReadCell_(r, 'Member Note') || '')) && (!onlyPi || String(epfReadCell_(r, 'Intimation ID')).trim() === onlyPi);
  });
  const out = { missing: [], differs: [], upto: '' };
  if (!waiting.length) return out;
  const tables = epfFinanceBankQueueTables_(userId, false), info = epfPnbStatementMonths_(tables), covered = info.coveredToIso ? epfCbDate_(info.coveredToIso) : null;
  if (!covered) return out;
  out.upto = info.coveredTo;
  const tidy = function (v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }, days = EPF_PAY_MATCH_DAYS_ * 86400000 + 3600000;
  const lines = epfCbStatementRows_(tables).filter(function (s) { return s.direction === 'CREDIT'; });
  const changes = [];
  waiting.forEach(function (r) {
    const date = epfCbDate_(epfReadCell_(r, 'Payment Date')), amount = Number(epfReadCell_(r, 'Total Amount')) || 0, ref = tidy(epfReadCell_(r, 'UPI Transaction ID / UTR'));
    let state = '';
    if (date && date >= EPF_CB_BOOK_START_) {
      const sameRef = ref.length >= 8 ? lines.filter(function (s) { return tidy(s.reference) === ref || tidy(s.narration).indexOf(ref) >= 0; }) : [];
      const near = lines.some(function (s) { return s.status === 'PENDING' && Math.abs(s.amount - amount) < 0.01 && Math.abs(s.date - date) <= days; });
      if (sameRef.length) state = sameRef.some(function (s) { return Math.abs(s.amount - amount) < 0.01; }) ? '' : 'DIFFERS';
      else if (!near && covered.getTime() >= date.getTime() + EPF_PAY_MATCH_DAYS_ * 86400000) state = 'NOT_FOUND';
    }
    const item = { pi: String(epfReadCell_(r, 'Intimation ID')).trim(), amount: amount };
    if (state === 'NOT_FOUND') out.missing.push(item); else if (state) out.differs.push(item);
    if (state !== String(epfReadCell_(r, 'Bank Check') || '').trim().toUpperCase()) changes.push({ pi: item.pi, state: state });
  });
  if (!changes.length) return out;
  const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, ['Bank Check', 'Bank Check At']);
  changes.forEach(function (c) {
    const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID')).trim() === c.pi; });
    if (row) epfSetRecordFields_(table, row, { 'Bank Check': c.state, 'Bank Check At': new Date() });
  });
  return out;
}

function epfPvBankCheckText_(r) {
  const list = function (rows) { return rows.map(function (x) { return x.pi + ' ' + epfPayRupees_(x.amount); }).join(', '); }, out = [];
  if (r && r.missing.length) out.push('Not in the bank statement (up to ' + r.upto + '), so no longer shown as received in the member’s account: ' + list(r.missing) + '. Reject them, or ask the member to correct them, in Payment Verification.');
  if (r && r.differs.length) out.push('The bank has another amount for: ' + list(r.differs) + '. Check them in Payment Verification.');
  return out.join(' ');
}
