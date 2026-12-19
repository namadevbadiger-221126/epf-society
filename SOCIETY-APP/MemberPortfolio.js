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
  const from = epfPortfolioDate_(fromValue);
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
    accounts[type].push({ ledger: ledger, alias: String(row['Ledger Alias'] || '').trim(), group: String(group || '').trim(), openingAt: fmt(EPF_PORTFOLIO_TALLY_START_), opening: amount });
  });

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
      accounts[type].push({ ledger: ledger, alias: '', group: String(group || '').trim(), openingAt: fmt(EPF_PORTFOLIO_TALLY_START_), opening: 0 });
    }
    const date = epfPortfolioDate_(row['Date']);
    if (!date) return;
    const amount = Math.abs(epfPortfolioNumber_(row['Ledger Amt'] || row['Amount']));
    const isDr = /^d/i.test(String(row['DrCr'] || row['Dr/Cr'] || '').trim());
    const voucherType = String(row['Voucher Type'] || '').trim();
    entries[type].push({
      date: date, source: 'Tally', voucherType: voucherType,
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
  const archive = epfTallyBridgeRowsOptional_('Portal Historical Loan Archive');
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
      particulars: out ? 'Share withdrawn' : 'Share contribution', reference: String(epfReadCell_(row, 'Receipt Number') || epfReadCell_(row, 'Bank/UPI Reference') || '').trim(),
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
    } else if (kind === 'REPAYMENT' || kind === 'FORECLOSURE' || kind === 'PART PAYMENT') {
      const principal = epfPortfolioNumber_(epfReadCell_(row, 'Principal Repaid'));
      const interest = epfPortfolioNumber_(epfReadCell_(row, 'Interest Paid'));
      if (interest) entries.LOAN.push({ date: date, source: 'Portal', voucherType: 'Interest', voucherNo: loanId, particulars: 'Interest on loan', reference: ref, debit: interest, credit: 0, isInterest: true });
      if (principal + interest) entries.LOAN.push({ date: date, source: 'Portal', voucherType: 'Repayment', voucherNo: loanId, particulars: 'Repayment received', reference: ref, debit: 0, credit: principal + interest });
    }
  });
  if (transfersSkipped) notes.push(transfersSkipped + ' loan account transfer(s) in the portal are not added again, because Tally already holds that balance.');

  // ---- Running balances, period figures and graph points ------------------
  const sections = {};
  ['SHARE', 'LOAN', 'FD'].forEach(function (type) {
    const list = entries[type].sort(function (a, b) { return a.date - b.date || (b.debit - a.debit); });
    const sign = type === 'LOAN' ? 1 : -1; // natural balance = sign * (Dr - Cr)
    let running = openings[type];
    const points = [{ date: iso(new Date(2026, 2, 31)), balance: running }];
    let openingAtFrom = running;
    const shown = [];
    let periodDr = 0, periodCr = 0;
    list.forEach(function (e) {
      running += sign * (e.debit - e.credit);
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
      openingDate: from ? fmt(from) : fmt(EPF_PORTFOLIO_TALLY_START_),
      closing: closing, closingDate: fmt(to),
      periodDebit: periodDr, periodCredit: periodCr,
      graph: graph,
      rows: shown.map(function (e) {
        return { date: fmt(e.date), source: e.source, voucherType: e.voucherType, voucherNo: e.voucherNo, particulars: e.particulars,
          reference: e.reference, debit: e.debit, credit: e.credit, balance: Math.round(e.balance * 100) / 100 };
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
  loan.totalRepaid = loan._all.reduce(function (s, e) { return s + e.credit; }, 0);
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
    notes.push('The FD opening of 01-04-2026 has no deposit date in the Tally import. Enter it in the Member FD Register to show it here.');
  }

  ['SHARE', 'LOAN', 'FD'].forEach(function (t) { delete sections[t]._all; });

  const digits = epfAccountDigits_(member), numbers = epfAccountNumbersFor_(digits);
  const result = {
    success: true,
    member: {
      id: id, name: name,
      status: String(epfReadCell_(member, 'Membership Status') || '').trim(),
      span: String(epfReadCell_(member, 'SPAN Number') || '').trim() || numbers.span,
      plan: String(epfReadCell_(member, 'PLAN Number') || '').trim() || numbers.plan,
      fixd: String(epfReadCell_(member, 'FIXD Number') || '').trim() || (digits ? 'FIXD-' + digits : ''),
      flan: String(epfReadCell_(member, 'FLAN Number') || '').trim() || (digits ? 'FLAN-' + digits : '')
    },
    from: from ? fmt(from) : '', to: fmt(to),
    dataNote: 'Tally figures: opening at 01-04-2026 and every voucher to 30-09-2026. Portal figures: verified entries from 01-10-2026.',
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
