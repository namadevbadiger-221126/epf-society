/*
 * Society Wealth Card on Administrator Home (owner, 23-12-2026): bank balance,
 * cash balance, interest received against interest earned, and share
 * contributions growing.
 *
 * Read only: nothing is posted or written. No figure has a rule of its own;
 * each comes from the routine behind the full page, so the two agree:
 *   BALANCES  Cash & Bank → Balances (Tally closing 30-09-2026 + Journal); for
 *             PNB also the balance on the uploaded statement, the books on that
 *             same day and the difference (owner, 26-12-2026)
 *   INTEREST  Interest on Loans → Interest earned, 01-04-2026 to today
 *   SHARES    Member Portfolio → all-member register, share total; money in the
 *             share accounts that is not ₹100 a share is shown on its own line,
 *             with the list of every entry, month by month; loans (festival
 *             loans too) are the loan total of the same register
 * Each part also gives the figures at every month end from 01-04-2026, for the
 * lines on the card (owner, 27-12-2026); the last point is today and is the
 * same as the figure on the tile.
 * The screen asks for the three parts separately, so the quick ones show first
 * and one that cannot be read does not hide the others.
 * Screen: SocietyHealthUI.html (administrators only; not the Audit Cell).
 */
function epfAdminSocietyHealth(token, part) {
  const parts = { BALANCES: epfShBalances_, INTEREST: epfShInterest_, SHARES: epfShShares_, SHARE_ENTRIES: function () { return epfShShares_(true); } };
  const key = String(part || '').trim().toUpperCase();
  try {
    epfRequireAdmin_(token);
    if (!parts[key]) throw new Error('Unknown part of the Society Wealth Card.');
    const out = epfPrWithBridgeMemo_(parts[key]);
    out.success = true; out.part = key;
    out.at = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy HH:mm');
    return out;
  } catch (error) {
    return { success: false, part: key, message: String(error && error.message || error) };
  }
}

// 31-03-2026, then every month end up to today: { key, label, day }.
function epfShMonthEnds_() {
  const today = new Date(), names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], out = [];
  today.setHours(0, 0, 0, 0);
  for (let y = 2026, m = 2; ; m++) {
    const end = new Date(y, m + 1, 0), day = end < today ? end : today;
    out.push({ key: day.getFullYear() + '-' + ('0' + (day.getMonth() + 1)).slice(-2), label: ('0' + day.getDate()).slice(-2) + ' ' + names[day.getMonth()] + ' ' + day.getFullYear(), day: day });
    if (end >= today) return out;
  }
}

function epfShBalances_() {
  const tally = epfCbTallyClosing_();
  // Without the Tally closing the balance would look right and be wrong.
  if (tally.error) throw new Error('The Tally balances at 30-09-2026 could not be read: ' + tally.error);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const accounts = {}, bank = epfShStatement_();
  let onDay = tally.PNB;
  // Month ends: Tally up to 30-09-2026, then the portal's entries on top of it.
  const ends = epfShMonthEnds_(), months = ends.map(function (e) {
    const at = e.day < EPF_CB_BOOK_START_ ? epfCbTallyClosing_(e.day) : tally;
    return { key: e.key, label: e.label, PNB: at.PNB, KCC: at.KCC, CASH: at.CASH };
  });
  EPF_CB_ACCOUNTS_.forEach(function (a) { accounts[a.key] = { name: a.name, opening: tally[a.key], received: 0, paid: 0, closing: tally[a.key], last: null }; });
  epfCbJournalEntries_().forEach(function (e) {
    if (e.date < EPF_CB_BOOK_START_ || e.date > today) return;
    if (bank.day && e.date <= bank.day) onDay += epfCbRound_(e.move.PNB);
    Object.keys(accounts).forEach(function (k) {
      const m = epfCbRound_(e.move[k]), a = accounts[k];
      if (!m) return;
      if (m > 0) a.received += m; else a.paid -= m;
      if (!a.last || e.date > a.last) a.last = e.date;
      ends.forEach(function (x, i) { if (e.date <= x.day) months[i][k] += m; });
    });
  });
  Object.keys(accounts).forEach(function (k) {
    const a = accounts[k];
    a.received = epfCbRound_(a.received); a.paid = epfCbRound_(a.paid);
    a.closing = epfCbRound_(a.opening + a.received - a.paid);
    a.last = a.last ? Utilities.formatDate(a.last, tz, 'dd-MM-yyyy') : '';
  });
  months.forEach(function (m) { Object.keys(accounts).forEach(function (k) { m[k] = epfCbRound_(m[k]); }); });
  if (bank.day) {
    bank.date = Utilities.formatDate(bank.day, tz, 'dd-MM-yyyy'); delete bank.day;
    bank.books = epfCbRound_(onDay); bank.difference = epfCbRound_(bank.balance - bank.books);
  }
  return { accounts: accounts, months: months, statement: bank, bankTotal: epfCbRound_(accounts.PNB.closing + accounts.KCC.closing) };
}

// PNB as on the last line of the uploaded statement: the same line and the same
// day as "statement against book" in Cash & Bank → Balances. Without a readable
// statement the card still shows the books and says why.
function epfShStatement_() {
  try {
    const tables = epfFinanceBankQueueTables_('', false), today = new Date();
    const lines = epfCbBankOrder_(epfCbStatementRows_(tables)).filter(function (s) { return s.date <= today; });
    const last = lines.filter(function (s) { return s.balance != null && isFinite(s.balance); }).pop();
    if (!last) return { none: true, open: lines.length };
    return { day: last.date, balance: epfCbRound_(last.balance), uploadedTo: epfPnbStatementMonths_(tables).coveredTo || '',
      open: lines.filter(function (s) { return s.status === 'PENDING'; }).length };
  } catch (error) {
    return { problem: String(error && error.message || error) };
  }
}

// From 01-04-2026. April to September is Tally's own interest (Interest on
// Advance vouchers); dueStart is the legacy interest after Tally's last entry,
// up to 30-09-2026; from 01-10-2026 the portal's figures. The three follow each
// other, as in the member's interest statement, so no day is counted twice.
function epfShInterest_() {
  // due: interest due on the loans at each earlier month end from 01-10-2026.
  const ends = epfShMonthEnds_(), due = Object.create(null), failed = Object.create(null);
  const s = epfIsBuild_(EPF_IS_TALLY_START_, '', { name: '', eachLoan: function (memberId, loan, mine, loans) {
    ends.slice(0, -1).forEach(function (e) {
      if (e.day < EPF_CB_BOOK_START_) return;
      try { due[e.key] = (due[e.key] || 0) + epfIsDueAt_(memberId, loan, e.day, mine, loans).interest; } catch (error) { failed[e.key] = true; }
    });
  } }), t = s.totals, r2 = epfCbRound_;
  const earned = epfIsTallyInterest_(EPF_IS_TALLY_START_, EPF_IS_TALLY_END_), paid = [];
  epfIsTallyReceived_(EPF_IS_TALLY_START_, EPF_IS_TALLY_END_, function (date, amount) { paid.push({ date: date, amount: amount }); });
  s.rows.forEach(function (r) { r.receipts.forEach(function (x) { paid.push({ date: epfCbDate_(x.date), amount: x.amount, portal: true }); }); });
  const sum = function (list, day) { return list.reduce(function (n, x) { return x.date <= day ? n + x.amount : n; }, 0); };
  // Receivable = all interest earned from 01-04-2026 to that day, received or not.
  const months = ends.map(function (e, i) {
    const portal = e.day >= EPF_CB_BOOK_START_, last = i === ends.length - 1, tally = sum(earned, e.day);
    const received = sum(paid, e.day), here = sum(paid.filter(function (x) { return x.portal; }), e.day);
    return { key: e.key, label: e.label, received: r2(received),
      earned: r2(portal ? tally + (last ? t.dueEnd : due[e.key] || 0) + here : e.day < EPF_IS_TALLY_END_ ? tally : tally + t.dueStart) };
  }).filter(function (m) { return !failed[m.key]; });
  return { months: months, from: s.from, to: s.to, tallyEarned: t.tally, tallyReceived: t.tallyReceived, inLoans: r2(t.tally - t.tallyReceived),
    dueStart: t.dueStart, portalEarned: t.earned, portalReceived: t.received,
    earned: r2(t.tally + t.dueStart + t.earned), received: r2(t.tallyReceived + t.received), dueEnd: t.dueEnd,
    toCheck: s.flagged, incomplete: s.rows.filter(function (r) { return r.unknown; }).length };
}

// The part of one share entry that is not share value (₹100 a share), with the
// likely reason. Shares are bought in groups of five: ₹500, and ₹25 share fee.
function epfShNotShare_(e) {
  const a = epfCbRound_(Math.abs(e.amount)), sign = e.amount < 0 ? -1 : 1, near = function (n, of) { return Math.abs(n / of - Math.round(n / of)) < 1e-6; };
  if (e.shares > 0) {
    const more = epfCbRound_(a - e.shares * 100);
    return Math.abs(more) < 0.005 ? null : { amount: sign * more, why: 'The amount is not ₹100 for each of its ' + e.shares + ' shares' };
  }
  if (near(a, 100)) return !e.feeApart && near(a, 10500) ? { amount: 0, why: 'May contain the share fee (₹' + epfCbRound_(a / 21) + '): no share fee in this voucher' } : null;
  if (near(a, 105) && !e.feeApart) return { amount: sign * epfCbRound_(a / 21), why: 'Share fee entered together with ' + Math.round(a / 105) + ' shares' };
  const part = epfCbRound_(a % 500);
  return { amount: sign * part, why: near(part, 25) ? 'Not whole shares: looks like share fee (₹5 a share)' : 'Not whole shares of ₹100' };
}

// withEntries: every share entry too, for the "Check the months" list.
function epfShShares_(withEntries) {
  const raw = [], lent = [], reg = epfAllMemberAccounts_('', raw, lent), entries = epfRsFoldShares_(raw), r2 = epfCbRound_, tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const moves = Object.create(null), list = [], total = r2(reg.totals.share);
  let net = 0, other = 0, toCheck = 0;
  entries.sort(function (a, b) { return a.date - b.date; }).forEach(function (e) {
    net += e.amount;
    const k = Utilities.formatDate(e.date, tz, 'yyyy-MM'), m = moves[k] = moves[k] || { added: 0, withdrawn: 0, other: 0 }, x = epfShNotShare_(e), value = r2(e.amount - (x ? x.amount : 0));
    if (value > 0) m.added += value; else m.withdrawn -= value;
    if (x) { m.other += x.amount; other += x.amount; toCheck++; }
    list.push({ month: k, date: Utilities.formatDate(e.date, tz, 'dd-MM-yyyy'), id: e.id, name: e.name, particulars: e.particulars, voucher: e.voucher, source: e.source, amount: r2(e.amount), other: x ? r2(x.amount) : 0, why: x ? x.why : '' });
  });
  const opening = r2(total - net), now = new Date(), months = [], names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let running = opening;
  for (let d = new Date(EPF_PORTFOLIO_TALLY_START_.getFullYear(), EPF_PORTFOLIO_TALLY_START_.getMonth(), 1); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const key = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2), m = moves[key] || { added: 0, withdrawn: 0, other: 0 };
    running = r2(running + m.added - m.withdrawn);
    months.push({ key: key, month: names[d.getMonth()] + ' ' + d.getFullYear(), added: r2(m.added), withdrawn: r2(m.withdrawn), other: r2(m.other), total: running });
  }
  // Loans at each month end, worked back from the total of today.
  const loans = r2(reg.totals.loan + reg.totals.festival), lines = epfShMonthEnds_().map(function (e) {
    const m = months.find(function (x) { return x.key === e.key; });
    return { key: e.key, label: e.label, shares: m ? m.total : opening, loans: r2(loans - lent.reduce(function (n, x) { return x.date > e.day ? n + x.amount : n; }, 0)) };
  });
  // total = the share accounts, as in Member Portfolio; value = without what is not share value.
  return { opening: opening, lines: lines, loans: loans, festival: r2(reg.totals.festival), borrowers: reg.totals.withLoan, total: total, other: r2(other), value: r2(total - other), growth: r2(total - other - opening), toCheck: toCheck, months: months, entries: withEntries ? list : undefined,
    holders: reg.rows.filter(function (r) { return r.share > 0.5; }).length };
}
