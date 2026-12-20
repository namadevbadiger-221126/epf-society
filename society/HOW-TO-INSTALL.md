# Society app icon (phone and PC)

This folder is published by GitHub Pages at
`https://namadevbadiger-221126.github.io/epf-society/society/`.
It gives the **Society app** (the accounts@ Apps Script web app) its own app
icon: the **Society logo exactly as it is** (the same files as the personal
portal's launcher in `/icons`; owner: do not edit the logo or the symbol).

- The Society app's first page has **Get the app · phone / PC**. It opens this
  page with the app's own `/exec` address (`?app=…`); the page keeps it on
  the device. No Society address is written in this repository. Opened
  directly, the page asks for the Society app link (ending in `/exec`) to be
  pasted once instead.
- Android (Chrome) and PC (Chrome / Edge): **Install the app on this device**
  (or the browser's Install / Add to Home screen). The app opens in its own
  window, with a desktop / Start-menu icon on a PC.
- iPhone / iPad (Safari): Share → **Add to Home Screen**.
- Opened from the installed icon the Society app fills the whole screen (no
  address bar or browser bar): it is shown in a frame inside this page, which
  needs `XFrameOptionsMode.ALLOWALL` in `doGet` (set). Members who added the
  icon earlier should remove it and add it again once.

## Icon files (`icons/`)

| File | Use |
|---|---|
| `icon-192.png`, `icon-512.png`, `icon-maskable-192/512.png`, `apple-touch-icon.png`, `favicon-32/48.png` | Copies of `/icons` (the logo, unchanged) |
| `favicon.ico`, `epf-society-pc.ico` (16–256) | The same logo packed as .ico (browser tab; Windows desktop shortcut: right-click → Properties → Change Icon) |

After changing any icon, raise the cache name in `sw.js`
(`epf-society-app-v3` → `v4`).
