# App icon of the Unified Vishwas Portal

Published by GitHub Pages at `https://namadevbadiger-221126.github.io/epf-society/vishwas/`
(only from the `main` branch). One icon and one name for both accounts.

- **Which app it opens:** the app itself opens this page (Settings → App icon) with its own `/exec` address in `?app=…`. The
  address stays on that device. No address is written here. A link with another address asks before it changes anything.
- **Android, PC (Chrome, Edge):** Put the icon on this device, or the browser's Install app.
- **iPhone, iPad (Safari):** Share → Add to Home Screen.
- **Opened from the icon** the app fills the screen, in a frame inside this page (`?simple=1`).
- **Receipt shared from a UPI app** (Android): goes into the app, as with the other two icons.
- **Face login** (`app.js`): the phone's own face, finger or screen lock check. This page asks the phone; the server
  (`FaceLogin.js`) checks the phone's signature. No picture of a face is taken, sent or kept. It works only from the icon.

| File | What it is |
|---|---|
| `app.js` | Address, full screen, shared receipt, face login |
| `icons/` | The V in its ring, in the gold of the Crystal look |
| `sw.js` | Opens without internet with a message; after a change here raise `epf-vishwas-v1` |

If the address of the GitHub Pages site changes: `LAUNCH` in `SimpleAppUI.html`, `EPF_FACE_HOST_` in `FaceLogin.js` and
`LAUNCHER` in `MemberPayUI.html` must follow, and every member turns face login on again.
