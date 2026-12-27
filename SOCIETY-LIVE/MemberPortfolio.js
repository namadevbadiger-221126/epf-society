/**
 * Member Portfolio: one read-only view of a member's Share, Loan and Fixed
 * Deposit accounts, with date-wise transactions, closing balances and the
 * figures needed for a balance graph.
 *
 * Sources (nothing is written):
 *  - Tally bridge "Portal Opening Import": Tally opening balances at 01-04-2026.
 *  - Tally bridge "Portal Voucher Import": Tally vouchers 01-04-2026 to 30-09-2026.
 *    Opening + vouchers reproduce Tally's 30-09-2026 closing for every mapped
 *    member ledger (checked 19-12-2026: 172 of 172 ledgers agree).
 *  - Tally bridge "Portal Historical Loan Archive" (optional): loan advances
 *    before 01-04-2026, listed as loans availed; they do not change the balance
 *    because the 01-04-2026 opening already includes them.
 *  - Tally vouchers 01-04-2020 to 31-03-2026 (TallyEarlierYears.js), for
 *    administrators only. The opening is worked back from 01-04-2026, so the
 *    present balance is the same with or without them.
 *  - Tally bridge "Member FD Register": deposit date, maturity date and rate.
 *  - Portal sheets from 01-10-2026: Share Transactions and Loan Account Ledger.
 *
 * Signs: balances are shown the natural way round. Share and FD balances are
 * credits (Cr - Dr); a loan balance is a debit (Dr - Cr). A loan balance
 * below zero means the member has paid more than was due.
 */

const EPF_PORTFOLIO_TALLY_START_ = new Date(2026, 3, 1);   // 01-04-2026
const EPF_PORTFOLIO_CUTOVER_ = new Date(2026, 8, 30);      // 30-09-2026

function epfAdminGetMemberPortfolio(token, memberId, fromValue, toValue) {
  epfRequireAdmin_(token);
  const id = String(memberId || '').trim();
  if (!id) throw new Error('Enter or choose a Member ID.');
  return epfMemberPortfolio_(id, fromValue, toValue, true);
}

function epfGetMyPortfolio(token, fromValue, toValue) {
  const session = epfRequireMember_(token);
  return epfMemberPortfolio_(session.memberId, fromValue, toValue, false);
}

function epfPortfolioAccountType_(group, ledger) {
  const g = String(group || '');
  if (/share/i.test(g)) return 'SHARE';
  if (epfIsLoansAndAdvancesGroup_(g)) return 'LOAN';
  if (/liabilit|deposit|fixed/i.test(g)) return 'FD';
  const text = g + ' ' + String(ledger || '');
  if (/share/i.test(text)) return 'SHARE';
  if (/advance/i.test(text)) return 'LOAN';
  if (/deposit|\bfd\b/i.test(text)) return 'FD';
  return 'OTHER';
}

function epfPortfolioNumber_(value) {
  const n = Number(String(value == null ? '' : value).replace(/[₹,\s]/g, ''));
  return isFinite(n) ? n : 0;
}

function epfPortfolioDate_(value) {
  return epfTallyHistoryDate_(value);
}

function epfMemberPortfolio_(memberId, fromValue, toValue, isAdmin) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const iso = function (d) { return d ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : ''; };
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('No member was found with Member ID ' + memberId + '.');
  const id = String(epfReadCell_(member, 'Member ID') || memberId).trim();
  const name = String(epfReadCell_(member, 'Full Name') || epfReadCell_(member, 'Member Name') || epfReadCell_(member, 'Name') || '').trim();

  const today = new Date(); today.setHours(0, 0, 0, 0);
  let from = epfPortfolioDate_(fromValue);
  // Members see entries from 01-04-2026; administrators see everything.
  const fullHistory = isAdmin || !epfMemberHistoryLimited_();
  if (!fullHistory && (!from || from < EPF_PORTFOLIO_TALLY_START_)) from = EPF_PORTFOLIO_TALLY_START_;
  const to = epfPortfolioDate_(toValue) || today;
  if (from && from > to) throw new Error('The From date cannot be after the To date.');

  // ---- Accounts and every entry, oldest first -----------------------------
  const accounts = { SHARE: [], LOAN: [], FD: [] };
  const ledgerType = Object.create(null);
  const entries = { SHARE: [], LOAN: [], FD: [] };
  const openings = { SHARE: 0, LOAN: 0, FD: 0 };
  const notes = [];

  const opening = epfTallyBridgeRows_('Portal Opening Import');
  const vouchers = epfTallyBridgeRows_('Portal Voucher Import');
  const ledgerIndex = epfTallyMemberLedgerIndex_(id, opening.records, vouchers.records);

  // Every year from 01-04-2020, once loaded; administrators only.
  const earlier = fullHistory ? epfTallyEarlierYears_() : { loaded: false, records: [] };
  const tallyStart = earlier.loaded ? EPF_TEY_FROM_ : EPF_PORTFOLIO_TALLY_START_;
  if (isAdmin && !earlier.loaded) notes.push((earlier.problem ? earlier.problem + ' ' : 'The Tally years from 01-04-2020 are not loaded yet. ') + 'Open Finance and Registers → Tally Ledger & Voucher History to add them.');

  const seenOpening = Object.create(null);
  opening.records.forEach(function (row) {
    if (!epfTallyBridgeMemberMatches_(row, id)) return;
    const ledger = String(row['Ledger Name'] || '').trim(), key = epfNormalize_(ledger);
    if (!key || seenOpening[key]) return;
    seenOpening[key] = true;
    const group = row['Group Name'] || row['Ledger Group'] || row['Tally Group'];
    const type = epfPortfolioAccountType_(group, ledger);
    ledgerType[key] = type;
    if (!accounts[type]) return;
    const dr = epfPortfolioNumber_(row['Opening Dr']), cr = epfPortfolioNumber_(row['Opening Cr']);
    const amount = type === 'LOAN' ? dr - cr : cr - dr;
    openings[type] += amount;
    accounts[type].push({ ledger: ledger, alias: String(row['Ledger Alias'] || '').trim(), group: String(group || '').trim(), openingAt: fmt(tallyStart), opening: amount });
  });

  earlier.records.forEach(function (row) {
    const key = row._key, type = seenOpening[key] && ledgerType[key];
    if (!entries[type]) return;
    const amount = row['Ledger Amt'], isDr = /^d/i.test(row['DrCr']), voucherType = row['Voucher Type'];
    const isAdvance = type === 'LOAN' && isDr && epfIsLoanAdvanceVoucher_(voucherType);
    const isInterest = type === 'LOAN' && isDr && !isAdvance && row._interest;
    entries[type].push({
      date: row['Date'], source: 'Tally', ledger: String(row['Ledger Name'] || ''), voucherType: voucherType, voucherNo: row['Invoice Number'],
      particulars: isAdvance ? 'Loan availed' : isInterest ? 'Interest on loan' : epfPortfolioParticulars_(type, voucherType, isDr),
      reference: String(row['Reference'] || row['Narration'] || '').trim(),
      debit: isDr ? amount : 0, credit: isDr ? 0 : amount, isAdvance: isAdvance, isInterest: isInterest
    });
    const movement = (type === 'LOAN' ? 1 : -1) * (isDr ? amount : -amount);
    openings[type] -= movement;
    accounts[type].forEach(function (a) { if (epfNormalize_(a.ledger) === key) a.opening -= movement; });
  });
  ['SHARE', 'LOAN', 'FD'].forEach(function (type) { openings[type] = Math.round(openings[type] * 100) / 100; });

  vouchers.records.forEach(function (row) {
    const ledger = String(row['Ledger Name'] || '').trim(), key = epfNormalize_(ledger);
    if (!key) return;
    const direct = epfTallyBridgeMemberMatches_(row, id);
    if (!direct && !ledgerIndex.ledgerKeys[key]) return;
    const group = row['Ledger Group'] || row['Group Name'] || row['Tally Group'];
    const type = ledgerType[key] || epfPortfolioAccountType_(group, ledger);
    if (!entries[type]) return;
    if (!ledgerType[key]) {
      ledgerType[key] = type;
      accounts[type].push({ ledger: ledger, alias: '', group: String(group || '').trim(), openingAt: fmt(tallyStart), opening: 0 });
    }
    const date = epfPortfolioDate_(row['Date']);
    if (!date) return;
    const amount = Math.abs(epfPortfolioNumber_(row['Ledger Amt'] || row['Amount']));
    const isDr = /^d/i.test(String(row['DrCr'] || row['Dr/Cr'] || '').trim());
    const voucherType = String(row['Voucher Type'] || '').trim();
    entries[type].push({
      date: date, source: 'Tally', ledger: ledger, voucherType: voucherType,
      voucherNo: String(row['Invoice Number'] || row['Voucher Number'] || '').trim(),
      particulars: epfPortfolioParticulars_(type, voucherType, isDr),
      reference: String(row['Reference'] || row['Narration'] || '').trim(),
      debit: isDr ? amount : 0, credit: isDr ? 0 : amount,
      isAdvance: type === 'LOAN' && isDr && epfIsPayAdvanceVoucher_(voucherType),
      isInterest: type === 'LOAN' && isDr && /interest/i.test(voucherType)
    });
  });

  // Earlier loan advances, for "loans availed since joining" only.
  const earlierAdvances = [];
  const archive = fullHistory && !earlier.loaded ? epfTallyBridgeRowsOptional_('Portal Historical Loan Archive') : { records: [] };
  archive.records.forEach(function (row) {
    const ledger = String(row['Ledger Name'] || row['Tally Ledger Name'] || '').trim(), key = epfNormalize_(ledger);
    if (!epfTallyBridgeMemberMatches_(row, id) && !(key && ledgerIndex.loanLedgerKeys[key])) return;
    const date = epfPortfolioDate_(row['Date']);
    if (!date || date >= EPF_PORTFOLIO_TALLY_START_) return;
    const isDr = /^d/i.test(String(row['DrCr'] || row['Dr/Cr'] || '').trim());
    if (!isDr || !epfIsPayAdvanceVoucher_(row['Voucher Type'])) return;
    earlierAdvances.push({ date: date, amount: Math.abs(epfPortfolioNumber_(row['Ledger Amt'] || row['Amount'] || row['Ledger Amount'])), voucherNo: String(row['Invoice Number'] || row['Voucher Number'] || '').trim(), source: 'Tally (before 01-04-2026)' });
  });

  // ---- Portal entries after the Tally cut-over ----------------------------
  let shareRows = [];
  try { shareRows = epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, false).records; } catch (ignore) {}
  shareRows.forEach(function (row) {
    if (!epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id)) return;
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    if (status && ['verified', 'approved', 'posted'].indexOf(status) < 0) return;
    const date = epfPortfolioDate_(epfReadCell_(row, 'Transaction Date'));
    if (!date || date <= EPF_PORTFOLIO_CUTOVER_) return;
    const qty = epfPortfolioNumber_(epfReadCell_(row, 'Number of Shares'));
    const amount = Math.abs(epfPortfolioNumber_(epfReadCell_(row, 'Total Amount')) || qty * (epfPortfolioNumber_(epfReadCell_(row, 'Share Value')) || 100));
    if (!amount) return;
    const type = String(epfReadCell_(row, 'Transaction Type') || '').trim();
    const out = /withdraw|refund|redeem/i.test(type);
    entries.SHARE.push({ date: date, source: 'Portal', voucherType: type || 'Share', voucherNo: String(epfReadCell_(row, 'Transaction ID') || '').trim(),
      particulars: /correction/i.test(type) ? 'Correction of a Tally receipt' : out ? 'Share withdrawn' : 'Share contribution', reference: String(epfReadCell_(row, 'Receipt Number') || epfReadCell_(row, 'Bank/UPI Reference') || '').trim(),
      debit: out ? amount : 0, credit: out ? 0 : amount });
  });

  let ledgerRows = [];
  try { ledgerRows = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, false).records; } catch (ignore) {}
  let transfersSkipped = 0;
  ledgerRows.forEach(function (row) {
    if (!epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id)) return;
    const status = epfNormalize_(epfReadCell_(row, 'Verification Status'));
    if (status && ['verified', 'approved', 'posted'].indexOf(status) < 0) return;
    const date = epfPortfolioDate_(epfReadCell_(row, 'Transaction Date'));
    if (!date || date <= EPF_PORTFOLIO_CUTOVER_) return;
    const kind = String(epfReadCell_(row, 'Entry Type') || '').trim().toUpperCase();
    const loanId = String(epfReadCell_(row, 'Loan Account ID') || '').trim();
    const ref = String(epfReadCell_(row, 'Receipt Number') || epfReadCell_(row, 'Bank/UPI Reference') || '').trim();
    if (kind === 'DISBURSEMENT') {
      const amount = epfPortfolioNumber_(epfReadCell_(row, 'Principal Disbursed'));
      if (!amount) return;
      // A loan moved in from Tally is already in the Tally balance.
      if (/transfer/i.test(ref + ' ' + String(epfReadCell_(row, 'Remarks') || ''))) { transfersSkipped++; return; }
      entries.LOAN.push({ date: date, source: 'Portal', voucherType: 'Disbursement', voucherNo: loanId, particulars: 'Loan disbursed', reference: ref, debit: amount, credit: 0, isAdvance: true });
    } else if (kind === 'CORRECTION') {
      entries.LOAN.push({ date: date, source: 'Portal', voucherType: 'Correction', voucherNo: loanId, particulars: 'Correction of a Tally receipt', reference: ref,
        debit: epfPortfolioNumber_(epfReadCell_(row, 'Principal Disbursed')), credit: epfPortfolioNumber_(epfReadCell_(row, 'Principal Repaid')), isCorrection: true });
    } else if (kind === 'REPAYMENT' || kind === 'FORECLOSURE' || kind === 'PART PAYMENT') {
      const principal = epfPortfolioNumber_(epfReadCell_(row, 'Principal Repaid'));
      const interest = epfPortfolioNumber_(epfReadCell_(row, 'Interest Paid'));
      if (interest) entries.LOAN.push({ date: date, source: 'Portal', voucherType: 'Interest', voucherNo: loanId, particulars: 'Interest on loan', reference: ref, debit: interest, credit: 0, isInterest: true });
      if (principal + interest) entries.LOAN.push({ date: date, source: 'Portal', voucherType: 'Repayment', voucherNo: loanId, particulars: 'Repayment received', reference: ref, debit: 0, credit: principal + interest });
    }
  });
  epfSafeCall_(epfEzdDepositMoves_, []).forEach(function (m) {
    if (epfMemberIdMatches_(m.memberId, id)) entries.FD.push({ date: m.date, source: 'Portal', voucherType: 'Journal', voucherNo: m.id, particulars: m.particulars, reference: m.reference, debit: m.debit, credit: m.credit });
  });
  if (transfersSkipped) notes.push(transfersSkipped + ' loan account transfer(s) in the portal are not added again, because Tally already holds that balance.');

  // ---- Running balances, period figures and graph points ------------------
  const flagOf = epfSafeCall_(function () { return epfFlagIndex_(); }, null), sections = {};
  ['SHARE', 'LOAN', 'FD'].forEach(function (type) {
    const list = entries[type].sort(function (a, b) { return a.date - b.date || (b.debit - a.debit); });
    const sign = type === 'LOAN' ? 1 : -1; // natural balance = sign * (Dr - Cr)
    let running = openings[type];
    const points = [{ date: iso(new Date(tallyStart.getFullYear(), 2, 31)), balance: running }];
    let openingAtFrom = running;
    const shown = [];
    let periodDr = 0, periodCr = 0;
    list.forEach(function (e) {
      running = Math.round((running + sign * (e.debit - e.credit)) * 100) / 100 || 0;   // whole paise, never "-0"
      e.balance = running;
      if (from && e.date < from) { openingAtFrom = running; return; }
      if (e.date > to) return;
      periodDr += e.debit; periodCr += e.credit;
      shown.push(e);
      points.push({ date: iso(e.date), balance: Math.round(running * 100) / 100 });
    });
    const closing = shown.length ? shown[shown.length - 1].balance : (from ? openingAtFrom : openings[type]);
    const graph = from ? [{ date: iso(from), balance: Math.round(openingAtFrom * 100) / 100 }].concat(points.filter(function (p) { return p.date >= iso(from) && p.date <= iso(to); }))
                       : points.filter(function (p) { return p.date <= iso(to); });
    graph.push({ date: iso(to), balance: Math.round(closing * 100) / 100 });
    sections[type] = {
      accounts: accounts[type],
      tallyOpening: openings[type],
      openingForPeriod: from ? openingAtFrom : openings[type],
      openingDate: from ? fmt(from) : fmt(tallyStart),
      closing: closing, closingDate: fmt(to),
      periodDebit: periodDr, periodCredit: periodCr,
      graph: graph,
      rows: shown.map(function (e) {
        return { date: fmt(e.date), source: e.source, ledger: e.ledger || '', voucherType: e.voucherType, voucherNo: e.voucherNo, particulars: e.particulars,
          flag: e.source === 'Portal' && flagOf ? epfSafeCall_(function () { return flagOf.receipt(e.reference); }, '') : '', reference: e.reference, debit: e.debit, credit: e.credit, balance: Math.round(e.balance * 100) / 100 };
      }),
      _all: list
    };
  });

  // Share specifics.
  const share = sections.SHARE;
  const contributions = share._all.filter(function (e) { return e.credit > 0; });
  share.shareCount = Math.round(share.closing / 100);
  share.totalContributedSinceTallyStart = contributions.reduce(function (s, e) { return s + e.credit; }, 0);
  share.contributionCount = contributions.length;
  share.lastContribution = contributions.length ? fmt(contributions[contributions.length - 1].date) : '';

  // Loan specifics: loans availed and repayments, categorically.
  const loan = sections.LOAN;
  const advances = earlierAdvances.concat(loan._all.filter(function (e) { return e.isAdvance; }).map(function (e) {
    return { date: e.date, amount: e.debit, voucherNo: e.voucherNo, source: e.source };
  })).sort(function (a, b) { return a.date - b.date; });
  loan.loansAvailed = advances.map(function (a) { return { date: fmt(a.date), amount: a.amount, voucherNo: a.voucherNo, source: a.source }; });
  loan.totalAvailed = advances.reduce(function (s, a) { return s + a.amount; }, 0);
  loan.totalRepaid = loan._all.reduce(function (s, e) { return s + e.credit - (e.isCorrection ? e.debit : 0); }, 0);
  loan.totalInterest = loan._all.filter(function (e) { return e.isInterest; }).reduce(function (s, e) { return s + e.debit; }, 0);
  loan.overpaid = loan.closing < -0.005;
  loan.portalLoans = [];
  try {
    epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.forEach(function (row) {
      if (!epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), id)) return;
      if (typeof epfLoanIsOpen_ === 'function' && !epfLoanIsOpen_(row) && !/closed/i.test(String(epfReadCell_(row, 'Loan Status')))) return;
      loan.portalLoans.push({
        loanId: String(epfReadCell_(row, 'Loan Account ID') || '').trim(),
        loanType: String(epfReadCell_(row, 'Loan Type') || '').trim(),
        disbursed: epfPortfolioNumber_(epfReadCell_(row, 'Loan Amount Disbursed')),
        disbursedOn: fmt(epfPortfolioDate_(epfReadCell_(row, 'Disbursement Date'))),
        emi: epfPortfolioNumber_(epfReadCell_(row, 'EMI Amount')),
        rate: epfPortfolioNumber_(epfReadCell_(row, 'Annual Interest Rate')),
        outstanding: epfPortfolioNumber_(epfReadCell_(row, 'Outstanding Principal')),
        status: String(epfReadCell_(row, 'Loan Status') || '').trim()
      });
    });
  } catch (ignore) {}

  // FD specifics: deposit dates.
  const fd = sections.FD;
  fd.deposits = fd._all.filter(function (e) { return e.credit > 0; }).map(function (e) { return { date: fmt(e.date), amount: e.credit, voucherNo: e.voucherNo }; });
  fd.register = [];
  try {
    epfTallyBridgeRowsOptional_('Member FD Register').records.forEach(function (row) {
      if (!epfTallyBridgeMemberMatches_(row, id)) return;
      fd.register.push({
        depositId: String(row['Deposit ID'] || '').trim(), ledger: String(row['Tally Ledger Name'] || '').trim(),
        type: String(row['Member FD / Deposit Type'] || '').trim(),
        depositDate: fmt(epfPortfolioDate_(row['Deposit Date'])), maturityDate: fmt(epfPortfolioDate_(row['Maturity Date'])),
        rate: epfToClientValue_(row['Interest Rate']), balance: epfPortfolioNumber_(row['Closing Balance as of 30-Sep-2026'])
      });
    });
  } catch (ignore) {}
  if (fd.tallyOpening && !fd.register.some(function (r) { return r.depositDate; })) {
    notes.push('The FD opening of ' + fmt(tallyStart) + ' has no deposit date in the Tally import. Enter it in the Member FD Register to show it here.');
  }

  ['SHARE', 'LOAN', 'FD'].forEach(function (t) { delete sections[t]._all; });

  const digits = epfAccountDigits_(member), numbers = epfAccountNumbersFor_(digits);
  const result = {
    success: true,
    member: {
      id: id, name: name,
      status: String(epfReadCell_(member, 'Membership Status') || '').trim(),
      closed: !!isAdmin && epfIsClosedMember_(member),
      span: String(epfReadCell_(member, 'SPAN Number') || '').trim() || numbers.span,
      plan: String(epfReadCell_(member, 'PLAN Number') || '').trim() || numbers.plan,
      fixd: String(epfReadCell_(member, 'FIXD Number') || '').trim() || (digits ? 'FIXD-' + digits : ''),
      flan: String(epfReadCell_(member, 'FLAN Number') || '').trim() || (digits ? 'FLAN-' + digits : '')
    },
    from: from ? fmt(from) : '', to: fmt(to),
    tallyFrom: fmt(tallyStart),
    dataNote: 'Tally figures: opening at ' + fmt(tallyStart) + ' and every voucher to 30-09-2026. Portal figures: verified entries from 01-10-2026.',
    share: share, loan: loan, fd: fd, notes: notes
  };

  if (isAdmin) {
    // Administrators also see the operational (Members sheet) figures, so a
    // difference from the ledger is visible at once.
    try {
      const summary = epfMemberBalanceSummary_(id);
      result.portalFigures = {
        shares: summary.shares.current, shareValue: summary.shares.value,
        loanPrincipal: summary.loans.currentPrincipal, loanTotalDue: summary.loans.currentTotalDue
      };
    } catch (error) {
      result.portalFigures = { error: String(error && error.message || error) };
    }
  }
  return result;
}

function epfPortfolioParticulars_(type, voucherType, isDr) {
  const v = String(voucherType || '');
  if (type === 'SHARE') return isDr ? (/payment|advance/i.test(v) ? 'Share refunded / withdrawn' : 'Share debit') : 'Share contribution';
  if (type === 'LOAN') {
    if (isDr && epfIsPayAdvanceVoucher_(v)) return 'Loan availed';
    if (isDr && /interest/i.test(v)) return 'Interest on loan';
    if (isDr) return 'Loan debit';
    return /journal/i.test(v) ? 'Loan adjustment (journal)' : 'Repayment received';
  }
  if (type === 'FD') return isDr ? 'FD withdrawn / repaid' : 'FD deposit';
  return v;
}

/* ------------------------------------------------------------------------
 * All-member register for administrators (asked 19-12-2026): every member's
 * SPAN, PLAN, FIXD and FLAN numbers with balances and recent entries, in one
 * list, by the same rules as the single-member portfolio (Tally opening at
 * 01-04-2026 + Tally vouchers to 30-09-2026 + verified portal entries after).
 * Read-only.
 * ---------------------------------------------------------------------- */
function epfAdminGetAllMemberAccounts(token, toValue) {
  try {
    epfRequireAdmin_(token);
    return epfAllMemberAccounts_(toValue);
  } catch (error) { return { success: false, message: error.message || 'The member accounts could not be read.' }; }
}

// shareEntries: an array that receives every share entry (Society Wealth Card).
function epfAllMemberAccounts_(toValue, shareEntries, loanMoves) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const to = epfPortfolioDate_(toValue) || today;
  const keyOf = function (id) { const t = String(id || '').trim(); return epfMemberIdKey_(t) || epfClmKey_(t) || t.toUpperCase(); };

  const rows = Object.create(null), order = [];
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (m) {
    const id = String(epfReadCell_(m, 'Member ID') || '').trim();
    if (!id) return;
    const k = keyOf(id);
    if (rows[k]) return;
    // "Not a member" rows (portal-only users) have no accounts; closed members
    // keep theirs and are flagged so the screen can show them to admins apart.
    const notMember = epfIsNotSocietyMember_(m), closed = !notMember && epfIsClosedMember_(m);
    const digits = notMember ? '' : epfAccountDigits_(m);
    rows[k] = {
      closed: closed, notMember: notMember,
      id: id, name: String(epfReadCell_(m, 'Full Name') || epfReadCell_(m, 'Member Name') || '').trim(),
      status: String(epfReadCell_(m, 'Membership Status') || '').trim(),
      span: String(epfReadCell_(m, 'SPAN Number') || '').trim() || (digits ? 'SPAN-' + digits : ''),
      plan: String(epfReadCell_(m, 'PLAN Number') || '').trim() || (digits ? 'PLAN-' + digits : ''),
      fixd: String(epfReadCell_(m, 'FIXD Number') || '').trim() || (digits ? 'FIXD-' + digits : ''),
      flan: String(epfReadCell_(m, 'FLAN Number') || '').trim() || (digits ? 'FLAN-' + digits : ''),
      share: 0, loan: 0, fd: 0, festival: 0, interest: 0, availed: 0, repaid: 0,
      lastDate: null, entries: [], portalLoan: 0, portalLoanIds: [], recordedShares: epfPortfolioNumber_(epfReadCell_(m, 'Opening Share Balance'))
    };
    order.push(k);
  });

  // A Tally member ID that is not in the Members sheet still shows, marked, so totals agree with Tally.
  const ensure = function (k, id, ledger) {
    if (!rows[k]) {
      const digits = epfMemberIdKey_(id) || epfClmKey_(id);
      rows[k] = { id: id, name: String(ledger || '').trim(), status: 'Not in Members sheet', notInMembers: true, closed: !!epfClmKey_(id),
        span: digits ? 'SPAN-' + digits : '', plan: digits ? 'PLAN-' + digits : '', fixd: digits ? 'FIXD-' + digits : '', flan: digits ? 'FLAN-' + digits : '',
        share: 0, loan: 0, fd: 0, festival: 0, interest: 0, availed: 0, repaid: 0, lastDate: null, entries: [], portalLoan: 0, portalLoanIds: [], recordedShares: 0 };
      order.push(k);
    }
    return rows[k];
  };
  const typeOf = function (group, ledger) {
    if (/festival/i.test(String(ledger || ''))) return 'FESTIVAL';
    return epfPortfolioAccountType_(group, ledger);
  };
  const add = function (k, type, date, dr, cr, info) {
    const r = rows[k];
    if (!r || !date || date > to) return;
    const field = { SHARE: 'share', LOAN: 'loan', FD: 'fd', FESTIVAL: 'festival' }[type];
    if (!field) return;
    r[field] += (type === 'LOAN' || type === 'FESTIVAL') ? dr - cr : cr - dr;
    if (type === 'SHARE' && shareEntries) {
      shareEntries.push({ date: date, id: r.id, name: r.name, amount: cr - dr, particulars: info.particulars, voucher: info.voucher, source: info.source, shares: info.shares || 0, feeApart: !!info.feeApart });
    }
    if (loanMoves && (type === 'LOAN' || type === 'FESTIVAL')) loanMoves.push({ date: date, amount: dr - cr });
    if (type === 'LOAN') {
      if (info.advance) r.availed += dr;
      if (info.interest) r.interest += dr;
      r.repaid += info.correction ? cr - dr : cr;
    }
    if (!r.lastDate || date > r.lastDate) r.lastDate = date;
    r.entries.push({ date: date, account: { SHARE: r.span, LOAN: r.plan, FD: r.fixd, FESTIVAL: r.flan }[type] || type, kind: type,
      particulars: info.particulars, voucher: info.voucher, debit: dr, credit: cr, source: info.source });
  };

  // Tally: openings, then vouchers to 30-09-2026 (ledger owner from the bridge's Member ID).
  const opening = epfTallyBridgeRows_('Portal Opening Import').records;
  const vouchers = epfTallyBridgeRows_('Portal Voucher Import').records;
  const owner = Object.create(null), conflict = Object.create(null);
  opening.concat(vouchers).forEach(function (r) {
    const key = epfNormalize_(r['Ledger Name']), id = String(r['Member ID'] || '').trim();
    if (!key || !id) return;
    ensure(keyOf(id), id, r['Ledger Name']);
    if (owner[key] && owner[key] !== keyOf(id)) conflict[key] = true;
    owner[key] = owner[key] || keyOf(id);
  });
  const seen = Object.create(null), groupOf = Object.create(null);
  opening.forEach(function (r) {
    const key = epfNormalize_(r['Ledger Name']);
    if (!key || seen[key] || !owner[key] || conflict[key]) return;
    seen[key] = true;
    const group = r['Group Name'] || r['Ledger Group'] || r['Tally Group'];
    const type = typeOf(group, r['Ledger Name']);
    groupOf[key] = type;
    const row = rows[owner[key]];
    if (!row) return;
    const dr = epfPortfolioNumber_(r['Opening Dr']), cr = epfPortfolioNumber_(r['Opening Cr']);
    const field = { SHARE: 'share', LOAN: 'loan', FD: 'fd', FESTIVAL: 'festival' }[type];
    if (field) row[field] += (type === 'LOAN' || type === 'FESTIVAL') ? dr - cr : cr - dr;
  });
  // Vouchers in which Tally kept the share fee on its own ledger.
  const voucherKey = function (r) { return [r['Voucher Type'], r['Date'], r['Invoice Number'] || r['Voucher Number']].join('|'); }, feeApart = Object.create(null);
  if (shareEntries) vouchers.forEach(function (r) { if (/share\s*fee/i.test(String(r['Ledger Name'] || ''))) feeApart[voucherKey(r)] = true; });
  vouchers.forEach(function (r) {
    const key = epfNormalize_(r['Ledger Name']);
    if (!key || !owner[key] || conflict[key]) return;
    const date = epfPortfolioDate_(r['Date']);
    if (!date || date > EPF_PORTFOLIO_CUTOVER_) return;
    const type = groupOf[key] || typeOf(r['Ledger Group'] || r['Group Name'], r['Ledger Name']);
    const amount = Math.abs(epfPortfolioNumber_(r['Ledger Amt'] || r['Amount']));
    const isDr = /^d/i.test(String(r['DrCr'] || r['Dr/Cr'] || '').trim());
    const vt = String(r['Voucher Type'] || '').trim();
    add(owner[key], type, date, isDr ? amount : 0, isDr ? 0 : amount, {
      particulars: epfPortfolioParticulars_(type === 'FESTIVAL' ? 'LOAN' : type, vt, isDr), voucher: vt + ' ' + String(r['Invoice Number'] || r['Voucher Number'] || '').trim(),
      source: 'Tally', feeApart: !!feeApart[voucherKey(r)], advance: isDr && epfIsPayAdvanceVoucher_(vt), interest: isDr && /interest/i.test(vt) });
  });

  // Portal from 01-10-2026: verified share transactions and loan ledger entries.
  const ok = function (row) { const s = epfNormalize_(epfReadCell_(row, 'Verification Status')); return !s || ['verified', 'approved', 'posted'].indexOf(s) >= 0; };
  try {
    epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, false).records.forEach(function (row) {
      if (!ok(row)) return;
      const date = epfPortfolioDate_(epfReadCell_(row, 'Transaction Date'));
      if (!date || date <= EPF_PORTFOLIO_CUTOVER_) return;
      const qty = epfPortfolioNumber_(epfReadCell_(row, 'Number of Shares'));
      const amount = Math.abs(epfPortfolioNumber_(epfReadCell_(row, 'Total Amount')) || qty * (epfPortfolioNumber_(epfReadCell_(row, 'Share Value')) || 100));
      if (!amount) return;
      const out = /withdraw|refund|redeem/i.test(String(epfReadCell_(row, 'Transaction Type') || ''));
      add(keyOf(epfReadCell_(row, 'Member ID')), 'SHARE', date, out ? amount : 0, out ? 0 : amount,
        { particulars: /correction/i.test(String(epfReadCell_(row, 'Transaction Type') || '')) ? 'Correction of a Tally receipt' : out ? 'Share withdrawn' : 'Share contribution', voucher: String(epfReadCell_(row, 'Receipt Number') || epfReadCell_(row, 'Transaction ID') || '').trim(), source: 'Portal', shares: qty });
    });
  } catch (ignore) {}
  const festivalIds = Object.create(null);
  try {
    epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.forEach(function (row) {
      const k = keyOf(epfReadCell_(row, 'Member ID')), id = String(epfReadCell_(row, 'Loan Account ID') || '').trim();
      if (epfIsFestivalLoan_(row)) festivalIds[id.toUpperCase()] = true;
      if (!rows[k] || !epfLoanIsOpen_(row)) return;
      rows[k].portalLoan += epfPortfolioNumber_(epfReadCell_(row, 'Outstanding Principal'));
      rows[k].portalLoanIds.push(id);
    });
  } catch (ignore) {}
  try {
    epfReadTable_(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, false).records.forEach(function (row) {
      if (!ok(row)) return;
      const date = epfPortfolioDate_(epfReadCell_(row, 'Transaction Date'));
      if (!date || date <= EPF_PORTFOLIO_CUTOVER_) return;
      const k = keyOf(epfReadCell_(row, 'Member ID'));
      const kind = String(epfReadCell_(row, 'Entry Type') || '').trim().toUpperCase();
      const loanId = String(epfReadCell_(row, 'Loan Account ID') || '').trim();
      const type = festivalIds[loanId.toUpperCase()] ? 'FESTIVAL' : 'LOAN';
      const ref = String(epfReadCell_(row, 'Receipt Number') || epfReadCell_(row, 'Bank/UPI Reference') || '').trim();
      if (kind === 'DISBURSEMENT') {
        const amount = epfPortfolioNumber_(epfReadCell_(row, 'Principal Disbursed'));
        if (!amount || /transfer/i.test(ref + ' ' + String(epfReadCell_(row, 'Remarks') || ''))) return;
        add(k, type, date, amount, 0, { particulars: 'Loan paid out', voucher: loanId, source: 'Portal', advance: true });
      } else if (kind === 'CORRECTION') {
        add(k, type, date, epfPortfolioNumber_(epfReadCell_(row, 'Principal Disbursed')), epfPortfolioNumber_(epfReadCell_(row, 'Principal Repaid')),
          { particulars: 'Correction of a Tally receipt', voucher: ref || loanId, source: 'Portal', correction: true });
      } else if (kind === 'REPAYMENT' || kind === 'FORECLOSURE' || kind === 'PART PAYMENT') {
        const principal = epfPortfolioNumber_(epfReadCell_(row, 'Principal Repaid'));
        const interest = epfPortfolioNumber_(epfReadCell_(row, 'Interest Paid'));
        if (interest) add(k, type, date, interest, 0, { particulars: 'Interest on loan', voucher: loanId, source: 'Portal', interest: true });
        if (principal + interest) add(k, type, date, 0, principal + interest, { particulars: 'Repayment received', voucher: ref || loanId, source: 'Portal' });
      }
    });
  } catch (ignore) {}

  epfSafeCall_(epfEzdDepositMoves_, []).forEach(function (m) { add(keyOf(m.memberId), 'FD', m.date, m.debit, m.credit, { particulars: m.particulars, voucher: m.id, source: 'Portal' }); });

  const r2 = function (n) { return Math.round(n * 100) / 100; };
  const totals = { share: 0, loan: 0, fd: 0, festival: 0, members: 0, withLoan: 0 };
  const closedTotals = { share: 0, loan: 0, fd: 0, festival: 0, members: 0, withLoan: 0 };
  const list = order.map(function (k) {
    const r = rows[k];
    const recent = r.entries.sort(function (a, b) { return b.date - a.date; }).slice(0, 6).map(function (e) {
      return { date: fmt(e.date), account: e.account, particulars: e.particulars, voucher: e.voucher, debit: r2(e.debit), credit: r2(e.credit), source: e.source };
    });
    totals.share += r.share; totals.loan += r.loan; totals.fd += r.fd; totals.festival += r.festival; totals.members++;
    if (r.loan > 0.5) totals.withLoan++;
    if (r.closed) {
      closedTotals.share += r.share; closedTotals.loan += r.loan; closedTotals.fd += r.fd; closedTotals.festival += r.festival; closedTotals.members++;
      if (r.loan > 0.5) closedTotals.withLoan++;
    }
    const loanDiff = r.portalLoanIds.length ? r2(r.portalLoan - r.loan) : 0;
    return {
      id: r.id, name: r.name, status: r.status, span: r.span, plan: r.plan, fixd: r.fixd, flan: r.flan,
      share: r2(r.share), shares: Math.round(r.share / 100), loan: r2(r.loan), fd: r2(r.fd), festival: r2(r.festival),
      availed: r2(r.availed), repaid: r2(r.repaid), interest: r2(r.interest),
      lastDate: fmt(r.lastDate), entryCount: r.entries.length, recent: recent,
      portalLoan: r2(r.portalLoan), portalLoanIds: r.portalLoanIds, loanDiff: Math.abs(loanDiff) > 1 ? loanDiff : 0,
      overpaid: r.loan < -0.5, notInMembers: !!r.notInMembers, closed: !!r.closed, notMember: !!r.notMember
    };
  });
  Object.keys(totals).forEach(function (k) { totals[k] = r2(totals[k]); closedTotals[k] = r2(closedTotals[k]); });
  return { success: true, to: fmt(to), rows: list, totals: totals, closedTotals: closedTotals,
    note: 'Tally: opening at 01-04-2026 and every voucher to 30-09-2026. Portal: verified entries from 01-10-2026. Loan and Festival balances are amounts due (a minus means paid in excess).' };
}
