'use strict';

function safeDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return 'unknown';
  }
}

function inferName(url, title) {
  if (title && title.trim()) {
    return title.split(/\s[-|–—]\s/)[0].trim().slice(0, 56);
  }
  const dom = safeDomain(url);
  const root = dom.split('.')[0] || 'Site';
  return root.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function getExt(fileName) {
  const dot = String(fileName || '').lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return 'file';
  return fileName.slice(dot + 1).toLowerCase().slice(0, 8);
}

function classifyCategory(url, title) {
  const hay = `${url || ''} ${title || ''}`.toLowerCase();
  if (/(github|gitlab|stackoverflow|npmjs|vercel|netlify|mdn|developer\.|docs\.|localhost|codepen)/.test(hay)) return 'Development';
  if (/(figma|dribbble|behance|canva|fonts\.google|coolors|colorhunt|adobe)/.test(hay)) return 'Design';
  if (/(arxiv|scholar\.google|research|wikipedia|medium\.com|substack)/.test(hay)) return 'Research';
  if (/(notion|linear|trello|asana|slack|mail\.google|calendar|docs\.google|drive\.google)/.test(hay)) return 'Productivity';
  if (/(youtube|spotify|unsplash|pexels|netflix|twitch|vimeo)/.test(hay)) return 'Media';
  if (/(mozilla\.org|w3schools|devdocs)/.test(hay)) return 'Reference';
  return 'Other';
}

function formatDownloadItem(d) {
  const rawPath = d.filename || '';
  const fileName = rawPath ? rawPath.split(/[\\/]/).pop() : '';
  const sourceUrl = d.referrer || d.finalUrl || d.url || '';
  const urlFallbackName = sourceUrl ? decodeURIComponent((sourceUrl.split('?')[0].split('/').pop() || 'download')).slice(0, 80) : 'download';
  const finalName = fileName || urlFallbackName;
  return {
    id: `ext_dl_${d.id}`,
    fileName: finalName,
    ext: getExt(finalName),
    sizeBytes: d.fileSize > 0 ? d.fileSize : (d.totalBytes > 0 ? d.totalBytes : 0),
    downloadedAt: Date.parse(d.startTime) || Date.now(),
    sourceDomain: sourceUrl && /^https?:\/\//i.test(sourceUrl) ? safeDomain(sourceUrl) : 'local-folder',
    sourceUrl: /^https?:\/\//i.test(sourceUrl) ? sourceUrl : '',
    status: d.state === 'complete' ? 'Completed' : (d.state === 'in_progress' ? 'In Progress' : 'Interrupted'),
    source: 'extension',
  };
}

async function collectBrowserData(daysBack = 30, maxResults = 300) {
  const startTime = Date.now() - daysBack * 24 * 60 * 60 * 1000;

  const historyItems = await chrome.history.search({
    text: '',
    startTime,
    maxResults,
  });

  const siteMap = new Map();
  for (const item of historyItems) {
    if (!item.url || !/^https?:\/\//i.test(item.url)) continue;
    const domain = safeDomain(item.url);
    if (domain === '127.0.0.1' || domain === 'localhost') continue;
    const ts = item.lastVisitTime || Date.now();
    const existing = siteMap.get(domain);
    if (existing) {
      existing.visitCount += item.visitCount || 1;
      if (ts > existing.lastVisited) {
        existing.lastVisited = ts;
        existing.url = item.url;
        existing.name = inferName(item.url, item.title);
      }
      if (existing.visitHistory.length < 30 && !existing.visitHistory.includes(ts)) {
        existing.visitHistory.push(ts);
      }
    } else {
      siteMap.set(domain, {
        name: inferName(item.url, item.title),
        url: item.url,
        domain,
        category: classifyCategory(item.url, item.title),
        visitCount: item.visitCount || 1,
        lastVisited: ts,
        visitHistory: [ts],
        notes: '',
        source: 'extension',
      });
    }
  }

  const downloadItems = await chrome.downloads.search({
    limit: maxResults,
    orderBy: ['-startTime'],
  });

  const downloads = downloadItems
    .filter((d) => d && (d.filename || d.url))
    .map(formatDownloadItem);

  return {
    websites: Array.from(siteMap.values()).sort((a, b) => b.lastVisited - a.lastVisited),
    downloads,
    syncedAt: Date.now(),
  };
}

// Broadcast live updates to all open WebTrack tabs
let broadcastTimer = null;
function scheduleLiveBroadcast() {
  if (broadcastTimer) clearTimeout(broadcastTimer);
  broadcastTimer = setTimeout(async () => {
    try {
      const payload = await collectBrowserData(30, 300);
      const tabs = await chrome.tabs.query({
        url: ['http://127.0.0.1/*', 'http://localhost/*', 'file:///*'],
      });
      for (const tab of tabs) {
        if (!tab.id) continue;
        chrome.tabs.sendMessage(tab.id, { type: 'WEBTRACK_LIVE_PUSH', payload }).catch(() => {});
      }
    } catch {
      // Ignore if no matching tabs or permission issue
    }
  }, 600);
}

// Real-time listeners for automatic updates as you browse & download
if (chrome.history && chrome.history.onVisited) {
  chrome.history.onVisited.addListener((historyItem) => {
    if (!historyItem.url || !/^https?:\/\//i.test(historyItem.url)) return;
    const dom = safeDomain(historyItem.url);
    if (dom === '127.0.0.1' || dom === 'localhost') return;
    scheduleLiveBroadcast();
  });
}

if (chrome.downloads && chrome.downloads.onCreated) {
  chrome.downloads.onCreated.addListener(() => scheduleLiveBroadcast());
}

if (chrome.downloads && chrome.downloads.onChanged) {
  chrome.downloads.onChanged.addListener((delta) => {
    if (delta.state || delta.filename) scheduleLiveBroadcast();
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === 'WEBTRACK_FETCH') {
    collectBrowserData(30, 300)
      .then((payload) => sendResponse({ ok: true, payload }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'WEBTRACK_PING') {
    sendResponse({ ok: true, version: '1.1.0', autoSync: true });
    return false;
  }

  if (message.type === 'WEBTRACK_STATS') {
    collectBrowserData(30, 300)
      .then((payload) => sendResponse({
        ok: true,
        websitesCount: payload.websites.length,
        downloadsCount: payload.downloads.length,
        syncedAt: payload.syncedAt,
      }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'WEBTRACK_BROADCAST_NOW') {
    scheduleLiveBroadcast();
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
