(function () {
  'use strict';

  const {
    uid,
    normalizeUrl,
    getDomain,
    inferSiteName,
    getExtension,
    classifyFile,
  } = window.WebTrack.data;

  let activeDirHandle = null;
  let extensionConnected = false;
  let extensionMeta = null;

  function supportsDirectoryPicker() {
    return typeof window.showDirectoryPicker === 'function';
  }

  function getFaviconUrl(domain, fetchRemote) {
    if (!fetchRemote || !domain || domain === 'local-folder' || domain === 'unknown') {
      return '';
    }
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
  }

  async function scanDirectory(handle) {
    const entries = [];
    const maxFiles = 250;
    for await (const entry of handle.values()) {
      if (entry.kind !== 'file') continue;
      if (entries.length >= maxFiles) break;
      try {
        const file = await entry.getFile();
        entries.push({
          fileName: file.name,
          ext: getExtension(file.name),
          category: classifyFile(file.name, file.type),
          sizeBytes: file.size || 0,
          downloadedAt: file.lastModified || Date.now(),
          websiteId: null,
          sourceDomain: 'local-folder',
          sourceUrl: '',
          status: 'On Disk',
          source: 'folder',
          folderName: handle.name,
        });
      } catch {
        // Skip unreadable files
      }
    }
    entries.sort((a, b) => b.downloadedAt - a.downloadedAt);
    return entries;
  }

  async function pickAndScanFolder() {
    if (!supportsDirectoryPicker()) {
      throw new Error('UNSUPPORTED_DIRECTORY_PICKER');
    }
    const handle = await window.showDirectoryPicker({ mode: 'read' });
    activeDirHandle = handle;
    const files = await scanDirectory(handle);
    return { folderName: handle.name, files };
  }

  async function rescanActiveFolder() {
    if (!activeDirHandle) {
      return pickAndScanFolder();
    }
    let permission = 'prompt';
    if (typeof activeDirHandle.queryPermission === 'function') {
      permission = await activeDirHandle.queryPermission({ mode: 'read' });
    }
    if (permission !== 'granted' && typeof activeDirHandle.requestPermission === 'function') {
      permission = await activeDirHandle.requestPermission({ mode: 'read' });
    }
    if (permission !== 'granted') {
      throw new Error('PERMISSION_DENIED');
    }
    const files = await scanDirectory(activeDirHandle);
    return { folderName: activeDirHandle.name, files };
  }

  function revokeFolderAccess() {
    activeDirHandle = null;
  }

  function getActiveFolderInfo() {
    return activeDirHandle ? { name: activeDirHandle.name, active: true } : { name: '', active: false };
  }

  function buildFilesFromFileList(fileList, sourceLabel = 'folder') {
    const out = [];
    for (const file of Array.from(fileList || [])) {
      out.push({
        id: uid('dl'),
        fileName: file.name,
        ext: getExtension(file.name),
        category: classifyFile(file.name, file.type),
        sizeBytes: file.size || 0,
        downloadedAt: file.lastModified || Date.now(),
        websiteId: null,
        sourceDomain: sourceLabel === 'folder' ? 'local-folder' : 'manual-drop',
        sourceUrl: '',
        status: 'Logged',
        source: sourceLabel,
      });
    }
    return out;
  }

  // Parse CSV lines safely
  function parseCsvRows(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      const next = text[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && next === '\n') i += 1;
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
    return rows;
  }

  function parseImportedContent(fileName, content) {
    const lower = String(fileName || '').toLowerCase();
    const websites = [];
    const downloads = [];

    // 1. JSON formats (WebTrack backup, Google Takeout BrowserHistory.json, generic history array)
    if (lower.endsWith('.json') || content.trim().startsWith('{') || content.trim().startsWith('[')) {
      const parsed = JSON.parse(content);

      // WebTrack native backup
      if (parsed && (Array.isArray(parsed.websites) || Array.isArray(parsed.downloads))) {
        for (const s of parsed.websites || []) {
          if (!s.url) continue;
          const url = normalizeUrl(s.url);
          const domain = s.domain || getDomain(url);
          websites.push({
            id: s.id || uid('site'),
            name: s.name || inferSiteName(url),
            url,
            domain,
            category: s.category || 'Other',
            visitCount: Number(s.visitCount) || 1,
            lastVisited: Number(s.lastVisited) || Date.now(),
            visitHistory: Array.isArray(s.visitHistory) ? s.visitHistory : [Number(s.lastVisited) || Date.now()],
            notes: s.notes || '',
            source: s.source === 'extension' ? 'extension' : 'import',
          });
        }
        for (const d of parsed.downloads || []) {
          if (!d.fileName) continue;
          downloads.push({
            id: d.id || uid('dl'),
            fileName: d.fileName,
            ext: d.ext || getExtension(d.fileName),
            category: d.category || classifyFile(d.fileName),
            sizeBytes: Number(d.sizeBytes) || 0,
            downloadedAt: Number(d.downloadedAt) || Date.now(),
            websiteId: d.websiteId || null,
            sourceDomain: d.sourceDomain || (d.sourceUrl ? getDomain(d.sourceUrl) : 'imported'),
            sourceUrl: d.sourceUrl || '',
            status: d.status || 'Completed',
            source: d.source === 'extension' ? 'extension' : 'import',
          });
        }
        return { websites, downloads, format: 'WebTrack JSON' };
      }

      // Google Takeout BrowserHistory.json
      const takeoutItems = parsed && (parsed['Browser History'] || parsed.browserHistory);
      if (Array.isArray(takeoutItems)) {
        const grouped = new Map();
        for (const item of takeoutItems.slice(0, 600)) {
          if (!item.url || !/^https?:\/\//i.test(item.url)) continue;
          const domain = getDomain(item.url);
          const ts = item.time_usec ? Math.floor(item.time_usec / 1000) : Date.now();
          const existing = grouped.get(domain);
          if (existing) {
            existing.visitCount += 1;
            if (ts > existing.lastVisited) {
              existing.lastVisited = ts;
              existing.url = item.url;
            }
            if (existing.visitHistory.length < 15) existing.visitHistory.push(ts);
          } else {
            grouped.set(domain, {
              id: uid('site'),
              name: item.title ? String(item.title).split(/\s[-|–—]\s/)[0].slice(0, 48) : inferSiteName(item.url),
              url: item.url,
              domain,
              category: 'Other',
              visitCount: 1,
              lastVisited: ts,
              visitHistory: [ts],
              notes: 'Imported from Google Takeout BrowserHistory.json',
              source: 'import',
            });
          }
        }
        return { websites: Array.from(grouped.values()), downloads: [], format: 'Google Takeout History' };
      }

      // Generic array of history or download items
      if (Array.isArray(parsed)) {
        for (const item of parsed.slice(0, 500)) {
          if (item.fileName || item.filename) {
            const fn = item.fileName || item.filename;
            const srcUrl = item.url || item.sourceUrl || item.referrer || '';
            downloads.push({
              id: uid('dl'),
              fileName: String(fn).split(/[\\/]/).pop(),
              ext: getExtension(fn),
              category: classifyFile(fn, item.mime || ''),
              sizeBytes: Number(item.fileSize || item.sizeBytes || item.totalBytes || 0),
              downloadedAt: Number(item.startTime || item.downloadedAt || Date.parse(item.date || '')) || Date.now(),
              websiteId: null,
              sourceDomain: srcUrl ? getDomain(srcUrl) : 'imported',
              sourceUrl: srcUrl,
              status: item.state === 'in_progress' ? 'In Progress' : 'Completed',
              source: 'import',
            });
          } else if (item.url && /^https?:\/\//i.test(item.url)) {
            websites.push({
              id: uid('site'),
              name: item.title || item.name || inferSiteName(item.url),
              url: item.url,
              domain: getDomain(item.url),
              category: item.category || 'Other',
              visitCount: Number(item.visitCount || 1),
              lastVisited: Number(item.lastVisitTime || item.lastVisited || Date.parse(item.date || '')) || Date.now(),
              visitHistory: [Number(item.lastVisitTime || item.lastVisited) || Date.now()],
              notes: '',
              source: 'import',
            });
          }
        }
        return { websites, downloads, format: 'JSON Array' };
      }
    }

    // 2. HTML Bookmarks (Chrome / Edge / Firefox export)
    if (lower.endsWith('.html') || lower.endsWith('.htm') || /<a\s+[^>]*href=/i.test(content)) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(content, 'text/html');
      const anchors = Array.from(doc.querySelectorAll('a[href]'));
      for (const a of anchors.slice(0, 500)) {
        const href = a.getAttribute('href') || '';
        if (!/^https?:\/\//i.test(href)) continue;
        const addDate = Number(a.getAttribute('add_date')) || 0;
        const ts = addDate > 1000000000 ? addDate * 1000 : Date.now();
        websites.push({
          id: uid('site'),
          name: (a.textContent || '').trim().slice(0, 60) || inferSiteName(href),
          url: href,
          domain: getDomain(href),
          category: 'Reference',
          visitCount: 1,
          lastVisited: ts,
          visitHistory: [ts],
          notes: 'Imported from HTML Bookmarks',
          source: 'import',
        });
      }
      return { websites, downloads, format: 'HTML Bookmarks' };
    }

    // 3. CSV export
    if (lower.endsWith('.csv') || content.includes(',')) {
      const rows = parseCsvRows(content);
      if (rows.length >= 2) {
        const headers = rows[0].map((h) => h.toLowerCase());
        const fileIdx = headers.findIndex((h) => h.includes('file'));
        const urlIdx = headers.findIndex((h) => h.includes('url') || h.includes('link'));
        const nameIdx = headers.findIndex((h) => h.includes('name') || h.includes('title'));
        const dateIdx = headers.findIndex((h) => h.includes('date') || h.includes('time') || h.includes('visited'));
        const sizeIdx = headers.findIndex((h) => h.includes('size') || h.includes('bytes'));
        const catIdx = headers.findIndex((h) => h.includes('category'));

        for (const r of rows.slice(1, 501)) {
          const ts = dateIdx >= 0 && r[dateIdx] ? (Date.parse(r[dateIdx]) || Number(r[dateIdx]) || Date.now()) : Date.now();
          if (fileIdx >= 0 && r[fileIdx]) {
            const srcUrl = urlIdx >= 0 ? r[urlIdx] : '';
            downloads.push({
              id: uid('dl'),
              fileName: r[fileIdx],
              ext: getExtension(r[fileIdx]),
              category: classifyFile(r[fileIdx]),
              sizeBytes: sizeIdx >= 0 ? (Number(r[sizeIdx]) || 0) : 0,
              downloadedAt: ts,
              websiteId: null,
              sourceDomain: srcUrl ? getDomain(srcUrl) : 'imported',
              sourceUrl: srcUrl,
              status: 'Completed',
              source: 'import',
            });
          } else if (urlIdx >= 0 && r[urlIdx] && /^https?:\/\//i.test(normalizeUrl(r[urlIdx]))) {
            const url = normalizeUrl(r[urlIdx]);
            websites.push({
              id: uid('site'),
              name: (nameIdx >= 0 && r[nameIdx]) ? r[nameIdx] : inferSiteName(url),
              url,
              domain: getDomain(url),
              category: (catIdx >= 0 && r[catIdx]) ? r[catIdx] : 'Other',
              visitCount: 1,
              lastVisited: ts,
              visitHistory: [ts],
              notes: 'Imported from CSV',
              source: 'import',
            });
          }
        }
        return { websites, downloads, format: 'CSV' };
      }
    }

    throw new Error('Could not recognize this file format. Try WebTrack JSON, Google Takeout BrowserHistory.json, CSV, or HTML Bookmarks.');
  }

  // Companion Browser Extension postMessage bridge
  function initExtensionBridge(onData) {
    window.addEventListener('message', (event) => {
      if (event.source !== window || !event.data || typeof event.data !== 'object') return;
      const msg = event.data;
      if (msg.source !== 'WEBTRACK_EXTENSION') return;
      if (msg.type === 'PONG') {
        extensionConnected = true;
        extensionMeta = msg.payload || {};
        if (typeof onData === 'function') onData({ type: 'status', meta: extensionMeta });
        requestExtensionSync();
      } else if (msg.type === 'SYNC_DATA' && msg.payload) {
        extensionConnected = true;
        if (typeof onData === 'function') onData({ type: 'sync', payload: msg.payload, reason: msg.reason || 'auto' });
      }
    });

    // Probe immediately and retry once in case content script injects slightly later
    pingExtension();
    setTimeout(pingExtension, 700);
  }

  function pingExtension() {
    window.postMessage({ source: 'WEBTRACK_APP', type: 'PING' }, '*');
  }

  function requestExtensionSync() {
    window.postMessage({ source: 'WEBTRACK_APP', type: 'REQUEST_SYNC' }, '*');
  }

  function getExtensionStatus() {
    return { connected: extensionConnected, meta: extensionMeta };
  }

  window.WebTrack = window.WebTrack || {};
  window.WebTrack.sync = {
    supportsDirectoryPicker,
    getFaviconUrl,
    pickAndScanFolder,
    rescanActiveFolder,
    revokeFolderAccess,
    getActiveFolderInfo,
    buildFilesFromFileList,
    parseImportedContent,
    initExtensionBridge,
    pingExtension,
    requestExtensionSync,
    getExtensionStatus,
  };
})();
