/*
 * Private links to members, many at a time (owner, 27-12-2026): "sending
 * private links which profile updation pending, payment pending etc... through
 * email and whatsapp message with whatsapp business account in bulk".
 * Same file in both apps; pages: MemberLinksUI.html (office),
 * MemberLinkPage.html (member).
 *
 * One member gets ONE link for everything that waits for him or her. The page
 * behind it (?todo=<key>) is worked out again at every opening: what is done
 * is no longer there. It is not a login: no name, balance or account number.
 *
 * Nothing goes out by itself. Emails wait in Emails to be sent
 * (EmailOutbox.js), WhatsApp messages in WhatsApp to be sent (sheet "WhatsApp
 * To Be Sent"), until an administrator presses Send there. A WhatsApp message
 * leaves in one of two ways:
 *   APP  = it opens in WhatsApp with the words filled in; the person presses
 *          Send there, one member after another. Free, nothing to set up.
 *   META = all ticked at once through the Society's own WhatsApp Business
 *          account (Meta Cloud API), after the account is connected and Meta
 *          has approved the wording. Meta charges for each message.
 */

const EPF_ML_SHEET_ = 'Member Private Links';
const EPF_ML_FIELDS_ = ['Link Hash', 'Member ID', 'Mobile Hash', 'Email Hash', 'Items', 'Sent By', 'Created At', 'Created By', 'Expires At', 'First Opened At', 'Last Opened At'];
const EPF_ML_DAYS_ = 30;
const EPF_WA_SHEET_ = 'WhatsApp To Be Sent';
const EPF_WA_FIELDS_ = ['Message ID', 'Prepared At', 'Member ID', 'Member Name', 'Mobile Number', 'About', 'Values', 'Link Key', 'App Address', 'Status', 'Sent Through', 'Sent At', 'Decided By', 'WhatsApp ID', 'Error'];
const EPF_WA_GRAPH_ = 'https://graph.facebook.com/v26.0/';
let EPF_DRY_WHATSAPP_ = null;      // dry run only: function (method, path, payload) in place of Meta

// What can wait for a member. pay = purpose in the payment window.
const EPF_ML_KINDS_ = {
  MEMBER_DETAILS: { group: 'PROFILE', kn: 'ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ', en: 'complete your member details' },
  EMAIL_REGISTRATION: { group: 'PROFILE', kn: 'ನಿಮ್ಮ ಇಮೇಲ್ ನೋಂದಾಯಿಸಿ', en: 'register your email address' },
  NOMINEE_DETAILS: { group: 'NOMINEE', kn: 'ನಾಮಿನಿ ವಿವರಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ', en: 'complete your nominee details' },
  EMI: { group: 'EMI', kn: 'ಸಾಲದ ಕಂತು ಪಾವತಿಸಿ', en: 'pay the loan EMI', pay: 'LOAN' },
  FESTIVAL_ADVANCE_DUE: { group: 'EMI', kn: 'ಹಬ್ಬದ ಮುಂಗಡ ಮರುಪಾವತಿಸಿ', en: 'repay the festival advance', pay: 'FESTIVAL' },
  PROCESSING_FEE: { group: 'FEE', kn: 'ಸಾಲ ಪ್ರಕ್ರಿಯೆ ಶುಲ್ಕ ಪಾವತಿಸಿ', en: 'pay the loan processing fee', pay: 'FEE' },
  SHARE_FEE: { group: 'FEE', kn: 'ಷೇರು ಶುಲ್ಕ ಪಾವತಿಸಿ', en: 'pay the share fee', pay: 'SHAREFEE' },
  SHARE_REST: { group: 'FEE', kn: 'ಷೇರು ವಂತಿಗೆಯ ಉಳಿದ ಮೊತ್ತ ಪಾವತಿಸಿ', en: 'pay the rest of the share contribution', pay: 'SHARES' },
  SHARE_CONTRIBUTION: { group: 'SHARES', kn: 'ಈ ತಿಂಗಳ ಷೇರು ವಂತಿಗೆ ಪಾವತಿಸಿ', en: 'pay this month’s share contribution', pay: 'SHARES' },
  PAYMENT_CORRECTION: { group: 'CORRECT', kn: 'ಕಳುಹಿಸಿದ ಪಾವತಿಯ ವಿವರ ಪರಿಶೀಲಿಸಿ', en: 'look at a payment that was not accepted' },
  LOAN_DETAILS: { group: 'LOAN', kn: 'ಸಾಲದ ಅರ್ಜಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ', en: 'complete your loan application', login: true },
  LEGACY_LOAN_CONFIRMATION: { group: 'LOAN', kn: 'ಹಳೆಯ ಸಾಲದ ವಿವರ ಖಚಿತಪಡಿಸಿ', en: 'confirm your earlier loan', login: true },
  LEGACY_LOAN_REFRESH_NOTICE: { group: 'LOAN', kn: 'ಸಾಲದ ಹೊಸ ವಿವರ ನೋಡಿ', en: 'read your updated loan statement', login: true }
};
const EPF_ML_GROUPS_ = [['PROFILE', 'ವಿವರಗಳು', 'Profile or email missing'], ['NOMINEE', 'ನಾಮಿನಿ', 'Nominee details missing'], ['EMI', 'ಸಾಲದ ಕಂತು', 'Loan EMI due'], ['FEE', 'ಶುಲ್ಕ', 'Fee or rest of shares due'],
  ['SHARES', 'ಷೇರು ವಂತಿಗೆ', 'This month’s share contribution'], ['CORRECT', 'ಪಾವತಿ ತಿದ್ದುಪಡಿ', 'Payment not accepted'], ['LOAN', 'ಸಾಲದ ಅರ್ಜಿ', 'Loan application or statement']];

/* ---------- What waits for whom ---------- */

function epfMlSheet_(name, fields) {
  if (!epfFindSheet_(name)) {
    const sheet = epfGetSpreadsheet_().insertSheet(name);
    sheet.getRange(1, 1, 1, fields.length).setValues([fields]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(name, fields);
}

// One entry for each member, with every item that the MEMBER has to do.
// Payments being checked and matters of the office are left out.
function epfMlPending_(memberId) {
  const by = Object.create(null), order = [];
  const people = epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.filter(function (m) {
    const id = String(epfReadCell_(m, 'Member ID') || '').trim();
    return id && (!memberId || epfMemberIdMatches_(id, memberId)) && !epfIsClosedMember_(m);
  });
  const add = function (id, item) {
    const m = people.find(function (r) { return epfMemberIdMatches_(epfReadCell_(r, 'Member ID'), id); });
    if (!m) return;
    const own = String(epfReadCell_(m, 'Member ID')).trim();
    if (!by[own]) {
      by[own] = { memberId: own, name: epfMemberDisplayName_(m) || own, mobile: intakeDigits_(epfMemberFieldValue_(m, ['Mobile Number', 'Mobile', 'Phone Number', 'Contact Number'])) || '', email: epfMlEmail_(m), items: [] };
      order.push(by[own]);
    }
    if (item.kind === 'PAYMENT_CORRECTION' || !by[own].items.some(function (x) { return x.kind === item.kind; })) by[own].items.push(item);
  };
  epfAdminReminderCandidates_(memberId || '').forEach(function (c) {
    if (!EPF_ML_KINDS_[c.category]) return;
    if (c.category === 'EMAIL_REGISTRATION' && /awaiting Society verification/.test(c.summary)) return;   // the office's turn
    if (c.category === 'NOMINEE_DETAILS' && /multiple active nominee/.test(c.summary)) return;
    add(c.memberId, { kind: c.category, ref: c.reference, amount: c.amount || 0, more: (String(c.summary).match(/^Missing (?:member|nominee) fields: (.*)$/) || ['', ''])[1] });
  });
  const dues = epfSafeCall_(function () { return epfShareFeeDues_(); }, {});
  Object.keys(dues).forEach(function (k) { if (dues[k].due > 0.5 && (!memberId || epfMemberIdMatches_(dues[k].memberId, memberId))) add(dues[k].memberId, { kind: 'SHARE_FEE', ref: '', amount: dues[k].due, more: '' }); });
  epfSafeCall_(function () { return epfPpList_(memberId || ''); }, []).forEach(function (x) { if (x.key === 'SHARES' && x.still > 0.5) add(x.memberId, { kind: 'SHARE_REST', ref: '', amount: x.still, more: '' }); });
  return order;
}

function epfMlEmail_(member) {
  try { return String(intakeRegisteredEmail_(member) || ''); } catch (conflict) { return ''; }
}
function epfMlWords_(items, lang) {
  return items.map(function (i) { return EPF_ML_KINDS_[i.kind][lang]; }).filter(function (w, n, all) { return all.indexOf(w) === n; });
}

/* ---------- The administrator's screen ---------- */

function epfAdminMemberLinks(token) {
  try {
    epfRequireAdmin_(token);
    const links = Object.create(null), mails = Object.create(null), wa = Object.create(null);
    if (epfFindSheet_(EPF_ML_SHEET_)) epfReadTable_(EPF_ML_SHEET_, false).records.forEach(function (r) { links[String(epfReadCell_(r, 'Member ID')).trim()] = r; });
    if (epfFindSheet_(EPF_MAIL_SHEET_)) epfReadTable_(EPF_MAIL_SHEET_, false).records.forEach(function (r) { if (epfMlMailOpen_(r)) mails[epfMailCell_(r, 'To').toLowerCase()] = true; });
    if (epfFindSheet_(EPF_WA_SHEET_)) epfReadTable_(EPF_WA_SHEET_, false).records.forEach(function (r) { if (epfWaOpen_(r)) wa[String(epfReadCell_(r, 'Member ID')).trim()] = true; });
    const list = epfMlPending_('').sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (p) {
      const l = links[p.memberId], opened = l && epfReadCell_(l, 'Last Opened At');
      return { id: p.memberId, name: p.name, mobile: p.mobile, email: p.email, mailWaits: !!(p.email && mails[p.email.toLowerCase()]), waWaits: !!wa[p.memberId],
        last: l ? epfPayDay_(epfReadCell_(l, 'Created At')) : '', opened: opened ? epfPayDay_(opened) : '',
        items: p.items.map(function (i) { return { group: EPF_ML_KINDS_[i.kind].group, kn: EPF_ML_KINDS_[i.kind].kn, en: EPF_ML_KINDS_[i.kind].en, amount: i.amount, more: i.more }; }) };
    });
    return epfClientSafe_({ success: true, members: list, groups: EPF_ML_GROUPS_, waWaiting: Object.keys(wa).length, days: EPF_ML_DAYS_, payMessage: epfMlPayMessage_() });
  } catch (error) { return { success: false, message: error && error.message || 'The list could not be loaded.' }; }
}

// Ready words for any member or group (owner, 31-12-2026): Pay without login opens at
// once (?pay=1, MemberPayUI.html). The link is the same for everybody and holds nothing private.
// The link first; the UPI ID (and the UPI number, Settings PAYMENT_UPI_NUMBER, when the Society
// has one) as the other way to pay; the receipt goes through the same link (owner, 02-01-2027).
function epfMlPayMessage_() {
  const set = function (name) { const r = epfSafeCall_(function () { return epfSettingRecord_([name]); }, null); return r ? String(r.value || '').trim() : ''; };
  const id = epfSafeCall_(function () { return String(epfSocietyPaymentDetails_().upiId || '').trim(); }, ''), number = set('PAYMENT_UPI_NUMBER').replace(/\D/g, '');
  const ways = (id ? ['UPI ID: ' + id] : []).concat(/^\d{8,10}$/.test(number) ? ['UPI number: ' + number] : []), link = epfRdBaseUrl_() + '?pay=1';
  const kn = ['*ಲಾಗಿನ್ ಇಲ್ಲದೆ ಸೊಸೈಟಿಗೆ ಪಾವತಿ*', '1. ಪಾವತಿಸಲು: ಮೇಲಿನ ಲಿಂಕ್ ತೆರೆಯಿರಿ, ನೋಂದಾಯಿಸಿದ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ, QR ಚಿತ್ರವನ್ನು ಉಳಿಸಿ UPI ಆ್ಯಪ್‌ನ Scan ನಲ್ಲಿ ಆರಿಸಿ.'];
  const en = ['*Pay the Society without login*', '1. To pay: open the link above, enter your registered mobile number, save the QR picture and choose it under Scan in your UPI app.'];
  if (ways.length) { kn.push('2. ಅಥವಾ ಮೇಲಿನ UPI ವಿವರಕ್ಕೆ ನೇರವಾಗಿ ಪಾವತಿಸಿ.'); en.push('2. Or pay directly to the UPI details above.'); }
  kn.push((ways.length ? '3' : '2') + '. ಪಾವತಿಸಿದ ನಂತರ: ಅದೇ ಲಿಂಕ್‌ನಲ್ಲಿ ರಸೀದಿಯನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.'); en.push((ways.length ? '3' : '2') + '. After paying: upload the receipt on the same link.');
  return [link].concat(ways, [''], kn, [''], en, ['', 'ಪಾಸ್‌ವರ್ಡ್ ಅಥವಾ OTP ಬೇಡ; ಯಾರಿಗೂ ಹೇಳಬೇಡಿ.', 'No password or OTP is asked. Never tell them to anyone.', '', APP_CONFIG.SOCIETY_NAME]).join('\n');
}

const EPF_ML_SUBJECT_ = 'ನಿಮ್ಮಿಂದ ಬಾಕಿ ಇದೆ · Waiting for you';
function epfMlMailOpen_(row) { return ['WAITING', 'SENDING'].indexOf(epfMailCell_(row, 'Status')) >= 0 && epfMailCell_(row, 'Subject').indexOf(EPF_ML_SUBJECT_) >= 0; }
function epfWaOpen_(row) { return ['WAITING', 'SENDING'].indexOf(String(epfReadCell_(row, 'Status') || '')) >= 0; }

// ids: at most 20 for one call; the page asks for the rest in further calls.
// how: EMAIL, WHATSAPP or BOTH. Only puts messages into the two waiting folders.
function epfAdminMemberLinksMake(token, ids, how) {
  const lock = LockService.getScriptLock();
  try {
    const admin = epfRequireAdmin_(token), way = String(how || '').toUpperCase();
    if (['EMAIL', 'WHATSAPP', 'BOTH'].indexOf(way) < 0) throw new Error('Choose email, WhatsApp or both.');
    const wanted = (Array.isArray(ids) ? ids : []).map(String).slice(0, 20), out = { success: true, emails: 0, whatsapp: 0, left: [] };
    lock.waitLock(30000);
    epfCacheDirty_();
    const pending = epfMlPending_(''), base = epfRdBaseUrl_();
    epfMlSheet_(EPF_ML_SHEET_, EPF_ML_FIELDS_);
    const mailRows = epfFindSheet_(EPF_MAIL_SHEET_) ? epfReadTable_(EPF_MAIL_SHEET_, false).records.filter(epfMlMailOpen_) : [];
    const waRows = way === 'EMAIL' ? [] : epfMlSheet_(EPF_WA_SHEET_, EPF_WA_FIELDS_).records.filter(epfWaOpen_);
    wanted.forEach(function (id) {
      const p = pending.find(function (x) { return x.memberId === id; });
      if (!p) { out.left.push({ id: id, name: id, why: 'nothing is pending any more' }); return; }
      const why = [];
      let mail = way !== 'WHATSAPP', wa = way !== 'EMAIL';
      if (mail && !p.email) { mail = false; why.push('no email on record'); }
      if (wa && !p.mobile) { wa = false; why.push('no mobile number on record'); }
      // One message at a time: what still waits in a folder is not made twice.
      if (mail && mailRows.some(function (r) { return epfMailCell_(r, 'To').toLowerCase() === p.email.toLowerCase(); })) { mail = false; why.push('an email already waits to be sent'); }
      if (wa && waRows.some(function (r) { return String(epfReadCell_(r, 'Member ID')).trim() === p.memberId; })) { wa = false; why.push('a WhatsApp message already waits to be sent'); }
      if (why.length) out.left.push({ id: p.memberId, name: p.name, why: why.join('; ') });
      if (!mail && !wa) return;
      const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), now = new Date(), until = new Date(now.getTime() + EPF_ML_DAYS_ * 86400000);
      const kn = epfMlWords_(p.items, 'kn'), en = epfMlWords_(p.items, 'en');
      epfAppendRecordUnlocked_(EPF_ML_SHEET_, { 'Link Hash': epfHash_(key), 'Member ID': p.memberId, 'Mobile Hash': epfMlHash_(p.mobile), 'Email Hash': p.email ? epfMlHash_(p.email) : '', 'Items': en.join('; '),
        'Sent By': [mail ? 'Email' : '', wa ? 'WhatsApp' : ''].filter(Boolean).join(' + '), 'Created At': now, 'Created By': admin.userId, 'Expires At': until });
      if (mail) {
        epfSendSocietyEmail_({ to: p.email, subject: EPF_ML_SUBJECT_, body: epfMlMailText_(p.name, kn, en, epfPayDay_(until)), actionLink: { url: base + '?todo=' + key, label: 'ತೆರೆಯಿರಿ · Open' } });
        out.emails++;
      }
      if (wa) {
        epfAppendRecordUnlocked_(EPF_WA_SHEET_, { 'Message ID': epfNewId_('WA'), 'Prepared At': now, 'Member ID': p.memberId, 'Member Name': epfMailText_(p.name), 'Mobile Number': p.mobile, 'About': en.join('; '),
          'Values': JSON.stringify({ kn: kn.join(', '), en: en.join(', '), until: epfPayDay_(until) }), 'Link Key': key, 'App Address': base, 'Status': 'WAITING' });
        out.whatsapp++;
      }
    });
    epfCacheDirty_();
    return out;
  } catch (error) { return { success: false, message: error && error.message || 'The messages could not be made.' }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}

function epfMlHash_(value) { return epfHash_('MEMBER_LINK|' + String(value || '').trim().toLowerCase()); }

function epfMlMailText_(name, kn, en, until) {
  const list = function (words) { return words.map(function (w) { return '• ' + w; }).join('\n'); };
  return 'ನಮಸ್ಕಾರ / Dear ' + name + ',\n\nಸೊಸೈಟಿಯಲ್ಲಿ ನಿಮ್ಮಿಂದ ಬಾಕಿ ಇರುವುದು:\n' + list(kn) + '\n\nಕೆಳಗಿನ ಖಾಸಗಿ ಲಿಂಕ್ ತೆರೆದು ಮಾಡಿ. ಈ ಲಿಂಕ್ ' + until + ' ವರೆಗೆ ಮಾತ್ರ. ಇದನ್ನು ಯಾರಿಗೂ ಕಳುಹಿಸಬೇಡಿ.' +
    '\n\nThis is waiting for you at the Society. Please:\n' + list(en) + '\n\nOpen the private link below to do it. It works until ' + until + '. Do not send it to anyone. If you have already done it, the page shows nothing pending.';
}

/* ---------- The member's page (?todo=<key>), without login ---------- */

function epfMlOpen_(key) {
  const wrong = 'This link is not valid. Log in to the Society portal instead.', value = String(key || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(value) || !epfFindSheet_(EPF_ML_SHEET_)) throw new Error(wrong);
  const table = epfReadTable_(EPF_ML_SHEET_, false), hash = epfHash_(value), link = table.records.find(function (r) { return String(epfReadCell_(r, 'Link Hash')) === hash; });
  if (!link) throw new Error(wrong);
  const until = epfReadCell_(link, 'Expires At') instanceof Date ? epfReadCell_(link, 'Expires At') : new Date(epfReadCell_(link, 'Expires At'));
  if (isNaN(until.getTime()) || until.getTime() < Date.now()) throw new Error('This link has ended. Log in to the Society portal, or ask the Society office for a new link.');
  const memberId = String(epfReadCell_(link, 'Member ID')).trim(), member = epfGetMemberRecord_(memberId), ended = 'This link has ended because the mobile number or email on record was changed. Log in to the Society portal instead.';
  if (!member || epfIsClosedMember_(member)) throw new Error(wrong);
  const mobile = intakeDigits_(epfMemberFieldValue_(member, ['Mobile Number', 'Mobile', 'Phone Number', 'Contact Number'])) || '', mail = String(epfReadCell_(link, 'Email Hash') || '');
  if (epfMlHash_(mobile) !== String(epfReadCell_(link, 'Mobile Hash')) || (mail && epfMlHash_(epfMlEmail_(member)) !== mail)) throw new Error(ended);
  return { table: table, link: link, member: member, memberId: memberId, mobile: mobile, until: until };
}

// What waits now. The amounts are those of the payment window itself.
function epfMemberLinkInfo(key) {
  try {
    const x = epfMlOpen_(key), waiting = epfMlPending_(x.memberId)[0], items = [], now = new Date();
    const show = function (kind, extra) { const k = EPF_ML_KINDS_[kind]; items.push(Object.assign({ kind: kind, kn: k.kn, en: k.en, pay: k.pay || '', login: !!k.login, amount: 0, note: '' }, extra || {})); };
    const own = waiting ? waiting.items : [];
    own.filter(function (i) { return !EPF_ML_KINDS_[i.kind].pay; }).forEach(function (i) { show(i.kind, { ref: i.kind === 'PAYMENT_CORRECTION' ? i.ref : '', note: i.kind === 'PAYMENT_CORRECTION' ? 'Payment ' + i.ref : i.more ? 'Missing: ' + i.more : '' }); });
    const dues = epfPayDuesFor_(x.memberId).dues, purposes = { LOAN: 'EMI', FESTIVAL: 'FESTIVAL_ADVANCE_DUE', FEE: 'PROCESSING_FEE', SHAREFEE: 'SHARE_FEE', SHARES: 'SHARE_REST' };
    // A festival advance has a balance from the first day; it waits only from its repayment day.
    const festival = own.some(function (i) { return i.kind === 'FESTIVAL_ADVANCE_DUE'; });
    dues.filter(function (d) { return d.due > 0.5 && (d.purpose !== 'FESTIVAL' || festival); }).forEach(function (d) { show(purposes[d.purpose], { amount: d.due, note: d.text }); });
    const month = own.find(function (i) { return i.kind === 'SHARE_CONTRIBUTION'; });
    if (month && !items.some(function (i) { return i.pay === 'SHARES'; })) show('SHARE_CONTRIBUTION', { amount: month.amount, note: 'Share value ₹100 and share fee ₹5 a share. You may choose another amount.' });
    epfSafeCall_(function () {
      const up = { 'Last Opened At': now };
      if (!epfReadCell_(x.link, 'First Opened At')) up['First Opened At'] = now;
      epfSetRecordFields_(x.table, x.link, up);
    }, null);
    return epfClientSafe_({ success: true, items: items, until: epfPayDay_(x.until) });
  } catch (error) { return { success: false, message: error && error.message || 'The page could not be opened.' }; }
}

// The address behind one item, made when it is pressed. Only for what is pending.
function epfMemberLinkGo(key, kind, ref) {
  try {
    const x = epfMlOpen_(key), what = String(kind || ''), waiting = epfMlPending_(x.memberId)[0];
    if (!waiting || !waiting.items.some(function (i) { return i.kind === what && (what !== 'PAYMENT_CORRECTION' || i.ref === String(ref || '')); })) return { success: false, done: true, message: 'This is already done. Nothing more is needed.' };
    const cache = epfCache_(), count = 'MEMBER_LINK_GO_' + epfHash_(String(key)).slice(0, 24), n = Number(cache.get(count)) || 0;
    if (n >= 20) throw new Error('This was opened too many times in the last hour. Please try again later.');
    cache.put(count, String(n + 1), 3600);
    const base = epfRdBaseUrl_();
    let url = base;
    if (what === 'PAYMENT_CORRECTION') { const link = epfPaymentLinkFor_(ref, x.memberId, epfReadCell_(x.member, 'Email ID')); if (!link) throw new Error('This payment could not be opened. Log in to the Society portal.'); url = link.url; }
    else if (what === 'LEGACY_LOAN_CONFIRMATION') url = base + '?legacyLoanReview=1';
    else if (what === 'LEGACY_LOAN_REFRESH_NOTICE') url = base + '?loanRefresh=' + encodeURIComponent(waiting.items.find(function (i) { return i.kind === what; }).ref);
    else if (!EPF_ML_KINDS_[what].login) url = epfReminderPrivateDetailsLink_(x.member).url;
    return { success: true, url: url };
  } catch (error) { return { success: false, message: error && error.message || 'It could not be opened.' }; }
}

function epfRenderMemberLinkPage_(key) {
  const page = HtmlService.createTemplateFromFile('MemberLinkPage');
  page.keyJson = JSON.stringify(/^[a-f0-9]{64}$/i.test(String(key || '')) ? String(key) : '');
  page.portalJson = JSON.stringify(epfSafeCall_(epfRdBaseUrl_, '')).replace(/</g, '\\u003c');
  page.look = APP_CONFIG.APP_INSTALL_PAGE_URL ? 'society' : 'light';   // each app keeps its own colours
  page.logo = String(APP_CONFIG.SOCIETY_LOGO_URL || APP_CONFIG.APP_ICON_URL || '');
  return page.evaluate().setTitle('EPF Society').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- WhatsApp to be sent ---------- */

function epfWaCell_(row, name) { return String(epfReadCell_(row, name) == null ? '' : epfReadCell_(row, name)).replace(/^'(?=[=+\-@'])/, ''); }
function epfWaValues_(row) { return epfSafeCall_(function () { return JSON.parse(epfWaCell_(row, 'Values') || '{}'); }, {}); }

// The words of the message. The approved wording of Meta is the same text.
const EPF_WA_WORDS_ = {
  kn: ['ನಮಸ್ಕಾರ {{1}},', 'EPF ಸೊಸೈಟಿಯಲ್ಲಿ ನಿಮ್ಮಿಂದ ಬಾಕಿ ಇದೆ: {{2}}.', 'ಕೆಳಗಿನ ಖಾಸಗಿ ಲಿಂಕ್ {{4}} ವರೆಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ. ಯಾರಿಗೂ ಕಳುಹಿಸಬೇಡಿ.', '', 'Waiting for you at the EPF Society: {{3}}.', 'The private link below works until {{4}}. Do not send it to anyone.', '', 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited, Navanagar, Hubballi'],
  en: ['Dear {{1}},', 'Waiting for you at the EPF Society: {{2}}.', 'The private link below works until {{3}}. Do not send it to anyone.', '', 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited, Navanagar, Hubballi']
};
function epfWaParams_(row, lang) {
  const v = epfWaValues_(row), name = epfWaCell_(row, 'Member Name') || 'Member', until = v.until || '';
  return lang === 'en' ? [name, v.en || '', until] : [name, v.kn || '', v.en || '', until];
}
function epfWaText_(row) {
  const p = epfWaParams_(row, 'kn');
  return EPF_WA_WORDS_.kn.join('\n').replace(/\{\{(\d)\}\}/g, function (m, n) { return p[n - 1]; });
}

function epfAdminWhatsappList(token) {
  try {
    epfRequireAdmin_(token);
    const tz = Session.getScriptTimeZone() || 'Asia/Kolkata', when = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'dd-MM-yyyy HH:mm') : String(v || ''); };
    const all = epfFindSheet_(EPF_WA_SHEET_) ? epfReadTable_(EPF_WA_SHEET_, false).records.filter(function (r) { return epfWaCell_(r, 'Message ID'); }) : [];
    const out = function (r) {
      const status = epfWaCell_(r, 'Status');
      return { id: epfWaCell_(r, 'Message ID'), name: epfWaCell_(r, 'Member Name'), memberId: epfWaCell_(r, 'Member ID'), mobile: epfWaCell_(r, 'Mobile Number'), about: epfWaCell_(r, 'About'), at: when(epfReadCell_(r, 'Prepared At')), until: epfWaValues_(r).until || '',
        status: status, through: epfWaCell_(r, 'Sent Through'), sentAt: when(epfReadCell_(r, 'Sent At')), by: epfWaCell_(r, 'Decided By'), error: status === 'SENDING' ? 'The last try stopped part-way: it may have reached the member already.' : epfWaCell_(r, 'Error') };
    };
    const waiting = all.filter(epfWaOpen_), done = all.filter(function (r) { return !epfWaOpen_(r); });
    return epfClientSafe_({ success: true, total: waiting.length, waiting: waiting.slice(-300).map(out), done: done.slice(-50).reverse().map(out), account: epfWaAccount_(), test: !!EPF_TEST_ });
  } catch (error) { return { success: false, message: error && error.message || 'The WhatsApp messages could not be loaded.' }; }
}

// The words with the link, and the address that opens them in WhatsApp.
function epfAdminWhatsappRead(token, id) {
  try {
    epfRequireAdmin_(token);
    const row = epfReadTable_(EPF_WA_SHEET_, true).records.find(function (r) { return epfWaCell_(r, 'Message ID') === String(id); });
    if (!row) throw new Error('This message was not found.');
    const key = epfWaCell_(row, 'Link Key'), open = epfWaOpen_(row), text = epfWaText_(row) + (key ? '\n\n' + epfWaCell_(row, 'App Address') + '?todo=' + key : '');
    // A made-up number of the test page may belong to somebody: it is never opened.
    return { success: true, text: text, url: open && key && !EPF_TEST_ ? 'https://wa.me/91' + epfWaCell_(row, 'Mobile Number') + '?text=' + encodeURIComponent(text) : '' };
  } catch (error) { return { success: false, message: error && error.message || 'The message could not be opened.' }; }
}

// what: SENT = sent by hand in WhatsApp, LEAVE = not to be sent, BACK = waiting again.
function epfAdminWhatsappMark(token, ids, what) {
  const lock = LockService.getScriptLock();
  try {
    const admin = epfRequireAdmin_(token), act = String(what || ''), wanted = (Array.isArray(ids) ? ids : []).map(String);
    if (['SENT', 'LEAVE', 'BACK'].indexOf(act) < 0) throw new Error('Choose what to do.');
    lock.waitLock(20000);
    epfCacheDirty_();
    const table = epfMlSheet_(EPF_WA_SHEET_, EPF_WA_FIELDS_);
    // Without its key a message cannot be sent any more, so it does not come back.
    const rows = table.records.filter(function (r) { return wanted.indexOf(epfWaCell_(r, 'Message ID')) >= 0 && (act === 'BACK' ? epfWaCell_(r, 'Status') === 'NOT_SENT' && epfWaCell_(r, 'Link Key') : epfWaOpen_(r)); });
    rows.forEach(function (r) {
      epfSetRecordFields_(table, r, act === 'SENT' ? { 'Status': 'SENT', 'Sent Through': 'WhatsApp app', 'Sent At': new Date(), 'Decided By': admin.userId, 'Link Key': '', 'Error': '' } : { 'Status': act === 'BACK' ? 'WAITING' : 'NOT_SENT', 'Decided By': admin.userId, 'Error': '' });
    });
    epfCacheDirty_();
    return { success: true, count: rows.length };
  } catch (error) { return { success: false, message: error && error.message || 'It could not be recorded.' }; }
  finally { try { lock.releaseLock(); } catch (ignore) {} }
}

/* ---------- The Society's WhatsApp Business account (Meta Cloud API) ---------- */

const EPF_WA_PROPS_ = { phone: 'WHATSAPP_PHONE_NUMBER_ID', account: 'WHATSAPP_BUSINESS_ACCOUNT_ID', token: 'WHATSAPP_ACCESS_TOKEN', number: 'WHATSAPP_DISPLAY_NUMBER', lang: 'WHATSAPP_WORDING', state: 'WHATSAPP_WORDING_STATE' };
function epfWaGet_(k) { return String(epfProps_().getProperty(EPF_WA_PROPS_[k]) || ''); }
// The access token never leaves the server.
function epfWaAccount_() {
  const state = epfSafeCall_(function () { return JSON.parse(epfWaGet_('state') || '{}'); }, {}), own = state.name === epfWaTemplateName_(epfWaGet_('lang') || 'kn');
  return { connected: !!(epfWaGet_('phone') && epfWaGet_('account') && epfWaGet_('token')), number: epfWaGet_('number'), lang: epfWaGet_('lang') || 'kn', wording: own ? state.status || '' : '', reason: own ? state.reason || '' : '', category: own ? state.category || '' : '',
    words: { kn: EPF_WA_WORDS_.kn.join('\n'), en: EPF_WA_WORDS_.en.join('\n') } };
}
// The link in the approved wording belongs to one app address, so each app has its own wording.
function epfWaTemplateName_(lang) { return 'society_pending_' + lang + '_' + epfHash_(epfSafeCall_(epfRdBaseUrl_, '')).slice(0, 8); }

// Every request to Meta goes through here and nowhere else.
function epfWaFetch_(method, path, payload) {
  if (EPF_TEST_) throw new Error('This is the test page: no WhatsApp message leaves it.');
  let code, text;
  if (EPF_DRY_RUN_) {
    if (!EPF_DRY_WHATSAPP_) throw new Error('DRY RUN: no request goes to WhatsApp.');
    const r = EPF_DRY_WHATSAPP_(method, path, payload); code = r.code; text = JSON.stringify(r.body);
  } else {
    const options = { method: method, headers: { Authorization: 'Bearer ' + epfWaGet_('token') }, muteHttpExceptions: true };
    if (payload) { options.contentType = 'application/json'; options.payload = JSON.stringify(payload); }
    const response = UrlFetchApp.fetch(EPF_WA_GRAPH_ + path, options);
    code = response.getResponseCode(); text = response.getContentText();
  }
  const body = epfSafeCall_(function () { return JSON.parse(text); }, {}) || {};
  if (code >= 200 && code < 300 && !body.error) return body;
  const e = body.error || {}, error = new Error(epfWaWhy_(e, code));
  error.refused = code >= 400 && code < 500;   // Meta answered: nothing was sent
  // These hold for the whole account: the other messages would fail as well.
  error.stop = [0, 3, 4, 10, 190, 200, 80007, 130429, 131005, 131031, 131042, 131048, 132001, 132015, 132016, 133010, 368].indexOf(Number(e.code)) >= 0;
  throw error;
}
function epfWaWhy_(e, code) {
  const n = Number(e.code), known = {
    190: 'The access token is no longer valid. Make a new permanent token in Meta Business Settings and enter it again.',
    10: 'The access token may not send WhatsApp messages. Give it whatsapp_business_messaging and whatsapp_business_management.', 200: 'The access token may not send WhatsApp messages. Give it whatsapp_business_messaging and whatsapp_business_management.',
    131042: 'Meta could not charge the account. Check the payment method in WhatsApp Manager.', 132001: 'Meta does not have this wording approved. Press “Ask Meta for the present state”.',
    132015: 'Meta paused this wording because of its quality.', 133010: 'The phone number is not registered for sending yet. Finish its registration in WhatsApp Manager.',
    131026: 'WhatsApp could not take it for this number: the member may not use WhatsApp on it.', 130429: 'Meta’s limit of messages is reached for now. Send the rest later.', 131048: 'Meta’s limit of messages is reached for now. Send the rest later.', 131049: 'Meta did not deliver it to this member now, to limit the number of messages. Try again another day.'
  };
  const own = String(e.error_user_msg || (e.error_data && e.error_data.details) || e.message || '').slice(0, 300);
  return (known[n] ? known[n] + ' ' : '') + 'WhatsApp answered: ' + (own || 'no reason given') + ' (' + (n || code) + ')';
}

function epfAdminWhatsappConnect(token, data) {
  try {
    const admin = epfRequireAdmin_(token), d = data || {}, props = epfProps_();
    if (d.remove) {
      Object.keys(EPF_WA_PROPS_).forEach(function (k) { props.deleteProperty(EPF_WA_PROPS_[k]); });
      epfWaNote_(admin, 'Disconnected the WhatsApp Business account');
      return { success: true, account: epfWaAccount_(), message: 'The account is disconnected. Messages can still be sent one by one.' };
    }
    const phone = String(d.phone || '').replace(/\s/g, ''), account = String(d.account || '').replace(/\s/g, ''), key = String(d.token || '').trim();
    if (!/^\d{8,20}$/.test(phone)) throw new Error('Enter the Phone number ID from WhatsApp Manager. It is a long number, not the phone number itself.');
    if (!/^\d{8,20}$/.test(account)) throw new Error('Enter the WhatsApp Business Account ID from WhatsApp Manager.');
    if (key.length < 40 || /\s/.test(key)) throw new Error('Paste the whole access token.');
    const before = Object.keys(EPF_WA_PROPS_).map(function (k) { return [EPF_WA_PROPS_[k], props.getProperty(EPF_WA_PROPS_[k])]; });
    props.setProperty(EPF_WA_PROPS_.phone, phone); props.setProperty(EPF_WA_PROPS_.account, account); props.setProperty(EPF_WA_PROPS_.token, key);
    try {
      // Both answers show that the number, the account and the token belong together.
      const list = epfWaFetch_('get', account + '/phone_numbers?fields=id,display_phone_number,verified_name').data || [], mine = list.find(function (n) { return String(n.id) === phone; });
      if (!mine) throw new Error('This phone number does not belong to that WhatsApp Business Account. Compare both numbers in WhatsApp Manager.');
      props.setProperty(EPF_WA_PROPS_.number, String(mine.display_phone_number || '') + (mine.verified_name ? ' · ' + mine.verified_name : ''));
    } catch (error) {
      before.forEach(function (x) { if (x[1] == null) props.deleteProperty(x[0]); else props.setProperty(x[0], x[1]); });
      throw error;
    }
    epfWaNote_(admin, 'Connected the WhatsApp Business account ' + epfWaGet_('number'));
    const known = epfAdminWhatsappWording(token, 'LOOK', '');
    return { success: true, account: epfWaAccount_(), message: 'Connected: ' + epfWaGet_('number') + '.' + (known.success ? '' : ' ' + known.message) };
  } catch (error) { return { success: false, message: error && error.message || 'The account could not be connected.' }; }
}
function epfWaNote_(admin, text) {
  epfSafeCall_(function () { epfAppendRecord_('Audit Log', { 'Log ID': epfNewId_('LOG'), 'Date & Time': new Date(), 'User ID': admin.userId, 'Action Performed': text, 'Module': 'WhatsApp', 'Record ID': '' }); }, null);
}

// what: ASK = give the wording to Meta for approval, LOOK = its present state.
function epfAdminWhatsappWording(token, what, language) {
  try {
    const admin = epfRequireAdmin_(token);
    if (!epfWaAccount_().connected) throw new Error('Connect the WhatsApp Business account first.');
    const lang = language === 'en' || language === 'kn' ? language : epfWaAccount_().lang, name = epfWaTemplateName_(lang), base = epfRdBaseUrl_();
    if (what === 'ASK') {
      const example = lang === 'en' ? ['Suresh', 'complete your member details, pay the loan EMI', '31-01-2027'] : ['Suresh', 'ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ, ಸಾಲದ ಕಂತು ಪಾವತಿಸಿ', 'complete your member details, pay the loan EMI', '31-01-2027'];
      epfWaFetch_('post', epfWaGet_('account') + '/message_templates', { name: name, language: lang, category: 'UTILITY', parameter_format: 'POSITIONAL', components: [
        { type: 'BODY', text: epfWaBody_(lang), example: { body_text: [example] } },
        { type: 'BUTTONS', buttons: [{ type: 'URL', text: lang === 'en' ? 'Open' : 'ತೆರೆಯಿರಿ · Open', url: base + '?todo={{1}}', example: [base + '?todo=' + new Array(65).join('a')] }] }] });
      epfWaNote_(admin, 'Gave the WhatsApp wording ' + name + ' to Meta for approval');
    }
    const found = (epfWaFetch_('get', epfWaGet_('account') + '/message_templates?name=' + encodeURIComponent(name) + '&fields=name,status,category,language,rejected_reason').data || []).find(function (t) { return t.name === name; });
    epfProps_().setProperty(EPF_WA_PROPS_.lang, lang);
    epfProps_().setProperty(EPF_WA_PROPS_.state, JSON.stringify(found ? { name: name, status: String(found.status || '').toUpperCase(), category: String(found.category || '').toUpperCase(), reason: found.rejected_reason && found.rejected_reason !== 'NONE' ? String(found.rejected_reason) : '' } : { name: name, status: '' }));
    return { success: true, account: epfWaAccount_() };
  } catch (error) { return { success: false, message: error && error.message || 'Meta could not be asked.' }; }
}
function epfWaBody_(lang) { return EPF_WA_WORDS_[lang].join('\n'); }

// ids: at most ten for one call. Each message is taken by one press only.
function epfAdminWhatsappSend(token, ids) {
  try {
    const admin = epfRequireAdmin_(token), a = epfWaAccount_(), sent = [], failed = [];
    if (!a.connected) throw new Error('The WhatsApp Business account is not connected yet. Send the messages one by one.');
    if (a.wording !== 'APPROVED') throw new Error('Meta has not approved the wording yet. Until then send the messages one by one.');
    let stop = '';
    (Array.isArray(ids) ? ids : []).map(String).slice(0, 10).forEach(function (id) {
      if (stop) return;
      const row = epfWaTake_(id, admin.userId);
      if (!row) return;
      const mark = function (fields) { epfSetRecordFields_(epfMlSheet_(EPF_WA_SHEET_, EPF_WA_FIELDS_), row, fields); };
      let refused = true;
      try {
        const key = epfWaCell_(row, 'Link Key');
        if (epfWaCell_(row, 'App Address') !== epfRdBaseUrl_()) throw new Error('This message was made in the other app: send it there, or one by one.');
        epfMlOpen_(key);   // an ended link is not sent
        refused = false;
        const answer = epfWaFetch_('post', epfWaGet_('phone') + '/messages', { messaging_product: 'whatsapp', recipient_type: 'individual', to: '91' + epfWaCell_(row, 'Mobile Number'), type: 'template', template: { name: epfWaTemplateName_(a.lang), language: { code: a.lang }, components: [
          { type: 'body', parameters: epfWaParams_(row, a.lang).map(function (p) { return { type: 'text', text: String(p).replace(/\s+/g, ' ') }; }) },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: key }] }] } });
        mark({ 'Status': 'SENT', 'Sent Through': 'WhatsApp Business account', 'Sent At': new Date(), 'WhatsApp ID': String((answer.messages && answer.messages[0] && answer.messages[0].id) || ''), 'Link Key': '', 'Error': '' });
        sent.push(id);
      } catch (error) {
        const text = String(error && error.message || error).slice(0, 400);
        // No answer from Meta: it may have gone. The row then stays marked as such.
        if (refused || error.refused) mark({ 'Status': 'WAITING', 'Sent At': '', 'Error': text });
        failed.push({ id: id, message: text });
        if (error.stop) stop = text;
      }
    });
    epfCacheDirty_();
    return { success: true, sent: sent, failed: failed, stop: stop };
  } catch (error) { return { success: false, message: error && error.message || 'The messages could not be sent.' }; }
}
function epfWaTake_(id, userId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    epfCacheDirty_();
    const table = epfMlSheet_(EPF_WA_SHEET_, EPF_WA_FIELDS_), row = table.records.find(function (r) { return epfWaCell_(r, 'Message ID') === id; });
    if (!row || !epfWaOpen_(row)) return null;
    const tried = epfReadCell_(row, 'Sent At');
    if (epfWaCell_(row, 'Status') === 'SENDING' && tried instanceof Date && Date.now() - tried.getTime() < 300000) return null;
    epfSetRecordFields_(table, row, { 'Status': 'SENDING', 'Sent At': new Date(), 'Decided By': userId, 'Error': '' });
    SpreadsheetApp.flush();
    return row;
  } finally { lock.releaseLock(); }
}
