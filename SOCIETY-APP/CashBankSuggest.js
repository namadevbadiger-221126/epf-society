/**
 * Cash & Bank Book: who paid, and what for.
 *
 * For each Punjab National Bank statement line that is not yet in the portal,
 * this file works out the member and a suggested category, so lines can be
 * recorded in bulk instead of one long form at a time.
 *
 *  - The payer is found from the narration: a mobile number (UPI ID or
 *    IMPS sender), a UPI ID or sender name seen on the member's own Tally
 *    receipts (01-04-2026 to 30-09-2026), or a unique name match.
 *  - The split follows the member's own Tally pattern: the same amount
 *    received before is split the same way; otherwise shares are ₹105 each
 *    (₹100 share + ₹5 share fee) in groups of 5, the rest goes to the loan,
 *    and small round amounts are a loan processing fee.
 *  - Members whose running loan exists only in Tally (no Loans row in the
 *    portal) are posted Tally-style: the whole loan part is credited to the
 *    member's PLAN account, as Tally does; interest is charged separately.
 *
 * Nothing here is written to the sheets except by the posting functions,
 * which are called only from an administrator action.
 */

const EPF_CB_OWN_ACCOUNTS_ = ['PNB FD Account', 'KCC Bank Account'];

function epfCbWord_(text) { return String(text || '').toUpperCase().replace(/[^A-Z]/g, ''); }

function epfCbMobileOf_(text) {
  const m = String(text || '').match(/(?:^|\D)(?:91)?([6-9]\d{9})(?:\D|$)/);
  return m ? m[1] : '';
}

// Reads a PNB narration into its parts.
function epfCbParseNarration_(narration) {
  const text = String(narration || '').replace(/^Through UPI/i, '').trim();
  const out = { channel: 'OTHER', name: '', bank: '', vpa: '', mobile: '', ref: '', payee: '' };
  let m;
  if ((m = text.match(/^UPI\/(?:CR|DR)\/(\d+)\/([^\/]*)\/([^\/]*)\/([^\/]*)/i))) {
    out.channel = 'UPI'; out.ref = m[1]; out.name = m[2].trim(); out.bank = m[3].trim(); out.vpa = m[4].trim().toLowerCase();
    out.mobile = epfCbMobileOf_(out.vpa.split('@')[0]);
  } else if ((m = text.match(/^IMPS-IN\/(\d+)\/(\d+)\/(.*)$/i))) {
    out.channel = 'IMPS'; out.ref = m[1]; out.mobile = epfCbMobileOf_(m[2]); out.name = m[3].trim();
  } else if (/^NEFT_IN:/i.test(text)) {
    out.channel = 'NEFT';
    const last = text.split('/').pop().trim();
    if (!/^(EPFO|BR\b)/i.test(last)) out.name = last.replace(/^(MR|MRS|MS|SMT|SRI|SHRI)\.?\s+/i, '');
  } else if (/^NEFT_OUT:/i.test(text)) {
    out.channel = 'NEFT_OUT'; out.payee = (text.split('/')[1] || '').trim();
  } else if (/^NRTGS\//i.test(text)) {
    out.channel = 'RTGS'; out.payee = (text.split('/')[2] || '').trim();
  } else if (/^BY CASH/i.test(text)) {
    out.channel = 'CASH';
  } else if (/SMS CHRG|CHARGES|CHRG|\bGST\b|COMMISSION/i.test(text)) {
    out.channel = 'CHARGES';
  } else if (/INT\.?\s?PD|INTEREST|\bINT\b.*CR/i.test(text)) {
    out.channel = 'INTEREST';
  } else if (/^TO\s+\d{8,}/i.test(text)) {
    out.channel = 'OWN_ACCOUNT';
  } else if (/^[A-Z][A-Z .]{3,}$/i.test(text)) {
    out.channel = 'CHEQUE'; out.payee = text.trim();
  }
  return out;
}

// Members, their mobiles and names, plus what Tally teaches about each payer.
function epfCbDirectory_() {
  const dir = { members: [], byId: Object.create(null), byMobile: Object.create(null), byVpa: Object.create(null), byNameBank: Object.create(null),
    history: Object.create(null), loanBalance: Object.create(null), portalLoans: Object.create(null), payees: Object.create(null) };
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!id || dir.byId[id.toUpperCase()]) return;
    const m = { id: id, name: String(epfReadCell_(row, 'Full Name') || '').trim(), mobile: epfCbMobileOf_(String(epfReadCell_(row, 'Mobile Number') || '').replace(/\.0+$/, '')) || epfCbMobileOf_(id),
      plan: String(epfReadCell_(row, 'PLAN Number') || '').trim(), span: String(epfReadCell_(row, 'SPAN Number') || '').trim(), tallyNames: [] };
    m.words = m.name.toUpperCase().split(/[^A-Z]+/).filter(function (w) { return w.length >= 2; });
    dir.members.push(m); dir.byId[id.toUpperCase()] = m;
    if (m.mobile) dir.byMobile[m.mobile] = m;
  });
  const count = function (map, key, id) { if (!key) return; map[key] = map[key] || Object.create(null); map[key][id] = (map[key][id] || 0) + 1; };
  try {
    epfTallyBridgeRows_('Portal Opening Import').records.forEach(function (row) {
      const id = String(row['Member ID'] || '').trim().toUpperCase();
      if (!id || !/loans\s*&\s*advances/i.test(String(row['Group Name'] || ''))) return;
      dir.loanBalance[id] = (dir.loanBalance[id] || 0) + (Number(row['Opening Dr']) || 0) - (Number(row['Opening Cr']) || 0);
    });
    const vouchers = Object.create(null);
    epfTallyBridgeRows_('Portal Voucher Import').records.forEach(function (row) {
      const id = String(row['Member ID'] || '').trim().toUpperCase();
      const amt = Math.abs(Number(row['Ledger Amt']) || 0), dr = /^d/i.test(String(row['DrCr'] || ''));
      if (id && /loans\s*&\s*advances/i.test(String(row['Ledger Group'] || ''))) dir.loanBalance[id] = (dir.loanBalance[id] || 0) + (dr ? amt : -amt);
      if (id && dir.byId[id] && dir.byId[id].tallyNames.indexOf(row['Ledger Name']) < 0) dir.byId[id].tallyNames.push(String(row['Ledger Name'] || ''));
      const key = [row['Voucher Type'], row['Date'], row['Invoice Number']].join('|');
      (vouchers[key] = vouchers[key] || []).push(row);
    });
    Object.keys(vouchers).forEach(function (key) {
      const rows = vouchers[key];
      const bank = rows.find(function (r) { return /punjab/i.test(String(r['Ledger Name'] || '')); });
      if (!bank) return;
      const memberRow = rows.find(function (r) { return String(r['Member ID'] || '').trim(); });
      if (!memberRow) return;
      const id = String(memberRow['Member ID']).trim().toUpperCase();
      const p = epfCbParseNarration_(bank['Narration']);
      const bankDr = /^d/i.test(String(bank['DrCr'] || ''));
      if (bankDr) {
        if (p.vpa) count(dir.byVpa, p.vpa, id);
        if (p.mobile) count(dir.byVpa, 'm:' + p.mobile, id);
        if (p.name) count(dir.byNameBank, epfCbWord_(p.name) + '|' + p.bank.toUpperCase(), id);
        const parts = { LOAN: 0, SHARES: 0, PROCFEE: 0, OTHER: 0 };
        rows.forEach(function (r) {
          if (r === bank) return;
          const amt = Math.abs(Number(r['Ledger Amt']) || 0), g = String(r['Ledger Group'] || '');
          if (/loans\s*&\s*advances/i.test(g)) parts.LOAN += amt;
          else if (/shares account|share fees/i.test(g)) parts.SHARES += amt;
          else if (/processing/i.test(g)) parts.PROCFEE += amt;
          else parts.OTHER += amt;
        });
        (dir.history[id] = dir.history[id] || []).push({ date: epfTallyHistoryDate_(bank['Date']), amount: Math.abs(Number(bank['Ledger Amt']) || 0), parts: parts });
      } else if (p.payee) {
        count(dir.payees, epfCbWord_(p.payee), id);
      }
    });
  } catch (ignore) {}
  try {
    epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.forEach(function (row) {
      if (epfLoanIsOpen_(row)) dir.portalLoans[String(epfReadCell_(row, 'Member ID') || '').trim().toUpperCase()] = true;
    });
  } catch (ignore) {}
  return dir;
}

function epfCbTop_(map) {
  if (!map) return '';
  const ids = Object.keys(map);
  if (ids.length !== 1) return '';
  return ids[0];
}

// Finds the member behind a statement line.
function epfCbIdentify_(dir, p) {
  const pick = function (id, how, confidence) { const m = dir.byId[String(id).toUpperCase()]; return m ? { member: m, how: how, confidence: confidence } : null; };
  if (p.mobile && dir.byMobile[p.mobile]) return pick(dir.byMobile[p.mobile].id, 'mobile number ' + p.mobile + ' in the narration', 'high');
  if (p.vpa && epfCbTop_(dir.byVpa[p.vpa])) return pick(epfCbTop_(dir.byVpa[p.vpa]), 'same UPI ID as earlier Tally receipts', 'high');
  if (p.mobile && epfCbTop_(dir.byVpa['m:' + p.mobile])) return pick(epfCbTop_(dir.byVpa['m:' + p.mobile]), 'same sender number as earlier Tally receipts', 'high');
  if (p.name && epfCbTop_(dir.byNameBank[epfCbWord_(p.name) + '|' + p.bank.toUpperCase()])) return pick(epfCbTop_(dir.byNameBank[epfCbWord_(p.name) + '|' + p.bank.toUpperCase()]), 'same sender name and bank as earlier Tally receipts', 'medium');
  const payee = p.payee ? epfCbWord_(p.payee) : '';
  if (payee && epfCbTop_(dir.payees[payee])) return pick(epfCbTop_(dir.payees[payee]), 'paid to the same person in Tally', 'medium');
  const name = (p.name || p.payee || '').toUpperCase().split(/[^A-Z]+/).filter(function (w) { return w.length >= 2; });
  if (!name.length || epfCbWord_(name.join('')).length < 4) return null;
  const hits = dir.members.filter(function (m) {
    const words = m.words.concat([].concat.apply([], m.tallyNames.map(function (t) { return String(t).toUpperCase().split(/[^A-Z]+/); })));
    // Every word of the narration name (UPI cuts names at 8 letters) must
    // start a word of the member's name.
    return name.every(function (w) { return words.some(function (x) { return x && (x.indexOf(w) === 0 || (w.length >= 6 && w.indexOf(x) === 0 && x.length >= 4)); }); });
  });
  if (hits.length === 1) return pick(hits[0].id, 'name "' + (p.name || p.payee) + '" matches only this member', name.length > 1 ? 'medium' : 'low');
  return null;
}

// Splits a receipt the way the member's receipts were split in Tally.
function epfCbSplit_(dir, member, amount) {
  const id = member.id.toUpperCase();
  const hist = (dir.history[id] || []).slice().sort(function (a, b) { return (b.date || 0) - (a.date || 0); });
  const hasLoan = (dir.loanBalance[id] || 0) > 1 || !!dir.portalLoans[id];
  const same = hist.find(function (h) { return Math.abs(h.amount - amount) < 0.01 && !h.parts.OTHER; });
  const fmt = function (d) { return d ? Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') : ''; };
  const result = function (parts, reason, confidence) {
    const list = [];
    ['LOAN', 'SHARES', 'PROCFEE'].forEach(function (k) { if (parts[k] > 0.005) list.push({ purpose: k, amount: epfCbRound_(parts[k]) }); });
    return { parts: list, reason: reason, confidence: confidence };
  };
  const shareOk = function (x) { return x > 0 && Math.abs(Math.round(x / 525) * 525 - x) < 0.01; };
  if (same && (same.parts.LOAN || shareOk(same.parts.SHARES) || same.parts.PROCFEE) && (!same.parts.SHARES || shareOk(same.parts.SHARES)) && (!same.parts.LOAN || hasLoan)) {
    return result(same.parts, 'split as the same amount on ' + fmt(same.date) + ' in Tally', 'high');
  }
  if (amount < 1000 && amount % 100 === 0 && !shareOk(amount)) return result({ PROCFEE: amount }, 'small round amount: loan processing fee (₹100 per lakh)', 'medium');
  if (!hasLoan) return shareOk(amount) ? result({ SHARES: amount }, 'no running loan, so shares', 'medium') : { parts: [], reason: 'no running loan and not a whole group of shares', confidence: 'low' };
  // Usual share part from mixed receipts, if any.
  const mixed = hist.find(function (h) { return h.parts.LOAN && shareOk(h.parts.SHARES); });
  if (mixed && amount - mixed.parts.SHARES > 0) return result({ SHARES: mixed.parts.SHARES, LOAN: amount - mixed.parts.SHARES }, 'shares ₹' + mixed.parts.SHARES + ' as on ' + fmt(mixed.date) + ' in Tally, the rest to the loan', 'medium');
  const tail = amount % 1000;
  if (amount > 1000 && shareOk(tail)) return result({ SHARES: tail, LOAN: amount - tail }, '₹' + tail + ' looks like shares, the rest to the loan', 'low');
  if (amount <= 5250 && shareOk(amount) && hist.some(function (h) { return h.parts.SHARES && !h.parts.LOAN; })) return result({ SHARES: amount }, 'member pays shares on their own too', 'low');
  return result({ LOAN: amount }, 'whole amount to the loan account', hist.some(function (h) { return h.parts.LOAN && !h.parts.SHARES; }) ? 'medium' : 'low');
}

// A suggested category for one pending statement line.
function epfCbSuggest_(dir, s) {
  const p = epfCbParseNarration_(s.narration);
  const credit = s.direction === 'CREDIT';
  if (credit && p.channel === 'CASH') return { kind: 'CASH_DEPOSIT', text: 'Cash deposited into the bank', confidence: 'high', reason: 'narration says BY CASH' };
  if (credit && p.channel === 'INTEREST') return { kind: 'BANK_INTEREST', text: 'Interest credited by the bank', confidence: 'medium', reason: 'narration mentions interest' };
  if (!credit && p.channel === 'CHARGES') return { kind: 'EXPENSE', expenseHead: 'Bank Charges', text: 'Bank charges', confidence: 'high', reason: 'bank charge in the narration' };
  if (!credit && p.channel === 'OWN_ACCOUNT') return { kind: 'OWN_ACCOUNT', account: 'PNB FD Account', text: 'Transfer to another Society account (check: FD?)', confidence: 'low', reason: 'transfer to account ' + (s.narration.match(/\d{8,}/) || [''])[0] };
  const who = epfCbIdentify_(dir, p);
  if (!who) return { kind: '', text: credit ? 'Payer not identified' : 'Payee not identified', confidence: 'none', reason: p.channel === 'NEFT' ? 'NEFT from an office account without the member’s name' : 'no member matches the narration', payer: p.name || p.payee || '' };
  const base = { memberId: who.member.id, memberName: who.member.name, how: who.how };
  if (!credit) {
    return Object.assign(base, { kind: 'LOAN_PAID', text: 'Loan paid to ' + who.member.name, confidence: who.confidence === 'high' ? 'medium' : who.confidence,
      reason: 'paid to ' + (p.payee || 'the member') + ' (' + who.how + ')' });
  }
  const split = epfCbSplit_(dir, who.member, s.amount);
  if (!split.parts.length) return Object.assign(base, { kind: '', text: 'Member found; choose what it is for', confidence: 'low', reason: split.reason });
  const label = { LOAN: 'loan', SHARES: 'shares', PROCFEE: 'processing fee' };
  const order = { high: 3, medium: 2, low: 1 };
  const confidence = order[who.confidence] < order[split.confidence] ? who.confidence : split.confidence;
  const loanPart = split.parts.find(function (x) { return x.purpose === 'LOAN'; });
  if (loanPart && dir.portalLoans[who.member.id.toUpperCase()]) {
    // The loan is kept in the portal with EMIs: use the member payment route.
    const shareP = split.parts.find(function (x) { return x.purpose === 'SHARES'; });
    if (split.parts.some(function (x) { return x.purpose === 'PROCFEE'; })) return Object.assign(base, { kind: '', text: 'Member found; loan in the portal, choose the split', confidence: 'low', reason: split.reason });
    return Object.assign(base, { kind: 'MEMBER_RECEIPT', primary: { purpose: 'LOAN', amount: loanPart.amount }, secondary: shareP ? { purpose: 'SHARES' } : null, parts: split.parts,
      confidence: 'medium', reason: who.how + '; ' + split.reason + '; loan kept in the portal, so EMIs are applied',
      text: split.parts.map(function (x) { return '₹' + x.amount.toLocaleString('en-IN') + ' ' + ({ LOAN: 'loan EMI', SHARES: 'shares' })[x.purpose]; }).join(' + ') });
  }
  return Object.assign(base, { kind: 'MEMBER_LEDGER', parts: split.parts, confidence: confidence, reason: who.how + '; ' + split.reason,
    text: split.parts.map(function (x) { return '₹' + x.amount.toLocaleString('en-IN') + ' ' + label[x.purpose]; }).join(' + ') });
}

/* ------------------------------------------------------------------ */
/* Postings                                                            */
/* ------------------------------------------------------------------ */

// Member receipt posted Tally-style: Dr Bank; Cr loan (PLAN), share capital,
// share fee, processing fee. Also writes the member's loan ledger and share
// register rows so the portfolio and statements show it.
function epfCbPostMemberLedger_(admin, req, found, ctx) {
  const row = found.row, tables = found.tables;
  const amount = Number(epfReadCell_(row, 'Amount')) || 0;
  if (epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit') throw new Error('A member receipt must be money received into the bank (credit).');
  const memberId = epfRequired_(req.memberId, 'Member');
  const prepared = epfCbLedgerPrepare_(memberId, req.parts, ctx.dir || null);
  if (Math.abs(prepared.total - amount) > 0.01) throw new Error('The parts must add up to the bank amount ₹' + amount.toLocaleString('en-IN') + '.');
  const note = epfLimit_(String(req.note || '').trim(), 300, 'Note');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const res = epfCbLedgerPost_(admin, row, req.bankRowId, '', prepared, note);
    epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', res.journalId, res.text + (note ? ' · ' + note : ''), { 'Member ID': memberId, 'Receipt / Payment': 'Receipt' });
    epfCbWriteLog_(admin.userId, { 'Action': 'BANK_MEMBER_LEDGER', 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount, 'Received From / Paid To': memberId, 'Note': res.text + (note ? ' · ' + note : ''), 'Result Journal ID': res.journalId });
    return { success: true, message: 'Recorded for ' + memberId + ': ' + res.text + ' (' + res.journalId + ').', journalId: res.journalId };
  } finally { lock.releaseLock(); }
}

// Checks one member's Tally-style parts (LOAN / SHARES / PROCFEE).
function epfCbLedgerPrepare_(memberId, rawParts, dir) {
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('No member was found with Member ID ' + memberId + '.');
  const name = String(epfReadCell_(member, 'Full Name') || memberId);
  const parts = (Array.isArray(rawParts) ? rawParts : []).map(function (x) { return { purpose: String(x.purpose || '').toUpperCase(), amount: epfCbRound_(x.amount) }; }).filter(function (x) { return x.amount > 0; });
  if (!parts.length) throw new Error('Enter the amounts for ' + name + '.');
  let shares = 0, loanPart = 0;
  parts.forEach(function (x) {
    if (x.purpose === 'LOAN') loanPart += x.amount;
    else if (x.purpose === 'SHARES') {
      const n = Math.round(x.amount / 105);
      if (Math.abs(n * 105 - x.amount) > 0.01 || n % 5 !== 0 || !n) throw new Error('Shares are ₹105 each in groups of 5 (₹525, ₹1,050 …); ₹' + x.amount + ' for ' + name + ' is not a whole group.');
      shares += n;
    } else if (x.purpose !== 'PROCFEE') throw new Error('Choose loan, shares or processing fee for each part.');
  });
  if (loanPart > 0) {
    dir = dir || epfCbDirectory_();
    if (dir.portalLoans[memberId.toUpperCase()]) throw new Error(name + '\'s loan is kept in the portal with EMIs. Choose the portal loan (EMI) for this member instead.');
    if (!((dir.loanBalance[memberId.toUpperCase()] || 0) > 1)) throw new Error(name + ' has no running loan in Tally or the portal. Choose shares or processing fee, or Suspense.');
  }
  const numbers = epfSafeCall_(function () { return epfMemberAccountNumbers_(memberId); }, {}) || {};
  const plan = String(epfReadCell_(member, 'PLAN Number') || numbers.plan || ('PLAN-' + memberId.replace(/^CS/i, ''))).trim();
  return { memberId: memberId, name: name, parts: parts, shares: shares, loanPart: loanPart, plan: plan,
    total: epfCbRound_(parts.reduce(function (t, x) { return t + x.amount; }, 0)),
    text: parts.map(function (x) { return '₹' + x.amount + ' ' + ({ LOAN: 'loan', SHARES: 'shares', PROCFEE: 'processing fee' })[x.purpose]; }).join(' + ') };
}

// Posts one member's Tally-style receipt: Dr Bank; Cr loan (PLAN), share
// capital, share fee, processing fee; writes the loan ledger and share
// register rows. suffix keeps IDs apart when a bank line is split.
function epfCbLedgerPost_(admin, row, bankRowId, suffix, prepared, note) {
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(bankRowId);
  const narr = String(epfReadCell_(row, 'Narration') || '').trim();
  const memberId = prepared.memberId, plan = prepared.plan, shares = prepared.shares, loanPart = prepared.loanPart;
  const lines = [{ accountName: 'Bank', debit: prepared.total, credit: 0, description: 'Received in PNB · ' + narr.slice(0, 80) }];
  prepared.parts.forEach(function (x) {
    if (x.purpose === 'LOAN') lines.push({ accountName: 'Loans Receivable', debit: 0, credit: x.amount, description: 'Loan repayment into ' + plan });
    else if (x.purpose === 'SHARES') {
      const n = Math.round(x.amount / 105);
      lines.push({ accountName: 'Share Capital', debit: 0, credit: n * 100, description: n + ' shares' });
      lines.push({ accountName: 'Share Fee Income', debit: 0, credit: n * 5, description: 'Share fee on ' + n + ' shares' });
    } else lines.push({ accountName: 'Loan Processing Fee Income', debit: 0, credit: x.amount, description: 'Loan processing fee' });
  });
  const journalId = epfJournalPost_({ sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-' + bankRowId + suffix, date: date, memberId: memberId, loanAccountId: loanPart ? plan : '',
    description: 'Member receipt from the PNB statement' + (note ? ' · ' + note : ''), paymentMode: 'Bank transfer', reference: ref, preparedBy: admin.userId, lines: lines }, true);
  if (loanPart > 0) {
    epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': 'CBL-' + bankRowId + suffix, 'Loan Account ID': plan, 'Member ID': memberId, 'Loan Type': 'Loan account (Tally)', 'Entry Type': 'REPAYMENT',
      'Transaction Date': date, 'Principal Disbursed': 0, 'Principal Repaid': loanPart, 'Interest Paid': 0, 'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': loanPart,
      'Receipt Number': journalId, 'Payment Mode': 'Bank', 'Bank/UPI Reference': ref, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId,
      'Remarks': 'From the PNB statement line ' + bankRowId + '. Credited to the loan account as in Tally; interest is charged separately.' }, true);
  }
  if (shares > 0) {
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-' + bankRowId + suffix, 'Member ID': memberId, 'Transaction Date': date, 'Transaction Type': 'Purchase',
      'Number of Shares': shares, 'Share Value': 100, 'Total Amount': shares * 100, 'Payment Mode': 'Bank', 'Bank/UPI Reference': ref, 'Receipt Number': journalId,
      'Verified By': admin.userId, 'Remarks': 'From the PNB statement line ' + bankRowId + '; share fee ₹' + (shares * 5) + ' to Share Fee Income.', 'Verification Status': 'VERIFIED' });
  }
  return { journalId: journalId, text: prepared.text };
}

// One bank line paid for two or more members (for example one NEFT from the
// office for several members). Each member's share is recorded on its own:
// portal loans through verified payments (EMIs applied), loans kept only in
// Tally Tally-style into PLAN. Everything is checked before anything posts.
function epfCbPostSplit_(token, admin, req) {
  const found = epfCbFindStatementRow_(admin, req.bankRowId);
  const row = found.row, tables = found.tables;
  if (epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit') throw new Error('Splitting between members is for money received (credit).');
  const amount = Number(epfReadCell_(row, 'Amount')) || 0;
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const iso = Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(epfReadCell_(row, 'Narration') || '').trim().slice(0, 60) || String(req.bankRowId);
  const note = epfLimit_(String(req.note || '').trim(), 300, 'Note');
  const splits = (Array.isArray(req.splits) ? req.splits : []).map(function (x) {
    return { memberId: String(x.memberId || '').trim(), amount: epfCbRound_(x.amount), purpose: String(x.purpose || '').toUpperCase(), loanRef: String(x.loanRef || ''), applicationId: String(x.applicationId || '') };
  }).filter(function (x) { return x.memberId || x.amount; });
  if (splits.length < 2) throw new Error('Enter at least two lines (two members, or one member with two purposes).');
  if (splits.length > 20) throw new Error('At most 20 lines.');
  splits.forEach(function (x, i) {
    if (!x.memberId) throw new Error('Line ' + (i + 1) + ': choose the member.');
    if (!(x.amount > 0)) throw new Error('Line ' + (i + 1) + ': enter the amount.');
    if (['LOAN', 'SHARES', 'FEE', 'TALLY_LOAN'].indexOf(x.purpose) < 0) throw new Error('Line ' + (i + 1) + ': choose what it is for.');
  });
  const total = epfCbRound_(splits.reduce(function (t, x) { return t + x.amount; }, 0));
  if (Math.abs(total - amount) > 0.01) throw new Error('The lines add up to ₹' + total.toLocaleString('en-IN') + '; the bank amount is ₹' + amount.toLocaleString('en-IN') + '.');

  // Group by member, in the order entered.
  const groups = [];
  splits.forEach(function (x) {
    let g = groups.find(function (y) { return y.memberId.toUpperCase() === x.memberId.toUpperCase(); });
    if (!g) groups.push(g = { memberId: x.memberId, lines: [] });
    g.lines.push(x);
  });
  let dir = null;
  groups.forEach(function (g, gi) {
    g.total = epfCbRound_(g.lines.reduce(function (t, x) { return t + x.amount; }, 0));
    if (g.lines.some(function (x) { return x.purpose === 'TALLY_LOAN'; })) {
      dir = dir || epfCbDirectory_();
      g.route = 'LEDGER';
      g.prepared = epfCbLedgerPrepare_(g.memberId, g.lines.map(function (x) { return { purpose: x.purpose === 'TALLY_LOAN' ? 'LOAN' : x.purpose === 'FEE' ? 'PROCFEE' : x.purpose, amount: x.amount }; }), dir);
      g.texts = g.prepared.parts.map(function (x) { return '₹' + x.amount.toLocaleString('en-IN') + ' ' + ({ LOAN: 'loan into ' + g.prepared.plan + ' (Tally-style)', SHARES: 'shares', PROCFEE: 'processing fee' })[x.purpose]; });
      g.name = g.prepared.name;
    } else {
      if (g.lines.length > 2) throw new Error('A member can have at most two purposes here (for example loan EMI and shares). Use a Tally-style loan line for more.');
      const member = epfGetMemberRecord_(g.memberId);
      if (!member) throw new Error('No member was found with Member ID ' + g.memberId + '.');
      g.name = String(epfReadCell_(member, 'Full Name') || g.memberId);
      const options = epfSmartPaymentOptions_(g.memberId, iso);
      const first = g.lines[0], second = g.lines[1];
      const asPart = function (x) { return { purpose: x.purpose, amount: x.amount, loanRef: x.loanRef, applicationId: x.applicationId }; };
      g.route = 'PORTAL';
      try {
        g.plan = epfSmartPaymentPlan_(options, { amount: g.total, primary: asPart(first), secondary: second ? asPart(second) : null });
      } catch (error) { throw new Error(g.name + ': ' + (error && error.message || error)); }
      if (g.plan.parts.some(function (p) { return (p.leftover || 0) > 0.5; })) throw new Error(g.name + ': part of the loan amount is beyond whole EMIs. Choose a part payment, or split the amount.');
      g.texts = g.plan.parts.map(function (p) { return '₹' + Number(p.amount).toLocaleString('en-IN') + ' ' + p.text; });
    }
  });
  if (req.preview) {
    return { success: true, preview: true, members: groups.map(function (g) { return { memberId: g.memberId, name: g.name, total: g.total, texts: g.texts }; }) };
  }

  const linked = [], posted = [];
  try {
    groups.forEach(function (g, gi) {
      const label = 'share ' + (gi + 1) + ' of ' + groups.length + ' of this bank line';
      if (g.route === 'LEDGER') {
        const lock = LockService.getScriptLock(); lock.waitLock(20000);
        try {
          const res = epfCbLedgerPost_(admin, row, req.bankRowId, '-M' + (gi + 1), g.prepared, (note ? note + ' · ' : '') + label);
          linked.push(res.journalId); posted.push(g.name + ' ' + res.journalId);
        } finally { lock.releaseLock(); }
      } else {
        const ids = epfCbPortalReceipt_(token, req.bankRowId, g.memberId, g.plan, iso, ref, note, label);
        ids.forEach(function (id) { linked.push(id); }); posted.push(g.name + ' ' + ids.join(', '));
      }
    });
  } catch (error) {
    throw new Error('Stopped part-way: ' + (error && error.message || error) + (posted.length ? ' Already recorded: ' + posted.join('; ') + '. The bank line is still open: void those in Payment Verification / Cash & Bank before trying again.' : ''));
  }
  const summary = groups.map(function (g) { return g.name + ' ₹' + g.total.toLocaleString('en-IN'); }).join(' + ');
  epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', linked.join(', '), 'Split: ' + summary + (note ? ' · ' + note : ''),
    { 'Member ID': groups.map(function (g) { return g.memberId; }).join(', '), 'Receipt / Payment': 'Receipt' });
  epfCbWriteLog_(admin.userId, { 'Action': 'BANK_SPLIT_MEMBERS', 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount,
    'Received From / Paid To': groups.map(function (g) { return g.memberId; }).join(', '), 'Note': 'Split: ' + summary + (note ? ' · ' + note : ''), 'Result Journal ID': linked.join(', ') });
  return { success: true, message: 'Recorded for ' + groups.length + ' member(s): ' + posted.join('; ') + '.' };
}

// Loan paid out of PNB to a member, Tally-style (Pay Advance): Dr loan, Cr Bank.
function epfCbPostLoanPaid_(admin, req, found) {
  const row = found.row, tables = found.tables;
  if (epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) !== 'debit') throw new Error('A loan paid out is money paid from the bank (debit).');
  const amount = Number(epfReadCell_(row, 'Amount')) || 0;
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const memberId = epfRequired_(req.memberId, 'Member');
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('No member was found with Member ID ' + memberId + '.');
  const numbers = epfSafeCall_(function () { return epfMemberAccountNumbers_(memberId); }, {}) || {};
  const plan = String(epfReadCell_(member, 'PLAN Number') || numbers.plan || ('PLAN-' + memberId.replace(/^CS/i, ''))).trim();
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(req.bankRowId);
  const note = epfLimit_(String(req.note || '').trim(), 300, 'Note');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const journalId = epfJournalPost_({ sourceType: 'CASHBANK_LOAN_PAID', sourceId: 'BANKROW-' + req.bankRowId, date: date, memberId: memberId, loanAccountId: plan,
      description: 'Loan paid from PNB' + (note ? ' · ' + note : ''), paymentMode: 'Bank transfer', reference: ref, preparedBy: admin.userId,
      lines: [{ accountName: 'Loans Receivable', debit: amount, credit: 0, description: 'Loan paid into ' + plan }, { accountName: 'Bank', debit: 0, credit: amount, description: 'Paid from PNB' }] }, true);
    epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': 'CBL-' + req.bankRowId, 'Loan Account ID': plan, 'Member ID': memberId, 'Loan Type': 'Loan account (Tally)', 'Entry Type': 'DISBURSEMENT',
      'Transaction Date': date, 'Principal Disbursed': amount, 'Principal Repaid': 0, 'Interest Paid': 0, 'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': amount,
      'Receipt Number': journalId, 'Payment Mode': 'Bank', 'Bank/UPI Reference': ref, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId,
      'Remarks': 'Paid from PNB, statement line ' + req.bankRowId + (note ? ' · ' + note : '') }, true);
    epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', journalId, 'Loan paid to ' + memberId + (note ? ' · ' + note : ''), { 'Member ID': memberId, 'Receipt / Payment': 'Payment' });
    epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LOAN_PAID', 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount, 'Received From / Paid To': memberId, 'Note': note, 'Result Journal ID': journalId });
    return { success: true, message: 'Loan of ₹' + amount.toLocaleString('en-IN') + ' paid to ' + memberId + ' recorded (' + journalId + ').', journalId: journalId };
  } finally { lock.releaseLock(); }
}

// Money moved between PNB and another Society account (FD, KCC).
function epfCbPostOwnAccount_(admin, req, found) {
  const row = found.row, tables = found.tables;
  const account = String(req.account || '').trim();
  if (EPF_CB_OWN_ACCOUNTS_.indexOf(account) < 0) throw new Error('Choose the other Society account.');
  const amount = Number(epfReadCell_(row, 'Amount')) || 0;
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const credit = epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) !== 'debit';
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(req.bankRowId);
  const note = epfLimit_(String(req.note || '').trim(), 300, 'Note');
  const lines = credit ? [{ accountName: 'Bank', debit: amount, credit: 0 }, { accountName: account, debit: 0, credit: amount }]
                       : [{ accountName: account, debit: amount, credit: 0 }, { accountName: 'Bank', debit: 0, credit: amount }];
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const journalId = epfJournalPost_({ sourceType: 'CASHBANK_CONTRA', sourceId: 'BANKROW-' + req.bankRowId, date: date, description: (credit ? 'From ' : 'To ') + account + (note ? ' · ' + note : ''),
      paymentMode: 'Bank transfer', reference: ref, preparedBy: admin.userId, lines: lines.map(function (l) { return Object.assign({ description: account }, l); }) }, true);
    epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', journalId, account + (note ? ' · ' + note : ''), { 'Receipt / Payment': 'Contra', 'Counterparty Ledger Name': account });
    epfCbWriteLog_(admin.userId, { 'Action': 'BANK_OWN_ACCOUNT', 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount, 'Received From / Paid To': account, 'Note': note, 'Result Journal ID': journalId });
    return { success: true, message: (credit ? 'Received from ' : 'Moved to ') + account + ' (' + journalId + ').', journalId: journalId };
  } finally { lock.releaseLock(); }
}

// Records ticked lines as suggested. The server works the suggestion out
// again, so only what it would itself suggest is posted. At most 25 lines
// per call; the screen sends the rest in further calls.
function epfCbBulkPost_(token, admin, req) {
  const ids = (Array.isArray(req.bankRowIds) ? req.bankRowIds : []).map(String).slice(0, 25);
  if (!ids.length) throw new Error('Tick at least one line with a suggestion.');
  const tables = epfFinanceBankQueueTables_(admin.userId, false);
  const dir = epfCbDirectory_();
  const done = [], failed = [];
  ids.forEach(function (id) {
    try {
      const row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === id; });
      if (!row || epfNormalize_(epfReadCell_(row, 'Status')) !== 'pending') throw new Error('already reconciled or not found');
      const s = { direction: epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit' ? 'DEBIT' : 'CREDIT', amount: Number(epfReadCell_(row, 'Amount')) || 0, narration: String(epfReadCell_(row, 'Narration') || '') };
      const g = epfCbSuggest_(dir, s);
      const found = { tables: tables, row: row };
      let res;
      if (g.kind === 'MEMBER_LEDGER') res = epfCbPostMemberLedger_(admin, { bankRowId: id, memberId: g.memberId, parts: g.parts, note: 'Recorded as suggested: ' + g.reason }, found, { dir: dir });
      else if (g.kind === 'MEMBER_RECEIPT') res = epfCbPostBankRow_(token, admin, { bankRowId: id, kind: 'MEMBER_RECEIPT', memberId: g.memberId, primary: g.primary, secondary: g.secondary, note: 'Recorded as suggested' });
      else if (g.kind === 'LOAN_PAID') res = epfCbPostLoanPaid_(admin, { bankRowId: id, memberId: g.memberId, note: 'Recorded as suggested: ' + g.reason }, found);
      else if (g.kind === 'CASH_DEPOSIT' || g.kind === 'EXPENSE' || g.kind === 'BANK_INTEREST') res = epfCbPostBankRow_(token, admin, { bankRowId: id, kind: g.kind, expenseHead: g.expenseHead, note: 'Recorded as suggested' });
      else throw new Error('no suggestion that can be recorded in bulk; use Record…');
      done.push({ id: id, message: res.message });
    } catch (error) {
      failed.push({ id: id, message: String(error && error.message || error) });
    }
  });
  return { success: true, done: done, failed: failed,
    message: done.length + ' line(s) recorded.' + (failed.length ? ' ' + failed.length + ' not recorded: ' + failed.map(function (f) { return f.id + ' (' + f.message + ')'; }).join('; ') : '') };
}
