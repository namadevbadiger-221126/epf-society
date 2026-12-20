# Society app icon (phone and PC)

This folder is published by GitHub Pages at
`https://namadevbadiger-221126.github.io/epf-society/society/`.
It gives the **Society app** (the accounts@ Apps Script web app) its own app
icon: the Society emblem on the Society colours (charcoal → plum → copper,
gold rim).

- The Society app's first page has **Get the app · phone / PC**. It opens this
  page with the app's own `/exec` address (`?app=…`); the page keeps it on
  the device. No Society address is written in this repository.
- Android (Chrome) and PC (Chrome / Edge): **Install the app on this device**
  (or the browser's Install / Add to Home screen). The app opens in its own
  window, with a desktop / Start-menu icon on a PC.
- iPhone / iPad (Safari): Share → **Add to Home Screen**.
- Opened from the installed icon the page goes straight to the Society app.

## Icon files (`icons/`)

| File | Use |
|---|---|
| `icon-192.png`, `icon-512.png`, `icon-1024.png` | App icon (rounded tile with gold rim) |
| `icon-maskable-192.png`, `icon-maskable-512.png` | Android adaptive icon (full square, emblem in the safe circle) |
| `apple-touch-icon.png` (180) | iPhone / iPad home screen |
| `favicon.ico`, `favicon-16/32/48.png` | Browser tab (the Society app's tab uses `favicon-48.png`) |
| `epf-society-pc.ico` (16–256) | Windows desktop shortcut icon (right-click a shortcut → Properties → Change Icon) |

After changing any icon, raise the cache name in `sw.js`
(`epf-society-app-v1` → `v2`).
