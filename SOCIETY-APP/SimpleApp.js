/*
 * The simple member app (owner, 26-12-2026): a separate page of its own for
 * members, one question at a time, choosing instead of typing. Opened with
 * ?simple=1; the portal itself is not changed by it. Same files in both apps,
 * so members sign in with the same number, code and password.
 *
 * The page (SimpleAppUI.html) uses the portal's own member functions for
 * everything it sends (payments, Smart Loan, details, votes, messages), so
 * every rule stays in one place. Only its home page has a function here.
 */

// Name and icon: 'hejje', 'jothe', 'kaimara' or 'smart' (pictures in
// SimpleAppUI.html). '' = the owner has not chosen yet: a neutral name shows.
const EPF_SIMPLE_NAME_ = '';
const EPF_SIMPLE_TITLES_ = { hejje: 'Hejje · ಹೆಜ್ಜೆ', jothe: 'Jothe · ಜೊತೆ', kaimara: 'Kaimara · ಕೈಮರ', smart: 'Smart Sadasya · ಸ್ಮಾರ್ಟ್ ಸದಸ್ಯ' };

function epfRenderSimpleApp_() {
  const page = HtmlService.createTemplateFromFile('SimpleAppUI');
  page.setupJson = JSON.stringify({
    name: EPF_SIMPLE_NAME_, society: APP_CONFIG.SOCIETY_NAME, logo: String(APP_CONFIG.SOCIETY_LOGO_URL || APP_CONFIG.APP_ICON_URL || ''),
    portal: epfSafeCall_(function () { return ScriptApp.getService().getUrl(); }, '') || ''
  }).replace(/</g, '\\u003c');
  return page.evaluate().setTitle(EPF_SIMPLE_TITLES_[EPF_SIMPLE_NAME_] || 'EPF Society members')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * What the home page shows, in three parts that the page asks for together:
 *   MAIN   loans, applications and shares
 *   GRAPH  shares and loan at the end of each month from 01-04-2026
 *   REST   own details, meetings, the latest payments and messages
 * Read only.
 */
function epfSimpleHome(token, part) {
  try {
    const memberId = epfRequireMember_(token).memberId;
    if (part === 'GRAPH') return epfClientSafe_({ success: true, graph: epfSimpleGraph_(memberId) });
    if (part === 'REST') return epfClientSafe_({ success: true, details: epfGetMemberApprovedDetails(token), meetings: epfGetSocietyMeetings(token, 'MEMBER'), payments: epfSmartPaymentRecent(token), messages: epfMemberEnquiries(token) });
    const hub = epfGetMemberLoanHub(token);
    if (!hub.success) return hub;
    const shares = epfShareBalance_(memberId);
    return epfClientSafe_({ success: true, memberId: memberId, hub: hub, shares: Number(shares.shares) || 0 });
  } catch (error) { return { success: false, message: error && error.message || 'Your home page could not be loaded.' }; }
}

// Month-end balances from the member's ledger entries (Member Portfolio). The
// last point is today's recorded balance; a ledger that does not come to it
// gives no graph, so the page never shows two different figures.
function epfSimpleGraph_(memberId) {
  const book = epfMemberPortfolio_(memberId, '', '', false), now = new Date();
  const at = function (text) { const p = String(text).split('-').map(Number); return new Date(p[2], p[1] - 1, p[0]); };
  const line = function (section, today) {
    const out = [{ month: '', value: Math.round(section.openingForPeriod) }];
    for (let y = 2026, m = 3; y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth()); m === 11 ? (m = 0, y++) : m++) {
      const end = new Date(y, m + 1, 1), until = section.rows.filter(function (r) { return at(r.date) < end; });
      out.push({ month: y + '-' + ('0' + (m + 1)).slice(-2), value: Math.round(until.length ? until[until.length - 1].balance : section.openingForPeriod), added: Math.round(section.rows.reduce(function (sum, r) {
        const d = at(r.date); return sum + (d >= new Date(y, m, 1) && d < end && r.voucherType !== 'Interest' && /availed|disbursed/i.test(r.particulars) ? r.debit : 0); }, 0)) });
    }
    const last = out[out.length - 1];
    if (Math.abs(last.value - today) > Math.max(1, today * 0.01) || !out.some(function (x) { return x.value > 0; })) return null;
    last.value = Math.round(today);
    return out;
  };
  const owed = epfGetMemberLoans_(memberId).reduce(function (sum, loan) { return sum + (Number(epfReadCell_(loan, 'Outstanding Principal')) || 0); }, 0);
  return { shares: line(book.share, (Number(epfShareBalance_(memberId).shares) || 0) * 100), loan: line(book.loan, owed) };
}
