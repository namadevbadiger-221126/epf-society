/**
 * One bank payment, all its pieces (owner, 26-12-2026: a member paid ₹625 for
 * membership and shares, only ₹525 was recorded and nothing showed it; "How to
 * rectify such cases?").
 *
 * Every recorded statement line is compared with the entries of the books that
 * are linked to it. Listed, by the portal itself:
 *   SHORT – part of the bank amount is recorded nowhere;
 *   OVER  – the entries are more than the bank amount;
 *   GONE  – the entries were removed later, the line still counts as done;
 *   TWICE – an entry of this line also stands on another line;
 *   NAME  – a fee of the line carries no member, so it is missing in the
 *           member's list;
 *   DATE  – an entry has another date than the bank (more than EPF_BL_DAYS_).
 * Put right in one press: which entries belong to the line, and what the rest
 * was for. What was posted stays; only the missing part is recorded, on the
 * bank's date. A wrong date or head is corrected with Reallocate.
 *
 * Screen: BankLineCheckUI.html (Audit of Accounted Records, Cash & Bank → PNB
 * Statement). Dry-run scenario: epfDryRunBankLinePieces.
 */
const EPF_BL_DAYS_ = 3;          // members often pay a day or two before the bank shows it
const EPF_BL_FEES_ = ['Membership Fee Income', 'Share Fee Income', 'Loan Processing Fee Income'];

function epfBlKeys_(e) { return [e.id, e.sourceId, String(e.sourceId || '').replace(/-S\d+$/, '')].filter(function (k, i, a) { return k && a.indexOf(k) === i; }); }
function epfBlTokens_(s) { return String(s.linked || '').split(/[,\s]+/).filter(Boolean); }

// Every recorded line with its entries. statement / entries as in Cash & Bank.
function epfBlBook_(statement, entries) {
  const byKey = Object.create(null), lineOf = Object.create(null), out = [];
  entries.forEach(function (e) { if (epfCbRound_(e.move.PNB)) epfBlKeys_(e).forEach(function (k) { (byKey[k] = byKey[k] || []).push(e); }); });
  statement.forEach(function (s) {
    if (s.status === 'PENDING') return;
    const pieces = [];
    epfBlTokens_(s).forEach(function (t) { (byKey[t] || []).forEach(function (e) { if (pieces.indexOf(e) < 0) { pieces.push(e); (lineOf[e.id] = lineOf[e.id] || []).push(s.id); } }); });
    const total = epfCbRound_(pieces.reduce(function (t, e) { return t + (s.direction === 'CREDIT' ? e.move.PNB : -e.move.PNB); }, 0));
    out.push({ s: s, pieces: pieces, total: total, diff: epfCbRound_(s.amount - total) });
  });
  out.forEach(function (x) {
    x.member = (x.pieces.find(function (e) { return e.memberId; }) || {}).memberId || epfBlRowMember_(x.s);
    x.kinds = [];
    if (!x.pieces.length) x.kinds.push('GONE');
    else if (x.diff > 0.01) x.kinds.push('SHORT');
    else if (x.diff < -0.01) x.kinds.push('OVER');
    if (x.pieces.some(function (e) { return lineOf[e.id].length > 1; })) x.kinds.push('TWICE');
    if (x.member && x.pieces.some(epfBlNameless_)) x.kinds.push('NAME');
    if (x.pieces.some(function (e) { return epfBlFar_(e, x.s); })) x.kinds.push('DATE');
  });
  return { lines: out, lineOf: lineOf };
}
// The member written on the statement line, when it is one member.
function epfBlRowMember_(s) {
  const ids = String(epfReadCell_(s.row, 'Member ID') || '').split(/[,\s]+/).filter(function (id, i, a) { return id && a.indexOf(id) === i; });
  return ids.length === 1 && /^(CS|CLM)[\w-]+$/i.test(ids[0]) ? ids[0] : '';
}
function epfBlNameless_(e) { return !e.memberId && e.heads.length > 0 && e.heads.every(function (h) { return EPF_BL_FEES_.indexOf(h.account) >= 0; }); }
function epfBlFar_(e, s) { return Math.abs(e.date - s.date) > EPF_BL_DAYS_ * 86400000 + 3600000; }

// The number under which Audit of Accounted Records opens an entry.
function epfBlAuditKey_(e) { return e.sourceType === 'PAYMENT_INTIMATION' ? epfAuditBase_(e.sourceId) : e.id; }

// What the missing part probably is. Only a proposal: it stands in the form.
function epfBlGuess_(x, entries, loans) {
  if (x.diff <= 0.01 || !x.member) return '';
  if (x.s.direction !== 'CREDIT') return '';
  const paid = entries.some(function (e) { return epfMemberIdMatches_(e.memberId, x.member) && e.heads.some(function (h) { return h.account === 'Membership Fee Income'; }); });
  if (!paid && (x.diff === 100 || x.diff === 25)) return 'MEMBERSHIP_FEE';
  if (x.diff % 525 === 0) return 'SHARES';
  return loans.length === 1 ? 'LOAN' : '';
}

function epfBlOut_(x, book, entries, nameOf) {
  const s = x.s, day = epfAuditFmt_, money = epfAuditMoney_, say = [];
  const piece = function (e) {
    return { id: e.id, audit: epfBlAuditKey_(e), number: e.sourceId || e.id, date: day(e.date), amount: epfCbRound_(Math.abs(e.move.PNB)), what: epfCbCategory_(e), memberId: e.memberId, name: nameOf(e.memberId),
      far: epfBlFar_(e, s), nameless: !!x.member && epfBlNameless_(e), also: (book.lineOf[e.id] || []).filter(function (id) { return id !== s.id; }) };
  };
  // Entries on no statement line that may be the missing part.
  const near = x.diff > 0.01 && x.member ? entries.filter(function (e) {
    const m = s.direction === 'CREDIT' ? e.move.PNB : -e.move.PNB;
    return m > 0.005 && m <= x.diff + 0.01 && !book.lineOf[e.id] && epfMemberIdMatches_(e.memberId, x.member) && Math.abs(e.date - s.date) <= 62 * 86400000;
  }).sort(function (a, b) { return Math.abs(Math.abs(b.move.PNB) - x.diff) < 0.01 ? 1 : Math.abs(Math.abs(a.move.PNB) - x.diff) < 0.01 ? -1 : Math.abs(a.date - s.date) - Math.abs(b.date - s.date); }).slice(0, 4).map(piece) : [];
  const pieces = x.pieces.map(piece), has = function (k) { return x.kinds.indexOf(k) >= 0; };
  if (has('GONE')) say.push('nothing in the books stands for it any more');
  if (has('SHORT')) say.push(money(x.diff) + ' of it is recorded nowhere');
  if (has('OVER')) say.push(money(-x.diff) + ' more is recorded than the bank has');
  if (has('TWICE')) say.push('an entry is also counted for another bank payment');
  if (has('NAME')) say.push('a fee carries no member name');
  if (has('DATE')) say.push('an entry has another date than the bank');
  const loans = x.diff > 0.01 && x.member && s.direction === 'CREDIT' ? (epfSafeCall_(function () { return epfGetMemberLoans_(x.member); }, []) || []).map(function (l) { return String(epfReadCell_(l, 'Loan Account ID') || '').trim(); }).filter(Boolean) : [];
  return { id: s.id, date: day(s.date), sort: s.date.getTime(), amount: s.amount, direction: s.direction, reference: s.reference, narration: s.narration, memberId: x.member, name: nameOf(x.member), total: x.total, diff: x.diff,
    kinds: x.kinds, say: say.join('; '), pieces: pieces, near: near, loans: loans, guess: epfBlGuess_(x, entries, loans), sig: epfBlSig_(x) };
}
function epfBlSig_(x) { return [x.s.id, x.s.status, epfBlTokens_(x.s).join('+'), x.pieces.map(function (e) { return e.id; }).join('+'), x.total].join('#'); }

function epfBlRead_(admin) {
  const statement = epfCbStatementRows_(epfFinanceBankQueueTables_(admin.userId, false)), entries = epfCbJournalEntries_().filter(function (e) { return e.date >= EPF_CB_BOOK_START_; });
  return { statement: statement, entries: entries, book: epfBlBook_(statement, entries) };
}
function epfBlNames_() {
  const seen = Object.create(null);
  return function (id) {
    if (!id) return '';
    if (!(id in seen)) seen[id] = epfSafeCall_(function () { const m = epfGetMemberRecord_(id); return m ? String(epfReadCell_(m, 'Full Name') || '') : ''; }, '') || '';
    return seen[id];
  };
}
// The list: money missing or too much first.
function epfBlList_(admin, read) {
  const r = read || epfBlRead_(admin), nameOf = epfBlNames_(), rank = function (o) { return o.kinds[0] === 'DATE' ? 2 : o.kinds[0] === 'NAME' ? 1 : 0; };
  return r.book.lines.filter(function (x) { return x.kinds.length; }).map(function (x) { return epfBlOut_(x, r.book, r.entries, nameOf); })
    .sort(function (a, b) { return rank(a) - rank(b) || a.sort - b.sort; });
}

// For the audit list: the other entries of the same bank payment, by record number.
function epfBlNotes_(read) {
  const out = Object.create(null);
  read.book.lines.forEach(function (x) {
    if (x.pieces.length < 2 && !x.kinds.length) return;
    const keys = x.pieces.map(epfBlAuditKey_).filter(function (k, i, a) { return a.indexOf(k) === i; });
    keys.forEach(function (k) {
      const others = x.pieces.filter(function (e) { return epfBlAuditKey_(e) !== k; });
      const text = [others.length ? 'with ' + others.map(function (e) { return epfAuditMoney_(Math.abs(e.move.PNB)) + ' ' + epfCbCategory_(e); }).join(' + ') : '',
        x.diff > 0.01 ? epfAuditMoney_(x.diff) + ' of this bank payment is recorded nowhere' : x.diff < -0.01 ? epfAuditMoney_(-x.diff) + ' more is recorded than the bank has' : '',
        x.pieces.some(function (e) { return epfBlAuditKey_(e) === k && epfBlFar_(e, x.s); }) ? 'the bank date is ' + epfAuditFmt_(x.s.date) : ''].filter(Boolean).join('; ');
      if (text) out[k] = { text: text, line: x.kinds.length ? x.s.id : '' };
    });
  });
  return out;
}

/* ---------- put right ---------- */

function epfAdminBankLineFix(token, input) {
  try { return epfAuditRun_(token, 'ANY', function (admin) { return epfClientSafe_(epfBlFix_(token, admin, input || {})); }); }
  catch (error) { return { success: false, message: error.message || 'The bank payment could not be put right.' }; }
}

function epfBlFix_(token, admin, d) {
  const read = epfBlRead_(admin), x = read.book.lines.find(function (l) { return l.s.id === String(d.bankRowId || '').trim(); });
  if (!x) throw new Error('This bank payment is not recorded yet, or it is no longer in the statement. Load the list again.');
  if (d.sig && String(d.sig) !== epfBlSig_(x)) throw new Error('This bank payment changed after the list was loaded. Load the list again.');
  if (d.name) return epfBlName_(admin, x, String(d.name));
  const s = x.s, keep = (Array.isArray(d.keep) ? d.keep : []).map(String).filter(function (id, i, a) { return id && a.indexOf(id) === i; });
  const picked = keep.map(function (id) { const e = read.entries.find(function (y) { return y.id === id; }); if (!e) throw new Error(id + ' is no longer in the books. Load the list again.'); return e; });
  picked.forEach(function (e) {
    const other = (read.book.lineOf[e.id] || []).find(function (id) { return id !== s.id; });
    if (other) throw new Error((e.sourceId || e.id) + ' is also counted for bank line ' + other + '. Take its tick away here, or on that line.');
  });
  const lines = (Array.isArray(d.lines) ? d.lines : []).filter(function (l) { return Number(l.amount) > 0; });
  const total = epfCbRound_(picked.reduce(function (t, e) { return t + Math.abs(e.move.PNB); }, 0)), rest = epfCbRound_(s.amount - total), given = epfCbRound_(lines.reduce(function (t, l) { return t + Number(l.amount); }, 0));
  if (rest < -0.01) throw new Error('The ticked entries are ' + epfAuditMoney_(total) + '; the bank has ' + epfAuditMoney_(s.amount) + '. Take the tick away from the one that does not belong here.');
  const auto = !picked.length && !lines.length; // nothing named: the portal records the line as it does in Cash & Bank
  if (!auto && Math.abs(rest - given) > 0.01) throw new Error(rest > 0.01 ? epfAuditMoney_(rest) + ' is still to be named; the lines below come to ' + epfAuditMoney_(given) + '.' : 'The ticked entries already make up the bank amount. Take the extra lines away.');
  const out = x.pieces.filter(function (e) { return keep.indexOf(e.id) < 0; });
  const open = function (values) {
    epfCacheDirty_();
    const tables = epfFinanceBankQueueTables_(admin.userId, false), row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === s.id; });
    if (values) { epfFinanceSetBankReconciliationRecord_(tables, row, values); epfCacheDirty_(); }
    return { tables: tables, row: row };
  };
  const was = {};
  ['Status', 'Reconciliation Decision', 'Matched Portal Intimation ID', 'Reviewed By', 'Reviewed At', 'Notes', 'Member ID', 'Decision Reason'].forEach(function (f) { was[f] = epfReadCell_(s.row, f); });
  const note = 'Bank payment put right by ' + admin.userId, tag = '-P' + epfNewId_('X').slice(-6);
  open({ 'Status': 'PENDING', 'Reconciliation Decision': '', 'Matched Portal Intimation ID': '', 'Decision Reason': '' });
  let res;
  try {
    if (auto) {
      const run = epfSfRun_(token, admin, { only: s.id });
      if (!run.done.length) throw new Error(run.left.map(function (l) { return l.message; }).join('; ') || 'not recorded');
      res = { message: 'Recorded again from the bank statement (' + run.done[0].linked + ').' + (run.done[0].later ? ' To look at: ' + run.done[0].later + '.' : '') };
    } else if (picked.length) res = epfCbLinkExisting_(token, admin, { bankRowId: s.id, linkIds: keep, restLines: lines, note: note, idTag: tag });
    else res = epfCbPostLines_(token, admin, open(null), lines, note, false, null, { idTag: tag });
  } catch (error) {
    // As it was before; what was already posted (rare) is named in the message.
    if (epfNormalize_(epfReadCell_(open(null).row, 'Status')) === 'pending') open(was);
    throw error;
  }
  epfCacheDirty_();
  epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LINE_PUT_RIGHT', 'Bank Row ID': s.id, 'Account': 'Punjab National Bank', 'Amount': s.amount, 'Received From / Paid To': x.member || '',
    'Note': 'Before: ' + (x.pieces.map(function (e) { return (e.sourceId || e.id) + ' ₹' + Math.abs(e.move.PNB); }).join(', ') || 'nothing') + '. After: ' + String(epfReadCell_(open(null).row, 'Matched Portal Intimation ID') || '') });
  return { success: true, message: res.message + (out.length ? ' No longer counted for this bank payment: ' + out.map(function (e) { return e.sourceId || e.id; }).join(', ') + '. It is now under Cash & Bank → In portal, not in bank.' : '') };
}

// The member of the bank payment is written on a fee that carries none. No amount changes.
function epfBlName_(admin, x, id) {
  const e = x.pieces.find(function (p) { return p.id === id; });
  if (!e || !x.member || !epfBlNameless_(e)) throw new Error('This entry needs no name. Load the list again.');
  const table = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, true);
  table.records.forEach(function (r) { if (String(epfReadCell_(r, 'Journal Entry ID') || '').trim() === id) epfSetRecordFields_(table, r, { 'Member ID': x.member }); });
  epfCacheDirty_();
  epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LINE_MEMBER', 'Bank Row ID': x.s.id, 'Journal Entry ID': id, 'Amount': Math.abs(e.move.PNB), 'Received From / Paid To': x.member, 'Note': 'Member written on the fee; no amount changed.' });
  return { success: true, message: epfAuditMoney_(Math.abs(e.move.PNB)) + ' ' + epfCbCategory_(e) + ' now stands under ' + x.member + '. No amount changed.' };
}
