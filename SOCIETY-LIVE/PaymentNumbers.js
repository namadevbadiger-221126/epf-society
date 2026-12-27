/**
 * One payment number, one payment (owner, 26-12-2026: "the selected payment is
 * different and when it opens there the member details shown was different").
 *
 * The short numbers PI-2612-0042 were counted in each app by itself, although
 * both apps write into the same Payment Intimations sheet, so two members could
 * get the same number. Whatever looked a payment up by its number then took the
 * first of the two.
 *
 * - New numbers carry the app's own letter (PI-2612-P0004 personal portal,
 *   PI-2612-A0004 accounts@ app; never S, because -S01 is a part of a payment): epfNextPiNumber_ in SmartPayment.js.
 * - Nothing is accepted, rejected, sent back or voided while its number is on
 *   two payments: epfPnOne_.
 * - Payment Verification → "Payments that share one number": what happened to
 *   each of them, checked with the bank statement and the books, and one button
 *   that gives the payments not yet in the books a number of their own. No
 *   amount, date, status or Journal entry changes, and no email is sent.
 *   Sheet "Payment Number Changes".
 */

const EPF_PN_SHEET_ = 'Payment Number Changes';
const EPF_PN_COLUMNS_ = ['Change ID', 'Changed At', 'Changed By', 'Old Number', 'New Number', 'Member ID', 'Payment Date', 'Amount', 'Reference', 'Kept By Member ID', 'Rows Changed'];

function epfPnId_(row, column) { return String(epfReadCell_(row, column || 'Intimation ID') || '').trim(); }
function epfPnKey_(row) { return epfPnId_(row).toUpperCase(); }
function epfPnDigits_(v) { return String(v || '').replace(/\D/g, ''); }

// The letter of this app in a new payment number.
function epfPnLetter_() { return APP_CONFIG.APP_INSTALL_PAGE_URL ? 'A' : 'P'; }

function epfPnRows_(id) {
  const key = String(id || '').trim().toUpperCase();
  return key ? epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.filter(function (r) { return epfPnKey_(r) === key; }) : [];
}

// Called before anything is decided on a payment.
function epfPnOne_(id, source) {
  if (source && String(source).toUpperCase() !== 'INTIMATION') return;
  const rows = epfPnRows_(id);
  if (rows.length < 2) return;
  throw new Error('The number ' + String(id).trim() + ' is on ' + rows.length + ' different payments (' + rows.map(function (r) {
    return epfPnId_(r, 'Member ID') + ', ' + epfPayDay_(epfReadCell_(r, 'Payment Date')) + ', ' + epfPayRupees_(Number(epfReadCell_(r, 'Total Amount')) || 0);
  }).join('; ') + '). Nothing was changed. Press “Give each payment its own number” under this message (it is also in Payment Verification → “Payments that share one number”), then choose the payment again.');
}

// The allocation of exactly this payment: by number and member.
function epfPnAllocations_(row, allocations) {
  const list = (allocations || []).filter(function (a) { return epfPnKey_(a) === epfPnKey_(row); });
  const mine = list.filter(function (a) { return epfMemberIdMatches_(epfReadCell_(a, 'Member ID'), epfReadCell_(row, 'Member ID')); });
  return mine.length ? mine : list.filter(function (a) { return !epfPnId_(a, 'Member ID'); });
}

/* ------------------------------ the list ------------------------------ */

function epfPnSheet_() {
  if (epfFindSheet_(EPF_PN_SHEET_)) return;
  const sheet = epfGetSpreadsheet_().insertSheet(EPF_PN_SHEET_);
  sheet.getRange(1, 1, 1, EPF_PN_COLUMNS_.length).setValues([EPF_PN_COLUMNS_]).setFontWeight('bold');
  sheet.setFrozenRows(1);
}

function epfPnLog_() { return epfFindSheet_(EPF_PN_SHEET_) ? epfReadTable_(EPF_PN_SHEET_, false).records : []; }

// Every number that is, or was, on more than one payment.
function epfPnGroups_() {
  const all = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records, by = Object.create(null), old = Object.create(null), out = [];
  epfPnLog_().forEach(function (l) { old[epfPnId_(l, 'New Number').toUpperCase()] = epfPnId_(l, 'Old Number').toUpperCase(); });
  all.forEach(function (r) {
    const now = epfPnKey_(r), key = old[now] || now;
    if (key) (by[key] = by[key] || []).push(r);
  });
  Object.keys(by).forEach(function (k) {
    if (by[k].length < 2) return;
    const seen = Object.create(null);
    const live = by[k].some(function (r) { const n = epfPnKey_(r); if (seen[n]) return true; seen[n] = true; return false; });
    out.push({ number: k, rows: by[k], live: live });
  });
  return out.sort(function (a, b) { return a.live === b.live ? (a.number < b.number ? 1 : -1) : a.live ? -1 : 1; });
}

// For the top of Payment Verification: counts only, no bank statement read.
function epfPnSummary_() {
  const groups = epfPnGroups_();
  return { live: groups.filter(function (g) { return g.live; }).length, done: groups.filter(function (g) { return !g.live; }).length };
}

// Waiting, sent back or rejected: nothing of it is in the books.
function epfPnFree_(row) { return ['pending', 'pendingverification', 'submitted', 'underreview', 'correctionrequested', 'rejected'].indexOf(epfNormalize_(epfReadCell_(row, 'Verification Status'))) >= 0; }

// What is in the books under this number, and for which member.
function epfPnBooks_(number) {
  const out = { members: [], amount: 0, entries: [] }, key = String(number).toUpperCase();
  epfCbJournalEntries_().forEach(function (e) {
    const src = String(e.sourceId || '').toUpperCase();
    if (src !== key && src.indexOf(key + '-S') !== 0) return;
    out.entries.push(e.id);
    if (e.memberId && out.members.indexOf(e.memberId) < 0) out.members.push(e.memberId);
  });
  const marks = ['INTIMATION ID: ' + key, 'PAYMENT INTIMATION: ' + key];
  [EPF_PORTAL_SHEETS.RECEIPTS, EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS].forEach(function (name) {
    epfReadTable_(name, false).records.forEach(function (r) {
      const text = String(epfReadCell_(r, 'Remarks') || '').toUpperCase();
      if (!marks.some(function (m) { const i = text.indexOf(m); return i >= 0 && !/[A-Z0-9]/.test(text.charAt(i + m.length)); })) return;
      const member = epfPnId_(r, 'Member ID');
      if (member && out.members.indexOf(member) < 0) out.members.push(member);
      out.entries.push(epfPnId_(r, name === EPF_PORTAL_SHEETS.RECEIPTS ? 'Receipt Number' : 'Transaction ID'));
    });
  });
  return out;
}

// Was this accepted payment really received, and is it with the right member?
function epfPnVerdict_(row, others, books, statement, book) {
  const status = epfNormalize_(epfReadCell_(row, 'Verification Status')), member = epfPnId_(row, 'Member ID');
  if (book && ['rejected', 'correctionrequested'].indexOf(status) >= 0) {
    const v = epfBpRefused_(book, row, others);
    return { code: v.code === 'MONEY' || v.code === 'CHECK' ? 'REFUSED' : 'OPEN', text: v.text, act: v.act };
  }
  if (epfPnFree_(row)) return { code: 'OPEN', text: status === 'rejected' ? 'Rejected: nothing of it is in the books.' : 'Not accepted yet: nothing of it is in the books.' };
  if (status !== 'verified') return { code: 'INFO', text: 'Removed after it was accepted.' };
  const strange = books.members.filter(function (m) { return !epfMemberIdMatches_(m, member); });
  if (strange.length) return { code: 'WRONG', text: 'The books have an entry of this number for ' + strange.join(', ') + ', not for ' + member + '. It has to be corrected.' };
  const refOf = function (r) { return epfPnDigits_(epfReadCell_(r, 'UPI Transaction ID / UTR')); }, amount = Number(epfReadCell_(row, 'Total Amount')) || 0, ref = refOf(row);
  const has = function (s, x) { return x.length >= 6 && (epfPnDigits_(s.reference) + ' ' + epfPnDigits_(s.narration)).indexOf(x) >= 0; };
  const own = statement.find(function (s) { return has(s, ref); }), id = epfPnKey_(row);
  const linked = statement.find(function (s) { return s.linked && s.linked.toUpperCase().split(/[,\s]+/).some(function (x) { return x.replace(/-S\d+$/, '') === id; }); });
  const line = function (s) { return epfPayDay_(s.date) + ', ' + epfPayRupees_(s.amount); };
  const theirs = linked && !has(linked, ref) ? others.find(function (o) { return has(linked, refOf(o)); }) : null;
  if (theirs) return { code: 'WRONG', text: 'Accepted with the bank line of ' + line(linked) + ', which carries the bank reference of the other payment (' + epfPnId_(theirs, 'Member ID') + '). That money is most likely with the wrong member.' };
  if (own && Math.abs(own.amount - amount) < 0.01) return { code: 'OK', text: 'Correct: its own bank reference and amount are in the bank statement (' + line(own) + ').' };
  if (own) return { code: 'CHECK', text: 'Its own bank reference is in the bank statement, but with another amount (' + line(own) + ').' };
  if (linked) return { code: 'CHECK', text: 'Linked to the bank line of ' + line(linked) + ', but this payment’s own bank reference is not on that line. Look at the receipt.' };
  return { code: 'CHECK', text: 'Accepted, but its own bank reference is not in the bank statement uploaded so far. It may have been accepted in place of the other payment: look at the receipt and the bank before relying on it.' };
}

function epfPnPick_(rows) {
  const booked = rows.filter(function (r) { return !epfPnFree_(r); });
  return { keep: booked[0] || rows[0], byHand: booked.length > 1 };
}

function epfAdminSharedPaymentNumbers(token) {
  try {
    const admin = epfRequireAdmin_(token);
    let bank = '', statement = [];
    const groups = epfPnGroups_();
    if (groups.length) try { statement = epfCbStatementRows_(epfFinanceBankQueueTables_(admin.userId, false)).filter(function (s) { return s.direction === 'CREDIT'; }); }
    catch (error) { bank = 'The bank statement could not be read (' + (error.message || error) + '), so accepted payments could not be checked with it.'; }
    const book = groups.length ? epfSafeCall_(function () { return epfBpBook_(admin.userId); }, null) : null;
    const names = epfPnNames_();
    let wrong = 0, check = 0;
    const list = groups.map(function (g) {
      const pick = epfPnPick_(g.rows);
      return { number: g.number, live: g.live, byHand: g.live && pick.byHand, payments: g.rows.map(function (r) {
        const member = epfPnId_(r, 'Member ID'), v = epfPnVerdict_(r, g.rows.filter(function (o) { return o !== r; }), epfPnFree_(r) ? { members: [], entries: [] } : epfPnBooks_(epfPnId_(r)), statement, book);
        if (v.code === 'WRONG') wrong++;
        if (v.code === 'CHECK') check++;
        const proof = String(epfReadCell_(r, 'Payment Proof URL') || '');
        return { number: epfPnId_(r), memberId: member, name: names[member] || '', date: epfPayDay_(epfReadCell_(r, 'Payment Date')), amount: Number(epfReadCell_(r, 'Total Amount')) || 0,
          reference: String(epfReadCell_(r, 'UPI Transaction ID / UTR') || ''), status: String(epfReadCell_(r, 'Verification Status') || ''), by: String(epfReadCell_(r, 'Verified By') || ''),
          proof: /^https?:\/\//i.test(proof) ? proof : '', verdict: v.code, text: v.text, reopen: !g.live && v.act === 'REOPEN' };
      }) };
    });
    return epfClientSafe_({ success: true, groups: list, bank: bank, wrong: wrong, check: check, live: list.filter(function (g) { return g.live; }).length });
  } catch (error) { return { success: false, message: error.message || 'The payment numbers could not be checked.' }; }
}

function epfPnNames_() {
  const names = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS || 'Members', false).records.forEach(function (r) { names[epfPnId_(r, 'Member ID')] = String(epfReadCell_(r, 'Full Name') || '').trim(); });
  return names;
}

/* -------------------------- own number for each ------------------------- */

// Where a payment not yet in the books carries its number. Each row is matched
// by the number AND the member, so the other payment is never touched.
const EPF_PN_PLACES_ = [
  ['Payment Uploads', ['PI Number', 'Intimation ID']],
  ['Payment Links', ['Intimation ID']],
  ['Payment Reverification Log', ['Record ID']],
  ['LOAN_APPLICATIONS', ['Processing Fee Link Intimation ID', 'Post-Disbursement Penalty Payment Intimation ID']]
];

function epfPnRename_(number, row, twins, fresh) {
  const key = number.toUpperCase(), member = epfReadCell_(row, 'Member ID'), nth = twins.indexOf(row);
  let changed = 0;
  // twins: this member's own payments with the number (one, unless both apps were used).
  // The first of them keeps the rows that cannot be told apart.
  const mine = function (table) { return table.records.filter(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), member); }); };
  const only = function (rows) { return twins.length === 1 ? rows : rows[nth] ? [rows[nth]] : []; };
  const put = function (table, r, columns) {
    const fields = {};
    columns.forEach(function (c) { if (epfPnId_(r, c).toUpperCase() === key) fields[c] = fresh; });
    if (Object.keys(fields).length) { epfSetRecordFields_(table, r, fields); changed++; }
  };
  const allocations = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false);
  only(mine(allocations).filter(function (r) { return epfPnKey_(r) === key; })).forEach(function (r) { put(allocations, r, ['Intimation ID']); });
  EPF_PN_PLACES_.forEach(function (p) {
    const name = EPF_PORTAL_SHEETS[p[0]] || p[0];
    if (!epfFindSheet_(name)) return;
    const table = epfReadTable_(name, false);
    let rows = mine(table).filter(function (r) { return p[1].some(function (c) { return epfPnId_(r, c).toUpperCase() === key; }); });
    if (twins.length > 1) rows = p[0] === 'Payment Uploads' ? rows.filter(function (r) { return epfPnId_(r, 'Proof URL') && epfPnId_(r, 'Proof URL') === epfPnId_(row, 'Payment Proof URL'); }) : [];
    rows.forEach(function (r) { put(table, r, p[1]); });
  });
  // The payment itself last: until then the number still counts as shared.
  const table = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false);
  const now = table.records.find(function (r) { return r._rowNumber === row._rowNumber; });
  if (!now || epfPnKey_(now) !== key || !epfMemberIdMatches_(epfReadCell_(now, 'Member ID'), member)) throw new Error('The payment list changed meanwhile. Press Show the payments and try again.');
  put(table, now, ['Intimation ID', 'Upload Reference']);
  return changed;
}

function epfAdminSeparatePaymentNumbers(token) {
  const lock = LockService.getScriptLock();
  try {
    const admin = epfRequireAdmin_(token);
    lock.waitLock(20000);
    const done = [], left = [];
    epfPnGroups_().filter(function (g) { return g.live; }).forEach(function (g) {
      const same = g.rows.filter(function (r) { return epfPnKey_(r) === g.number; }), pick = epfPnPick_(same);
      const books = epfPnBooks_(g.number);
      // An entry in the books although no payment of the number counts as accepted: a posting stopped part-way.
      if (pick.byHand || (epfPnFree_(pick.keep) && books.entries.length)) { left.push(g.number); return; }
      same.filter(function (r) { return r !== pick.keep; }).forEach(function (r) {
        const fresh = epfNextPiNumber_(), number = epfPnId_(r), member = epfPnId_(r, 'Member ID');
        const twins = same.filter(function (x) { return epfMemberIdMatches_(epfReadCell_(x, 'Member ID'), member); });
        const rows = epfPnRename_(number, r, twins, fresh);
        epfPnSheet_();
        epfAppendRecordUnlocked_(EPF_PN_SHEET_, { 'Change ID': epfNewId_('PNC'), 'Changed At': new Date(), 'Changed By': admin.userId, 'Old Number': number, 'New Number': fresh, 'Member ID': member,
          'Payment Date': epfReadCell_(r, 'Payment Date'), 'Amount': Number(epfReadCell_(r, 'Total Amount')) || 0, 'Reference': String(epfReadCell_(r, 'UPI Transaction ID / UTR') || ''),
          'Kept By Member ID': epfPnId_(pick.keep, 'Member ID'), 'Rows Changed': rows });
        done.push({ from: number, to: fresh, memberId: member });
      });
    });
    return { success: true, done: done, left: left, message: (done.length ? done.length + ' payment' + (done.length === 1 ? ' has' : 's have') + ' a number of ' + (done.length === 1 ? 'its' : 'their') + ' own now: ' +
      done.map(function (d) { return d.memberId + ' ' + d.from + ' → ' + d.to; }).join('; ') + '. No amount, status or account was changed.' : 'No payment had to get another number.') +
      (left.length ? ' To be checked by hand, because more than one of the payments is in the books or a posting stopped part-way: ' + left.join(', ') + '.' : '') };
  } catch (error) { return { success: false, message: error.message || 'The numbers could not be changed.' }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}
