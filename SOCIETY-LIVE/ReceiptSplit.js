/**
 * Tally receipts whose money was divided wrongly between shares and the loan
 * (owner, 23-12-2026: a receipt of ₹10,025 stands in Tally as ₹275 shares and
 * ₹9,750 loan; it has to be ₹9,500 loan and ₹525 shares, that is five shares
 * and their ₹25 fee).
 *
 * Tally up to 30-09-2026 is never changed. The difference is posted once in
 * the portal on 01-10-2026, the first day of the portal's own book:
 *   Dr Loans Receivable / Cr Share Capital + Share Fee Income (or the reverse).
 * No money moves, so bank and cash stay as they are.
 *  - Shares: one Share Transactions row for the member.
 *  - Loan: the opening balance of the portal loan is put right (Opening
 *    Principal, Outstanding Principal and the balances after later payments),
 *    and one CORRECTION row goes into the Loan Account Ledger. No Loan
 *    Transactions row is written: it would stop older receipts from being
 *    recorded (loan payments must go in date order).
 *  - Interest on the difference, from each receipt to the loan's balance date,
 *    is shown; it is added to the interest due only when ticked.
 * It is prepared by one administrator and carried out when another approves it
 * (Member Cleanup Requests, action TALLY_SPLIT). Correcting the same receipt
 * again posts only the new difference, so a mistake can be put back.
 * Screen: ReceiptSplitUI.html, on Mismatch & Duplicate Review.
 */
const EPF_RS_SHEET_ = 'Tally Split Corrections';
const EPF_RS_HEADERS_ = ['Correction ID', 'Member ID', 'Receipt Key', 'Receipt Date', 'Voucher', 'Tally Shares', 'Tally Share Fee', 'Tally Loan',
  'Correct Shares', 'Correct Share Fee', 'Correct Loan', 'Share Change', 'Share Fee Change', 'Loan Change', 'Journal Entry ID', 'Loan Account ID',
  'Interest Shown', 'Interest Added', 'Request ID', 'Reason', 'Corrected By', 'Corrected At'];
const EPF_RS_SOURCE_ = 'TALLY_SPLIT_CORRECTION';

function epfRsMoney_(n) { return '₹' + epfCbRound_(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
function epfRsDay_(d, pattern) { return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', pattern || 'dd-MM-yyyy'); }
function epfRsMemberKey_(id) { return epfMemberIdKey_(id) || epfClmKey_(id) || String(id || '').trim().toUpperCase(); }

function epfRsCorrections_() {
  return epfFindSheet_(EPF_RS_SHEET_) ? epfReadTable_(EPF_RS_SHEET_, false).records : [];
}

// Tally receipts from 01-04-2026 to 30-09-2026 with a share or loan amount of a
// member, one row per receipt and member, with earlier corrections included.
function epfRsReceipts_() {
  const opening = epfTallyBridgeRows_('Portal Opening Import').records, vouchers = epfTallyBridgeRows_('Portal Voucher Import').records;
  const owner = Object.create(null), conflict = Object.create(null), groupOf = Object.create(null);
  opening.concat(vouchers).forEach(function (r) {
    const key = epfNormalize_(r['Ledger Name']), id = String(r['Member ID'] || '').trim();
    if (!key) return;
    const group = r['Group Name'] || r['Ledger Group'] || r['Tally Group'];
    if (group && !groupOf[key]) groupOf[key] = group;
    if (!id) return;
    if (owner[key] && epfRsMemberKey_(owner[key]) !== epfRsMemberKey_(id)) conflict[key] = true;
    owner[key] = owner[key] || id;
  });
  const by = Object.create(null), bill = Object.create(null);
  vouchers.forEach(function (r) {
    const type = String(r['Voucher Type'] || '').trim(), date = epfPortfolioDate_(r['Date']), key = epfNormalize_(r['Ledger Name']);
    if (!key || !/receipt/i.test(type) || !date || date < EPF_PORTFOLIO_TALLY_START_ || date > EPF_PORTFOLIO_CUTOVER_) return;
    const number = String(r['Invoice Number'] || r['Voucher Number'] || '').trim(), base = [type, epfRsDay_(date, 'yyyy-MM-dd'), number].join('|');
    const amount = Math.abs(epfPortfolioNumber_(r['Ledger Amt'] || r['Amount'])) * (/^d/i.test(String(r['DrCr'] || r['Dr/Cr'] || '').trim()) ? -1 : 1);
    const b = bill[base] = bill[base] || { fee: 0, members: [] };
    if (!owner[key]) { if (/share\s*fee/i.test(String(r['Ledger Name']))) b.fee += amount; return; }
    if (conflict[key] || /festival/i.test(String(r['Ledger Name']))) return;
    const kind = epfPortfolioAccountType_(groupOf[key], r['Ledger Name']);
    if (kind !== 'SHARE' && kind !== 'LOAN') return;
    const full = base + '|' + epfRsMemberKey_(owner[key]);
    const x = by[full] = by[full] || { key: full, base: base, memberId: owner[key], date: date, voucher: (type + ' ' + number).trim(), share: 0, fee: 0, loan: 0 };
    if (b.members.indexOf(full) < 0) b.members.push(full);
    x[kind === 'SHARE' ? 'share' : 'loan'] += amount;
  });
  const done = Object.create(null);
  epfRsCorrections_().forEach(function (r) {
    const d = done[String(epfReadCell_(r, 'Receipt Key'))] = done[String(epfReadCell_(r, 'Receipt Key'))] || { share: 0, fee: 0, loan: 0, ids: [] };
    d.share += Number(epfReadCell_(r, 'Share Change')) || 0; d.fee += Number(epfReadCell_(r, 'Share Fee Change')) || 0; d.loan += Number(epfReadCell_(r, 'Loan Change')) || 0;
    d.ids.push(String(epfReadCell_(r, 'Correction ID')));
  });
  return Object.keys(by).map(function (k) {
    const x = by[k], b = bill[x.base], d = done[k] || { share: 0, fee: 0, loan: 0, ids: [] };
    // A share fee in a receipt of several members cannot be given to one of them.
    if (b.members.length === 1) x.fee = b.fee;
    ['share', 'fee', 'loan'].forEach(function (f) { x[f] = epfCbRound_(x[f]); });
    x.total = epfCbRound_(x.share + x.fee + x.loan);
    // The loan balance moves the other way: less credited = more principal.
    x.now = { share: epfCbRound_(x.share + d.share), fee: epfCbRound_(x.fee + d.fee), loan: epfCbRound_(x.loan - d.loan) };
    x.corrected = d.ids;
    return x;
  }).filter(function (x) { return x.share >= 0 && x.loan >= 0 && x.fee >= 0 && x.total > 0; });
}

// The usual division: shares in groups of five (₹500) with ₹25 fee, the rest to the loan.
function epfRsSuggest_(x) {
  const s = x.now.share;
  if (!(s > 0) || Math.abs(s / 100 - Math.round(s / 100)) < 1e-6) return null;
  if (s < 100 && !x.now.fee && Math.abs(s / 5 - Math.round(s / 5)) < 1e-6) return { share: 0, fee: s, loan: x.now.loan };
  const groups = Math.ceil((s - 0.005) / (x.now.fee ? 500 : 525));
  const share = groups * 500, fee = groups * 25, loan = epfCbRound_(x.total - share - fee);
  return loan >= 0 ? { share: share, fee: fee, loan: loan } : null;
}

function epfAdminTallySplitList(token, memberId) {
  try {
    epfRequireAdmin_(token);
    const want = String(memberId || '').trim(), names = Object.create(null);
    epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (m) { names[epfRsMemberKey_(epfReadCell_(m, 'Member ID'))] = String(epfReadCell_(m, 'Full Name') || '').trim(); });
    const rows = epfRsReceipts_().map(function (x) { x.suggest = epfRsSuggest_(x); x.waiting = epfMtOpenCorrection_('TALLY_SPLIT', '', [x.key]); return x; }).filter(function (x) {
      return want ? epfMemberIdMatches_(x.memberId, want) : !!(x.suggest || x.corrected.length || x.waiting);
    }).sort(function (a, b) { return a.memberId.localeCompare(b.memberId) || a.date - b.date; }).map(function (x) {
      return { key: x.key, memberId: x.memberId, name: names[epfRsMemberKey_(x.memberId)] || '', date: epfRsDay_(x.date), voucher: x.voucher, total: x.total,
        tally: { share: x.share, fee: x.fee, loan: x.loan }, now: x.now, suggest: x.suggest, corrected: x.corrected, waiting: x.waiting };
    });
    return { success: true, rows: rows };
  } catch (error) { return { success: false, message: error.message || 'The Tally receipts could not be read.' }; }
}

// input: { memberId, receipts: [{ key, share, fee, loan }], charge }. Writes nothing.
function epfRsPlan_(input) {
  const memberId = String(input.memberId || '').trim(), asked = input.receipts || [], r2 = epfCbRound_, date = EPF_CB_BOOK_START_;
  if (!memberId || !asked.length) throw new Error('Tick at least one receipt to correct.');
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('Member ' + memberId + ' was not found in the Members sheet.');
  const all = epfRsReceipts_(), seen = Object.create(null);
  const items = asked.map(function (a) {
    const x = all.find(function (y) { return y.key === a.key; });
    if (!x || !epfMemberIdMatches_(x.memberId, memberId)) throw new Error('A ticked receipt is not in the Tally records of this member. Reload the list.');
    if (seen[a.key]) throw new Error(x.voucher + ' is ticked twice.');
    seen[a.key] = true;
    const n = {};
    ['share', 'fee', 'loan'].forEach(function (f) {
      const v = Number(a[f] === '' || a[f] == null ? 0 : a[f]);
      if (!isFinite(v) || v < 0) throw new Error(x.voucher + ': enter amounts of 0 or more.');
      n[f] = r2(v);
    });
    const asTally = n.share === x.share && n.fee === x.fee && n.loan === x.loan; // putting a correction back
    if (!asTally && Math.abs(n.share / 100 - Math.round(n.share / 100)) > 1e-6) throw new Error(x.voucher + ': shares are ₹100 each, so the share amount must be a multiple of ₹100. Put the share fee in its own box.');
    if (Math.abs(n.share + n.fee + n.loan - x.total) > 0.005) throw new Error(x.voucher + ': shares, share fee and loan must add up to ' + epfRsMoney_(x.total) + ' (now ' + epfRsMoney_(n.share + n.fee + n.loan) + ').');
    const c = { receipt: x, to: n, share: r2(n.share - x.now.share), fee: r2(n.fee - x.now.fee), loan: r2(x.now.loan - n.loan) };
    if (!c.share && !c.fee && !c.loan) throw new Error(x.voucher + ' already stands like this; there is nothing to correct.');
    return c;
  });
  const sum = function (f) { return r2(items.reduce(function (s, c) { return s + c[f]; }, 0)); };
  const out = { memberId: String(epfReadCell_(member, 'Member ID')).trim(), member: member, items: items, date: date, share: sum('share'), fee: sum('fee'), loan: sum('loan'), interest: 0, charge: !!input.charge, notes: [] };

  if (out.share) {
    const bal = epfShareBalance_(out.memberId), before = epfMemberPortfolio_(out.memberId, '', '', true).share.closing;
    if (bal.openingSharesAsOfDate && bal.openingSharesAsOfDate >= date) throw new Error('The opening shares of this member are dated ' + epfRsDay_(bal.openingSharesAsOfDate) + '; the correction of ' + epfRsDay_(date) + ' would not count. Set that date to 30-09-2026 first.');
    out.shareBefore = r2(before); out.shareAfter = r2(before + out.share); out.countBefore = bal.shares;
    if (out.shareAfter < 0) throw new Error('The share account would go below zero.');
    // The opening count in Members is whole shares while Tally may hold a part of one:
    // the count goes to what the corrected share account really is.
    const qty = out.shareAfter / 100 - bal.shares, plain = out.share / 100;
    if (Math.abs(out.shareAfter / 100 - Math.round(out.shareAfter / 100)) < 1e-6 && Math.abs(qty - plain) < 1 && qty * plain > 0) out.qty = r2(qty);
    else {
      out.qty = r2(plain);
      out.notes.push('The number of shares recorded (' + bal.shares + ') does not agree with the share account (' + epfRsMoney_(before) + '): check the opening shares in Mismatch & Duplicate Review.');
    }
    out.countAfter = r2(bal.shares + out.qty);
  }

  if (out.loan) {
    const t = epfLpTargetLoan_(out.memberId);
    if (t.problem) throw new Error(t.problem.replace('the payout', 'the correction'));
    out.plan = String(epfReadCell_(member, 'PLAN Number') || '').trim() || epfAccountNumbersFor_(epfAccountDigits_(member)).plan;
    if (t.row) {
      const row = t.row, rate = Number(epfReadCell_(row, 'Annual Interest Rate')) || 0, asOf = epfCbDate_(epfReadCell_(row, 'Outstanding As Of Date')), opening = epfReadCell_(row, 'Opening Principal');
      out.row = row; out.plan = String(epfReadCell_(row, 'Loan Account ID') || '').trim(); out.rate = rate; out.asOf = asOf;
      out.principalBefore = r2(epfReadCell_(row, 'Outstanding Principal')); out.principalAfter = r2(out.principalBefore + out.loan);
      out.openingBefore = opening === '' || opening == null || !isFinite(Number(opening)) ? null : r2(opening);
      if (out.principalAfter < 0) throw new Error('Loan ' + out.plan + ' has only ' + epfRsMoney_(out.principalBefore) + ' left; the correction would take it below zero.');
      if (asOf) out.interest = r2(items.reduce(function (s, c) { return s + c.loan * rate / 100 * Math.max(0, Math.round((asOf - c.receipt.date) / 86400000)) / 365; }, 0));
      if (out.charge && (Number(epfReadCell_(row, 'Outstanding Interest')) || 0) + out.interest < 0) throw new Error('The interest due on the loan is less than the interest to take off. Untick the interest box.');
    } else {
      const old = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.some(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), out.memberId) && !epfIsFestivalLoan_(r); });
      if (old) throw new Error('The member’s loan is closed in the portal, so its balance cannot be corrected here. The Society has to decide what happens with ' + epfRsMoney_(Math.abs(out.loan)) + '.');
      out.notes.push('The member has no loan record in the portal; only the loan ledger is corrected.');
    }
  }
  const m = epfRsMoney_, split = function (n) { return m(n.share) + ' shares + ' + m(n.fee) + ' share fee + ' + m(n.loan) + ' loan'; };
  const move = function (n) { return (n < 0 ? '−' : '+') + m(Math.abs(n)); };
  out.text = items.map(function (c) { return c.receipt.voucher + ' (' + epfRsDay_(c.receipt.date) + ', ' + m(c.receipt.total) + '): from ' + split(c.receipt.now) + ' to ' + split(c.to) + '.'; }).join(' ') +
    ' Posted once on ' + epfRsDay_(date) + '; Tally up to 30-09-2026, bank and cash do not change.' +
    (out.share ? ' Share account ' + m(out.shareBefore) + ' → ' + m(out.shareAfter) + ' (shares ' + out.countBefore + ' → ' + out.countAfter + ').' : '') +
    (out.fee ? ' Share fee income ' + move(out.fee) + '.' : '') +
    (out.loan ? ' Loan ' + out.plan + ' principal ' + (out.row ? m(out.principalBefore) + ' → ' + m(out.principalAfter) : move(out.loan)) + '.' : '') +
    (out.row ? ' Interest on the difference from the receipt dates to ' + (out.asOf ? epfRsDay_(out.asOf) : 'the balance date') + ' is ' + m(Math.abs(out.interest)) + ': ' + (out.charge && out.interest ? (out.interest > 0 ? 'added to' : 'taken off') + ' the interest due.' : 'not charged.') + ' From then on interest is on the corrected principal.' : '') +
    (out.notes.length ? ' Note: ' + out.notes.join(' ') : '');
  out.key = JSON.stringify([items.map(function (c) { return [c.receipt.key, c.receipt.now, c.to]; }), out.shareBefore, out.qty, out.principalBefore, out.interest, out.charge]);
  return out;
}

function epfAdminTallySplitPreview(token, input) {
  try {
    epfRequireAdmin_(token);
    const p = epfPrWithBridgeMemo_(function () { return epfRsPlan_(input || {}); }), m = epfRsMoney_, rows = [];
    if (p.share) rows.push(['Share account', m(p.shareBefore), m(p.shareAfter)], ['Number of shares', String(p.countBefore), String(p.countAfter)]);
    if (p.fee) rows.push(['Share fee income', '', (p.fee < 0 ? '−' : '+') + m(Math.abs(p.fee))]);
    if (p.row) rows.push(['Loan principal (' + p.plan + ')', m(p.principalBefore), m(p.principalAfter)]);
    return { success: true, rows: rows, interest: p.interest, asOf: p.asOf ? epfRsDay_(p.asOf) : '', rate: p.rate || 0, hasLoan: !!p.row, charge: p.charge, notes: p.notes, text: p.text };
  } catch (error) { return { success: false, message: error.message || 'The correction could not be worked out.' }; }
}

// Carried out only from an approved request (epfAdminDecideCleanup).
function epfRsApply_(admin, input, reason, requestId) {
  if (!EPF_MT_APPROVING_) throw new Error('This correction needs the approval of a second administrator.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const p = epfRsPlan_(input);
    if (p.key !== String(input.key)) throw new Error('The records changed since this was prepared. Prepare it again.');
    const S = EPF_PORTAL_SHEETS, r2 = epfCbRound_, id = epfNewId_('TSC'), vouchers = p.items.map(function (c) { return c.receipt.voucher + ' of ' + epfRsDay_(c.receipt.date); }).join(', ');
    const text = 'Correction of Tally ' + vouchers + ' (shares / share fee / loan split)', lines = [];
    const line = function (account, credit) { if (credit) lines.push({ accountName: account, debit: credit < 0 ? -credit : 0, credit: credit > 0 ? credit : 0 }); };
    line('Loans Receivable', -p.loan); line('Share Capital', p.share); line('Share Fee Income', p.fee);
    if (!epfFindSheet_(EPF_RS_SHEET_)) {
      const sheet = epfGetSpreadsheet_().insertSheet(EPF_RS_SHEET_);
      sheet.getRange(1, 1, 1, EPF_RS_HEADERS_.length).setValues([EPF_RS_HEADERS_]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    epfEnsureColumns_(EPF_RS_SHEET_, EPF_RS_HEADERS_);
    const journalId = epfJournalPost_({ sourceType: EPF_RS_SOURCE_, sourceId: id, memberId: p.memberId, loanAccountId: p.loan ? p.plan : '', date: p.date, description: text + ': ' + reason, preparedBy: admin.userId, lines: lines }, true);
    if (p.share) {
      epfEnsureColumns_(S.SHARE_TRANSACTIONS, ['Transaction ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Number of Shares', 'Share Value', 'Total Amount', 'Receipt Number', 'Verification Status', 'Verified By', 'Remarks']);
      epfAppendRecordUnlocked_(S.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-' + id, 'Member ID': p.memberId, 'Transaction Date': p.date, 'Transaction Type': p.share > 0 ? 'Share Correction' : 'Share Correction (withdrawal)',
        'Number of Shares': Math.abs(p.qty), 'Share Value': 100, 'Total Amount': Math.abs(p.share), 'Receipt Number': id, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': text + ' · Journal ' + journalId });
    }
    if (p.loan) epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': id, 'Loan Account ID': p.plan, 'Member ID': p.memberId, 'Loan Type': p.row ? epfReadCell_(p.row, 'Loan Type') || '' : 'Loan account (Tally)', 'Entry Type': 'CORRECTION', 'Transaction Date': p.date,
      'Principal Disbursed': Math.max(0, p.loan), 'Principal Repaid': Math.max(0, -p.loan), 'Interest Paid': 0, 'Penalty Paid': 0, 'Receipt Number': id, 'Verification Status': 'VERIFIED', 'Accounting Status': 'POSTED', 'Remarks': text + ' · Journal ' + journalId }, true);
    if (p.row) {
      const loans = epfEnsureColumns_(S.LOANS, ['Opening Correction Amount', 'Opening Correction Note']);
      const row = loans.records.find(function (r) { return epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), p.plan) && epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId); });
      const f = { 'Outstanding Principal': p.principalAfter, 'Opening Correction Note': (String(epfReadCell_(row, 'Opening Correction Note') || '') + ' ' + id + ': ' + (p.loan > 0 ? '+' : '−') + epfRsMoney_(Math.abs(p.loan)) + ' (' + vouchers + ').').trim() };
      if (p.openingBefore != null) { f['Opening Principal'] = r2(p.openingBefore + p.loan); f['Opening Correction Amount'] = r2((Number(epfReadCell_(row, 'Opening Correction Amount')) || 0) + p.loan); }
      if (p.charge && p.interest) f['Outstanding Interest'] = r2((Number(epfReadCell_(row, 'Outstanding Interest')) || 0) + p.interest);
      epfSetRecordFields_(loans, row, f);
      const txs = epfFindSheet_(S.LOAN_TRANSACTIONS) ? epfReadTable_(S.LOAN_TRANSACTIONS, true) : { records: [] };
      txs.records.forEach(function (r) {
        const was = epfReadCell_(r, 'New Outstanding Principal');
        if (!epfLoanAccountIdMatches_(epfReadCell_(r, 'Loan Account ID'), p.plan) || !epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId) || epfNormalize_(epfReadCell_(r, 'Verification Status')) !== 'verified' || was === '' || was == null || !isFinite(Number(was))) return;
        epfSetRecordFields_(txs, r, { 'New Outstanding Principal': Math.max(0, r2(Number(was) + p.loan)), 'Remarks': String(epfReadCell_(r, 'Remarks') || '') + ' · Balance after ' + (p.loan > 0 ? '+' : '−') + epfRsMoney_(Math.abs(p.loan)) + ' principal: ' + id });
      });
    }
    p.items.forEach(function (c, i) {
      epfAppendRecordUnlocked_(EPF_RS_SHEET_, { 'Correction ID': id, 'Member ID': p.memberId, 'Receipt Key': c.receipt.key, 'Receipt Date': c.receipt.date, 'Voucher': c.receipt.voucher, 'Tally Shares': c.receipt.share, 'Tally Share Fee': c.receipt.fee, 'Tally Loan': c.receipt.loan,
        'Correct Shares': c.to.share, 'Correct Share Fee': c.to.fee, 'Correct Loan': c.to.loan, 'Share Change': c.share, 'Share Fee Change': c.fee, 'Loan Change': c.loan, 'Journal Entry ID': journalId, 'Loan Account ID': p.loan ? p.plan : '',
        'Interest Shown': i ? 0 : p.interest, 'Interest Added': !i && p.charge ? p.interest : 0, 'Request ID': requestId, 'Reason': reason, 'Corrected By': admin.userId, 'Corrected At': new Date() });
    });
    return { success: true, message: 'Correction ' + id + ' posted (Journal ' + journalId + '). ' + p.text };
  } finally { lock.releaseLock(); }
}

// Share entries of the register with each correction put on the receipt it
// corrects, so a month shows whole shares (Society health card).
function epfRsFoldShares_(entries) {
  const rows = epfRsCorrections_().filter(function (r) { return Number(epfReadCell_(r, 'Share Change')) || Number(epfReadCell_(r, 'Share Fee Change')); });
  if (!rows.length) return entries;
  const placed = Object.create(null), out = entries.slice();
  rows.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Correction ID')), day = epfRsDay_(epfPortfolioDate_(epfReadCell_(r, 'Receipt Date'))), change = Number(epfReadCell_(r, 'Share Change')) || 0;
    const at = out.findIndex(function (e) { return e.source === 'Tally' && e.voucher === String(epfReadCell_(r, 'Voucher')) && epfRsDay_(e.date) === day && epfMemberIdMatches_(e.id, epfReadCell_(r, 'Member ID')); });
    const p = placed[id] = placed[id] || { sum: 0 };
    if (at < 0) return;
    const e = out[at];
    out[at] = Object.assign({}, e, { amount: epfCbRound_(e.amount + change), feeApart: true, particulars: e.particulars.replace(/ \(corrected.*$/, '') + ' (corrected, ' + id + ')' });
    p.sum = epfCbRound_(p.sum + change);
  });
  // Take out of the correction's own entry what now stands on the receipts.
  return out.map(function (e) {
    const p = e.source === 'Portal' && placed[e.voucher];
    return p ? Object.assign({}, e, { amount: epfCbRound_(e.amount - p.sum), shares: 0 }) : e;
  }).filter(function (e) { return Math.abs(e.amount) > 0.004; });
}
