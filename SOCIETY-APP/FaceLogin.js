/*
 * Face login of the Unified Vishwas Portal (owner, 27-12-2026: "with face scanner option").
 *
 * The phone's own face or fingerprint check opens a key kept inside the phone (a passkey); the phone signs a number the
 * server has just given, and the server checks the signature. No picture of a face is taken, sent or kept here.
 * Apps Script pages may not use passkeys themselves, so the page of the app icon (vishwas/index.html, GitHub Pages) asks
 * the phone and hands the answer to the app inside it.
 *
 * What is signed is SHA-256(number + '|' + address of the Apps Script app the icon opened). The address is put in by the
 * icon's page and kept with the key, so another web app opened in that page gets an answer that is of no use here.
 *
 * Turning it on needs a member sign-in; with the first password (Member ID), which others may know, a code from the
 * registered email as well. It ends when the email changes, the membership closes or the member turns it off. The session
 * it opens is an ordinary member session. Members only. Same file in both apps.
 */
const EPF_FACE_SHEET_ = 'Face Logins';
const EPF_FACE_HEADERS_ = ['Face Login ID', 'Member ID', 'Key ID', 'Key X', 'Key Y', 'App Address', 'Account Check', 'Device', 'Turned On At', 'Last Used At', 'Counter', 'Status', 'Ended At', 'Ended Reason'];
const EPF_FACE_HOST_ = 'namadevbadiger-221126.github.io';   // the pages of the app icons

/* ---------- small helpers ---------- */
function epfFaceBytes_(text) { return Utilities.base64DecodeWebSafe(String(text || '')).map(function (b) { return b & 255; }); }
function epfFaceText_(bytes) { return Utilities.base64EncodeWebSafe(bytes.map(function (b) { return b > 127 ? b - 256 : b; })).replace(/=+$/, ''); }
function epfFaceSha_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes.map(function (b) { return b > 127 ? b - 256 : b; })).map(function (b) { return b & 255; });
}
function epfFaceChars_(text) { return Utilities.newBlob(String(text)).getBytes().map(function (b) { return b & 255; }); }
function epfFaceHex_(bytes) { return bytes.map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function epfFaceInt_(bytes) { return BigInt('0x' + (epfFaceHex_(bytes) || '0')); }

/* ---------- signature check, ECDSA P-256 with SHA-256 (Apps Script has none) ---------- */
function epfFaceCurve_() {
  return {
    p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'), n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    b: BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
    g: [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')]
  };
}
function epfFaceMod_(a, m) { const r = a % m; return r < 0 ? r + m : r; }
function epfFaceInverse_(a, m) {
  let r0 = m, r1 = epfFaceMod_(a, m), s0 = BigInt(0), s1 = BigInt(1);
  while (r1 > 0) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
  return epfFaceMod_(s0, m);
}
/* k1·P1 + k2·P2 in Jacobian coordinates; the point as [x, y], or null at infinity. */
function epfFaceMulAdd_(terms) {
  const p = epfFaceCurve_().p, m = function (v) { return epfFaceMod_(v, p); }, B = BigInt;
  const twice = function (P) {
    if (!P || P[1] === B(0)) return null;
    const x = P[0], y = P[1], z = P[2], zz = m(z * z), a = m(B(3) * (x - zz) * (x + zz)), yy = m(y * y), s = m(B(4) * x * yy), x3 = m(a * a - B(2) * s);
    return [x3, m(a * (s - x3) - B(8) * yy * yy), m(B(2) * y * z)];
  };
  const add = function (P, Q) {
    if (!P) return Q; if (!Q) return P;
    const z1 = m(P[2] * P[2]), z2 = m(Q[2] * Q[2]), u1 = m(P[0] * z2), u2 = m(Q[0] * z1), s1 = m(P[1] * z2 * Q[2]), s2 = m(Q[1] * z1 * P[2]);
    if (u1 === u2) return s1 === s2 ? twice(P) : null;
    const h = m(u2 - u1), r = m(s2 - s1), hh = m(h * h), hhh = m(h * hh), v = m(u1 * hh), x3 = m(r * r - hhh - B(2) * v);
    return [x3, m(r * (v - x3) - s1 * hhh), m(h * P[2] * Q[2])];
  };
  let R = null;
  const parts = terms.map(function (t) { return { bits: t[0].toString(2), at: [t[1][0], t[1][1], B(1)] }; }), len = Math.max.apply(null, parts.map(function (t) { return t.bits.length; }));
  for (let i = len; i > 0; i--) { R = twice(R); parts.forEach(function (t) { if (t.bits[t.bits.length - i] === '1') R = add(R, t.at); }); }
  if (!R || R[2] === B(0)) return null;
  const zi = epfFaceInverse_(R[2], p), zi2 = m(zi * zi);
  return [m(R[0] * zi2), m(R[1] * zi2 * zi)];
}
function epfFaceOnCurve_(x, y) {
  const c = epfFaceCurve_(), zero = BigInt(0);
  return x >= zero && y >= zero && x < c.p && y < c.p && epfFaceMod_(y * y - (x * x * x - BigInt(3) * x + c.b), c.p) === zero;
}
/* sig: DER, as the phone gives it. */
function epfFaceSigned_(message, sig, x, y) {
  const c = epfFaceCurve_(), zero = BigInt(0);
  if (sig[0] !== 0x30 || sig[1] !== sig.length - 2 || sig[2] !== 2) return false;
  const rl = sig[3], sl = sig[5 + rl];
  if (sig[4 + rl] !== 2 || 6 + rl + sl !== sig.length) return false;
  const r = epfFaceInt_(sig.slice(4, 4 + rl)), s = epfFaceInt_(sig.slice(6 + rl));
  if (r <= zero || s <= zero || r >= c.n || s >= c.n || !epfFaceOnCurve_(x, y)) return false;
  const w = epfFaceInverse_(s, c.n), z = epfFaceInt_(epfFaceSha_(message)), P = epfFaceMulAdd_([[epfFaceMod_(z * w, c.n), c.g], [epfFaceMod_(r * w, c.n), [x, y]]]);
  return !!P && epfFaceMod_(P[0], c.n) === r;
}

/* ---------- what the phone answered ---------- */
function epfFaceNewNumber_(purpose) {
  const number = epfHash_(Utilities.getUuid() + Utilities.getUuid());
  epfCache_().put('EPF_FACE_' + number, purpose, 600);
  return number;
}
/* Checks everything both answers have in common; gives back the phone's own data. Each number counts once. */
function epfFaceAnswer_(answer, type, purpose, app) {
  answer = answer || {};
  const number = String(answer.number || ''), cache = epfCache_(), given = /^[0-9a-f]{64}$/.test(number) ? cache.get('EPF_FACE_' + number) : null;
  if (given) cache.remove('EPF_FACE_' + number);
  if (!given || given !== purpose) throw new Error('This took too long. Please try once more.');
  const clientBytes = epfFaceBytes_(answer.client), client = JSON.parse(Utilities.newBlob(clientBytes.map(function (b) { return b > 127 ? b - 256 : b; })).getDataAsString('UTF-8'));
  if (client.type !== type || client.origin !== 'https://' + EPF_FACE_HOST_ || client.crossOrigin === true) throw new Error('The answer did not come from the app icon.');
  if (String(client.challenge || '').replace(/=+$/, '') !== epfFaceText_(epfFaceSha_(epfFaceChars_(number + '|' + app)))) throw new Error('The answer belongs to another app.');
  const data = epfFaceBytes_(answer.data);
  if (data.length < 37 || epfFaceHex_(data.slice(0, 32)) !== epfHash_(EPF_FACE_HOST_)) throw new Error('The answer did not come from the app icon.');
  if ((data[32] & 5) !== 5) throw new Error('The phone did not check your face or finger. Turn on its screen lock first.');
  return { clientBytes: clientBytes, data: data, counter: data[33] * 16777216 + data[34] * 65536 + data[35] * 256 + data[36] };
}
function epfFaceApp_(app) {
  const m = String(app || '').match(/^[A-Za-z0-9_-]{20,200}$/);
  if (!m) throw new Error('Open the app from its icon.');
  return m[0];
}
function epfFaceTable_() {
  if (!epfFindSheet_(EPF_FACE_SHEET_)) {
    const sheet = epfGetSpreadsheet_().insertSheet(EPF_FACE_SHEET_);
    sheet.getRange(1, 1, 1, EPF_FACE_HEADERS_.length).setValues([EPF_FACE_HEADERS_]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return epfEnsureColumns_(EPF_FACE_SHEET_, EPF_FACE_HEADERS_);
}
function epfFaceCell_(row, name) { return epfSwText_(epfReadCell_(row, name)); }
/* Key texts are kept with an apostrophe-safe letter in front, so that no sheet turns them into a number or formula. */
function epfFaceKeep_(text) { return 'k:' + text; }
function epfFaceActive_(table, memberId) { return table.records.filter(function (r) { return epfFaceCell_(r, 'Status') === 'ACTIVE' && (!memberId || epfFaceCell_(r, 'Member ID') === memberId); }); }
function epfFaceEnd_(table, rows, why) { rows.forEach(function (r) { epfSetRecordFields_(table, r, { 'Status': 'ENDED', 'Ended At': new Date(), 'Ended Reason': why }); }); }
function epfFaceLog_(memberId, what) {
  epfSafeCall_(function () { epfAppendRecord_('Audit Log', { 'Log ID': epfNewId_('LOG'), 'Date & Time': new Date(), 'User ID': memberId, 'Member ID': memberId, 'Action Performed': what, 'Module': 'Member login', 'Record ID': memberId }); }, null);
}

/* ---------- called by the page ---------- */
function epfFaceNumber() { return { success: true, number: epfFaceNewNumber_('LOGIN') }; }

/* The member's own settings: on which devices it is on. */
function epfFaceState(token) {
  try {
    const me = epfSwMe_(token, 'MEMBER');
    const rows = epfFindSheet_(EPF_FACE_SHEET_) ? epfFaceActive_(epfFaceTable_(), me.id).filter(function (r) { return epfFaceCell_(r, 'Account Check') === me.check; }) : [];
    return epfClientSafe_({ success: true, needCode: me.weak, mail: me.mail ? epfSwMask_(me.mail) : '', devices: rows.map(function (r) { return { id: epfFaceCell_(r, 'Face Login ID'), device: epfFaceCell_(r, 'Device'), since: epfReadCell_(r, 'Turned On At'), used: epfReadCell_(r, 'Last Used At') }; }) });
  } catch (error) { return { success: false, message: error && error.message || 'The settings could not be read.' }; }
}

function epfFaceCode(token) {
  try {
    const me = epfSwMe_(token, 'MEMBER');
    if (!me.mail) throw new Error('No email is registered for you, so no code can be sent. Add your email under My profile, or make a password of your own first.');
    return generateMemberEmailOTP(me.id);
  } catch (error) { return { success: false, message: error && error.message || 'The code could not be sent.' }; }
}

/* First step of turning it on: a number for the phone. code: only after a sign-in with the first password. */
function epfFaceStart(token, code) {
  try {
    const me = epfSwMe_(token, 'MEMBER');
    if (me.weak) {
      const ok = code ? verifyMemberEmailOTP(me.id, String(code)) : null;
      if (!ok) return { success: false, needCode: true, message: 'You logged in with the first password. Others may know it, so a code from your email is needed.' };
      if (!ok.success) return Object.assign({ needCode: true }, ok);
    }
    return { success: true, number: epfFaceNewNumber_('MAKE|' + epfHash_(token) + '|' + me.id), user: epfHash_('face|' + me.id), name: me.name || me.id, id: me.id };
  } catch (error) { return { success: false, message: error && error.message || 'Face login could not be turned on.' }; }
}

function epfFaceSave(token, answer) {
  try {
    const me = epfSwMe_(token, 'MEMBER'), app = epfFaceApp_(answer && answer.app);
    const got = epfFaceAnswer_(answer, 'webauthn.create', 'MAKE|' + epfHash_(token) + '|' + me.id, app), d = got.data;
    // rpIdHash 32, flags 1, counter 4, model 16, length of the key ID 2, key ID, then the key: a5 01 02 03 26 20 01 21 58 20 x 22 58 20 y
    const len = d[53] * 256 + d[54], key = d.slice(55 + len);
    if (!(d[32] & 64) || !len || len > 1023 || key.length < 77 || epfFaceHex_(key.slice(0, 10)) !== 'a5010203262001215820' || epfFaceHex_(key.slice(42, 45)) !== '225820') throw new Error('This phone makes a kind of key the app cannot use. Log in with your number as before.');
    const x = key.slice(10, 42), y = key.slice(45, 77), id = epfFaceText_(d.slice(55, 55 + len));
    if (!epfFaceOnCurve_(epfFaceInt_(x), epfFaceInt_(y))) throw new Error('The key of this phone is not complete. Please try once more.');
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(8000)) throw new Error('The Society server is busy. Please try once more.');
    try {
      const table = epfFaceTable_();
      if (table.records.some(function (r) { return epfFaceCell_(r, 'Key ID') === epfFaceKeep_(id); })) throw new Error('Face login is already on with this key.');
      const mine = epfFaceActive_(table, me.id);
      if (mine.length >= 5) epfFaceEnd_(table, mine.slice(0, mine.length - 4), 'More than five devices: the oldest one ended.');
      epfAppendRecord_(EPF_FACE_SHEET_, { 'Face Login ID': epfNewId_('FACE'), 'Member ID': me.id, 'Key ID': epfFaceKeep_(id), 'Key X': epfFaceKeep_(epfFaceText_(x)), 'Key Y': epfFaceKeep_(epfFaceText_(y)), 'App Address': epfFaceKeep_(app), 'Account Check': me.check,
        'Device': String(answer.device || 'Phone').replace(/[^A-Za-z0-9 ,.()-]/g, '').slice(0, 40) || 'Phone', 'Turned On At': new Date(), 'Counter': got.counter, 'Status': 'ACTIVE' });
    } finally { lock.releaseLock(); }
    epfFaceLog_(me.id, 'Turned on face login');
    return { success: true, message: 'Face login is on for this phone.' };
  } catch (error) { return { success: false, message: error && error.message || 'Face login could not be turned on.' }; }
}

/* id: one device, or empty for all. */
function epfFaceOff(token, id) {
  try {
    const me = epfSwMe_(token, 'MEMBER'), table = epfFaceTable_();
    const rows = epfFaceActive_(table, me.id).filter(function (r) { return !id || epfFaceCell_(r, 'Face Login ID') === String(id); });
    epfFaceEnd_(table, rows, 'Turned off by the member.');
    if (rows.length) epfFaceLog_(me.id, 'Turned off face login');
    return { success: true };
  } catch (error) { return { success: false, message: error && error.message || 'Face login could not be turned off.' }; }
}

function epfFaceLogin(answer) {
  try {
    const app = epfFaceApp_(answer && answer.app), key = epfFaceKeep_(epfFaceText_(epfFaceBytes_(answer.key)));
    const got = epfFaceAnswer_(answer, 'webauthn.get', 'LOGIN', app);
    const gone = { success: false, code: 'GONE', message: 'Face login is not on for this phone any more. Log in with your number, then turn it on again.' };
    if (!epfFindSheet_(EPF_FACE_SHEET_)) return gone;
    const table = epfFaceTable_(), row = epfFaceActive_(table).find(function (r) { return epfFaceCell_(r, 'Key ID') === key; });
    if (!row || epfFaceCell_(row, 'App Address') !== epfFaceKeep_(app)) return gone;
    const x = epfFaceInt_(epfFaceBytes_(epfFaceCell_(row, 'Key X').slice(2))), y = epfFaceInt_(epfFaceBytes_(epfFaceCell_(row, 'Key Y').slice(2)));
    if (!epfFaceSigned_(got.data.concat(epfFaceSha_(got.clientBytes)), epfFaceBytes_(answer.sign), x, y)) throw new Error('Your face was not confirmed by this phone. Please try once more.');
    const old = Number(epfReadCell_(row, 'Counter')) || 0;
    if (old && got.counter <= old) { epfFaceEnd_(table, [row], 'The key was used from a copy.'); return gone; }
    const id = epfFaceCell_(row, 'Member ID'), account = epfSwAccount_('MEMBER', id);
    if (!account || account.check !== epfFaceCell_(row, 'Account Check')) { epfFaceEnd_(table, [row], 'The email of the member was changed, or the membership is closed.'); return gone; }
    epfSetRecordFields_(table, row, { 'Last Used At': new Date(), 'Counter': got.counter });
    const token = Utilities.getUuid();
    epfCache_().put('MEMBER_SESSION_' + token, id, 21600);
    epfPuSessionStart_(token);
    epfRememberMemberSessionRow_(token, account.row);
    epfFaceLog_(id, 'Signed in with face login');
    return { success: true, token: token, memberId: id, displayName: account.name, message: 'Member authenticated successfully.' };
  } catch (error) { return { success: false, message: error && error.message || 'Your face was not confirmed. Please try once more.' }; }
}
