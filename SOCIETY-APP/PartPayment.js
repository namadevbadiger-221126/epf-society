/**
 * Part payments kept until the rest is paid (owner, 22-12-2026: "if the
 * member paid partial payment which will not match to any thing such payment
 * be allowed to record duly intimating to member that remaining to be paid").
 *
 * The part received is kept on the member's account in the existing
 * "Member Payment Credits" sheet and Journal account
 * "Member Payment Credits - <head>" (a liability: money held for the member).
 * Nothing goes to shares or fee income until the whole amount is there. The
 * member gets an email and a note in My Permanent Accounts saying how much is still
 * to be paid. When the rest comes (a bank line, or cash at the office), one
 * Journal entry takes the kept part out of Member Payment Credits and the new
 * money in, and records the shares / fee once. A member's own payment for the
 * same head through Upload a Payment uses the kept part automatically
 * (Payment Verification already applies same-head credits).
 *
 * Loan EMIs are not kept: a loan payment smaller than the EMI is already
 * recorded as a part payment of the loan (interest first, then principal).
 */

const EPF_PP_HEADS_ = {
  SHARES: { category: 'Share Contribution', words: 'share contribution', short: 'shares' },
  MEMBERSHIP: { category: 'Membership Fee', words: 'membership (entry) fee', short: 'membership fee' },
  PROCFEE: { category: 'Loan Processing Fee', words: 'loan processing fee', short: 'processing fee' }
};
const EPF_PP_CREDIT_COLUMNS_ = ['Full Amount Due', 'Journal Entry ID', 'Bank Line'];

function epfPpHead_(key) {
  const k = String(key || '').trim().toUpperCase();
  const h = EPF_PP_HEADS_[k];
  if (!h) throw new Error('Choose what the part payment is meant for (shares, membership fee or loan processing fee).');
  return Object.assign({ key: k }, h);
}

function epfPpMoney_(v) { return '₹' + epfCbRound_(v).toLocaleString('en-IN'); }

function epfPpCreditTable_() {
  epfEnsurePaymentCreditSheet_();
  return epfEnsureColumns_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, EPF_PP_CREDIT_COLUMNS_);
}

// What is kept for a member under one head: the credits with something left.
function epfPpHeld_(memberId, key) {
  const head = epfPpHead_(key);
  if (!epfFindSheet_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS)) return { head: head, held: 0, full: 0, rows: [], table: null };
  const table = epfPpCreditTable_();
  const rows = table.records.filter(function (row) {
    return epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) &&
      epfNormalize_(epfReadCell_(row, 'Payment Category')) === epfNormalize_(head.category) &&
      (Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0) > 0.005 &&
      !/void|cancel/i.test(String(epfReadCell_(row, 'Credit Status') || ''));
  });
  const held = epfCbRound_(rows.reduce(function (t, r) { return t + (Number(epfReadCell_(r, 'Remaining Credit Amount')) || 0); }, 0));
  const full = rows.reduce(function (m, r) { return Math.max(m, Number(epfReadCell_(r, 'Full Amount Due')) || 0); }, 0);
  return { head: head, held: held, full: epfCbRound_(full), rows: rows, table: table };
}

// The full amount a part payment belongs to, when the office did not type it.
function epfPpDefaultFull_(key, total) {
  if (key === 'SHARES') return Math.max(525, Math.ceil((Number(total) || 0) / 525) * 525);
  if (key === 'MEMBERSHIP') return 100;
  return 0;
}

function epfPpCheckFull_(head, full, name) {
  if (head.key === 'SHARES') {
    const n = full / 105;
    if (!(n >= 5) || Math.abs(n - Math.round(n)) > 1e-9 || Math.round(n) % 5) throw new Error(name + ': the full amount for shares must be ₹105 a share in groups of 5 (₹525, ₹1,050, …).');
  }
  if (head.key === 'MEMBERSHIP' && full > 100) throw new Error(name + ': the membership fee is at most ₹100.');
  if (!(full > 0)) throw new Error(name + ': enter the full amount the part payment belongs to (for example the processing fee due).');
}

/* ---------------- Keep a part payment (bank line) ---------------- */

function epfPpHoldPrepare_(g) {
  const x = g.lines[0];
  const head = epfPpHead_(x.holdFor);
  const before = epfPpHeld_(g.memberId, head.key);
  const after = epfCbRound_(before.held + x.amount);
  const full = epfCbRound_(Number(x.fullAmount) > 0 ? Number(x.fullAmount) : (before.full || epfPpDefaultFull_(head.key, after)));
  epfPpCheckFull_(head, full, g.name);
  if (after >= full - 0.005) throw new Error(g.name + ': ' + epfPpMoney_(x.amount) + (before.held ? ' with ' + epfPpMoney_(before.held) + ' kept earlier' : '') + ' covers the full ' + epfPpMoney_(full) +
    ' for the ' + head.words + '. Choose "' + (before.held ? 'Rest of the part payment kept earlier' : (head.key === 'SHARES' ? 'Shares' : head.key === 'MEMBERSHIP' ? 'Membership (entry) fee' : 'Processing fee')) + '" instead.');
  const still = epfCbRound_(full - after);
  return { head: head, amount: x.amount, before: before.held, after: after, full: full, still: still,
    text: epfPpMoney_(x.amount) + ' kept as a part payment for the ' + head.words + (before.held ? ' (with ' + epfPpMoney_(before.held) + ' kept earlier: ' + epfPpMoney_(after) + ')' : '') +
      ' – full amount ' + epfPpMoney_(full) + ', ' + epfPpMoney_(still) + ' still to be paid by the member; the member is told' };
}

function epfPpHoldPost_(admin, row, bankRowId, suffix, g, note) {
  const p = g.pp;
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(bankRowId);
  const narr = String(epfReadCell_(row, 'Narration') || '').trim();
  const account = 'Member Payment Credits - ' + p.head.category, place = epfCbPlace_(bankRowId);
  const journalId = epfJournalPost_({ sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-' + bankRowId + suffix, date: date, memberId: g.memberId,
    description: 'Part payment kept for the ' + p.head.words + ' (full ' + epfPpMoney_(p.full) + ', ' + epfPpMoney_(p.still) + ' still to pay)' + (note ? ' · ' + note : ''),
    paymentMode: place.mode, reference: ref, preparedBy: admin.userId,
    lines: [{ accountName: place.account, debit: p.amount, credit: 0, description: 'Received ' + place.where + ' · ' + narr.slice(0, 80) },
      { accountName: account, debit: 0, credit: p.amount, description: 'Part payment kept until the rest is paid' }] }, true);
  epfPpAddCredit_(admin, g.memberId, p, journalId, place.line, (EPF_CB_PLACE_ ? 'Part payment. ' + place.from : 'Part payment from PNB statement line ' + bankRowId) + ' (' + ref + ')');
  g.emailNote = epfPpTellMember_(g.memberId, 'KEPT', { head: p.head, amount: p.amount, held: p.after, full: p.full, still: p.still, date: date, ref: ref, mode: 'Punjab National Bank' });
  return journalId;
}

function epfPpAddCredit_(admin, memberId, p, journalId, bankRowId, remarks) {
  const table = epfPpCreditTable_();
  // Every part kept for this head now belongs to the same full amount.
  table.records.forEach(function (row) {
    if (epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) && epfNormalize_(epfReadCell_(row, 'Payment Category')) === epfNormalize_(p.head.category) &&
      (Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0) > 0.005 && Math.abs((Number(epfReadCell_(row, 'Full Amount Due')) || 0) - p.full) > 0.005)
      epfSetRecordFields_(table, row, { 'Full Amount Due': p.full });
  });
  epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS, {
    'Credit ID': epfNewId_('PCR'), 'Member ID': memberId, 'Payment Category': p.head.category, 'Source Intimation ID': journalId,
    'Original Payment Category': 'Part payment', 'Initial Credit Amount': p.amount, 'Remaining Credit Amount': p.amount, 'Applied Credit Amount': 0,
    'Credit Status': 'AVAILABLE', 'Created At': new Date(), 'Created By': admin.userId, 'Application History': '',
    'Remarks': remarks + '. Full amount ' + epfPpMoney_(p.full) + '; ' + epfPpMoney_(p.still) + ' still to be paid.',
    'Full Amount Due': p.full, 'Journal Entry ID': journalId, 'Bank Line': bankRowId || '' });
}

/* ---------------- Complete it (bank line or cash) ---------------- */

function epfPpDonePrepare_(memberId, name, key, amount) {
  const kept = epfPpHeld_(memberId, key);
  const head = kept.head;
  if (!(kept.held > 0)) throw new Error(name + ': no part payment is kept for the ' + head.words + ' of this member.');
  const total = epfCbRound_(kept.held + amount);
  const p = { head: head, amount: epfCbRound_(amount), held: kept.held, total: total, full: kept.full, shares: 0 };
  if (head.key === 'SHARES') {
    const n = total / 105;
    if (!(n >= 5) || Math.abs(n - Math.round(n)) > 1e-9 || Math.round(n) % 5) {
      const want = kept.full > total ? kept.full : Math.ceil(total / 525) * 525;
      throw new Error(name + ': ' + epfPpMoney_(kept.held) + ' kept + ' + epfPpMoney_(amount) + ' now = ' + epfPpMoney_(total) + ', which is not a whole number of shares (₹105 each, groups of 5). ' +
        (total < want ? 'The rest for ' + epfPpMoney_(want) + ' is ' + epfPpMoney_(want - total) + ': if the member paid less again, choose "Part payment – rest not paid, create the due" so it is kept too.' : 'Put the extra under another purpose.'));
    }
    p.shares = Math.round(n);
  }
  if (head.key === 'MEMBERSHIP' && total > 100.005) throw new Error(name + ': ' + epfPpMoney_(kept.held) + ' kept + ' + epfPpMoney_(amount) + ' is more than the ₹100 membership fee.');
  p.text = epfPpMoney_(amount) + ' now + ' + epfPpMoney_(kept.held) + ' kept earlier = ' + epfPpMoney_(total) + ' for the ' + head.words + (p.shares ? ' (' + p.shares + ' shares)' : '') +
    (kept.full > total + 0.005 ? '; ' + epfPpMoney_(kept.full - total) + ' of the ' + epfPpMoney_(kept.full) + ' noted earlier is left unpaid' : '');
  return p;
}

// One Journal entry: the new money (Bank or Cash in Hand) and the kept part
// (out of Member Payment Credits) to shares / fee income; the kept credits are
// marked used; one share register row for shares.
function epfPpDonePost_(admin, o) {
  const p = o.p;
  const kept = epfPpHeld_(o.memberId, p.head.key);
  if (Math.abs(kept.held - p.held) > 0.005) throw new Error('The part payment kept for this member changed while you were working. Open the line again.');
  const credits = [];
  if (p.head.key === 'SHARES') {
    credits.push({ accountName: 'Share Capital', debit: 0, credit: p.shares * 100, description: p.shares + ' shares' });
    credits.push({ accountName: 'Share Fee Income', debit: 0, credit: p.shares * EPF_SHARE_FEE_PER_SHARE_, description: 'Share fee on ' + p.shares + ' shares' });
  } else credits.push({ accountName: p.head.key === 'MEMBERSHIP' ? 'Membership Fee Income' : 'Loan Processing Fee Income', debit: 0, credit: p.total, description: p.head.words + ' of ' + o.memberId });
  const journalId = epfJournalPost_({ sourceType: o.sourceType, sourceId: o.sourceId, date: o.date, memberId: o.memberId,
    description: 'Rest of the ' + p.head.words + ' with the part payment kept earlier' + (o.note ? ' · ' + o.note : ''), paymentMode: o.paymentMode, reference: o.reference, preparedBy: admin.userId,
    lines: [{ accountName: o.debitAccount, debit: p.amount, credit: 0, description: o.debitText },
      { accountName: 'Member Payment Credits - ' + p.head.category, debit: p.held, credit: 0, description: 'Part payment kept earlier, now used' }].concat(credits) }, true);
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  kept.rows.forEach(function (row) {
    const rem = Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0;
    const old = String(epfReadCell_(row, 'Application History') || '').trim();
    epfSetRecordFields_(kept.table, row, { 'Remaining Credit Amount': 0, 'Applied Credit Amount': epfCbRound_((Number(epfReadCell_(row, 'Applied Credit Amount')) || 0) + rem), 'Credit Status': 'APPLIED',
      'Application History': (old ? old + '\n' : '') + Utilities.formatDate(new Date(), tz, 'dd-MMM-yyyy HH:mm') + ' | Journal ' + journalId + ' | Applied ₹' + rem.toFixed(2) + ' to the ' + p.head.words + ' by ' + admin.userId });
  });
  if (p.shares) epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.SHARE_TRANSACTIONS, { 'Transaction ID': o.shareId, 'Member ID': o.memberId, 'Transaction Date': o.date, 'Transaction Type': 'Purchase',
    'Number of Shares': p.shares, 'Share Value': 100, 'Total Amount': p.shares * 100, 'Payment Mode': o.paymentMode, 'Bank/UPI Reference': o.reference, 'Receipt Number': journalId,
    'Verified By': admin.userId, 'Verification Status': 'VERIFIED', 'Remarks': p.text + '. Journal ' + journalId + '; share fee ₹' + (p.shares * EPF_SHARE_FEE_PER_SHARE_) + ' to Share Fee Income.' });
  o.emailNote = o.noEmail ? '' : epfPpTellMember_(o.memberId, 'DONE', { head: p.head, amount: p.amount, held: p.held, total: p.total, shares: p.shares, date: o.date, ref: o.reference, mode: o.modeWords });
  return journalId;
}

function epfPpDoneBankPost_(admin, row, bankRowId, suffix, g, note) {
  const date = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
  const ref = String(epfReadCell_(row, 'Reference') || '').trim() || String(bankRowId);
  const o = { memberId: g.memberId, p: g.pp, date: date, sourceType: 'CASHBANK_MEMBER_RECEIPT', sourceId: 'BANKROW-' + bankRowId + suffix, shareId: 'SHR-' + bankRowId + suffix,
    debitAccount: 'Bank', debitText: 'Received in PNB · ' + String(epfReadCell_(row, 'Narration') || '').trim().slice(0, 80), paymentMode: 'Bank transfer', reference: ref, note: note, modeWords: 'Punjab National Bank' };
  const id = epfPpDonePost_(admin, o);
  g.emailNote = o.emailNote;
  return id;
}

// Cash received at the office: date, receipt number, and not already in the cash book.
function epfPpCashCheck_(memberId, name, amount, cashDate, cashReceipt) {
  if (!(amount > 0)) throw new Error('Enter the cash amount received.');
  const date = epfCbDate_(cashDate);
  if (!date) throw new Error('Enter the date the cash was received.');
  const today = new Date(); today.setHours(23, 59, 59, 0);
  if (date > today) throw new Error('The cash date cannot be after today.');
  if (date < EPF_CB_BOOK_START_) throw new Error('The cash date is before 01-10-2026, the start of the portal\'s cash book.');
  const receipt = epfLimit_(String(cashReceipt || '').trim(), 60, 'Cash receipt number');
  if (!receipt) throw new Error('Enter the cash receipt number (the Society\'s receipt given for the cash).');
  const twin = epfSafeCall_(function () {
    return (epfCbJournalEntries_() || []).find(function (e) {
      return String(e.memberId || '').toUpperCase() === memberId.toUpperCase() && Math.abs(epfCbRound_(e.move.CASH) - amount) < 0.01 && e.date && Math.abs(e.date - date) <= 31 * 86400000;
    });
  }, null);
  if (twin) throw new Error(name + ': ' + epfPpMoney_(amount) + ' in cash is already in the cash book (' + (twin.sourceId || twin.id) + ', ' + Utilities.formatDate(twin.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + '). Remove that cash entry first, so the cash is not counted twice.');
  return { date: date, receipt: receipt };
}

// Cash and Bank → Balances → Part payments kept → "Rest paid in cash…".
function epfPpCashComplete_(admin, req) {
  const memberId = epfRequired_(req.memberId, 'Member ID');
  const member = epfGetMemberRecord_(memberId);
  if (!member) throw new Error('No member was found with Member ID ' + memberId + '.');
  const name = String(epfReadCell_(member, 'Full Name') || memberId);
  const amount = epfCbRound_(req.amount);
  const checked = epfPpCashCheck_(memberId, name, amount, req.cashDate, req.cashReceipt);
  const date = checked.date, receipt = checked.receipt;
  const p = epfPpDonePrepare_(memberId, name, req.holdFor, amount);
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  if (req.preview) return { success: true, preview: true, message: name + ': ' + p.text + '. Cash receipt ' + receipt + ' on ' + Utilities.formatDate(date, tz, 'dd-MM-yyyy') + '. Press Record to save it.' };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const first = String(epfReadCell_(epfPpHeld_(memberId, p.head.key).rows[0], 'Credit ID') || '');
    const o = { memberId: memberId, p: p, date: date, sourceType: 'CASHBANK_HELD_CASH', sourceId: 'CASHHELD-' + first, shareId: 'SHR-CASHHELD-' + first,
      debitAccount: 'Cash in Hand', debitText: 'Cash received, receipt ' + receipt, paymentMode: 'Cash', reference: receipt, note: String(req.note || '').trim().slice(0, 200), modeWords: 'cash at the Society office (receipt ' + receipt + ')', noEmail: req.noEmail === true };
    const journalId = epfPpDonePost_(admin, o);
    epfCbWriteLog_(admin.userId, { 'Action': 'CASH_CONFIRM', 'Journal Entry ID': journalId, 'Account': 'Cash in Hand', 'Amount': amount, 'Received From / Paid To': name + ' (' + memberId + ')',
      'Note': 'Rest of a part payment for the ' + p.head.words + ', cash receipt ' + receipt });
    return { success: true, journalId: journalId, message: name + ': ' + p.text + ' recorded (' + journalId + '). ' + (o.emailNote || '') };
  } finally { lock.releaseLock(); }
}

/* ---------------- Removing an entry (Cash & Bank → Remove) ---------------- */

// Before a Cash & Bank entry is reversed: a kept part payment that has since
// been used cannot be removed alone.
function epfPpBeforeRemove_(journalId) {
  if (!epfFindSheet_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS)) return;
  const used = epfPpCreditTable_().records.find(function (row) {
    return String(epfReadCell_(row, 'Journal Entry ID') || '').trim() === journalId && (Number(epfReadCell_(row, 'Applied Credit Amount')) || 0) > 0.005;
  });
  if (used) {
    const m = String(epfReadCell_(used, 'Application History') || '').match(/Journal (JRN-[^\s|]+)/g) || [];
    throw new Error('This part payment was already used to complete the payment (' + m.map(function (s) { return s.replace('Journal ', ''); }).join(', ') + '). Remove that entry first, then this one.');
  }
}

// After the reversal: a kept part payment from this entry is cancelled; a
// completion made by this entry gives the kept part back to the member.
function epfPpAfterRemove_(journalId, reversalId) {
  if (!epfFindSheet_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS)) return;
  const table = epfPpCreditTable_();
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const stamp = Utilities.formatDate(new Date(), tz, 'dd-MMM-yyyy HH:mm');
  table.records.forEach(function (row) {
    const hist = String(epfReadCell_(row, 'Application History') || '');
    if (String(epfReadCell_(row, 'Journal Entry ID') || '').trim() === journalId) {
      epfSetRecordFields_(table, row, { 'Remaining Credit Amount': 0, 'Credit Status': 'VOIDED', 'Application History': (hist ? hist + '\n' : '') + stamp + ' | Removed, reversal ' + reversalId });
      return;
    }
    const m = hist.match(new RegExp('Journal ' + journalId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\| Applied ₹([0-9.]+)'));
    if (!m || hist.indexOf('Given back by ' + reversalId) >= 0) return;
    const back = Number(m[1]) || 0;
    epfSetRecordFields_(table, row, { 'Remaining Credit Amount': epfCbRound_((Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0) + back),
      'Applied Credit Amount': Math.max(0, epfCbRound_((Number(epfReadCell_(row, 'Applied Credit Amount')) || 0) - back)), 'Credit Status': 'AVAILABLE',
      'Application History': hist + '\n' + stamp + ' | Given back by ' + reversalId + ' (completion ' + journalId + ' removed) | ₹' + back.toFixed(2) });
  });
}

/* ---------------- Telling the member ---------------- */

function epfPpTellMember_(memberId, kind, d) {
  return epfSafeCall_(function () {
    const member = epfGetMemberRecord_(memberId);
    const email = String(member && epfReadCell_(member, 'Email ID') || '').trim();
    if (!email || email.indexOf('@') < 1) return 'The member has no email on file; they see it in My Permanent Accounts.';
    const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
    const name = String(epfReadCell_(member, 'Full Name') || memberId);
    const day = d.date ? Utilities.formatDate(d.date, tz, 'dd-MM-yyyy') : '';
    let subject, body;
    if (kind === 'KEPT') {
      subject = 'Part payment received – ' + epfPpMoney_(d.still) + ' still to be paid for your ' + d.head.words;
      body = 'Dear ' + name + ',\n\nWe received ' + epfPpMoney_(d.amount) + ' from you on ' + day + ' through ' + d.mode + (d.ref ? ' (reference ' + d.ref + ')' : '') + ' towards your ' + d.head.words + '.\n\n' +
        'The full amount is ' + epfPpMoney_(d.full) + (d.held > d.amount + 0.005 ? ' and ' + epfPpMoney_(d.held) + ' has been received so far' : '') + ', so ' + epfPpMoney_(d.still) + ' is still to be paid' + (d.head.key === 'SHARES' ? ': ' + epfShareRestText_(epfShareRest_(d.full, d.held)) : '') + '.\n\n' +
        'Until then the amount received is kept in your account as a part payment. Please pay the remaining ' + epfPpMoney_(d.still) + ' through the bank or at the Society office. When it is received, both parts together will be recorded as your ' + d.head.words + '.\n\n' +
        'Member ID: ' + memberId;
    } else if (kind === 'SPLIT') {
      subject = 'Your share contribution is received – ' + d.shares + ' shares';
      body = 'Dear ' + name + ',\n\nWe received ' + epfPpMoney_(d.total) + ' from you for ' + d.shares + ' shares.\n\n' +
        'Through the bank: ' + epfPpMoney_(d.bank) + ' on ' + day + ' (reference ' + d.ref + ')\nIn cash: ' + epfPpMoney_(d.cash) + ' on ' + d.cashDay + ' (cash receipt ' + d.cashReceipt + ')\n\n' +
        'Share value: ' + epfPpMoney_(d.shares * 100) + '\nShare fee: ' + epfPpMoney_(d.shares * EPF_SHARE_FEE_PER_SHARE_) + '\n\nMember ID: ' + memberId;
    } else {
      subject = 'Your ' + d.head.words + ' is now complete';
      body = 'Dear ' + name + ',\n\nWe received ' + epfPpMoney_(d.amount) + ' from you on ' + day + ' through ' + d.mode + '. Together with the ' + epfPpMoney_(d.held) + ' kept earlier as a part payment, ' +
        epfPpMoney_(d.total) + ' is now recorded as your ' + d.head.words + (d.shares ? ' (' + d.shares + ' shares)' : '') + '.\n\nMember ID: ' + memberId;
    }
    const r = epfSendSocietyEmail_({ to: email, subject: subject, body: body });
    return r && r.suppressed ? 'No email was sent (emails are switched off for this step); the member sees it in My Permanent Accounts.' : 'The email to the member waits in Emails to be sent.';
  }, 'The email to the member could not be sent; they see it in My Permanent Accounts.');
}

/* ---------------- Lists ---------------- */

function epfPpList_(memberId) {
  if (!epfFindSheet_(EPF_PORTAL_SHEETS.PAYMENT_CREDITS)) return [];
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const by = Object.create(null), out = [];
  epfPpCreditTable_().records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (memberId && !epfMemberIdMatches_(id, memberId)) return;
    const cat = epfNormalize_(epfReadCell_(row, 'Payment Category'));
    const key = Object.keys(EPF_PP_HEADS_).find(function (k) { return epfNormalize_(EPF_PP_HEADS_[k].category) === cat; });
    const rem = Number(epfReadCell_(row, 'Remaining Credit Amount')) || 0;
    if (!key || !(rem > 0.005) || /void|cancel/i.test(String(epfReadCell_(row, 'Credit Status') || ''))) return;
    const k = id.toUpperCase() + '|' + key;
    if (!by[k]) { by[k] = { memberId: id, key: key, words: EPF_PP_HEADS_[key].words, held: 0, full: 0, parts: [] }; out.push(by[k]); }
    const created = epfReadCell_(row, 'Created At');
    by[k].held = epfCbRound_(by[k].held + rem);
    by[k].full = Math.max(by[k].full, Number(epfReadCell_(row, 'Full Amount Due')) || 0);
    by[k].parts.push({ creditId: String(epfReadCell_(row, 'Credit ID') || ''), amount: rem, journalId: String(epfReadCell_(row, 'Journal Entry ID') || epfReadCell_(row, 'Source Intimation ID') || ''),
      date: created instanceof Date ? Utilities.formatDate(created, tz, 'dd-MM-yyyy') : String(created || '').slice(0, 10) });
  });
  out.forEach(function (x) {
    if (!(x.full > 0)) x.full = epfPpDefaultFull_(x.key, x.held);
    x.still = x.full > 0 ? Math.max(0, epfCbRound_(x.full - x.held)) : 0;
    // Shares: share contribution and share fee still due, on their own lines.
    if (x.key === 'SHARES') { const r = epfShareRest_(x.full, x.held); x.shareStill = r.share; x.feeStill = r.fee; }
  });
  return out;
}

function epfAdminPartPaymentsHeld(token) {
  epfRequireAdmin_(token);
  const names = Object.create(null);
  epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim().toUpperCase();
    if (id) names[id] = String(epfReadCell_(row, 'Full Name') || '').trim();
  });
  const rows = epfPpList_('').map(function (x) { return Object.assign(x, { name: names[x.memberId.toUpperCase()] || '' }); })
    .sort(function (a, b) { return a.name.localeCompare(b.name); });
  return { success: true, rows: rows, total: epfCbRound_(rows.reduce(function (t, r) { return t + r.held; }, 0)) };
}
