# WebTrack — Auto Browser Sync Extension (Manifest V3)

This optional local-only extension automatically connects **WebTrack** to your real browser history and downloads (`chrome.history` and `chrome.downloads`) in real time.

## One-Time Setup (takes ~20 seconds)
1. Open `chrome://extensions` (Chrome/Brave) or `edge://extensions` (Microsoft Edge).
2. Turn ON **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the `extension/` folder inside this project.
   - *If you open `index.html` directly via `file://`, open the extension's **Details** and enable **Allow access to file URLs**.*
5. Refresh WebTrack — your real visited websites and downloads will **automatically replace the sample data** and update live whenever you browse or download a file.

## Toolbar Popup
Click the **WebTrack Bridge** icon in your browser toolbar anytime to view live counts, trigger a manual sync, or jump straight to your WebTrack dashboard.

## Privacy
- Runs strictly on `localhost`, `127.0.0.1`, and `file://` pages.
- Never sends your browsing history or downloads to any external server.
- Permissions used: `history` and `downloads` (read-only).
