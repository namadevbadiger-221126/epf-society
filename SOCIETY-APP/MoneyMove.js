/*
 * Show Money Move (owner, 27-12-2026): every payment a member made, divided
 * into shares, share fee, regular EMI, part payment, interest and fees, month
 * by month from 01-04-2026, and shares paid WITHOUT the share fee pointed out.
 *
 * Read only: nothing is posted or written, and Tally is never changed.
 *   Tally months (to 30-09-2026)  epfRsReceipts_ (ReceiptSplit.js), with the
 *       corrections made in the portal. Tally does not write the interest on a
 *       receipt, so it is worked out by the Society's rule: interest first
 *       (the same working as epfIsTallyReceived_), then the regular EMI, the
 *       rest a part payment. Such rows carry worked = true.
 *   Portal months                 epfAuditRecords_ (AuditReview.js): the books,
 *       with later corrections of the head on the payment they belong to.
 *   Payments not yet in the books are shown as provisional (epfPvList_).
 * Share fee: ₹5 a share. It is pointed out as not paid only when the member's
 * fees of all these months do not cover it, so a fee paid on another day, or
 * one that Tally keeps inside the share account (₹105 a share), is not missed.
 * A member sees only the own payments; administrators and the Audit Cell all.
 * The present position (shares, loan, dues) stands beside the payments, and
 * every payment of the books shows how far it is accepted (owner, 27-12-2026).
 * Money of the books on no member yet stands apart, office sign-ins only.
 * Screen: MoneyMoveUI.html. Dry run: epfDryRunMoneyMove.
 */
const EPF_MV_HEADS_ = {
  sharecapital: 'share', sharecontribution: 'share', sharefeeincome: 'fee', sharefee: 'fee', sharefeereceivable: 'fee',
  interestincome: 'int', interestonloan: 'int', loansreceivable: 'loan', loanprincipal: 'loan', loansandadvances: 'loan',
  loanprocessingfeeincome: 'proc', loanprocessingfee: 'proc', membershipfeeincome: 'mem', membershipfee: 'mem'
};

function epfAdminMoneyMove(token) {
  try { return epfAuditRun_(token, 'ANY', function (admin) { return epfMvAnswer_('', admin); }); }
  catch (error) { return { success: false, message: error && error.message || 'The payments could not be read.' }; }
}

// Interest to today and EMIs due of one member, asked for when the member is opened.
function epfAdminMoneyMoveDues(token, memberId) {
  try { return epfAuditRun_(token, 'ANY', function () { return epfClientSafe_({ success: true, dues: epfMvDues_(memberId) }); }); }
  catch (error) { return { success: false, message: error && error.message || 'The loan could not be read.' }; }
}

function epfGetMyMoneyMove(token) {
  try { return epfMvAnswer_(epfRequireMember_(token).memberId); }
  catch (error) { return { success: false, message: error && error.message || 'Your payments could not be read.' }; }
}

function epfMvAnswer_(memberId, admin) {
  const out = { success: true, notes: [], failed: [], today: Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM') };
  const mine = function (id) { return !memberId || epfMemberIdMatches_(id, memberId); };
  let rows = [];
  const part = function (what, fn) {
    try { rows = rows.concat(fn()); }
    catch (error) { out.failed.push(what + ' could not be read' + (memberId ? '. Please try again later.' : ': ' + (error && error.message || error))); }
  };
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records, emiOf = Object.create(null);
  loans.forEach(function (l) {
    if (epfIsApartLoan_(l)) return;
    const k = epfRsMemberKey_(epfReadCell_(l, 'Member ID')), emi = Number(epfReadCell_(l, 'EMI Amount')) || 0;
    if (emi > 0 && (!emiOf[k] || epfLoanIsOpen_(l))) emiOf[k] = epfLoanEmiOf_(l);
  });
  part('The Tally receipts to 30-09-2026', function () { return epfPrWithBridgeMemo_(function () { return epfMvTally_(mine, emiOf); }); });
  part('The receipts from 01-10-2026', function () { return epfMvBooks_(mine, emiOf, memberId ? null : out, admin); });
  part('Payments waiting for the bank check', function () { return epfMvWaiting_(memberId, mine); });

  rows = epfMvOnce_(rows);
  epfMvFeeGaps_(rows);
  if (!memberId) epfMvCheck_(rows, admin, out);
  rows.sort(function (a, b) { return b.at - a.at; });
  const members = [], at = Object.create(null), known = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.filter(function (m) { return epfReadCell_(m, 'Member ID') && mine(epfReadCell_(m, 'Member ID')); });
  const now = epfMvNow_();
  // Every member is there, also the one who paid nothing, so that the position can be seen.
  known.forEach(function (m) {
    const id = String(epfReadCell_(m, 'Member ID')).trim(), k = epfRsMemberKey_(id);
    if (at[k] || epfIsNotSocietyMember_(m)) return;
    at[k] = { id: memberId || id, name: memberId ? '' : String(epfReadCell_(m, 'Full Name') || '').trim(), mobile: memberId ? '' : epfCbDigits_(epfReadCell_(m, 'Mobile Number')).slice(-10), now: now(id), rows: [] };
    members.push(at[k]);
  });
  rows.forEach(function (r) {
    const k = r.key;
    if (!at[k]) { at[k] = { id: memberId || r.memberId || EPF_MV_NONE_, name: r.memberId ? '' : 'Not yet put on a member', mobile: '', now: null, rows: [] }; members.push(at[k]); }
    delete r.key; delete r.memberId; delete r.at; delete r.ref; delete r.sent;
    at[k].rows.push(r);
  });
  // Shares counted twice, or an opening Tally does not have (ShareCheck.js): the
  // certain part is left out here at once, the rest is only pointed out.
  if (!memberId) (epfSafeCall_(function () { return epfScItems_(admin); }, null) || (out.failed.push('The check of the members’ shares could not be made, so the numbers of shares are shown as recorded.'), [])).forEach(function (x) {
    const m = at[epfRsMemberKey_(x.memberId)];
    if (!m || !m.now) return;
    const less = x.causes.reduce(function (s, c) { return s + (c.key && c.sure ? c.less : 0); }, 0);
    m.now.recorded = m.now.shares; m.now.shares -= less;
    m.now.check = x.causes.map(function (c) { return c.text; });
  });
  if (memberId && members[0]) members[0].dues = epfMvDues_(memberId);
  out.members = members.sort(function (a, b) { return a.name.localeCompare(b.name) || a.id.localeCompare(b.id); });
  return epfClientSafe_(out);
}

/* ---------------- The position now ---------------- */

const EPF_MV_NONE_ = 'NO-MEMBER', EPF_MV_UNLINKED_ = 'Not linked to the bank statement';

// Shares, loan as last recorded and share fee due, the figures Cash & Bank shows beside a bank line.
function epfMvNow_() {
  const book = epfCbBalanceBook_(null);
  return function (memberId) {
    return epfSafeCall_(function () {
      const b = book(memberId);
      return { shares: b.shares, feeDue: b.shareFeeDue, loans: b.loans.map(function (l) { return { account: l.account, type: l.type, principal: l.principal, asOf: l.asOf }; }) };
    }, null);
  };
}

function epfMvDues_(memberId) {
  return epfGetMemberLoans_(memberId).filter(epfLoanIsOpen_).map(function (loan) {
    const d = epfSafeCall_(function () { return epfLoanDueSnapshot_(memberId, loan); }, null);
    return d && { account: d.loanAccountId, type: d.loanType, principal: d.principal, interest: d.interest, emi: d.emi, bulk: !!d.bulkRepayment, overdue: d.scheduledEmiArrears, missed: d.missedEmiCount };
  }).filter(Boolean);
}

// One payment counts once. A message of the member that is still waiting is left
// out when the same money stands in the books already, recorded from the bank
// statement, or when the member sent the same bank reference twice.
function epfMvOnce_(rows) {
  const books = rows.filter(function (r) { return r.source === 'PORTAL'; }), seen = Object.create(null), used = [];
  const waiting = rows.filter(function (r) { return r.source === 'WAITING'; }).sort(function (a, b) { return a.at - b.at; });
  const gone = waiting.filter(function (w) {
    const ref = epfCbDigits_(w.ref), long = ref.length >= 8;
    const own = books.filter(function (b) { return b.key === w.key && used.indexOf(b) < 0 && Math.abs(b.received - w.sent) < 0.01; });
    const hit = own.find(function (b) { return long && epfCbDigits_(b.ref).indexOf(ref) >= 0; }) ||
      own.find(function (b) { return !/^PI-/.test(b.voucher) && Math.abs(b.at - w.at) <= 3 * 86400000 && !(ref.length === 12 && /\d{12}/.test(b.ref)); });
    if (hit) { used.push(hit); hit.notes.push('The payment the member sent as ' + w.voucher + ' is this same money, so it is counted once.'); return true; }
    if (long && seen[w.key + ref]) { seen[w.key + ref].notes.push('Sent a second time as ' + w.voucher + ' with the same bank reference, so it is counted once.'); return true; }
    if (long) seen[w.key + ref] = w;
    return false;
  });
  return rows.filter(function (r) { return gone.indexOf(r) < 0; });
}

// What the bank statement says against a payment of the books. It is pointed
// out on the payment; it is put right in Audit of Accounted Records.
function epfMvCheck_(rows, admin, out) {
  const to = epfSafeCall_(function () { return epfMvBankTo_(admin); }, 0) || 0;
  out.bankTo = to ? epfRsDay_(to) : '';
  const notes = epfSafeCall_(function () { return epfBlNotes_(epfBlRead_(admin)); }, null) || Object.create(null);
  rows.forEach(function (r) {
    if (r.source !== 'PORTAL') return;
    const n = notes[r.voucher];
    if (n && n.line) r.check = n.text.charAt(0).toUpperCase() + n.text.slice(1) + '.';
    else if (r.bank === EPF_MV_UNLINKED_ && to && r.at <= to.getTime()) r.check = 'The bank statement of this date is uploaded, but this payment is on no line of it.';
  });
}

// The last day of the uploaded PNB statement.
function epfMvBankTo_(admin) {
  const last = epfCbStatementRows_(epfFinanceBankQueueTables_(admin.userId, false)).reduce(function (a, x) { return x.date > a ? x.date : a; }, 0);
  return last || 0;
}

function epfMvRow_(memberId, date, voucher, source) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  return { key: epfRsMemberKey_(memberId), memberId: memberId, at: date.getTime(), month: Utilities.formatDate(date, tz, 'yyyy-MM'), date: Utilities.formatDate(date, tz, 'dd-MM-yyyy'),
    voucher: voucher, source: source, a: {}, total: 0, gap: 0, notes: [] };
}
function epfMvAdd_(row, kind, amount) { const v = epfCbRound_((row.a[kind] || 0) + amount); if (Math.abs(v) > 0.004) row.a[kind] = v; else delete row.a[kind]; }

// A loan payment without EMI months on record: interest is known, the rest is
// the regular EMI (which includes the interest) and what is above it a part payment.
function epfMvLoan_(row, amount, interest, emi) {
  if (!(amount > 0.004)) return;
  interest = Math.min(amount, Math.max(0, interest));
  if (interest) epfMvAdd_(row, 'int', interest);
  const rest = amount - interest;
  if (!(emi > 0)) { epfMvAdd_(row, 'emi', rest); row.notes.push('The monthly EMI is not on record, so the loan amount is shown under Regular EMI.'); return; }
  if (amount + 0.5 < emi) { epfMvAdd_(row, 'part', rest); return; }
  const regular = Math.max(0, Math.min(rest, emi - interest));
  epfMvAdd_(row, 'emi', regular); epfMvAdd_(row, 'part', rest - regular);
}

/* ---------------- Tally months, 01-04-2026 to 30-09-2026 ---------------- */

function epfMvTally_(mine, emiOf) {
  const receipts = epfRsReceipts_(), near = function (n, of) { return Math.abs(n / of - Math.round(n / of)) < 1e-6; };
  // Interest charged and not yet paid when each receipt came.
  const due = Object.create(null), interest = Object.create(null);
  epfIsTallyLoanLines_().sort(function (a, b) { return a.date - b.date || (b.interest ? 1 : 0) - (a.interest ? 1 : 0); }).forEach(function (x) {
    const k = epfRsMemberKey_(x.memberId);
    if (x.interest) { due[k] = (due[k] || 0) + x.amount; return; }
    if (x.amount >= 0 || !/receipt/i.test(x.type)) return;
    const paid = Math.min(-x.amount, Math.max(0, due[k] || 0)), key = [x.type, epfRsDay_(x.date, 'yyyy-MM-dd'), x.voucher].join('|') + '|' + k;
    due[k] = (due[k] || 0) - paid; interest[key] = (interest[key] || 0) + paid;
  });
  // The amount a member paid again and again is the regular EMI of those months.
  const seen = Object.create(null), usual = Object.create(null);
  receipts.forEach(function (x) {
    if (!(x.now.loan > 0)) return;
    const k = epfRsMemberKey_(x.memberId), s = seen[k] = seen[k] || {};
    s[x.now.loan] = (s[x.now.loan] || 0) + 1;
    if (s[x.now.loan] > 1 && s[x.now.loan] > (usual[k] ? usual[k].times : 0)) usual[k] = { amount: x.now.loan, times: s[x.now.loan] };
  });
  const fees = epfMvTallyFees_(), perBill = Object.create(null), taken = Object.create(null);
  receipts.forEach(function (x) { perBill[x.base] = (perBill[x.base] || 0) + 1; });
  const out = receipts.filter(function (x) { return mine(x.memberId); }).map(function (x) {
    const k = epfRsMemberKey_(x.memberId), row = epfMvRow_(x.memberId, x.date, x.voucher, 'TALLY'), s = x.now.share, f = fees[x.base];
    if (s > 0) {
      // ₹105 a share, no fee of its own: Tally keeps the fee inside the share account.
      if (!x.now.fee && near(s, 105)) {
        epfMvAdd_(row, 'share', s * 100 / 105); epfMvAdd_(row, 'fee', s * 5 / 105);
        row.notes.push('Tally keeps the share fee inside the share account.');
      } else {
        epfMvAdd_(row, 'share', s);
        if (!near(s, 100)) { row.noGap = true; row.notes.push('The share amount in Tally is not ₹100 for each share, so the share fee cannot be checked.'); }
      }
    }
    if (x.now.fee > 0) epfMvAdd_(row, 'fee', x.now.fee);
    if (f && f.share > 0 && perBill[x.base] > 1) { row.noGap = true; row.notes.push('This Tally receipt has several members with one share fee together.'); }
    if (f && perBill[x.base] === 1) { ['proc', 'mem'].forEach(function (n) { if (f[n] > 0) epfMvAdd_(row, n, f[n]); }); }
    if (x.now.loan > 0) { epfMvLoan_(row, x.now.loan, interest[x.key] || 0, usual[k] ? usual[k].amount : emiOf[k] ? emiOf[k](row.month) : 0); row.worked = true; }
    if (f && f.festival[k]) { epfMvAdd_(row, 'other', f.festival[k]); row.notes.push('Other: Festival advance paid back.'); taken[x.base + '|' + k] = true; }
    return row;
  });
  Object.keys(fees).forEach(function (base) {
    const f = fees[base];
    Object.keys(f.festival).forEach(function (k) {
      if (taken[base + '|' + k] || !(f.festival[k] > 0) || !mine(f.owner[k])) return;
      const row = epfMvRow_(f.owner[k], f.date, f.voucher, 'TALLY');
      epfMvAdd_(row, 'other', f.festival[k]); row.notes.push('Other: Festival advance paid back.');
      out.push(row);
    });
  });
  return out;
}

// What a Tally receipt has beside shares and loan: processing fee, membership
// (entry) fee, share fee and festival advance, by receipt.
function epfMvTallyFees_() {
  const out = Object.create(null);
  epfTallyBridgeRows_('Portal Voucher Import').records.forEach(function (r) {
    const type = String(r['Voucher Type'] || '').trim(), date = epfPortfolioDate_(r['Date']), ledger = String(r['Ledger Name'] || ''), id = String(r['Member ID'] || '').trim();
    if (!/receipt/i.test(type) || !date || date < EPF_PORTFOLIO_TALLY_START_ || date > EPF_PORTFOLIO_CUTOVER_) return;
    const kind = /festival/i.test(ledger) ? (id ? 'festival' : '') : id ? '' : /process/i.test(ledger) ? 'proc' : /entry\s*fee|member\w*\s*fee|admission\s*fee/i.test(ledger) ? 'mem' : /share\s*fee/i.test(ledger) ? 'share' : '';
    if (!kind) return;
    const number = String(r['Invoice Number'] || r['Voucher Number'] || '').trim(), base = [type, epfRsDay_(date, 'yyyy-MM-dd'), number].join('|');
    const amount = Math.abs(epfPortfolioNumber_(r['Ledger Amt'] || r['Amount'])) * (/^d/i.test(String(r['DrCr'] || r['Dr/Cr'] || '').trim()) ? -1 : 1);
    const b = out[base] = out[base] || { date: date, voucher: (type + ' ' + number).trim(), proc: 0, mem: 0, share: 0, festival: Object.create(null), owner: Object.create(null) };
    if (kind === 'festival') { const k = epfRsMemberKey_(id); b.festival[k] = epfCbRound_((b.festival[k] || 0) + amount); b.owner[k] = id; }
    else b[kind] = epfCbRound_(b[kind] + amount);
  });
  return out;
}

/* ---------------- Portal months, from 01-10-2026 ---------------- */

function epfMvBooks_(mine, emiOf, out, admin) {
  const records = epfAuditRecords_(admin || null, !admin), entries = epfCbJournalEntries_(), byId = Object.create(null), moved = Object.create(null), loanRows = epfAnIndex_(), flags = epfSafeCall_(function () { return epfFlagIndex_(); }, null);
  entries.forEach(function (e) { byId[e.id] = e; if (e.sourceType === 'PENALTY_TO_LOAN') { const p = String(e.sourceId).replace(/-PM\d*$/, ''); (moved[p] = moved[p] || []).push(e); } });
  // A head corrected later stands in an entry of its own; it belongs to the payment.
  [EPF_LS_SHEET_, EPF_SL_SHEET_, EPF_HM_SHEET_].forEach(function (name) {
    if (!epfFindSheet_(name)) return;
    epfReadTable_(name, false).records.forEach(function (r) {
      const e = byId[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()], p = String(epfReadCell_(r, 'Payment Journal ID') || '').trim();
      if (e && p) (moved[p] = moved[p] || []).push(e);
    });
  });
  let nameless = 0;
  const lines = records.some(function (g) { return g.bankLines; }); // false: the statements could not be read
  const rows = [];
  records.forEach(function (g) {
    const none = !g.memberId;
    if (none && g.heads.some(function (h) { return epfNormalize_(h.account) === 'sharefeeincome'; })) nameless++;
    // Without a member only what a member may have paid: not bank interest, deposits or other income.
    if (none ? !out || !g.heads.some(function (h) { const n = epfNormalize_(h.account); return EPF_MV_HEADS_[n] || n === 'suspenseaccount'; }) : !mine(g.memberId)) return;
    const row = epfMvRow_(g.memberId, g.date, g.key, 'PORTAL'), heads = g.heads.map(function (h) { return { account: h.account, amount: h.amount }; }), k = row.key;
    g.journalIds.forEach(function (id) { (moved[id] || []).forEach(function (e) {
      if (e.memberId && !epfMemberIdMatches_(e.memberId, g.memberId)) return;
      e.heads.forEach(function (h) { heads.push({ account: h.account, amount: h.side === 'Cr' ? h.amount : -h.amount }); });
    }); });
    if (none) { row.noGap = true; const said = ((g.bankLines || [])[0] || {}).narration; if (said) row.notes.push('Bank statement: ' + said); }
    let loan = 0, interest = 0, used = 0;
    const other = Object.create(null);
    heads.forEach(function (h) {
      const kind = EPF_MV_HEADS_[epfNormalize_(h.account)];
      if (kind === 'loan') loan += h.amount; else if (kind === 'int') interest += h.amount;
      else if (kind) epfMvAdd_(row, kind, h.amount);
      else other[h.account] = epfCbRound_((other[h.account] || 0) + h.amount);
    });
    Object.keys(other).forEach(function (account) {
      const v = other[account], kept = account.match(/^Member Payment Credits - (.+)$/);
      if (v < -0.004 && kept) { used += -v; return; }
      if (Math.abs(v) < 0.005) return;
      epfMvAdd_(row, 'other', v);
      row.notes.push('Other: ' + (kept ? 'part payment kept for ' + kept[1].toLowerCase() + ' until the rest is paid' : account.replace(/ Income$/, '')) + '.');
    });
    loan = epfCbRound_(loan); interest = epfCbRound_(interest);
    if (loan + interest > 0.004) {
      const tx = epfAnRow_(g, loanRows), type = tx ? epfNormalize_(epfReadCell_(tx, 'Transaction Type')) : '';
      if (!tx) epfMvLoan_(row, loan + interest, interest, emiOf[k] ? emiOf[k](row.month) : 0);
      else {
        if (interest) epfMvAdd_(row, 'int', interest);
        const months = epfAnMonths_(tx, emiOf[k] || function () { return 0; }), covered = Object.keys(months).reduce(function (s, m) { return s + (Number(months[m]) || 0); }, 0);
        const regular = /emi/.test(type) && !covered ? loan : Math.max(0, Math.min(loan, covered - (interest - epfIsTx_(tx).legacy))); // EMI months never hold legacy interest
        epfMvAdd_(row, 'emi', regular); epfMvAdd_(row, 'part', loan - regular);
        if (/foreclosure/.test(type)) row.notes.push('This payment closed the loan; the balance paid is shown under Part payment.');
      }
    }
    if (used) row.notes.push('₹' + epfCbRound_(used).toLocaleString('en-IN') + ' of it came from the part payment kept earlier.');
    row.received = g.amount; row.ref = [g.reference].concat((g.bankLines || []).map(function (b) { return b.reference + ' ' + b.narration; })).join(' ');
    // What stands in the books was accepted by the office, also before the flags began (23-12-2026).
    row.flag = flags ? epfSafeCall_(function () { return epfAuditFlagOf_(flags, g) || flags.audit.state(g.key) || 'ADMIN1'; }, '') || '' : '';
    row.bank = g.mode === 'Cash' ? 'Paid in cash' : g.bankLines ? 'Found in the bank statement' : lines ? EPF_MV_UNLINKED_ : 'Paid by bank';
    rows.push(row);
  });
  if (out && nameless) out.notes.push(nameless + ' share fee receipt' + (nameless > 1 ? 's are' : ' is') + ' recorded without a member. Name the member in Audit of Accounted Records; until then the fee may show as not paid.');
  return rows;
}

// Sent by the member and not yet in the books. The interest is not known before
// the payment is recorded, so a loan payment stands in one amount.
function epfMvWaiting_(memberId, mine) {
  return epfPvList_(memberId || '').items.filter(function (x) { return x.at && mine(x.memberId || memberId); }).map(function (x) {
    const row = epfMvRow_(x.memberId || memberId, x.at, x.pi, 'WAITING');
    row.noGap = true; row.flag = 'PROVISIONAL'; row.ref = x.reference || ''; row.sent = x.amount; row.notes.push(x.text + '.');
    let left = x.amount;
    x.parts.forEach(function (p) {
      const add = function (kind, v) { v = Math.min(left, v); if (v > 0.004) { epfMvAdd_(row, kind, v); left = epfCbRound_(left - v); } };
      if (p.kind === 'SHARES') { const value = p.shares ? Math.min(p.amount, p.shares * 100) : p.amount; add('share', value); add('fee', p.amount - value); }
      else if (p.kind === 'SHAREFEE') add('fee', p.amount);
      else if (p.kind === 'FEE') add('proc', p.amount);
      else if (p.kind === 'LOAN') { add(p.months.length ? 'emi' : 'part', p.amount); row.notes.push('The interest in it is worked out when it is recorded.'); }
    });
    if (left > 0.004) epfMvAdd_(row, 'other', left);
    return row;
  });
}

/* ---------------- Shares paid without the share fee ---------------- */

function epfMvFeeGaps_(rows) {
  const spare = Object.create(null);
  rows.forEach(function (r) {
    r.total = epfCbRound_(Object.keys(r.a).reduce(function (s, k) { return s + r.a[k]; }, 0));
    if (r.source === 'WAITING') return;
    const more = epfCbRound_((r.a.fee || 0) - (r.noGap ? 0 : Math.max(0, r.a.share || 0) * EPF_SHARE_FEE_PER_SHARE_ / 100));
    if (more >= 0) spare[r.key] = epfCbRound_((spare[r.key] || 0) + more); else r.gap = -more;
  });
  rows.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (r) {
    if (r.gap > 0) {
      const paid = Math.min(r.gap, spare[r.key] || 0);
      if (paid > 0) { spare[r.key] = epfCbRound_(spare[r.key] - paid); r.gap = epfCbRound_(r.gap - paid); r.notes.push('Share fee ₹' + paid.toLocaleString('en-IN') + ' was paid on another day.'); }
    }
    delete r.noGap;
  });
}
