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
// light: only the members of the portal (quick, for a list), without the Tally history.
function epfCbDirectory_(light) {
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
  if (light) return dir;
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
// Money received up to this amount is proposed as a test of the QR / UPI app.
const EPF_CB_TEST_MAX_ = 10;

function epfCbSuggest_(dir, s) {
  const p = epfCbParseNarration_(s.narration);
  const credit = s.direction === 'CREDIT';
  if (credit && p.channel === 'CASH') return { kind: 'CASH_DEPOSIT', text: 'Cash deposited into the bank', confidence: 'high', reason: 'narration says BY CASH' };
  if (credit && p.channel === 'INTEREST') return { kind: 'BANK_INTEREST', text: 'Interest credited by the bank', confidence: 'medium', reason: 'narration mentions interest' };
  if (!credit && p.channel === 'CHARGES') return { kind: 'EXPENSE', expenseHead: 'Bank Charges', text: 'Bank charges', confidence: 'high', reason: 'bank charge in the narration' };
  if (!credit && p.channel === 'OWN_ACCOUNT') return { kind: 'OWN_ACCOUNT', account: 'PNB FD Account', text: 'Transfer to another Society account (check: FD?)', confidence: 'low', reason: 'transfer to account ' + (s.narration.match(/\d{8,}/) || [''])[0] };
  // A Society expense paid to a member is not a loan (MemberExpense.js).
  const expense = credit ? null : epfVchSuggest_(s) || epfMxSuggest_(dir, s); // a voucher written for this payment comes first
  const who = epfCbIdentify_(dir, p);
  if (credit && s.amount <= EPF_CB_TEST_MAX_) return Object.assign(who ? { memberId: who.member.id, memberName: who.member.name, how: who.how } : {}, { kind: 'TEST_PAYMENT', confidence: 'medium',
    text: 'Test payment of ₹' + s.amount.toLocaleString('en-IN') + ': set aside in Suspense, not on any loan or shares', reason: 'too small for an EMI, shares or a fee; if it was a real payment, record it by hand' });
  if (expense) return who ? Object.assign({ memberId: who.member.id, memberName: who.member.name, how: who.how }, expense) : expense;
  if (!who) return { kind: '', text: credit ? 'Payer not identified' : 'Payee not identified', confidence: 'none', reason: p.channel === 'NEFT' ? 'NEFT from an office account without the member’s name' : 'no member matches the narration', payer: p.name || p.payee || '' };
  const base = { memberId: who.member.id, memberName: who.member.name, how: who.how };
  if (!credit) {
    return Object.assign(base, { kind: 'LOAN_PAID', choose: true, text: 'Paid to ' + who.member.name + ': a loan, or a Society expense? Please choose', confidence: who.confidence === 'high' ? 'medium' : who.confidence,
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
    // A loan paid off: interest (legacy interest balance + interest to the
    // payment date) first, then principal; closed with one Accept.
    const close = epfCbLoanClosure_(who.member.id, s, loanPart.amount);
    if (close) return Object.assign(base, close);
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
  // Same check as the other member routes (it was missing here, so "Record as
  // suggested" could post money already in the portal).
  const twin = epfCbAlreadyRecorded_(memberId, String(epfReadCell_(row, 'Reference') || '').trim(), tables);
  if (twin) throw new Error('This money is already in the portal with the same bank reference (' + (twin.sourceId || twin.id) + '). Use "Already in the portal – link…" on this bank line instead of recording it again.');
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

// Where the money of the line is. Normally PNB, from the statement; a payment moved to
// another member (MemberMove.js) is recorded again where it was, also in cash.
let EPF_CB_PLACE_ = null;
function epfCbPlace_(bankRowId) { return EPF_CB_PLACE_ || { account: 'Bank', mode: 'Bank transfer', by: 'Bank', where: 'in PNB', from: 'From the PNB statement line ' + bankRowId, line: bankRowId }; }

// Checks one member's Tally-style parts (LOAN / SHARES / PROCFEE).
function epfCbLedgerPrepare_(memberId, rawParts, dir) {
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('No member was found with Member ID ' + memberId + '.');
  const name = String(epfReadCell_(member, 'Full Name') || memberId);
  const parts = (Array.isArray(rawParts) ? rawParts : []).map(function (x) { return { purpose: String(x.purpose || '').toUpperCase(), amount: epfCbRound_(x.amount) }; }).filter(function (x) { return x.amount > 0; });
  if (!parts.length) throw new Error('Enter the amounts for ' + name + '.');
  let shares = 0, loanPart = 0, feeDueNew = 0, feeDuePaid = 0;
  parts.forEach(function (x) {
    if (x.purpose === 'LOAN') loanPart += x.amount;
    else if (x.purpose === 'SHARES_NOFEE') {
      // Share contribution without the share fee: ₹100 a share; the ₹5 fee a
      // share becomes share fee due (Share Fee Receivable).
      const n = Math.round(x.amount / 100);
      if (Math.abs(n * 100 - x.amount) > 0.01 || n % 5 !== 0 || !n) throw new Error('Shares without the fee are ₹100 each in groups of 5 (₹500, ₹1,000 …); ₹' + x.amount + ' for ' + name + ' is not a whole group.');
      shares += n; x.shares = n; feeDueNew += n * EPF_SHARE_FEE_PER_SHARE_;
    } else if (x.purpose === 'SHARE_FEE_DUE') feeDuePaid += x.amount;
    else if (x.purpose === 'SHARE_FEE' || x.purpose === 'DEPOSIT') { /* any amount */ }
    else if (x.purpose === 'SHARES') {
      const n = Math.round(x.amount / 105);
      if (Math.abs(n * 105 - x.amount) > 0.01 || n % 5 !== 0 || !n) throw new Error('Shares are ₹105 each in groups of 5 (₹525, ₹1,050 …); ₹' + x.amount + ' for ' + name + ' is not a whole group.');
      shares += n;
    } else if (x.purpose === 'MEMBERSHIP_FEE') {
      // Membership (entry) fee of an admitted member, at whatever rate applied
      // when they joined (old rate ₹25, now ₹100); kept on the member's ID.
      if (x.amount > 100.005) throw new Error('A membership fee of ₹' + x.amount + ' for ' + name + ' is more than ₹100; put the rest under another purpose.');
    } else if (x.purpose !== 'PROCFEE') throw new Error('Choose loan, shares or processing fee for each part.');
  });
  if (feeDuePaid > 0) {
    const due = epfShareFeeDueOf_(memberId);
    if (feeDuePaid - due > 0.01) throw new Error(name + ' owes ₹' + due + ' share fee' + (due ? '' : ' (nothing recorded as due)') + '; ₹' + feeDuePaid + ' is more than that. ' + (due ? 'Put the rest under another purpose.' : 'Record the fee as due first (Cash & Bank → Balances → Share fees due), or choose Shares.'));
  }
  if (loanPart > 0) {
    dir = dir || epfCbDirectory_();
    if (dir.portalLoans[memberId.toUpperCase()]) throw new Error(name + '\'s loan is kept in the portal with EMIs. Choose the portal loan (EMI) for this member instead.');
    if (!((dir.loanBalance[memberId.toUpperCase()] || 0) > 1)) throw new Error(name + ' has no running loan in Tally or the portal. Choose shares or processing fee, or Suspense.');
  }
  const numbers = epfSafeCall_(function () { return epfMemberAccountNumbers_(memberId); }, {}) || {};
  const plan = String(epfReadCell_(member, 'PLAN Number') || numbers.plan || ('PLAN-' + memberId.replace(/^CS/i, ''))).trim();
  return { memberId: memberId, name: name, parts: parts, shares: shares, loanPart: loanPart, plan: plan,
    total: epfCbRound_(parts.reduce(function (t, x) { return t + x.amount; }, 0)),
    feeDueNew: feeDueNew, feeDuePaid: feeDuePaid,
    text: parts.map(function (x) { return '₹' + x.amount + ' ' + ({ LOAN: 'loan', SHARES: 'shares', PROCFEE: 'processing fee', SHARES_NOFEE: 'shares without fee (fee ₹' + (x.shares * EPF_SHARE_FEE_PER_SHARE_) + ' now due)', SHARE_FEE_DUE: 'share fee due received', MEMBERSHIP_FEE: 'membership fee', SHARE_FEE: 'share fee', DEPOSIT: 'fixed deposit' })[x.purpose]; }).join(' + ') };
}

// Posts one member's Tally-style receipt: Dr Bank; Cr loan (PLAN), share
// capital, share fee, processing fee; writes the loan ledger and share
// register rows. suffix keeps IDs apart when a bank line is split.
function epfCbLedgerPost_(admin, row, bankRowId, suffix, prepared, note) {
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(bankRowId);
  const narr = String(epfReadCell_(row, 'Narration') || '').trim();
  const memberId = prepared.memberId, plan = prepared.plan, shares = prepared.shares, loanPart = prepared.loanPart, place = epfCbPlace_(bankRowId);
  const lines = [{ accountName: place.account, debit: prepared.total, credit: 0, description: 'Received ' + place.where + ' · ' + narr.slice(0, 80) }];
  prepared.parts.forEach(function (x) {
    if (x.purpose === 'LOAN') lines.push({ accountName: 'Loans Receivable', debit: 0, credit: x.amount, description: 'Loan repayment into ' + plan });
    else if (x.purpose === 'SHARES') {
      const n = Math.round(x.amount / 105);
      lines.push({ accountName: 'Share Capital', debit: 0, credit: n * 100, description: n + ' shares' });
      lines.push({ accountName: 'Share Fee Income', debit: 0, credit: n * 5, description: 'Share fee on ' + n + ' shares' });
    } else if (x.purpose === 'SHARES_NOFEE') {
      lines.push({ accountName: 'Share Capital', debit: 0, credit: x.amount, description: x.shares + ' shares (share fee not paid)' });
      lines.push({ accountName: EPF_SHARE_FEE_DUE_ACCOUNT_, debit: x.shares * EPF_SHARE_FEE_PER_SHARE_, credit: 0, description: 'Share fee due on ' + x.shares + ' shares' });
      lines.push({ accountName: 'Share Fee Income', debit: 0, credit: x.shares * EPF_SHARE_FEE_PER_SHARE_, description: 'Share fee on ' + x.shares + ' shares (due, not yet received)' });
    } else if (x.purpose === 'SHARE_FEE_DUE') {
      lines.push({ accountName: EPF_SHARE_FEE_DUE_ACCOUNT_, debit: 0, credit: x.amount, description: 'Share fee due received' });
    } else if (x.purpose === 'MEMBERSHIP_FEE') {
      lines.push({ accountName: 'Membership Fee Income', debit: 0, credit: x.amount, description: 'Membership fee of ' + memberId + (x.amount < 100 ? ' (old rate)' : '') });
    } else if (x.purpose === 'SHARE_FEE') lines.push({ accountName: 'Share Fee Income', debit: 0, credit: x.amount, description: 'Share fee' });
    else if (x.purpose === 'DEPOSIT') lines.push({ accountName: 'Member Fixed Deposits', debit: 0, credit: x.amount, description: 'Fixed deposit of ' + memberId });
    else lines.push({ accountName: 'Loan Processing Fee Income', debit: 0, credit: x.amount, description: 'Loan processing fee' });
  });
  const journalId = epfJournalPost_({ sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-' + bankRowId + suffix, date: date, memberId: memberId, loanAccountId: loanPart ? plan : '',
    description: (EPF_CB_PLACE_ ? 'Member receipt' : 'Member receipt from the PNB statement') + (note ? ' · ' + note : ''), paymentMode: place.mode, reference: ref, preparedBy: admin.userId, lines: lines }, true);
  if (loanPart > 0) {
    epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': 'CBL-' + bankRowId + suffix, 'Loan Account ID': plan, 'Member ID': memberId, 'Loan Type': 'Loan account (Tally)', 'Entry Type': 'REPAYMENT',
      'Transaction Date': date, 'Principal Disbursed': 0, 'Principal Repaid': loanPart, 'Interest Paid': 0, 'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': loanPart,
      'Receipt Number': journalId, 'Payment Mode': place.by, 'Bank/UPI Reference': ref, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId,
      'Remarks': place.from + '. Credited to the loan account as in Tally; interest is charged separately.' }, true);
  }
  if (shares > 0) {
    epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-' + bankRowId + suffix, 'Member ID': memberId, 'Transaction Date': date, 'Transaction Type': 'Purchase',
      'Number of Shares': shares, 'Share Value': 100, 'Total Amount': shares * 100, 'Payment Mode': place.by, 'Bank/UPI Reference': ref, 'Receipt Number': journalId,
      'Verified By': admin.userId, 'Remarks': place.from + (prepared.feeDueNew ? '; share fee ₹' + prepared.feeDueNew + ' NOT paid, recorded as share fee due' : '') + (shares * 5 - (prepared.feeDueNew || 0) > 0 ? '; share fee ₹' + (shares * 5 - (prepared.feeDueNew || 0)) + ' to Share Fee Income' : '') + '.', 'Verification Status': 'VERIFIED' });
  }
  return { journalId: journalId, text: prepared.text };
}

// The period a legacy interest balance is for: the day after the loan's
// Legacy Interest Through Date (else 01-04-2026) to its balance date (As Of /
// Opening Balance Date), never after the payment date. yyyy-MM-dd.
function epfCbLegacyPeriod_(loanRow, iso) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const ymd = function (d) { return d ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : ''; };
  const through = epfCbDate_(epfReadCell_(loanRow, 'Legacy Interest Through Date'));
  const fromD = through ? new Date(through.getTime() + 86400000) : epfCbDate_('2026-04-01');
  let toD = epfCbDate_(epfReadCell_(loanRow, 'Outstanding As Of Date')) || epfCbDate_(epfReadCell_(loanRow, 'Opening Balance Date'));
  const payD = epfCbDate_(iso);
  if (!toD || toD > payD) toD = payD;
  return { from: ymd(fromD && fromD <= toD ? fromD : toD), to: ymd(toD) };
}

// Ledger heads a bank line (or part of it) can go to, by direction.
// When a member's loan payment is at least what closes the loan on the bank
// date, the proposal says so: interest due (legacy interest balance from Tally
// + interest to the payment date) and principal, and any amount over it.
function epfCbLoanClosure_(memberId, s, amount) {
  const loanRows = (epfSafeCall_(function () { return epfGetMemberLoans_(memberId); }, []) || []).filter(function (r) { return !epfIsApartLoan_(r); });
  if (loanRows.length !== 1) return null;
  const principal = Number(epfReadCell_(loanRows[0], 'Outstanding Principal')) || 0;
  const iso = s.iso || (s.date instanceof Date ? Utilities.formatDate(s.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : '');
  if (!(principal > 0) || !iso || amount < principal * 0.9) return null;
  const options = epfSafeCall_(function () { return epfSmartPaymentOptions_(memberId, iso); }, null);
  const loan = options && (options.loans || []).find(function (l) { return !l.festival; });
  if (!loan || !(loan.payoff > 0) || amount < loan.payoff - 1) return null;
  const pay = epfCbRound_(loan.payoff), interest = epfCbRound_(Math.max(0, pay - loan.principal)), over = epfCbRound_(amount - pay);
  const legacy = Number(epfReadCell_(loanRows[0], 'Legacy Interest Balance at Opening')) || 0;
  const breakdown = 'interest ₹' + interest.toLocaleString('en-IN') + (legacy > 0.005 ? ' (includes the legacy interest balance ₹' + epfCbRound_(legacy).toLocaleString('en-IN') + ' from Tally)' : '') +
    ' + principal ₹' + epfCbRound_(loan.principal).toLocaleString('en-IN');
  const shareOk = function (v) { return v >= 525 && Math.abs(v / 525 - Math.round(v / 525)) < 1e-9; };
  // Owner, 21-12-2026: a closure paid with interest for the months Tally had not
  // charged yet is recorded as before (Payment Verification → "extra interest",
  // now called the legacy interest balance): when the loan does not carry its
  // legacy interest balance yet, the amount over the payoff is that balance.
  if (over > 1 && !shareOk(over)) {
    const legacyIn = Number(epfReadCell_(loanRows[0], 'Legacy Interest Balance at Opening')) || 0;
    const fromTally = epfReadCell_(loanRows[0], 'Legacy Interest Through Date') || /tally/i.test(String(epfReadCell_(loanRows[0], 'Source') || ''));
    const rate = Number(epfReadCell_(loanRows[0], 'Annual Interest Rate')) || 8;
    if (!(legacyIn > 0.005) && fromTally && over <= loan.principal * rate / 100 + 1) {
      const period = epfCbLegacyPeriod_(loanRows[0], iso), from = period.from, to = period.to;
      const dmy = function (v) { return v.split('-').reverse().join('-'); };
      return { kind: 'LOAN_CLOSURE_LEGACY', memberId: memberId, confidence: 'medium', reason: 'closes the loan; the amount above the balance is the legacy interest balance not yet charged',
        text: 'Loan closure of ' + loan.ref + ': ₹' + epfCbRound_(amount).toLocaleString('en-IN') + ' = ' + breakdown + ' + legacy interest balance ₹' + over.toLocaleString('en-IN') + ' for ' + dmy(from) + ' to ' + dmy(to) + ' (not charged earlier)',
        closure: { payoff: pay, over: over, loanRef: loan.ref, legacy: over, from: from, to: to } };
    }
    return { kind: '', text: 'Loan closure: ₹' + pay.toLocaleString('en-IN') + ' closes ' + loan.ref + ' on ' + iso.split('-').reverse().join('-') + ' (' + breakdown + '); ₹' + over.toLocaleString('en-IN') + ' more was paid. Record it by hand (Something else… → split).',
      confidence: 'low', reason: 'paid more than the loan balance on the bank date', closure: { payoff: pay, over: over } };
  }
  return { kind: 'MEMBER_RECEIPT', primary: { purpose: 'LOAN', amount: over > 1 ? pay : epfCbRound_(amount), loanRef: loan.ref }, secondary: over > 1 ? { purpose: 'SHARES' } : null,
    confidence: 'medium', reason: 'the amount closes the loan on the bank date',
    text: 'Loan closure of ' + loan.ref + ': ₹' + (over > 1 ? pay : epfCbRound_(amount)).toLocaleString('en-IN') + ' = ' + breakdown + (over > 1 ? ' + ₹' + over.toLocaleString('en-IN') + ' shares' : ''),
    closure: { payoff: pay, over: over > 1 ? over : 0 } };
}
const EPF_CB_IN_LEDGERS_ = ['Cash in Hand', 'PNB FD Account', 'KCC Bank Account', 'Interest on Bank Deposits', 'Other Incomes', 'Share Fee Income', 'Membership Fee Income', 'Loan Processing Fee Income', 'Suspense Account'];
function epfCbOutLedgers_() { return EPF_CB_EXPENSE_HEADS_.concat(['Cash in Hand', 'PNB FD Account', 'KCC Bank Account', 'Suspense Account']); }

// A loan amount beyond whole EMIs is not refused. Owner's rule (22-12-2026):
// it stays in the SAME payment as a part payment of the loan (interest to
// the receipt date is taken once, the rest reduces the principal; the EMI
// months are only the whole EMIs). It is no longer split into a second
// payment, which left the second one without interest.
function epfCbSplitLeftover_(plan) {
  return { total: plan.total, parts: plan.parts.map(function (p) { return p.purpose === 'LOAN' ? Object.assign({}, p, { leftover: 0 }) : p; }) };
}

// Records one bank line from a list of lines: each line is a member (with
// what it is for) or a ledger head, and together they make the bank amount.
// Everything is checked before anything posts.
//   Money in:  member LOAN (portal loan, EMI rules) / SHARES / FEE /
//              TALLY_LOAN (loan kept only in Tally, into PLAN), or a ledger.
//   Money out: member LOAN_PAID (loan paid out, into PLAN), or a ledger.
// opts (optional): { alreadyTotal, alreadyIds, alreadyText } when part of the
// bank line is money already in the portal (linked, not posted again) and
// these lines record only the difference.
function epfCbPostLines_(token, admin, found, rawLines, noteText, preview, dirIn, opts) {
  const already = opts && Number(opts.alreadyTotal) > 0 ? epfCbRound_(opts.alreadyTotal) : 0;
  // opts.idTag: added to the IDs made from the bank line (BANKROW-…-M1, CBL-…, SHR-…) when the
  // same line is recorded a second time (audit reallocation), so the first, reversed entries are not reused.
  const idTag = opts && opts.idTag ? String(opts.idTag) : '';
  const row = found.row, tables = found.tables;
  const bankRowId = String(epfReadCell_(row, 'Reconciliation ID') || '').trim();
  if (epfNormalize_(epfReadCell_(row, 'Status')) !== 'pending') throw new Error('This statement line is already reconciled.');
  const credit = epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) !== 'debit';
  const amount = Number(epfReadCell_(row, 'Amount')) || 0;
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  if (!(amount > 0) || !date) throw new Error('The statement line has no valid amount or date.');
  const iso = Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(epfReadCell_(row, 'Narration') || '').trim().slice(0, 60) || bankRowId;
  const note = epfLimit_(String(noteText || '').trim(), 300, 'Note');
  const ledgers = credit ? EPF_CB_IN_LEDGERS_ : epfCbOutLedgers_();
  let lines = (Array.isArray(rawLines) ? rawLines : []).map(function (x) {
    const type = String(x.type || (x.ledger ? 'LEDGER' : 'MEMBER')).toUpperCase();
    return { type: type, memberId: String(x.memberId || '').trim(), amount: epfCbRound_(x.amount), purpose: String(x.purpose || '').toUpperCase(),
      loanRef: String(x.loanRef || ''), applicationId: String(x.applicationId || ''), ledger: String(x.ledger || '').trim(), person: String(x.person || '').trim().slice(0, 200), paidTo: x.ledger && !credit ? epfMxPaidTo_(x.paidTo) : '',
      shares: Number(x.shares) || 0, cashDate: String(x.cashDate || '').trim(), cashReceipt: String(x.cashReceipt || '').trim(),
      holdFor: String(x.holdFor || '').trim().toUpperCase(), fullAmount: Number(x.fullAmount) || 0 };
  }).filter(function (x) { return x.memberId || x.ledger || x.amount; });
  if (!lines.length) throw new Error('Enter at least one line.');
  if (lines.length > 20) throw new Error('At most 20 lines for one bank line.');
  lines.forEach(function (x, i) {
    const at = 'Line ' + (i + 1) + ': ';
    if (!(x.amount > 0)) throw new Error(at + 'enter the amount.');
    if (x.type === 'LEDGER') {
      if (ledgers.indexOf(x.ledger) < 0) throw new Error(at + 'choose a ledger from the list.');
      if (x.ledger === 'Suspense Account' && note.length < 10) throw new Error('Explain in the note (at least 10 characters) what the Suspense amount is.');
    } else {
      if (!x.memberId) throw new Error(at + 'choose the member.');
      const ok = credit ? ['LOAN', 'LOANINT', 'LEGACY', 'SHARES', 'SHARES_CASH', 'MEMBERSHIP_FEE', 'FEE', 'TALLY_LOAN', 'SHARES_NOFEE', 'SHARE_FEE_DUE', 'PART_HOLD', 'HELD_DONE', 'PROCFEE', 'SHARE_FEE', 'DEPOSIT'] : ['LOAN_PAID'];
      if (ok.indexOf(x.purpose) < 0) throw new Error(at + 'choose what it is for.');
      // Interest due on a portal loan is part of the loan payment (the portal
      // takes interest first, then principal), so it joins the loan line.
      if (x.purpose === 'LOANINT') x.purpose = 'LOAN';
      if ((x.purpose === 'LOAN' || x.purpose === 'LEGACY') && !x.loanRef) {
        const open = (epfSafeCall_(function () { return epfGetMemberLoans_(x.memberId); }, []) || []).filter(function (r) { return !epfIsApartLoan_(r); });
        if (open.length === 1) x.loanRef = String(epfReadCell_(open[0], 'Loan Account ID') || '').trim();
        if (x.purpose === 'LEGACY' && !x.loanRef) throw new Error(at + 'choose the loan the legacy interest balance belongs to.');
      }
    }
  });
  const total = epfCbRound_(lines.reduce(function (t, x) { return t + x.amount; }, 0));
  const toRecord = epfCbRound_(amount - already);
  if (Math.abs(total - toRecord) > 0.01) throw new Error(already
    ? 'The difference lines add up to ₹' + total.toLocaleString('en-IN') + '; the difference to record is ₹' + toRecord.toLocaleString('en-IN') + ' (bank ₹' + amount.toLocaleString('en-IN') + ' less ₹' + already.toLocaleString('en-IN') + ' already in the portal).'
    : 'The lines add up to ₹' + total.toLocaleString('en-IN') + '; the bank amount is ₹' + amount.toLocaleString('en-IN') + '.');

  // Two lines for the same member and the same purpose (same loan, same fee
  // application) are one payment: join them, so ₹500 + ₹500 to one loan is
  // recorded exactly like ₹1,000 (owner, 22-12-2026: "Remove line" did not
  // work, so the amount was split in two lines for the same loan).
  const joined = [];
  lines.forEach(function (x) {
    if (x.type === 'LEDGER') { joined.push(x); return; }
    const same = joined.find(function (y) {
      return y.type !== 'LEDGER' && y.memberId.toUpperCase() === x.memberId.toUpperCase() && y.purpose === x.purpose && y.loanRef === x.loanRef && y.applicationId === x.applicationId && y.holdFor === x.holdFor &&
        !y.fullAmount && !x.fullAmount;
    });
    if (same) same.amount = epfCbRound_(same.amount + x.amount); else joined.push(x);
  });
  lines = joined;

  // Members, grouped in the order entered.
  const groups = [];
  const feeKind = function (x) { return ['SHARES_NOFEE', 'SHARE_FEE_DUE', 'MEMBERSHIP_FEE', 'PROCFEE', 'SHARE_FEE', 'DEPOSIT'].indexOf(x.purpose) >= 0; };
  lines.filter(function (x) { return x.type !== 'LEDGER'; }).forEach(function (x) {
    if (x.purpose === 'SHARES_CASH') { groups.push({ memberId: x.memberId, lines: [x], shareCash: true }); return; }
    // Part payment kept / completed (22-12-2026): each line on its own.
    if (x.purpose === 'PART_HOLD' || x.purpose === 'HELD_DONE') { groups.push({ memberId: x.memberId, lines: [x], part: x.purpose }); return; }
    let g = groups.find(function (y) { return !y.shareCash && !y.part && y.memberId.toUpperCase() === x.memberId.toUpperCase() && !!y.feeGroup === feeKind(x); });
    if (!g) groups.push(g = { memberId: x.memberId, lines: [], feeGroup: feeKind(x) });
    g.lines.push(x);
  });
  let dir = dirIn || null;
  groups.forEach(function (g) {
    g.total = epfCbRound_(g.lines.reduce(function (t, x) { return t + x.amount; }, 0));
    const member = epfGetMemberRecord_(g.memberId);
    if (!member) throw new Error('No member was found with Member ID ' + g.memberId + '.');
    g.name = String(epfReadCell_(member, 'Full Name') || g.memberId);
    if (g.part === 'PART_HOLD') {
      g.route = 'HOLD';
      g.pp = epfPpHoldPrepare_(g);
      g.texts = [g.pp.text];
    } else if (g.part === 'HELD_DONE') {
      g.route = 'HELDDONE';
      g.pp = epfPpDonePrepare_(g.memberId, g.name, g.lines[0].holdFor, g.total);
      g.texts = [g.pp.text];
    } else if (g.shareCash) {
      g.route = 'SHARECASH';
      g.sc = epfCbShareCashPrepare_(g, date);
      g.texts = [g.sc.text];
    } else if (!credit) {
      const numbers = epfSafeCall_(function () { return epfMemberAccountNumbers_(g.memberId); }, {}) || {};
      g.route = 'PAID'; g.plan = String(epfReadCell_(member, 'PLAN Number') || numbers.plan || ('PLAN-' + g.memberId.replace(/^CS/i, ''))).trim();
      g.texts = ['₹' + g.total.toLocaleString('en-IN') + ' loan paid into ' + g.plan];
    } else if (g.lines.some(function (x) { return x.purpose === 'LEGACY'; })) {
      // Legacy interest balance (owner, 22-12-2026): recorded exactly as in
      // Payment Verification → Review payment allocation, as the loan line's
      // legacy interest balance with its period.
      g.route = 'ALLOC';
      g.alloc = epfCbAllocLines_(g, iso);
      g.texts = g.alloc.texts;
    } else if (g.feeGroup || g.lines.some(function (x) { return x.purpose === 'TALLY_LOAN'; })) {
      dir = dir || epfCbDirectory_();
      g.route = 'LEDGER';
      g.prepared = epfCbLedgerPrepare_(g.memberId, g.lines.map(function (x) { return { purpose: x.purpose === 'TALLY_LOAN' ? 'LOAN' : x.purpose === 'FEE' ? 'PROCFEE' : x.purpose, amount: x.amount }; }), dir);
      g.texts = g.prepared.parts.map(function (x) { return '₹' + x.amount.toLocaleString('en-IN') + ' ' + ({ LOAN: 'loan into ' + g.prepared.plan + ' (Tally-style)', SHARES: 'shares', PROCFEE: 'processing fee', SHARES_NOFEE: x.shares + ' shares without the fee – share fee ₹' + (x.shares * EPF_SHARE_FEE_PER_SHARE_) + ' recorded as due', SHARE_FEE_DUE: 'share fee due received (clears the due)', MEMBERSHIP_FEE: 'membership fee' + (x.amount < 100 ? ' (old rate)' : ''), SHARE_FEE: 'share fee', DEPOSIT: 'fixed deposit' })[x.purpose]; });
    } else {
      if (g.lines.length > 2) throw new Error(g.name + ': at most two purposes here (for example loan EMI and shares).');
      const options = epfSmartPaymentOptions_(g.memberId, iso);
      const asPart = function (x) { return { purpose: x.purpose, amount: x.amount, loanRef: x.loanRef, applicationId: x.applicationId }; };
      g.route = 'PORTAL';
      try {
        g.plan = epfSfPlacePlan_(g.memberId, epfCbSplitLeftover_(epfSmartPaymentPlan_(options, { amount: g.total, primary: asPart(g.lines[0]), secondary: g.lines[1] ? asPart(g.lines[1]) : null })), iso);
      } catch (error) { throw new Error(g.name + ': ' + (error && error.message || error)); }
      g.texts = g.plan.parts.map(function (p) { return '₹' + Number(p.amount).toLocaleString('en-IN') + ' ' + p.text; });
    }
  });
  // Checked here, before anything is posted, so a split stops cleanly. When part of
  // the line is linked to an entry already in the portal (opts), that entry is meant.
  if (credit && !already && !(opts && opts.moved)) groups.forEach(function (g) {
    const twin = epfCbAlreadyRecorded_(g.memberId, ref, tables);
    if (twin) throw new Error(g.name + ': this money is already in the portal with the same bank reference (' + (twin.sourceId || twin.id) + '). Use "Already in the portal – link…" on this bank line instead of recording it again.');
  });
  const ledgerLines = lines.filter(function (x) { return x.type === 'LEDGER'; });
  const ledgerTotal = epfCbRound_(ledgerLines.reduce(function (t, x) { return t + x.amount; }, 0));
  if (preview) {
    return { success: true, preview: true, members: groups.map(function (g) { return { memberId: g.memberId, name: g.name, total: g.total, texts: g.texts }; })
      .concat(ledgerLines.length ? [{ memberId: '', name: 'Ledger heads', total: ledgerTotal, texts: ledgerLines.map(function (x) { return '₹' + x.amount.toLocaleString('en-IN') + ' ' + x.ledger; }) }] : []) };
  }

  const linked = [], posted = [], place = epfCbPlace_(bankRowId);
  // A legacy interest group can still be refused by the allocation check, so
  // it goes first: then a refusal leaves nothing else recorded.
  const postOrder = groups.map(function (g, gi) { return { g: g, gi: gi }; })
    .sort(function (a, b) { return (a.g.route === 'ALLOC' ? 0 : 1) - (b.g.route === 'ALLOC' ? 0 : 1) || a.gi - b.gi; });
  try {
    postOrder.forEach(function (o) {
      const g = o.g, gi = o.gi;
      const suffix = '-M' + (gi + 1) + idTag, label = (lines.length > 1 ? 'part of this bank line' : '');
      if (g.route === 'HOLD' || g.route === 'HELDDONE') {
        const lock = LockService.getScriptLock(); lock.waitLock(20000);
        try {
          const id = (g.route === 'HOLD' ? epfPpHoldPost_ : epfPpDoneBankPost_)(admin, row, bankRowId, suffix, g, (note ? note + ' · ' : '') + label);
          linked.push(id); posted.push(g.name + ' ' + id + (g.emailNote ? ' (' + g.emailNote + ')' : ''));
        } finally { lock.releaseLock(); }
        return;
      }
      if (g.route === 'SHARECASH') {
        const lock = LockService.getScriptLock(); lock.waitLock(20000);
        try {
          const ids = epfCbShareCashPost_(admin, row, bankRowId, suffix, g, (note ? note + ' · ' : '') + label);
          ids.forEach(function (id) { linked.push(id); }); posted.push(g.name + ' ' + ids.join(', ') + (g.emailNote ? ' (' + g.emailNote + ')' : ''));
        } finally { lock.releaseLock(); }
        return;
      }
      if (g.route === 'ALLOC') {
        const id = epfCbAllocPost_(token, bankRowId, g.memberId, iso, g.total, ref, g.alloc,
          'Recorded by the office from the Punjab National Bank statement line ' + bankRowId + (label ? ' (' + label + ')' : '') + (note ? ' · ' + note : ''));
        linked.push(id); posted.push(g.name + ' ' + id);
        return;
      }
      if (g.route === 'PORTAL') {
        const ids = epfCbPortalReceipt_(token, bankRowId, g.memberId, g.plan, iso, ref, note, label, null);
        ids.forEach(function (id) { linked.push(id); }); posted.push(g.name + ' ' + ids.join(', '));
        return;
      }
      const lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        if (g.route === 'LEDGER') {
          const res = epfCbLedgerPost_(admin, row, bankRowId, suffix, g.prepared, (note ? note + ' · ' : '') + label);
          linked.push(res.journalId); posted.push(g.name + ' ' + res.journalId);
        } else {
          const journalId = epfJournalPost_({ sourceType: 'CASHBANK_LOAN_PAID', sourceId: 'BANKROW-' + bankRowId + suffix, date: date, memberId: g.memberId, loanAccountId: g.plan,
            description: (place.by === 'Cash' ? 'Loan paid in cash' : 'Loan paid from PNB') + (note ? ' · ' + note : ''), paymentMode: place.mode, reference: ref, preparedBy: admin.userId,
            lines: [{ accountName: 'Loans Receivable', debit: g.total, credit: 0, description: 'Loan paid into ' + g.plan }, { accountName: place.account, debit: 0, credit: g.total, description: 'Paid ' + (place.by === 'Cash' ? 'in cash' : 'from PNB') }] }, true);
          epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': 'CBL-' + bankRowId + suffix, 'Loan Account ID': g.plan, 'Member ID': g.memberId, 'Loan Type': 'Loan account (Tally)', 'Entry Type': 'DISBURSEMENT',
            'Transaction Date': date, 'Principal Disbursed': g.total, 'Principal Repaid': 0, 'Interest Paid': 0, 'Penalty Assessed': 0, 'Penalty Paid': 0, 'Total Amount': g.total,
            'Receipt Number': journalId, 'Payment Mode': place.by, 'Bank/UPI Reference': ref, 'Verification Status': 'VERIFIED', 'Verified By': admin.userId,
            'Remarks': (EPF_CB_PLACE_ ? place.from : 'Paid from PNB, statement line ' + bankRowId) + (note ? ' · ' + note : '') }, true);
          // The payout joins the member's open portal (PLAN) loan, so interest and EMIs use the new principal.
          const lp = epfLpPlan_(g.memberId, g.total, date);
          const lpText = lp.loan ? epfLpApply_(admin, g.memberId, lp, journalId, ref, note) : (lp.problem || '');
          linked.push(journalId); posted.push(g.name + ' ' + journalId + (lpText ? ' (' + lpText + ')' : ''));
        }
      } finally { lock.releaseLock(); }
    });
    if (ledgerLines.length) {
      const lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        const jl = credit
          ? [{ accountName: place.account, debit: ledgerTotal, credit: 0, description: 'Received ' + place.where + ledgerLines.filter(function (x) { return x.person; }).map(function (x) { return ' · paid by ' + x.person; }).join('') }].concat(ledgerLines.map(function (x) { return { accountName: x.ledger, debit: 0, credit: x.amount, description: x.ledger + (x.person ? ' · paid by ' + x.person : '') }; }))
          : ledgerLines.map(function (x) { return { accountName: x.ledger, debit: x.amount, credit: 0, description: x.ledger + (x.paidTo ? ' · ' + x.paidTo : '') }; }).concat([{ accountName: place.account, debit: 0, credit: ledgerTotal, description: 'Paid from PNB' }]);
        const journalId = epfJournalPost_({ sourceType: credit ? 'CASHBANK_RECEIPT' : 'CASHBANK_PAYMENT', sourceId: 'BANKROW-' + bankRowId + (lines.length > ledgerLines.length ? '-L' : '') + idTag, date: date,
          description: ledgerLines.map(function (x) { return x.ledger; }).join(' + ') + (EPF_CB_PLACE_ ? '' : ' · PNB statement') + (note ? ' · ' + note : ''), paymentMode: place.mode, reference: ref, preparedBy: admin.userId, lines: jl }, true);
        linked.push(journalId); posted.push(ledgerLines.map(function (x) { return x.ledger; }).join(' + ') + ' ' + journalId);
      } finally { lock.releaseLock(); }
    }
  } catch (error) {
    throw new Error('Stopped part-way: ' + (error && error.message || error) + (posted.length ? ' Already recorded: ' + posted.join('; ') + '. The bank line is still open: void those before trying again.' : ''));
  }
  const summary = (already ? 'Already in the portal ₹' + already.toLocaleString('en-IN') + (opts.alreadyText ? ' (' + opts.alreadyText + ')' : '') + ' + recorded now: ' : '') +
    groups.map(function (g) { return g.name + ' ₹' + g.total.toLocaleString('en-IN'); }).concat(ledgerLines.map(function (x) { return x.ledger + ' ₹' + x.amount.toLocaleString('en-IN') + (x.paidTo ? ' ' + x.paidTo : ''); })).join(' + ');
  if (already) (opts.alreadyIds || []).slice().reverse().forEach(function (id) { linked.unshift(id); });
  const memberIds = groups.map(function (g) { return g.memberId; }).join(', ');
  epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', linked.join(', '), summary + (note ? ' · ' + note : ''),
    Object.assign({ 'Receipt / Payment': credit ? 'Receipt' : 'Payment' }, memberIds ? { 'Member ID': memberIds } : {}, ledgerLines.length && !groups.length ? { 'Counterparty Ledger Name': ledgerLines.map(function (x) { return x.ledger; }).join(' + ') } : {}));
  epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LINES', 'Bank Row ID': bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount, 'Received From / Paid To': memberIds || ledgerLines.map(function (x) { return x.ledger; }).join(' + '), 'Note': summary + (note ? ' · ' + note : ''), 'Result Journal ID': linked.join(', ') });
  return { success: true, bankRowId: bankRowId, linked: linked.join(', '), notes: summary, message: 'Recorded: ' + posted.join('; ') + '.' };
}

// Older split action, kept for the split form.
function epfCbPostSplit_(token, admin, req) {
  return epfCbPostLines_(token, admin, epfCbFindStatementRow_(admin, req.bankRowId), req.splits, req.note, req.preview, null);
}

// Quick entry: many bank lines at once, each with its own lines. At most 10
// per call; the screen sends the rest in further calls.
function epfCbBatchPost_(token, admin, req) {
  const items = (Array.isArray(req.items) ? req.items : []).slice(0, 10);
  if (!items.length) throw new Error('Tick at least one line.');
  const tables = epfFinanceBankQueueTables_(admin.userId, false);
  let dir = null;
  const done = [], failed = [];
  items.forEach(function (item) {
    const id = String(item.bankRowId || '').trim();
    try {
      const row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === id; });
      if (!row) throw new Error('not found; reload the screen');
      const copy = epfCbOtherCopyProblem_(tables, row);
      if (copy) throw new Error(copy);
      if ((item.lines || []).some(function (x) { return String(x.purpose || '').toUpperCase() === 'TALLY_LOAN'; })) dir = dir || epfCbDirectory_();
      const res = epfCbPostLines_(token, admin, { tables: tables, row: row }, item.lines, item.note, false, dir);
      done.push({ id: id, linked: res.linked, notes: res.notes, message: res.message });
    } catch (error) {
      failed.push({ id: id, message: String(error && error.message || error) });
    }
  });
  return { success: true, done: done, failed: failed };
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
    const lp = epfLpPlan_(memberId, amount, date);
    const lpText = lp.loan ? epfLpApply_(admin, memberId, lp, journalId, ref, note) : (lp.problem || '');
    epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', journalId, 'Loan paid to ' + memberId + (note ? ' · ' + note : ''), { 'Member ID': memberId, 'Receipt / Payment': 'Payment' });
    epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LOAN_PAID', 'Bank Row ID': req.bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount, 'Received From / Paid To': memberId, 'Note': note, 'Result Journal ID': journalId });
    return { success: true, message: 'Loan of ₹' + amount.toLocaleString('en-IN') + ' paid to ' + memberId + ' recorded (' + journalId + ').' + (lpText ? ' ' + lpText : ''), journalId: journalId };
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
// Records a line as the suggestion says (not a loan paid out: that is chosen).
function epfCbRecordSuggestion_(token, admin, found, id, g, dir) {
  // The joining payment of a member that the PNB reset took out is put back, not recorded anew.
  const line = epfCbStatementRows_(found.tables).find(function (s) { return s.id === id; }), join = epfScRestore_(admin, found.tables, line);
  if (join) return { success: true, message: join.text, journalId: join.journalId };
  if (g.kind === 'MEMBER_LEDGER') return epfCbPostMemberLedger_(admin, { bankRowId: id, memberId: g.memberId, parts: g.parts, note: 'Recorded as suggested: ' + g.reason }, found, { dir: dir });
  if (g.kind === 'MEMBER_RECEIPT') return epfCbPostBankRow_(token, admin, { bankRowId: id, kind: 'MEMBER_RECEIPT', memberId: g.memberId, primary: g.primary, secondary: g.secondary, note: 'Recorded as suggested' });
  if (g.kind === 'LOAN_CLOSURE_LEGACY') return epfCbClosureLegacy_(token, admin, { memberId: g.memberId, closure: g.closure }, found);
  if (g.kind === 'CASH_DEPOSIT' || g.kind === 'EXPENSE' || g.kind === 'BANK_INTEREST' || g.kind === 'TEST_PAYMENT') return epfCbPostBankRow_(token, admin, { bankRowId: id, kind: g.kind, expenseHead: g.expenseHead, paidTo: g.kind === 'EXPENSE' ? g.memberId : '', note: 'Recorded as suggested' });
  throw new Error('no suggestion that can be recorded in bulk; use Record…');
}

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
      const copy = epfCbOtherCopyProblem_(tables, row);
      if (copy) throw new Error(copy);
      const s = { direction: epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit' ? 'DEBIT' : 'CREDIT', amount: Number(epfReadCell_(row, 'Amount')) || 0, narration: String(epfReadCell_(row, 'Narration') || ''), date: epfCbDate_(epfReadCell_(row, 'Transaction Date')) };
      const g = epfCbSuggest_(dir, s);
      const found = { tables: tables, row: row };
      let res;
      if (g.kind === 'LOAN_PAID' && req.loanConfirmed !== true) throw new Error('paid to a member: choose whether it was a loan or a Society expense');
      else if (g.kind === 'LOAN_PAID') res = epfCbPostLoanPaid_(admin, { bankRowId: id, memberId: g.memberId, note: 'Recorded as suggested: ' + g.reason }, found);
      else res = epfCbRecordSuggestion_(token, admin, found, id, g, dir);
      done.push({ id: id, message: res.message });
    } catch (error) {
      failed.push({ id: id, message: String(error && error.message || error) });
    }
  });
  return { success: true, done: done, failed: failed,
    message: done.length + ' line(s) recorded.' + (failed.length ? ' ' + failed.length + ' not recorded: ' + failed.map(function (f) { return f.id + ' (' + f.message + ')'; }).join('; ') : '') };
}

// Loan closure with the legacy interest balance (owner, 21-12-2026: "yesterday
// option was good … change as legacy interest only"). Recorded exactly as
// Payment Verification → Review payment allocation does it: a payment for the
// bank amount, one Foreclosure line whose "legacy interest balance" (stored as
// the extra interest of the allocation) is the amount above the payoff, for
// the period from the last Tally interest entry to the loan's balance date.
// Shares paid partly through this bank line and the rest in cash (owner,
// 22-12-2026: ₹100 by UPI, the rest of the share contribution in cash). The
// line's amount is the bank part; the line also gives the number of shares,
// the cash date and the cash receipt number. Total = shares × ₹105.
function epfCbShareCashPrepare_(g, bankDate) {
  const x = g.lines[0];
  const member = epfGetMemberRecord_(g.memberId);
  if (!member) throw new Error('No member was found with Member ID ' + g.memberId + '.');
  g.name = String(epfReadCell_(member, 'Full Name') || g.memberId);
  const n = Math.round(x.shares);
  if (!(n >= 5) || n % 5 || Math.abs(n - x.shares) > 1e-9) throw new Error(g.name + ': enter the number of shares (groups of 5: 5, 10, 15 …).');
  const total = n * 105, bank = epfCbRound_(x.amount), cash = epfCbRound_(total - bank);
  if (!(cash > 0)) throw new Error(g.name + ': ' + n + ' shares are ₹' + total.toLocaleString('en-IN') + '; the bank part ₹' + bank.toLocaleString('en-IN') + ' already covers them, so nothing was paid in cash. Choose "Shares" instead.');
  const cashDate = epfCbDate_(x.cashDate);
  if (!cashDate) throw new Error(g.name + ': enter the date the cash ₹' + cash.toLocaleString('en-IN') + ' was received.');
  const today = new Date(); today.setHours(23, 59, 59, 0);
  if (cashDate > today) throw new Error(g.name + ': the cash date cannot be after today.');
  if (cashDate < EPF_CB_BOOK_START_) throw new Error(g.name + ': the cash date is before 01-10-2026, the start of the portal\'s cash book.');
  if (Math.abs(cashDate - bankDate) > 62 * 86400000) throw new Error(g.name + ': the cash date is more than two months from the bank date; record the two payments separately.');
  if (!x.cashReceipt) throw new Error(g.name + ': enter the cash receipt number (the Society\'s receipt given for the cash).');
  // The same cash already in the portal's cash book for this member?
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const twin = epfSafeCall_(function () {
    return (epfCbJournalEntries_() || []).find(function (e) {
      return String(e.memberId || '').toUpperCase() === g.memberId.toUpperCase() && Math.abs(epfCbRound_(e.move.CASH) - cash) < 0.01 && e.date && Math.abs(e.date - cashDate) <= 31 * 86400000;
    });
  }, null);
  if (twin) throw new Error(g.name + ': ₹' + cash.toLocaleString('en-IN') + ' in cash is already in the cash book (' + (twin.sourceId || twin.id) + ', ' + Utilities.formatDate(twin.date, tz, 'dd-MM-yyyy') + '). Remove that cash entry in Cash & Bank → Cash Book first (or record only the bank part), so the cash is not counted twice.');
  const capital = n * 100, fee = n * EPF_SHARE_FEE_PER_SHARE_;
  const bankCapital = Math.min(bank, capital), bankFee = epfCbRound_(bank - bankCapital);
  const dmy = function (d) { return Utilities.formatDate(d, tz, 'dd-MM-yyyy'); };
  return { shares: n, total: total, bank: bank, cash: cash, cashDate: cashDate, cashReceipt: epfLimit_(x.cashReceipt, 60, 'Cash receipt number'),
    bankCapital: epfCbRound_(bankCapital), bankFee: bankFee, cashCapital: epfCbRound_(capital - bankCapital), cashFee: epfCbRound_(fee - bankFee),
    text: '₹' + total.toLocaleString('en-IN') + ' for ' + n + ' shares (₹100 + ₹5 fee each): ₹' + bank.toLocaleString('en-IN') + ' through this bank line + ₹' + cash.toLocaleString('en-IN') + ' in cash on ' + dmy(cashDate) + ' (cash receipt ' + x.cashReceipt + ')' };
}

// Two Journal entries (bank part on the bank date, cash part on the cash
// date) and ONE share register row for all the shares, dated when the last
// part was paid. The cash entry is marked as confirmed in the cash book.
function epfCbShareCashPost_(admin, row, bankRowId, suffix, g, note) {
  const sc = g.sc;
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(bankRowId);
  const narr = String(epfReadCell_(row, 'Narration') || '').trim();
  const credits = function (capital, fee) {
    const l = [];
    if (capital > 0) l.push({ accountName: 'Share Capital', debit: 0, credit: capital, description: sc.shares + ' shares (part)' });
    if (fee > 0) l.push({ accountName: 'Share Fee Income', debit: 0, credit: fee, description: 'Share fee on ' + sc.shares + ' shares (part)' });
    return l;
  };
  const bankJ = epfJournalPost_({ sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-' + bankRowId + suffix, date: date, memberId: g.memberId,
    description: 'Shares: bank part from the PNB statement; rest in cash (receipt ' + sc.cashReceipt + ')' + (note ? ' · ' + note : ''), paymentMode: 'Bank transfer', reference: ref, preparedBy: admin.userId,
    lines: [{ accountName: 'Bank', debit: sc.bank, credit: 0, description: 'Received in PNB · ' + narr.slice(0, 80) }].concat(credits(sc.bankCapital, sc.bankFee)) }, true);
  const cashJ = epfJournalPost_({ sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'CASHSHR-' + bankRowId + suffix, date: sc.cashDate, memberId: g.memberId,
    description: 'Shares: cash part, receipt ' + sc.cashReceipt + '; bank part on PNB line ' + bankRowId + (note ? ' · ' + note : ''), paymentMode: 'Cash', reference: sc.cashReceipt, preparedBy: admin.userId,
    lines: [{ accountName: 'Cash in Hand', debit: sc.cash, credit: 0, description: 'Cash received, receipt ' + sc.cashReceipt }].concat(credits(sc.cashCapital, sc.cashFee)) }, true);
  const last = sc.cashDate > date ? sc.cashDate : date;
  epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, { 'Transaction ID': 'SHR-' + bankRowId + suffix, 'Member ID': g.memberId, 'Transaction Date': last, 'Transaction Type': 'Purchase',
    'Number of Shares': sc.shares, 'Share Value': 100, 'Total Amount': sc.shares * 100, 'Payment Mode': 'Bank + Cash', 'Bank/UPI Reference': ref, 'Receipt Number': bankJ,
    'Verified By': admin.userId, 'Remarks': sc.text + '. Journal ' + bankJ + ' (bank) and ' + cashJ + ' (cash); share fee ₹' + (sc.shares * EPF_SHARE_FEE_PER_SHARE_) + ' to Share Fee Income.', 'Verification Status': 'VERIFIED' });
  epfCbWriteLog_(admin.userId, { 'Action': 'CASH_CONFIRM', 'Journal Entry ID': cashJ, 'Account': 'Cash in Hand', 'Amount': sc.cash, 'Received From / Paid To': g.name + ' (' + g.memberId + ')',
    'Note': 'Cash part of a share contribution, receipt ' + sc.cashReceipt + '; bank part on PNB line ' + bankRowId });
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  g.emailNote = epfPpTellMember_(g.memberId, 'SPLIT', { shares: sc.shares, total: sc.total, bank: sc.bank, cash: sc.cash, date: date, ref: ref, cashDay: Utilities.formatDate(sc.cashDate, tz, 'dd-MM-yyyy'), cashReceipt: sc.cashReceipt });
  return [bankJ, cashJ];
}

// Allocation lines for a member group with a legacy interest balance: one
// line per loan (Foreclosure when what is left after the legacy interest
// balance closes the loan on the bank date, else Part payment), shares and
// processing fees as in Payment Verification.
function epfCbAllocLines_(g, iso) {
  const options = epfSmartPaymentOptions_(g.memberId, iso);
  const loanRows = (epfSafeCall_(function () { return epfGetMemberLoans_(g.memberId); }, []) || []);
  const byLoan = {}, order = [], lines = [], texts = [];
  const dmy = function (v) { return String(v || '').split('-').reverse().join('-'); };
  const money = function (v) { return '₹' + epfCbRound_(v).toLocaleString('en-IN'); };
  g.lines.forEach(function (x) {
    if (x.purpose === 'LOAN' || x.purpose === 'LEGACY') {
      const k = x.loanRef.toUpperCase();
      if (!byLoan[k]) { byLoan[k] = { ref: x.loanRef, loan: 0, legacy: 0 }; order.push(k); }
      byLoan[k][x.purpose === 'LOAN' ? 'loan' : 'legacy'] += x.amount;
    } else if (x.purpose === 'SHARES') {
      const n = x.amount / 105;
      if (!(n >= 5) || Math.abs(n - Math.round(n)) > 1e-9 || Math.round(n) % 5) throw new Error(g.name + ': shares are ₹105 each in groups of 5 (₹525, ₹1,050, …).');
      lines.push({ kind: 'SHARE', amount: x.amount, numberOfShares: Math.round(n) }); texts.push(money(x.amount) + ' shares (' + Math.round(n) + ')');
    } else if (x.purpose === 'FEE') {
      lines.push({ kind: 'PROCESSING_FEE', amount: x.amount, applicationId: x.applicationId }); texts.push(money(x.amount) + ' processing fee');
    } else throw new Error(g.name + ': with a legacy interest balance, use loan, loan interest, shares or processing fee lines for this member (put "' + x.purpose + '" on its own bank line).');
  });
  let closing = false;
  order.forEach(function (k) {
    const b = byLoan[k];
    const row = loanRows.find(function (r) { return String(epfReadCell_(r, 'Loan Account ID') || '').trim().toUpperCase() === k; });
    if (!row) throw new Error(g.name + ': no open loan ' + b.ref + ' was found.');
    const opt = (options.loans || []).find(function (l) { return String(l.ref || '').toUpperCase() === k; });
    const payoff = opt ? epfCbRound_(opt.payoff) : 0;
    const legacy = epfCbRound_(b.legacy), total = epfCbRound_(b.loan + b.legacy);
    const period = epfCbLegacyPeriod_(row, iso);
    const fore = payoff > 0 && total - legacy >= payoff - 0.5;
    if (fore) closing = true;
    if (payoff > 0 && total - legacy > payoff + 0.5) throw new Error(g.name + ': ' + money(total - legacy) + ' for ' + b.ref + ' (besides the legacy interest balance) is more than the ' + money(payoff) + ' that closes the loan on the bank date. Put the rest under another purpose.');
    lines.push({ kind: fore ? 'FORECLOSURE' : 'LOAN_BALANCE', loanAccountId: b.ref, amount: total, extraInterest: legacy, extraInterestFrom: period.from, extraInterestTo: period.to });
    texts.push(money(total) + (fore ? ' loan closure of ' : ' part payment on ') + b.ref + ' (interest due + principal ' + money(total - legacy) + ' + legacy interest balance ' + money(legacy) + ' for ' + dmy(period.from) + ' to ' + dmy(period.to) + ', not charged earlier)');
  });
  return { lines: lines, texts: texts, loanRef: order.length ? byLoan[order[0]].ref : '', closing: closing,
    reason: texts.join('; ') };
}

// Records one member's money through the Payment Verification allocation
// (payment made, previewed, accepted). Withdraws the payment if refused.
function epfCbAllocPost_(token, bankRowId, memberId, iso, amount, ref, alloc, memberNote) {
  const result = epfSubmitPaymentIntimation_({ memberId: memberId }, {
    paymentIntent: 'Already paid — submit payment details', paymentDate: iso, amount: amount, paymentMode: 'Bank transfer',
    reference: ref, numberOfShares: '', loanApplicationId: '', loanAccountId: alloc.loanRef, emiMonths: []
  }, alloc.closing ? 'Foreclosure of Loan Account' : 'Part Payment of Loan', { intimationId: epfNewId_('PI'), memberNote: memberNote, uploadReference: bankRowId });
  if (!result || !result.success) throw new Error(result && result.message || 'The payment could not be recorded.');
  const id = result.recordId;
  const withdraw = function (why) {
    epfSafeCall_(function () { return epfReviewPaymentIntimation(token, id, 'REJECTED', 'Withdrawn automatically: it could not be recorded from PNB statement line ' + bankRowId + '. ' + String(why || '').slice(0, 300), 'INTIMATION'); }, null);
  };
  const input = { paymentDate: iso, amount: amount, paymentMode: 'Bank transfer', reference: ref,
    reason: 'From PNB statement line ' + bankRowId + ': ' + alloc.reason, lines: alloc.lines };
  const pv = epfBpFrom_(bankRowId, function () { return epfAdminPreviewPaymentAllocation(token, id, 'INTIMATION', input); });
  if (!pv || !pv.success) { withdraw(pv && pv.message); throw new Error('Not recorded: ' + (pv && pv.message || 'unknown error') + ' (the payment ' + id + ' that was started has been withdrawn; nothing is left to clean up.)'); }
  input.previewFingerprint = pv.fingerprint;
  const done = epfBpFrom_(bankRowId, function () { return epfAdminAcceptPaymentAllocation(token, id, 'INTIMATION', input); });
  if (!done || !done.success) {
    const msg = done && done.message || 'unknown error';
    if (!/saved plan/.test(msg)) { withdraw(msg); throw new Error('Not recorded: ' + msg + ' (the payment ' + id + ' that was started has been withdrawn.)'); }
    throw new Error('Not recorded completely: ' + msg + ' Open payment ' + id + ' in Payment Verification.');
  }
  return id;
}

function epfCbClosureLegacy_(token, admin, req, found) {
  const row = found.row, tables = found.tables;
  const bankRowId = String(epfReadCell_(row, 'Reconciliation ID') || '').trim();
  if (epfNormalize_(epfReadCell_(row, 'Status')) !== 'pending') throw new Error('This statement line is already reconciled.');
  if (epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit') throw new Error('A loan closure is money received into the bank.');
  const amount = epfCbRound_(Number(epfReadCell_(row, 'Amount')) || 0);
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  if (!(amount > 0) || !date) throw new Error('The statement line has no valid amount or date.');
  const iso = Utilities.formatDate(date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd');
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(epfReadCell_(row, 'Narration') || '').trim().slice(0, 60) || bankRowId;
  const c = req.closure || {}, memberId = String(req.memberId || '').trim();
  const legacy = epfCbRound_(c.legacy);
  if (!memberId || !c.loanRef || !(legacy > 0)) throw new Error('The loan closure could not be worked out again; record it by hand.');
  const twin = epfCbAlreadyRecorded_(memberId, ref, tables);
  if (twin) throw new Error('This money is already in the portal for ' + memberId + ' with the same bank reference (' + (twin.sourceId || twin.id) + '). Use "Already in the portal – link…" on this bank line instead of recording it again.');
  const result = epfSubmitPaymentIntimation_({ memberId: memberId }, {
    paymentIntent: 'Already paid — submit payment details', paymentDate: iso, amount: amount, paymentMode: 'Bank transfer',
    reference: ref, numberOfShares: '', loanApplicationId: '', loanAccountId: c.loanRef, emiMonths: []
  }, 'Foreclosure of Loan Account', { intimationId: epfNewId_('PI'),
    memberNote: 'Recorded by the office from the Punjab National Bank statement line ' + bankRowId + ' (loan closure with the legacy interest balance)', uploadReference: bankRowId });
  if (!result || !result.success) throw new Error(result && result.message || 'The payment could not be recorded.');
  const id = result.recordId;
  const withdraw = function (why) {
    epfSafeCall_(function () { return epfReviewPaymentIntimation(token, id, 'REJECTED', 'Withdrawn automatically: it could not be recorded from PNB statement line ' + bankRowId + '. ' + String(why || '').slice(0, 300), 'INTIMATION'); }, null);
  };
  const dmy = function (v) { return String(v || '').split('-').reverse().join('-'); };
  const input = { paymentDate: iso, amount: amount, paymentMode: 'Bank transfer', reference: ref,
    reason: 'Loan closure from PNB statement line ' + bankRowId + '; legacy interest balance ₹' + legacy.toLocaleString('en-IN') + ' for ' + dmy(c.from) + ' to ' + dmy(c.to) + ', not charged earlier.',
    lines: [{ kind: 'FORECLOSURE', loanAccountId: c.loanRef, amount: amount, extraInterest: legacy, extraInterestFrom: c.from, extraInterestTo: c.to }] };
  const pv = epfBpFrom_(bankRowId, function () { return epfAdminPreviewPaymentAllocation(token, id, 'INTIMATION', input); });
  if (!pv || !pv.success) { withdraw(pv && pv.message); throw new Error('Not recorded: ' + (pv && pv.message || 'unknown error') + ' (the payment ' + id + ' that was started has been withdrawn; nothing is left to clean up.)'); }
  input.previewFingerprint = pv.fingerprint;
  const done = epfBpFrom_(bankRowId, function () { return epfAdminAcceptPaymentAllocation(token, id, 'INTIMATION', input); });
  if (!done || !done.success) {
    const msg = done && done.message || 'unknown error';
    if (!/saved plan/.test(msg)) { withdraw(msg); throw new Error('Not recorded: ' + msg + ' (the payment ' + id + ' that was started has been withdrawn.)'); }
    throw new Error('Not recorded completely: ' + msg + ' Open payment ' + id + ' in Payment Verification.');
  }
  const text = 'Loan closure of ' + c.loanRef + ' with the legacy interest balance ₹' + legacy.toLocaleString('en-IN') + ' (' + dmy(c.from) + ' to ' + dmy(c.to) + ')';
  epfCbMarkRow_(tables, row, admin, 'POSTED_FROM_BANK', id, text, { 'Member ID': memberId, 'Receipt / Payment': 'Receipt' });
  epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LOAN_CLOSURE_LEGACY', 'Bank Row ID': bankRowId, 'Account': 'Punjab National Bank', 'Amount': amount, 'Received From / Paid To': memberId, 'Note': text, 'Result Intimation IDs': id });
  return { success: true, message: text + ' recorded: ' + id + '. ' + (done.message || ''), linked: id };
}
