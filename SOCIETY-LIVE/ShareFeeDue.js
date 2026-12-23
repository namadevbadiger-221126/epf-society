/**
 * Share fee owed by a member (owner, 20-12-2026: a member paid the share
 * contribution but not the share fee; keep a share fee due account and, when
 * the fee comes in, account it as share fee received).
 *
 * Accounting (Tally style, ledger "Share Fees Receivable" under Sundry
 * Debtors):
 *   shares allotted without the fee:  Dr Share Fee Receivable  Cr Share Fee Income
 *   fee received later:               Dr Bank / Cash           Cr Share Fee Receivable
 * The member's due is the Journal balance of Share Fee Receivable for that
 * Member ID (reversed entries are left out).
 */
const EPF_SHARE_FEE_DUE_ACCOUNT_ = 'Share Fee Receivable';
const EPF_SHARE_FEE_PER_SHARE_ = 5;

// Member ID (upper case) -> { due, entries: [{id, date, amount, side, sourceType, sourceId}] }
function epfShareFeeDues_(entries) {
  const list = entries || epfCbJournalEntries_();
  const out = Object.create(null);
  const want = epfNormalize_(EPF_SHARE_FEE_DUE_ACCOUNT_);
  list.forEach(function (e) {
    (e.heads || []).forEach(function (h) {
      if (epfNormalize_(h.account) !== want) return;
      const key = String(e.memberId || '').trim().toUpperCase();
      if (!key) return;
      const m = out[key] = out[key] || { memberId: String(e.memberId).trim(), due: 0, entries: [] };
      const amt = Number(h.amount) || 0;
      m.due = Math.round((m.due + (h.side === 'Dr' ? amt : -amt)) * 100) / 100;
      m.entries.push({ id: e.id, date: e.date, amount: amt, side: h.side, sourceType: e.sourceType, sourceId: e.sourceId, description: e.description });
    });
  });
  return out;
}

function epfShareFeeDueOf_(memberId, entries) {
  const m = epfShareFeeDues_(entries)[String(memberId || '').trim().toUpperCase()];
  return m ? Math.max(0, m.due) : 0;
}

// Shares recorded in the portal's books whose share fee is neither received nor
// noted as due: these members cannot see the fee in their dues. Worked out from
// the Journal (₹5 for every ₹100 of Share Capital); nothing is changed.
function epfShareFeeNotNoted_(entries) {
  const out = Object.create(null), capital = epfNormalize_('Share Capital'), income = epfNormalize_('Share Fee Income');
  entries.forEach(function (e) {
    const key = String(e.memberId || '').trim().toUpperCase();
    if (!key) return;
    (e.heads || []).forEach(function (h) {
      const account = epfNormalize_(h.account), amount = (Number(h.amount) || 0) * (h.side === 'Cr' ? 1 : -1);
      if (account !== capital && account !== income) return;
      const m = out[key] = out[key] || { memberId: String(e.memberId).trim(), capital: 0, fee: 0, date: null };
      if (account === income) m.fee += amount;
      else { m.capital += amount; if (amount > 0 && e.date && (!m.date || e.date > m.date)) m.date = e.date; }
    });
  });
  return Object.keys(out).map(function (k) {
    const m = out[k], missing = Math.round((m.capital * EPF_SHARE_FEE_PER_SHARE_ / 100 - m.fee) * 100) / 100;
    return { memberId: m.memberId, date: m.date, missing: missing, shares: Math.floor(missing / EPF_SHARE_FEE_PER_SHARE_ + 1e-6) };
  }).filter(function (m) { return m.shares > 0 && m.date; });
}

// Administrator list: every member with a share fee still due, and the history.
function epfAdminShareFeeDues(token) {
  epfRequireAdmin_(token);
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const entries = epfCbJournalEntries_(), dues = epfShareFeeDues_(entries);
  const names = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim().toUpperCase();
    if (id) names[id] = String(epfReadCell_(row, 'Full Name') || '').trim();
  });
  const rows = Object.keys(dues).map(function (k) {
    const m = dues[k];
    return { memberId: m.memberId, name: names[k] || '', due: m.due,
      entries: m.entries.map(function (x) { return { id: x.id, date: x.date ? Utilities.formatDate(x.date, tz, 'dd-MM-yyyy') : '', amount: x.amount, side: x.side, what: x.side === 'Dr' ? 'Fee due recorded' : 'Fee received', sourceId: x.sourceId, description: x.description }; }) };
  }).sort(function (a, b) { return (b.due > 0.005) - (a.due > 0.005) || a.name.localeCompare(b.name); });
  const notNoted = epfShareFeeNotNoted_(entries).map(function (m) { return { memberId: m.memberId, name: names[m.memberId.toUpperCase()] || '', shares: m.shares, amount: m.missing, date: Utilities.formatDate(m.date, tz, 'yyyy-MM-dd') }; })
    .sort(function (a, b) { return a.name.localeCompare(b.name); });
  return { success: true, rows: rows, notNoted: notNoted, total: Math.round(rows.reduce(function (t, r) { return t + Math.max(0, r.due); }, 0) * 100) / 100 };
}

// For shares already recorded without the fee (for example before this
// option existed): records the fee as due. Preview first.
function epfAdminShareFeeDueAdd(token, input) {
  const admin = epfRequireAdmin_(token);
  const req = input && typeof input === 'object' ? input : {};
  const memberId = epfRequired_(req.memberId, 'Member ID');
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('No member was found with Member ID ' + memberId + '.');
  const shares = Number(req.shares);
  if (!(shares > 0) || Math.floor(shares) !== shares) throw new Error('Enter the number of shares whose fee was not paid (a whole number).');
  const amount = shares * EPF_SHARE_FEE_PER_SHARE_;
  const date = epfCbDate_(req.date);
  if (!date) throw new Error('Enter the date the shares were allotted.');
  const reason = String(req.reason || '').trim();
  const name = String(epfReadCell_(member, 'Full Name') || memberId);
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const text = name + ' (' + memberId + '): share fee ₹' + amount + ' on ' + shares + ' share(s), allotted ' + Utilities.formatDate(date, tz, 'dd-MM-yyyy') +
    ' → Dr Share Fee Receivable ₹' + amount + ', Cr Share Fee Income ₹' + amount + '. Due now ₹' + epfShareFeeDueOf_(memberId) + ', after this ₹' + (epfShareFeeDueOf_(memberId) + amount) + '.';
  if (req.preview) return { success: true, preview: true, message: text };
  if (reason.length < 10) throw new Error('Write a reason of at least 10 characters (for example: "share contribution paid on 05-10-2026 without the share fee").');
  const journalId = epfJournalPost_({ sourceType: 'SHARE_FEE_DUE', sourceId: epfNewId_('SFD'), date: date, memberId: memberId,
    description: 'Share fee due on ' + shares + ' share(s), not paid with the share contribution · ' + reason, paymentMode: '', reference: '', preparedBy: admin.userId,
    lines: [{ accountName: EPF_SHARE_FEE_DUE_ACCOUNT_, debit: amount, credit: 0, description: 'Share fee due from ' + memberId + ' on ' + shares + ' share(s)' },
      { accountName: 'Share Fee Income', debit: 0, credit: amount, description: 'Share fee on ' + shares + ' share(s) (due, not yet received)' }] });
  epfSafeCall_(function () { epfCbWriteLog_(admin.userId, { 'Action': 'SHARE_FEE_DUE', 'Journal Entry ID': journalId, 'Amount': amount, 'Received From / Paid To': memberId, 'Note': reason }); }, null);
  return { success: true, journalId: journalId, message: 'Share fee due ₹' + amount + ' recorded for ' + name + ' (' + journalId + '). When the member pays it, record the money as "Share fee due (paid later)".' };
}
