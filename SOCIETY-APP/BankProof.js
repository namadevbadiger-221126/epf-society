/**
 * A member's payment is accepted only when the bank statement shows it (owner,
 * 26-12-2026: "any payment intimation received by the member, the same will be
 * allowed to only for confirming with the reconciliation").
 *
 * - epfBpCheck_ : is this payment in the uploaded PNB statement? By its bank
 *   reference, else a line with the same amount near the date, which the
 *   administrator has to choose.
 * - epfBpRequire_ : called by every routine that accepts a member's payment. Without
 *   a bank line it stops and says what to do (upload the statement up to the date,
 *   choose the line, correct the amount). Never call a routine that accepts a payment
 *   around it.
 * - epfBpLink_ : the bank line is reconciled with the payment at once.
 * - Same bank reference on several entries (epfBpGroups_): parts of ONE payment when
 *   they add up to the bank line, recorded twice when they come to more. The second
 *   is settled in one place, epfAdminSettleSameReference.
 * Cash & Bank records a payment from a statement line: it runs inside epfBpFrom_.
 */

let EPF_BP_LINE_ = '';

function epfBpFrom_(bankRowId, fn) {
  const before = EPF_BP_LINE_;
  EPF_BP_LINE_ = String(bankRowId || '').trim() || before;
  try { return fn(); } finally { EPF_BP_LINE_ = before; }
}

function epfBpTidy_(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function epfBpRefOk_(ref) { return ref.length >= 8 && /\d{6}/.test(ref); }
function epfBpBase_(id) { return String(id || '').trim().toUpperCase().replace(/-S\d+$/, ''); }
function epfBpLineText_(s) { return epfPayDay_(s.date) + ', ' + epfPayRupees_(s.amount) + (s.reference || s.narration ? ', ' + String(s.reference || s.narration).slice(0, 60) : ''); }

// The uploaded statement (money in) and how far it goes, read once for a call.
function epfBpBook_(userId) {
  const tables = epfFinanceBankQueueTables_(userId, false), info = epfPnbStatementMonths_(tables), all = epfCbStatementRows_(tables).filter(function (s) { return s.direction === 'CREDIT'; });
  const copies = Object.create(null);
  // A line uploaded twice counts once, also before the copy is set aside.
  const lines = all.filter(function (s) {
    const k = s.date.getTime() + '|' + s.amount + '|' + epfBpTidy_(s.reference || s.narration);
    const other = (copies[k] || []).find(function (o) { return o.batch !== s.batch && epfBankLineSame_(o.facts, s.facts); });
    (copies[k] = copies[k] || []).push(s);
    if (!other) return true;
    if (other.status === 'PENDING' && s.status !== 'PENDING') other.linked = other.linked || s.linked;
    return false;
  });
  const given = Object.create(null), refs = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (r) {
    const id = epfBpBase_(epfReadCell_(r, 'Intimation ID')), ref = epfBpTidy_(epfReadCell_(r, 'UPI Transaction ID / UTR'));
    if (epfBpRefOk_(ref)) (refs[ref] = refs[ref] || []).push(id);
    [epfReadCell_(r, 'Bank Line'), epfReadCell_(r, 'Upload Reference')].forEach(function (x) { const k = String(x || '').trim(); if (k && id) (given[k] = given[k] || {})[id] = true; });
  });
  [[EPF_PORTAL_SHEETS.MEMBER_REQUESTS, 'Request ID'], [EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, 'Application ID']].forEach(function (p) {
    epfReadTable_(p[0], false).records.forEach(function (r) { const k = String(epfReadCell_(r, 'Bank Line') || '').trim(); if (k) (given[k] = given[k] || {})[epfBpBase_(epfReadCell_(r, p[1]))] = true; });
  });
  return { tables: tables, lines: lines, given: given, refs: refs, covered: info.coveredToIso ? epfCbDate_(info.coveredToIso) : null, coveredTo: info.coveredTo || '', nextFrom: info.nextFrom, entries: epfCbJournalEntries_().filter(function (e) { return e.move.PNB > 0.005; }) };
}

// What is already in the books for a bank line.
function epfBpUsed_(book, line, exceptId) {
  const ids = Object.create(null), ref = epfBpTidy_(line.reference), text = epfBpTidy_(line.narration), own = epfBpBase_(exceptId);
  String(line.linked || '').split(/[,\s]+/).forEach(function (x) { if (x) { ids[x.toUpperCase()] = true; ids[epfBpBase_(x)] = true; } });
  Object.keys(book.given[line.id] || {}).forEach(function (x) { ids[x] = true; });
  const list = book.entries.filter(function (e) {
    const src = String(e.sourceId || '').toUpperCase(), base = epfBpBase_(src);
    if (own && base === own) return false;
    if (ids[e.id.toUpperCase()] || ids[src] || ids[base] || src.indexOf('BANKROW-' + line.id.toUpperCase()) === 0) return true;
    const r = epfBpTidy_(e.reference);
    return epfBpRefOk_(r) && (r === ref || text.indexOf(r) >= 0);
  });
  return { entries: list, total: epfCbRound_(list.reduce(function (t, e) { return t + e.move.PNB; }, 0)),
    names: list.map(function (e) { return epfBpBase_(e.sourceId) || e.id; }).filter(function (x, i, a) { return a.indexOf(x) === i; }) };
}

function epfBpLinesOf_(book, reference) {
  const ref = epfBpTidy_(reference);
  return epfBpRefOk_(ref) ? book.lines.filter(function (s) { return epfBpTidy_(s.reference) === ref || epfBpTidy_(s.narration).indexOf(ref) >= 0; }) : [];
}

// x: { id, amount, date, reference, mode, uploadReference }
// state FOUND, CHOOSE, DIFFERS, USED, NEED_STATEMENT, NOT_IN_BANK, OLD or CASH.
function epfBpCheck_(book, x) {
  const amount = Number(x.amount) || 0, date = epfCbDate_(x.date);
  const out = function (state, text, line, extra) { return Object.assign({ state: state, text: text, line: line ? line.id : '', lineText: line ? epfBpLineText_(line) : '', upto: book.coveredTo, choices: [] }, extra || {}); };
  if (epfNormalize_(x.mode) === 'cash') return out('CASH', 'It is checked in the Cash Book, not in the bank statement.');
  const free = function (s) { return epfCbRound_(s.amount - epfBpUsed_(book, s, x.id).total); };
  const made = x.uploadReference ? book.lines.find(function (s) { return s.id === String(x.uploadReference).trim(); }) : null;
  const same = made ? [made] : epfBpLinesOf_(book, x.reference), open = same.filter(function (s) { return free(s) >= amount - 0.01; });
  const own = x.id, near = function (s) { return date ? Math.abs(s.date - date) : 0; };
  if (open.length) {
    const s = open.slice().sort(function (a, b) { return Math.abs(a.amount - amount) - Math.abs(b.amount - amount) || near(a) - near(b); })[0], more = epfCbRound_(free(s) - amount);
    return out('FOUND', 'Bank line: ' + epfBpLineText_(s) + '.' + (more > 0.01 ? ' The bank line has ' + epfPayRupees_(more) + ' more than this payment. That part stays open in Cash & Bank.' : ''), s, { more: more > 0.01 ? more : 0 });
  }
  if (same.length) {
    const s = same.slice().sort(function (a, b) { return near(a) - near(b); })[0], used = epfBpUsed_(book, s, x.id);
    if (used.total < 0.01) return out('DIFFERS', 'The bank received ' + epfPayRupees_(s.amount) + ' with this reference (' + epfPayDay_(s.date) + '), but this payment says ' + epfPayRupees_(amount) + '. Correct the amount before accepting.', s);
    return out('USED', 'The bank line with this reference (' + epfBpLineText_(s) + ') is already in the books as ' + used.names.join(', ') + ' (' + epfPayRupees_(used.total) + '). Accepting this payment would count the same money twice.', s, { recorded: used.names, members: used.entries.map(function (e) { return e.memberId; }) });
  }
  const days = function (s, n) { return date && Math.abs(s.date - date) <= n * 86400000 + 3600000; };
  // A line that carries the bank reference of another member's payment is not offered.
  const others = function (s) { return [epfBpTidy_(s.reference)].concat(s.narration.match(/\d{12}/g) || []).some(function (x) { return (book.refs[x] || []).some(function (id) { return id !== epfBpBase_(own); }); }); };
  const larger = [], exact = book.lines.filter(function (s) {
    if (s.status !== 'PENDING' || !days(s, 7) || others(s)) return false;
    const left = free(s);
    if (Math.abs(left - amount) < 0.01) return true;
    if (left > amount) larger.push(s);
    return false;
  });
  const pick = function (list) { return list.sort(function (a, b) { return near(a) - near(b); }).slice(0, 8).map(function (s) { return { id: s.id, reference: s.reference || 'Bank line ' + epfPayDay_(s.date), text: epfBpLineText_(s) + (s.reference && s.narration ? ' · ' + s.narration.slice(0, 80) : ''), exact: Math.abs(free(s) - amount) < 0.01 }; }); };
  const choices = pick(exact).concat(pick(larger));
  const noRef = epfBpRefOk_(epfBpTidy_(x.reference)) ? 'Its bank reference is not in the bank statement' : 'It has no complete bank reference';
  if (exact.length) return out('CHOOSE', noRef + ', but the statement has ' + (exact.length === 1 ? 'a line' : exact.length + ' lines') + ' of the same amount near this date. Compare with the receipt and choose the line before accepting.', null, { choices: choices });
  if (date && date < EPF_CB_BOOK_START_) return out('OLD', 'This payment is dated before 01-10-2026. That money is in the Tally balances already, so it is not accepted here again.');
  if (!book.covered || !date || book.covered.getTime() < date.getTime() + EPF_PAY_MATCH_DAYS_ * 86400000) return out('NEED_STATEMENT', (book.covered ? 'The bank statement is uploaded up to ' + book.coveredTo + ' and this payment is not in it yet.' : 'No bank statement is uploaded yet.') +
    ' Upload the statement' + (date ? ' up to ' + epfPayDay_(new Date(date.getTime() + EPF_PAY_MATCH_DAYS_ * 86400000)) : '') + '. The payment can be accepted when it is found there.', null, { choices: choices });
  return out('NOT_IN_BANK', noRef + ', and no bank line of the same amount is open within 7 days. The statement is uploaded up to ' + book.coveredTo + '. Ask the member to correct it, or reject it.', null, { choices: choices });
}

function epfBpOf_(row) {
  const amount = Number(epfReadCell_(row, 'Total Amount')) || Number(epfReadCell_(row, 'Payment Amount')) || 0;
  return { id: epfReadCell_(row, 'Intimation ID') || epfReadCell_(row, 'Request ID'), amount: amount, date: epfReadCell_(row, 'Payment Date') || epfReadCell_(row, 'Request Date'),
    reference: epfReadCell_(row, 'UPI Transaction ID / UTR'), mode: epfReadCell_(row, 'Payment Mode'), uploadReference: epfReadCell_(row, 'Upload Reference') };
}

// The payment as the administrator corrected it (e). How it was paid stays what was
// submitted: calling a bank payment "Cash" does not take it past the bank.
function epfBpEdited_(row, e) {
  const x = epfBpOf_(row);
  return e ? Object.assign(x, { amount: Number(e.amount) || 0, date: e.paymentDate || x.date, reference: e.reference || x.reference }) : x;
}

function epfBpOfPlan_(rec, plan) {
  const mode = rec.isInt ? epfReadCell_(rec.parent, 'Payment Mode') : (epfTransactionDetails_(rec.parent) || {}).paymentMode;
  return Object.assign(epfBpOf_(rec.parent), { amount: plan.amount, date: plan.paymentDate, reference: plan.reference, mode: mode });
}

function epfBpOfApplication_(a) {
  return { id: epfReadCell_(a, 'Application ID'), amount: Number(epfReadCell_(a, 'Payment Amount')) || 0, date: epfReadCell_(a, 'Payment Date'), reference: epfReadCell_(a, 'Payment Reference'), mode: epfReadCell_(a, 'Payment Mode') };
}

// For the review page of one payment.
function epfBpContext_(admin, rec, original) {
  try { return epfClientSafe_(epfBpCheck_(epfBpBook_(admin.userId), epfBpOfPlan_(rec, original))); }
  catch (error) { return { state: 'NEED_STATEMENT', text: 'The bank statement could not be read: ' + (error.message || error), choices: [] }; }
}

// Stops the acceptance when the bank does not show the payment. Gives back the
// bank line to reconcile (null for cash, or when Cash & Bank works on the line itself).
function epfBpRequire_(admin, x, chosen) {
  if (EPF_BP_LINE_) return null;
  let book;
  if (epfNormalize_(x.mode) === 'cash') return null;
  try { book = epfBpBook_(admin.userId); }
  catch (error) { throw new Error('Not accepted: the bank statement could not be read (' + (error.message || error) + '). A payment is accepted only when the bank statement shows it.'); }
  const want = String(chosen || '').trim();
  if (want) {
    const s = book.lines.find(function (l) { return l.id === want; });
    if (!s) throw new Error('Not accepted: the chosen bank line was not found. Open the payment again.');
    const used = epfBpUsed_(book, s, x.id);
    if (epfCbRound_(s.amount - used.total) < (Number(x.amount) || 0) - 0.01) throw new Error('Not accepted: the chosen bank line (' + epfBpLineText_(s) + ') ' + (used.total > 0 ? 'is already in the books as ' + used.names.join(', ') : 'is less than this payment') + '.');
    return { book: book, line: s };
  }
  const c = epfBpCheck_(book, x);
  if (c.state !== 'FOUND') { const stop = new Error('Not accepted: ' + c.text); stop.choices = c.choices; throw stop; }
  return { book: book, line: book.lines.find(function (l) { return l.id === c.line; }) };
}

// After the acceptance: the bank line is reconciled when it is used in full.
function epfBpLink_(admin, hit, id, source) {
  if (!hit) return '';
  try {
    const where = { INTIMATION: [EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, 'Intimation ID'], REQUEST: [EPF_PORTAL_SHEETS.MEMBER_REQUESTS, 'Request ID'], NEW_MEMBERSHIP: [EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, 'Application ID'] }[String(source || '').toUpperCase()];
    if (where) {
      const table = epfEnsureColumns_(where[0], ['Bank Line']), row = table.records.find(function (r) { return String(epfReadCell_(r, where[1])).trim() === String(id).trim(); });
      if (row) epfSetRecordFields_(table, row, { 'Bank Line': hit.line.id });
    }
    return epfBpReconcile_(admin, hit.line.id, id);
  } catch (error) { return ' The bank line ' + hit.line.id + ' could not be reconciled (' + (error.message || error) + '): link it in Cash & Bank → PNB Statement.'; }
}

function epfBpReconcile_(admin, lineId, id) {
  const book = epfBpBook_(admin.userId), line = book.lines.find(function (l) { return l.id === lineId; });
  if (!line) return '';
  if (id) (book.given[lineId] = book.given[lineId] || {})[epfBpBase_(id)] = true;
  const used = epfBpUsed_(book, line, ''), left = epfCbRound_(line.amount - used.total);
  if (Math.abs(left) > 0.01) return left > 0 ? ' The bank line of ' + epfPayRupees_(line.amount) + ' has ' + epfPayRupees_(left) + ' left: record it in Cash & Bank → PNB Statement.' : '';
  const members = used.entries.map(function (e) { return e.memberId; }).filter(function (m, i, a) { return m && a.indexOf(m) === i; });
  epfCbMarkRow_(book.tables, line.row, admin, 'MATCHED_BOOK', used.names.join(', '), 'Reconciled when the payment was accepted: ' + used.names.join(', ') + '. Nothing new posted.', { 'Member ID': members.join(', ') });
  epfCbWriteLog_(admin.userId, { 'Action': 'BANK_LINK', 'Bank Row ID': line.id, 'Journal Entry ID': used.names.join(', '), 'Amount': line.amount, 'Note': 'Reconciled on acceptance.' });
  return ' The bank line of ' + epfPayDay_(line.date) + ' is reconciled with it.';
}

/* ---------------- Payment Verification: what the bank says ---------------- */

function epfBpView_(admin, rows, history) {
  const waiting = rows.filter(function (r) { return ['PENDING', 'CORRECTION_REQUESTED'].indexOf(String(r['Verification Status'] || '')) >= 0; });
  const view = { upto: '', nextFrom: '', problem: '', counts: {}, checks: {}, groups: [] };
  let book;
  try { book = epfBpBook_(admin.userId); } catch (error) { view.problem = 'The bank statement could not be read: ' + (error.message || error) + '. No payment can be accepted until it can be read.'; }
  if (!book) return view;
  view.upto = book.coveredTo; view.nextFrom = book.nextFrom ? String(book.nextFrom).split('-').reverse().join('-') : '';
  waiting.forEach(function (r) {
    const c = epfBpCheck_(book, epfBpOf_(r));
    view.checks[r._Source + '|' + (r['Intimation ID'] || r['Request ID'])] = c;
    if (r['Verification Status'] === 'PENDING') view.counts[c.state] = (view.counts[c.state] || 0) + 1;
  });
  const names = epfPnNames_();
  view.groups = epfBpGroups_(book, history);
  view.groups.forEach(function (g) { g.items.forEach(function (i) { i.name = names[i.memberId] || ''; }); });
  return view;
}

/* ------------------ Several entries with one bank reference ------------------ */

function epfBpActive_(row) { return ['VERIFIED', 'POSTED'].indexOf(String(row.status || '').toUpperCase()) >= 0 && epfNormalize_(row.mode) !== 'cash'; }

function epfBpGroups_(book, history) {
  const by = Object.create(null);
  (history || []).forEach(function (row) {
    const ref = epfBpTidy_(row.reference);
    if (!epfBpActive_(row) || String(row.reference || '').replace(/\D/g, '').length < 6) return;
    (by[ref] = by[ref] || []).push(row);
  });
  return Object.keys(by).filter(function (k) { return by[k].length > 1; }).map(function (k) { return epfBpGroup_(book, k, by[k]); });
}

function epfBpGroup_(book, ref, rows) {
  const ids = rows.map(function (r) { return String(r.bankLine || '').trim(); }).filter(Boolean);
  const lines = book.lines.filter(function (s) { return ids.indexOf(s.id) >= 0 || (epfBpRefOk_(ref) && (epfBpTidy_(s.reference) === ref || epfBpTidy_(s.narration).indexOf(ref) >= 0)); });
  const total = epfCbRound_(rows.reduce(function (t, r) { return t + (Number(r.amount) || 0); }, 0)), bank = epfCbRound_(lines.reduce(function (t, s) { return t + s.amount; }, 0));
  const list = rows.map(function (r) { return epfPayRupees_(r.amount) + ' ' + r.category; }).join(' + ');
  const last = rows.reduce(function (m, r) { const d = epfCbDate_(r.date); return d && (!m || d > m) ? d : m; }, null);
  let state, text;
  if (lines.length && total <= bank + 0.01) {
    state = 'PARTS';
    text = 'One bank amount of ' + epfPayRupees_(bank) + ' (' + lines.map(function (s) { return epfPayDay_(s.date); }).join(', ') + ') recorded for ' + rows.length + ' purposes: ' + list + '. This is not a duplicate; nothing has to be removed.' + (bank - total > 0.01 ? ' ' + epfPayRupees_(bank - total) + ' of the bank amount is not in this list.' : '');
  } else if (lines.length) {
    state = 'DOUBLE';
    text = 'The bank received ' + epfPayRupees_(bank) + ' with this reference, but ' + epfPayRupees_(total) + ' is recorded: ' + list + '. ' + epfPayRupees_(total - bank) + ' is recorded too much.';
  } else if (!book.covered || !last || book.covered.getTime() < last.getTime() + EPF_PAY_MATCH_DAYS_ * 86400000) {
    state = 'NEED_STATEMENT';
    text = 'Recorded with one bank reference: ' + list + '. Whether this is one payment in parts or the same money twice can be told only from the bank. ' + (book.coveredTo ? 'The statement is uploaded up to ' + book.coveredTo + '. ' : '') + 'Upload the bank statement first; remove nothing before that.';
  } else {
    state = 'NOT_IN_BANK';
    text = 'Recorded with one bank reference: ' + list + '. The bank statement (uploaded up to ' + book.coveredTo + ') has no line with this reference.';
  }
  return { reference: ref, state: state, text: text, bank: bank, total: total, lines: lines.map(epfBpLineText_), keys: rows.map(epfBpKey_), stay: state === 'DOUBLE' ? epfBpSuggest_(rows, bank) : [],
    items: rows.map(function (r) { return { key: epfBpKey_(r), id: r.id, source: r.source, memberId: r.memberId, date: epfCbDate_(r.date) ? epfPayDay_(epfCbDate_(r.date)) : '', category: r.category, amount: r.amount, receipts: r.receiptNumber, fromBank: r.bankLine || '' }; }) };
}

function epfBpKey_(r) { return String(r.source || '').toUpperCase() + '|' + String(r.id || ''); }

// The entries that make up the bank amount: the member's own payment before one the
// office made from the bank line, before an office receipt.
function epfBpSuggest_(rows, bank) {
  if (rows.length > 10) return [];
  const worth = function (r) { return r.source === 'RECEIPT' ? 3 : r.bankLine ? 1.5 : 1; };
  let best = null;
  for (let m = 1; m < (1 << rows.length); m++) {
    const set = rows.filter(function (r, i) { return m & (1 << i); });
    if (Math.abs(set.reduce(function (t, r) { return t + (Number(r.amount) || 0); }, 0) - bank) > 0.01) continue;
    const cost = set.reduce(function (t, r) { return t + worth(r); }, 0) / set.length;
    if (!best || cost < best.cost) best = { cost: cost, keys: set.map(epfBpKey_) };
  }
  return best ? best.keys : [];
}

// The one place where a real double entry is settled: what is not kept is taken out
// through its own routine; the bank line is reconciled with what stays.
function epfAdminSettleSameReference(token, reference, stay, reason) {
  try {
    const admin = epfRequireAdmin_(token), why = epfLimit_(String(reason || '').trim(), 500, 'Reason'), keep = (stay || []).map(String);
    if (why.length < 10) throw new Error('Enter at least 10 characters explaining why the entry is removed.');
    const book = epfBpBook_(admin.userId), group = epfBpGroups_(book, epfPaymentTransactionHistory_('')).find(function (g) { return g.reference === epfBpTidy_(reference); });
    if (!group) throw new Error('These entries were settled meanwhile. Open the payment list again.');
    if (group.state === 'PARTS' || group.state === 'NEED_STATEMENT') throw new Error(group.text);
    const stays = group.items.filter(function (i) { return keep.indexOf(i.key) >= 0; }), out = group.items.filter(function (i) { return keep.indexOf(i.key) < 0; });
    const total = epfCbRound_(stays.reduce(function (t, i) { return t + i.amount; }, 0));
    if (!out.length) throw new Error('Choose the entry that has to be removed.');
    if (group.state === 'DOUBLE' && !stays.length) throw new Error('The bank received ' + epfPayRupees_(group.bank) + ': at least one entry has to stay.');
    if (group.state === 'DOUBLE' && total > group.bank + 0.01) throw new Error('What stays comes to ' + epfPayRupees_(total) + ', more than the ' + epfPayRupees_(group.bank) + ' the bank received.');
    const text = 'Same money recorded twice (bank reference ' + group.reference + ')' + (stays.length ? '; kept: ' + stays.map(function (i) { return i.id; }).join(', ') : '') + '. ' + why, done = [], failed = [];
    out.forEach(function (i) {
      let r;
      if (i.source === 'RECEIPT') r = epfSfFree_(function () { return epfVoidStandaloneReceipt(token, i.id, text); });
      else {
        // The bank proves that this is the extra entry, so it may be taken out from between later loan entries.
        EPF_VOID_DUPLICATE_SHIFT_ = group.state === 'DOUBLE' && Math.abs(total - group.bank) < 0.01 ? i.id : null;
        try { r = epfSfFree_(function () { return epfVoidVerifiedPaymentRecord(token, i.id, i.source, text); }); } finally { EPF_VOID_DUPLICATE_SHIFT_ = null; }
      }
      if (r && r.success) done.push(i.id); else failed.push(i.id + ': ' + (r && r.message || 'no answer'));
    });
    let linked = '';
    if (done.length && !failed.length && stays.length) linked = epfSafeCall_(function () {
      return epfBpGroupLines_(admin, stays).map(function (l) { return epfBpReconcile_(admin, l, ''); }).join('');
    }, '') || '';
    if (!done.length) throw new Error('Nothing was removed. ' + failed.join(' '));
    return { success: !failed.length, done: done, message: 'Removed: ' + done.join(', ') + '. ' + (stays.length ? 'Kept: ' + stays.map(function (i) { return i.id; }).join(', ') + '.' : '') + linked + (failed.length ? ' Not removed: ' + failed.join(' ') : '') };
  } catch (error) { return { success: false, message: error.message || 'The case could not be settled.' }; }
}

function epfBpGroupLines_(admin, stays) {
  const book = epfBpBook_(admin.userId), rows = epfPaymentTransactionHistory_('').filter(function (r) { return stays.some(function (i) { return i.key === epfBpKey_(r); }); }), out = [];
  rows.forEach(function (r) { book.lines.forEach(function (s) { if (s.id === r.bankLine || epfBpLinesOf_(book, r.reference).indexOf(s) >= 0) if (out.indexOf(s.id) < 0) out.push(s.id); }); });
  return out;
}

/* ------------- Refused, removed or sent back although the bank has it ------------- */

// v: { code, text, act } for a payment that is not in the books.
function epfBpRefused_(book, row, others) {
  const status = epfNormalize_(epfReadCell_(row, 'Verification Status')), by = String(epfReadCell_(row, 'Voided By') || epfReadCell_(row, 'Correction Requested By') || epfReadCell_(row, 'Verified By') || '').trim();
  const at = epfReadCell_(row, 'Voided At') || epfReadCell_(row, 'Correction Requested At') || epfReadCell_(row, 'Verification Date'), why = String(epfReadCell_(row, 'Void Reason') || epfReadCell_(row, 'Verification Remarks') || '').trim();
  const word = status === 'rejected' ? 'Rejected' : status === 'correctionrequested' ? 'Sent back to the member' : 'Removed after it was accepted';
  const head = word + (by ? ' by ' + by : '') + (at ? ' on ' + epfPayDay_(at) : '') + (why ? '. Reason given: “' + why.slice(0, 200) + '”' : '. No reason is written') + '. ';
  const c = epfBpCheck_(book, epfBpOf_(row)), mixed = others && others.length ? ' Two payments had this number then, so the decision may have been meant for the other one.' : '';
  const say = function (code, text, act) { return { code: code, text: head + text + (code === 'MONEY' || code === 'CHECK' ? mixed : ''), act: act || '' }; };
  if (c.state === 'FOUND') return say('MONEY', 'But the money is in the bank (' + c.lineText + ') and is not in the books. ' + (status === 'rejected' ? 'Reopen it, then accept it.' : status === 'correctionrequested' ? 'Take it back for review, then accept it.' : 'Record it from the bank line in Cash & Bank.'), status === 'rejected' || status === 'correctionrequested' ? 'REOPEN' : 'BANK');
  if (c.state === 'USED') {
    const own = (c.members || []).some(function (m) { return epfMemberIdMatches_(m, epfReadCell_(row, 'Member ID')); });
    return own ? say('RIGHT', 'Right: the same money is in the books as ' + c.recorded.join(', ') + '.') : say('CHECK', 'The bank line of this payment is in the books as ' + c.recorded.join(', ') + ' for ' + (c.members.join(', ') || 'another account') + '. Look at the receipt.');
  }
  if (c.state === 'DIFFERS') return say('CHECK', c.text.replace(' Correct the amount before accepting.', ' It is not in the books.'), status === 'rejected' ? 'REOPEN' : '');
  if (c.state === 'CHOOSE') return say('CHECK', 'The bank has an open line of the same amount near this date (' + c.choices[0].text + '). Compare it with the receipt.', status === 'rejected' ? 'REOPEN' : '');
  if (c.state === 'NOT_IN_BANK') return say('RIGHT', 'The bank statement (up to ' + book.coveredTo + ') does not show this money.');
  if (c.state === 'NEED_STATEMENT') return say('WAIT', 'It cannot be checked yet: upload the bank statement for its date.');
  return say('INFO', c.text);
}

// Every rejected or removed payment (not only those that shared a number) whose
// money is in the bank and not in the books.
function epfBpRefusedList_(book, skip) {
  const out = { looked: 0, waiting: 0, rows: [] };
  epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (r) {
    const status = epfNormalize_(epfReadCell_(r, 'Verification Status')), note = String(epfReadCell_(r, 'Verification Remarks') || '') + ' ' + String(epfReadCell_(r, 'Void Reason') || ''), date = epfCbDate_(epfReadCell_(r, 'Payment Date'));
    if (['rejected', 'voidedafterverification'].indexOf(status) < 0 || skip.indexOf(r._rowNumber) >= 0 || !date || date < EPF_CB_BOOK_START_) return;
    // Taken back by the portal itself or by the PNB reset: their bank line is in Cash & Bank already.
    if (/^Withdrawn automatically|PNB reset|Same money recorded twice/i.test(note.trim())) return;
    if (book.lines.some(function (s) { return s.id === String(epfReadCell_(r, 'Upload Reference') || '').trim(); })) return;
    const v = epfBpRefused_(book, r, []);
    out.looked++;
    if (v.code === 'WAIT') out.waiting++;
    if (v.code === 'MONEY' || v.code === 'CHECK') out.rows.push({ row: r, v: v });
  });
  return out;
}

// The list of them for Payment Verification, with the member's name.
function epfAdminRefusedPayments(token) {
  try {
    const admin = epfRequireAdmin_(token), book = epfBpBook_(admin.userId), list = epfBpRefusedList_(book, []), names = epfPnNames_();
    return epfClientSafe_({ success: true, looked: list.looked, waiting: list.waiting, upto: book.coveredTo, rows: list.rows.map(function (x) {
      const r = x.row, member = epfPnId_(r, 'Member ID'), proof = String(epfReadCell_(r, 'Payment Proof URL') || '');
      return { id: epfPnId_(r), memberId: member, name: names[member] || '', category: String(epfReadCell_(r, 'Payment Category') || ''), date: epfPayDay_(epfReadCell_(r, 'Payment Date')), amount: Number(epfReadCell_(r, 'Total Amount')) || 0,
        reference: String(epfReadCell_(r, 'UPI Transaction ID / UTR') || ''), proof: /^https?:\/\//i.test(proof) ? proof : '', code: x.v.code, text: x.v.text, act: x.v.act };
    }) });
  } catch (error) { return { success: false, message: error.message || 'The refused payments could not be checked.' }; }
}

/* -------------------- Member card, opened from any list -------------------- */

function epfBpMemberOf_(key) {
  const k = String(key || '').trim().toUpperCase();
  if (!k) return null;
  const rows = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records, col = ['Tally Share Ledger', 'Tally Loan Ledger', 'Tally FD Ledger', 'Tally Festival Loan Ledger', 'SPAN Number', 'PLAN Number', 'FIXD Number', 'FLAN Number'];
  const bare = k.replace(/^(SPAN|PLAN|FIXD|FLAN)-(?=\d)/, 'CS').replace(/^(SPAN|PLAN|FIXD|FLAN)-(?=CLM)/, '');
  return rows.find(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), k); }) ||
    rows.find(function (r) { return col.some(function (c) { return String(epfReadCell_(r, c) || '').trim().toUpperCase() === k; }); }) ||
    rows.find(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), bare); }) || null;
}

// Tally ledger names of the members, so that a ledger name on a line can be pressed.
function epfAdminMemberLedgers(token) {
  try {
    return epfAuditRun_(token, 'ANY', function () {
      const names = {};
      epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.forEach(function (r) {
        const id = String(epfReadCell_(r, 'Member ID') || '').trim();
        if (id) Object.keys(EPF_MEMBER_TALLY_LEDGER_COLUMNS_).forEach(function (k) { const n = String(epfReadCell_(r, EPF_MEMBER_TALLY_LEDGER_COLUMNS_[k]) || '').trim(); if (n.length > 3) names[n.toUpperCase()] = id; });
      });
      return { success: true, names: names };
    });
  } catch (error) { return { success: false, names: {}, message: error.message || '' }; }
}

// Read only: who the member is, what the member holds and owes, latest payments.
function epfAdminMemberCard(token, key) {
  try {
    return epfAuditRun_(token, 'ANY', function (admin) {
      const m = epfBpMemberOf_(key);
      if (!m) throw new Error('No member was found for “' + String(key || '').slice(0, 80) + '”.');
      const id = String(epfReadCell_(m, 'Member ID')).trim(), today = epfParseLoanDate_(new Date()), entries = epfCbJournalEntries_(), num = function (v) { return epfCbRound_(Number(v) || 0); };
      const shares = Number((epfSafeCall_(function () { return epfShareBalance_(id); }, {}) || {}).shares) || 0;
      const loans = epfGetMemberLoans_(id).map(function (loan) {
        const ref = String(epfReadCell_(loan, 'Loan Account ID') || '').trim(), d = epfSafeCall_(function () { return epfLoanDueSnapshot_(id, loan, today); }, null);
        return { ref: ref, type: String(epfReadCell_(loan, 'Loan Type') || 'Loan'), principal: num(d ? d.principal : epfReadCell_(loan, 'Outstanding Principal')), interest: num(d ? d.interest : epfReadCell_(loan, 'Outstanding Interest')), emi: num(d && d.emi || epfReadCell_(loan, 'EMI Amount')),
          overdue: num(d && d.scheduledEmiArrears), months: (d && d.missedEmiMonths || []).join(', '), close: num(d ? (d.payableWithoutPenalty != null ? d.payableWithoutPenalty : d.totalDue) : 0), bulk: epfLoanIsBulk_(loan) };
      });
      const fees = (epfSafeCall_(function () { return epfSmartPaymentOptions_(id, today).fees; }, []) || []).filter(function (f) { return !f.alreadySubmitted; }).map(function (f) { return { id: f.applicationId, amount: num(f.amount) }; });
      let book = null; try { book = epfBpBook_(admin.userId); } catch (ignore) {}
      const linked = Object.create(null);
      if (book) book.lines.forEach(function (s) { if (s.status !== 'PENDING') String(s.linked || '').split(/[,\s]+/).forEach(function (x) { if (x) linked[epfBpBase_(x)] = true; }); });
      const waiting = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.filter(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), id) && ['pending', 'correctionrequested'].indexOf(epfNormalize_(epfReadCell_(r, 'Verification Status'))) >= 0; }).map(function (r) {
        return { id: String(epfReadCell_(r, 'Intimation ID')), date: epfPayDay_(epfReadCell_(r, 'Payment Date')), amount: num(epfReadCell_(r, 'Total Amount')), reference: String(epfReadCell_(r, 'UPI Transaction ID / UTR') || ''), bank: book ? epfBpCheck_(book, epfBpOf_(r)).text : '' };
      });
      return epfClientSafe_({ success: true, member: { id: id, name: String(epfReadCell_(m, 'Full Name') || '').trim(), status: String(epfReadCell_(m, 'Membership Status') || '').trim(), mobile: String(epfReadCell_(m, 'Mobile Number') || '').trim(), office: String(epfMemberFieldValue_(m, ['Office / Regional Office', 'Office', 'Regional Office']) || '').trim(), designation: String(epfReadCell_(m, 'Designation') || '').trim() },
        shares: shares, shareValue: shares * 100, shareFeeDue: num(epfSafeCall_(function () { return epfShareFeeDueOf_(id); }, 0)), loans: loans, fees: fees, waiting: waiting,
        held: num((epfSafeCall_(function () { return epfPpList_(id); }, []) || []).reduce(function (t, p) { return t + (Number(p.held) || 0); }, 0)),
        recent: epfCbRecentReceipts_(entries, id, function (e) { return !!(linked[epfBpBase_(e.sourceId)] || linked[e.id.toUpperCase()] || /^BANKROW-/i.test(e.sourceId)); }, 8), asOf: epfPayDay_(today), auditor: admin.role === 'AUDITOR' });
    });
  } catch (error) { return { success: false, message: error.message || 'The member could not be read.' }; }
}
