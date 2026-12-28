# WebTrack

A modern, responsive, local-first dashboard website that tracks recently visited websites, opened tabs/links, and downloaded files grouped by source website.

## Exact Color Palette
| Token | Hex | Usage |
|---|---|---|
| Cream | `#F4F0EB` | Canvas background, light surfaces, text on dark |
| Dusty Rose | `#D5B0B0` | Accents, badges, active indicators, chart highlights |
| Muted Indigo | `#3B3B5E` | Secondary surfaces, body text, subtle borders |
| Deep Midnight Navy | `#1A1D46` | Sidebar navigation, headings, primary actions |

## Features
- **Dashboard Overview** — KPI stat cards, interactive 7D/30D activity bar chart, clickable file-type donut chart, recent websites, and recent downloads.
- **Websites Tracker** — Recently visited sites with names, favicons (with privacy-safe local monogram fallback), URLs, visit counts, download counts, quick open (records live visit!), category filters, date/origin filters, sorting, and Grid/Table toggle.
- **Download History** — Tracked files with names, extension icons, file types, sizes, timestamps, origin badges, source website chips, filters, sorting, and Grid/Table toggle.
- **By Source Site** — Expandable accordion groups showing every file downloaded from each website.
- **Website Details Drawer** — Slide-over panel showing stats, every file downloaded from that site, editable notes, and recent visit timestamps.
- **Instant Global Search** — Searches websites, URLs, filenames, types, and source domains (press `/` to focus).
- **Import & Sync** — Local Downloads folder scanning (File System Access API), drag-and-drop file metadata logger, Google Takeout `BrowserHistory.json` / CSV / HTML Bookmarks / WebTrack JSON importer, and optional **Companion Extension**.
- **Privacy & Permissions Center** — Clear live status of storage, folder access, and extension connection, remote favicon toggle (zero network calls when off), exports (JSON/CSV), and safe data wipe controls.

## Project Structure
```text
├── index.html          # Main WebTrack app shell (works via file:// or http://)
├── styles.css          # Exact palette design system & responsive breakpoints
├── js/
│   ├── data.js         # Palette tokens, classifiers, formatters, sample data
│   ├── storage.js      # localStorage persistence + JSON/CSV exporters
│   ├── browser-sync.js # Folder sync, multi-format importers, extension bridge
│   ├── charts.js       # Interactive SVG activity bar & file-type donut charts
│   └── app.js          # State, views, filters, drawer, modals & events
└── extension/          # Optional Manifest V3 companion extension for live chrome.history & chrome.downloads
```

## How to Run
- **Option 1 (Instant):** Double-click `index.html` to open directly in any modern browser.
- **Option 2 (Local Server):** Run `python -m http.server 8080` or `npx serve .` in this folder and visit `http://localhost:8080`.
- **Optional Live Browser Sync:** See `extension/README.md` to load the companion extension in Chrome/Edge/Brave for real `chrome.history` and `chrome.downloads` access.

## Privacy Note
Standard web pages are blocked by browsers from silently reading your browsing history or download history. WebTrack is 100% honest about this:
- Initial preview entries are clearly tagged as **Sample Data** with a banner and one-click removal.
- All user data stays locally inside your browser (`localStorage`). There is no backend server or tracking.
