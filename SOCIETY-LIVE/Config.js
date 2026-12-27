const APP_CONFIG = {
  APP_NAME: 'EPF Society - Unified Member App',
  SOCIETY_NAME: 'The Employees’ Provident Fund Staff Co-operative Credit Society Limited',
  // Name used in UPI payment requests when no payee name is set: kept as it was, a working QR is never changed.
  SOCIETY_PAYEE_NAME: 'The EPF Employees’ Co-operative Credit Society Limited',
  // Merchant code in the bank's UPI QR (Settings row PAYMENT_UPI_MERCHANT_CODE overrides it).
  SOCIETY_UPI_MERCHANT_CODE: '5021',
  SOCIETY_LOCATION: 'Navanagar, Hubballi – 580025',
  /* Separate Google Sheet containing the imported Tally bridge workbook. */
  // Tally Portal Upload Ready - 2026-12-05 Final.  The leading `1-` is
  // part of the native Google Sheet ID; omitting it causes a 404 bridge error.
  TALLY_BRIDGE_SPREADSHEET_ID: '1-j6D4v9sTdrFMZ5mxPVjft8wtPfd0593sZcrMYAJMeQ',
  /* Version 60 branding: preserve the supplied crystal handshake logo and guide links. */
  APP_ICON_URL: 'https://lh3.googleusercontent.com/d/17owHEZamS6DBqOMW--QUGG8ZCniWJxWI=w192',
  /* Society app icon (browser tab, phone and PC icon), served by GitHub Pages from society/icons. */
  APP_TAB_ICON_URL: 'https://namadevbadiger-221126.github.io/epf-society/society/icons/favicon-48.png',
  APP_INSTALL_PAGE_URL: 'https://namadevbadiger-221126.github.io/epf-society/society/',
  SOCIETY_LOGO_URL: 'https://lh3.googleusercontent.com/d/17owHEZamS6DBqOMW--QUGG8ZCniWJxWI=w192',
  SOCIETY_PORTAL_TITLE_IMAGE_URL: '',
  GUIDE_PDF_URL: 'https://drive.google.com/file/d/1Uvs9tOsuSnTGyNnmQ4f9xai27nys05MU/view?usp=sharing',
  GUIDE_VIDEO_URL: '',
  SHEETS: {
    MEMBERS: 'Members',
    MEMBERSHIP_APPLICATIONS: 'Membership Applications',
    LOANS: 'Loans',
    LOAN_APPLICATIONS: 'Loan Applications',
    LOAN_CONSENTS: 'Loan Consents',
    NOMINEES: 'Nominees',
    SHARE_TRANSACTIONS: 'Share Transactions',
    LOAN_TRANSACTIONS: 'Loan Transactions',
    JOURNAL: 'Journal',
    LOAN_FUND_REGISTER: 'Loan Fund Register',
    RECEIPTS: 'Receipts',
    PAYMENTS: 'Payments',
    DOCUMENTS: 'Documents',
    MEMBER_REQUESTS: 'Member requests',
    USERS: 'Users & Access',
    SOCIETY_SETTINGS: 'Society Settings'
  }
};
