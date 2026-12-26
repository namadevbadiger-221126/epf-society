/**
 * Members' shares to check (owner, 26-12-2026).
 *
 * A member's shares = opening shares on the Members sheet + the share register
 * from then on. Two mistakes made the figure too high:
 *  - the PNB reset took a new member's joining payment out of the books but left
 *    its shares standing, so they were counted again when the bank line was
 *    recorded again (the reset now takes them along, PnbReset.js);
 *  - an opening share balance that Tally does not have, for example on a member
 *    who joined after 30-09-2026.
 * This file lists every member concerned with the present and the correct figure,
 * puts a joining payment back when its bank line comes again, and carries out
 * the corrections a second person approved (Member Cleanup Requests, action
 * SHARE_COUNT; the Audit Cell at once). Nothing is corrected by itself.
 */
const EPF_SC_SHEET_ = 'Share Count Corrections';
const EPF_SC_HEADERS_ = ['Correction ID', 'Corrected At', 'Request ID', 'Member ID', 'Member Name', 'Shares Before', 'Shares After', 'What Was Corrected', 'Before', 'Corrected By', 'Reason', 'Journal Entry ID'];

function epfScApp_(text) { const m = String(text || '').match(/New membership application\s+([^;|\s]+)/i); return m ? m[1] : ''; }
function epfScReceiptApp_(text) { const m = String(text || '').match(/Application ID:\s*([^;|\s]+)\s*\|\s*New membership payment/i); return m ? m[1] : ''; }
function epfScBase_(sourceId) { return String(sourceId || '').trim().replace(/-R\d+$/, ''); }
function epfScLive_(row) { return ['', 'verified', 'approved', 'posted'].indexOf(epfNormalize_(epfReadCell_(row, 'Verification Status'))) >= 0; }
function epfScIsOut_(row) { return /withdraw|refund|redeem/.test(epfNormalize_(epfReadCell_(row, 'Transaction Type'))); }
function epfScCredit_(e, account) { return epfCbRound_(e.heads.reduce(function (t, h) { return h.account === account ? t + (h.side === 'Cr' ? h.amount : -h.amount) : t; }, 0)); }
function epfScWords_(n) { return n.toLocaleString('en-IN') + ' share' + (n === 1 ? '' : 's'); }

// The joining payments whose shares stand in the share register, by application.
function epfScJoins_(statement) {
  const apps = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records, entries = epfCbJournalEntries_(), out = [];
  const app = Object.create(null), books = Object.create(null);
  apps.forEach(function (a) { app[String(epfReadCell_(a, 'Application ID') || '').trim()] = a; });
  entries.forEach(function (e) { if (e.sourceType === 'NEW_MEMBERSHIP_PAYMENT') books[epfScBase_(e.sourceId)] = e; });
  epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, false).records.forEach(function (r) {
    const id = epfScApp_(epfReadCell_(r, 'Remarks'));
    if (!id || !epfScLive_(r)) return;
    const a = app[id] || {}, j = { app: id, row: r, id: String(epfReadCell_(r, 'Transaction ID') || '').trim(), memberId: String(epfReadCell_(r, 'Member ID') || '').trim(), shares: Number(epfReadCell_(r, 'Number of Shares')) || 0,
      amount: epfCbRound_(Number(epfReadCell_(a, 'Payment Amount')) || 0), ref: epfCbDigits_(epfReadCell_(a, 'Payment Reference')), cash: /cash/i.test(String(epfReadCell_(a, 'Payment Mode') || '')), date: epfCbDate_(epfReadCell_(a, 'Payment Date')), books: books[id] || null };
    j.again = epfScAgain_(j, entries, statement || []);
    // Without a readable reference: the same shares within a week of joining are probably the same money.
    if (!j.again && !j.books && !j.cash && j.date) j.again = j.maybe = entries.find(function (e) { return e.sourceType !== 'NEW_MEMBERSHIP_PAYMENT' && e.move.PNB > 0.005 && epfMemberIdMatches_(e.memberId, j.memberId) && Math.abs(e.date - j.date) <= 7 * 86400000 && Math.abs(epfScCredit_(e, 'Share Capital') - j.shares * 100) < 0.01; }) || null;
    out.push(j);
  });
  return out;
}

// The same money in the books a second time: the entry carries the bank
// reference of the joining payment, or hangs on the bank line that does.
function epfScAgain_(j, entries, statement) {
  if (j.ref.length < 8) return null;
  const line = statement.find(function (s) { return s.direction === 'CREDIT' && s.linked && epfSfRefHit_(j.ref, s); }), on = line ? line.linked.split(/[,\s]+/) : [];
  return entries.find(function (e) {
    return e.sourceType !== 'NEW_MEMBERSHIP_PAYMENT' && e.move.PNB > 0.005 && (!e.memberId || epfMemberIdMatches_(e.memberId, j.memberId)) && epfScCredit_(e, 'Share Capital') > 0 &&
      (epfCbDigits_(e.reference) === j.ref || on.indexOf(e.id) >= 0 || on.indexOf(e.sourceId) >= 0 || on.indexOf(String(e.sourceId).replace(/-S\d+$/, '')) >= 0);
  }) || null;
}

// The joining shares and receipts stop counting; the rows stay for the history.
function epfScAside_(who, applicationId, note) {
  const fields = function (r, status) { return Object.assign({ 'Verification Status': status, 'Remarks': String(epfReadCell_(r, 'Remarks') || '') + ' | ' + note }, { 'Void Reason': note, 'Voided By': who, 'Voided At': new Date() }); };
  const shares = epfPrTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, ['Transaction ID', 'Verification Status', 'Remarks', 'Void Reason', 'Voided By', 'Voided At']);
  epfPrBulkSet_(shares, shares.records.filter(function (r) { return epfScLive_(r) && epfScApp_(epfReadCell_(r, 'Remarks')) === applicationId; }).map(function (r) { return { row: r, fields: fields(r, 'VOIDED_AFTER_VERIFICATION') }; }));
  const receipts = epfPrTable_(EPF_PORTAL_SHEETS.RECEIPTS, ['Receipt Number', 'Verification Status', 'Accounting Status', 'Remarks', 'Void Reason', 'Voided By', 'Voided At']);
  epfPrBulkSet_(receipts, receipts.records.filter(function (r) { return epfScLive_(r) && epfScReceiptApp_(epfReadCell_(r, 'Remarks')) === applicationId; }).map(function (r) { return { row: r, fields: Object.assign(fields(r, 'VOIDED'), { 'Accounting Status': 'REVERSED' }) }; }));
}

// The joining payment of a member, taken out by the PNB reset, that this bank
// line is: its application, else null.
function epfScJoinOfLine_(s) {
  if (!s || s.direction !== 'CREDIT') return null;
  const entries = epfCbJournalEntries_();
  return epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.find(function (a) {
    const id = String(epfReadCell_(a, 'Application ID') || '').trim();
    return id && epfNormalize_(epfReadCell_(a, 'Payment Intimation Status')) === 'verified' && Math.abs((Number(epfReadCell_(a, 'Payment Amount')) || 0) - s.amount) < 0.01 && epfSfRefHit_(epfCbDigits_(epfReadCell_(a, 'Payment Reference')), s) &&
      !entries.some(function (e) { return e.sourceType === 'NEW_MEMBERSHIP_PAYMENT' && epfScBase_(e.sourceId) === id; });
  }) || null;
}

// Puts it back: the same receipts and shares count again, the money is posted
// again and the bank line is linked. Returns { journalId, text } or null.
function epfScRestore_(admin, tables, s) {
  const a = epfScJoinOfLine_(s);
  if (!a) return null;
  const id = String(epfReadCell_(a, 'Application ID')).trim(), member = String(epfReadCell_(a, 'Approved Member ID') || epfReadCell_(a, 'Member ID') || '').trim();
  const receipts = epfPrTable_(EPF_PORTAL_SHEETS.RECEIPTS, ['Receipt Number', 'Verification Status', 'Accounting Status', 'Accounting Reference', 'Remarks', 'Void Reason', 'Voided By', 'Voided At']);
  const mine = receipts.records.filter(function (r) { return epfScReceiptApp_(epfReadCell_(r, 'Remarks')) === id; });
  if (Math.abs(mine.reduce(function (t, r) { return t + (Number(epfReadCell_(r, 'Amount')) || 0); }, 0) - s.amount) > 0.01) return null;
  const known = epfGetMemberRecord_(member) ? member : '';
  const journalId = epfPostReceiptJournal_('NEW_MEMBERSHIP_PAYMENT', id, mine, s.amount, epfReadCell_(a, 'Payment Mode'), epfReadCell_(a, 'Payment Reference'), known, '', id, admin.userId);
  const note = 'Joining payment put back from the bank statement (' + journalId + ')';
  const back = function (r, more) { return { row: r, fields: Object.assign({ 'Verification Status': 'VERIFIED', 'Remarks': String(epfReadCell_(r, 'Remarks') || '') + ' | ' + note, 'Void Reason': '', 'Voided By': '', 'Voided At': '' }, more || {}) }; };
  epfPrBulkSet_(receipts, mine.map(function (r) { return back(r, { 'Accounting Status': 'POSTED', 'Accounting Reference': journalId }); }));
  const shares = epfPrTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, ['Transaction ID', 'Verification Status', 'Remarks', 'Void Reason', 'Voided By', 'Voided At']);
  const own = shares.records.filter(function (r) { return epfScApp_(epfReadCell_(r, 'Remarks')) === id; });
  if (!own.some(epfScLive_)) epfPrBulkSet_(shares, own.slice(0, 1).map(function (r) { return back(r); }));
  epfCbMarkRow_(tables, s.row, admin, 'MATCHED_BOOK', journalId, 'Joining payment of the member put back (application ' + id + ')', { 'Member ID': known });
  epfCbWriteLog_(admin.userId, { 'Action': 'JOINING_PAYMENT_BACK', 'Bank Row ID': s.id, 'Journal Entry ID': journalId, 'Account': 'Punjab National Bank', 'Amount': s.amount, 'Received From / Paid To': known || id, 'Note': note });
  return { journalId: journalId, text: 'Joining payment of ' + (known || id) + ' put back; its shares count once.' };
}

// After a bank line was recorded by any screen: when it was the joining money of
// a member and stands now as other shares, the joining shares stop counting.
function epfScAfterLine_(admin, row) {
  epfSafeCall_(function () {
    if (epfNormalize_(epfReadCell_(row, 'Statement Debit/Credit')) === 'debit') return;
    const s = { reference: String(epfReadCell_(row, 'Reference') || ''), narration: String(epfReadCell_(row, 'Narration') || ''), direction: 'CREDIT', linked: String(epfReadCell_(row, 'Matched Portal Intimation ID') || '') };
    const shares = epfReadTable_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, false).records;
    if (!shares.some(function (r) { return epfScApp_(epfReadCell_(r, 'Remarks')) && epfScLive_(r); })) return;
    epfScJoins_([s]).forEach(function (j) {
      if (!j.books && j.again && !j.maybe && epfSfRefHit_(j.ref, s)) epfScAside_(admin.userId, j.app, 'The same joining money was recorded again from the bank statement as ' + (j.again.sourceId || j.again.id) + ', so these shares are not counted twice');
    });
  }, null);
}

/* ------------------------------------------------------------------ */
/* The list                                                            */
/* ------------------------------------------------------------------ */
// One item for each member: present figure, correct figure, and each reason with
// what corrects it (key) or, without a key, what to look at.
function epfScItems_(admin) {
  const S = EPF_PORTAL_SHEETS, statement = epfSafeCall_(function () { return epfCbStatementRows_(epfFinanceBankQueueTables_(admin.userId, false)); }, []) || [];
  const joins = epfScJoins_(statement), of = Object.create(null), day = epfRsDay_, m = epfRsMoney_;
  const item = function (id) {
    const k = String(id).toUpperCase();
    if (of[k]) return of[k];
    const rec = epfGetMemberRecord_(id) || {}, b = epfShareBalance_(id), joined = epfCbDate_(epfReadCell_(rec, 'Date of Admission'));
    return of[k] = { memberId: String(epfReadCell_(rec, 'Member ID') || id).trim(), name: String(epfReadCell_(rec, 'Full Name') || '').trim(), joined: joined ? day(joined) : '', joinedAt: joined, now: b.shares, opening: b.openingShares, causes: [] };
  };
  joins.forEach(function (j) {
    if (!j.memberId || j.cash) return;
    const again = j.again ? (j.again.sourceId || j.again.id) + ' of ' + day(j.again.date) : '';
    if (j.again && !j.books) item(j.memberId).causes.push({ key: 'JOIN:' + j.app, less: j.shares, sure: !j.maybe, text: 'The ' + epfScWords_(j.shares) + ' of the joining payment ' + (j.maybe ? 'are probably' : 'are') + ' counted twice: once from joining, and once more from the bank line recorded again (' + again + ').', fix: (j.maybe ? 'The bank references differ, so check first. ' : '') + 'Count them once. No money moves.' });
    else if (j.again) item(j.memberId).causes.push({ key: 'BOTH:' + j.app, less: Math.round(epfScCredit_(j.again, 'Share Capital') / 100), sure: true, text: 'The joining money of ' + m(j.amount) + ' stands in the books twice: as the joining payment and as ' + again + '.', fix: 'Take out ' + (j.again.sourceId || j.again.id) + '; the joining payment stays and is linked to the bank line.' });
    else if (!j.books) item(j.memberId).causes.push({ key: '', less: 0, text: 'The ' + epfScWords_(j.shares) + ' from joining count, but the joining payment' + (j.amount ? ' of ' + m(j.amount) : '') + ' is not in the books at present.', fix: 'Cash & Bank → PNB Statement → Record all lines puts it back when its bank line is uploaded. The shares are then counted once.' });
  });
  epfMismatchCases_().filter(function (c) { return c.type === 'SHARE'; }).forEach(function (c) {
    const x = item(c.memberId), portal = Math.round(c.portalValue / 100), tally = epfCbRound_(c.tallyValue / 100), whole = Number.isInteger(tally) && tally >= 0, late = x.joinedAt && x.joinedAt >= EPF_CB_BOOK_START_ && !tally;
    x.causes.push({ key: whole ? 'OPENING' : '', target: whole ? tally : null, less: whole && x.opening ? portal - tally : 0, sure: !!late,
      text: 'Opening shares at 30-09-2026 are entered as ' + portal.toLocaleString('en-IN') + ' (' + m(c.portalValue) + '). ' + (late ? 'The member joined only on ' + x.joined + ', so there can be none.' : tally ? 'Tally has ' + m(c.tallyValue) + '.' : 'Tally has no shares for this Member ID. Check first whether the member’s Tally ledger is under another name or ID.') + (x.opening ? '' : ' It is not counted at present, because its date is missing.'),
      fix: whole ? 'Set the opening to ' + tally.toLocaleString('en-IN') + '.' : 'Tally’s amount is not whole ₹100 shares: decide it in Mismatch & Duplicate Review (Share opening).' });
  });
  // The register against the money of the books, from 01-10-2026. Look only.
  const register = Object.create(null), books = Object.create(null), byApp = Object.create(null), wrong = Object.create(null);
  joins.forEach(function (j) { byApp[j.app] = j.memberId; });
  epfReadTable_(S.SHARE_TRANSACTIONS, false).records.forEach(function (r) {
    const id = String(epfReadCell_(r, 'Member ID') || '').trim().toUpperCase(), d = epfCbDate_(epfReadCell_(r, 'Transaction Date')), n = Number(epfReadCell_(r, 'Number of Shares')) || 0, total = epfReadCell_(r, 'Total Amount');
    if (!id || !d || d < EPF_CB_BOOK_START_ || !epfScLive_(r)) return;
    register[id] = (register[id] || 0) + (epfScIsOut_(r) ? -n : n) * 100;
    if (total !== '' && total != null && Math.abs(Math.abs(Number(total)) - Math.abs(n) * 100) > 0.5) (wrong[id] = wrong[id] || []).push(day(d) + ': ' + epfScWords_(n) + ' for ' + m(Number(total)));
  });
  epfCbJournalEntries_().forEach(function (e) {
    if (e.date < EPF_CB_BOOK_START_ || EPF_PR_TALLY_SOURCE_.test(e.sourceType || '') && e.sourceType !== 'TALLY_SPLIT_CORRECTION') return;
    const id = String(e.memberId || (e.sourceType === 'NEW_MEMBERSHIP_PAYMENT' ? byApp[epfScBase_(e.sourceId)] : '') || '').toUpperCase(), v = epfScCredit_(e, 'Share Capital');
    if (id && v) books[id] = epfCbRound_((books[id] || 0) + v);
  });
  Object.keys(wrong).forEach(function (id) { item(id).causes.push({ key: '', less: 0, text: 'Number of shares and amount do not fit: ' + wrong[id].slice(0, 4).join('; ') + '. Each share is ₹100.', fix: 'Correct the head of that receipt, or ask the Audit Cell.' }); });
  Object.keys(Object.assign({}, register, books)).forEach(function (id) {
    const known = of[id] ? of[id].causes.reduce(function (t, c) { return t + (/^JOIN:/.test(c.key) ? c.less * 100 : 0); }, 0) : 0;
    const waiting = joins.some(function (j) { return j.memberId.toUpperCase() === id && !j.books && !j.again; });
    const diff = epfCbRound_((register[id] || 0) - known - (books[id] || 0));
    if (Math.abs(diff) > 0.5 && !waiting) item(id).causes.push({ key: '', less: 0, text: 'From 01-10-2026 the share register has ' + m(epfCbRound_((register[id] || 0) - known)) + ', the money of the books ' + m(books[id] || 0) + '.', fix: 'Look at the member’s entries in Member Portfolio and Member-wise Transactions; nothing is corrected from here.' });
  });
  return Object.keys(of).map(function (k) {
    const x = of[k];
    x.correct = x.now - x.causes.reduce(function (t, c) { return t + (c.key ? c.less : 0); }, 0);
    return x;
  }).filter(function (x) { return x.causes.length; }).sort(function (a, b) {
    const rank = function (x) { return x.causes.some(function (c) { return c.key && c.sure; }) ? 0 : x.causes.some(function (c) { return c.key; }) ? 1 : 2; };
    return rank(a) - rank(b) || Math.abs(b.now - b.correct) - Math.abs(a.now - a.correct) || a.name.localeCompare(b.name);
  });
}

function epfAdminShareCheck(token) {
  try {
    return epfAuditRun_(token, 'ANY', function (admin) {
      const rows = epfScItems_(admin).map(function (x) {
        return { memberId: x.memberId, name: x.name, joined: x.joined, now: x.now, correct: x.correct, waiting: epfMtOpenCorrection_('SHARE_COUNT', x.memberId, []),
          causes: x.causes.map(function (c) { return { key: c.key, sure: !!c.sure, less: c.less, text: c.text, fix: c.fix }; }) };
      });
      return epfClientSafe_({ success: true, rows: rows });
    });
  } catch (error) { return { success: false, message: error.message || 'The shares could not be checked.' }; }
}

/* ------------------------------------------------------------------ */
/* One member's correction                                             */
/* ------------------------------------------------------------------ */
// input: { target: Member ID, to: 'OPENING,JOIN:<application>' (the ticked reasons) }
function epfScPlan_(admin, input) {
  const id = String(input.target || '').trim(), want = String(input.to || '').split(',').map(function (k) { return k.trim(); }).filter(Boolean);
  const x = epfScItems_(admin).find(function (y) { return y.memberId.toUpperCase() === id.toUpperCase(); });
  if (!x) throw new Error('The shares of ' + id + ' need no correction any more. Load the list again.');
  const picks = x.causes.filter(function (c) { return c.key && want.indexOf(c.key) >= 0; });
  if (!picks.length) throw new Error('Tick what is to be corrected.');
  if (picks.length !== want.length) throw new Error('One of the ticked reasons is already put right. Load the list again.');
  const after = x.now - picks.reduce(function (t, c) { return t + c.less; }, 0), words = function (n) { return n.toLocaleString('en-IN') + ' = ' + epfRsMoney_(n * 100); };
  return { memberId: x.memberId, name: x.name, now: x.now, after: after, picks: picks, key: epfPrHash_(x.memberId + '|' + x.now + '|' + picks.map(function (c) { return c.key + '=' + c.less + '=' + (c.target == null ? '' : c.target); }).join(',')),
    rows: [['Shares of ' + (x.name || x.memberId), words(x.now), words(after)]].concat(picks.map(function (c) { return [c.text, epfScWords_(c.less) + ' too many', c.fix]; })),
    text: (x.name || '') + ' (' + x.memberId + '): shares ' + words(x.now) + ' become ' + words(after) + '. ' + picks.map(function (c) { return c.text + ' ' + c.fix; }).join(' ') };
}

function epfAdminShareCheckPreview(token, input) {
  try {
    return epfAuditRun_(token, 'ANY', function (admin) {
      const p = epfScPlan_(admin, input || {});
      return { success: true, rows: p.rows, interest: 0, text: p.text, notes: ['No email is sent. The member sees the correction under Corrections. Tally is not changed.'] };
    });
  } catch (error) { return { success: false, message: error.message || 'The correction could not be worked out.' }; }
}

// Only from an approved request (epfMtDecide_ lets one approval in at a time).
function epfScApply_(token, admin, input, reason, requestId) {
  if (!EPF_MT_APPROVING_) throw new Error('This correction needs the approval of a second person.');
  const p = epfScPlan_(admin, input);
  if (p.key !== String(input.key)) throw new Error('The records changed since this was prepared. Prepare it again.');
  const id = epfNewId_('SCC'), was = [], note = id + ' (' + requestId + ')';
  // The one step that can be refused comes first: nothing else is done then.
  p.picks.slice().sort(function (a, b) { return /^BOTH/.test(b.key) - /^BOTH/.test(a.key); }).forEach(function (c) {
    const app = c.key.split(':')[1] || '';
    if (/^BOTH/.test(c.key)) {
      const read = function () { epfCacheDirty_(); return epfCbStatementRows_(epfFinanceBankQueueTables_(admin.userId, false)); };
      const j = epfScJoins_(read()).find(function (y) { return y.app === app; });
      epfSfFree_(function () { epfCbCashRemove_(token, admin, { journalId: j.again.id, reason: 'The joining money was recorded twice. ' + reason }); });
      was.push('entry ' + (j.again.sourceId || j.again.id));
      epfCacheDirty_();
      const tables = epfFinanceBankQueueTables_(admin.userId, false), line = epfCbStatementRows_(tables).find(function (s) { return s.status === 'PENDING' && s.direction === 'CREDIT' && epfSfRefHit_(j.ref, s) && Math.abs(s.amount - j.books.move.PNB) < 0.01; });
      if (line) epfCbMarkRow_(tables, line.row, admin, 'MATCHED_BOOK', j.books.id, 'Joining payment of the member (' + note + ')', { 'Member ID': p.memberId });
    } else if (/^JOIN/.test(c.key)) {
      epfScAside_(admin.userId, app, 'Counted twice, taken out once: ' + note);
      was.push('joining shares of ' + app + ' counted');
    } else {
      const table = epfEnsureColumns_(EPF_PORTAL_SHEETS.MEMBERS, ['Member ID', 'Opening Share Balance']), row = table.records.find(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), p.memberId); });
      was.push('Opening Share Balance ' + epfReadCell_(row, 'Opening Share Balance'));
      epfSetRecordFields_(table, row, { 'Opening Share Balance': c.target });
    }
  });
  epfCacheDirty_();
  const after = epfShareBalance_(p.memberId).shares;
  if (!epfFindSheet_(EPF_SC_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_SC_SHEET_);
    sheet.getRange(1, 1, 1, EPF_SC_HEADERS_.length).setValues([EPF_SC_HEADERS_]).setFontWeight('bold'); sheet.setFrozenRows(1);
  }
  epfAppendRecord_(EPF_SC_SHEET_, { 'Correction ID': id, 'Corrected At': new Date(), 'Request ID': requestId, 'Member ID': p.memberId, 'Member Name': p.name, 'Shares Before': p.now, 'Shares After': after,
    'What Was Corrected': p.picks.map(function (c) { return c.text + ' ' + c.fix; }).join(' '), 'Before': was.join('; '), 'Corrected By': admin.userId, 'Reason': reason, 'Journal Entry ID': 'none' });
  return { success: true, message: 'Shares of ' + (p.name || p.memberId) + ' are now ' + epfScWords_(after) + ' (' + epfRsMoney_(after * 100) + '), before ' + p.now.toLocaleString('en-IN') + ' (' + id + ').' };
}
