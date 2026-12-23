/*
 * Society health card on Administrator Home (owner, 23-12-2026): bank balance,
 * cash balance, interest received against interest earned, and share
 * contributions growing.
 *
 * Read only: nothing is posted or written. No figure has a rule of its own;
 * each comes from the routine behind the full page, so the two agree:
 *   BALANCES  Cash & Bank → Balances (Tally closing 30-09-2026 + Journal)
 *   INTEREST  Interest on Loans → Interest earned, 01-10-2026 to today
 *   SHARES    Member Portfolio → all-member register, share total
 * The screen asks for the three parts separately, so the quick ones show first
 * and one that cannot be read does not hide the others.
 * Screen: SocietyHealthUI.html (administrators only; not the Audit Cell).
 */
function epfAdminSocietyHealth(token, part) {
  const parts = { BALANCES: epfShBalances_, INTEREST: epfShInterest_, SHARES: epfShShares_ };
  const key = String(part || '').trim().toUpperCase();
  try {
    epfRequireAdmin_(token);
    if (!parts[key]) throw new Error('Unknown part of the health card.');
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
  const accounts = {};
  EPF_CB_ACCOUNTS_.forEach(function (a) { accounts[a.key] = { name: a.name, opening: tally[a.key], received: 0, paid: 0, closing: tally[a.key], last: null }; });
  epfCbJournalEntries_().forEach(function (e) {
    if (e.date < EPF_CB_BOOK_START_ || e.date > today) return;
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
  return { accounts: accounts, bankTotal: epfCbRound_(accounts.PNB.closing + accounts.KCC.closing) };
}

function epfShInterest_() {
  const s = epfIsBuild_('', '', { name: '' }), t = s.totals;
  return { from: s.from, to: s.to, dueStart: t.dueStart, earned: t.earned, received: t.received, dueEnd: t.dueEnd,
    toCheck: s.flagged, incomplete: s.rows.filter(function (r) { return r.unknown; }).length };
}

function epfShShares_() {
  const reg = epfAllMemberAccounts_(''), moves = reg.shareMonths || {}, r2 = epfCbRound_;
  const net = Object.keys(moves).filter(function (k) { return k >= '2026-04'; }).reduce(function (s, k) { return s + moves[k].added - moves[k].withdrawn; }, 0);
  const opening = r2(reg.totals.share - net);
  const now = new Date(), months = [], names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let total = opening;
  for (let d = new Date(EPF_PORTFOLIO_TALLY_START_.getFullYear(), EPF_PORTFOLIO_TALLY_START_.getMonth(), 1); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const m = moves[d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2)] || { added: 0, withdrawn: 0 };
    total = r2(total + m.added - m.withdrawn);
    months.push({ month: names[d.getMonth()] + ' ' + d.getFullYear(), added: r2(m.added), withdrawn: r2(m.withdrawn), total: total });
  }
  return { opening: opening, total: r2(reg.totals.share), growth: r2(reg.totals.share - opening), months: months,
    holders: reg.rows.filter(function (r) { return r.share > 0.5; }).length };
}
