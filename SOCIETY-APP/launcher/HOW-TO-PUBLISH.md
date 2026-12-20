# Society app icon: publishing the launcher

This folder is a small web page that members add to their phone's home screen.
Its icon is the Society logo. Tapping the icon opens the member portal
directly, in the phone's browser, exactly like the portal link itself.

It is not part of the Apps Script project (`.claspignore` keeps clasp from
pushing it). It is hosted on its own, for free, with GitHub Pages, in the
repository `epf-society`.

## How it works

- **Opened from the installed icon:** the portal fills the whole screen
  inside the launcher page (no address bar or browser bar). This needs
  `XFrameOptionsMode.ALLOWALL` in the portal's `doGet` (already set).
- **`?launch=1` in a normal browser tab:** the page goes straight on to the
  live portal.
- **Opened from a plain link:** the page shows the Society logo and how to add
  the icon to the home screen, with a button to open the portal.
- **Offline:** the page stays on the launcher and shows the "add the icon"
  instructions instead of a browser error.

## Update the published launcher

Do this after any change to the files in this folder.

1. Open the `epf-society` repository on https://github.com.
2. Click **Add file > Upload files**.
3. Drag in everything inside this `launcher` folder: `index.html`,
   `manifest.webmanifest`, `sw.js` and the `icons` folder. Files with the same
   names are replaced.
4. Click **Commit changes**. The page updates within a minute or two at
   `https://<your-github-name>.github.io/epf-society/`.

Phones pick up the new files the next time the icon is opened, because the
version name in `sw.js` (`epf-launcher-v3`) changed.

## Publish for the first time (about 10 minutes)

1. Create a free account at https://github.com (use the Society's email if it
   has one, so the account stays with the Society).
2. Click **New** (repository). Name it `epf-society`, choose **Public**, and
   click **Create repository**.
3. Click **uploading an existing file** and upload the files as in step 3
   above. Click **Commit changes**.
4. Open **Settings > Pages**. Under **Branch**, choose `main` and `/ (root)`,
   then **Save**.

## Members: put the icon on the phone

Share the GitHub Pages address, not the script.google.com address.

- **Android (Chrome):** open the link, tap the menu (three dots), then
  **Install app** or **Add to Home screen**.
- **iPhone (Safari):** open the link, tap **Share**, then
  **Add to Home Screen**.

The Society logo appears as the app icon, named "ಸಹಕಾರಿ" (Sahakari).

Members who added the icon before this version should remove it and add it
again once, so the phone stores the new start address (`?launch=1`).

## If something changes

- **New version of the portal deployed:** nothing to do. The launcher always
  opens the live "Renewed" deployment, whose address does not change.
- **A new deployment address:** change `PORTAL_URL` in `index.html`, raise the
  version name in `sw.js` (for example `epf-launcher-v3`), and upload both.
- **New logo:** replace the PNG files in `icons` with the same names and
  sizes, raise the version name in `sw.js`, and upload.
