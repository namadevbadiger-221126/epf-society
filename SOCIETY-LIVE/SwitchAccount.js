/*
 * Switch account (owner, 27-12-2026): a person who is a member, an administrator and the Audit Cell goes from one of
 * these sign-ins to another without a new login. The first time on a device the other account is connected with its own
 * email code or its own password; the ordinary login routines check both.
 *
 * The device keeps a random key, the sheet "Linked Sign-ins" only its hash and the accounts connected with it, so a
 * connection is of no use on another device. One member, one administrator and one Audit Cell at most: two administrator
 * sign-ins stay two people (second approval). The Audit Cell needs an email of its own (owner, 26-12-2026).
 * The first password (Member ID) is known to others: a member signed in with it gives a code before an office account opens.
 * A changed email or role ends the connection. Nobody gets a right by switching: each session is an ordinary one.
 * Screen: SwitchAccountUI.html. Same file in both apps.
 */
const EPF_SW_SHEET_ = 'Linked Sign-ins';
const EPF_SW_HEADERS_ = ['Connection ID', 'Device Key Hash', 'Account Type', 'Account ID', 'Account Check', 'Connected At', 'Connected From', 'Status', 'Ended At', 'Ended Reason'];
const EPF_SW_WORDS_ = { MEMBER: 'Member', ADMIN: 'Administrator', AUDIT: 'Audit Cell' };

function epfSwText_(v) { return String(v == null ? '' : v).trim(); }
function epfSwMask_(mail) { return epfSwText_(mail).replace(/^(.)[^@]*(@.*)$/, '$1•••$2'); }

/* The account as it stands now, or null when nobody could sign in with it. */
function epfSwAccount_(type, id) {
  id = epfSwText_(id);
  let a = null;
  if (type === 'MEMBER') {
    const m = epfSafeCall_(function () { return epfMemberLoginContext_(id); }, null);
    if (m && m.member && m.memberId === id) a = { row: m.member, mail: epfSwText_(intakeRegisteredEmail_(m.member)), name: epfMemberDisplayName_(m.member), label: 'Member', own: !!epfMemberPasswordRecord_(id) };
  } else {
    const m = id && epfSafeCall_(function () { return epfFindAdmin_(id); }, null);
    if (m && epfOfficeRowId_(m.record) === id && (epfIsAuditorRecord_(m.record) ? 'AUDIT' : 'ADMIN') === type) {
      a = { row: m.record, mail: epfSwText_(epfReadCell_(m.record, 'Email ID')), name: epfSwText_(epfReadCell_(m.record, 'Full Name') || epfReadCell_(m.record, 'User Name')),
        label: type === 'AUDIT' ? 'Audit Cell' : epfLvMe_(id, 'ADMIN').label, own: !!epfAdminPasswordRecord_(id) };
    }
  }
  if (!a) return null;
  if (a.mail.indexOf('@') < 1) a.mail = '';
  return Object.assign(a, { type: type, id: id, mobile: epfAdminMobileKey_(epfReadCell_(a.row, 'Mobile Number') || (type === 'MEMBER' ? id : '')), check: epfHash_([type, id, a.mail.toLowerCase()].join('|')) });
}

/* Who is signed in now. weak = with the first password. from = office sign-ins this session came from. */
function epfSwMe_(token, portal) {
  let type, id, weak = false, from = [];
  if (String(portal || '').toUpperCase() === 'MEMBER') {
    id = epfRequireMember_(token).memberId; type = 'MEMBER';
    if (epfCache_().get('MEMBER_SESSION_' + token) !== id) throw new Error('This is a view of the member’s page, not a sign-in.');
    weak = epfCache_().get('MEMBER_SESSION_FIRST_' + token) === '1';
    from = JSON.parse(epfCache_().get('MEMBER_SESSION_FROM_' + token) || '[]');
  } else {
    const who = epfAuditRun_(token, 'ANY', function (admin) { return admin; });
    id = who.userId; type = who.role === 'AUDITOR' ? 'AUDIT' : 'ADMIN'; from = epfSwFrom_(token);
  }
  const me = epfSwAccount_(type, id);
  if (!me) throw new Error('This sign-in cannot be connected. Check that its User ID stands only once in Users & Access.');
  return Object.assign(me, { weak: weak, from: from });
}
function epfSwFrom_(token) { return epfSafeCall_(function () { return JSON.parse(epfCache_().get('EPF_ADMIN_SESSION_' + token) || '{}').from || []; }, []); }

/* Why two accounts may not be connected, or ''. */
function epfSwConflict_(a, b) {
  if ([a.type, b.type].sort().join() !== 'ADMIN,AUDIT') return '';
  if (a.mail && b.mail && a.mail.toLowerCase() !== b.mail.toLowerCase()) return '';
  return 'The Audit Cell needs an email of its own in Users & Access, another one than ' + (a.type === 'ADMIN' ? a.id : b.id) + ' has. Then it can be connected.';
}

function epfSwKeys_(keys) { return (Array.isArray(keys) ? keys : []).map(String).filter(function (k) { return /^[0-9a-f]{64}$/.test(k); }).slice(-12); }
function epfSwTable_() {
  if (!epfFindSheet_(EPF_SW_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_SW_SHEET_);
    sheet.getRange(1, 1, 1, EPF_SW_HEADERS_.length).setValues([EPF_SW_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_SW_SHEET_, EPF_SW_HEADERS_);
}
function epfSwEnd_(table, rows, why) { rows.forEach(function (r) { epfSetRecordFields_(table, r, { 'Status': 'ENDED', 'Ended At': new Date(), 'Ended Reason': why }); }); }

/* The connection of this device that the signed-in account belongs to: { key, hash, table, items: [{row, account}] } or null.
   An account that is closed or has another email now is taken out of it. */
function epfSwGroup_(me, keys) {
  if (!epfFindSheet_(EPF_SW_SHEET_)) return null;
  const table = epfSwTable_(), list = epfSwKeys_(keys);
  for (let i = list.length - 1; i >= 0; i--) {
    const hash = epfHash_(list[i]);
    const rows = table.records.filter(function (r) { return epfSwText_(epfReadCell_(r, 'Device Key Hash')) === hash && epfSwText_(epfReadCell_(r, 'Status')) === 'ACTIVE'; });
    if (!rows.some(function (r) { return epfSwIs_(r, me); })) continue;
    const items = [], gone = [];
    rows.forEach(function (r) {
      const a = epfSwAccount_(epfSwText_(epfReadCell_(r, 'Account Type')), epfReadCell_(r, 'Account ID'));
      if (a && a.check === epfSwText_(epfReadCell_(r, 'Account Check'))) items.push({ row: r, account: a }); else gone.push(r);
    });
    if (gone.length) epfSwEnd_(table, gone, 'The email or the role of this account was changed, or it is closed.');
    if (items.some(function (x) { return epfSwIs_(x.row, me); })) return { key: list[i], hash: hash, table: table, items: items };
  }
  return null;
}
function epfSwIs_(row, a) { return epfSwText_(epfReadCell_(row, 'Account Type')) === a.type && epfSwText_(epfReadCell_(row, 'Account ID')) === a.id; }

/* What the page may know about an account that is not connected yet: no full email. */
function epfSwOut_(a, linked, me) {
  return { type: a.type, id: a.id, label: a.label, linked: !!linked, mail: linked ? '' : epfSwMask_(a.mail), password: !linked && a.own, blocked: linked ? '' : epfSwConflict_(a, me) };
}

/* The accounts of this person: connected ones, and those with the same mobile number or email that can be connected. */
function epfSwitchAccounts(token, portal, keys) {
  try {
    const me = epfSwMe_(token, portal), group = epfSwGroup_(me, keys), have = Object.create(null);
    have[me.type] = true;
    const list = (group ? group.items : []).filter(function (x) { return x.account.type !== me.type; }).map(function (x) { have[x.account.type] = true; return epfSwOut_(x.account, true, me); });
    const same = function (mobile, mail) { return (!!me.mobile && epfAdminMobileKey_(mobile) === me.mobile) || (!!me.mail && epfSwText_(mail).toLowerCase() === me.mail.toLowerCase()); };
    const add = function (type, id) { const a = !have[type] && epfSwAccount_(type, id); if (a && !list.some(function (x) { return x.type === type && x.id === a.id; })) list.push(epfSwOut_(a, false, me)); };
    epfAdminRows_().records.filter(epfOfficeAllowed_).forEach(function (r) {
      if (same(epfReadCell_(r, 'Mobile Number'), epfReadCell_(r, 'Email ID')) || (me.type === 'MEMBER' && epfSwText_(epfReadCell_(r, 'Member ID')) === me.id)) add(epfIsAuditorRecord_(r) ? 'AUDIT' : 'ADMIN', epfOfficeRowId_(r));
    });
    if (!have.MEMBER) {
      const own = epfSwText_(epfReadCell_(me.row, 'Member ID'));
      epfReadTable_(EPF_PORTAL_SHEETS.MEMBERS, true).records.forEach(function (r) {
        const id = epfSwText_(epfReadCell_(r, 'Member ID'));
        if (id && (id === own || same(epfReadCell_(r, 'Mobile Number') || id, intakeRegisteredEmail_(r)))) add('MEMBER', id);
      });
    }
    const order = ['MEMBER', 'ADMIN', 'AUDIT'];
    list.sort(function (a, b) { return order.indexOf(a.type) - order.indexOf(b.type); });
    return epfClientSafe_({ success: true, me: { type: me.type, id: me.id, label: me.label, name: me.name }, accounts: list });
  } catch (error) { return { success: false, message: error.message || 'Your accounts could not be read.' }; }
}

/* An account that was not found by itself: typed Member ID, mobile number, email or User ID. */
function epfSwitchFind(token, portal, type, typed) {
  try {
    const me = epfSwMe_(token, portal);
    type = String(type || '').toUpperCase(); typed = epfSwText_(typed);
    if (!EPF_SW_WORDS_[type]) throw new Error('Choose which account it is.');
    if (!typed) throw new Error('Enter the mobile number, email or ID of that account.');
    if (type === me.type) throw new Error('You are signed in to an account of this kind already. One of each kind can be connected.');
    let ids;
    if (type === 'MEMBER') { const m = epfMemberLoginContext_(typed); ids = m.member ? [m.memberId] : []; }
    else {
      const who = epfOfficeWho(typed, type);
      if (!who.success) return who;
      ids = who.choices.filter(function (c) { return (c.label === 'Audit Cell') === (type === 'AUDIT'); }).map(function (c) { return c.id; });
      if (ids.length && !ids.some(Boolean)) throw new Error('This sign-in has no User ID in Users & Access. Give it one first, for example AUDIT-1.');
    }
    const found = ids.map(function (id) { return epfSwAccount_(type, id); }).filter(Boolean);
    if (!found.length) throw new Error('No open account of this kind was found with it.');
    return epfClientSafe_({ success: true, accounts: found.map(function (a) { return epfSwOut_(a, false, me); }) });
  } catch (error) { return { success: false, message: error.message || 'The account could not be looked up.' }; }
}

function epfSwTarget_(me, type, id) {
  const target = epfSwAccount_(String(type || '').toUpperCase(), id);
  if (!target) throw new Error('This account is not open for login.');
  if (target.type === me.type) throw new Error('You are signed in to an account of this kind already. One of each kind can be connected.');
  const no = epfSwConflict_(me, target);
  if (no) throw new Error(no);
  return target;
}

/* The code goes to the email of the account to be opened, never to the one signed in. */
function epfSwitchCode(token, portal, type, id) {
  try {
    const target = epfSwTarget_(epfSwMe_(token, portal), type, id);
    if (!target.mail) throw new Error('No email is on record for ' + target.id + '. ' + (target.own ? 'Use its password.' : 'Ask the Society office to add it first.'));
    const sent = target.type === 'MEMBER' ? generateMemberEmailOTP(target.id) : generateAdminEmailOTP(target.id);
    if (!sent.success) return sent;
    return { success: true, mail: epfSwMask_(target.mail) };
  } catch (error) { return { success: false, message: error.message || 'The code could not be sent.' }; }
}

/* proof = { code } or { challengeId, proof } (its own password). Signs in to the other account as the login page does,
   then keeps the connection for this device. */
function epfSwitchConnect(token, portal, keys, type, id, proof) {
  try {
    const me = epfSwMe_(token, portal), target = epfSwTarget_(me, type, id), group = epfSwGroup_(me, keys), items = group ? group.items : [];
    items.forEach(function (x) {
      if (x.account.type === target.type && x.account.id !== target.id) throw new Error('Another account of this kind is connected here: ' + x.account.id + '. Disconnect it first.');
      const no = x.account.type === target.type ? '' : epfSwConflict_(x.account, target);
      if (no) throw new Error(no);
    });
    proof = proof || {};
    if (!proof.code && !target.own) throw new Error('This account has no password of its own. Use the code from its email.');
    const member = target.type === 'MEMBER';
    const session = proof.code ? (member ? createMemberLoginSession(target.id, String(proof.code), 'EMAIL') : createAdminLoginSession(target.id, String(proof.code)))
      : member ? createMemberPasswordLoginSession(target.id, proof.challengeId, proof.proof) : createAdminPasswordLoginSession(target.id, proof.challengeId, proof.proof);
    if (!session || !session.success) return session || { success: false, message: 'The account could not be opened.' };
    const key = group ? group.key : epfHash_(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid());
    epfSwTable_();
    [me, target].forEach(function (a) {
      if (items.some(function (x) { return epfSwIs_(x.row, a); })) return;
      epfAppendRecord_(EPF_SW_SHEET_, { 'Connection ID': epfNewId_('LNK'), 'Device Key Hash': epfHash_(key), 'Account Type': a.type, 'Account ID': a.id, 'Account Check': a.check, 'Connected At': new Date(), 'Connected From': me.id, 'Status': 'ACTIVE' });
    });
    return epfSwMove_(token, me, target, session.token, key, 'Connected and opened');
  } catch (error) { return { success: false, message: error.message || 'The account could not be connected.' }; }
}

/* A connected account, straight away. */
function epfSwitchOpen(token, portal, keys, type, id) {
  try {
    const me = epfSwMe_(token, portal), group = epfSwGroup_(me, keys), item = group && group.items.find(function (x) { return x.account.type === type && x.account.id === epfSwText_(id); });
    if (!item || type === me.type) return { success: false, code: 'NOT_CONNECTED', message: 'This account is not connected on this device any more. Connect it once again.' };
    if (me.weak) return { success: false, code: 'CHECK', message: 'You logged in with the first password (the Member ID). Others may know it, so it does not open an office account by itself.', account: epfSwOut_(item.account, false, me) };
    return epfSwMove_(token, me, item.account, '', group.key, 'Opened');
  } catch (error) { return { success: false, message: error.message || 'The account could not be opened.' }; }
}

/* The new session, the end of the old one and a line in the Audit Log. */
function epfSwMove_(token, me, target, made, key, what) {
  const cache = epfCache_(), next = made || Utilities.getUuid(), member = target.type === 'MEMBER';
  const from = me.from.concat(me.type === 'MEMBER' ? [] : [me.id]).filter(function (v, i, all) { return all.indexOf(v) === i; });
  if (member) {
    cache.put('MEMBER_SESSION_' + next, target.id, 21600);
    cache.put('MEMBER_SESSION_FROM_' + next, JSON.stringify(from), 21600);
    epfPuSessionStart_(next); epfRememberMemberSessionRow_(next, target.row);
  } else cache.put('EPF_ADMIN_SESSION_' + next, JSON.stringify({ userId: target.id, from: from }), 21600);
  cache.remove((me.type === 'MEMBER' ? 'MEMBER_SESSION_' : 'EPF_ADMIN_SESSION_') + token);
  epfSwLog_(target.id, member ? target.id : me.type === 'MEMBER' ? me.id : '', what + ' from ' + me.id + ' (' + me.label + ') to ' + target.id + ' (' + target.label + ')', target.id);
  return { success: true, portal: member ? 'MEMBER' : 'ADMIN', token: next, role: member ? '' : target.type === 'AUDIT' ? 'AUDITOR' : 'ADMIN', displayName: target.name || (member ? '' : target.id), key: key };
}
function epfSwLog_(user, memberId, text, record) {
  epfSafeCall_(function () { epfAppendRecord_('Audit Log', { 'Log ID': epfNewId_('LOG'), 'Date & Time': new Date(), 'User ID': user, 'Member ID': memberId, 'Action Performed': text, 'Module': 'Switch account', 'Record ID': record }); }, null);
}

function epfSwitchDisconnect(token, portal, keys, type, id) {
  try {
    const me = epfSwMe_(token, portal), group = epfSwGroup_(me, keys), item = group && group.items.find(function (x) { return x.account.type === type && x.account.id === epfSwText_(id); });
    if (item) {
      // One account alone is no connection.
      epfSwEnd_(group.table, group.items.length <= 2 ? group.items.map(function (x) { return x.row; }) : [item.row], 'Disconnected by ' + me.id);
      epfSwLog_(me.id, me.type === 'MEMBER' ? me.id : '', 'Disconnected ' + item.account.id + ' from ' + me.id, item.account.id);
    }
    return { success: true };
  } catch (error) { return { success: false, message: error.message || 'The account could not be disconnected.' }; }
}

/* A decision on a two-person case taken after a switch is marked in the Audit Log (no rule is changed by it). */
function epfSwDecided_(token, recordId, decision, result) {
  const from = result && result.success ? epfSwFrom_(token) : [];
  if (from.length) epfSwLog_(epfSafeCall_(function () { return JSON.parse(epfCache_().get('EPF_ADMIN_SESSION_' + token)).userId; }, ''), '', 'Decided (' + String(decision || '').toUpperCase() + ') after switching from ' + from.join(', '), String(recordId || ''));
  return result;
}
