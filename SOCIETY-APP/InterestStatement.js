/*
 * Interest Earned Statement of all members (owner, 22-12-2026).
 *
 * Interest the Society earns from members' loans, member by member, for the
 * dates chosen:
 *     due at the start + earned in the period − received = due at the end
 *   - Received: "Interest Income" in the Journal (what the Income &
 *     Expenditure account shows), reversed entries left out. The part that
 *     was legacy interest balance from Tally is shown on its own.
 *   - Due at the end: the portal's own calculation for the member's loan
 *     screen (epfLoanDueSnapshot_). For a date before the loan's balance date
 *     the same daily interest is worked back from that balance through the
 *     verified Loan Transactions (epfIsWorkBack_).
 *   - Earned: worked out from the other three.
 * The portal's interest starts on 01-10-2026. For April to September 2026 the
 * interest Tally charged to the loan ledgers is only read from the Tally
 * bridge and shown in its own column.
 *
 * Two more views on the same page (owner, 22-12-2026: "everybody is asking
 * how it is calculated and from where"):
 *   - Interest working: each receipt of a loan from 01-10-2026 with the
 *     principal, dates, days, rate, interest and split, worked out again and
 *     compared with what was recorded (epfAdminInterestWorking);
 *   - Legacy interest: for each open loan, how the legacy interest balance
 *     from Tally was worked out, what is paid and what is left
 *     (epfAdminLegacyInterestList).
 * And one statement for a single member (owner, 23-12-2026), which the member
 * can download from My Permanent Accounts: interest from 01-04-2026 to today, first
 * as booked in Tally (Interest_on_advance), then the legacy interest balance,
 * then as worked out by the portal (epfGetMyInterestStatement).
 * Read only: nothing is written anywhere. Late penalty is not interest and is
 * left out. Screen: InterestStatementUI.html.
 */

const EPF_IS_TALLY_START_ = new Date(2026, 3, 1);
const EPF_IS_TALLY_END_ = new Date(2026, 8, 30);

function epfAdminInterestStatement(token, fromValue, toValue) {
  const step = { name: 'starting' };
  try {
    epfRequireAdmin_(token);
    return epfIsBuild_(fromValue, toValue, step);
  } catch (error) {
    return { success: false, message: 'The statement could not be made (' + step.name + '): ' + (error && error.message || error) };
  }
}

function epfIsKey_(id) {
  const t = String(id || '').trim();
  return epfMemberIdKey_(t) || epfClmKey_(t) || t.toUpperCase();
}
function epfIsMoney_(n) { return '₹' + epfCbRound_(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
function epfIsDays_(a, b) { return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000)); }

function epfIsBuild_(fromValue, toValue, step) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const iso = function (d) { return Utilities.formatDate(d, tz, 'yyyy-MM-dd'); };
  const r2 = epfCbRound_;
  const today = epfParseLoanDate_(new Date());
  let from = epfCbDate_(fromValue) || EPF_CB_BOOK_START_;
  const to = epfCbDate_(toValue) || today;
  if (to > today) throw new Error('The To date cannot be after today.');
  if (from > to) throw new Error('The From date cannot be after the To date.');
  const notes = [];
  if (from < EPF_IS_TALLY_START_) {
    from = EPF_IS_TALLY_START_;
    if (to < from) throw new Error('This statement starts on 01-04-2026. Choose a later To date.');
    notes.push('This statement starts on 01-04-2026; interest of earlier Tally years is not in it.');
  }
  const portalPart = to >= EPF_CB_BOOK_START_;
  const portalFrom = from < EPF_CB_BOOK_START_ ? EPF_CB_BOOK_START_ : from;
  const startDay = new Date(portalFrom.getFullYear(), portalFrom.getMonth(), portalFrom.getDate() - 1);

  step.name = 'reading members';
  const rows = Object.create(null);
  const rowOf = function (id, name) {
    const k = String(id || '').trim() ? epfIsKey_(id) : '';
    if (!rows[k]) rows[k] = { id: String(id || '').trim(), name: name || (k ? 'Not in the Members sheet' : 'No member on the entry'), closed: false, loans: [],
      dueStart: 0, received: 0, receivedLegacy: 0, dueEnd: 0, dueEndLegacy: 0, tally: 0, tallyReceived: 0, unknown: false, notes: [], receipts: [], registerInterest: 0, tallyStyle: 0 };
    return rows[k];
  };
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (m) {
    const id = String(epfReadCell_(m, 'Member ID') || '').trim();
    if (!id || epfIsNotSocietyMember_(m)) return;
    const row = rowOf(id, String(epfReadCell_(m, 'Full Name') || epfReadCell_(m, 'Member Name') || '').trim());
    row.closed = epfIsClosedMember_(m);
  });

  if (portalPart) {
    step.name = 'reading loan transactions';
    const txs = epfIsTxs_();
    const txOf = Object.create(null);
    txs.forEach(function (x) { [x.payment, x.receipt, x.id].forEach(function (k) { if (k) (txOf[k] = txOf[k] || []).push(x); }); });

    step.name = 'reading interest received in the Journal';
    epfCbJournalEntries_().forEach(function (e) {
      if (e.date < portalFrom || e.date > to) return;
      const sum = function (names, side) { return e.heads.reduce(function (s, h) { return s + (names.indexOf(epfNormalize_(h.account)) >= 0 ? (h.side === side ? h.amount : -h.amount) : 0); }, 0); };
      const interest = r2(sum(['interestincome', 'interestonloanincome'], 'Cr'));
      if (e.sourceType === 'CASHBANK_MEMBER_RECEIPT') {
        const principal = sum(['loansreceivable'], 'Cr');
        if (principal > 0.005) rowOf(e.memberId).tallyStyle += principal;
      }
      if (Math.abs(interest) < 0.005) return;
      const row = rowOf(e.memberId);
      const base = e.sourceId.replace(/-R\d+$/i, '').replace(/-S\d+$/i, '');
      const linked = txOf[e.sourceId] || txOf[base] || [];
      const own = linked.filter(function (x) { return !x.used && Math.abs(x.interest - interest) < 0.01; })[0] || linked.filter(function (x) { return !x.used; })[0];
      let legacy = 0;
      if (own) { own.used = true; legacy = r2(Math.max(0, Math.min(interest, own.legacy))); }
      row.received += interest;
      row.receivedLegacy += legacy;
      row.receipts.push({ t: e.date.getTime(), date: fmt(e.date), entry: base || e.id, loan: e.loanAccountId || (own && own.account) || '', reference: e.reference, amount: interest, legacy: legacy });
    });
    txs.forEach(function (x) { if (x.repayment && x.date >= portalFrom && x.date <= to) rowOf(x.memberId).registerInterest += x.interest; });

    step.name = 'working out the interest due on each loan';
    const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
    loans.forEach(function (loan) {
      if (epfIsFestivalLoan_(loan)) return;
      const memberId = String(epfReadCell_(loan, 'Member ID') || '').trim();
      const account = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
      if (!memberId || !account) return;
      const row = rowOf(memberId);
      const mine = txs.filter(function (x) { return epfLoanAccountIdMatches_(x.account, account) && epfMemberIdMatches_(x.memberId, memberId); });
      try {
        const start = epfIsDueAt_(memberId, loan, startDay, mine, loans), end = epfIsDueAt_(memberId, loan, to, mine, loans);
        if (start.skip) return;
        row.dueStart += start.interest;
        row.dueEnd += end.interest;
        row.dueEndLegacy += Math.min(end.interest, end.legacy);
        row.loans.push({ loan: account, principal: r2(end.principal), rate: Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0, due: r2(end.interest), open: end.principal > 0.005 || end.interest > 0.005 });
        if (step.eachLoan) step.eachLoan(memberId, loan, mine, loans);
        const missing = Math.max(start.missing || 0, end.missing || 0);
        if (missing > 1) row.notes.push('About ' + epfIsMoney_(missing) + ' of interest on ' + account + ' was never put on the loan (the balance after a payment or loan payout does not include it). Check this loan.');
      } catch (error) {
        row.unknown = true;
        row.notes.push('Interest due on ' + account + ' could not be worked out: ' + (error && error.message || error));
      }
    });

    step.name = 'checking loan payouts not yet on the PLAN loan';
    epfLpMissingPayouts_().forEach(function (p) {
      if (epfCbDate_(p.date) > to) return;
      rowOf(p.memberId).notes.push('Loan of ' + epfIsMoney_(p.amount) + ' paid on ' + p.date + ' is not yet on the PLAN loan, so the interest shown is too low. Add it in Cash & Bank → Balances.');
    });
  }

  let tallyRead = false;
  if (from <= EPF_IS_TALLY_END_) {
    step.name = 'reading the interest charged in Tally';
    const tallyTo = to < EPF_IS_TALLY_END_ ? to : EPF_IS_TALLY_END_;
    epfIsTallyInterest_(from, tallyTo).forEach(function (x) { rowOf(x.memberId, x.ledger).tally += x.amount; });
    epfIsTallyReceived_(from, tallyTo).forEach(function (x) { rowOf(x.memberId, x.ledger).tallyReceived += x.amount; });
    tallyRead = true;
    notes.push('Charged in Tally: interest entries on the members’ loan ledgers from ' + fmt(from) + ' to ' + fmt(tallyTo) + '. It was added to the loan balance in Tally, and the receipts there are not split. Received in Tally is therefore worked out: each receipt pays the interest charged up to its date first. What is left is part of the loan balance.');
  }

  step.name = 'adding up';
  const totals = { dueStart: 0, earned: 0, received: 0, receivedLegacy: 0, dueEnd: 0, dueEndLegacy: 0, tally: 0, tallyReceived: 0 };
  let flagged = 0, without = 0;
  const out = Object.keys(rows).map(function (k) {
    const r = rows[k];
    ['dueStart', 'received', 'receivedLegacy', 'dueEnd', 'dueEndLegacy', 'tally', 'tallyReceived'].forEach(function (f) { r[f] = r2(r[f]); });
    r.earned = r2(r.dueEnd + r.received - r.dueStart);
    if (Math.abs(r.registerInterest - r.received) > 1 && r.id) r.notes.push('Interest received is ' + epfIsMoney_(r.received) + ' in the Journal but ' + epfIsMoney_(r.registerInterest) + ' on the loan record' + (r.received > r.registerInterest ? ' (an interest receipt entered outside the loan). Check it.' : '. Check it.'));
    if (r.tallyStyle > 0.5) r.notes.push(epfIsMoney_(r.tallyStyle) + ' was recorded Tally-style (all to the loan), so no interest is separated in it.');
    r.receipts.sort(function (a, b) { return a.t - b.t; });
    r.receipts.forEach(function (x) { delete x.t; });
    r.empty = !r.unknown && !r.notes.length && !r.loans.some(function (l) { return l.open; }) && !r.receipts.length &&
      Math.abs(r.dueStart) + Math.abs(r.dueEnd) + Math.abs(r.received) + Math.abs(r.tally) < 0.005;
    if (r.empty) without++;
    if (r.notes.length) flagged++;
    Object.keys(totals).forEach(function (f) { totals[f] += r[f]; });
    delete r.registerInterest; delete r.tallyStyle;
    return r;
  }).sort(function (a, b) { return a.name.localeCompare(b.name) || a.id.localeCompare(b.id); });
  Object.keys(totals).forEach(function (f) { totals[f] = r2(totals[f]); });
  return { success: true, from: fmt(from), to: fmt(to), fromIso: iso(from), toIso: iso(to), portalPart: portalPart, portalFrom: fmt(portalFrom), startDay: fmt(startDay),
    tally: tallyRead, rows: out, totals: totals, flagged: flagged, without: without, notes: notes };
}

function epfIsTxs_() {
  return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.filter(function (r) {
    const status = epfNormalize_(epfReadCell_(r, 'Verification Status'));
    return status === 'verified' || (!status && epfNormalize_(epfReadCell_(r, 'Accounting Status')) === 'posted');
  }).map(epfIsTx_).filter(function (x) { return x.date; });
}

// One verified Loan Transactions row. "Interest Amount" is all the interest
// paid; the legacy interest balance inside it is in its own column or, when an
// administrator entered it, in the remarks.
function epfIsTx_(r) {
  const type = epfNormalize_(epfReadCell_(r, 'Transaction Type')), remarks = String(epfReadCell_(r, 'Remarks') || '');
  const num = function (f) { return Math.max(0, Number(epfReadCell_(r, f)) || 0); };
  const added = remarks.match(/(?:Legacy interest balance|Extra interest) ₹([\d,.]+)/);
  const interest = num('Interest Amount'), addedLegacy = added ? Number(added[1].replace(/,/g, '')) || 0 : 0;
  return {
    record: r, row: Number(r._rowNumber) || 0, label: String(epfReadCell_(r, 'Transaction Type') || '').trim(), remarks: remarks, addedLegacy: addedLegacy,
    penalty: num('Penalty Amount'), total: num('Total Amount'), months: epfLoanEmiMonthKeys_({ 'EMI Months': epfReadCell_(r, 'EMI Months'), emiMonth: epfReadCell_(r, 'EMI Month') }).map(epfMtMonthLabel_).join(', '),
    mode: String(epfReadCell_(r, 'Payment Mode') || ''), splitReason: String(epfReadCell_(r, 'Administrator Allocation Reason') || '').trim(), reference: String(epfReadCell_(r, 'Bank/UPI Reference') || '').trim(),
    id: String(epfReadCell_(r, 'Transaction ID') || '').trim(), receipt: String(epfReadCell_(r, 'Receipt Number') || '').trim(),
    payment: (remarks.match(/Payment Intimation: ([^\s|]+)/) || [])[1] || '',
    account: String(epfReadCell_(r, 'Loan Account ID') || '').trim(), memberId: String(epfReadCell_(r, 'Member ID') || '').trim(),
    date: epfParseLoanDate_(epfReadCell_(r, 'Transaction Date')), principal: num('Principal Amount'), interest: interest,
    legacy: Math.min(interest, num('Legacy Interest Paid') + addedLegacy),
    disbursement: type.indexOf('disburs') >= 0, repayment: /emi|repayment|partpayment|advance|foreclosure/.test(type)
  };
}

// Principal and interest due on one loan at the end of `day`.
function epfIsDueAt_(memberId, loan, day, txs, loans) {
  const status = epfNormalize_(epfReadCell_(loan, 'Loan Status'));
  const open = epfLoanIsOpen_(loan);
  if (!open && ['closed', 'fullyrepaid', 'settled', 'foreclosed', 'completed', 'consolidated'].indexOf(status) < 0) return { skip: true, principal: 0, interest: 0, legacy: 0 };
  const legacyAt = function (interest) {
    if (!(interest > 0)) return 0;
    return Math.max(0, Number(epfReviewLegacyInterest_(memberId, loan, day, { interest: interest })) || 0);
  };
  const asOf = epfParseLoanDate_(epfReadCell_(loan, 'Outstanding As Of Date'));
  if (open && (!asOf || day >= asOf)) {
    const due = epfLoanDueSnapshot_(memberId, loan, day);
    if (!asOf && !due.snapshotClosingDate) throw new Error('the loan has no balance date (Outstanding As Of Date).');
    return { principal: due.principal, interest: due.interest, legacy: legacyAt(due.interest) };
  }
  const state = { principal: Math.max(0, Number(epfReadCell_(loan, 'Outstanding Principal')) || 0), interest: Math.max(0, Number(epfReadCell_(loan, 'Outstanding Interest')) || 0), date: asOf };
  if (status === 'consolidated') {
    // The balance as it was when it moved into another loan.
    const moved = epfParseLoanDate_(epfReadCell_(loan, 'Consolidation Date'));
    if (moved && day >= moved) return { principal: 0, interest: 0, legacy: 0 };
    const before = epfIsMovedBalance_(loan);
    if (!moved || !before) throw new Error('it was joined to another loan without its earlier balance.');
    state.principal = before.principal; state.interest = before.interest; state.date = moved;
  } else if (!open) {
    const last = txs.reduce(function (m, x) { return !m || x.date > m ? x.date : m; }, null);
    if (last && (!state.date || last > state.date)) state.date = last;
    if (!state.date || day >= state.date) return { principal: 0, interest: 0, legacy: 0 };
    state.principal = 0; state.interest = 0;
  }
  const account = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
  const joined = epfIsJoined_(memberId, account, loan, loans);
  const back = epfIsWorkBack_(state, day, txs.concat(joined), Math.max(0, Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0));
  // Working back can end a paisa or two off the balance stored on the loan.
  const stored = Number(epfReadCell_(loan, 'Legacy Interest Balance at Opening')) || 0, opening = epfParseLoanDate_(epfReadCell_(loan, 'Opening Balance Date'));
  if (opening && epfIsDays_(day, opening) === 1 && Math.abs(back.interest - stored) < 0.05) back.interest = epfCbRound_(stored);
  back.legacy = legacyAt(back.interest);
  return back;
}

// Balances of the member's other loans that were moved into this one.
function epfIsJoined_(memberId, account, loan, loans) {
  return loans.filter(function (l) { return l !== loan && epfNormalize_(epfReadCell_(l, 'Loan Status')) === 'consolidated' && epfLoanAccountIdMatches_(epfReadCell_(l, 'Consolidated Into Account'), account) && epfMemberIdMatches_(epfReadCell_(l, 'Member ID'), memberId); })
    .map(function (l) { const b = epfIsMovedBalance_(l), d = epfParseLoanDate_(epfReadCell_(l, 'Consolidation Date')); return b && d ? { date: d, joined: true, principal: b.principal, interest: b.interest } : null; }).filter(Boolean);
}

function epfIsMovedBalance_(loan) {
  try {
    const b = JSON.parse(String(epfReadCell_(loan, 'Balance Before Consolidation') || ''));
    return { principal: Number(b.principal) || 0, interest: Number(b.interest) || 0 };
  } catch (e) { return null; }
}

// From the balance at state.date back to `day`: undo each verified movement
// and take off the daily interest between them (same rule as the portal:
// principal × rate ÷ 100 × days ÷ 365).
function epfIsWorkBack_(state, day, txs, rate) {
  let principal = state.principal, interest = state.interest, cursor = state.date;
  txs.filter(function (x) { return x.date > day && x.date <= state.date && (x.joined || x.disbursement || x.repayment); })
    .sort(function (a, b) { return b.date - a.date; }).forEach(function (x) {
      interest -= principal * rate / 100 * epfIsDays_(x.date, cursor) / 365;
      cursor = x.date;
      if (x.joined) { principal -= x.principal; interest -= x.interest; }
      else if (x.disbursement) principal -= x.principal;
      else { principal += x.principal; interest += x.interest; }
      principal = Math.max(0, principal);
    });
  interest -= principal * rate / 100 * epfIsDays_(day, cursor) / 365;
  return { principal: epfCbRound_(principal), interest: Math.max(0, epfCbRound_(interest)), missing: interest < 0 ? epfCbRound_(-interest) : 0 };
}

// Interest vouchers on members' loan ledgers in the Tally bridge (read only);
// the member of a ledger is found as in the Member Portfolio register.
// Every Tally line of 01-04-2026 to 30-09-2026 on a member's loan ledger;
// amount is + when the loan goes up (debit) and − when it goes down.
function epfIsTallyLoanLines_() {
  const opening = epfTallyBridgeRows_('Portal Opening Import').records, vouchers = epfTallyBridgeRows_('Portal Voucher Import').records;
  const owner = Object.create(null), conflict = Object.create(null), kind = Object.create(null);
  const kindOf = function (r) { return /festival/i.test(String(r['Ledger Name'] || '')) ? 'FESTIVAL' : epfPortfolioAccountType_(r['Ledger Group'] || r['Group Name'] || r['Tally Group'], r['Ledger Name']); };
  opening.concat(vouchers).forEach(function (r) {
    const key = epfNormalize_(r['Ledger Name']), id = String(r['Member ID'] || '').trim();
    if (!key || !id) return;
    if (owner[key] && epfIsKey_(owner[key]) !== epfIsKey_(id)) conflict[key] = true;
    owner[key] = owner[key] || id;
  });
  opening.forEach(function (r) { const key = epfNormalize_(r['Ledger Name']); if (key && !kind[key]) kind[key] = kindOf(r); });
  const out = [];
  vouchers.forEach(function (r) {
    const key = epfNormalize_(r['Ledger Name']), date = epfPortfolioDate_(r['Date']);
    if (!key || !owner[key] || conflict[key] || !date || date < EPF_IS_TALLY_START_ || date > EPF_IS_TALLY_END_) return;
    if ((kind[key] || kindOf(r)) !== 'LOAN') return;
    const amount = Math.abs(epfPortfolioNumber_(r['Ledger Amt'] || r['Amount'])), type = String(r['Voucher Type'] || '').trim();
    out.push({ memberId: owner[key], date: date, type: type, interest: /interest/i.test(type), voucher: String(r['Invoice Number'] || r['Voucher Number'] || '').trim(), ledger: String(r['Ledger Name'] || '').trim(), amount: /^d/i.test(String(r['DrCr'] || r['Dr/Cr'] || '').trim()) ? amount : -amount });
  });
  return out;
}

function epfIsTallyInterest_(from, to) {
  return epfIsTallyLoanLines_().filter(function (x) { return x.interest && x.date >= from && x.date <= to; });
}

// How much of Tally's interest was received. Tally does not separate it: the
// interest is added to the loan and the whole receipt reduces the loan. So it
// is worked out by the Society's own rule, interest first: each Receipt voucher
// pays the interest charged from 01-04-2026 to its date and not yet paid.
// Journals are not money received. each(date, paid): every receipt's interest.
function epfIsTallyReceived_(from, to, each) {
  const due = Object.create(null), out = Object.create(null);
  epfIsTallyLoanLines_().sort(function (a, b) { return a.date - b.date || (b.interest ? 1 : 0) - (a.interest ? 1 : 0); }).forEach(function (x) {
    if (x.date > to) return;
    const k = epfIsKey_(x.memberId);
    if (x.interest) { due[k] = (due[k] || 0) + x.amount; return; }
    if (x.amount >= 0 || !/receipt/i.test(x.type)) return;
    const paid = Math.min(-x.amount, Math.max(0, due[k] || 0));
    if (paid <= 0) return;
    due[k] -= paid;
    if (x.date >= from && each) each(x.date, paid);
    if (x.date >= from) out[k] = { memberId: x.memberId, ledger: x.ledger, amount: (out[k] ? out[k].amount : 0) + paid };
  });
  return Object.keys(out).map(function (k) { return out[k]; });
}

/* ---------------- Interest working, receipt by receipt ---------------- */

// memberId blank = every member's receipts.
function epfAdminInterestWorking(token, memberId) {
  try {
    epfRequireAdmin_(token);
    return epfIsWorking_(String(memberId || '').trim());
  } catch (error) {
    return { success: false, message: 'The interest working could not be made: ' + (error && error.message || error) };
  }
}

function epfIsNames_() {
  const names = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (m) {
    const id = String(epfReadCell_(m, 'Member ID') || '').trim();
    if (id && !names[epfIsKey_(id)]) names[epfIsKey_(id)] = { id: id, name: String(epfReadCell_(m, 'Full Name') || epfReadCell_(m, 'Member Name') || '').trim() };
  });
  return names;
}

function epfIsWorking_(memberId) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const today = epfParseLoanDate_(new Date());
  const names = epfIsNames_(), txs = epfIsTxs_(), loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
  if (memberId && !names[epfIsKey_(memberId)]) throw new Error('Member "' + memberId + '" was not found. Choose the member from the list.');
  const out = [];
  loans.forEach(function (loan) {
    const owner = String(epfReadCell_(loan, 'Member ID') || '').trim(), account = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
    if (!owner || !account || epfIsFestivalLoan_(loan) || (memberId && !epfMemberIdMatches_(owner, memberId))) return;
    const who = names[epfIsKey_(owner)] || { id: owner, name: '' };
    const mine = txs.filter(function (x) { return epfLoanAccountIdMatches_(x.account, account) && epfMemberIdMatches_(x.memberId, owner); });
    let w;
    try { w = epfIsLoanWorking_(owner, loan, mine, loans, today); }
    catch (error) { w = { error: String(error && error.message || error), receipts: [] }; }
    if (!w) return;
    out.push(Object.assign(w, { memberId: who.id, name: who.name, loan: account, loanType: String(epfReadCell_(loan, 'Loan Type') || '') }));
  });
  out.sort(function (a, b) { return a.name.localeCompare(b.name) || a.memberId.localeCompare(b.memberId) || a.loan.localeCompare(b.loan); });
  return { success: true, memberId: memberId, loans: out, today: Utilities.formatDate(today, tz, 'dd-MM-yyyy'),
    members: Object.keys(names).map(function (k) { return names[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name); }) };
}

// Works the loan forward from 30-09-2026 (or its first payout). Each receipt
// is worked out from the balance the earlier RECORDED receipts left, so one
// wrong receipt shows its own difference and does not spoil the later ones.
function epfIsLoanWorking_(memberId, loan, txs, loans, today) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const next = function (d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); };
  const r2 = epfCbRound_;
  const startDay = new Date(EPF_CB_BOOK_START_.getFullYear(), EPF_CB_BOOK_START_.getMonth(), EPF_CB_BOOK_START_.getDate() - 1);
  const start = epfIsDueAt_(memberId, loan, startDay, txs, loans);
  if (start.skip) return null;
  const rate = Math.max(0, Number(epfReadCell_(loan, 'Annual Interest Rate')) || 0);
  // The interest carried in is the legacy interest balance stored on the loan
  // when it was opened on 01-10-2026; otherwise what the balance works back to.
  const opening = epfParseLoanDate_(epfReadCell_(loan, 'Opening Balance Date'));
  const cell = function (f) { const v = epfReadCell_(loan, f); return v === '' || v == null || !isFinite(Number(v)) ? null : Math.max(0, Number(v)); };
  let carried = start.interest;
  if (opening && opening.getTime() === EPF_CB_BOOK_START_.getTime()) {
    const stored = cell('Legacy Interest Balance at Opening');
    carried = stored != null ? stored : (cell('Opening Interest') || 0);
  }
  const account = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
  const moved = epfNormalize_(epfReadCell_(loan, 'Loan Status')) === 'consolidated' ? epfParseLoanDate_(epfReadCell_(loan, 'Consolidation Date')) : null;
  const events = txs.filter(function (x) { return x.date > startDay && x.date <= today && (x.disbursement || x.repayment); }).concat(epfIsJoined_(memberId, account, loan, loans).filter(function (x) { return x.date > startDay && x.date <= today; }))
    .sort(function (a, b) {
      // Same day: money paid out or joined first, then the receipt that took the interest.
      return a.date - b.date || (a.repayment ? 1 : 0) - (b.repayment ? 1 : 0) || (b.interest || 0) - (a.interest || 0) || (a.row || 0) - (b.row || 0);
    });
  let principal = start.principal, legacy = carried, other = 0, cursor = startDay, segments = [], lastReceipt = null;
  const receipts = [], paidOut = [], lines = [], dues = epfIsEmiDues_(loan, today);
  const run = function (to) {
    const days = epfIsDays_(cursor, to);
    if (days > 0 && principal > 0.005) {
      const interest = principal * rate / 100 * days / 365;
      segments.push({ from: fmt(next(cursor)), to: fmt(to), days: days, principal: r2(principal), interest: r2(interest), raw: interest });
    }
    if (to > cursor) cursor = to;
  };
  events.forEach(function (x) {
    run(x.date);
    if (!x.repayment) {
      principal += x.principal;
      if (x.joined) other += x.interest;
      paidOut.push({ date: fmt(x.date), amount: r2(x.principal), interest: x.joined ? r2(x.interest) : 0, joined: !!x.joined, text: x.joined ? 'Balance of another loan joined to this one' : 'Loan paid to the member' });
      lines.push({ kind: 'PAYOUT', day: x.date, payout: paidOut.length - 1, principalAfter: r2(principal) });
      return;
    }
    const fresh = segments.reduce(function (s, g) { return s + g.raw; }, 0);
    const total = r2(x.total || x.principal + x.interest + x.penalty);
    legacy += x.addedLegacy;
    const due = r2(legacy + other + fresh);
    const before = principal, legacyDue = r2(legacy), otherDue = r2(other);
    const available = Math.max(0, r2(total - x.penalty));
    const afterTopUp = /before (?:the loan (?:top-up|payout)|later entries of the loan)/.test(x.remarks), fromPenalty = /penalty/i.test(x.mode);
    const why = [];
    let expected = Math.min(available, due);
    if (afterTopUp || fromPenalty) { expected = 0; why.push(afterTopUp ? 'Recorded after a later entry of the loan as a principal reduction (Society’s rule), so no interest is taken from it.' : 'Late penalty moved to the loan principal, so no interest is taken from it.'); }
    else if (/Legacy interest only/.test(x.remarks)) { expected = available; why.push('Recorded as legacy interest balance only.'); }
    else if (x.splitReason) { expected = x.interest; why.push('Split entered by an administrator: ' + x.splitReason); }
    else if (lastReceipt && lastReceipt.date.getTime() === x.date.getTime() && due < 0.01) why.push((x.reference && x.reference === lastReceipt.reference ? 'Same bank amount as' : 'Same date as') + ' the receipt above, which already took all the interest up to ' + fmt(x.date) + '. So this whole amount reduces the principal.');
    else if (available + 0.005 < due) why.push('The amount is less than the interest due, so all of it is interest and the rest of the interest stays due.');
    if (x.addedLegacy > 0) why.push(epfIsMoney_(x.addedLegacy) + ' of legacy interest balance was entered when the payment was verified.');
    if (x.penalty > 0.005) why.push(epfIsMoney_(x.penalty) + ' of the amount was taken as late penalty.');
    expected = r2(expected);
    const difference = r2(x.interest - expected);
    if (Math.abs(difference) >= 1) why.push('Recorded interest is ' + epfIsMoney_(Math.abs(difference)) + (difference > 0 ? ' more' : ' less') + ' than this working. Usual causes: a loan payout or the legacy interest balance was put on the loan after this receipt was recorded, or a receipt was removed. Nothing is changed here.');
    const legacyPaid = Math.min(x.interest, x.legacy);
    receipts.push({
      row: x.row, date: fmt(x.date), type: x.label, months: x.months, amount: total, payment: x.payment || x.receipt || x.id, reference: x.reference,
      principalBefore: r2(before), rate: rate, segments: segments.map(function (g) { return { from: g.from, to: g.to, days: g.days, principal: g.principal, interest: g.interest }; }),
      days: segments.reduce(function (s, g) { return s + g.days; }, 0), fresh: r2(fresh), legacyDue: legacyDue, otherDue: otherDue, due: due,
      addedLegacy: r2(x.addedLegacy), addedFor: (x.remarks.match(/(?:Legacy interest balance|Extra interest) ₹[\d,.]+ for (\d{2}-\d{2}-\d{4} to \d{2}-\d{2}-\d{4})/) || [])[1] || '',
      worked: expected, interest: r2(x.interest), legacyPaid: r2(legacyPaid), principal: r2(x.principal), penalty: r2(x.penalty),
      principalAfter: r2(Math.max(0, before - x.principal)), interestLeft: r2(Math.max(0, due - x.interest)), difference: difference, why: why
    });
    lines.push({ kind: 'RECEIPT', day: x.date, receipt: receipts.length - 1, principalAfter: r2(Math.max(0, before - x.principal)), emis: dues.pay(x) });
    // Recorded split: legacy interest balance first, then the other interest.
    legacy = Math.max(0, legacy - legacyPaid);
    other = Math.max(0, other + fresh - (x.interest - legacyPaid));
    principal = Math.max(0, principal - x.principal);
    segments = []; lastReceipt = x;
  });
  const result = { rate: rate, startDate: fmt(startDay), startPrincipal: r2(start.principal), startLegacy: r2(carried), receipts: receipts, payouts: paidOut };
  const open = epfLoanIsOpen_(loan);
  if (!moved && open) {
    run(today);
    const worked = r2(legacy + other + segments.reduce(function (s, g) { return s + g.raw; }, 0));
    const shown = epfIsDueAt_(memberId, loan, today, txs, loans);
    result.now = { date: fmt(today), principal: r2(principal), interest: worked, legacy: r2(legacy), segments: segments.map(function (g) { return { from: g.from, to: g.to, days: g.days, principal: g.principal, interest: g.interest }; }),
      shownPrincipal: shown.principal, shownInterest: shown.interest, difference: r2(shown.interest - worked) };
  } else if (!receipts.length && !paidOut.length && !moved) return null;
  else {
    result.closed = true;
    if (moved && moved > startDay && moved <= today) {
      run(moved);
      result.movedOn = { date: fmt(moved), segments: segments.map(function (g) { return { from: g.from, to: g.to, days: g.days, principal: g.principal, interest: g.interest }; }) };
    } else if (!receipts.length && !paidOut.length) return null;
  }
  // A closed or fully paid loan has no EMI left to ask for.
  const owes = !!result.now && result.now.principal + result.now.interest >= 1;
  result.emi = dues.emi; result.bulk = dues.bulk;
  Object.assign(result, dues.finish(lines, owes));
  return result;
}

// The EMI months of one loan for the "Dues and receipts" table. Months and
// amounts are those RECORDED on the receipts (EMI Month Allocation Details), and
// the due dates are the portal's own schedule, so the table follows whatever
// rule the receipts were booked by.
function epfIsEmiDues_(loan, today) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata', r2 = epfCbRound_;
  const bulk = typeof epfLoanIsBulk_ === 'function' && epfLoanIsBulk_(loan);
  const emi = bulk ? 0 : r2(Math.max(0, Number(epfReadCell_(loan, 'EMI Amount')) || 0));
  const emiOf = bulk ? function () { return 0; } : epfLoanEmiOf_(loan); // EMI of each month (EmiRevision.js)
  const first = epfParseLoanDate_(epfReadCell_(loan, 'First EMI Date')), baseline = epfLoanEmiScheduleBaseline_(loan);
  const months = {};
  const month = function (key) {
    if (!months[key]) {
      const y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7));
      const due = new Date(y, m - 1, Math.min(first ? first.getDate() : 5, new Date(y, m, 0).getDate()));
      months[key] = { key: key, due: due, paid: 0, seen: false };
    }
    return months[key];
  };
  // With no receipts given, the schedule returns every EMI month up to today.
  if (emi > 0) epfLoanEmiPenaltySchedule_(loan, [], today, baseline).rows.forEach(function (x) { if (month(x.monthKey).due > today) delete months[x.monthKey]; });
  let paidAll = 0;   // every receipt towards the loan, for the overdue (LoanOverdue.js)
  const out = function (m, due) {
    const left = r2(Math.max(0, emiOf(m.key) - m.paid));
    return { month: epfMtMonthLabel_(m.key), dueDate: Utilities.formatDate(m.due, tz, 'dd-MM-yyyy'), due: due, first: !m.seen, left: left < 0.02 ? 0 : left, early: m.due > today };
  };
  return {
    emi: emi, bulk: bulk,
    // The months one receipt was booked to: due before it, and left after it.
    pay: function (x) {
      if (emi > 0 && x.record && (!baseline || x.date > baseline)) paidAll += epfLoanPaidTowardsEmi_(x.record, x.total, x.penalty);
      if (!(emi > 0) || !epfVerifiedEmiDesignation_(x.record, epfNormalize_(x.label)) || (baseline && x.date <= baseline)) return [];
      const given = epfVerifiedEmiMonthAllocations_(x.record, emiOf, x.total, x.penalty);
      return Object.keys(given).sort().map(function (key) {
        const m = month(key), before = r2(Math.max(0, emiOf(key) - m.paid));
        m.paid += given[key];
        const line = Object.assign(out(m, before), { paid: r2(given[key]) });
        m.seen = true;
        return line;
      });
    },
    // Adds a line for each month with no receipt, by its due date, and the totals.
    finish: function (lines, owes) {
      const all = Object.keys(months).sort().map(function (k) { return months[k]; }).filter(function (m) { return m.seen || (owes && m.due <= today); });
      all.filter(function (m) { return !m.seen; }).forEach(function (m) {
        const at = lines.findIndex(function (l) { return l.day > m.due; });
        lines.splice(at < 0 ? lines.length : at, 0, { kind: 'DUE', day: m.due, emis: [out(m, emiOf(m.key))] });
      });
      const left = function (m) { const v = r2(Math.max(0, emiOf(m.key) - m.paid)); return owes && v >= 0.02 ? v : 0; };
      // Overdue = total EMI due to today less everything paid towards the loan
      // (LoanOverdue.js), the same figure as the member's loan screen.
      const dueNow = Object.keys(months).sort().map(function (k) { return months[k]; }).filter(function (m) { return m.due <= today; });
      const byTotal = epfOverdueByTotal_(dueNow.map(function (m) { return { key: m.key, amount: emiOf(m.key) }; }), paidAll).rows;
      const late = owes ? byTotal.filter(function (r) { return r.unpaid >= 0.02; }) : [];
      if (!owes) lines.forEach(function (l) { (l.emis || []).forEach(function (e) { e.left = 0; }); });
      lines.forEach(function (l) { delete l.day; });
      return { lines: lines, emiTotal: r2(all.reduce(function (s, m) { return s + emiOf(m.key); }, 0)), emiLeft: r2(all.reduce(function (s, m) { return s + left(m); }, 0)),
        overdue: r2(late.reduce(function (s, r) { return s + r.unpaid; }, 0)), overdueMonths: late.map(function (r) { return epfMtMonthLabel_(r.key); }) };
    }
  };
}

/* ---------------- Legacy interest balance of each open loan ---------------- */

function epfAdminLegacyInterestList(token) {
  try {
    epfRequireAdmin_(token);
    return epfPrWithBridgeMemo_(epfIsLegacyList_);
  } catch (error) {
    return { success: false, message: 'The legacy interest list could not be made: ' + (error && error.message || error) };
  }
}

function epfIsLegacyList_() {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const r2 = epfCbRound_;
  const names = epfIsNames_(), txs = epfIsTxs_(), loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
  const today = epfParseLoanDate_(new Date());
  const totals = { worked: 0, onLoan: 0, entered: 0, paid: 0, left: 0, missing: 0 };
  const rows = loans.filter(function (l) { return epfLoanIsOpen_(l) && !epfIsFestivalLoan_(l) && epfReadCell_(l, 'Member ID') && epfReadCell_(l, 'Loan Account ID'); }).map(function (loan) {
    const row = epfIsLegacyRow_(loan, names, txs, loans, today);
    Object.keys(totals).forEach(function (f) { totals[f] += row[f] || 0; });
    return row;
  }).sort(function (a, b) { return a.name.localeCompare(b.name) || a.loan.localeCompare(b.loan); });
  Object.keys(totals).forEach(function (f) { totals[f] = r2(totals[f]); });
  return Object.assign({ success: true, today: fmt(today), rows: rows, totals: totals }, epfIsVoidCheck_(names, txs, loans, today));
}

// Loans left with too much interest by a payment voided before 23-12-2026:
// the void then put the legacy interest of that payment back twice. Read only.
// Voids made since then carry "Interest put back" in the remarks and are right.
function epfIsVoidCheck_(names, txs, loans, today) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata', r2 = epfCbRound_;
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const byLoan = Object.create(null);
  let checked = 0;
  epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.forEach(function (r) {
    if (epfNormalize_(epfReadCell_(r, 'Verification Status')) !== 'voidedafterverification') return;
    const x = epfIsTx_(r), over = r2((Number(epfReadCell_(r, 'Legacy Interest Paid')) || 0) + x.addedLegacy);
    if (!x.date || over < 1 || /\| Interest put back ₹/.test(x.remarks)) return;
    checked++;
    x.over = over;
    x.voided = epfCbDate_(epfReadCell_(r, 'Voided At'));
    const loan = loans.find(function (l) { return epfLoanAccountIdMatches_(epfReadCell_(l, 'Loan Account ID'), x.account) && epfMemberIdMatches_(epfReadCell_(l, 'Member ID'), x.memberId); });
    if (!loan) return;
    const g = byLoan[loan._rowNumber] = byLoan[loan._rowNumber] || { loan: loan, list: [] };
    g.list.push(x);
  });
  const rows = Object.keys(byLoan).map(function (k) {
    const loan = byLoan[k].loan, list = byLoan[k].list, last = list[list.length - 1];
    const memberId = String(epfReadCell_(loan, 'Member ID')).trim(), account = String(epfReadCell_(loan, 'Loan Account ID')).trim();
    const who = names[epfIsKey_(memberId)] || { id: memberId, name: '' }, over = r2(list.reduce(function (s, x) { return s + x.over; }, 0));
    const opening = epfCbDate_(epfReadCell_(loan, 'Opening Balance Date')), stored = epfReadCell_(loan, 'Legacy Interest Balance at Opening');
    let onLoan = 0, taken = 0, unsure = false;
    if (opening && opening.getTime() === EPF_CB_BOOK_START_.getTime() && stored !== '' && stored != null) {
      // The loan's own working, from its stored opening balance, shows what is too much.
      try {
        const w = epfIsLoanWorking_(memberId, loan, txs.filter(function (x) { return epfLoanAccountIdMatches_(x.account, account) && epfMemberIdMatches_(x.memberId, memberId); }), loans, today);
        if (w && w.now) onLoan = Math.min(over, Math.max(0, w.now.difference));
        const first = Math.min.apply(null, list.map(function (x) { return x.row; }));
        taken = Math.min(r2(over - onLoan), r2(((w && w.receipts) || []).reduce(function (s, x) { return s + (x.row > first && x.difference >= 1 ? x.difference : 0); }, 0)));
      } catch (error) { unsure = true; }
    } else {
      // No stored opening balance: only a loan untouched since the void can be told.
      const asOf = epfCbDate_(epfReadCell_(loan, 'Outstanding As Of Date')), now = Number(epfReadCell_(loan, 'Outstanding Interest')) || 0;
      const right = (Number(epfReadCell_(last.record, 'New Outstanding Interest')) || 0) + epfLoanTxInterestTaken_(last.record);
      if (asOf && asOf.getTime() === last.date.getTime() && Math.abs(now - right) < 0.05) return null;
      if (asOf && asOf.getTime() === last.date.getTime() && Math.abs(now - right - last.over) < 0.05) onLoan = last.over;
      else unsure = true;
    }
    // A paisa of rounding between two workings is not a difference.
    if (Math.abs(over - onLoan) < 0.05) onLoan = over; else if (Math.abs(over - taken) < 0.05) taken = over;
    onLoan = r2(onLoan); taken = r2(taken);
    if (!unsure && onLoan < 1 && taken < 1) return null;
    return { memberId: who.id, name: who.name, loan: account, closed: !epfLoanIsOpen_(loan), over: over, onLoan: onLoan, taken: taken, unsure: unsure,
      payments: list.map(function (x) { return { date: fmt(x.date), payment: x.payment || x.receipt || x.id, amount: r2(x.total || x.principal + x.interest), over: x.over, voided: fmt(x.voided) }; }) };
  }).filter(Boolean).sort(function (a, b) { return a.name.localeCompare(b.name) || a.loan.localeCompare(b.loan); });
  return { voidRows: rows, voidChecked: checked };
}

// The legacy interest balance of one loan: how it was worked out from the
// Tally entries, what is on the loan, paid and left.
function epfIsLegacyRow_(loan, names, txs, loans, today) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata', r2 = epfCbRound_;
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const memberId = String(epfReadCell_(loan, 'Member ID')).trim(), account = String(epfReadCell_(loan, 'Loan Account ID')).trim();
  const who = names[epfIsKey_(memberId)] || { id: memberId, name: '' };
  const num = function (f) { const v = epfReadCell_(loan, f); return v === '' || v == null || !isFinite(Number(v)) ? null : Math.max(0, Number(v)); };
  const mine = txs.filter(function (x) { return x.repayment && epfLoanAccountIdMatches_(x.account, account) && epfMemberIdMatches_(x.memberId, memberId); });
  const opening = epfCbDate_(epfReadCell_(loan, 'Opening Balance Date')), through = epfCbDate_(epfReadCell_(loan, 'Legacy Interest Through Date'));
  const closing = opening ? new Date(opening.getFullYear(), opening.getMonth(), opening.getDate() - 1) : null;
  const addition = num('Legacy Interest Calculated Addition'), base = num('Legacy Interest Base Amount') || 0;
  const stored = num('Legacy Interest Balance at Opening');
  const onLoan = r2(stored != null ? stored : Math.max(num('Opening Interest') || 0, addition != null ? base + addition : 0));
  const row = { memberId: who.id, name: who.name, loan: account, rate: num('Annual Interest Rate') || 0, from: '', to: fmt(closing), parts: [], carried: 0, worked: null, onLoan: onLoan,
    entered: r2(mine.reduce(function (s, x) { return s + x.addedLegacy; }, 0)), paid: r2(mine.reduce(function (s, x) { return s + x.legacy; }, 0)), left: 0, missing: 0, notes: [],
    receipts: mine.filter(function (x) { return x.legacy > 0.005; }).sort(function (a, b) { return a.date - b.date; }).map(function (x) { return { date: fmt(x.date), payment: x.payment || x.receipt || x.id, amount: r2(x.legacy) }; }) };
  if (!opening || opening > EPF_CB_BOOK_START_) {
    row.notes.push(opening ? 'The loan was opened or topped up in the portal on ' + fmt(opening) + '; the interest carried in then is shown, not worked out again.' : 'The loan has no opening balance date from Tally, so no legacy interest can be worked out.');
  } else if (!through) {
    row.notes.push('The date up to which Tally charged interest is not on the loan, so it cannot be worked out.');
  } else if (through >= closing) {
    row.worked = onLoan;
    row.notes.push('Tally charged interest up to ' + fmt(through) + ', so there is nothing more to work out before ' + fmt(opening) + '.');
  } else {
    row.from = fmt(new Date(through.getFullYear(), through.getMonth(), through.getDate() + 1));
    row.carried = r2(addition != null ? base : onLoan);
    try {
      const calc = epfLegacyLoanTallyInterestCalculation_({ memberId: memberId, loanType: String(epfReadCell_(loan, 'Loan Type') || '').trim(), legacyInterestThroughDate: through, outstandingAsOfDate: closing,
        outstandingPrincipal: r2(num('Opening Principal') - (Number(epfReadCell_(loan, 'Opening Correction Amount')) || 0)), annualInterestRate: row.rate, legacyInterestBaseAmount: row.carried });
      row.worked = r2(calc.total);
      row.parts = (calc.parts || []).map(function (p) { return { from: fmt(p.from), to: fmt(p.to), days: p.days, principal: r2(p.principal), counted: p.counted, interest: p.counted ? r2(p.principal * row.rate / 100 * p.days / 365) : 0 }; });
    } catch (error) { row.notes.push('It could not be worked out from the Tally entries: ' + (error && error.message || error)); }
  }
  try { row.left = r2(epfIsDueAt_(memberId, loan, today, mine, loans).legacy); }
  catch (error) { row.notes.push('The balance left could not be read: ' + (error && error.message || error)); }
  if (row.worked != null) {
    const gap = r2(row.worked - onLoan - row.entered);
    if (gap >= 1) { row.missing = gap; row.notes.push(epfIsMoney_(gap) + ' is worked out but not yet on the loan, so the member is not being asked for it. See “Put loan balances right” in Cash & Bank.'); }
    else if (gap <= -1) row.notes.push('The loan has ' + epfIsMoney_(-gap) + ' more than this working. Check it with the Tally entries.');
  }
  return row;
}

/* ---------------- One member's interest statement from 01-04-2026 ---------------- */

// Member's own login (also inside View Member Portal). makePdf also returns
// the statement as a PDF to download.
function epfGetMyInterestStatement(token, makePdf) {
  try {
    const session = validateMemberSession(token);
    if (!session || !session.success) return session || { success: false, message: 'Please sign in again.' };
    return epfIsStatementResult_(String(session.memberId || '').trim(), false, makePdf === true);
  } catch (error) {
    Logger.log('epfGetMyInterestStatement: ' + (error && error.stack || error));
    return { success: false, message: 'Your interest statement could not be made now. Please try again, or ask the Society office.' };
  }
}

function epfAdminMemberInterestStatement(token, memberId, makePdf) {
  try {
    epfRequireAdmin_(token);
    if (!String(memberId || '').trim()) throw new Error('Choose a member.');
    return epfIsStatementResult_(String(memberId).trim(), true, makePdf === true);
  } catch (error) {
    return { success: false, message: 'The interest statement could not be made: ' + (error && error.message || error) };
  }
}

function epfIsStatementResult_(memberId, office, makePdf) {
  const s = epfPrWithBridgeMemo_(function () { return epfIsStatement_(memberId, office); });
  s.html = epfIsStatementHtml_(s);
  s.fileName = 'Interest-statement-' + String(s.memberId).replace(/[^A-Za-z0-9-]/g, '') + '-' + s.from + '-to-' + s.to;
  if (makePdf) {
    const page = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;font-size:10pt;color:#000}h1{font-size:12.5pt;text-align:center;margin:0}h2{font-size:11.5pt;text-align:center;margin:4px 0 12px}p{margin:5px 0}' +
      'table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #777;padding:4px 5px;text-align:left;vertical-align:top}th{background:#eee}.ie-num{text-align:right;white-space:nowrap}.ie-day{white-space:nowrap}.ie-part td,.ie-total td{font-weight:bold}.ie-part td{background:#f4f4f4}tr{page-break-inside:avoid}small{font-size:8.5pt}</style></head><body>' +
      '<h1>THE EMPLOYEES’ PROVIDENT FUND STAFF CO-OPERATIVE CREDIT SOCIETY LIMITED (R)</h1><h2>Navanagar, Hubballi – 580025</h2>' + s.html + '<p><small>Made by the Society portal on ' + s.to + '. No signature is needed.</small></p></body></html>';
    // If Google cannot make the PDF, the screen opens the same page to print.
    s.page = page;
    try { s.pdf = Utilities.base64Encode(Utilities.newBlob(page, 'text/html', s.fileName + '.html').getAs('application/pdf').getBytes()); }
    catch (error) { Logger.log('Interest statement PDF: ' + (error && error.message || error)); }
  }
  return s;
}

// Tally's interest was added to the loan balance in Tally, so it is inside the
// principal of 30-09-2026. The legacy interest balance starts the day after
// Tally's last interest entry and the portal's own interest on 01-10-2026, so
// the three parts follow each other and nothing is counted twice.
// office = true adds the figures only the office should act on.
function epfIsStatement_(memberId, office) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata', r2 = epfCbRound_;
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const key = function (text) { const p = String(text).split('-'); return p[2] + p[1] + p[0]; };
  const work = epfIsWorking_(memberId), names = epfIsNames_(), who = names[epfIsKey_(memberId)] || { id: memberId, name: '' };
  const today = epfParseLoanDate_(new Date()), notes = [];
  const total = { tally: 0, legacy: 0, portal: 0, charged: 0, received: 0, due: 0 };
  const tally = epfIsTallyInterest_(EPF_IS_TALLY_START_, EPF_IS_TALLY_END_).filter(function (x) { return epfIsKey_(x.memberId) === epfIsKey_(memberId); })
    .sort(function (a, b) { return a.date - b.date; });
  const tallyRows = tally.map(function (x) {
    total.tally += x.amount;
    return { kind: 'TALLY', date: fmt(x.date), text: (x.amount < 0 ? 'Interest reversed' : 'Interest on advance') + (x.voucher ? ', voucher ' + x.voucher : ''), charged: r2(x.amount) };
  });
  const lastTally = tally.length ? tally[tally.length - 1].date : null;

  const txs = epfIsTxs_(), loanRecords = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
  const mineOpen = work.loans.filter(function (w) { return w.startPrincipal > 0.005 || w.startLegacy > 0.005; });
  const loans = work.loans.map(function (w) {
    const out = { loan: w.loan, rate: w.rate, legacy: [], portal: [], due: 0, closed: !!w.closed };
    if (w.error) { out.failed = true; notes.push('Loan ' + w.loan + ' could not be worked out' + (office ? ': ' + w.error : '. Please ask the Society office.')); return out; }
    let due = 0;
    const legacy = function (row) { due = r2(due + row.charged); total.legacy += row.charged; row.kind = 'LEGACY'; row.due = due; (out.portal.length ? out.portal : out.legacy).push(row); };
    const record = loanRecords.find(function (l) { return epfLoanAccountIdMatches_(epfReadCell_(l, 'Loan Account ID'), w.loan) && epfMemberIdMatches_(epfReadCell_(l, 'Member ID'), memberId); });
    const opening = record && epfCbDate_(epfReadCell_(record, 'Opening Balance Date')), fromTally = !!opening && opening.getTime() === EPF_CB_BOOK_START_.getTime();
    const lg = record && fromTally ? epfIsLegacyRow_(record, names, txs, loanRecords, today) : null;
    if (w.startLegacy > 0.005) {
      const counted = lg ? lg.parts.filter(function (p) { return p.counted; }) : [], sum = r2(counted.reduce(function (s, p) { return s + p.interest; }, 0));
      if (counted.length && lg.carried < 0.005 && Math.abs(sum - w.startLegacy) < 1) {
        let left = w.startLegacy;
        counted.forEach(function (p, i) {
          const amount = i === counted.length - 1 ? r2(left) : p.interest;
          left -= amount;
          legacy({ date: p.from + ' to ' + p.to, text: 'Legacy interest', days: p.days, principal: p.principal, charged: amount });
        });
        if (counted.length < lg.parts.length) notes.push('Legacy interest is counted only for months in which an EMI was received, from ' + lg.from + ' to ' + lg.to + '.');
      } else legacy({ date: lg && lg.from ? lg.from + ' to ' + lg.to : 'Up to ' + w.startDate, text: fromTally ? 'Legacy interest balance' : 'Interest due, brought forward', charged: w.startLegacy });
    }
    if (lg && lg.missing >= 1) notes.push(office ? 'Loan ' + w.loan + ': legacy interest of ' + epfIsMoney_(lg.missing) + ' (' + lg.from + ' to ' + lg.to + ') is worked out but not on the loan, so it is not in this statement. See “Put loan balances right” in Cash & Bank.'
      : 'The interest from ' + lg.from + ' to ' + lg.to + ' is not in this statement yet. The Society office will check it.');
    // The date Tally's interest ends must be the date the legacy interest starts from.
    const through = record && fromTally ? epfCbDate_(epfReadCell_(record, 'Legacy Interest Through Date')) : null;
    if (mineOpen.length === 1 && mineOpen[0] === w && through && lastTally && fmt(through) !== fmt(lastTally))
      notes.push(office ? 'Loan ' + w.loan + ': the loan says Tally charged interest up to ' + fmt(through) + ', but the last interest voucher is dated ' + fmt(lastTally) + '. Check that no days are left out or counted twice.'
        : 'The dates between the Tally interest and the legacy interest are to be checked by the Society office.');

    let waiting = [];
    const segment = function (g) {
      waiting = waiting.filter(function (p) { return key(p.date) >= key(g.from) || !payout(p); });
      due = r2(due + g.interest); total.portal += g.interest;
      out.portal.push({ kind: 'PORTAL', date: g.from + ' to ' + g.to, text: 'Interest at ' + w.rate + '%', days: g.days, principal: g.principal, charged: g.interest, due: due });
      waiting = waiting.filter(function (p) { return key(p.date) > key(g.to) || !payout(p); });
    };
    const payout = function (p) {
      due = r2(due + p.interest);
      out.portal.push({ kind: 'PAYOUT', date: p.date, text: p.text + ': ' + epfIsPlain_(p.amount) + (p.interest > 0.005 ? ' and its unpaid interest ' + epfIsPlain_(p.interest) : ''), due: due });
      return true;
    };
    w.lines.forEach(function (l) {
      if (l.kind === 'PAYOUT') { waiting.push(w.payouts[l.payout]); return; }
      if (l.kind !== 'RECEIPT') return;
      const x = w.receipts[l.receipt];
      x.segments.forEach(segment);
      waiting.forEach(payout); waiting = [];
      if (x.addedLegacy > 0.005) legacy({ date: x.addedFor || x.date, text: 'Legacy interest balance, entered with the payment of ' + x.date, charged: x.addedLegacy });
      if (x.interest - due >= 0.05) {
        // Keeps charged − paid = due, and says so.
        const more = r2(x.interest - due);
        due = r2(due + more); total.portal += more;
        out.portal.push({ kind: 'PORTAL', date: x.date, text: 'Interest recorded in this receipt above the working', charged: more, due: due });
        notes.push('The interest recorded on ' + x.date + ' is ' + epfIsPlain_(more) + ' more than worked out here.' + (office ? '' : ' Please ask the Society office.'));
      }
      due = Math.max(0, r2(due - x.interest)); total.received += x.interest;
      if (due < 0.05) due = 0;
      out.portal.push({ kind: 'RECEIPT', date: x.date, text: 'Received ' + epfIsPlain_(x.amount) + ' (' + x.type + (x.months ? ', ' + x.months : '') + '): interest ' + epfIsPlain_(x.interest) + (x.legacyPaid > 0.005 ? ', of it legacy interest ' + epfIsPlain_(x.legacyPaid) : '') + ', principal ' + epfIsPlain_(x.principal), received: x.interest, due: due });
    });
    ((w.now || w.movedOn || {}).segments || []).forEach(segment);
    waiting.forEach(payout);
    if (w.movedOn) { out.portal.push({ kind: 'PAYOUT', date: w.movedOn.date, text: 'Loan joined to your PLAN loan with its unpaid interest ' + epfIsPlain_(due), due: 0 }); due = 0; }
    out.due = w.now ? due : 0;
    total.due += out.due;
    if (w.now && Math.abs(w.now.shownInterest - due) >= 1) notes.push('The loan screen shows interest due ' + epfIsPlain_(w.now.shownInterest) + ' on loan ' + w.loan + ', this statement ' + epfIsPlain_(due) + '.' + (office ? ' Check this loan.' : ' Please ask the Society office.'));
    return out;
  });
  total.charged = total.tally + total.legacy + total.portal;
  Object.keys(total).forEach(function (f) { total[f] = r2(total[f]); });
  return { success: true, memberId: who.id, name: who.name, from: fmt(EPF_IS_TALLY_START_), to: fmt(today), tally: tallyRows, loans: loans, totals: total, notes: notes,
    empty: !tallyRows.length && !loans.length };
}

function epfIsPlain_(n) { return epfCbRound_(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

// One table for the screen and the PDF.
function epfIsStatementHtml_(s) {
  const esc = function (v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  const num = function (v) { return '<td class="ie-num">' + (v == null || v === '' ? '' : epfIsPlain_(v)) + '</td>'; };
  const row = function (x) { return '<tr' + (x.kind === 'RECEIPT' || x.kind === 'PAYOUT' ? ' class="ie-sub"' : '') + '><td class="ie-day">' + esc(x.date).replace(' to ', '<br>to ') + '</td><td>' + esc(x.text) + '</td><td class="ie-num">' + (x.days == null ? '' : x.days) + '</td>' + num(x.principal) + num(x.charged) + num(x.received) + num(x.due) + '</tr>'; };
  const part = function (text) { return '<tr class="ie-part"><td colspan="7">' + esc(text) + '</td></tr>'; };
  const sum = function (text, charged, received, due) { return '<tr class="ie-total"><td></td><td>' + esc(text) + '</td><td></td><td></td>' + num(charged) + num(received) + num(due) + '</tr>'; };
  const t = s.totals, many = s.loans.length > 1, letters = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];
  const head = '<p><strong>Interest statement: ' + esc(s.from) + ' to ' + esc(s.to) + '</strong><br>' + esc(s.name) + ' · Member ID ' + esc(s.memberId) + (s.loans.length ? ' · Loan ' + s.loans.map(function (l) { return esc(l.loan); }).join(', ') : '') + '</p>';
  if (s.empty) return head + '<p>There is no loan interest in this period.</p>';
  let n = 0, body = part('A. Booked in Tally (Interest on Advance vouchers), 01-04-2026 to 30-09-2026');
  body += s.tally.map(row).join('') || '<tr><td></td><td>No interest voucher in this period</td><td></td><td></td><td></td><td></td><td></td></tr>';
  body += sum('Total booked in Tally', t.tally);
  s.loans.forEach(function (l) {
    if (l.failed) return;
    const name = many ? ', loan ' + l.loan : '';
    if (l.legacy.length) body += part((letters[n++] || '') + '. Legacy interest: after the last Tally interest entry, up to 30-09-2026' + name) + l.legacy.map(row).join('');
    if (l.portal.length) body += part((letters[n++] || '') + '. Worked out by the portal from 01-10-2026' + name) + l.portal.map(row).join('');
  });
  if (t.legacy) body += sum('Total legacy interest', t.legacy);
  body += sum('Total worked out by the portal', t.portal) + sum('Total interest, ' + s.from + ' to ' + s.to, t.charged, t.received, t.due);
  return head + '<p><small>All amounts are in rupees.</small></p><div class="ie-scroll"><table class="report-table ie-dues"><thead><tr><th>Date</th><th>Particulars</th><th>Days</th><th>On principal</th><th>Interest charged</th><th>Interest paid</th><th>Interest due</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<p><strong>Interest due on ' + esc(s.to) + ': ' + epfIsPlain_(t.due) + '</strong></p>' +
    s.notes.map(function (x) { return '<p><strong>Note:</strong> ' + esc(x) + '</p>'; }).join('') +
    '<p><small>Interest booked in Tally was added to the loan balance in Tally. It is already part of the principal on 30-09-2026 and is not asked for again, so it is not in the Interest due column.</small></p>' +
    '<p><small>Portal interest = principal × rate ÷ 100 × days ÷ 365. Interest not paid is carried forward in the Interest due column; no interest is charged on it. Late penalty and Festival Advance are not in this statement.</small></p>';
}
