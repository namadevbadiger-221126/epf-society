/*
 * Member-wise Transactions (owner, 21-12-2026).
 *
 * One read-only page for administrators: for each member, every money
 * movement from 01-10-2026 in one place, in date order:
 *   - PNB bank statement lines that belong to the member (receipts and
 *     payments), from the uploaded statement archive;
 *   - portal entries that moved PNB or Cash in Hand (receipts, payments,
 *     loans paid out), from the Journal;
 *   - payment intimations the member submitted (pending, rejected, ...);
 *   - the order of the EMI months recorded on each loan.
 * Each item carries a suggestion (what to do and where). Nothing is changed
 * here: the suggested actions are done in Cash & Bank or Payment
 * Verification. The bank record is final (owner, 20-12-2026).
 *
 * Server: epfAdminMemberTransactions(token, memberId, from, to).
 * Screen: MemberTransactionsUI.html (Finance and Registers →
 * Member-wise Transactions).
 */

const EPF_MT_MONTHS_ = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function epfAdminMemberTransactions(token, memberId, fromValue, toValue) {
  const admin = epfRequireAdmin_(token);
  const step = { name: 'starting' };
  try {
    return epfMtBuild_(admin, String(memberId || '').trim(), fromValue, toValue, step);
  } catch (error) {
    throw new Error('While ' + step.name + ': ' + String(error && error.message || error));
  }
}

function epfMtMonthLabel_(key) {
  const m = String(key || '').match(/^(\d{4})-(\d{2})$/);
  return m ? (EPF_MT_MONTHS_[Number(m[2]) - 1] || m[2]) + '-' + m[1] : String(key || '');
}

// Journal source IDs carry suffixes for parts (PI-…-S01, BANKROW-…-M1, -L,
// -PM2); the base is what a bank line or a payment intimation is linked by.
function epfMtBaseId_(id) {
  return String(id || '').trim().replace(/-(S\d+|M\d+|L|PM\d*)$/i, '');
}

function epfMtBuild_(admin, wantedId, fromValue, toValue, step) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
  const iso = function (d) { return d ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : ''; };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const from = epfCbDate_(fromValue) || EPF_CB_BOOK_START_;
  const to = epfCbDate_(toValue) || today;
  if (from > to) throw new Error('The From date cannot be after the To date.');
  const inRange = function (d) { return d && d >= from && d <= to; };
  const up = function (v) { return String(v || '').trim().toUpperCase(); };
  const r2 = epfCbRound_;
  const warnings = [];

  step.name = 'reading members';
  let dir = null;
  try { dir = epfCbDirectory_(); } catch (error) { warnings.push('Member directory for bank narrations could not be read: ' + (error && error.message || error)); }
  const memberRows = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records;
  const members = Object.create(null), memberList = [];
  memberRows.forEach(function (row) {
    const id = String(epfReadCell_(row, 'Member ID') || '').trim();
    if (!id || members[up(id)]) return;
    const m = { id: id, name: String(epfReadCell_(row, 'Full Name') || epfReadCell_(row, 'Member Name') || '').trim(),
      plan: String(epfReadCell_(row, 'PLAN Number') || '').trim(), span: String(epfReadCell_(row, 'SPAN Number') || '').trim(),
      status: String(epfReadCell_(row, 'Membership Status') || epfReadCell_(row, 'Status') || '').trim() };
    members[up(id)] = m; memberList.push(m);
  });
  const nameOf = function (id) { const m = members[up(id)]; return m ? m.name : ''; };

  step.name = 'reading the Journal';
  const entries = epfCbJournalEntries_().filter(function (e) { return inRange(e.date); });

  step.name = 'reading the uploaded bank statement lines';
  let statement = [], archiveProblem = '';
  try {
    statement = epfCbStatementRows_(epfFinanceBankQueueTables_(admin.userId, false));
  } catch (error) {
    archiveProblem = String(error && error.message || error);
    warnings.push('The bank statement archive could not be opened (' + archiveProblem + '). Only portal entries are shown; bank lines are missing.');
  }
  const lastStatementDate = statement.reduce(function (m, s) { return !m || s.date > m ? s.date : m; }, null);
  const repeatOf = Object.create(null);
  epfSafeCall_(function () {
    epfCbStatementRepeats_(statement).forEach(function (r) { repeatOf[r.copy.id] = { keep: r.keep, bothRecorded: r.bothRecorded }; });
  }, null);
  statement = statement.filter(function (s) { return inRange(s.date); });

  // Every ID a done bank line is linked to → that line.
  const lineOfId = Object.create(null);
  statement.forEach(function (s) {
    if (s.status === 'PENDING' || !s.linked) return;
    s.linkedIds = s.linked.split(/[,\s]+/).filter(Boolean);
    s.linkedIds.forEach(function (id) { lineOfId[id] = s; });
  });
  const lineOfEntry = function (e) {
    return lineOfId[e.id] || (e.sourceId && (lineOfId[e.sourceId] || lineOfId[epfMtBaseId_(e.sourceId)])) || null;
  };

  step.name = 'reading payment intimations';
  const allocations = Object.create(null);
  epfSafeCall_(function () {
    epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_ALLOCATIONS, false).records.forEach(function (row) {
      const id = String(epfReadCell_(row, 'Intimation ID') || '').trim();
      if (!id) return;
      const a = allocations[id] = allocations[id] || { heads: [], months: [] };
      const head = String(epfReadCell_(row, 'Payment Category') || '').trim();
      if (head && a.heads.indexOf(head) < 0) a.heads.push(head);
      epfLoanEmiMonthKeys_({ 'EMI Months': epfReadCell_(row, 'EMI Months'), emiMonth: epfReadCell_(row, 'EMI Month') }).forEach(function (k) { if (a.months.indexOf(k) < 0) a.months.push(k); });
    });
  }, null);
  const pis = [];
  const piById = Object.create(null);
  epfSafeCall_(function () {
    epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, false).records.forEach(function (row) {
      const id = String(epfReadCell_(row, 'Intimation ID') || '').trim();
      const date = epfCbDate_(epfReadCell_(row, 'Payment Date'));
      if (!id || !inRange(date)) return;
      const a = allocations[id] || { heads: [], months: [] };
      const p = { id: id, memberId: String(epfReadCell_(row, 'Member ID') || '').trim(), date: date,
        amount: Number(epfReadCell_(row, 'Total Amount')) || Number(epfReadCell_(row, 'Payment Amount')) || 0,
        mode: String(epfReadCell_(row, 'Payment Mode') || '').trim(), reference: String(epfReadCell_(row, 'UPI Transaction ID / UTR') || '').trim(),
        status: String(epfReadCell_(row, 'Verification Status') || '').trim().toUpperCase() || 'PENDING',
        heads: a.heads.length ? a.heads : [String(epfReadCell_(row, 'Payment Category') || 'Payment').trim()], months: a.months,
        fromBank: /statement|bank line/i.test(String(epfReadCell_(row, 'Member Note') || '')) };
      pis.push(p); piById[id] = p;
    });
  }, null);

  step.name = 'reading the cash review log';
  const cashReviewed = Object.create(null);
  epfSafeCall_(function () {
    epfReadTable_(EPF_CB_LOG_SHEET_, false).records.forEach(function (row) {
      const id = String(epfReadCell_(row, 'Journal Entry ID') || '').trim();
      if (id && String(epfReadCell_(row, 'Action') || '') === 'CASH_CONFIRM') cashReviewed[id] = String(epfReadCell_(row, 'Received From / Paid To') || '').trim() || 'confirmed';
    });
  }, null);

  // Who each bank line belongs to: the entry or payment it is linked to, the
  // Member ID written on the line, else the payer found in the narration.
  step.name = 'finding the member of each bank line';
  const entriesById = Object.create(null);
  entries.forEach(function (e) { entriesById[e.id] = e; if (e.sourceId) entriesById[e.sourceId] = entriesById[e.sourceId] || e; });
  const noMember = [];
  statement.forEach(function (s) {
    let who = '', how = '';
    (s.linkedIds || []).some(function (id) {
      const e = entriesById[id] || entries.find(function (x) { return epfMtBaseId_(x.sourceId) === id; });
      const p = piById[id];
      who = (e && e.memberId) || (p && p.memberId) || '';
      if (who) how = 'linked to ' + id;
      return !!who;
    });
    if (!who && s.row) { who = String(epfReadCell_(s.row, 'Member ID') || '').trim(); if (who) how = 'Member ID on the bank line'; }
    if (!who && dir) {
      const found = epfSafeCall_(function () { return epfCbIdentify_(dir, epfCbParseNarration_(s.narration)); }, null);
      if (found) { who = found.member.id; how = found.how; }
    }
    s.memberId = who; s.how = how;
    if (!who) noMember.push(s);
  });

  step.name = 'reading loans and EMI months';
  const loansByMember = Object.create(null);
  epfSafeCall_(function () {
    epfReadTable_(EPF_PORTAL_SHEETS.LOANS, false).records.forEach(function (row) {
      const id = up(epfReadCell_(row, 'Member ID'));
      if (id) (loansByMember[id] = loansByMember[id] || []).push(row);
    });
  }, null);
  const txByLoan = Object.create(null);
  epfSafeCall_(function () {
    epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.forEach(function (row) {
      if (epfNormalize_(epfReadCell_(row, 'Verification Status')) !== 'verified') return;
      const key = up(epfReadCell_(row, 'Member ID')) + '|' + String(epfReadCell_(row, 'Loan Account ID') || '').trim();
      (txByLoan[key] = txByLoan[key] || []).push(row);
    });
  }, null);

  // ---------------------------------------------------------------- per member
  step.name = 'grouping each member\'s transactions';
  const byMember = Object.create(null);
  const bucket = function (id) {
    const k = up(id);
    return byMember[k] = byMember[k] || { lines: [], entries: [], pis: [] };
  };
  statement.forEach(function (s) { if (s.memberId) bucket(s.memberId).lines.push(s); });
  entries.forEach(function (e) {
    const id = e.memberId || (members[up(e.sourceId)] ? e.sourceId : '');
    if (id) bucket(id).entries.push(e);
  });
  pis.forEach(function (p) { if (p.memberId) bucket(p.memberId).pis.push(p); });

  const entryMove = function (e) {
    const pnb = r2(e.move.PNB), cash = r2(e.move.CASH), kcc = r2(e.move.KCC);
    return { pnb: pnb, cash: cash, kcc: kcc, total: r2(pnb + cash + kcc) };
  };
  const piOfEntry = function (e) {
    const base = epfMtBaseId_(e.sourceId);
    return e.sourceType === 'PAYMENT_INTIMATION' && piById[base] ? piById[base] : null;
  };
  const itemOfEntry = function (e) {
    const mv = entryMove(e), pi = piOfEntry(e);
    const account = mv.pnb ? 'PNB' : (mv.cash ? 'Cash' : (mv.kcc ? 'KCC' : ''));
    const amount = mv.pnb || mv.cash || mv.kcc;
    return { type: 'Portal entry', id: e.id, sourceId: e.sourceId, sourceType: e.sourceType, date: fmt(e.date), iso: iso(e.date),
      dir: amount > 0 ? 'IN' : (amount < 0 ? 'OUT' : ''), amount: Math.abs(amount), account: account, what: epfCbCategory_(e),
      reference: e.reference, description: e.description, months: pi ? pi.months.map(epfMtMonthLabel_) : [],
      payment: pi ? { id: pi.id, status: pi.status, date: fmt(pi.date) } : null, inBank: !!lineOfEntry(e) };
  };
  const itemOfPi = function (p) {
    return { type: 'Payment intimation', id: p.id, sourceId: p.id, date: fmt(p.date), iso: iso(p.date), dir: 'IN', amount: p.amount,
      account: /cash/i.test(p.mode) ? 'Cash' : 'PNB', what: p.heads.join(' + '), reference: p.reference, months: p.months.map(epfMtMonthLabel_),
      payment: { id: p.id, status: p.status, date: fmt(p.date) } };
  };
  const lineOut = function (s) {
    const rep = repeatOf[s.id];
    return { id: s.id, date: fmt(s.date), iso: iso(s.date), dir: s.direction === 'CREDIT' ? 'IN' : 'OUT', amount: s.amount, reference: s.reference,
      narration: s.narration, status: s.status, decision: s.decision, linked: s.linked, file: s.file, line: s.statementRow, how: s.how,
      copyOf: rep ? { id: rep.keep.id, date: fmt(rep.keep.date), file: rep.keep.file, line: rep.keep.statementRow } : null };
  };
  const refHit = function (s, ref) {
    const d = epfCbDigits_(ref);
    return d.length >= 6 && (epfCbDigits_(s.reference) + ' ' + epfCbDigits_(s.narration)).indexOf(d) >= 0;
  };
  const afterStatement = function (d) { return !lastStatementDate || d > lastStatementDate; };
  const money = function (n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };

  const buildMember = function (key) {
    const b = byMember[key] || { lines: [], entries: [], pis: [] };
    const groups = [];
    const taken = Object.create(null), piTaken = Object.create(null);
    const pnbEntries = b.entries.filter(function (e) { return Math.abs(e.move.PNB) >= 0.005; });
    // PIs whose money is already in the Journal are shown through the entry.
    const piInBooks = Object.create(null);
    b.entries.forEach(function (e) { const p = piOfEntry(e); if (p) piInBooks[p.id] = true; });
    const openPis = b.pis.filter(function (p) { return !piInBooks[p.id]; });

    // Pending bank lines: assign each unlinked portal entry to its closest line.
    const pendingLines = b.lines.filter(function (s) { return s.status === 'PENDING'; });
    const pairs = [];
    pendingLines.forEach(function (s) {
      pnbEntries.forEach(function (e) {
        if (lineOfEntry(e)) return;
        const amt = Math.abs(e.move.PNB), sameDir = (e.move.PNB > 0) === (s.direction === 'CREDIT');
        if (!sameDir) return;
        const days = Math.abs(e.date - s.date) / 86400000, hit = refHit(s, e.reference);
        if (Math.abs(amt - s.amount) < 0.01 && (days <= 7 || hit)) pairs.push({ s: s, e: e, score: (hit ? 0 : 100) + days });
      });
    });
    pairs.sort(function (x, y) { return x.score - y.score; });
    const attach = Object.create(null);
    pairs.forEach(function (p) {
      if (taken[p.e.id]) return;
      taken[p.e.id] = true;
      (attach[p.s.id] = attach[p.s.id] || []).push({ e: p.e, hit: refHit(p.s, p.e.reference), score: p.score });
    });

    b.lines.slice().sort(function (x, y) { return x.date - y.date; }).forEach(function (s) {
      const g = { kind: 'BANK', date: fmt(s.date), iso: iso(s.date), dir: s.direction === 'CREDIT' ? 'IN' : 'OUT', amount: s.amount, bank: lineOut(s), items: [], tone: 'ok', advice: '', where: '' };
      const rep = repeatOf[s.id];
      if (s.status !== 'PENDING') {
        const linked = pnbEntries.filter(function (e) { return lineOfEntry(e) === s; });
        linked.forEach(function (e) { taken[e.id] = true; g.items.push(itemOfEntry(e)); });
        (s.linkedIds || []).forEach(function (id) { if (piById[id] && !piInBooks[id]) { piTaken[id] = true; g.items.push(itemOfPi(piById[id])); } });
        const total = r2(linked.reduce(function (t, e) { return t + Math.abs(e.move.PNB); }, 0));
        if (rep && rep.bothRecorded) {
          g.tone = 'bad'; g.where = 'CASHBANK';
          g.advice = 'This bank line is in the archive twice (also ' + (rep.keep.file || 'another file') + ', line ' + rep.keep.statementRow + ') and BOTH copies were recorded, so the money is counted twice. In Cash & Bank → PNB Statement, set aside this copy ("Same bank line uploaded twice"), then remove the extra booking under "In portal, not in bank".';
        } else if (!linked.length && !g.items.length) {
          g.tone = 'warn'; g.where = 'CASHBANK';
          g.advice = 'Marked done (' + (s.decision || s.status) + ') but the portal entry it was linked to (' + (s.linked || 'none') + ') is no longer in the books (removed or reversed). Check it in Cash & Bank; record the line again if the money is real.';
        } else if (linked.length && Math.abs(total - s.amount) >= 0.01) {
          g.tone = 'warn'; g.where = 'CASHBANK';
          g.advice = 'Bank ' + money(s.amount) + ' but the linked portal entries add up to ' + money(total) + ' (difference ' + money(r2(s.amount - total)) + '). Check what the difference was for.';
        } else {
          g.advice = 'Matched with the bank.';
        }
      } else {
        const att = (attach[s.id] || []).sort(function (x, y) { return x.score - y.score; });
        att.forEach(function (a, i) { const it = itemOfEntry(a.e); it.keep = i === 0; it.remove = i > 0; g.items.push(it); });
        const pend = openPis.filter(function (p) {
          return !piTaken[p.id] && p.status === 'PENDING' && s.direction === 'CREDIT' && Math.abs(p.amount - s.amount) < 0.01 &&
            (Math.abs(p.date - s.date) <= 7 * 86400000 || refHit(s, p.reference));
        });
        pend.forEach(function (p) { piTaken[p.id] = true; g.items.push(itemOfPi(p)); });
        if (rep) {
          g.tone = 'warn'; g.where = 'CASHBANK';
          g.advice = 'Same bank line from the second statement file (first copy: ' + fmt(rep.keep.date) + ', ' + (rep.keep.file || 'earlier upload') + ', line ' + rep.keep.statementRow + '). Do not record it: set it aside in Cash & Bank → PNB Statement → "Same bank line uploaded twice".';
          g.items.forEach(function (it) { it.keep = false; it.remove = false; });
        } else if (att.length > 1) {
          g.tone = 'bad'; g.where = 'CASHBANK';
          g.advice = 'One bank amount, recorded ' + att.length + ' times in the portal. Keep ' + (att[0].e.sourceId || att[0].e.id) + (att[0].hit ? ' (same bank reference)' : ' (closest date)') +
            ' and link it to this line (Cash & Bank → PNB Statement → "Already in the portal – link…"); remove the other' + (att.length > 2 ? 's' : '') + ': ' +
            att.slice(1).map(function (a) { return a.e.sourceId || a.e.id; }).join(', ') + ' ("In portal, not in bank" → Remove this duplicate).';
        } else if (att.length === 1 && pend.length) {
          // In the books once AND submitted again by the member (waiting).
          const e = att[0].e, eName = e.sourceId || e.id;
          const piHit = pend.find(function (p) { return refHit(s, p.reference); });
          g.tone = 'bad'; g.where = 'CASHBANK';
          if (piHit && !att[0].hit) {
            g.items.forEach(function (it) { it.keep = it.id === piHit.id; it.remove = !it.keep; });
            g.advice = 'One bank amount, but it is in the portal as ' + eName + ' AND submitted by the member as ' + pend.map(function (p) { return p.id; }).join(', ') + ' (waiting). ' + piHit.id + ' has the bank reference: link it to this line in Cash & Bank ("Already in the portal – link…" verifies it), then remove ' + eName + ' under "In portal, not in bank"' + (pend.length > 1 ? ' and reject the other submissions in Payment Verification' : '') + '.';
          } else {
            g.items.forEach(function (it) { it.keep = it.id === e.id; it.remove = !it.keep; });
            g.advice = 'One bank amount, but it is in the portal as ' + eName + ' AND submitted again by the member as ' + pend.map(function (p) { return p.id; }).join(', ') + ' (waiting). Link ' + eName + ' to this line in Cash & Bank ("Already in the portal – link…") and reject ' + pend.map(function (p) { return p.id; }).join(', ') + ' in Payment Verification as a repeat.';
          }
        } else if (att.length === 1) {
          g.tone = 'warn'; g.where = 'CASHBANK';
          g.advice = 'Already in the portal as ' + (att[0].e.sourceId || att[0].e.id) + '. Link it to this line: Cash & Bank → PNB Statement → "Already in the portal – link…". Nothing new is posted.';
        } else if (pend.length) {
          g.tone = 'warn'; g.where = pend.length > 1 ? 'CASHBANK' : 'VERIFY';
          g.advice = pend.length > 1
            ? 'The member submitted this money ' + pend.length + ' times (' + pend.map(function (p) { return p.id; }).join(', ') + '). Verify one (Cash & Bank → "Already in the portal – link…" verifies it) and reject the other' + (pend.length > 2 ? 's' : '') + ' in Payment Verification.'
            : 'Payment ' + pend[0].id + ' is waiting for verification and matches this bank line. Verify it in Payment Verification, or link it in Cash & Bank (which verifies it).';
        } else {
          g.tone = 'bad'; g.where = 'CASHBANK';
          const sug = dir ? epfSafeCall_(function () { return epfCbSuggest_(dir, s); }, null) : null;
          if (s.direction === 'DEBIT') {
            g.advice = 'Money paid out of the bank, not in the portal.' + (sug && sug.kind === 'LOAN_PAID' ? ' Suggested: loan paid to ' + (sug.memberName || nameOf(s.memberId)) + ' – record it with "Loan paid to a member…" on this line in Cash & Bank.' : ' Record it in Cash & Bank → PNB Statement.');
          } else {
            g.advice = 'Received in the bank, not in the portal yet.' + (sug && sug.text ? ' Suggested: ' + sug.text + (sug.confidence ? ' (' + sug.confidence + ' confidence' + (sug.reason ? ': ' + sug.reason : '') + ')' : '') + '.' : '') +
              ' Record it in Cash & Bank → PNB Statement (Record… or Quick entry).';
          }
        }
      }
      groups.push(g);
    });

    // Portal entries no bank line of this member took.
    b.entries.forEach(function (e) {
      if (taken[e.id]) return;
      const it = itemOfEntry(e), mv = entryMove(e);
      const g = { kind: mv.pnb ? 'BOOK' : (mv.cash ? 'CASH' : (mv.kcc ? 'KCC' : 'ADJUST')), date: it.date, iso: it.iso, dir: it.dir, amount: it.amount, bank: null, items: [it], tone: 'ok', advice: '', where: '' };
      if (mv.pnb) {
        const line = lineOfEntry(e);
        if (line) { g.advice = 'In the bank (statement line of ' + fmt(line.date) + ').'; }
        else if (afterStatement(e.date)) { g.tone = 'info'; g.advice = 'After the last uploaded statement (' + fmt(lastStatementDate) + '). Check it after the next statement upload.'; }
        else {
          const twin = pnbEntries.find(function (o) { return o.id !== e.id && Math.abs(o.move.PNB - e.move.PNB) < 0.01 && Math.abs(o.date - e.date) <= 62 * 86400000 && (lineOfEntry(o) || taken[o.id]); });
          const sameRef = epfCbDigits_(e.reference).length >= 6 && pnbEntries.find(function (o) { return o.id !== e.id && epfCbDigits_(o.reference) === epfCbDigits_(e.reference); });
          g.tone = 'bad'; g.where = 'CASHBANK';
          if (mv.pnb < 0) g.advice = 'Paid out in the portal but not found in the bank statement. Check the payment; if it did not happen, remove it.';
          else if (twin) g.advice = 'Probably the same money entered twice: the same amount is in the bank on ' + fmt(twin.date) + ' as ' + (twin.sourceId || twin.id) + '. Remove this one: Cash & Bank → PNB Statement → "In portal, not in bank" → Remove this duplicate.';
          else if (sameRef) g.advice = 'Same bank reference as ' + (sameRef.sourceId || sameRef.id) + ' (' + fmt(sameRef.date) + '): the same money recorded twice. Keep the one that matches the bank, remove the other in Cash & Bank → "In portal, not in bank".';
          else g.advice = 'Not found in the bank statement. If the money was not received, remove it (Cash & Bank → "In portal, not in bank"); if it was, find its bank line and link it.';
        }
      } else if (mv.cash) {
        g.where = 'CASH';
        if (cashReviewed[e.id]) g.advice = 'Cash confirmed (received from ' + cashReviewed[e.id] + ').';
        else { g.tone = 'warn'; g.advice = mv.cash > 0 ? 'Cash receipt not yet confirmed. In Cash & Bank → Cash Book, confirm who paid it (or Remove if wrong), and check that the cash was deposited in PNB (a "BY CASH" bank line).' : 'Cash paid out: check the voucher.'; }
      } else if (mv.kcc) {
        g.tone = 'info'; g.advice = 'KCC bank account entry (not in the PNB statement).';
      } else {
        g.tone = 'info'; g.advice = 'Adjustment between accounts; no money moved (' + (e.sourceType || 'journal') + ').';
      }
      groups.push(g);
    });

    // Payments the member submitted that are not in the books.
    openPis.forEach(function (p) {
      if (piTaken[p.id]) return;
      const it = itemOfPi(p);
      const g = { kind: 'PAYMENT', date: it.date, iso: it.iso, dir: 'IN', amount: p.amount, bank: null, items: [it], tone: 'info', advice: '', where: '' };
      if (p.status === 'PENDING') {
        const twin = b.pis.find(function (o) { return o.id !== p.id && Math.abs(o.amount - p.amount) < 0.01 && Math.abs(o.date - p.date) <= 62 * 86400000 && o.status !== 'REJECTED' && o.status !== 'WITHDRAWN'; });
        g.where = 'VERIFY';
        if (/cash/i.test(p.mode)) { g.tone = 'warn'; g.advice = 'Cash payment waiting for verification. Verify it in Payment Verification once the cash is counted.'; }
        else if (twin) { g.tone = 'bad'; g.advice = 'Waiting for verification, but the same amount was also submitted as ' + twin.id + ' (' + fmt(twin.date) + ', ' + twin.status.toLowerCase() + '). Probably the same money twice: reject this one in Payment Verification unless the bank shows two payments.'; }
        else if (afterStatement(p.date)) { g.advice = 'Waiting for verification; after the last uploaded statement (' + fmt(lastStatementDate) + '). Verify it after the next statement upload.'; }
        else { g.tone = 'warn'; g.advice = 'Waiting for verification, but no matching bank line was found for this member. Check the statement (another date or a different payer name); reject it if the money is not in the bank.'; }
      } else {
        g.advice = 'Payment ' + p.status.toLowerCase() + '; nothing is in the books for it.';
      }
      groups.push(g);
    });

    groups.sort(function (x, y) { return x.iso < y.iso ? -1 : (x.iso > y.iso ? 1 : 0); });

    // EMI months on each regular loan, in date order.
    const emi = [];
    (loansByMember[key] || []).forEach(function (loan) {
      if (epfIsFestivalLoan_(loan)) return;
      const account = String(epfReadCell_(loan, 'Loan Account ID') || '').trim();
      const emiAmount = Number(epfReadCell_(loan, 'EMI Amount')) || 0;
      const rows = (txByLoan[key + '|' + account] || []).filter(function (row) {
        const d = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
        return inRange(d) && /emi|repayment|partpayment|foreclosure/.test(epfNormalize_(epfReadCell_(row, 'Transaction Type')));
      }).map(function (row) {
        const total = Number(epfReadCell_(row, 'Total Amount')) || 0, penalty = Number(epfReadCell_(row, 'Penalty Amount')) || 0;
        const months = Object.keys(epfSafeCall_(function () { return epfVerifiedEmiMonthAllocations_(row, emiAmount, total, penalty); }, {}) || {}).sort();
        const pi = (String(epfReadCell_(row, 'Remarks') || '').match(/Payment Intimation: (\S+?)(?:\s|\||$)/) || [])[1] || '';
        const d = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
        return { d: d, date: fmt(d), id: String(epfReadCell_(row, 'Transaction ID') || ''), type: String(epfReadCell_(row, 'Transaction Type') || ''),
          amount: total, months: months, monthLabels: months.map(epfMtMonthLabel_), payment: pi, receipt: String(epfReadCell_(row, 'Receipt Number') || '') };
      }).sort(function (x, y) { return x.d - y.d; });
      if (!rows.length) return;
      const problems = [];
      const seen = Object.create(null);
      rows.forEach(function (r) {
        r.months.forEach(function (m) {
          if (seen[m]) problems.push({ tone: 'bad', text: 'EMI for ' + epfMtMonthLabel_(m) + ' is recorded twice: ' + seen[m].id + ' (' + seen[m].date + ') and ' + r.id + ' (' + r.date + '). One of them is probably the same money entered twice.' });
          else seen[m] = r;
        });
      });
      for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
        const a = rows[i], c = rows[j];
        if (!a.months.length || !c.months.length) continue;
        if (a.months[a.months.length - 1] > c.months[0] && a.d < c.d) {
          problems.push({ tone: 'warn', text: epfMtMonthLabel_(a.months[a.months.length - 1]) + ' EMI was recorded on ' + a.date + ' (' + a.id + '), before ' + epfMtMonthLabel_(c.months[0]) + ' EMI on ' + c.date + ' (' + c.id + '): the months are not in date order.' });
        }
      }
      const paidKeys = Object.keys(seen).sort();
      if (paidKeys.length) {
        const first = epfCbDate_(epfReadCell_(loan, 'First EMI Date'));
        let k = (first && first > EPF_CB_BOOK_START_) ? Utilities.formatDate(first, tz, 'yyyy-MM') : '2026-10';
        const last = paidKeys[paidKeys.length - 1], missing = [];
        let guard = 0;
        while (k < last && guard++ < 60) {
          if (!seen[k]) missing.push(epfMtMonthLabel_(k));
          const y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7));
          k = m === 12 ? (y + 1) + '-01' : y + '-' + ('0' + (m + 1)).slice(-2);
        }
        if (missing.length) problems.push({ tone: 'warn', text: 'No EMI recorded for ' + missing.join(', ') + ', though ' + epfMtMonthLabel_(last) + ' is recorded. If the member paid it, the payment was put to a later month or is still waiting in the bank list above.' });
      }
      emi.push({ account: account, type: String(epfReadCell_(loan, 'Loan Type') || ''), status: String(epfReadCell_(loan, 'Loan Status') || ''), emi: emiAmount, rows: rows.map(function (r) { delete r.d; return r; }), problems: problems });
    });

    const totals = { bankIn: 0, bankOut: 0, portalIn: 0, portalOut: 0, cashIn: 0, cashOut: 0 };
    b.lines.forEach(function (s) { if (repeatOf[s.id]) return; if (s.direction === 'CREDIT') totals.bankIn += s.amount; else totals.bankOut += s.amount; });
    b.entries.forEach(function (e) {
      const mv = entryMove(e);
      if (mv.pnb > 0) totals.portalIn += mv.pnb; else totals.portalOut -= mv.pnb;
      if (mv.cash > 0) totals.cashIn += mv.cash; else totals.cashOut -= mv.cash;
    });
    Object.keys(totals).forEach(function (k) { totals[k] = r2(totals[k]); });
    const counts = { bad: 0, warn: 0, info: 0, ok: 0 };
    groups.forEach(function (g) { counts[g.tone] = (counts[g.tone] || 0) + 1; });
    emi.forEach(function (l) { l.problems.forEach(function (p) { counts[p.tone] = (counts[p.tone] || 0) + 1; }); });
    return { groups: groups, emi: emi, totals: totals, counts: counts };
  };

  // Summary of every member with something in the period.
  step.name = 'making the member summary';
  const summary = [];
  Object.keys(byMember).forEach(function (key) {
    const m = members[key] || { id: key, name: '(not in Members sheet)', plan: '' };
    const built = buildMember(key);
    summary.push({ id: m.id, name: m.name, plan: m.plan, totals: built.totals, counts: built.counts, items: built.groups.length });
  });
  summary.sort(function (a, b) { return (b.counts.bad - a.counts.bad) || (b.counts.warn - a.counts.warn) || a.name.localeCompare(b.name); });

  const result = {
    success: true, from: fmt(from), to: fmt(to), fromIso: iso(from), toIso: iso(to), lastStatementDate: fmt(lastStatementDate),
    members: memberList.map(function (m) { return { id: m.id, name: m.name }; }).sort(function (a, b) { return a.name.localeCompare(b.name); }),
    summary: summary,
    noMember: noMember.filter(function (s) { return s.status === 'PENDING' && !repeatOf[s.id]; }).sort(function (a, b) { return a.date - b.date; }).slice(0, 300).map(function (s) {
      const o = lineOut(s);
      const sug = dir ? epfSafeCall_(function () { return epfCbSuggest_(dir, s); }, null) : null;
      o.advice = s.direction === 'DEBIT'
        ? 'Paid out with no member name or mobile in the narration. If this is a loan paid out, open the line in Cash & Bank and use "Loan paid to a member…" to choose the member by hand.'
        : (sug && sug.kind ? 'Suggested: ' + sug.text + '.' : 'Payer not found. Choose the member by hand in Cash & Bank (Record… → Member payment), or a ledger (interest, cash deposit, suspense).');
      return o;
    }),
    warnings: warnings
  };
  if (wantedId) {
    const key = up(wantedId);
    const m = members[key];
    if (!m && !byMember[key]) throw new Error('No member was found with Member ID ' + wantedId + '.');
    const built = buildMember(key);
    let balances = null;
    try { balances = epfCbBalanceBook_(dir, epfCbJournalEntries_())(m ? m.id : wantedId); } catch (ignore) {}
    result.member = { id: m ? m.id : wantedId, name: m ? m.name : '', plan: m ? m.plan : '', span: m ? m.span : '', status: m ? m.status : '', balances: balances };
    result.groups = built.groups; result.emi = built.emi; result.totals = built.totals; result.counts = built.counts;
  }
  return result;
}
