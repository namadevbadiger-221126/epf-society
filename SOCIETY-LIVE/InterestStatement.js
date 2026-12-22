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
      dueStart: 0, received: 0, receivedLegacy: 0, dueEnd: 0, dueEndLegacy: 0, tally: 0, unknown: false, notes: [], receipts: [], registerInterest: 0, tallyStyle: 0 };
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
    tallyRead = true;
    notes.push('Charged in Tally: interest entries on the members’ loan ledgers from ' + fmt(from) + ' to ' + fmt(tallyTo) + '. It was added to the loan balance in Tally; how much of it was received is not separate there.');
  }

  step.name = 'adding up';
  const totals = { dueStart: 0, earned: 0, received: 0, receivedLegacy: 0, dueEnd: 0, dueEndLegacy: 0, tally: 0 };
  let flagged = 0, without = 0;
  const out = Object.keys(rows).map(function (k) {
    const r = rows[k];
    ['dueStart', 'received', 'receivedLegacy', 'dueEnd', 'dueEndLegacy', 'tally'].forEach(function (f) { r[f] = r2(r[f]); });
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
function epfIsTallyInterest_(from, to) {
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
    if (!key || !owner[key] || conflict[key] || !date || date < from || date > to) return;
    if (!/interest/i.test(String(r['Voucher Type'] || '')) || (kind[key] || kindOf(r)) !== 'LOAN') return;
    const amount = Math.abs(epfPortfolioNumber_(r['Ledger Amt'] || r['Amount']));
    out.push({ memberId: owner[key], ledger: String(r['Ledger Name'] || '').trim(), amount: /^d/i.test(String(r['DrCr'] || r['Dr/Cr'] || '').trim()) ? amount : -amount });
  });
  return out;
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
      paidOut.push({ date: fmt(x.date), amount: r2(x.principal), text: x.joined ? 'Balance of another loan joined to this one' : 'Loan paid to the member' });
      lines.push({ kind: 'PAYOUT', day: x.date, payout: paidOut.length - 1, principalAfter: r2(principal) });
      return;
    }
    const fresh = segments.reduce(function (s, g) { return s + g.raw; }, 0);
    const total = r2(x.total || x.principal + x.interest + x.penalty);
    legacy += x.addedLegacy;
    const due = r2(legacy + other + fresh);
    const before = principal, legacyDue = r2(legacy), otherDue = r2(other);
    const available = Math.max(0, r2(total - x.penalty));
    const afterTopUp = /before the loan (?:top-up|payout)/.test(x.remarks), fromPenalty = /penalty/i.test(x.mode);
    const why = [];
    let expected = Math.min(available, due);
    if (afterTopUp || fromPenalty) { expected = 0; why.push(afterTopUp ? 'Recorded after the loan top-up as a principal reduction (Society’s rule), so no interest is taken from it.' : 'Late penalty moved to the loan principal, so no interest is taken from it.'); }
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
      date: fmt(x.date), type: x.label, months: x.months, amount: total, payment: x.payment || x.receipt || x.id, reference: x.reference,
      principalBefore: r2(before), rate: rate, segments: segments.map(function (g) { return { from: g.from, to: g.to, days: g.days, principal: g.principal, interest: g.interest }; }),
      days: segments.reduce(function (s, g) { return s + g.days; }, 0), fresh: r2(fresh), legacyDue: legacyDue, otherDue: otherDue, due: due,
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
  } else if (!receipts.length && !paidOut.length) return null;
  else result.closed = true;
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
    const left = r2(Math.max(0, emi - m.paid));
    return { month: epfMtMonthLabel_(m.key), dueDate: Utilities.formatDate(m.due, tz, 'dd-MM-yyyy'), due: due, first: !m.seen, left: left < 0.02 ? 0 : left, early: m.due > today };
  };
  return {
    emi: emi, bulk: bulk,
    // The months one receipt was booked to: due before it, and left after it.
    pay: function (x) {
      if (emi > 0 && x.record && (!baseline || x.date > baseline)) paidAll += epfLoanPaidTowardsEmi_(x.record, x.total, x.penalty);
      if (!(emi > 0) || !epfVerifiedEmiDesignation_(x.record, epfNormalize_(x.label)) || (baseline && x.date <= baseline)) return [];
      const given = epfVerifiedEmiMonthAllocations_(x.record, emi, x.total, x.penalty);
      return Object.keys(given).sort().map(function (key) {
        const m = month(key), before = r2(Math.max(0, emi - m.paid));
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
        lines.splice(at < 0 ? lines.length : at, 0, { kind: 'DUE', day: m.due, emis: [out(m, emi)] });
      });
      const left = function (m) { const v = r2(Math.max(0, emi - m.paid)); return owes && v >= 0.02 ? v : 0; };
      // Overdue = total EMI due to today less everything paid towards the loan
      // (LoanOverdue.js), the same figure as the member's loan screen.
      const dueNow = Object.keys(months).sort().map(function (k) { return months[k]; }).filter(function (m) { return m.due <= today; });
      const byTotal = epfOverdueByTotal_(dueNow.map(function (m) { return { key: m.key, amount: emi }; }), paidAll).rows;
      const late = owes ? byTotal.filter(function (r) { return r.unpaid >= 0.02; }) : [];
      if (!owes) lines.forEach(function (l) { (l.emis || []).forEach(function (e) { e.left = 0; }); });
      lines.forEach(function (l) { delete l.day; });
      return { lines: lines, emiTotal: r2(all.length * emi), emiLeft: r2(all.reduce(function (s, m) { return s + left(m); }, 0)),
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
  const r2 = epfCbRound_, today = epfParseLoanDate_(new Date());
  const names = epfIsNames_(), txs = epfIsTxs_(), loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records;
  const totals = { worked: 0, onLoan: 0, entered: 0, paid: 0, left: 0, missing: 0 };
  const rows = loans.filter(function (l) { return epfLoanIsOpen_(l) && !epfIsFestivalLoan_(l) && epfReadCell_(l, 'Member ID') && epfReadCell_(l, 'Loan Account ID'); }).map(function (loan) {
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
          outstandingPrincipal: num('Opening Principal'), annualInterestRate: row.rate, legacyInterestBaseAmount: row.carried });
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
    Object.keys(totals).forEach(function (f) { totals[f] += row[f] || 0; });
    return row;
  }).sort(function (a, b) { return a.name.localeCompare(b.name) || a.loan.localeCompare(b.loan); });
  Object.keys(totals).forEach(function (f) { totals[f] = r2(totals[f]); });
  return { success: true, today: fmt(today), rows: rows, totals: totals };
}
