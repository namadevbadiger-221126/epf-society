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
          g.advice = 'This bank line is in the archive twice (also ' + (rep.keep.file || 'another file') + ', line ' + rep.keep.statementRow + ') and BOTH copies were recorded, so the money is counted twice. Cash & Bank → PNB Statement → "Take out the second recording" puts it right in one press.';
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
          g.advice = 'Same bank line from the second statement file (first copy: ' + fmt(rep.keep.date) + ', ' + (rep.keep.file || 'earlier upload') + ', line ' + rep.keep.statementRow + '). It is not counted; the portal keeps one copy by itself when Cash & Bank is opened.';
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
            g.advice = 'Money paid out of the bank, not in the portal.' + (sug && sug.kind === 'LOAN_PAID' ? ' Paid to ' + (sug.memberName || nameOf(s.memberId)) + ': in Cash & Bank choose "Loan paid to a member…" or "Society expense…" on this line.' : sug && sug.kind === 'EXPENSE' ? ' Suggested: ' + sug.text + ' – record it in Cash & Bank.' : ' Record it in Cash & Bank → PNB Statement.');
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
        const months = Object.keys(epfSafeCall_(function () { return epfVerifiedEmiMonthAllocations_(row, epfLoanEmiOf_(loan), total, penalty); }, {}) || {}).sort();
        const pi = (String(epfReadCell_(row, 'Remarks') || '').match(/Payment Intimation: (\S+?)(?:\s|\||$)/) || [])[1] || '';
        const d = epfCbDate_(epfReadCell_(row, 'Transaction Date'));
        return { d: d, date: fmt(d), id: String(epfReadCell_(row, 'Transaction ID') || ''), type: String(epfReadCell_(row, 'Transaction Type') || ''),
          amount: total, months: months, monthLabels: months.map(epfMtMonthLabel_), payment: pi, receipt: String(epfReadCell_(row, 'Receipt Number') || ''), _row: row };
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
      const bulk = epfSafeCall_(function () { return epfLoanIsBulk_(loan); }, false);
      rows.forEach(function (r) {
        if (bulk || r.months.length || !/partpayment/.test(epfNormalize_(r.type))) return;
        if (epfMtPartKeepReason_(r._row, loan)) return;
        problems.push({ tone: 'warn', text: 'Recorded as a part payment (' + r.id + ', ' + r.date + ', ₹' + Number(r.amount).toLocaleString('en-IN') + ') with no EMI month. If it was the EMI or an advance EMI, press "Put EMI months in date order…" and keep it ticked; if the member meant a part payment, untick it.' });
      });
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
      emi.push({ account: account, type: String(epfReadCell_(loan, 'Loan Type') || ''), status: String(epfReadCell_(loan, 'Loan Status') || ''), emi: emiAmount, rows: rows.map(function (r) { delete r.d; delete r._row; return r; }), problems: problems });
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
        ? 'Paid out with no member name or mobile in the narration. If this is a loan paid out, open the line in Cash & Bank and use "Loan paid to a member…" to choose the member by hand; for a Society expense use "Society expense…".'
        : (sug && sug.kind ? 'Suggested: ' + sug.text + '.' : 'Payer not found. Choose the member by hand in Cash & Bank (Record… → Member payment), or a ledger (interest, cash deposit, suspense).');
      return o;
    }),
    penaltyStart: epfSafeCall_(function () { const d = epfLatePenaltyStart_(); return d ? fmt(d) : ''; }, ''),
    penaltyStartIso: epfSafeCall_(function () { const d = epfLatePenaltyStart_(); return d ? iso(d) : ''; }, ''),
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
    result.penalty = epfMtMemberPenalty_(m ? m.id : wantedId);
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Late penalty start date (owner, 21-12-2026)                         */
/* ------------------------------------------------------------------ */
// The EMI due date moved from the last week of the month to the 5th only
// recently, and the Society has not yet introduced the late penalty. So no
// late penalty is worked out for any EMI unless the Settings row
// LATE_PENALTY_START_DATE holds a date; then only EMIs due on or after that
// date can carry a penalty. Blank / missing = no late penalty at all.
const EPF_LATE_PENALTY_SETTING_ = 'LATE_PENALTY_START_DATE';
let EPF_LATE_PENALTY_START_CACHE_;

function epfLatePenaltyStart_() {
  if (EPF_LATE_PENALTY_START_CACHE_ !== undefined) return EPF_LATE_PENALTY_START_CACHE_;
  let start = null;
  try {
    const s = epfSettingRecord_([EPF_LATE_PENALTY_SETTING_, 'Late Penalty Start Date']);
    const d = s ? epfCbDate_(s.value) : null;
    if (d) start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  } catch (ignore) { start = null; }
  EPF_LATE_PENALTY_START_CACHE_ = start;
  return start;
}

// True when an EMI due on dueDate may carry a late penalty.
function epfLatePenaltyApplies_(dueDate) {
  const start = epfLatePenaltyStart_();
  if (!start || !dueDate) return false;
  const d = dueDate instanceof Date ? dueDate : epfCbDate_(dueDate);
  return !!d && d.getTime() >= start.getTime();
}

function epfAdminSetLatePenaltyStart(token, dateValue, reasonValue) {
  try {
    const admin = epfRequireAdmin_(token);
    if (!EPF_MT_APPROVING_) throw new Error('This change needs a second administrator: prepare it, then another administrator approves it.');
    const reason = String(reasonValue || '').trim();
    if (reason.length < 10) throw new Error('Enter a reason of at least 10 characters (for example the Society meeting decision).');
    const d = dateValue ? epfCbDate_(dateValue) : null;
    if (dateValue && !d) throw new Error('Enter a valid date, or leave it blank for no late penalty.');
    const settings = epfEnsureColumns_(EPF_PORTAL_SHEETS.SETTINGS, ['Setting ID', 'Setting Name', 'Setting Value', 'Description', 'Effective From', 'Effective To', 'Status', 'Last Updated By', 'Last Updated Date']);
    const existing = settings.records.find(function (row) { return epfNormalize_(epfReadCell_(row, 'Setting Name')) === epfNormalize_(EPF_LATE_PENALTY_SETTING_); });
    const value = d ? Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : '';
    const fields = { 'Setting Value': value, 'Status': 'ACTIVE', 'Last Updated By': admin.userId, 'Last Updated Date': new Date(),
      'Description': 'Late penalty only for EMIs due on or after this date; blank = no late penalty. ' + reason };
    if (existing) epfSetRecordFields_(settings, existing, fields);
    else epfAppendRecord_(EPF_PORTAL_SHEETS.SETTINGS, Object.assign({ 'Setting ID': epfNewId_('SET'), 'Setting Name': EPF_LATE_PENALTY_SETTING_, 'Effective From': new Date() }, fields));
    EPF_LATE_PENALTY_START_CACHE_ = undefined;
    return { success: true, message: d ? 'Late penalty will be worked out only for EMIs due on or after ' + Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + '.' : 'Late penalty is off: no penalty is worked out for any EMI.' };
  } catch (error) { return { success: false, message: error.message || 'The setting could not be saved.' }; }
}

/* ------------------------------------------------------------------ */
/* Reorder EMI months on verified receipts                            */
/* ------------------------------------------------------------------ */
// Receipts were recorded out of order (a November EMI verified before the
// October one). This puts the EMI months back in date order: the earliest
// receipt pays the oldest month. Each receipt keeps its amount; only the
// months it is counted for change (EMI Month / EMI Months / EMI Month
// Allocation Details on Loan Transactions). Money, principal and interest
// are not changed. Every change goes to "Verified EMI Allocation Audit".
function epfMtNextMonth_(key) {
  const y = Number(key.slice(0, 4)), m = Number(key.slice(5, 7));
  return m === 12 ? (y + 1) + '-01' : y + '-' + ('0' + (m + 1)).slice(-2);
}

// A verified "Part Payment" on a loan may really have been the member's EMI
// or advance EMI (owner, 22-12-2026). It can be counted as EMI with the
// reorder: the money split (interest first, then principal, to the date of
// the receipt) is the same for both, so only the type and the months change.
// Returns '' when the row may be counted as EMI, else why it stays as it is.
function epfMtPartKeepReason_(row, loan) {
  if (!row) return 'not found';
  if (epfSafeCall_(function () { return epfLoanIsBulk_(loan); }, false)) return 'Bulk repayment loan (no monthly EMI).';
  if (!(Number(epfReadCell_(loan, 'EMI Amount')) > 0)) return 'The loan has no monthly EMI amount.';
  const remarks = String(epfReadCell_(row, 'Remarks') || '');
  if (/before the loan (top-up|payout)/i.test(remarks)) return 'Recorded after a loan top-up as a principal reduction (owner\'s rule).';
  if (/legacy interest only/i.test(remarks)) return 'Legacy interest only.';
  if (/late penalty only/i.test(remarks)) return 'Late penalty only (a separate payment).';
  return '';
}

function epfMtReorderPlan_(memberId, accountId, startMonth, convertIds) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const loans = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.filter(function (r) {
    return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && String(epfReadCell_(r, 'Loan Account ID') || '').trim() === accountId;
  });
  if (loans.length !== 1) throw new Error('The member and loan account must match exactly one loan record (found ' + loans.length + ').');
  const loan = loans[0], emi = Number(epfReadCell_(loan, 'EMI Amount')) || 0, emiOf = epfLoanEmiOf_(loan);
  if (!(emi > 0)) throw new Error('The loan record has no monthly EMI amount. Enter it in Member Records → Revise Monthly EMI.');
  const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
  const mine = table.records.filter(function (r) {
    return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId) && String(epfReadCell_(r, 'Loan Account ID') || '').trim() === accountId &&
      epfNormalize_(epfReadCell_(r, 'Verification Status')) === 'verified';
  });
  const alloc = function (r) {
    return epfVerifiedEmiMonthAllocations_(r, emiOf, Number(epfReadCell_(r, 'Total Amount')) || 0, Number(epfReadCell_(r, 'Penalty Amount')) || 0);
  };
  const inSet = [], usedOutside = Object.create(null), parts = [];
  const wantAll = convertIds == null || convertIds === 'ALL';
  const want = Object.create(null);
  if (!wantAll) (Array.isArray(convertIds) ? convertIds : String(convertIds || '').split(/[\s,]+/)).forEach(function (id) { if (String(id).trim()) want[String(id).trim()] = true; });
  mine.forEach(function (r) {
    const d = epfCbDate_(epfReadCell_(r, 'Transaction Date'));
    const type = epfNormalize_(epfReadCell_(r, 'Transaction Type'));
    if (!epfVerifiedEmiDesignation_(r, type)) {
      if (!(d && d >= EPF_CB_BOOK_START_) || type !== 'partpayment') return;
      const id = String(epfReadCell_(r, 'Transaction ID') || '');
      const keep = epfMtPartKeepReason_(r, loan);
      const amount = Math.round(Math.max(0, (Number(epfReadCell_(r, 'Total Amount')) || 0) - (Number(epfReadCell_(r, 'Penalty Amount')) || 0) - Math.max(0, Number(epfReadCell_(r, 'Legacy Interest Paid')) || 0)) * 100) / 100;
      const use = !keep && amount > 0 && (wantAll || !!want[id]);
      parts.push({ id: id, keep: keep, ticked: use });
      if (use) inSet.push({ row: r, date: d, old: {}, convert: amount });
      return;
    }
    const a = alloc(r);
    if (d && d >= EPF_CB_BOOK_START_) { if (Object.keys(a).length) inSet.push({ row: r, date: d, old: a }); }
    else Object.keys(a).forEach(function (k) { usedOutside[k] = (usedOutside[k] || 0) + a[k]; });
  });
  if (!inSet.length && !parts.length) throw new Error('No verified EMI receipts or part payments from 01-10-2026 on ' + accountId + '.');
  inSet.sort(function (a, b) { return a.date - b.date || String(epfReadCell_(a.row, 'Transaction ID')).localeCompare(String(epfReadCell_(b.row, 'Transaction ID'))); });
  const minOld = inSet.reduce(function (m, x) { return Object.keys(x.old).reduce(function (mm, k) { return !mm || k < mm ? k : mm; }, m); }, '');
  const first = epfCbDate_(epfReadCell_(loan, 'First EMI Date'));
  const baseline = epfLoanEmiScheduleBaseline_(loan);
  let lower = baseline ? epfMtNextMonth_(Utilities.formatDate(baseline, tz, 'yyyy-MM')) : '2026-10';
  if (first) { const f = Utilities.formatDate(first, tz, 'yyyy-MM'); if (f > lower) lower = f; }
  let start = String(startMonth || '').trim();
  if (start && !/^\d{4}-\d{2}$/.test(start)) throw new Error('Start month must be yyyy-mm (for example 2026-10).');
  if (!start) start = minOld && minOld < lower ? minOld : lower;
  let cursor = start, room = Math.max(0, emiOf(cursor) - (usedOutside[cursor] || 0)), guard = 0;
  const plan = inSet.map(function (x) {
    let left = x.convert != null ? x.convert : Math.round(Object.keys(x.old).reduce(function (t, k) { return t + x.old[k]; }, 0) * 100) / 100;
    const next = {};
    while (left > 0.005 && guard++ < 2000) {
      if (room <= 0.005) { cursor = epfMtNextMonth_(cursor); room = Math.max(0, emiOf(cursor) - (usedOutside[cursor] || 0)); continue; }
      // Owner's rule (22-12-2026): only whole EMIs count for a month; money
      // short of the next EMI stays a part payment of the loan (no month).
      if (left + 0.5 < room && !EPF_EMI_SHORT_TO_MONTH_) break;
      const take = Math.round(Math.min(room, left) * 100) / 100;
      next[cursor] = Math.round(((next[cursor] || 0) + take) * 100) / 100;
      left = Math.round((left - take) * 100) / 100; room = Math.round((room - take) * 100) / 100;
    }
    const sig = function (o) { return JSON.stringify(Object.keys(o).sort().map(function (k) { return [k, o[k]]; })); };
    let newType = '';
    const payMonth = Utilities.formatDate(x.date, tz, 'yyyy-MM');
    if (x.convert != null) {
      if (!Object.keys(next).length) return { row: x.row, date: x.date, old: x.old, next: next, newType: '', changed: false, short: true };
      newType = Object.keys(next).some(function (k) { return k > payMonth; }) ? 'Advance EMI Payment' : 'EMI Payment';
    } else if (!Object.keys(next).length) newType = 'Part Payment';   // an EMI receipt short of a whole EMI
    x.left = left;
    return { row: x.row, date: x.date, old: x.old, next: next, newType: newType, changed: !!newType || sig(x.old) !== sig(next) };
  });
  return { table: table, loan: loan, emi: emi, start: start, plan: plan, parts: parts };
}

// One row of "Verified EMI Allocation Audit" (the sheet is made when needed).
function epfMtEmiAudit_(fields) {
  const name = 'Verified EMI Allocation Audit', headers = ['Audit ID', 'Recorded At', 'Administrator', 'Member ID', 'Loan Account ID', 'Transaction ID', 'Previous Allocation', 'New Allocation', 'Reason', 'Status'];
  if (!epfFindSheet_(name)) {
    const sheet = epfGetSpreadsheet_().insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold'); sheet.setFrozenRows(1);
    epfCacheDirty_();
  }
  epfEnsureColumns_(name, headers);
  epfAppendRecordUnlocked_(name, Object.assign({ 'Audit ID': epfNewId_('EMIA'), 'Recorded At': new Date() }, fields));
}

function epfAdminReorderEmiMonths(token, memberId, accountId, startMonth, reasonValue, apply, expected, convertIds) {
  let lock = null;
  try {
    const admin = epfRequireAdmin_(token);
    memberId = String(memberId || '').trim(); accountId = String(accountId || '').trim();
    const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
    const label = function (o) { return Object.keys(o).sort().map(function (k) { return epfMtMonthLabel_(k) + (Math.abs(o[k] - 0) > 0 ? ' ₹' + Number(o[k]).toLocaleString('en-IN') : ''); }).join(', '); };
    if (apply === true && !EPF_MT_APPROVING_) throw new Error('This change needs a second administrator: prepare it, then another administrator approves it.');
    if (apply === true) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    const p = epfMtReorderPlan_(memberId, accountId, startMonth, convertIds);
    p.plan.filter(function (x) { return x.short; }).forEach(function (x) {
      const part = p.parts.find(function (y) { return y.id === String(epfReadCell_(x.row, 'Transaction ID') || ''); });
      if (part) { part.ticked = false; part.keep = 'Less than a whole EMI: stays a part payment of the loan.'; }
    });
    p.plan = p.plan.filter(function (x) { return !x.short; });
    const rows = p.plan.map(function (x) {
      return { id: String(epfReadCell_(x.row, 'Transaction ID') || ''), date: Utilities.formatDate(x.date, tz, 'dd-MM-yyyy'), type: String(epfReadCell_(x.row, 'Transaction Type') || ''),
        newType: x.newType, amount: Number(epfReadCell_(x.row, 'Total Amount')) || 0, before: x.newType && x.newType !== 'Part Payment' ? 'Part payment (no EMI month)' : label(x.old), after: label(x.next) || 'no EMI month (part payment of the loan)', changed: x.changed };
    });
    // Part payments not counted as EMI (unticked, or kept by a rule).
    const kept = p.parts.filter(function (x) { return !x.ticked; }).map(function (x) {
      const r = p.table.records.find(function (t) { return String(epfReadCell_(t, 'Transaction ID') || '') === x.id; });
      return { id: x.id, date: r ? Utilities.formatDate(epfCbDate_(epfReadCell_(r, 'Transaction Date')), tz, 'dd-MM-yyyy') : '', amount: r ? Number(epfReadCell_(r, 'Total Amount')) || 0 : 0, keep: x.keep };
    });
    const convert = p.parts.filter(function (x) { return x.ticked; }).map(function (x) { return x.id; });
    const signature = JSON.stringify(rows.map(function (r) { return [r.id, r.before, r.after, r.newType]; }));
    const changed = rows.filter(function (r) { return r.changed; }).length;
    if (apply !== true) return { success: true, start: p.start, emi: p.emi, rows: rows, kept: kept, convert: convert, changed: changed, signature: signature };
    const reason = String(reasonValue || '').trim();
    if (reason.length < 10) throw new Error('Enter a reason of at least 10 characters.');
    if (expected !== signature) throw new Error('The receipts changed after the preview. Press Preview again.');
    if (!changed) return { success: true, message: 'The EMI months are already in date order. Nothing was changed.' };
    epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['EMI Month', 'EMI Months', 'EMI Month Allocation Details']);
    const table = epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, true);
    p.plan.forEach(function (x) {
      if (!x.changed) return;
      const id = String(epfReadCell_(x.row, 'Transaction ID') || '');
      const fresh = table.records.find(function (r) { return String(epfReadCell_(r, 'Transaction ID') || '') === id; });
      if (!fresh) throw new Error('Loan transaction ' + id + ' was not found while saving.');
      const months = Object.keys(x.next).sort();
      epfMtEmiAudit_({ 'Administrator': admin.userId, 'Member ID': memberId,
        'Loan Account ID': accountId, 'Transaction ID': id,
        'Previous Allocation': JSON.stringify(['EMI Month', 'EMI Months', 'EMI Month Allocation Details'].reduce(function (o, k) { o[k] = epfReadCell_(fresh, k); return o; }, {})),
        'New Allocation': JSON.stringify(x.newType ? { type: x.newType, months: x.next } : x.next),
        'Reason': (x.newType === 'Part Payment' ? 'LESS THAN A WHOLE EMI: PART PAYMENT · ' : (x.newType ? 'PART PAYMENT COUNTED AS ' + x.newType.toUpperCase() + ' · ' : 'REORDER IN DATE ORDER · ')) + reason, 'Status': 'APPLIED' });
      const set = { 'EMI Month': months[0] || '', 'EMI Months': JSON.stringify(months), 'EMI Month Allocation Details': JSON.stringify(x.next) };
      if (x.newType === 'Part Payment') {
        set['Transaction Type'] = x.newType;
        set['Remarks'] = String(epfReadCell_(fresh, 'Remarks') || '') + ' | Recorded as ' + String(epfReadCell_(fresh, 'Transaction Type') || 'EMI') + '; less than a whole EMI, so a part payment of the loan (amounts, interest and principal unchanged) · ' + reason;
      } else if (x.newType) {
        set['Transaction Type'] = x.newType;
        set['Remarks'] = String(epfReadCell_(fresh, 'Remarks') || '') + ' | Recorded as Part Payment; counted as ' + x.newType + ' for ' + months.map(epfMtMonthLabel_).join(', ') + ' (amounts, interest and principal unchanged) · ' + reason;
      }
      epfSetRecordFields_(table, fresh, set);
    });
    const conv = rows.filter(function (r) { return r.newType && r.newType !== 'Part Payment'; }).length;
    return { success: true, message: changed + ' receipt(s) now count for the EMI months in date order (from ' + epfMtMonthLabel_(p.start) + ')' + (conv ? ', ' + conv + ' of them recorded as part payment and now counted as EMI / advance EMI' : '') + '. Amounts, principal and interest were not changed; each change is in Verified EMI Allocation Audit.' };
  } catch (error) { return { success: false, message: error.message || 'The EMI months could not be reordered.' }; }
  finally { if (lock) lock.releaseLock(); }
}

/* ------------------------------------------------------------------ */
/* Cancel (nullify) the late penalty                                   */
/* ------------------------------------------------------------------ */
// Pending late penalty recorded on the loan (Outstanding Penalty) is set to
// 0 with a "Penalty Waiver" row in Loan Transactions and the Loan Account
// Ledger, so the member's balance shows it. No Journal is posted: a pending
// penalty was never income. Penalty already TAKEN from a payment is moved to
// the loan EMI with "Move penalty to loan EMI" (PenaltyMove.js).
function epfMtPenaltyLoans_(memberId) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  return epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true).records.filter(function (r) {
    return (!memberId || epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId)) && epfLoanIsOpen_(r) && (Number(epfReadCell_(r, 'Outstanding Penalty')) || 0) > 0.005;
  }).map(function (r) {
    const asOf = epfCbDate_(epfReadCell_(r, 'Outstanding As Of Date'));
    return { row: r, memberId: String(epfReadCell_(r, 'Member ID') || '').trim(), account: String(epfReadCell_(r, 'Loan Account ID') || '').trim(),
      penalty: Math.round((Number(epfReadCell_(r, 'Outstanding Penalty')) || 0) * 100) / 100, asOf: asOf ? Utilities.formatDate(asOf, tz, 'dd-MM-yyyy') : '' };
  });
}

function epfAdminCancelLatePenalty(token, memberId, accountId, reasonValue, apply, expected) {
  let lock = null;
  try {
    const admin = epfRequireAdmin_(token);
    memberId = String(memberId || '').trim(); accountId = String(accountId || '').trim();
    const all = memberId === '*ALL*';
    if (!all && !memberId) throw new Error('Choose a member.');
    if (apply === true && !EPF_MT_APPROVING_) throw new Error('This change needs a second administrator: prepare it, then another administrator approves it.');
    if (apply === true) { lock = LockService.getScriptLock(); lock.waitLock(25000); }
    const items = epfMtPenaltyLoans_(all ? '' : memberId).filter(function (x) { return !accountId || x.account === accountId; });
    const names = Object.create(null);
    epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (r) { names[String(epfReadCell_(r, 'Member ID') || '').trim().toUpperCase()] = String(epfReadCell_(r, 'Full Name') || '').trim(); });
    const rows = items.map(function (x) { return { memberId: x.memberId, name: names[x.memberId.toUpperCase()] || '', account: x.account, penalty: x.penalty, asOf: x.asOf }; });
    const total = Math.round(rows.reduce(function (t, x) { return t + x.penalty; }, 0) * 100) / 100;
    const signature = JSON.stringify(rows.map(function (x) { return [x.memberId, x.account, x.penalty]; }));
    if (apply !== true) return { success: true, rows: rows, total: total, signature: signature };
    const reason = String(reasonValue || '').trim();
    if (reason.length < 10) throw new Error('Enter a reason of at least 10 characters (for example the Society decision).');
    if (expected !== signature) throw new Error('The penalties changed after the preview. Press Preview again.');
    if (!items.length) return { success: true, message: 'No pending late penalty was found. Nothing was changed.' };
    epfEnsureColumns_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, ['Transaction ID', 'Loan Account ID', 'Member ID', 'Transaction Date', 'Transaction Type', 'Principal Amount', 'Interest Amount', 'Penalty Amount', 'Penalty Due', 'Total Amount', 'Receipt Number', 'Payment Mode', 'Bank/UPI Reference', 'Verification Status', 'Verified By', 'Remarks', 'Accounting Status', 'Accounting Reference', 'New Outstanding Principal', 'New Outstanding Interest', 'New Outstanding Penalty']);
    const loanTable = epfReadTable_(EPF_PORTAL_SHEETS.LOANS, true);
    let done = 0;
    items.forEach(function (x) {
      const fresh = loanTable.records.find(function (r) { return r._rowNumber === x.row._rowNumber; });
      if (!fresh || Math.abs((Number(epfReadCell_(fresh, 'Outstanding Penalty')) || 0) - x.penalty) > 0.01) throw new Error('The penalty on ' + x.account + ' changed while saving. Press Preview again. ' + done + ' loan(s) were already done.');
      const principal = Number(epfReadCell_(fresh, 'Outstanding Principal')) || Number(epfReadCell_(fresh, 'Principal Outstanding')) || 0;
      const interest = Number(epfReadCell_(fresh, 'Outstanding Interest')) || 0;
      const txId = epfNewId_('LTX'), now = new Date();
      const remarks = 'Late penalty cancelled ₹' + x.penalty.toLocaleString('en-IN') + ' (not yet introduced by the Society) · ' + reason;
      epfAppendRecordUnlocked_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, { 'Transaction ID': txId, 'Loan Account ID': x.account, 'Member ID': x.memberId, 'Transaction Date': now,
        'Transaction Type': 'Penalty Waiver', 'Principal Amount': 0, 'Interest Amount': 0, 'Penalty Amount': -x.penalty, 'Penalty Due': 0, 'Total Amount': 0,
        'Receipt Number': '', 'Payment Mode': 'Administrator adjustment', 'Bank/UPI Reference': '', 'Verification Status': 'VERIFIED', 'Verified By': admin.userId,
        'Accounting Status': 'NOT_REQUIRED', 'Accounting Reference': '', 'New Outstanding Principal': principal, 'New Outstanding Interest': interest, 'New Outstanding Penalty': 0, 'Remarks': remarks });
      epfWriteLoanAccountLedgerEntry_({ 'Ledger Entry ID': txId, 'Loan Account ID': x.account, 'Application ID': epfReadCell_(fresh, 'Application ID') || '', 'Member ID': x.memberId,
        'Loan Type': epfReadCell_(fresh, 'Loan Type') || '', 'Entry Type': 'PENALTY_WAIVER', 'Transaction Date': now, 'Principal Disbursed': 0, 'Principal Repaid': 0, 'Interest Paid': 0,
        'Penalty Assessed': -x.penalty, 'Penalty Paid': 0, 'Total Amount': 0, 'Outstanding Principal After': principal, 'Outstanding Interest After': interest, 'Outstanding Penalty After': 0,
        'Receipt Number': '', 'Payment Mode': 'Administrator adjustment', 'Bank/UPI Reference': '', 'Verification Status': 'VERIFIED', 'Verified By': admin.userId, 'Remarks': remarks }, true);
      epfSetRecordFields_(loanTable, fresh, { 'Outstanding Penalty': 0 });
      done += 1;
    });
    return { success: true, message: 'Late penalty cancelled on ' + done + ' loan(s), ₹' + total.toLocaleString('en-IN') + ' in all. Each is a "Penalty Waiver" row in Loan Transactions and the loan ledger; no Journal entry (the penalty was never income).' };
  } catch (error) { return { success: false, message: error.message || 'The penalty could not be cancelled.' }; }
  finally { if (lock) lock.releaseLock(); }
}

// Penalty of one member: pending on each loan, and penalty already taken
// from payments (still in Penalty Income), for the Member-wise page.
function epfMtMemberPenalty_(memberId) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const start = epfLatePenaltyStart_();
  const pending = epfSafeCall_(function () { return epfMtPenaltyLoans_(memberId).map(function (x) { return { account: x.account, penalty: x.penalty, asOf: x.asOf }; }); }, []) || [];
  const taken = epfSafeCall_(function () {
    return epfPenaltyMoveEntries_().filter(function (x) { return epfMemberIdMatches_(x.entry.memberId, memberId); }).map(function (x) {
      return { journalId: x.entry.id, date: x.entry.date ? Utilities.formatDate(x.entry.date, tz, 'dd-MM-yyyy') : '', source: x.entry.sourceId, reference: x.entry.reference,
        loanAccountId: x.entry.loanAccountId, taken: x.taken, left: x.penalty, movedBy: x.movedBy };
    });
  }, []) || [];
  return { start: start ? Utilities.formatDate(start, tz, 'dd-MM-yyyy') : '', startIso: start ? Utilities.formatDate(start, tz, 'yyyy-MM-dd') : '', pending: pending, taken: taken };
}

/* ------------------------------------------------------------------ */
/* Two-level review and audit of clean-up actions (owner, 21-12-2026)  */
/* ------------------------------------------------------------------ */
// Every clean-up change made from Member-wise Transactions is first PREPARED
// by one administrator and carried out only when a SECOND administrator
// approves it. While it is carried out, no email goes to the member
// (EPF_SUPPRESS_EMAIL_, checked in epfSendSocietyEmail_). Every request stays
// in the sheet "Member Cleanup Requests" and can be opened again for audit
// (Finance and Registers → Clean-up Audit).
const EPF_MT_REQ_SHEET_ = 'Member Cleanup Requests';
const EPF_MT_REQ_HEADERS_ = ['Request ID', 'Prepared At', 'Prepared By', 'Member ID', 'Member Name', 'Action', 'Target', 'Loan Account ID', 'Amount',
  'Details', 'What Will Change', 'Reason', 'Status', 'Reviewed By', 'Reviewed At', 'Review Note', 'Result', 'Audit Status', 'Audit Note', 'Audited By', 'Audited At'];
const EPF_MT_ACTIONS_ = {
  REMOVE_ENTRY: 'Remove a duplicate or wrong booking',
  REJECT_PAYMENT: 'Reject a payment submitted twice',
  REORDER_EMI: 'Put EMI months in date order (part payments counted as EMI where ticked)',
  MOVE_PENALTY: 'Move penalty taken to the loan EMI',
  CANCEL_PENALTY: 'Cancel pending late penalty',
  SET_PENALTY_START: 'Set the late penalty start date',
  PNB_RESET: 'Reset all PNB records from 01-10-2026 (statements to be uploaded again)',
  REALLOCATE: 'Reallocate an accounted receipt after audit',
  TALLY_SPLIT: 'Correct how a Tally receipt was divided between shares, share fee and loan',
  LOAN_TO_SHARES: 'Move a payment from the loan to shares and share fee',
  SHARES_TO_LOAN: 'Move a payment from shares and share fee to the loan',
  HEAD_MOVE: 'Put a receipt or payment under its correct head',
  MEMBER_MOVE: 'Move a payment to the member it belongs to',
  SHARE_COUNT: 'Correct the number of shares of a member',
  REVISE_EMI: 'Revise the monthly EMI of a loan',
  DEPOSIT_ADJUST: 'Adjust a loan against deposit with the member’s fixed deposit'
};
let EPF_SUPPRESS_EMAIL_ = false;
// Set only while a second administrator's approval is being carried out.
let EPF_MT_APPROVING_ = false;

function epfMtReqTable_() {
  if (!epfFindSheet_(EPF_MT_REQ_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_MT_REQ_SHEET_);
    sheet.getRange(1, 1, 1, EPF_MT_REQ_HEADERS_.length).setValues([EPF_MT_REQ_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_MT_REQ_SHEET_, EPF_MT_REQ_HEADERS_);
}

function epfMtReqOut_(row) {
  const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
  const when = function (v) { const d = v instanceof Date ? v : (v ? new Date(v) : null); return d && !isNaN(d.getTime()) ? Utilities.formatDate(d, tz, 'dd-MM-yyyy HH:mm') : ''; };
  const o = {};
  EPF_MT_REQ_HEADERS_.forEach(function (h) { const v = epfReadCell_(row, h); o[h] = v instanceof Date ? when(v) : (v == null ? '' : v); });
  o.actionLabel = EPF_MT_ACTIONS_[o['Action']] || o['Action'];
  const s = epfMtReqState_(row);
  o.state = s.state; o.stateText = s.text; o.canDecide = s.canDecide;
  return o;
}

// Where a request really stands (owner, 23-12-2026: an approval that did not go
// through). The answer of an approval can be lost, or the work can be cut off,
// so for the share / loan corrections the books are looked at, not only the
// status: the correction row is written last, the Journal entry first.
//   canDecide: it can be approved (again), because nothing of it was posted.
const EPF_MT_CORRECTIONS_ = { TALLY_SPLIT: 'Tally Split Corrections', LOAN_TO_SHARES: 'Loan To Shares Corrections', SHARES_TO_LOAN: 'Shares To Loan Corrections', HEAD_MOVE: 'Head Corrections', MEMBER_MOVE: 'Member Moves', SHARE_COUNT: 'Share Count Corrections', DEPOSIT_ADJUST: 'Loan Transactions' };

function epfMtPosted_(action, requestId) {
  if (action === 'DEPOSIT_ADJUST') {
    const source = 'DEPADJ-' + requestId, j = epfCbJournalEntries_().find(function (x) { return x.sourceId === source; });
    if (j) return { done: true, id: source, journalId: j.id };
    return epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.some(function (r) { return String(epfReadCell_(r, 'Receipt Number')) === source; }) ? { done: false, id: source, journalId: '',
      text: ' was cut off part-way: the loan is reduced (' + source + '), but the Journal entry is missing. It cannot be approved or prepared again, so that nothing is posted twice. The Journal entry has to be made by hand first.' } : null;
  }
  // A corrected head from or to the loan is written in the sheets of the loan corrections.
  const row = (action === 'HEAD_MOVE' ? EPF_HM_ACTIONS_ : [action]).map(function (a) {
    const sheet = EPF_MT_CORRECTIONS_[a];
    return epfFindSheet_(sheet) ? epfReadTable_(sheet, false).records.find(function (r) { return String(epfReadCell_(r, 'Request ID') || '').trim() === requestId; }) : null;
  }).filter(Boolean)[0] || null;
  if (row) return { done: true, id: String(epfReadCell_(row, 'Correction ID')), journalId: String(epfReadCell_(row, 'Journal Entry ID')) };
  const e = epfCbJournalEntries_().find(function (x) { return x.description.indexOf('(' + requestId + ')') >= 0; });
  return e ? { done: false, id: e.sourceId, journalId: e.id } : null;
}

function epfMtReqState_(row) {
  const v = function (f) { return String(epfReadCell_(row, f) == null ? '' : epfReadCell_(row, f)).trim(); };
  const status = v('Status'), id = v('Request ID'), action = v('Action'), at = epfReadCell_(row, 'Reviewed At'), when = at instanceof Date ? at : (at ? new Date(at) : null);
  const by = (v('Reviewed By') ? ' by ' + v('Reviewed By') : '') + (when && !isNaN(when.getTime()) ? ' on ' + Utilities.formatDate(when, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy HH:mm') : '');
  if (status === 'PENDING_APPROVAL') return { state: 'WAITING', canDecide: true, text: 'Waiting for approval by the Audit Cell or an administrator other than ' + v('Prepared By') + '. Nothing is changed yet.' };
  if (status === 'DONE') return { state: 'DONE', canDecide: false, text: 'Approved and carried out' + by + '. Nothing more to do.' };
  if (status === 'REJECTED') return { state: 'REJECTED', canDecide: false, text: 'Rejected or withdrawn' + by + '. Nothing was changed.' };
  if (status !== 'APPROVING' && status !== 'FAILED') return { state: status, canDecide: false, text: status };
  // Google stops any work after 6 minutes, so before that it may still be running.
  if (status === 'APPROVING' && when && Date.now() - when.getTime() < 7 * 60000) return { state: 'RUNNING', canDecide: false, text: 'It is being carried out now (approved' + by + '). Look again in a few minutes; do not prepare it again.' };
  if (!EPF_MT_CORRECTIONS_[action]) return { state: 'FAILED', canDecide: false, text: status === 'FAILED' ? 'Approved' + by + ', but it could not be carried out. Read the result.' : 'The approval' + by + ' was cut off. Check the member’s records before anything is prepared again.' };
  const p = epfMtPosted_(action, id);
  if (p && p.done) return { state: 'DONE', canDecide: false, posted: p, text: 'Carried out as ' + p.id + ' (Journal ' + p.journalId + ')' + by + '. Nothing more to do.' };
  if (p) return { state: 'PART', canDecide: false, posted: p, text: p.text ? 'The approval' + by + p.text : 'The approval' + by + ' was cut off part-way: Journal ' + p.journalId + ' is posted, but the shares and the loan may not follow it. It cannot be approved or prepared again, so that nothing is posted twice. The shares and the loan have to be checked against ' + p.journalId + ' first.' };
  return { state: 'RETRY', canDecide: true, text: 'The approval' + by + ' did not go through and nothing was posted. It can be approved again.' };
}

// The request still open for the same correction (null = none).
function epfMtOpenCorrection_(action, target, receiptKeys) {
  if (!epfFindSheet_(EPF_MT_REQ_SHEET_)) return null;
  return epfReadTable_(EPF_MT_REQ_SHEET_, false).records.filter(function (r) {
    // One entry can wait for one correction of its head only, whichever screen prepared it.
    if ((EPF_HM_ACTIONS_.indexOf(action) >= 0 ? EPF_HM_ACTIONS_ : [action]).indexOf(String(epfReadCell_(r, 'Action'))) < 0 || !/^(PENDING_APPROVAL|APPROVING|FAILED)$/.test(String(epfReadCell_(r, 'Status')))) return false;
    if (action !== 'TALLY_SPLIT') return String(epfReadCell_(r, 'Target')).trim() === target;
    let d = {};
    try { d = JSON.parse(String(epfReadCell_(r, 'Details') || '{}')); } catch (ignore) { d = {}; }
    return (d.receipts || []).some(function (x) { return receiptKeys.indexOf(x.key) >= 0; });
  }).map(function (r) { return { id: String(epfReadCell_(r, 'Request ID')), by: String(epfReadCell_(r, 'Prepared By')), status: String(epfReadCell_(r, 'Status')), state: epfMtReqState_(r).state }; })
    // One that failed without posting anything does not stop a new one.
    .filter(function (x) { return x.state !== 'DONE' && !(x.status === 'FAILED' && x.state === 'RETRY'); })[0] || null;
}

// One request with its real status (the MCR number anywhere in the portal).
// Open to administrators and the Audit Cell.
function epfAdminGetCleanup(token, requestId) {
  try {
    const admin = epfAuditRun_(token, 'ANY', function (a) { return a; }), id = String(requestId || '').trim();
    const row = epfFindSheet_(EPF_MT_REQ_SHEET_) ? epfReadTable_(EPF_MT_REQ_SHEET_, false).records.find(function (r) { return String(epfReadCell_(r, 'Request ID')).trim() === id; }) : null;
    if (!row) throw new Error('Request ' + id + ' was not found.');
    const out = epfMtReqOut_(row);
    if (admin.role === 'AUDITOR' && out.canDecide && epfAuditSamePerson_(admin.userId, out['Prepared By'])) out.blocked = epfLvSameText_(out['Prepared By']);
    return { success: true, me: admin.userId, row: out };
  } catch (error) { return { success: false, message: error.message || 'The request could not be read.' }; }
}

// What the change will do, worked out when it is prepared (shown to the
// approver) and checked again when it is approved.
function epfMtReqPreview_(token, action, input) {
  const money = function (n) { return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
  if (action === 'REMOVE_ENTRY') {
    const e = epfCbJournalEntries_().find(function (x) { return x.id === input.target; });
    if (!e) throw new Error('Entry ' + input.target + ' was not found or is already removed.');
    if (!(e.move.CASH || e.move.PNB)) throw new Error('Entry ' + input.target + ' moved no cash or bank money; remove it from its own screen.');
    if (e.sourceType !== 'PAYMENT_INTIMATION' && e.sourceType !== 'ADMIN_RECEIPT' && !/^LOAN_FUND_|^CASHBANK_/i.test(e.sourceType)) throw new Error('This entry comes from ' + e.sourceType + ' and cannot be removed here.');
    epfLsRequireNotMoved_([e.id, e.sourceId]);
    const amount = epfCbRound_(e.move.PNB || e.move.CASH);
    return { memberId: e.memberId, amount: Math.abs(amount), loan: e.loanAccountId,
      text: (e.sourceType === 'PAYMENT_INTIMATION' ? 'Void payment ' + epfMtBaseId_(e.sourceId) : (e.sourceType === 'ADMIN_RECEIPT' ? 'Void office receipt ' + e.sourceId : 'Reverse entry ' + e.id)) +
        ' of ' + money(Math.abs(amount)) + ' (' + epfCbCategory_(e) + ', ' + (e.move.CASH ? 'cash' : 'PNB') + ', ' + Utilities.formatDate(e.date, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + '). Its Journal entry is reversed; the member\'s share / loan balance goes back by the same amount.', key: e.id };
  }
  if (action === 'REJECT_PAYMENT') {
    const row = epfReadTable_(EPF_PORTAL_SHEETS.PAYMENT_INTIMATIONS, true).records.find(function (r) { return String(epfReadCell_(r, 'Intimation ID') || '').trim() === input.target; });
    if (!row) throw new Error('Payment ' + input.target + ' was not found.');
    const st = String(epfReadCell_(row, 'Verification Status') || '').toUpperCase();
    if (st !== 'PENDING') throw new Error('Payment ' + input.target + ' is ' + (st || 'not pending') + '; only a payment waiting for verification can be rejected here.');
    const amount = Number(epfReadCell_(row, 'Total Amount')) || 0;
    return { memberId: String(epfReadCell_(row, 'Member ID') || '').trim(), amount: amount, loan: '', key: st,
      text: 'Reject payment ' + input.target + ' of ' + money(amount) + ' (submitted twice). Nothing was in the books for it, so no balance changes.' };
  }
  if (action === 'REORDER_EMI') {
    const p = epfAdminReorderEmiMonths(token, input.memberId, input.loan, input.start, '', false, '', input.convert == null || input.convert === '' ? [] : input.convert);
    if (!p.success) throw new Error(p.message);
    const ch = p.rows.filter(function (r) { return r.changed; });
    if (!ch.length) throw new Error('The EMI months on ' + input.loan + ' are already in date order.');
    return { memberId: input.memberId, amount: 0, loan: input.loan, key: p.signature, start: p.start, convert: p.convert,
      text: 'On ' + input.loan + ', from ' + epfMtMonthLabel_(p.start) + ': ' + ch.map(function (r) { return r.id + ' (' + r.date + ', ' + money(r.amount) + (r.newType === 'Part Payment' ? ', ' + r.type + ' → Part Payment' : (r.newType ? ', part payment → ' + r.newType : '')) + '): ' + (r.before || '–') + ' → ' + r.after; }).join('; ') +
        (p.kept.length ? '. Kept as part payment: ' + p.kept.map(function (k) { return k.id + ' (' + k.date + ', ' + money(k.amount) + ')'; }).join(', ') : '') + '. Amounts, principal and interest do not change.' };
  }
  if (action === 'MOVE_PENALTY') {
    const r = epfAdminMovePenaltyToLoan(token, input.target, input.amount, input.month || '', 'Preview for clean-up request', false);
    if (!r || !r.success) throw new Error(r && r.message || 'The penalty move could not be previewed.');
    const item = epfPenaltyMoveEntries_().find(function (x) { return x.entry.id === input.target; });
    return { memberId: item ? item.entry.memberId : input.memberId, amount: input.amount === '' || input.amount == null ? (item ? item.penalty : 0) : Number(input.amount), loan: item ? item.entry.loanAccountId : '',
      key: item ? String(item.penalty) : '', text: (r.summary || ('Move the penalty in ' + input.target + ' to the loan EMI.')) + ' ' + (r.changes || []).join(' ') };
  }
  if (action === 'CANCEL_PENALTY') {
    const r = epfAdminCancelLatePenalty(token, input.memberId, input.loan || '', '', false);
    if (!r.success) throw new Error(r.message);
    if (!r.rows.length) throw new Error('No pending late penalty was found.');
    return { memberId: input.memberId, amount: r.total, loan: input.loan || '', key: r.signature,
      text: 'Cancel pending late penalty of ' + money(r.total) + ' on ' + r.rows.length + ' loan(s): ' + r.rows.slice(0, 20).map(function (x) { return (x.name || x.memberId) + ' ' + x.account + ' ' + money(x.penalty); }).join('; ') + (r.rows.length > 20 ? '; …' : '') + '. Outstanding penalty becomes 0 (a "Penalty Waiver" row on each loan).' };
  }
  if (action === 'SET_PENALTY_START') {
    const d = input.date ? epfCbDate_(input.date) : null;
    if (input.date && !d) throw new Error('Enter a valid date, or leave it blank for no late penalty.');
    return { memberId: '', amount: 0, loan: '', key: d ? Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'yyyy-MM-dd') : '',
      text: d ? 'Late penalty only for EMIs due on or after ' + Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy') + '.' : 'No late penalty for any EMI until a start date is set.' };
  }
  if (action === 'PNB_RESET') {
    const r = epfAdminPnbResetPreview(token);
    if (!r.success) throw new Error(r.message);
    if (!r.entries && !r.pending && !r.lines) throw new Error('There is nothing to reset: no PNB entry, waiting payment or uploaded statement line from 01-10-2026.');
    return { memberId: '*ALL*', amount: Math.round(((r.pnbIn || 0) - (r.pnbOut || 0)) * 100) / 100, loan: '', key: r.key,
      text: r.text + (r.warnings.length ? ' To check afterwards: ' + r.warnings.slice(0, 8).join(' ') : '') };
  }
  if (action === 'REALLOCATE') return epfAuditReallocPreview_(token, input);
  if (action === 'TALLY_SPLIT') {
    const p = epfPrWithBridgeMemo_(function () { return epfRsPlan_(input); });
    return { memberId: p.memberId, amount: Math.max(Math.abs(p.loan), Math.abs(p.share), Math.abs(p.fee)), loan: p.loan ? p.plan : '', key: p.key, text: p.text };
  }
  if (action === 'LOAN_TO_SHARES') {
    const p = epfLsPlan_(input), b = p.back ? p.was : null;
    return { memberId: p.memberId, amount: b ? epfCbRound_((Number(epfReadCell_(b, 'Shares Amount')) || 0) + (Number(epfReadCell_(b, 'Share Fee')) || 0)) : p.move, loan: p.account, key: p.key, text: p.text };
  }
  if (action === 'SHARES_TO_LOAN') {
    const p = epfSlPlan_(input), b = p.back ? p.was : null;
    return { memberId: p.memberId, amount: b ? epfCbRound_((Number(epfReadCell_(b, 'Shares Amount')) || 0) + (Number(epfReadCell_(b, 'Share Fee')) || 0)) : p.move, loan: p.account, key: p.key, text: p.text };
  }
  if (action === 'HEAD_MOVE') {
    const p = epfHmPlan_(input);
    return { memberId: p.memberId, amount: p.amount, loan: p.loan, key: p.key, text: p.text };
  }
  if (action === 'MEMBER_MOVE') {
    const p = epfMmPlan_(epfAuditRun_(token, 'ANY', function (a) { return a; }), input);
    return { memberId: p.from.id, amount: p.rec.amount, loan: p.rec.loanAccountId || '', key: p.key, text: p.text };
  }
  if (action === 'SHARE_COUNT') {
    const p = epfScPlan_(epfAuditRun_(token, 'ANY', function (a) { return a; }), input);
    return { memberId: p.memberId, amount: Math.abs(p.now - p.after) * 100, loan: '', key: p.key, text: p.text };
  }
  if (action === 'REVISE_EMI') {
    const p = epfErPlan_(input);
    return { memberId: p.memberId, amount: p.emi, loan: p.account, key: p.key, text: p.text };
  }
  if (action === 'DEPOSIT_ADJUST') {
    const p = epfEzdPlan_(input);
    return { memberId: p.memberId, amount: p.amount, loan: p.loanId, key: p.key, text: p.text };
  }
  throw new Error('Unknown clean-up action.');
}

function epfAdminPrepareCleanup(token, input) {
  let admin;
  try { admin = epfAuditRun_(token, 'ANY', function (a) { return a; }); } catch (error) { return { success: false, message: error.message || 'Please sign in again.' }; }
  // The Audit Cell does not prepare: what it moves is moved at once (owner, 26-12-2026).
  if (admin.role === 'AUDITOR') return epfAuditRun_(token, 'AUDITOR', function () { return epfAuditHeadNow_(token, admin, input || {}); });
  return epfMtPrepare_(token, admin, input);
}

function epfMtPrepare_(token, admin, input) {
  try {
    input = input || {};
    const action = String(input.action || '').trim().toUpperCase();
    if (!EPF_MT_ACTIONS_[action]) throw new Error('Choose what to do.');
    epfSfPurposeOnlyAdmin2_(admin, action);
    const reason = String(input.reason || '').trim();
    if (reason.length < 10) throw new Error('Enter a reason of at least 10 characters.');
    input.target = String(input.target || '').trim(); input.memberId = String(input.memberId || '').trim(); input.loan = String(input.loan || '').trim();
    const pv = epfMtReqPreview_(token, action, input);
    const table = epfMtReqTable_();
    const same = EPF_MT_CORRECTIONS_[action] ? epfMtOpenCorrection_(action, input.target, (input.receipts || []).map(function (x) { return x.key; })) : null;
    if (same) return { success: false, requestId: same.id, message: same.state === 'PART' ? 'An earlier approval of this correction (' + same.id + ') was cut off part-way. Do not prepare it again; open it to see what is posted.'
      : 'This correction is already prepared (' + same.id + ', by ' + same.by + ') and waits for approval. Do not prepare it again: open it and approve or reject it there.' };
    const open = table.records.find(function (r) {
      return String(epfReadCell_(r, 'Status')) === 'PENDING_APPROVAL' && String(epfReadCell_(r, 'Action')) === action &&
        String(epfReadCell_(r, 'Target')) === (input.target || input.loan || input.memberId) && String(epfReadCell_(r, 'Member ID')) === (pv.memberId || input.memberId);
    });
    if (open) return { success: false, requestId: String(epfReadCell_(open, 'Request ID')), message: 'This change is already prepared (' + epfReadCell_(open, 'Request ID') + ', by ' + epfReadCell_(open, 'Prepared By') + ') and waits for approval. Do not prepare it again: open it and approve or reject it there.' };
    const memberId = pv.memberId || input.memberId;
    let name = '';
    if (memberId && memberId !== '*ALL*') { const m = epfGetMemberRecord_(memberId); name = m ? String(epfReadCell_(m, 'Full Name') || '').trim() : ''; }
    const id = epfNewId_('MCR');
    epfAppendRecord_(EPF_MT_REQ_SHEET_, { 'Request ID': id, 'Prepared At': new Date(), 'Prepared By': admin.userId, 'Member ID': memberId === '*ALL*' ? 'ALL MEMBERS' : memberId,
      'Member Name': name, 'Action': action, 'Target': input.target || input.loan || input.memberId, 'Loan Account ID': pv.loan || input.loan || '', 'Amount': pv.amount || 0,
      'Details': JSON.stringify({ target: input.target, memberId: input.memberId, loan: input.loan, start: pv.start || input.start || '', convert: pv.convert || [], amount: input.amount == null ? '' : input.amount, month: input.month || '', date: input.date || '', receipts: input.receipts || [], charge: !!input.charge, share: input.share == null ? '' : input.share, fee: input.fee == null ? '' : input.fee, from: input.from || '', to: input.to || '', member: input.member || '', application: input.application || '', back: !!input.back, key: pv.key }),
      'What Will Change': pv.text, 'Reason': reason, 'Status': 'PENDING_APPROVAL', 'Audit Status': 'OPEN' });
    return { success: true, requestId: id, message: 'Prepared as ' + id + '. A second administrator (Member-wise Transactions → Waiting for approval) or the Audit Cell must approve it. Nothing is changed until then.', text: pv.text };
  } catch (error) { return { success: false, message: error.message || 'The change could not be prepared.' }; }
}

// A second administrator or the Audit Cell decides (owner, 23-12-2026).
function epfAdminDecideCleanup(token, requestId, decision, note) {
  try { return epfAuditRun_(token, 'ANY', function (admin) { return epfSwDecided_(token, requestId, decision, epfMtDecide_(token, admin, requestId, decision, note)); }); }
  catch (error) { return { success: false, message: error.message || 'The decision could not be saved.' }; }
}

function epfMtDecide_(token, admin, requestId, decision, note) {
  try {
    const who = epfAuditWho_(admin);
    const table = epfMtReqTable_();
    const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Request ID')) === String(requestId || '').trim(); });
    if (!row) throw new Error('Request ' + requestId + ' was not found.');
    requestId = String(requestId).trim();
    const status0 = String(epfReadCell_(row, 'Status')), now = epfMtReqState_(row);
    // Carried out before, only the answer was lost: note it, post nothing.
    if (now.state === 'DONE' && status0 !== 'DONE') epfSetRecordFields_(table, row, { 'Status': 'DONE', 'Result': now.text });
    if (now.state === 'DONE' && String(decision || '').toUpperCase() === 'APPROVE') return { success: true, message: 'Request ' + requestId + ': ' + now.text + ' Nothing was posted again.' };
    if (!now.canDecide) throw new Error('Request ' + requestId + ': ' + now.text);
    // Taken by one administrator at a time: two presses never carry it out twice.
    const take = function (fields) {
      const lock = LockService.getScriptLock(); lock.waitLock(20000);
      try {
        epfCacheDirty_();
        const t2 = epfMtReqTable_(), r2 = t2.records.find(function (r) { return String(epfReadCell_(r, 'Request ID')) === requestId; });
        if (!r2 || String(epfReadCell_(r2, 'Status')) !== status0 || !epfMtReqState_(r2).canDecide) throw new Error('Request ' + requestId + ' was decided a moment ago. ' + (r2 ? epfMtReqState_(r2).text : ''));
        epfSetRecordFields_(t2, r2, fields);
        SpreadsheetApp.flush();
      } finally { lock.releaseLock(); }
    };
    const preparedBy = String(epfReadCell_(row, 'Prepared By') || '').trim();
    const own = preparedBy && preparedBy.toUpperCase() === String(admin.userId || '').toUpperCase();
    // The administrator who prepared it may withdraw it (nothing was changed yet).
    if (String(decision || '').toUpperCase() === 'WITHDRAW') {
      if (!own) throw new Error('Only the administrator who prepared it can withdraw it; you can reject it instead.');
      take({ 'Status': 'REJECTED', 'Reviewed By': admin.userId, 'Reviewed At': new Date(), 'Review Note': 'Withdrawn by the administrator who prepared it. ' + String(note || ''), 'Result': 'Not carried out.' });
      return { success: true, message: 'Request ' + requestId + ' withdrawn. Nothing was changed.' };
    }
    if (own && !EPF_AUDIT_FINAL_) throw new Error('You prepared this change. A different administrator or the Audit Cell must approve or reject it.');
    if (!EPF_AUDIT_FINAL_) epfAuditOtherPerson_(admin, preparedBy);
    const reviewNote = String(note || '').trim();
    if (reviewNote.length < 5) throw new Error('Enter a short note (at least 5 characters).');
    const d = String(decision || '').toUpperCase();
    if (d === 'REJECT') {
      take({ 'Status': 'REJECTED', 'Reviewed By': who, 'Reviewed At': new Date(), 'Review Note': reviewNote, 'Result': 'Not carried out.' });
      return { success: true, message: 'Request ' + requestId + ' rejected. Nothing was changed.' };
    }
    if (d !== 'APPROVE') throw new Error('Choose Approve or Reject.');
    const action = String(epfReadCell_(row, 'Action'));
    const details = JSON.parse(String(epfReadCell_(row, 'Details') || '{}'));
    const reason = String(epfReadCell_(row, 'Reason') || '') + ' · prepared by ' + preparedBy + ', approved by ' + who + ' (' + requestId + ')';
    // Check that what was prepared is still what would happen.
    let again;
    try { again = epfMtReqPreview_(token, action, Object.assign({}, details)); }
    catch (error) { throw new Error('Not carried out, nothing was posted: ' + (error.message || error) + ' If this was already put right another way, reject this request.'); }
    if (String(again.key) !== String(details.key)) throw new Error('The records changed since this was prepared, so it was not carried out. Reject it and prepare it again. Now: ' + again.text);
    take({ 'Status': 'APPROVING', 'Reviewed By': who, 'Reviewed At': new Date(), 'Review Note': reviewNote });
    let result;
    EPF_SUPPRESS_EMAIL_ = true; EPF_MT_APPROVING_ = true;
    try {
      if (action === 'REMOVE_ENTRY') result = epfCbCashRemove_(token, admin, { journalId: details.target, reason: reason });
      else if (action === 'REJECT_PAYMENT') result = epfReviewPaymentIntimation(token, details.target, 'REJECTED', 'Submitted twice: ' + reason, 'INTIMATION');
      else if (action === 'REORDER_EMI') result = epfAdminReorderEmiMonths(token, details.memberId, details.loan, details.start, reason, true, details.key, details.convert || []);
      else if (action === 'MOVE_PENALTY') result = epfAdminMovePenaltyToLoan(token, details.target, details.amount, details.month || '', reason, true);
      else if (action === 'CANCEL_PENALTY') result = epfAdminCancelLatePenalty(token, details.memberId, details.loan || '', reason, true, details.key);
      else if (action === 'SET_PENALTY_START') result = epfAdminSetLatePenaltyStart(token, details.date || '', reason);
      else if (action === 'PNB_RESET') result = epfPnbResetApply_(token, admin, reason, requestId, details.key);
      else if (action === 'REALLOCATE') result = epfAuditReallocApply_(token, admin, details, reason, requestId);
      else if (action === 'TALLY_SPLIT') result = epfPrWithBridgeMemo_(function () { return epfRsApply_(admin, details, reason, requestId); });
      else if (action === 'LOAN_TO_SHARES') result = epfLsApply_(admin, details, reason, requestId);
      else if (action === 'SHARES_TO_LOAN') result = epfSlApply_(admin, details, reason, requestId);
      else if (action === 'HEAD_MOVE') result = epfHmApply_(admin, details, reason, requestId);
      else if (action === 'MEMBER_MOVE') result = epfMmApply_(token, admin, details, reason, requestId);
      else if (action === 'SHARE_COUNT') result = epfScApply_(token, admin, details, reason, requestId);
      else if (action === 'REVISE_EMI') result = epfErApply_(admin, details, reason, requestId);
      else if (action === 'DEPOSIT_ADJUST') result = epfEzdApply_(admin, details, reason, requestId);
    } catch (error) {
      result = { success: false, message: error.message || String(error) };
    } finally { EPF_SUPPRESS_EMAIL_ = false; EPF_MT_APPROVING_ = false; }
    const ok = !!(result && result.success !== false);
    // A confirmed record whose money moved has to be confirmed again (AuditLevels.js).
    if (ok && ['HEAD_MOVE', 'LOAN_TO_SHARES', 'SHARES_TO_LOAN'].indexOf(action) >= 0) result.message = String(result && result.message || '') + epfAlReopen_(admin, details.target, true, 'Correction ' + requestId + '.');
    const fresh = epfMtReqTable_().records.find(function (r) { return String(epfReadCell_(r, 'Request ID')) === requestId; }) || row;
    epfSetRecordFields_(epfMtReqTable_(), fresh, { 'Status': ok ? 'DONE' : 'FAILED', 'Result': String(result && result.message || (ok ? 'Done.' : 'Failed.')).slice(0, 2000) });
    return { success: ok, message: (ok ? (action === 'DEPOSIT_ADJUST' ? 'Approved and carried out. ' : 'Approved and carried out (no email to the member). ') : 'Approved, but it could not be carried out: ') + (result && result.message || '') };
  } catch (error) { return { success: false, message: error.message || 'The decision could not be saved.' }; }
}

// All requests (newest first), optionally of one member, for the approval
// list and the audit screen.
function epfAdminListCleanups(token, memberId) {
  try {
    const admin = epfRequireAdmin_(token);
    const want = String(memberId || '').trim().toUpperCase();
    const rows = epfMtReqTable_().records.filter(function (r) {
      return !want || String(epfReadCell_(r, 'Member ID') || '').toUpperCase() === want || String(epfReadCell_(r, 'Member ID')) === 'ALL MEMBERS';
    }).map(epfMtReqOut_).reverse();
    return { success: true, me: admin.userId, rows: rows, actions: EPF_MT_ACTIONS_ };
  } catch (error) { return { success: false, message: error.message || 'The clean-up list could not be read.' }; }
}

// Audit: mark a finished request as checked, or open it again with a note.
function epfAdminAuditCleanup(token, requestId, status, note) {
  try {
    const admin = epfRequireAdmin_(token);
    const s = String(status || '').toUpperCase();
    if (['AUDITED', 'REOPENED'].indexOf(s) < 0) throw new Error('Choose Checked or Open again.');
    const text = String(note || '').trim();
    if (text.length < 5) throw new Error('Enter an audit note (at least 5 characters).');
    const table = epfMtReqTable_();
    const row = table.records.find(function (r) { return String(epfReadCell_(r, 'Request ID')) === String(requestId || '').trim(); });
    if (!row) throw new Error('Request ' + requestId + ' was not found.');
    const before = String(epfReadCell_(row, 'Audit Note') || '');
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Kolkata', 'dd-MM-yyyy HH:mm');
    epfSetRecordFields_(table, row, { 'Audit Status': s, 'Audited By': admin.userId, 'Audited At': new Date(),
      'Audit Note': (before ? before + '\n' : '') + stamp + ' ' + admin.userId + ' – ' + (s === 'AUDITED' ? 'Checked' : 'Opened again') + ': ' + text });
    return { success: true, message: 'Request ' + requestId + (s === 'AUDITED' ? ' marked as checked.' : ' opened again for audit.') };
  } catch (error) { return { success: false, message: error.message || 'The audit note could not be saved.' }; }
}

/* ------------------------------------------------------------------ */
/* What the member sees (owner, 21-12-2026)                            */
/* ------------------------------------------------------------------ */
// No email is sent for a clean-up correction; instead the member sees in
// their own portal (My Permanent Accounts, also on the phone) what was changed in
// their account, when, and why. Read-only.
const EPF_MT_MEMBER_WORDS_ = {
  REMOVE_ENTRY: 'A payment recorded twice (or wrongly) was taken out of your account',
  REJECT_PAYMENT: 'A payment you submitted twice was closed; the first one is kept',
  REORDER_EMI: 'Your EMI receipts were put in date order (the earliest payment now counts for the oldest month; a payment recorded as a part payment may now count as your EMI)',
  MOVE_PENALTY: 'Late penalty taken from your payment was moved to your loan EMI',
  CANCEL_PENALTY: 'Late penalty on your loan was cancelled',
  SET_PENALTY_START: '',
  PNB_RESET: '',
  REALLOCATE: 'A payment of yours was put under the correct head after the Society’s audit (for example from shares to loan EMI)',
  TALLY_SPLIT: 'A payment you made before 01-10-2026 is now divided correctly between your shares, the share fee and your loan',
  LOAN_TO_SHARES: 'A payment of yours is now divided correctly between your shares, the share fee and your loan',
  SHARE_COUNT: 'The number of your shares shown in the portal was corrected; no money of yours changed',
  SHARES_TO_LOAN: 'A payment of yours is now divided correctly between your shares, the share fee and your loan',
  HEAD_MOVE: 'A receipt or payment in your account was put under its correct head',
  MEMBER_MOVE: 'A payment recorded for the wrong member was moved to the member it belongs to',
  REVISE_EMI: 'The monthly EMI of your loan was revised',
  DEPOSIT_ADJUST: 'Your loan against deposit was adjusted with your fixed deposit'
};

function epfGetMyAccountChanges(token) {
  try {
    const session = validateMemberSession(token);
    if (!session || !session.success) return session || { success: false, message: 'Please sign in again.' };
    const memberId = String(session.memberId || '').trim();
    const tz = Session.getScriptTimeZone() || 'Asia/Kolkata';
    const day = function (v) { const d = v instanceof Date ? v : (v ? new Date(v) : null); return d && !isNaN(d.getTime()) ? Utilities.formatDate(d, tz, 'dd-MM-yyyy') : ''; };
    const out = [];
    // Part payments kept until the rest is paid (PartPayment.js, 22-12-2026).
    const partPayments = epfSafeCall_(function () { return epfPpList_(memberId).map(function (x) { return { words: x.words, held: x.held, full: x.full, still: x.still, shareStill: x.shareStill, feeStill: x.feeStill, since: (x.parts[0] || {}).date || '' }; }); }, []) || [];
    if (!epfFindSheet_(EPF_MT_REQ_SHEET_)) return { success: true, changes: [], partPayments: partPayments };
    const reqs = epfReadTable_(EPF_MT_REQ_SHEET_, false).records.filter(function (r) { return String(epfReadCell_(r, 'Status')) === 'DONE'; });
    reqs.forEach(function (r) {
      const action = String(epfReadCell_(r, 'Action'));
      if (action === 'MEMBER_MOVE') { // both members see it, neither sees who the other one is
        const to = epfSafeCall_(function () { return JSON.parse(String(epfReadCell_(r, 'Details'))).member; }, ''), mine = epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId);
        if (!mine && !epfMemberIdMatches_(to, memberId)) return;
        out.push({ date: day(epfReadCell_(r, 'Reviewed At')), title: mine ? 'A payment that belongs to another member was taken out of your account' : 'A payment of yours, recorded for another member by mistake, was put in your account', amount: Number(epfReadCell_(r, 'Amount')) || 0, loan: '', detail: '', ref: String(epfReadCell_(r, 'Request ID') || ''), sort: epfReadCell_(r, 'Reviewed At') });
        return;
      }
      if (!epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), memberId)) return;
      if (!EPF_MT_MEMBER_WORDS_[action]) return;
      out.push({ date: day(epfReadCell_(r, 'Reviewed At')), title: EPF_MT_MEMBER_WORDS_[action], amount: Number(epfReadCell_(r, 'Amount')) || 0,
        loan: String(epfReadCell_(r, 'Loan Account ID') || ''), detail: String(epfReadCell_(r, 'What Will Change') || ''), ref: String(epfReadCell_(r, 'Request ID') || ''), sort: epfReadCell_(r, 'Reviewed At') });
    });
    // Penalty cancelled for all members at once: one waiver row per loan.
    epfSafeCall_(function () {
      const allIds = Object.create(null);
      reqs.forEach(function (r) { if (String(epfReadCell_(r, 'Member ID')) === 'ALL MEMBERS') allIds[String(epfReadCell_(r, 'Request ID'))] = r; });
      if (!Object.keys(allIds).length) return;
      epfReadTable_(EPF_PORTAL_SHEETS.LOAN_TRANSACTIONS, false).records.forEach(function (row) {
        if (!epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId) || String(epfReadCell_(row, 'Transaction Type')) !== 'Penalty Waiver') return;
        const m = String(epfReadCell_(row, 'Remarks') || '').match(/\((MCR-[^)]+)\)/);
        const req = m && allIds[m[1]];
        if (!req) return;
        const amount = Math.abs(Number(epfReadCell_(row, 'Penalty Amount')) || 0);
        out.push({ date: day(epfReadCell_(row, 'Transaction Date')), title: EPF_MT_MEMBER_WORDS_.CANCEL_PENALTY, amount: amount, loan: String(epfReadCell_(row, 'Loan Account ID') || ''),
          detail: 'Late penalty of ₹' + amount.toLocaleString('en-IN') + ' on ' + epfReadCell_(row, 'Loan Account ID') + ' is now 0.', ref: m[1], sort: epfReadCell_(row, 'Transaction Date') });
      });
    }, null);
    // PNB reset (all members): one note per reset that touched this member.
    epfSafeCall_(function () {
      if (!epfFindSheet_(EPF_PR_REGISTER_)) return;
      const per = Object.create(null);
      epfReadTable_(EPF_PR_REGISTER_, false).records.forEach(function (row) {
        if (!epfMemberIdMatches_(epfReadCell_(row, 'Member ID'), memberId)) return;
        const kind = String(epfReadCell_(row, 'Kind'));
        if (['MONEY_IN', 'WAITING_PAYMENT_CLOSED', 'LOAN_PAYOUT'].indexOf(kind) < 0) return;
        const req = String(epfReadCell_(row, 'Request ID'));
        const p = per[req] = per[req] || { date: epfReadCell_(row, 'Reset At'), paid: 0, waiting: 0, payout: 0 };
        const amt = Math.abs(Number(epfReadCell_(row, 'Amount')) || 0);
        if (kind === 'MONEY_IN') p.paid += amt; else if (kind === 'WAITING_PAYMENT_CLOSED') p.waiting += amt; else p.payout += amt;
      });
      Object.keys(per).forEach(function (req) {
        const p = per[req], rs = function (n) { return '₹' + Math.round(n).toLocaleString('en-IN'); };
        out.push({ date: day(p.date), title: 'The Society is recording its bank (PNB) entries again from the bank statements, from 01-10-2026', amount: p.paid + p.waiting,
          detail: 'Your payments made through the bank since 01-10-2026' + (p.paid ? ' (' + rs(p.paid) + ' recorded)' : '') + (p.waiting ? ' and those waiting for verification (' + rs(p.waiting) + ')' : '') +
            ' are taken out for now and will show again as the Society records each bank statement month. You do not need to submit them again.' + (p.payout ? ' Your loan payout of ' + rs(p.payout) + ' will also show again when it is recorded.' : ''),
          loan: '', ref: req, sort: p.date });
      });
    }, null);
    out.sort(function (a, b) { return new Date(b.sort || 0) - new Date(a.sort || 0); });
    return { success: true, changes: out.slice(0, 30).map(function (x) { delete x.sort; return x; }), partPayments: partPayments };
  } catch (error) { return { success: false, message: error.message || 'Your account changes could not be loaded.' }; }
}
