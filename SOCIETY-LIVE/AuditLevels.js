/**
 * Audit Cell: free to correct anything, seen side by side, in three levels
 * (owner, 27-12-2026: "the audit can edit any transactions any time even its own
 * approval", "disputed at audit cell Level-1, 2, 3 … Final … with OTP consent by
 * the concerned member", "show existing after change side by side with a table").
 *
 * 1. Who paid. "Record all lines" puts an unclear bank line in Suspense or a fee
 *    head without a member, although the bank names the payer. epfAlWho_ reads the
 *    bank's narration, so the list and the form show that member.
 * 2. Never stopped. A name, Member ID or mobile number finds the member. A fee of
 *    a person who is no member stays income of the Society with the person's name
 *    in the narration. What the member's account cannot take stands in Suspense,
 *    with the reason. When an entry cannot be taken out and recorded again, the
 *    screen opens the correction of its head instead.
 * 3. Now / after: epfAlPicture_ is what the books say about a record and its
 *    members; taken before and (on the test copy) after, it makes the table.
 * 4. Levels, worked out from the Audit Review Register like every other status:
 *      Level 1 Confirmed            = VERIFIED
 *      Level 2 Disputed / Revisit   = DISPUTED, or recorded by a reallocation
 *      Level 3 Final                = FINAL: the member gave the code sent to the
 *                                     registered email. The consent is for exactly
 *                                     what stood there: a later change puts the
 *                                     record back to Level 2 (epfAlReopen_).
 *    Every level can be opened again at any time.
 *
 * Screen: AuditReviewUI.html. Dry run: epfDryRunAuditLevels.
 */
// Decisions that do not change the level of a record.
const EPF_AL_ASIDE_ = ['QUERY_ANSWERED', 'RENAMED', 'MEMBER_NAMED', 'EDITED'];
const EPF_AL_CODE_SECONDS_ = 21600;   // six hours, the longest the cache keeps
const EPF_AL_MANY_ = 40;              // records in one consent

/* ---------- 1. who paid ---------- */

function epfAlMobile_(text) { const d = String(text || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; }

// Members by Member ID, full name, "Name (ID)", or mobile number (also written as CS + mobile).
function epfAlFind_(typed) {
  const want = String(typed || '').trim(), inner = (want.match(/\(([^()]+)\)\s*$/) || [])[1] || want;
  if (!want) return [];
  const all = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, false).records.filter(function (m) { return String(epfReadCell_(m, 'Member ID') || '').trim(); });
  const out = function (m) { return { id: String(epfReadCell_(m, 'Member ID')).trim(), name: String(epfReadCell_(m, 'Full Name') || '').trim() }; };
  let hits = all.filter(function (m) { return epfMemberIdMatches_(epfReadCell_(m, 'Member ID'), inner); });
  if (!hits.length) hits = all.filter(function (m) { return epfNormalize_(epfReadCell_(m, 'Full Name')) === epfNormalize_(want); });
  if (!hits.length && /^(CS)?[\s+\d-]+$/i.test(want) && epfAlMobile_(want)) hits = all.filter(function (m) { return epfAlMobile_(String(epfReadCell_(m, 'Mobile Number') || '').replace(/\.0+$/, '')) === epfAlMobile_(want); });
  return hits.map(out);
}

// A person who is not (yet) a member: the applicant or the payer's name in the bank line.
function epfAlPerson_(rec, typed) {
  const want = String(typed || '').trim(), mobile = epfAlMobile_(want), p = epfAlPayer_(rec);
  const app = mobile ? epfSafeCall_(function () {
    return epfReadTable_(EPF_PORTAL_SHEETS.MEMBERSHIP_APPLICATIONS, false).records.find(function (r) { return epfAlMobile_(String(epfReadCell_(r, 'Mobile Number') || '').replace(/\.0+$/, '')) === mobile; });
  }, null) : null;
  const name = app ? String(epfReadCell_(app, 'Applicant Name') || '').trim() : (!want || (mobile && mobile === p.mobile)) ? p.name : '';
  const text = [name, mobile && want !== name ? 'mobile ' + mobile : (want !== name ? want : '') || (p.mobile && !want ? 'mobile ' + p.mobile : ''), app ? 'membership application ' + epfReadCell_(app, 'Application ID') : ''].filter(Boolean).join(', ');
  return text.slice(0, 120) || 'a person not named';
}
function epfAlPayer_(rec) { return epfCbParseNarration_(((rec.bankLines || [])[0] || {}).narration || ''); }

// The member the bank names on a record without a member. dir: epfCbDirectory_().
function epfAlWho_(dir, rec) {
  if (rec.memberId || !(rec.bankLines || []).length) return null;
  const p = epfAlPayer_(rec), who = epfCbIdentify_(dir, p), payer = [p.name, p.mobile].filter(Boolean).join(', ');
  if (who) return { memberId: who.member.id, name: who.member.name, how: who.how, sure: who.confidence === 'high', payer: payer };
  return payer ? { memberId: '', name: '', how: '', sure: false, payer: payer } : null;
}

// For the form: that member, and what the money is likely for.
function epfAlSuggest_(rec) {
  if (rec.memberId || !(rec.bankLines || []).length) return null;
  const dir = epfCbDirectory_(), who = epfAlWho_(dir, rec);
  if (!who || !who.memberId) return who;
  const a = rec.amount, one = function (purpose) { return [{ purpose: purpose, amount: a }]; };
  if (a === 25) return Object.assign(who, { parts: one('MEMBERSHIP_FEE'), why: 'the old membership fee was ₹25' });
  if (a === 625) return Object.assign(who, { parts: [{ purpose: 'SHARES', amount: 525 }, { purpose: 'MEMBERSHIP_FEE', amount: 100 }], why: 'the joining payment is ₹625' });
  const head = rec.heads.filter(function (h) { return Math.abs(h.amount) > 0.005; });
  if (head.length === 1 && head[0].account === 'Loan Processing Fee Income') return Object.assign(who, { parts: one('FEE'), why: 'it stands under loan processing fee' });
  if (head.length === 1 && head[0].account === 'Membership Fee Income') return Object.assign(who, { parts: one('MEMBERSHIP_FEE'), why: 'it stands under membership fee' });
  const s = epfSafeCall_(function () { return epfCbSplit_(dir, dir.byId[who.memberId.toUpperCase()], a); }, null);
  return s && s.parts.length ? Object.assign(who, { parts: s.parts.map(function (x) { return { purpose: x.purpose === 'PROCFEE' ? 'FEE' : x.purpose, amount: x.amount }; }), why: s.reason }) : who;
}

/* ---------- 2. never stopped ---------- */

// Every line gets its member. A fee of somebody who is no member is income with the person's name.
function epfAlResolve_(rec, lines, anyway) {
  const fee = { MEMBERSHIP_FEE: 'Membership Fee Income', FEE: 'Loan Processing Fee Income', PROCFEE: 'Loan Processing Fee Income', SHARE_FEE_DUE: 'Share Fee Income', SHARE_FEE: 'Share Fee Income' };
  return lines.map(function (x) {
    if (x.type === 'LEDGER') return x;
    const hits = epfAlFind_(x.memberId);
    if (hits.length === 1) return Object.assign({}, x, { memberId: hits[0].id });
    if (hits.length > 1) throw epfAlAsk_('“' + x.memberId + '” fits more than one member: ' + hits.map(function (h) { return h.name + ' (' + h.id + ')'; }).join(', ') + '. Choose the Member ID from the list. Nothing was changed.');
    const person = epfAlPerson_(rec, x.memberId), who = epfAlPayer_(rec);
    if (fee[x.purpose]) return { type: 'LEDGER', ledger: fee[x.purpose], amount: x.amount, person: person };
    if (!anyway) throw epfAlAsk_((x.memberId ? 'No member has the ID, name or mobile number “' + x.memberId + '”' : 'No member is chosen') + (who.name ? '; the bank names ' + [who.name, who.mobile].filter(Boolean).join(', ') : '') + '. ' + epfAuditMoney_(x.amount) + ' for a loan or shares needs a member’s account. Choose the member from the list. Or press the button once more: the money then stands in Suspense with this person’s name. Nothing is changed yet.', { unknown: true });
    return { type: 'LEDGER', ledger: 'Suspense Account', amount: x.amount, person: person };
  });
}
function epfAlAsk_(message, more) { const e = new Error(message); e.ask = Object.assign({ ask: true }, more || {}); return e; }
// The answer of a refused press: a question (ask) is not shown as an error.
function epfAlRefused_(error, words) { return Object.assign({ success: false, message: error && error.message || words }, error && error.ask || {}); }

// Written in the narration of an entry without a member: "… · paid by <name>".
function epfAlPaidBy_(words) { return (String(words || '').match(/ · paid by (.+)$/) || [])[1] || ''; }
function epfAlPersonNote_(lines) {
  const names = lines.map(function (x) { return x.person; }).filter(function (n, i, a) { return n && a.indexOf(n) === i; });
  return names.length ? 'Paid by ' + names.join('; ') : '';
}

// Fits the lines to the member's accounts as they stand once the old entry is taken out.
function epfAlFit_(lines, iso, notes) {
  const out = [], r2 = epfCbRound_, m = epfAuditMoney_, say = function (t) { if (notes.indexOf(t) < 0) notes.push(t); };
  const nameOf = function (id) { const r = epfGetMemberRecord_(id); return String(r && epfReadCell_(r, 'Full Name') || '').trim() || id; };
  const put = function (x, amount, more) { if (amount > 0.004) out.push(Object.assign({}, x, { amount: r2(amount) }, more || {})); };
  const suspense = function (x, amount, why) { if (amount > 0.004) { out.push({ type: 'LEDGER', ledger: 'Suspense Account', amount: r2(amount), person: nameOf(x.memberId) + ' (' + x.memberId + ')' }); say(m(amount) + ' ' + why + ', so it stands in Suspense in this member’s name.'); } };
  epfAuditPortalLoans_(lines).forEach(function (x) {
    if (x.type === 'LEDGER') { out.push(x); return; }
    if (x.purpose === 'LOAN') {
      const loans = (epfSafeCall_(function () { return epfSmartPaymentOptions_(x.memberId, iso); }, null) || { loans: null }).loans;
      const loan = loans && (loans.find(function (l) { return x.loanRef && epfLoanAccountIdMatches_(l.ref, x.loanRef); }) || (x.loanRef ? null : loans[0]));
      if (loan) { const now = Math.min(x.amount, r2(loan.payoff)); put(x, now, { loanRef: loan.ref }); suspense(x, r2(x.amount - now), 'is more than the loan ' + loan.ref + ' owes'); return; }
      if (loans && !loans.length) { x = Object.assign({}, x, { purpose: 'TALLY_LOAN', loanRef: '' }); }
      else { out.push(x); return; }
    }
    if (x.purpose === 'TALLY_LOAN') {
      if (epfSafeCall_(function () { return epfCbLedgerPrepare_(x.memberId, [{ purpose: 'LOAN', amount: x.amount }], null); }, null)) out.push(x);
      else suspense(x, x.amount, 'was for a loan and ' + nameOf(x.memberId) + ' has no running loan');
      return;
    }
    if (x.purpose === 'FEE') {
      // The one application that waits for exactly this fee; else simply the member's processing fee.
      const fees = ((epfSafeCall_(function () { return epfSmartPaymentOptions_(x.memberId, iso); }, null) || {}).fees || []).filter(function (f) { return !f.alreadySubmitted && Math.abs(f.amount - x.amount) < 0.01; });
      const app = fees.find(function (f) { return f.applicationId === x.applicationId; }) || (fees.length === 1 ? fees[0] : null);
      const others = lines.filter(function (y) { return y !== x && y.memberId === x.memberId && (y.purpose === 'LOAN' || y.purpose === 'SHARES' || y.purpose === 'FEE'); }).length;
      if (app && others < 2) put(x, x.amount, { applicationId: app.applicationId });
      else { put(x, x.amount, { purpose: 'PROCFEE', applicationId: '' }); say('No loan application of ' + nameOf(x.memberId) + ' waits for this fee of ' + m(x.amount) + ', so it is recorded as the member’s processing fee without an application.'); }
      return;
    }
    if (x.purpose === 'SHARE_FEE_DUE') { const due = Math.min(x.amount, epfShareFeeDueOf_(x.memberId)); put(x, due); put(x, r2(x.amount - due), { purpose: 'SHARE_FEE' }); return; }
    if (x.purpose === 'SHARES_NOFEE' && x.amount % 500 !== 0) { const whole = Math.floor(x.amount / 500) * 500; put(x, whole); put(x, r2(x.amount - whole), { purpose: 'PART_HOLD', holdFor: 'SHARES' }); return; }
    if (x.purpose === 'PART_HOLD') {
      const head = x.holdFor || 'SHARES', held = (epfSafeCall_(function () { return epfPpHeld_(x.memberId, head); }, null) || {}).held || 0;
      put(x, x.amount, held > 0 && head === 'SHARES' && r2(held + x.amount) % 525 === 0 ? { purpose: 'HELD_DONE', holdFor: head } : { holdFor: head });
      return;
    }
    out.push(x);
  });
  // One Suspense line, one entry.
  const s = out.filter(function (x) { return x.ledger === 'Suspense Account'; });
  if (s.length < 2) return out;
  return out.filter(function (x) { return x.ledger !== 'Suspense Account'; }).concat([{ type: 'LEDGER', ledger: 'Suspense Account', amount: r2(s.reduce(function (t, x) { return t + x.amount; }, 0)), person: s.map(function (x) { return x.person; }).filter(function (n, i, a) { return n && a.indexOf(n) === i; }).join('; ') }]);
}

// test(lines) runs the reallocation on a copy. A line the member's account refuses goes to Suspense and is named.
function epfAlTry_(test, rec, lines, notes) {
  let t = test(lines);
  if (!t.error) return { t: t, lines: lines };
  const words = function (e) { return String(e && (e.why || e.message) || e).replace(/^Stopped part-way: /, ''); };
  if (t.error.first) throw epfAlAsk_('This entry cannot be taken out and recorded again (' + words(t.error) + '). Correct its head below instead; that too is done at once. Nothing is changed yet.', { useHead: true });
  const suspense = function (amount, person) { return { type: 'LEDGER', ledger: 'Suspense Account', amount: epfCbRound_(amount), person: person || '' }; };
  const nameless = function (x) { return x.type === 'LEDGER' ? x.person || '' : x.memberId; };
  const own = lines.filter(function (x) { return x.type !== 'LEDGER'; }), bad = [];
  if (own.length > 1 && own.length <= 5) own.forEach(function (x) {
    const alone = test([x].concat(rec.amount - x.amount > 0.004 ? [suspense(rec.amount - x.amount)] : []));
    if (alone.error) { bad.push(x); notes.push(epfAuditMoney_(x.amount) + ' could not be recorded for ' + x.memberId + ' (' + words(alone.error) + '), so it stands in Suspense in this member’s name.'); }
  });
  if (bad.length && bad.length < own.length) {
    const kept = lines.filter(function (x) { return bad.indexOf(x) < 0 && x.ledger !== 'Suspense Account'; });
    const rest = rec.amount - kept.reduce(function (s, x) { return s + x.amount; }, 0), next = kept.concat([suspense(rest, bad.map(nameless).join('; '))]);
    const again = test(next);
    if (!again.error) return { t: again, lines: next };
  }
  const why = words(t.error);
  if (rec.heads.every(function (h) { return h.account === 'Suspense Account' || Math.abs(h.amount) < 0.005; })) throw epfAlAsk_('It could not be recorded like this: ' + why + ' It stands in Suspense as before; nothing was changed.');
  const last = [suspense(rec.amount, lines.map(nameless).filter(Boolean).join('; '))];
  t = test(last);
  if (t.error) throw epfAlAsk_('It could not be recorded like this: ' + why + ' Nothing was changed.');
  notes.splice(0, notes.length, 'It could not be recorded as you wrote it (' + why + '), so it stands in Suspense, named. Correct it from there.');
  return { t: t, lines: last };
}

/* ---------- 3. now and after, side by side ---------- */

const EPF_AL_HEADS_ = { 'Share Capital': 'Share capital', 'Share Fee Income': 'Share fee', 'Membership Fee Income': 'Membership fee', 'Loan Processing Fee Income': 'Loan processing fee', 'Loans Receivable': 'Loan principal repaid', 'Interest Income': 'Loan interest',
  'Penalty Income': 'Late penalty', 'Suspense Account': 'Suspense', 'Share Fee Receivable': 'Share fee due', 'Member Fixed Deposits': 'Fixed deposit' };
function epfAlHead_(account) { return EPF_AL_HEADS_[account] || String(account).replace(/^Member Payment Credits - /, 'Part payment kept: '); }

// tokens: Journal IDs, payment or receipt numbers of the record; people: members whose accounts are shown.
function epfAlPicture_(tokens, people) {
  const has = Object.create(null), net = Object.create(null), out = { found: false, members: [], heads: [], name: '', date: '', words: [], people: {} }, index = epfSafeCall_(epfAnIndex_, {}) || {}, names = [];
  (tokens || []).forEach(function (t) { if (t) has[t] = true; });
  epfCbJournalEntries_().filter(function (e) { return has[e.id] || has[e.sourceId] || has[epfAuditBase_(e.sourceId)]; }).forEach(function (e) {
    out.found = true;
    const g = { key: epfBlAuditKey_(e), journalIds: [e.id], sourceIds: [e.sourceId], memberId: e.memberId, heads: e.heads.map(function (h) { return { account: h.account, amount: h.side === 'Cr' ? h.amount : -h.amount }; }) };
    const h = epfMmHeads_(g);
    Object.keys(h).forEach(function (a) { net[a] = epfCbRound_((net[a] || 0) + h[a]); });
    if (e.memberId && out.members.indexOf(e.memberId) < 0) out.members.push(e.memberId);
    const n = epfSafeCall_(function () { return epfAnName_(epfAnRow_(g, index)); }, ''); if (n && names.indexOf(n) < 0) names.push(n);
    out.date = epfAuditFmt_(e.date);
    if (e.description && out.words.indexOf(e.description) < 0) out.words.push(e.description);
  });
  out.name = names.join(' + ');
  out.heads = Object.keys(net).filter(function (a) { return Math.abs(net[a]) > 0.005; }).map(function (a) { return { account: a, amount: net[a] }; });
  (people || []).concat(out.members).forEach(function (id) {
    if (!id || out.people[id]) return;
    const r = epfGetMemberRecord_(id);
    if (!r) return;
    out.people[id] = { name: String(epfReadCell_(r, 'Full Name') || '').trim() || id, shares: epfSafeCall_(function () { return epfShareBalance_(id).shares; }, 0) || 0, due: epfSafeCall_(function () { return epfShareFeeDueOf_(id); }, 0) || 0,
      kept: ['SHARES', 'MEMBERSHIP', 'PROCFEE'].reduce(function (s, k) { return epfCbRound_(s + ((epfSafeCall_(function () { return epfPpHeld_(id, k); }, null) || {}).held || 0)); }, 0), loans: epfAuditLoanBalances_(id) };
  });
  return out;
}

// [{ what, now, after, same, kind }]: the table of the screen.
function epfAlCompare_(a, b, rec) {
  let kind = 'member'; // member, head, fact, balance: the live table of the screen works the first two out while typing
  const rows = [], m = epfAuditMoney_, add = function (what, now, after) { now = String(now || '–'); after = String(after || '–'); if (now !== '–' || after !== '–') rows.push({ what: what, now: now, after: after, same: now === after, kind: kind }); };
  const people = Object.assign({}, a.people, b.people), who = function (p, none) { return p.members.map(function (id) { return ((people[id] || {}).name || '') + ' (' + id + ')'; }).join(', ') || none; };
  const none = function (p) { const n = p.words.map(epfAlPaidBy_).filter(Boolean)[0]; return 'No member' + (n ? '; paid by ' + n : ''); };
  add('Member', who(a, none(a)), who(b, none(b)));
  kind = 'head';
  const sum = function (p, account) { return p.heads.filter(function (h) { return h.account === account; }).reduce(function (t, h) { return t + h.amount; }, 0); };
  a.heads.concat(b.heads).map(function (h) { return h.account; }).filter(function (x, i, l) { return l.indexOf(x) === i; }).forEach(function (h) { add(epfAlHead_(h), sum(a, h) ? m(sum(a, h)) : '', sum(b, h) ? m(sum(b, h)) : ''); });
  kind = 'fact';
  add('Name of the loan payment', a.name, b.name);
  add('Date', a.date, b.date);
  if (rec) { add('Amount received', m(rec.amount), m(rec.amount)); if ((rec.bankLines || []).length) add('Bank line', rec.bankLines[0].id, rec.bankLines[0].id); }
  kind = 'balance';
  Object.keys(people).forEach(function (id) {
    const x = a.people[id], y = b.people[id];
    if (!x || !y) return;
    const n = y.name + ': ';
    add(n + 'shares', x.shares + ' (' + m(x.shares * 100) + ')', y.shares + ' (' + m(y.shares * 100) + ')');
    if (x.due || y.due) add(n + 'share fee due', m(x.due), m(y.due));
    if (x.kept || y.kept) add(n + 'part payment kept', m(x.kept), m(y.kept));
    Object.keys(Object.assign({}, x.loans, y.loans)).forEach(function (k) {
      const say = function (l) { return !l ? '' : m(l.principal) + ' principal, ' + m(l.interest) + ' interest' + (l.closed ? ', closed' : ''); };
      add(n + 'loan ' + k, say(x.loans[k]), say(y.loans[k]));
    });
  });
  return rows;
}
// A test copy after the change against the real books before it.
function epfAlBeside_(rec, after) { return epfAlCompare_(epfAlPicture_([rec.key].concat(rec.journalIds), Object.keys(after.people)), after, rec); }

// Numbers of the entries a member move has just made (set in MemberMove.js).
let EPF_AL_MOVED_ = null;

/* ---------- 4. the levels ---------- */

// Exactly what the member agrees to: amount, date, member, heads (corrections too) and the name of the payment.
function epfAlSig_(rec) {
  const heads = epfMmHeads_(rec);
  return epfHash_(JSON.stringify([rec.key, rec.journalIds.slice().sort(), rec.amount, String(rec.memberId || '').toUpperCase(), epfAuditFmt_(rec.date), Object.keys(heads).sort().map(function (k) { return [k, heads[k]]; }), epfSafeCall_(function () { return epfAnName_(epfAnRow_(rec, epfAnIndex_())); }, '') || '']));
}

function epfAlLast_(key) { return (epfAuditHistory_()[key] || []).filter(function (x) { return EPF_AL_ASIDE_.indexOf(x['Decision']) < 0; }).pop() || null; }

// A record that was confirmed and is changed afterwards goes back to Level 2. all = also from Level 1 (money moved).
function epfAlReopen_(admin, target, all, why) {
  return epfSafeCall_(function () {
    epfCacheDirty_();
    const id = String(target || ''), rec = epfAuditRecords_(admin).find(function (g) { return g.key === id || g.journalIds.indexOf(id) >= 0; }), last = rec && epfAlLast_(rec.key), d = last && last['Decision'];
    if (!last || !(d === 'FINAL' || (all && ['VERIFIED', 'REVISED'].indexOf(d) >= 0))) return '';
    epfAuditWrite_(admin, rec, { 'Decision': 'DISPUTED', 'Remark': 'Changed after the ' + (d === 'FINAL' ? 'final approval, so the member’s consent has to be asked again. ' : 'confirmation, so it has to be confirmed again. ') + (why || '') });
    return ' It is at Level 2 (Revisit) again until it is confirmed.';
  }, '') || '';
}

// Level 2: opened again, also after a confirmation or a final approval. One record or the ticked ones.
function epfAdminAuditDispute(token, keys, remark) {
  try { return epfAuditRun_(token, 'AUDITOR', function (admin) {
    const list = [].concat(keys || []).map(String).filter(Boolean), said = epfLimit_(String(remark || '').trim() || 'Marked as disputed by the Audit Cell, to be looked at again.', 1000, 'Remark');
    if (!list.length) throw new Error('Tick at least one record.');
    const all = epfAuditRecords_(admin), done = [], left = [];
    list.slice(0, 200).forEach(function (k) {
      const rec = all.find(function (g) { return g.key === k; });
      if (!rec) { left.push({ key: k, name: k, message: 'no longer in the books; load the list again.' }); return; }
      epfAuditWrite_(admin, rec, { 'Decision': 'DISPUTED', 'Remark': said }); done.push({ key: k });
    });
    return { success: true, done: done, left: left, message: list.length === 1 && done.length ? 'Level 2: this record is open again. Correct it below, or confirm it when it is right. No amount changed.' : epfAnSummary_(done, left, 'marked as disputed') };
  }); } catch (error) { return { success: false, message: error.message || 'It could not be marked.' }; }
}

// The records of one consent: same member, all in the books.
function epfAlConsent_(admin, keys) {
  const list = [].concat(keys || []).map(String).filter(function (k, i, a) { return k && a.indexOf(k) === i; }).sort(), all = epfAuditRecords_(admin);
  if (!list.length) throw new Error('Tick at least one record.');
  if (list.length > EPF_AL_MANY_) throw new Error('At most ' + EPF_AL_MANY_ + ' records in one consent.');
  const recs = list.map(function (k) { const r = all.find(function (g) { return g.key === k; }); if (!r) throw new Error('Record ' + k + ' is no longer in the books. Load the list again.'); return r; });
  const none = recs.find(function (r) { return !r.memberId; });
  if (none) throw new Error('Record ' + none.key + ' names no member, so nobody can agree to it. Put it on the member first (Reallocate), then ask for the consent.');
  if (recs.some(function (r) { return !epfMemberIdMatches_(r.memberId, recs[0].memberId); })) throw new Error('These records belong to different members. Tick the records of one member; each member gets a code of their own.');
  const m = epfGetMemberRecord_(recs[0].memberId), email = String(m && epfReadCell_(m, 'Email ID') || '').trim();
  return { recs: recs, memberId: recs[0].memberId, name: String(m && epfReadCell_(m, 'Full Name') || '').trim() || recs[0].memberId, email: email, slot: 'EPF_AUDIT_CONSENT_' + epfHash_(list.join('|')).slice(0, 40), sig: epfHash_(recs.map(epfAlSig_).join('|')) };
}

// Level 3, first step: the code goes to the member's registered email.
function epfAdminAuditConsentSend(token, keys) {
  try { return epfAuditRun_(token, 'AUDITOR', function (admin) {
    const c = epfAlConsent_(admin, keys);
    if (!/^[^@\s]+@[^@\s]+$/.test(c.email)) throw new Error(c.name + ' has no registered email address, so no code can be sent. Add the email under Member details (or the member registers it), then send the code. The record stays as it is and can still be confirmed or corrected.');
    epfReserveOtpRequest_('AUDIT_CONSENT', c.memberId);
    const code = epfNewOtpCode_(), salt = Utilities.getUuid(), index = epfSafeCall_(epfAnIndex_, {}) || {};
    const lines = c.recs.map(function (r) {
      const heads = epfMmHeads_(r), name = epfSafeCall_(function () { return epfAnName_(epfAnRow_(r, index)); }, '') || '';
      return epfAuditFmt_(r.date) + ': ' + epfAuditMoney_(r.amount) + (r.mode === 'Cash' ? ' in cash' : ' through the bank' + (r.reference ? ' (reference ' + r.reference + ')' : '')) + ', recorded as ' + Object.keys(heads).filter(function (k) { return Math.abs(heads[k]) > 0.005; }).map(function (k) { return epfAlHead_(k) + ' ' + epfAuditMoney_(heads[k]); }).join(' + ') + (name ? ' (' + name + ')' : '');
    });
    epfSendSocietyEmail_({ now: true, to: c.email, subject: 'Your consent: ' + (lines.length === 1 ? 'one payment' : lines.length + ' payments') + ' in your Society account', includePortalLink: false,
      body: 'Dear ' + c.name + ',\n\nThe Society has checked how the following ' + (lines.length === 1 ? 'payment is' : 'payments are') + ' recorded in your account:\n\n' + lines.map(function (l, i) { return (i + 1) + '. ' + l; }).join('\n') +
        '\n\nIf this is right, give this code to the Society: ' + code + '\nIt can be used for six hours. With it you agree that ' + (lines.length === 1 ? 'this record is' : 'these records are') + ' correct.\n\nIf it is not right, do not give the code. Tell the Society what is wrong.\n\nಇದು ಸರಿಯಾಗಿದ್ದರೆ ಮಾತ್ರ ಈ ಕೋಡ್ ಅನ್ನು ಸೊಸೈಟಿಗೆ ತಿಳಿಸಿ.' });
    epfCache_().put(c.slot, JSON.stringify({ hash: epfHash_(code + salt), salt: salt, sig: c.sig, by: admin.userId, to: epfEzMask_(c.email) }), EPF_AL_CODE_SECONDS_);
    return { success: true, sent: true, message: 'The code was sent to ' + c.name + ' at ' + epfEzMask_(c.email) + '. Ask the member for it and enter it here within six hours.' };
  }); } catch (error) { return { success: false, message: error.message || 'The code could not be sent.' }; }
}

// Level 3, second step: the member's code makes it final.
function epfAdminAuditConsentConfirm(token, keys, entered) {
  try { return epfAuditRun_(token, 'AUDITOR', function (admin) {
    const c = epfAlConsent_(admin, keys), cache = epfCache_(), code = String(entered || '').replace(/\D/g, '');
    if (code.length !== 6) throw new Error('Enter the six-digit code the member received.');
    epfOtpCheckAttempts_('AUDIT_CONSENT', c.slot);
    const saved = JSON.parse(cache.get(c.slot) || 'null');
    if (!saved) throw new Error('There is no code for this, or it is older than six hours. Send a new code.');
    if (epfHash_(code + saved.salt) !== saved.hash) { epfOtpFailed_('AUDIT_CONSENT', c.slot); throw new Error('This code is not right. Ask the member to read the newest email again.'); }
    if (saved.sig !== c.sig) { cache.remove(c.slot); throw new Error('The record was changed after the code was sent, so the member has agreed to something else. Send a new code.'); }
    cache.remove(c.slot); epfOtpSucceeded_('AUDIT_CONSENT', c.slot);
    c.recs.forEach(function (rec) {
      epfAuditWrite_(admin, rec, { 'Decision': 'FINAL', 'Checks': 'Consent of the member by the code sent to ' + saved.to, 'Remark': c.name + ' (' + c.memberId + ') gave the code on ' + epfAuditFmt_(new Date(), true) + ' and agrees with the record as it stands.', 'Evidence': 'Consent ' + c.sig.slice(0, 16) });
    });
    return { success: true, message: 'Level 3: ' + (c.recs.length === 1 ? 'this record is' : c.recs.length + ' records are') + ' final, with the consent of ' + c.name + '. The Audit Cell can still open it again at any time.' };
  }); } catch (error) { return { success: false, message: error.message || 'The consent could not be recorded.' }; }
}

/* ---------- the words of an entry ---------- */

// The narration of the entry; what the bank wrote on the bank line stays as it is.
function epfAdminAuditEditWords(token, key, text) {
  try { return epfAuditRun_(token, 'AUDITOR', function (admin) {
    const rec = epfAuditFindRecord_(admin, key), words = epfLimit_(String(text || '').trim(), 400, 'Narration');
    if (words.length < 3) throw new Error('Write the narration.');
    const was = [], seen = Object.create(null), lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      const j = epfReadTable_(EPF_PORTAL_SHEETS.JOURNAL, false);
      j.records.filter(function (r) { return rec.journalIds.indexOf(String(epfReadCell_(r, 'Journal Entry ID') || '').trim()) >= 0; }).forEach(function (r) {
        const id = String(epfReadCell_(r, 'Journal Entry ID') || '').trim(), old = String(epfReadCell_(r, 'Description') || '');
        if (seen[id]) return; // the first line of an entry carries its narration; the other lines name their accounts
        seen[id] = true;
        if (old && was.indexOf(old) < 0) was.push(old);
        epfSetRecordFields_(j, r, { 'Description': words });
      });
    } finally { lock.releaseLock(); }
    epfCacheDirty_();
    epfAuditWrite_(admin, rec, { 'Decision': 'EDITED', 'Remark': 'Narration before: ' + was.join(' | ').slice(0, 900), 'New Allocation': words });
    return { success: true, compare: [{ what: 'Narration', now: was.join(' | ') || '–', after: words }, { what: 'Amount received', now: epfAuditMoney_(rec.amount), after: epfAuditMoney_(rec.amount), same: true }], message: 'The narration is changed. No amount and no account changed; the old words are kept in the Audit Register.' };
  }); } catch (error) { return { success: false, message: error.message || 'The narration could not be changed.' }; }
}
