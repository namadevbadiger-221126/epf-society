/*
 * Audit of accounted records (owner, 21-12-2026): every member receipt that
 * is already in the books (from 01-10-2026) can be opened again by the
 * auditor with its complete record (bank line, what the member submitted,
 * the Journal lines, the share / loan register rows, who recorded and who
 * verified it) and either
 *   - Verified: the auditor ticks what was checked and writes a remark;
 *   - Query: an observation the office answers;
 *   - Reallocated: the money was put under the wrong head (for example share
 *     contribution instead of loan EMI, or the wrong member / loan account).
 *     The auditor gives the reason, a justification and the evidence, and a
 *     test run on a copy shows exactly what would change.
 *     22-12-2026 (owner): these decisions belong to the **Audit Cell**, a
 *     separate sign-in (Users & Access, User Role "Auditor"; see
 *     epfIsAuditorRecord_ in PortalIntegration.js). Its reallocation is
 *     FINAL: carried out at once, no second approval, logged in Member
 *     Cleanup Requests (action REALLOCATE, reviewed by "Audit Cell – final")
 *     with no email to the member. Administrators read the records and
 *     answer the Audit Cell's queries. (A reallocation an administrator
 *     prepared before this still waits for a second administrator.) The original
 *     entry is reversed through its own routine (payment void, receipt void
 *     or Cash & Bank reversal), the bank line is recorded again with the new
 *     allocation through the Cash & Bank routine, and the bank line keeps any
 *     other entries linked to it.
 * Every step is written to the sheet "Audit Review Register".
 *
 * Only bank (PNB) money linked to a statement line can be reallocated here;
 * cash entries can be verified or queried.
 *
 * Screen: AuditReviewUI.html (Finance and Registers → Audit of Accounted
 * Records). Dry-run scenario: epfDryRunAuditReallocation.
 * The name of a loan payment and many records in one press: AuditNames.js.
 */

const EPF_AUDIT_SHEET_ = 'Audit Review Register';
const EPF_AUDIT_HEADERS_ = ['Audit ID', 'Audited At', 'Auditor', 'Record Key', 'Record Date', 'Member ID', 'Member Name', 'Amount', 'Recorded As',
  'Journal IDs', 'Bank Line', 'Decision', 'Checks', 'Remark', 'Reason Category', 'Justification', 'Evidence', 'New Allocation', 'Request ID', 'Result',
  'Related Record', 'Answer', 'Answered By', 'Answered At'];
const EPF_AUDIT_DECISIONS_ = {
  VERIFIED: 'Level 1: Confirmed',
  REVISED: 'Corrected by the Audit Cell and confirmed',
  QUERY: 'Query raised',
  QUERY_ANSWERED: 'Query answered',
  REALLOCATION_PREPARED: 'Reallocation sent for approval',
  REALLOCATED: 'Reallocated after audit',
  REALLOCATION_FAILED: 'Reallocation not carried out',
  NEW_FROM_REALLOCATION: 'Level 2: Corrected by the audit, to confirm',
  DISPUTED: 'Level 2: Disputed / Revisit',
  FINAL: 'Level 3: Final, with the member’s code',
  EDITED: 'Narration changed (no amount changed)',
  RENAMED: 'Name changed (no amount changed)',
  MEMBER_NAMED: 'Member named on the fee changed (no amount changed)',
  MEMBER_MOVED: 'Moved to the member it belongs to'
};
const EPF_AUDIT_CHECKS_ = [
  { id: 'AMOUNT', text: 'Amount, date and reference agree with the PNB statement (or the cash book)' },
  { id: 'MEMBER', text: 'The member is correctly identified (name / mobile / UPI ID in the narration, member’s own submission)' },
  { id: 'HEADS', text: 'The heads (shares, loan EMI / principal / interest, fees) agree with the member’s request or the supporting document' },
  { id: 'DETAIL', text: 'Number of shares, EMI month(s) and loan account are correct' },
  { id: 'DOCS', text: 'Supporting document seen (payment proof, member’s letter, sanction / share application)' }
];
const EPF_AUDIT_REASONS_ = {
  SHARE_TO_EMI: 'Recorded as share contribution – it was a loan EMI / repayment',
  EMI_TO_SHARE: 'Recorded as loan EMI / repayment – it was a share contribution',
  WRONG_MEMBER: 'Recorded for the wrong member',
  WRONG_LOAN: 'Recorded on the wrong loan account',
  FEE_HEAD: 'Fee recorded under the wrong head (share fee / processing fee / membership fee)',
  WRONG_SPLIT: 'Wrong split between heads',
  WRONG_DATE: 'Recorded on another date than the bank',
  LEDGER_TO_MEMBER: 'Recorded to a ledger / Suspense – it belongs to a member (or the reverse)',
  OTHER: 'Other (explained in the justification)'
};

function epfAuditTable_() {
  if (!epfFindSheet_(EPF_AUDIT_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_AUDIT_SHEET_);
    sheet.getRange(1, 1, 1, EPF_AUDIT_HEADERS_.length).setValues([EPF_AUDIT_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_AUDIT_SHEET_, EPF_AUDIT_HEADERS_);
}

function epfAuditFmt_(d, withTime) {
  const v = d instanceof Date ? d : (d ? new Date(d) : null);
  return v && !isNaN(v.getTime()) ? Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Kolkata', withTime ? 'dd-MM-yyyy HH:mm' : 'dd-MM-yyyy') : '';
}
function epfAuditMoney_(n) { return '₹' + (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
function epfAuditBase_(id) { return String(id || '').replace(/-S\d+$/, ''); }

/* ------------------------------------------------------------------ */
/* Records                                                             */
/* ------------------------------------------------------------------ */

// Money received (PNB or cash) from 01-10-2026, one record per payment: a
// member payment split across heads (PI-…-S01, -S02) is one record.
// quick = without the bank statement lines (Administrator Home counts the records only).
function epfAuditRecords_(admin, quick) {
  const groups = Object.create(null), order = [];
  epfCbJournalEntries_().forEach(function (e) {
    if (e.date < EPF_CB_BOOK_START_) return;
    const moved = epfCbRound_((e.move.PNB || 0) + (e.move.CASH || 0));
    if (!(moved > 0.005) || (e.move.PNB && e.move.CASH)) return;        // money in only; contra entries left out
    if (!e.heads.length) return;
    if (/REVERSAL|^TALLY|^OPENING|SNAPSHOT|LEGACY|IMPORT|MISMATCH/i.test(e.sourceType)) return;
    const key = e.sourceType === 'PAYMENT_INTIMATION' ? epfAuditBase_(e.sourceId) : e.id;
    let g = groups[key];
    if (!g) {
      g = groups[key] = { key: key, sourceType: e.sourceType, sourceId: e.sourceType === 'PAYMENT_INTIMATION' ? key : e.sourceId, date: e.date, memberId: e.memberId,
        reference: e.reference, mode: e.move.CASH ? 'Cash' : 'PNB', amount: 0, journalIds: [], sourceIds: [], heads: [], loanAccountId: e.loanAccountId, entries: [] };
      order.push(g);
    }
    g.amount = epfCbRound_(g.amount + moved);
    g.journalIds.push(e.id); g.sourceIds.push(e.sourceId); g.entries.push(e);
    if (!g.memberId && e.memberId) g.memberId = e.memberId;
    if (!g.loanAccountId && e.loanAccountId) g.loanAccountId = e.loanAccountId;
    e.heads.forEach(function (h) {
      const x = g.heads.find(function (y) { return y.account === h.account; });
      const signed = h.side === 'Cr' ? h.amount : -h.amount;
      if (x) x.amount = epfCbRound_(x.amount + signed); else g.heads.push({ account: h.account, amount: epfCbRound_(signed) });
    });
  });
  order.forEach(function (g) { g.recordedAs = epfCbCategory_({ heads: g.entries.reduce(function (a, e) { return a.concat(e.heads); }, []), sourceType: g.sourceType, move: { CASH: 0, PNB: 0 } }); });
  if (quick) return order;
  // Bank statement lines linked to each record.
  const byToken = Object.create(null);
  order.forEach(function (g) { [g.key].concat(g.journalIds, g.sourceIds).forEach(function (t) { if (t) byToken[t] = g; }); });
  epfSafeCall_(function () {
    epfFinanceBankQueueTables_(admin.userId, false).records.forEach(function (row) {
      const st = String(epfReadCell_(row, 'Status') || '').trim().toUpperCase();
      if (st === 'PENDING' || st === 'DUPLICATE' || st === 'RESET') return;
      const tokens = String(epfReadCell_(row, 'Matched Portal Intimation ID') || '').split(/[,\s]+/).filter(Boolean);
      const seen = [];
      tokens.forEach(function (t) {
        const g = byToken[t] || byToken[epfAuditBase_(t)];
        if (!g || seen.indexOf(g) >= 0) return;
        seen.push(g);
        (g.bankLines = g.bankLines || []).push({ id: String(epfReadCell_(row, 'Reconciliation ID') || '').trim(), date: epfAuditFmt_(epfCbDate_(epfReadCell_(row, 'Transaction Date'))),
          amount: Number(epfReadCell_(row, 'Amount')) || 0, reference: String(epfReadCell_(row, 'Reference') || '').trim(), narration: String(epfReadCell_(row, 'Narration') || '').trim(),
          decision: String(epfReadCell_(row, 'Reconciliation Decision') || '').trim(), reviewedBy: String(epfReadCell_(row, 'Reviewed By') || '').trim(),
          reviewedAt: epfAuditFmt_(epfReadCell_(row, 'Reviewed At'), true), notes: String(epfReadCell_(row, 'Notes') || '').trim(), file: String(epfReadCell_(row, 'Source File') || '').trim(),
          tokens: tokens, direction: epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit' ? 'DEBIT' : 'CREDIT' });
      });
    });
  }, null);
  return order;
}

// Who accepted a record of the books: the administrator on the payment, else who prepared the entry.
function epfAuditAcceptedBy_(rec) {
  const people = [], add = function (v) { v = String(v || '').trim(); if (v && v !== 'PORTAL-AUTO' && people.indexOf(v) < 0) people.push(v); };
  if (rec.sourceType === 'PAYMENT_INTIMATION') epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (r) { if (String(epfReadCell_(r, 'Intimation ID') || '').trim() === rec.key) add(epfReadCell_(r, 'Verified By')); });
  if (!people.length) epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false).records.forEach(function (r) { if (rec.journalIds.indexOf(String(epfReadCell_(r, 'Journal Entry ID') || '').trim()) >= 0) add(epfReadCell_(r, 'Prepared By')); });
  return people;
}

function epfAuditSig_(g) {
  return [g.key, g.journalIds.slice().sort().join('+'), g.amount, (g.bankLines || []).map(function (b) { return b.id + ':' + b.tokens.join('+'); }).join('|')].join('#');
}

function epfAuditFindRecord_(admin, key) {
  const k = String(key || '').trim();
  const rec = epfAuditRecords_(admin).find(function (g) { return g.key === k; });
  if (!rec) throw new Error('Record ' + k + ' is no longer in the books (it may have been reversed or reallocated). Reload the list.');
  return rec;
}

// Why a record cannot be reallocated here ('' when it can).
function epfAuditReallocBlock_(rec) {
  if (rec.mode !== 'PNB') return 'Only bank (PNB) money can be reallocated here; this is a cash entry. Verify it, or raise a query for the office.';
  if (['PAYMENT_INTIMATION', 'ADMIN_RECEIPT'].indexOf(rec.sourceType) < 0 && !/^CASHBANK_(MEMBER_)?RECEIPT$/.test(rec.sourceType)) return 'This entry comes from ' + rec.sourceType + ' and is corrected from its own screen.';
  if (!rec.bankLines || !rec.bankLines.length) return 'This entry is not linked to a PNB statement line yet. Link it in Cash & Bank → PNB Statement ("Already in the portal – link…") first; the bank line is the evidence the reallocation is recorded against.';
  if (rec.bankLines.length > 1) return 'This entry is linked to ' + rec.bankLines.length + ' bank statement lines (' + rec.bankLines.map(function (b) { return b.id; }).join(', ') + '). Settle that in Cash & Bank first.';
  if (rec.bankLines[0].direction !== 'CREDIT') return 'The linked bank line is money paid out.';
  if (rec.bankLines[0].amount + 0.01 < rec.amount) return 'The linked bank line (' + epfAuditMoney_(rec.bankLines[0].amount) + ') is smaller than this entry (' + epfAuditMoney_(rec.amount) + ').';
  return '';
}

// Audit history and present status of each record key.
function epfAuditHistory_() {
  const out = Object.create(null);
  if (epfFindSheet_(EPF_AUDIT_SHEET_)) {
    epfReadTable_(EPF_AUDIT_SHEET_, false).records.forEach(function (r) {
      const k = String(epfReadCell_(r, 'Record Key') || '').trim();
      if (!k) return;
      (out[k] = out[k] || []).push(epfAuditRowOut_(r));
    });
  }
  return out;
}

// What the Audit Cell has confirmed: the latest decision on the record is
// "Verified – correct". For the member's own screens (accepted / confirmed).
function epfAuditConfirmed_() {
  const last = Object.create(null);
  epfSafeCall_(function () {
    if (!epfFindSheet_(EPF_AUDIT_SHEET_)) return;
    epfReadTable_(EPF_AUDIT_SHEET_, false).records.forEach(function (r) {
      const d = String(epfReadCell_(r, 'Decision') || ''), key = String(epfReadCell_(r, 'Record Key') || '').trim();
      if (key && EPF_AL_ASIDE_.indexOf(d) < 0) last[key] = d;
    });
  }, null);
  return {
    // A payment the Audit Cell itself recorded again (reallocation) is final too.
    payment: function (pi) { return ['VERIFIED', 'FINAL', 'NEW_FROM_REALLOCATION'].indexOf(last[epfAuditBase_(pi)]) >= 0; },
    application: function (id) {
      const ok = function (d) { return d === 'VERIFIED' || d === 'FINAL'; };
      return Object.keys(last).some(function (k) { return ok(last[k]); }) && epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false).records.some(function (j) {
        return epfScBase_(epfReadCell_(j, 'Source ID')) === String(id) && /^NEW_MEMBERSHIP_PAYMENT$/i.test(String(epfReadCell_(j, 'Source Type') || '').trim()) && ok(last[String(epfReadCell_(j, 'Journal Entry ID') || '').trim()]);
      });
    }
  };
}

function epfAuditRowOut_(r) {
  const o = {};
  EPF_AUDIT_HEADERS_.forEach(function (h) { const v = epfReadCell_(r, h); o[h] = v instanceof Date ? epfAuditFmt_(v, h !== 'Record Date') : (v == null ? '' : v); });
  o.decisionLabel = EPF_AUDIT_DECISIONS_[o['Decision']] || o['Decision'];
  return o;
}

function epfAuditRequests_() {
  if (!epfFindSheet_(EPF_MT_REQ_SHEET_)) return [];
  return epfReadTable_(EPF_MT_REQ_SHEET_, false).records.filter(function (r) { return String(epfReadCell_(r, 'Action')) === 'REALLOCATE'; }).map(epfMtReqOut_);
}

// Status shown in the list: the latest audit decision, overridden by a
// reallocation that is waiting / was rejected / failed.
function epfAuditStatusOf_(key, history, requests) {
  const h = history[key] || [];
  const req = requests.filter(function (q) { return q['Target'] === key; }).pop();
  if (req && req['Status'] === 'PENDING_APPROVAL') return { code: 'WAITING', label: 'Reallocation waiting for approval (' + req['Request ID'] + ')' };
  const last = h.filter(function (x) { return EPF_AL_ASIDE_.indexOf(x['Decision']) < 0; }).pop();
  const answered = h.some(function (x) { return x['Decision'] === 'QUERY_ANSWERED' && last && x['Related Record'] === last['Audit ID']; });
  if (req && (req['Status'] === 'REJECTED' || req['Status'] === 'FAILED') && last && last['Decision'] === 'REALLOCATION_PREPARED')
    return { code: 'REALLOC_' + req['Status'], label: 'Reallocation ' + (req['Status'] === 'REJECTED' ? 'not approved' : 'failed') + ' – ' + String(req['Review Note'] || req['Result'] || '').slice(0, 120) };
  if (!last) return { code: 'OPEN', label: 'Not yet audited' };
  if (last['Decision'] === 'REALLOCATION_FAILED') return { code: 'REALLOC_FAILED', label: 'Reallocation not carried out – ' + String(last['Result'] || '').slice(0, 120) };
  if (last['Decision'] === 'QUERY') return answered ? { code: 'ANSWERED', label: 'Query answered – to close' } : { code: 'QUERY', label: 'Query open' };
  if (last['Decision'] === 'NEW_FROM_REALLOCATION') return { code: 'NEW_FROM_REALLOCATION', label: 'Level 2: corrected by the audit (' + last['Request ID'] + '), to confirm' };
  return { code: last['Decision'], label: last.decisionLabel };
}

/* ------------------------------------------------------------------ */
/* Screens                                                             */
/* ------------------------------------------------------------------ */

// Runs an audit function for an administrator or the Audit Cell. The Audit
// Cell's sign-in works only inside this (EPF_AUDIT_SCOPE_), so the routines
// the audit calls (payment void, Cash & Bank recording) accept it here and
// nowhere else. who: 'ANY', 'AUDITOR' (corrections, reallocation), 'SECOND' (confirming and asking: the Audit
// Cell or an Admin-2 administrator, owner 26-12-2026) or 'ADMIN' (office answers).
function epfAuditRun_(token, who, fn) {
  const prev = EPF_AUDIT_SCOPE_;
  EPF_AUDIT_SCOPE_ = true;
  try {
    const admin = epfRequireAdmin_(token);
    if (who === 'AUDITOR' && admin.role !== 'AUDITOR') throw new Error('Only the Audit Cell corrects or reallocates a record. Administrators read the records here and answer the queries. To give someone the Audit Cell sign-in, add them in Users & Access with User Role "Auditor" and Login Status "Active".');
    if (who === 'SECOND' && !epfLvSecond_(admin)) throw new Error('This is the second step. The Audit Cell or an Admin-2 administrator confirms what Admin-1 accepted; you are signed in as Admin-1.');
    if (who === 'ADMIN' && admin.role !== 'ADMIN') throw new Error('The office (an administrator) answers the Audit Cell\'s query.');
    return fn(admin);
  } finally { EPF_AUDIT_SCOPE_ = prev; }
}

// Who is signed in (the portal opens only the audit screen for the Audit Cell).
function epfAdminWhoAmI(token) {
  try { return epfAuditRun_(token, 'ANY', function (admin) { return { success: true, userId: admin.userId, role: admin.role }; }); }
  catch (error) { return { success: false, message: error.message || 'Session not found.' }; }
}

// Loans and shares of a member for the reallocation form (Audit Cell too).
function epfAdminAuditMemberOptions(token, memberId, dateIso) {
  try { return epfAuditRun_(token, 'ANY', function () { return epfAdminCashBankMemberOptions(token, memberId, dateIso); }); }
  catch (error) { return { success: false, message: error.message || 'The member could not be read.' }; }
}

function epfAdminAuditList(token, filter) {
  try { return epfAuditRun_(token, 'ANY', function (admin) { return epfAuditList_(token, admin, filter); }); }
  catch (error) { return { success: false, message: error.message || 'The audit list could not be loaded.' }; }
}

// Status flag of a record in the books. Only for money a member told the Society
// about (payment sent, joining payment), or recorded again by the Audit Cell.
function epfAuditFlagOf_(index, g) {
  if (g.sourceType === 'PAYMENT_INTIMATION') return index.payment(g.key);
  if (String(g.sourceType).toUpperCase() === 'NEW_MEMBERSHIP_PAYMENT') return index.joining(epfScBase_(g.sourceId));
  return index.audit.state(g.key) === 'REVISED' ? 'REVISED' : '';
}

function epfAuditList_(token, admin, filter) {
  {
    const f = filter || {};
    const from = f.from ? epfCbDate_(f.from) : null, to = f.to ? epfCbDate_(f.to) : null;
    const member = String(f.member || '').trim().toUpperCase();
    const records = epfAuditRecords_(admin);
    const history = epfAuditHistory_(), requests = epfAuditRequests_(), flags = epfFlagIndex_(), read = epfSafeCall_(function () { return epfBlRead_(admin); }, null), notes = read ? epfBlNotes_(read) : {}, loanRows = epfSafeCall_(epfAnIndex_, {}) || {}, dir = epfSafeCall_(function () { return epfCbDirectory_(true); }, null);
    const names = Object.create(null);
    const nameOf = function (id) {
      if (!id) return '';
      if (!(id in names)) names[id] = epfSafeCall_(function () { const m = epfGetMemberRecord_(id); return m ? String(epfReadCell_(m, 'Full Name') || '') : ''; }, '') || '';
      return names[id];
    };
    const rows = records.filter(function (g) {
      if (from && g.date < from) return false;
      if (to && g.date > to) return false;
      if (member && String(g.memberId || '').toUpperCase() !== member && (g.memberId ? nameOf(g.memberId) : ((g.bankLines || [])[0] || {}).narration || '').toUpperCase().indexOf(member) < 0) return false;
      return true;
    }).map(function (g) {
      const st = epfAuditStatusOf_(g.key, history, requests);
      const b = (g.bankLines || [])[0], who = dir ? epfSafeCall_(function () { return epfAlWho_(dir, g); }, null) : null;
      return { key: g.key, who: who, paidBy: g.memberId ? '' : g.entries.map(function (e) { return epfAlPaidBy_(e.description); }).filter(Boolean)[0] || '', flag: epfAuditFlagOf_(flags, g), date: epfAuditFmt_(g.date), sort: g.date.getTime(), memberId: g.memberId, name: nameOf(g.memberId), amount: g.amount, mode: g.mode, recordedAs: g.recordedAs, loanName: epfSafeCall_(function () { return epfAnName_(epfAnRow_(g, loanRows)); }, '') || '',
        source: epfAuditSourceLabel_(g.sourceType), reference: g.reference, bank: b ? b.id + ' · ' + b.date + ' · ' + epfAuditMoney_(b.amount) : '', status: st.code, statusLabel: st.label, bankNote: (notes[g.key] || {}).text || '', bankFix: (notes[g.key] || {}).line || '', canMove: !epfMmWhy_(g) || (!g.memberId && epfAnFeeOnly_(g)) };
    }).sort(function (a, b) { return a.sort - b.sort; });
    const counts = {};
    rows.forEach(function (r) { counts[r.status] = (counts[r.status] || 0) + 1; });
    const waiting = requests.filter(function (q) { return q['Status'] === 'PENDING_APPROVAL'; }).reverse();
    return { success: true, me: admin.userId, role: admin.role, second: epfLvSecond_(admin), lineCheck: read ? epfSafeCall_(function () { return epfBlList_(admin, read); }, []) || [] : [], rows: rows, counts: counts, waiting: admin.role === 'AUDITOR' ? [] : waiting, checks: EPF_AUDIT_CHECKS_, reasons: EPF_AUDIT_REASONS_,
      fromIso: from ? Utilities.formatDate(from, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : '', toIso: to ? Utilities.formatDate(to, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : '' };
  }
}

function epfAuditSourceLabel_(t) {
  if (t === 'PAYMENT_INTIMATION') return 'Member payment (verified)';
  if (t === 'ADMIN_RECEIPT') return 'Office receipt';
  if (/^CASHBANK_/.test(t)) return 'Cash & Bank entry';
  return t;
}

// Fields of a sheet row, without blanks (for the "complete record" view).
function epfAuditFields_(row, skip) {
  const o = {};
  Object.keys(row || {}).forEach(function (k) {
    if (k.charAt(0) === '_' || (skip && skip.test(k))) return;
    const v = row[k];
    if (v === '' || v == null) return;
    o[k] = v instanceof Date ? epfAuditFmt_(v, v.getHours() || v.getMinutes()) : String(v).slice(0, 600);
  });
  return o;
}

// The member's other records, nearest date first; those of the same bank payment on top.
function epfAuditRelated_(all, rec) {
  const lines = (rec.bankLines || []).map(function (b) { return b.id; }), same = function (g) { return (g.bankLines || []).some(function (b) { return lines.indexOf(b.id) >= 0; }); };
  return all.filter(function (g) { return g.key !== rec.key && (same(g) || (rec.memberId && epfMemberIdMatches_(g.memberId, rec.memberId))); })
    .sort(function (a, b) { return (same(a) ? 0 : 1) - (same(b) ? 0 : 1) || Math.abs(a.date - rec.date) - Math.abs(b.date - rec.date); }).slice(0, 12).map(function (g) {
      const b = (g.bankLines || [])[0];
      return { key: g.key, date: epfAuditFmt_(g.date), amount: g.amount, mode: g.mode, memberId: g.memberId, recordedAs: g.recordedAs, reference: g.reference, bank: b ? b.date + ' · ' + epfAuditMoney_(b.amount) : '', same: same(g) };
    });
}

function epfAdminAuditRecord(token, key) {
  try { return epfAuditRun_(token, 'ANY', function (admin) { return epfAuditRecordOut_(token, admin, key); }); }
  catch (error) { return { success: false, message: error.message || 'The record could not be opened.' }; }
}

function epfAuditRecordOut_(token, admin, key) {
  {
    const rec = epfAuditFindRecord_(admin, key), all = epfAuditRecords_(admin);
    const ids = Object.create(null);
    rec.journalIds.forEach(function (id) { ids[id] = true; });
    const journal = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false).records.filter(function (r) { return ids[String(epfReadCell_(r, 'Journal Entry ID') || '').trim()]; }).map(function (r) {
      return { id: String(epfReadCell_(r, 'Journal Entry ID') || ''), date: epfAuditFmt_(epfReadCell_(r, 'Entry Date')), account: String(epfReadCell_(r, 'Account Name') || ''),
        debit: Number(epfReadCell_(r, 'Debit')) || 0, credit: Number(epfReadCell_(r, 'Credit')) || 0, description: String(epfReadCell_(r, 'Description') || ''),
        source: String(epfReadCell_(r, 'Source Type') || '') + ' ' + String(epfReadCell_(r, 'Source ID') || ''), preparedBy: String(epfReadCell_(r, 'Prepared By') || '') };
    });
    const piMarker = rec.sourceType === 'PAYMENT_INTIMATION' ? rec.key : '';
    const linkedRow = function (r) {
      const remarks = String(epfReadCell_(r, 'Remarks') || '');
      const receipt = String(epfReadCell_(r, 'Receipt Number') || '').trim();
      return (piMarker && remarks.indexOf(piMarker) >= 0) || (receipt && (ids[receipt] || receipt === rec.sourceId));
    };
    const read = function (sheet, filter, skip) { return epfSafeCall_(function () { return epfReadTable_(sheet, false).records.filter(filter).map(function (r) { return epfAuditFields_(r, skip); }); }, []) || []; };
    const submission = piMarker ? read(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === piMarker; }, /json|history/i) : [];
    const receipts = read(EPF_PORTAL_SHEETS.RECEIPTS, function (r) {
      return (piMarker && String(epfReadCell_(r, 'Remarks') || '').indexOf('Intimation ID: ' + piMarker) >= 0) || String(epfReadCell_(r, 'Receipt Number') || '').trim() === rec.sourceId;
    });
    const shares = read(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, linkedRow);
    const loanTx = read(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, linkedRow, /allocation details/i);
    const loanLedger = read(EPF_PORTAL_SHEETS.LOAN_ACCOUNT_LEDGER, linkedRow);
    const member = rec.memberId ? epfSafeCall_(function () { return epfAdminCashBankMemberOptions(token, rec.memberId, Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd')); }, null) : null;
    const m = rec.memberId ? epfGetMemberRecord_(rec.memberId) : null;
    const history = (epfAuditHistory_()[rec.key] || []).slice().reverse();
    const requests = epfAuditRequests_().filter(function (q) { return q['Target'] === rec.key; }).reverse();
    const block = epfAuditReallocBlock_(rec), mine = (rec.bankLines || []).map(function (b) { return b.id; });
    const lineCheck = mine.length ? epfSafeCall_(function () { return epfBlList_(admin); }, []) || [] : [];
    return { success: true, related: epfAuditRelated_(all, rec), lineCheck: lineCheck.filter(function (x) { return mine.indexOf(x.id) >= 0; }), me: admin.userId, role: admin.role, second: epfLvSecond_(admin), own: epfLvOwnWork_(admin, epfAuditAcceptedBy_(rec)),
      record: { key: rec.key, flag: epfAuditFlagOf_(epfFlagIndex_(), rec), date: epfAuditFmt_(rec.date), iso: Utilities.formatDate(rec.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'), memberId: rec.memberId,
        name: m ? String(epfReadCell_(m, 'Full Name') || '') : '', amount: rec.amount, mode: rec.mode, reference: rec.reference, recordedAs: rec.recordedAs, source: epfAuditSourceLabel_(rec.sourceType),
        sourceType: rec.sourceType, journalIds: rec.journalIds, heads: rec.heads, loanAccountId: rec.loanAccountId, bankLines: rec.bankLines || [], sig: epfAuditSig_(rec) },
      journal: journal, submission: submission, receipts: receipts, shares: shares, loanTx: loanTx, loanLedger: loanLedger,
      memberNow: member && member.success ? { loans: member.loans, shares: member.shares, shareFeeDue: member.shareFeeDue, fees: member.fees, recent: member.recent } : null,
      naming: epfSafeCall_(function () { return epfAnChoices_(rec); }, null) || { can: false, why: 'The name of this payment could not be read.' },
      another: epfSafeCall_(function () { return { why: epfAnFeeOnly_(rec) ? '' : epfMmWhy_(rec), fee: epfAnFeeOnly_(rec), members: epfAnMembers_() }; }, null),
      history: history, requests: requests, canReallocate: !block, reallocBlock: block, checks: EPF_AUDIT_CHECKS_, reasons: EPF_AUDIT_REASONS_,
      ledgers: EPF_CB_IN_LEDGERS_, suggest: epfSafeCall_(function () { return epfAlSuggest_(rec); }, null), last: (epfAlLast_(rec.key) || {})['Decision'] || '',
      words: rec.entries.map(function (e) { return e.description; }).filter(function (d, i, a) { return d && a.indexOf(d) === i; }),
      members: epfSafeCall_(epfAnMembers_, []) || [], email: m && epfReadCell_(m, 'Email ID') ? epfEzMask_(epfReadCell_(m, 'Email ID')) : '',
      nowRows: epfSafeCall_(function () { const p = epfAlPicture_([rec.key].concat(rec.journalIds), []); return epfAlCompare_(p, p, rec); }, []) || [] };
  }
}

function epfAuditWrite_(admin, rec, fields) {
  epfAuditTable_();
  const name = rec.memberId ? epfSafeCall_(function () { const m = epfGetMemberRecord_(rec.memberId); return m ? String(epfReadCell_(m, 'Full Name') || '') : ''; }, '') : '';
  const id = epfNewId_('AUD');
  epfAppendRecord_(EPF_AUDIT_SHEET_, Object.assign({ 'Audit ID': id, 'Audited At': new Date(), 'Auditor': admin.userId, 'Record Key': rec.key, 'Record Date': rec.date,
    'Member ID': rec.memberId || '', 'Member Name': name, 'Amount': rec.amount, 'Recorded As': rec.recordedAs, 'Journal IDs': rec.journalIds.join(', '),
    'Bank Line': (rec.bankLines || []).map(function (b) { return b.id; }).join(', ') }, fields));
  return id;
}

// Verified – correct: the auditor ticks what was checked.
function epfAdminAuditVerify(token, key, input) {
  try { return epfAuditRun_(token, 'SECOND', function (admin) {
    const rec = epfAuditFindRecord_(admin, key), own = epfLvOwnWork_(admin, epfAuditAcceptedBy_(rec));
    if (own) throw new Error(own);
    const d = input || {};
    const ticked = (Array.isArray(d.checks) ? d.checks : []).map(String);
    const missing = EPF_AUDIT_CHECKS_.slice(0, 4).filter(function (c) { return ticked.indexOf(c.id) < 0; });
    if (missing.length) throw new Error('Tick what you checked. Still to tick: ' + missing.map(function (c) { return c.text; }).join('; ') + '. If something is not right, raise a query or reallocate instead.');
    const remark = String(d.remark || '').trim();
    if (remark.length < 10) throw new Error('Write the audit remark (at least 10 characters), for example what document you saw.');
    if (d.sig && String(d.sig) !== epfAuditSig_(rec)) throw new Error('The record changed after you opened it. Open it again.');
    if ((epfAlLast_(rec.key) || {})['Decision'] === 'FINAL') return { success: true, message: 'This record is final (Level 3) already. Nothing was changed.' };
    const id = epfAuditWrite_(admin, rec, { 'Decision': 'VERIFIED', 'Checks': EPF_AUDIT_CHECKS_.filter(function (c) { return ticked.indexOf(c.id) >= 0; }).map(function (c) { return '✓ ' + c.text; }).join('\n'), 'Remark': epfLimit_(remark, 1000, 'Remark') });
    return { success: true, message: 'Level 1: confirmed and written to the audit register (' + id + ').' };
  }); } catch (error) { return { success: false, message: error.message || 'The verification could not be saved.' }; }
}

function epfAdminAuditQuery(token, key, remarkValue) {
  try { return epfAuditRun_(token, 'SECOND', function (admin) {
    const rec = epfAuditFindRecord_(admin, key);
    const remark = String(remarkValue || '').trim();
    if (remark.length < 10) throw new Error('Write the query (at least 10 characters): what is not clear and what the office should show.');
    const id = epfAuditWrite_(admin, rec, { 'Decision': 'QUERY', 'Remark': epfLimit_(remark, 1000, 'Query') });
    return { success: true, message: 'Query ' + id + ' raised. The office answers it on this record; then verify or reallocate it.' };
  }); } catch (error) { return { success: false, message: error.message || 'The query could not be saved.' }; }
}

function epfAdminAuditAnswer(token, auditId, answerValue) {
  try { return epfAuditRun_(token, 'ADMIN', function (admin) {
    const answer = String(answerValue || '').trim();
    if (answer.length < 10) throw new Error('Write the answer (at least 10 characters).');
    const table = epfAuditTable_();
    const q = table.records.find(function (r) { return String(epfReadCell_(r, 'Audit ID')) === String(auditId || '').trim(); });
    if (!q || String(epfReadCell_(q, 'Decision')) !== 'QUERY') throw new Error('Query ' + auditId + ' was not found.');
    epfAppendRecord_(EPF_AUDIT_SHEET_, { 'Audit ID': epfNewId_('AUD'), 'Audited At': new Date(), 'Auditor': admin.userId, 'Record Key': epfReadCell_(q, 'Record Key'),
      'Record Date': epfReadCell_(q, 'Record Date'), 'Member ID': epfReadCell_(q, 'Member ID'), 'Member Name': epfReadCell_(q, 'Member Name'), 'Amount': epfReadCell_(q, 'Amount'),
      'Recorded As': epfReadCell_(q, 'Recorded As'), 'Journal IDs': epfReadCell_(q, 'Journal IDs'), 'Bank Line': epfReadCell_(q, 'Bank Line'), 'Decision': 'QUERY_ANSWERED',
      'Related Record': auditId, 'Answer': epfLimit_(answer, 1000, 'Answer'), 'Answered By': admin.userId, 'Answered At': new Date() });
    epfSetRecordFields_(table, q, { 'Answer': epfLimit_(answer, 1000, 'Answer'), 'Answered By': admin.userId, 'Answered At': new Date() });
    return { success: true, message: 'Answer saved. The auditor now verifies or reallocates the record.' };
  }); } catch (error) { return { success: false, message: error.message || 'The answer could not be saved.' }; }
}

/* ------------------------------------------------------------------ */
/* Reallocation                                                        */
/* ------------------------------------------------------------------ */

function epfAuditLines_(raw) {
  return (Array.isArray(raw) ? raw : []).map(function (x) {
    const type = String(x.type || (x.ledger ? 'LEDGER' : 'MEMBER')).toUpperCase();
    return { type: type, memberId: String(x.memberId || '').trim(), amount: epfCbRound_(x.amount), purpose: String(x.purpose || '').toUpperCase(),
      loanRef: String(x.loanRef || '').trim(), applicationId: String(x.applicationId || '').trim(), ledger: String(x.ledger || '').trim(), holdFor: String(x.holdFor || '').trim(), person: String(x.person || '').trim().slice(0, 200) };
  }).filter(function (x) { return x.memberId || x.ledger || x.amount; });
}

const EPF_AUDIT_PURPOSE_WORDS_ = { LOAN: 'loan EMI / repayment', SHARES: 'share contribution with share fee (₹105 a share)', SHARES_NOFEE: 'share contribution, fee due (₹100 a share)',
  SHARE_FEE_DUE: 'share fee due received', MEMBERSHIP_FEE: 'membership (entry) fee', PART_HOLD: 'kept as part payment for shares', FEE: 'loan processing fee', PROCFEE: 'loan processing fee', SHARE_FEE: 'share fee', DEPOSIT: 'fixed deposit', HELD_DONE: 'rest of a part payment kept earlier', TALLY_LOAN: 'loan repayment into PLAN (Tally-style)' };

function epfAuditLinesText_(lines) {
  return lines.map(function (x) {
    return epfAuditMoney_(x.amount) + ' ' + (x.type === 'LEDGER' ? x.ledger + (x.person ? ' (' + x.person + ')' : '') : (EPF_AUDIT_PURPOSE_WORDS_[x.purpose] || x.purpose) + ' – ' + x.memberId + (x.loanRef ? ' ' + x.loanRef : ''));
  }).join(' + ');
}

// The Audit Cell is never held up by how the lines are written (owner, 26-12-2026): shares that are not whole
// groups are kept as a part payment, and what is not named goes to Suspense, where it can be moved later.
function epfAuditSoft_(lines, amount) {
  const out = [], suspense = function (a) { if (a > 0.005) out.push({ type: 'LEDGER', ledger: 'Suspense Account', amount: epfCbRound_(a) }); };
  lines.forEach(function (x) {
    if (x.type === 'MEMBER' && x.purpose === 'SHARES' && x.amount % 525 !== 0) {
      if (x.amount % 500 === 0) { out.push(Object.assign({}, x, { purpose: 'SHARES_NOFEE' })); return; }
      const whole = Math.floor(x.amount / 525) * 525;
      if (whole) out.push(Object.assign({}, x, { amount: whole }));
      out.push(Object.assign({}, x, { amount: epfCbRound_(x.amount - whole), purpose: 'PART_HOLD', holdFor: 'SHARES' }));
    } else if (x.type === 'MEMBER' && x.purpose === 'MEMBERSHIP_FEE' && x.amount > 100.005) { out.push(Object.assign({}, x, { amount: 100 })); suspense(x.amount - 100); }
    else out.push(x);
  });
  suspense(amount - lines.reduce(function (t, x) { return t + x.amount; }, 0));
  // One Suspense line, one entry.
  const s = out.filter(function (x) { return x.ledger === 'Suspense Account'; });
  return s.length < 2 ? out : out.filter(function (x) { return x.ledger !== 'Suspense Account'; }).concat([Object.assign({}, s[0], { person: s.map(function (x) { return x.person; }).filter(function (n, i, a) { return n && a.indexOf(n) === i; }).join('; '), amount: epfCbRound_(s.reduce(function (t, x) { return t + x.amount; }, 0)) })]);
}

function epfAuditCheckInput_(rec, d) {
  const block = epfAuditReallocBlock_(rec);
  if (block) throw new Error(block);
  // Reason, justification and evidence are written down when given; they stop nothing.
  const category = EPF_AUDIT_REASONS_[String(d.category || '').toUpperCase()] ? String(d.category).toUpperCase() : 'OTHER';
  const justification = String(d.justification || '').trim() || 'Moved by the Audit Cell; no explanation was written.';
  const evidence = String(d.evidence || '').trim() || 'Bank line ' + rec.bankLines[0].id;
  let lines = epfAuditLines_(d.lines);
  if (!lines.length) throw new Error('Enter the new allocation (at least one line).');
  const total = epfCbRound_(lines.reduce(function (t, x) { return t + x.amount; }, 0));
  if (total - rec.amount > 0.01) throw new Error('The new allocation adds up to ' + epfAuditMoney_(total) + '; the record is ' + epfAuditMoney_(rec.amount) + '. The amount itself is not changed by a reallocation.');
  lines = epfAuditSoft_(epfAlResolve_(rec, lines, !!d.anyway), rec.amount);
  const before = rec.heads.filter(function (h) { return Math.abs(h.amount) > 0.005; }).map(function (h) { return h.account + ' ' + epfAuditMoney_(h.amount); }).join(' + ');
  return { category: category, justification: justification, evidence: evidence, lines: lines, before: before };
}

// The reallocation itself, on whatever books are open (real or a test copy).
function epfAuditReallocCore_(token, admin, key, sig, lines, requestId) {
  let rec = epfAuditFindRecord_(admin, key);
  if (sig && String(sig) !== epfAuditSig_(rec)) throw new Error('The record changed after the reallocation was prepared, so it was not carried out. Reject it and prepare it again.');
  const block = epfAuditReallocBlock_(rec);
  if (block) throw new Error(block);
  // An earlier correction of its head is put back by itself first.
  if (epfAuditPutBack_(admin, rec, requestId)) rec = epfAuditFindRecord_(admin, key);
  const bank = rec.bankLines[0];
  const mine = Object.create(null);
  [rec.key].concat(rec.journalIds, rec.sourceIds).forEach(function (t) { mine[t] = true; });
  const others = bank.tokens.filter(function (t) { return !mine[t] && !mine[epfAuditBase_(t)]; });
  const already = epfCbRound_(bank.amount - rec.amount);
  // The rest of a larger bank line that is recorded nowhere stays on the list of BankLineCheck.js.
  const why = 'Audit reallocation ' + requestId + ': the money is recorded again with the corrected allocation (' + epfAuditLinesText_(lines).slice(0, 300) + ').';
  // 1. Reverse the original through its own routine. (first = it could not be taken out: the head is corrected instead.)
  let undo;
  const loanBefore = epfAuditLoanBalances_(rec.memberId), stop = function (what, r) { const e = new Error('The original ' + what + ' could not be reversed: ' + (r && r.message || 'unknown reason')); e.first = true; e.why = r && r.message || 'unknown reason'; return e; };
  if (rec.sourceType === 'PAYMENT_INTIMATION') {
    // Later payments on the same loan stay as they are; only their balances
    // follow (owner, 26-12-2026: they must not stop a correction).
    EPF_VOID_DUPLICATE_SHIFT_ = rec.key; EPF_VOID_SHIFT_WORD_ = 'payment';
    try { undo = epfSfFree_(function () { return epfVoidVerifiedPaymentRecord(token, rec.key, 'INTIMATION', why); }); }
    finally { EPF_VOID_DUPLICATE_SHIFT_ = null; EPF_VOID_SHIFT_WORD_ = 'duplicate'; }
    if (!undo || !undo.success) throw stop('payment ' + rec.key, undo);
  } else if (rec.sourceType === 'ADMIN_RECEIPT') {
    undo = epfSfFree_(function () { return epfVoidStandaloneReceipt(token, rec.sourceId, why); });
    if (!undo || !undo.success) throw stop('receipt ' + rec.sourceId, undo);
  } else {
    try { undo = epfSfFree_(function () { return epfCbCashRemove_(token, admin, { journalId: rec.journalIds[0], reason: why }); }); } catch (error) { throw stop('entry ' + rec.key, error); }
    if (undo && undo.success === false) throw stop('entry ' + rec.key, undo);
  }
  epfCacheDirty_();
  // 2. The bank line is open again (whatever the reversal did with it).
  let tables = epfFinanceBankQueueTables_(admin.userId, false);
  let row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === bank.id; });
  if (!row) throw new Error('Bank line ' + bank.id + ' was not found after the reversal.');
  epfFinanceSetBankReconciliationRecord_(tables, row, { 'Status': 'PENDING', 'Reconciliation Decision': '', 'Matched Portal Intimation ID': '', 'Reviewed By': '', 'Reviewed At': '',
    'Notes': (bank.notes ? bank.notes + ' | ' : '') + 'Audit reallocation ' + requestId + ': ' + rec.key + ' reversed and recorded again.' });
  epfCacheDirty_();
  tables = epfFinanceBankQueueTables_(admin.userId, false);
  row = tables.records.find(function (r) { return String(epfReadCell_(r, 'Reconciliation ID') || '').trim() === bank.id; });
  // 3. Record the bank line again with the new allocation (other entries on the line stay as they are),
  // fitted to what the member's accounts can take now that the old entry is out (AuditLevels.js).
  const notes = [], day = epfCbDate_(epfReadCell_(row, 'Transaction Date')) || rec.date;
  lines = epfAlFit_(lines, Utilities.formatDate(day, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd'), notes);
  lines.map(function (x) { return x.memberId; }).filter(function (m, i, a) { return m && a.indexOf(m) === i; }).forEach(function (m) {
    const twin = epfCbAlreadyRecorded_(m, bank.reference || rec.reference, tables);
    if (twin) notes.push('Another entry of ' + m + ' has the same bank reference (' + (twin.sourceId || twin.id) + '); look whether it is the same money.');
  });
  const opts = { moved: true, idTag: '-A' + String(requestId).replace(/[^A-Za-z0-9]/g, '').slice(-8) };
  if (already > 0.01) Object.assign(opts, { alreadyTotal: already, alreadyIds: others, alreadyText: others.length ? 'other entries on this bank line, unchanged' : 'not recorded yet' });
  let res;
  try {
    res = epfCbPostLines_(token, admin, { tables: tables, row: row }, lines, ['Audit reallocation ' + requestId + ' of ' + rec.key, epfAlPersonNote_(lines)].filter(Boolean).join('. ').slice(0, 300), false, null, opts);
  } catch (error) {
    const e = new Error('The original ' + rec.key + ' was reversed, but the new allocation could not be recorded: ' + (error && error.message || error) + ' Bank line ' + bank.id + ' is open again in Cash & Bank → PNB Statement; record it there.');
    e.why = error && error.message || String(error);
    throw e;
  }
  const newIds = String(res.linked || '').split(/[,\s]+/).filter(function (x) { return x && others.indexOf(x) < 0; });
  epfCacheDirty_();
  return { rec: rec, bank: bank, undo: undo, res: res, newIds: newIds, lines: lines, notes: notes, loanText: epfAuditLoanText_(loanBefore, epfAuditLoanBalances_(rec.memberId)) + (undo && undo.laterText ? ' ' + undo.laterText : '') };
}

function epfAuditPutBack_(admin, rec, requestId) {
  let n = 0;
  rec.journalIds.forEach(function (id) {
    if (!epfHmStandings_()(id)) return;
    const input = { target: id, back: true }, before = EPF_MT_APPROVING_;
    EPF_MT_APPROVING_ = true;
    try { epfHmApply_(admin, Object.assign({ key: epfHmPlan_(input).key }, input), 'Put back before the audit reallocation ' + requestId, requestId); }
    finally { EPF_MT_APPROVING_ = before; }
    epfCacheDirty_(); n++;
  });
  return n;
}

// Records a reallocation cannot take (cash, no bank line, two bank lines): the Audit Cell corrects the head at
// once with the same routine as Admin-2 (HeadMove.js), without a second person.
let EPF_AUDIT_FINAL_ = false;
function epfAuditHeadNow_(token, admin, input) {
  if (EPF_SF_PURPOSE_ACTIONS_.concat('SHARE_COUNT').indexOf(String(input.action || '').toUpperCase()) < 0) return { success: false, message: 'This change is prepared by an administrator; the Audit Cell approves it.' };
  const reason = String(input.reason || '').trim(), said = reason.length >= 10 ? reason : ('Moved by the Audit Cell. ' + reason).trim(), req = Object.assign({}, input, { reason: said });
  let r = epfMtPrepare_(token, admin, req);
  if (!r.success && r.requestId) {
    // The same payment waits with an earlier proposal: the Audit Cell's decision takes its place.
    const old = epfMtDecide_(token, admin, r.requestId, 'REJECT', 'Replaced by the decision of the Audit Cell.');
    if (!old.success) return old;
    epfCacheDirty_(); r = epfMtPrepare_(token, admin, req);
  }
  if (!r.success) return r;
  EPF_AUDIT_FINAL_ = true;
  EPF_AL_MOVED_ = null;
  const old = String(input.target || ''), people = [String(input.memberId || ''), String(input.member || '')].filter(Boolean), was = epfSafeCall_(function () { return epfAlPicture_([old], people); }, null);
  let done;
  try { done = epfMtDecide_(token, admin, r.requestId, 'APPROVE', 'Audit Cell decision: final.'); } finally { EPF_AUDIT_FINAL_ = false; }
  epfCacheDirty_();
  const ids = EPF_AL_MOVED_ || [old], compare = done.success && was && was.found ? epfSafeCall_(function () { return epfAlCompare_(was, epfAlPicture_(ids, Object.keys(was.people)), null); }, []) || [] : [];
  return Object.assign({}, done, { requestId: r.requestId, text: r.text, compare: compare, newKeys: EPF_AL_MOVED_ || [] });
}

// "Loan into PLAN (Tally-style)" writes no balance on the Loans sheet, so for a
// member with one open loan in the portal it is recorded on that loan.
function epfAuditPortalLoans_(lines) {
  return lines.map(function (x) {
    if (x.purpose !== 'TALLY_LOAN') return x;
    const open = (epfSafeCall_(function () { return epfGetMemberLoans_(x.memberId); }, []) || []).filter(function (r) { return !epfIsApartLoan_(r); });
    return open.length === 1 ? Object.assign({}, x, { purpose: 'LOAN', loanRef: String(epfReadCell_(open[0], 'Loan Account ID') || '').trim() }) : x;
  });
}

// The whole payment is on the member's loan and stays there: only its name can change.
function epfAuditSameLoan_(rec, lines) {
  const bank = rec.bankLines && rec.bankLines[0] && epfCbDate_(rec.bankLines[0].date);
  if (bank && epfBlFar_(rec, { date: bank })) return false; // recorded again on the bank's date
  if (!rec.loanAccountId || !rec.memberId || rec.heads.some(function (h) { return Math.abs(h.amount) > 0.005 && ['Loans Receivable', 'Interest Income'].indexOf(h.account) < 0; })) return false;
  return lines.every(function (x) { return x.type !== 'LEDGER' && epfMemberIdMatches_(x.memberId, rec.memberId) && (x.purpose === 'TALLY_LOAN' || (x.purpose === 'LOAN' && (!x.loanRef || epfLoanAccountIdMatches_(x.loanRef, rec.loanAccountId)))); }) &&
    !!epfAnRow_(rec, epfAnIndex_());
}
const EPF_AUDIT_SAME_LOAN_ = 'The money stays on the same loan, so nothing has to be taken out and recorded again. Only the name changes: choose it below and press the button.';

function epfAuditLoanBalances_(memberId) {
  const out = Object.create(null);
  if (memberId) epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.filter(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId); }).forEach(function (r) {
    out[String(epfReadCell_(r, 'Loan Account ID') || '').trim()] = { principal: epfCbRound_(epfReadCell_(r, 'Outstanding Principal')), interest: epfCbRound_(epfReadCell_(r, 'Outstanding Interest')), closed: !epfLoanIsOpen_(r) };
  });
  return out;
}
function epfAuditLoanText_(a, b) {
  const say = function (x) { return epfAuditMoney_(x.principal) + ' principal + ' + epfAuditMoney_(x.interest) + ' interest'; };
  return Object.keys(b).filter(function (k) { return a[k] && (a[k].principal !== b[k].principal || a[k].interest !== b[k].interest || a[k].closed !== b[k].closed); }).map(function (k) {
    return 'Loan ' + k + ': ' + say(a[k]) + ' before, ' + say(b[k]) + ' after' + (a[k].closed && !b[k].closed ? '; the loan is open again' : '') + '.';
  }).join(' ');
}

// Runs fn on a copy of the books (nothing real changes) and returns its
// result or error and the changes it made. Works inside a dry run too.
function epfAuditSandbox_(fn) {
  const nested = typeof EPF_DRY_RUN_ !== 'undefined' && !!EPF_DRY_RUN_;
  let saved = null;
  if (nested) saved = epfAuditDrySave_();
  else epfDryRunStart_({ realRows: true });
  if (nested) epfDrySnapshot_();
  epfCacheDirty_();
  const prevSuppress = EPF_SUPPRESS_EMAIL_;
  let result = null, error = null, changes = [];
  try {
    EPF_SUPPRESS_EMAIL_ = true;
    try { result = fn(); } catch (e) { error = e; }
    try { changes = epfDryChanges_(); } catch (ignore) {}
  } finally {
    EPF_SUPPRESS_EMAIL_ = prevSuppress;
    if (nested) epfAuditDryRestore_(saved); else epfDryRunEnd_();
    epfCacheDirty_();
  }
  return { result: result, error: error, changes: changes };
}

function epfAuditDrySave_() {
  const run = EPF_DRY_RUN_;
  const books = {};
  Object.keys(run.books).forEach(function (id) {
    const b = run.books[id];
    books[id] = { book: b, name: b.name, sheets: b.sheets.slice(), state: b.sheets.map(function (s) { return { s: s, name: s.name, loaded: s.loaded, values: s.loaded ? epfDryCopy_(s.values) : null, display: s.loaded ? s.display.map(function (r) { return (r || []).slice(); }) : null }; }) };
  });
  return { books: books, snap: run.snap, emails: run.emails.length, blocked: run.blocked.length, created: run.created.length, emailsSeen: run.emailsSeen, blockedSeen: run.blockedSeen };
}

function epfAuditDryRestore_(saved) {
  const run = EPF_DRY_RUN_;
  Object.keys(run.books).forEach(function (id) { if (!saved.books[id]) delete run.books[id]; });
  Object.keys(saved.books).forEach(function (id) {
    const x = saved.books[id];
    run.books[id] = x.book; x.book.name = x.name; x.book.sheets = x.sheets;
    x.state.forEach(function (st) {
      st.s.name = st.name;
      if (st.loaded) { st.s.loaded = true; st.s.values = st.values; st.s.display = st.display; }
      // Read for the first time during the test: forget it, so it is read again from the file.
      else if (st.s.loaded && st.s.real) { st.s.loaded = false; st.s.values = []; st.s.display = []; }
    });
  });
  run.snap = saved.snap;
  run.emails.length = saved.emails; run.blocked.length = saved.blocked; run.created.length = saved.created;
  run.emailsSeen = saved.emailsSeen; run.blockedSeen = saved.blockedSeen;
}

// What a test run changed, in words an auditor reads: Journal postings by
// account, register rows added / changed.
function epfAuditChangesSummary_(changes) {
  const out = { journal: [], registers: [] };
  const acc = {};
  changes.forEach(function (c) {
    if (c.sheet === EPF_PORTAL_SHEETS.JOURNAL) {
      c.added.forEach(function (a) {
        const k = String(a.fields['Account Name'] || '');
        const x = acc[k] = acc[k] || { account: k, debit: 0, credit: 0 };
        x.debit = epfCbRound_(x.debit + (Number(a.fields['Debit']) || 0)); x.credit = epfCbRound_(x.credit + (Number(a.fields['Credit']) || 0));
      });
    }
    if (/Log$|Register$|Audit|Cleanup Requests/i.test(c.sheet) && c.sheet !== EPF_PORTAL_SHEETS.JOURNAL) return;
    if (c.added.length || c.changed.length) out.registers.push(c.sheet + ': ' + (c.added.length ? c.added.length + ' row(s) added' : '') + (c.added.length && c.changed.length ? ', ' : '') +
      (c.changed.length ? c.changed.length + ' cell(s) changed (' + c.changed.slice(0, 6).map(function (x) { return x.field + ' ' + epfDryValueText_(x.from) + ' → ' + epfDryValueText_(x.to); }).join('; ') + (c.changed.length > 6 ? '; …' : '') + ')' : ''));
  });
  out.journal = Object.keys(acc).map(function (k) { return acc[k]; }).map(function (x) { x.net = epfCbRound_(x.debit - x.credit); return x; });
  return out;
}

// Test run: carries the reallocation out on a copy of the books.
function epfAuditReallocTest_(token, admin, rec, checked) {
  if (epfAuditSameLoan_(rec, checked.lines)) return { ok: false, sameLoan: true, message: EPF_AUDIT_SAME_LOAN_ };
  const notes = [], people = [rec.memberId].concat(checked.lines.map(function (x) { return x.memberId; }));
  const x = epfAlTry_(function (lines) {
    return epfAuditSandbox_(function () {
      const out = epfAuditReallocCore_(token, admin, rec.key, epfAuditSig_(rec), lines, 'TEST-RUN');
      out.after = epfAlPicture_(out.newIds, people);
      return out;
    });
  }, rec, checked.lines, notes), t = x.t;
  checked.lines = x.lines; // what is really recorded
  return { ok: true, summary: epfAuditChangesSummary_(t.changes), loanText: t.result.loanText, newIds: t.result.newIds, message: t.result.res && t.result.res.message || '',
    lines: t.result.lines, notes: notes.concat(t.result.notes), compare: epfAlBeside_(rec, t.result.after) };
}

function epfAdminAuditReallocTest(token, input) {
  try { return epfAuditRun_(token, 'AUDITOR', function (admin) {
    const d = input || {};
    const rec = epfAuditFindRecord_(admin, d.key);
    const checked = epfAuditCheckInput_(rec, d);
    const test = epfAuditReallocTest_(token, admin, rec, checked);
    if (test.sameLoan) return { success: true, ok: false, ask: true, sameLoan: true, message: test.message, before: checked.before, after: epfAuditLinesText_(checked.lines) };
    return { success: true, ok: test.ok, loanText: test.loanText || '', message: test.ok ? 'This is the effect. Nothing is changed yet.' : 'It could not be recorded like this: ' + test.message + ' Nothing was changed.',
      before: checked.before, after: epfAuditLinesText_(test.lines || checked.lines), summary: test.summary || null, compare: test.compare || [], notes: test.notes || [], detail: test.message };
  }); } catch (error) { return epfAlRefused_(error, 'The test run could not be made.'); }
}

// What the approver (and later the member) reads.
function epfAuditChangeText_(rec, checked) {
  const b = rec.bankLines[0];
  return epfAuditMoney_(rec.amount) + ' received on ' + epfAuditFmt_(rec.date) + (rec.reference ? ' (bank reference ' + rec.reference + ')' : '') + ', PNB statement line ' + b.id + '. ' +
    'Was recorded as: ' + rec.recordedAs + ' (' + checked.before + '; ' + rec.journalIds.join(', ') + '). ' +
    'Now recorded as: ' + epfAuditLinesText_(checked.lines) + '. The original entry is reversed and the money recorded again under the correct heads; the amount and the bank line do not change.';
}

// The Audit Cell's reallocation is final (owner, 22-12-2026): checked on a
// copy of the books, then carried out at once with no second approval and no
// email to the member. It is still logged in Member Cleanup Requests (action
// REALLOCATE, reviewed by "Audit Cell – final") so the member sees it under
// Corrections and Clean-up Audit lists it.
function epfAdminAuditReallocate(token, input) {
  try { return epfAuditRun_(token, 'AUDITOR', function (admin) {
    const d = input || {};
    const rec = epfAuditFindRecord_(admin, d.key);
    if (d.sig && String(d.sig) !== epfAuditSig_(rec)) throw new Error('The record changed after you opened it. Open it again.');
    const checked = epfAuditCheckInput_(rec, d);
    const block = epfAuditReallocBlock_(rec);
    if (block) throw new Error(block);
    const table = epfMtReqTable_();
    table.records.filter(function (r) { return String(epfReadCell_(r, 'Action')) === 'REALLOCATE' && String(epfReadCell_(r, 'Target')) === rec.key; }).forEach(function (r) {
      if (String(epfReadCell_(r, 'Status')) === 'APPROVING') throw new Error('This record is being moved at this moment (' + epfReadCell_(r, 'Request ID') + '). Open it again in a minute.');
      if (String(epfReadCell_(r, 'Status')) === 'PENDING_APPROVAL') epfSetRecordFields_(table, r, { 'Status': 'REJECTED', 'Reviewed By': epfAuditWho_(admin), 'Reviewed At': new Date(), 'Review Note': 'Replaced by the decision of the Audit Cell.', 'Result': 'Not carried out.' });
    });
    // Tested on a copy first: a known reason to stop is reported before anything is written.
    const test = epfAuditReallocTest_(token, admin, rec, checked);
    if (test.sameLoan) return { success: false, ask: true, sameLoan: true, message: test.message };
    if (!test.ok) throw new Error('It could not be recorded like this, so nothing was changed: ' + test.message);
    const name = rec.memberId ? epfSafeCall_(function () { const m = epfGetMemberRecord_(rec.memberId); return m ? String(epfReadCell_(m, 'Full Name') || '') : ''; }, '') : '';
    const id = epfNewId_('MCR');
    const text = epfAuditChangeText_(rec, checked);
    const reason = EPF_AUDIT_REASONS_[checked.category] + '. ' + checked.justification + ' Evidence: ' + checked.evidence + ' · Audit Cell decision by ' + admin.userId + ' (' + id + ', final)';
    const details = { target: rec.key, memberId: rec.memberId, key: epfAuditSig_(rec), lines: checked.lines, category: checked.category, justification: checked.justification, evidence: checked.evidence };
    epfAppendRecord_(EPF_MT_REQ_SHEET_, { 'Request ID': id, 'Prepared At': new Date(), 'Prepared By': admin.userId, 'Member ID': rec.memberId || '', 'Member Name': name,
      'Action': 'REALLOCATE', 'Target': rec.key, 'Loan Account ID': checked.lines.map(function (x) { return x.loanRef; }).filter(Boolean).join(', '), 'Amount': rec.amount,
      'Details': JSON.stringify(details), 'What Will Change': text, 'Reason': epfLimit_(reason, 2000, 'Reason'), 'Status': 'APPROVING',
      'Reviewed By': 'Audit Cell – final (' + admin.userId + ')', 'Reviewed At': new Date(), 'Review Note': 'Audit Cell decision: final, no second approval.', 'Audit Status': 'OPEN' });
    let result;
    const prevSuppress = EPF_SUPPRESS_EMAIL_, prevApproving = EPF_MT_APPROVING_;
    EPF_SUPPRESS_EMAIL_ = true; EPF_MT_APPROVING_ = true;
    try {
      result = epfAuditReallocApply_(token, admin, details, reason, id, true);
    } catch (error) {
      result = { success: false, message: error.message || String(error) };
    } finally { EPF_SUPPRESS_EMAIL_ = prevSuppress; EPF_MT_APPROVING_ = prevApproving; }
    const ok = !!(result && result.success !== false);
    epfCacheDirty_();
    const fresh = epfMtReqTable_();
    const row = fresh.records.find(function (r) { return String(epfReadCell_(r, 'Request ID')) === id; });
    if (row) epfSetRecordFields_(fresh, row, { 'Status': ok ? 'DONE' : 'FAILED', 'Result': String(result && result.message || (ok ? 'Done.' : 'Failed.')).slice(0, 2000) });
    if (!ok) {
      epfAuditWrite_(admin, rec, { 'Decision': 'REALLOCATION_FAILED', 'Reason Category': EPF_AUDIT_REASONS_[checked.category], 'Justification': checked.justification, 'Evidence': checked.evidence,
        'New Allocation': epfAuditLinesText_(checked.lines), 'Request ID': id, 'Result': String(result && result.message || '').slice(0, 1000) });
      return { success: false, requestId: id, message: 'Not carried out: ' + (result && result.message || 'unknown reason') };
    }
    return { success: true, requestId: id, newKeys: result.newIds || [], compare: test.compare || [], notes: test.notes || [], message: 'Done. ' + (result.message || '') };
  }); } catch (error) { return epfAlRefused_(error, 'The reallocation could not be carried out.'); }
}

// Called by epfMtReqPreview_ (prepare and approval check).
function epfAuditReallocPreview_(token, input) {
  const admin = epfRequireAdmin_(token);
  const rec = epfAuditFindRecord_(admin, input.target);
  const checked = epfAuditCheckInput_(rec, input);
  return { memberId: rec.memberId, amount: rec.amount, loan: checked.lines.map(function (x) { return x.loanRef; }).filter(Boolean).join(', '), key: epfAuditSig_(rec), text: epfAuditChangeText_(rec, checked) };
}

// Called by epfAdminDecideCleanup when a second administrator approves.
function epfAuditReallocApply_(token, admin, details, reason, requestId, alreadyTested) {
  if (!EPF_MT_APPROVING_) throw new Error('A reallocation is carried out only by the Audit Cell (final) or when a second administrator approves one prepared earlier.');
  const rec = epfAuditFindRecord_(admin, details.target);
  const checked = epfAuditCheckInput_(rec, details);
  // Checked once more on a copy just before it is done, so it cannot stop half-way for a known reason.
  const test = alreadyTested ? { ok: true } : epfAuditReallocTest_(token, admin, rec, checked);
  if (!test.ok) throw new Error('Checked again on a copy before carrying it out, and it would stop: ' + test.message + ' Nothing was changed.');
  const out = epfAuditReallocCore_(token, admin, details.target, details.key, checked.lines, requestId);
  epfCacheDirty_();
  const asNow = epfAuditLinesText_(out.lines), one = out.lines.map(function (x) { return x.memberId; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
  epfAuditWrite_(admin, rec, { 'Decision': 'REALLOCATED', 'Reason Category': EPF_AUDIT_REASONS_[checked.category], 'Justification': checked.justification, 'Evidence': checked.evidence,
    'New Allocation': asNow, 'Request ID': requestId, 'Related Record': out.newIds.join(', '), 'Result': String(out.res.message || '').slice(0, 1000) });
  out.newIds.forEach(function (nid) {
    epfAuditWrite_(admin, { key: nid, date: rec.date, memberId: one.length === 1 && one[0] ? one[0] : '', amount: rec.amount, recordedAs: rec.recordedAs + (rec.memberId ? ' – ' + rec.memberId : ''), journalIds: [], bankLines: rec.bankLines }, {
      'Decision': 'NEW_FROM_REALLOCATION', 'Request ID': requestId, 'Related Record': rec.key, 'Reason Category': EPF_AUDIT_REASONS_[checked.category], 'New Allocation': asNow });
  });
  return { success: true, newIds: out.newIds, message: 'Reallocated: ' + rec.key + ' reversed' + (out.undo && out.undo.reversalJournalId ? ' (' + out.undo.reversalJournalId + ')' : '') + ' and recorded again as ' + asNow + ' – ' + out.newIds.join(', ') + '.' + (out.notes.length ? ' Note: ' + out.notes.join(' ') : '') + (out.loanText ? ' ' + out.loanText : '') };
}

/* ------------------------------------------------------------------ */
/* Waiting for approval (owner, 23-12-2026: what the second            */
/* administrator approves "can be performed by the audit cell")        */
/* ------------------------------------------------------------------ */
// The Audit Cell gives the second approval as well as a second administrator.
// It never prepares a change and never gives a first approval. The recovery
// notice is not here: a letter of the Society, signed by an administrator.

// How the person who decided is written in the records.
function epfAuditWho_(admin) { return admin.role === 'AUDITOR' ? 'Audit Cell (' + admin.userId + ')' : admin.userId; }

// Two sign-ins of one person (same email or mobile number) are not two people. The owner allows the Audit Cell the
// mobile number of an administrator (26-12-2026): with its own User ID and its own email it is another person.
function epfAuditSamePerson_(idA, idB) {
  const find = function (id) { return epfAdminRows_().records.find(function (r) { return String(epfReadCell_(r, 'User ID') || epfReadCell_(r, 'Email ID')).trim().toUpperCase() === String(id || '').trim().toUpperCase(); }); };
  const a = find(idA), b = find(idB);
  if (!a || !b) return false;
  const mail = function (r) { return String(epfReadCell_(r, 'Email ID') || '').trim().toLowerCase(); };
  const mobile = function (r) { const d = String(epfReadCell_(r, 'Mobile Number') || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
  if (mail(a) && mail(b)) {
    if (mail(a) === mail(b)) return true;
    if (a !== b && (epfIsAuditorRecord_(a) || epfIsAuditorRecord_(b))) return false;
  }
  return !!(mobile(a) && mobile(a) === mobile(b));
}
function epfAuditOtherPerson_(admin, firstBy) {
  if (admin.role === 'AUDITOR' && epfAuditSamePerson_(admin.userId, firstBy)) throw new Error('The Audit Cell sign-in and ' + firstBy + ' have the same email or mobile number in Users & Access. Give the Audit Cell an email of its own there. The person who prepared or first approved it cannot also give the second approval.');
}

// Special provision requests that already have the first approval.
function epfAuditSpecials_() {
  if (!epfFindSheet_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS)) return { waiting: [], done: [] };
  const v = function (r, f) { return String(epfReadCell_(r, f) == null ? '' : epfReadCell_(r, f)).trim(); };
  const all = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_APPLICATIONS, false).records.filter(function (r) { return Number(epfReadCell_(r, 'Special Approvals Needed')) >= 2 && v(r, 'Special First Approved By'); });
  const out = function (r) {
    const id = v(r, 'Member ID'), m = epfSafeCall_(function () { return epfGetMemberRecord_(id); }, null);
    return { id: v(r, 'Application ID'), memberId: id, name: m ? String(epfReadCell_(m, 'Full Name') || '') : '', loanType: v(r, 'Loan Type'), requested: Number(epfReadCell_(r, 'Requested Loan Amount')) || 0,
      outstanding: Number(epfReadCell_(r, 'Existing Loan Outstanding at Application')) || 0, reason: v(r, 'Special Loan Justification'), firstBy: v(r, 'Special First Approved By'), firstAt: epfAuditFmt_(epfParseLoanDate_(epfReadCell_(r, 'Special First Approved At'))),
      firstAmount: Number(epfReadCell_(r, 'Special First Approved Amount')) || 0, firstReason: v(r, 'Special First Approval Remarks'), status: v(r, 'Special Loan Status').toUpperCase(),
      amount: Number(epfReadCell_(r, 'Special Loan Approved Amount')) || 0, by: v(r, 'Special Loan Approved By'), at: epfAuditFmt_(epfParseLoanDate_(epfReadCell_(r, 'Special Loan Approved At'))) };
  };
  const decided = function (r) { return ['APPROVED', 'DECLINED'].indexOf(v(r, 'Special Loan Status').toUpperCase()) >= 0; };
  return { waiting: all.filter(function (r) {
    return !decided(r) && ['pendingsocietyscrutiny', 'verified', 'processing'].indexOf(epfNormalize_(epfLoanApplicationStatusCanonical_(epfReadCell_(r, 'Application Status')))) >= 0;
  }).map(out), done: all.filter(decided).slice(-10).map(out).reverse() };
}

// The list: prepared changes and special provision requests, and who decided the latest ones.
function epfAdminAuditApprovals(token) {
  try {
    return epfAuditRun_(token, 'ANY', function (admin) {
      const all = epfFindSheet_(EPF_MT_REQ_SHEET_) ? epfReadTable_(EPF_MT_REQ_SHEET_, false).records.map(epfMtReqOut_).reverse() : [], specials = epfAuditSpecials_();
      // Shown in place of the buttons when the Audit Cell would be refused (epfAuditOtherPerson_).
      if (admin.role === 'AUDITOR') {
        all.forEach(function (x) { if (x.canDecide && epfAuditSamePerson_(admin.userId, x['Prepared By'])) x.blocked = epfLvSameText_(x['Prepared By']); });
        specials.waiting.forEach(function (x) { if (epfAuditSamePerson_(admin.userId, x.firstBy)) x.blocked = epfLvSameText_(x.firstBy); });
      }
      return epfClientSafe_({ success: true, me: admin.userId, role: admin.role, waiting: all.filter(function (x) { return x.canDecide; }), done: all.filter(function (x) { return !x.canDecide; }).slice(0, 20), specials: specials });
    });
  } catch (error) { return { success: false, message: error.message || 'The list could not be read.' }; }
}

// Second approval (or refusal) of a special provision request by the Audit Cell.
function epfAdminAuditDecideSpecial(token, applicationId, decision, amount, remarks) {
  try {
    return epfAuditRun_(token, 'AUDITOR', function (admin) {
      const id = String(applicationId || '').trim(), x = epfAuditSpecials_().waiting.find(function (s) { return s.id === id; });
      if (!x) throw new Error('This request is not waiting for a second approval. An administrator gives the first approval, or it is already decided.');
      epfAuditOtherPerson_(admin, x.firstBy);
      const d = String(decision || '').toUpperCase();
      if (d === 'APPROVE') return epfSwDecided_(token, id, d, epfAdminApproveSpecialLoanException(token, id, amount, remarks));
      if (d === 'DECLINE') return epfSwDecided_(token, id, d, epfAdminDeclineSpecialLoanException(token, id, remarks));
      throw new Error('Choose Approve or Decline.');
    });
  } catch (error) { return { success: false, message: error.message || 'The decision could not be recorded.' }; }
}

// The full register (newest first), for the screen and CSV.
function epfAdminAuditRegister(token) {
  try {
    return epfAuditRun_(token, 'ANY', function () {
      if (!epfFindSheet_(EPF_AUDIT_SHEET_)) return { success: true, rows: [] };
      return { success: true, rows: epfReadTable_(EPF_AUDIT_SHEET_, false).records.map(epfAuditRowOut_).reverse() };
    });
  } catch (error) { return { success: false, message: error.message || 'The audit register could not be read.' }; }
}
