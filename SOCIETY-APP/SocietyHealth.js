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
 *             with the list of every entry, month by month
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

function epfShBalances_() {
  const tally = epfCbTallyClosing_();
  // Without the Tally closing the balance would look right and be wrong.
  if (tally.error) throw new Error('The Tally balances at 30-09-2026 could not be read: ' + tally.error);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const accounts = {}, bank = epfShStatement_();
  let onDay = tally.PNB;
  EPF_CB_ACCOUNTS_.forEach(function (a) { accounts[a.key] = { name: a.name, opening: tally[a.key], received: 0, paid: 0, closing: tally[a.key], last: null }; });
  epfCbJournalEntries_().forEach(function (e) {
    if (e.date < EPF_CB_BOOK_START_ || e.date > today) return;
    if (bank.day && e.date <= bank.day) onDay += epfCbRound_(e.move.PNB);
    Object.keys(accounts).forEach(function (k) {
      const m = epfCbRound_(e.move[k]), a = accounts[k];
      if (!m) return;
      if (m > 0) a.received += m; else a.paid -= m;
      if (!a.last || e.date > a.last) a.last = e.date;
    });
  });
  Object.keys(accounts).forEach(function (k) {
    const a = accounts[k];
    a.received = epfCbRound_(a.received); a.paid = epfCbRound_(a.paid);
    a.closing = epfCbRound_(a.opening + a.received - a.paid);
    a.last = a.last ? Utilities.formatDate(a.last, tz, 'dd-MM-yyyy') : '';
  });
  if (bank.day) {
    bank.date = Utilities.formatDate(bank.day, tz, 'dd-MM-yyyy'); delete bank.day;
    bank.books = epfCbRound_(onDay); bank.difference = epfCbRound_(bank.balance - bank.books);
  }
  return { accounts: accounts, statement: bank, bankTotal: epfCbRound_(accounts.PNB.closing + accounts.KCC.closing) };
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
  const s = epfIsBuild_(EPF_IS_TALLY_START_, '', { name: '' }), t = s.totals, r2 = epfCbRound_;
  return { from: s.from, to: s.to, tallyEarned: t.tally, tallyReceived: t.tallyReceived, inLoans: r2(t.tally - t.tallyReceived),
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
  const raw = [], reg = epfAllMemberAccounts_('', raw), entries = epfRsFoldShares_(raw), r2 = epfCbRound_, tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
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
  // total = the share accounts, as in Member Portfolio; value = without what is not share value.
  return { opening: opening, total: total, other: r2(other), value: r2(total - other), growth: r2(total - other - opening), toCheck: toCheck, months: months, entries: withEntries ? list : undefined,
    holders: reg.rows.filter(function (r) { return r.share > 0.5; }).length };
}
