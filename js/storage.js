(function () {
  'use strict';

  const STORAGE_KEY = 'webtrack_store_v1';
  const { createSampleData } = window.WebTrack.data;

  function defaultSettings() {
    return {
      fetchRemoteFavicons: true,
      autoTrackOpenedLinks: true,
      sampleBannerDismissed: false,
      lastFolderName: '',
      lastFolderSyncAt: null,
      lastExtensionSyncAt: null,
      lastImportAt: null,
    };
  }

  function createInitialState() {
    const sample = createSampleData();
    return {
      version: 1,
      websites: sample.websites,
      downloads: sample.downloads,
      settings: defaultSettings(),
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = createInitialState();
        save(fresh);
        return fresh;
      }
      const parsed = JSON.parse(raw);
      return {
        version: 1,
        websites: Array.isArray(parsed.websites) ? parsed.websites : [],
        downloads: Array.isArray(parsed.downloads) ? parsed.downloads : [],
        settings: Object.assign(defaultSettings(), parsed.settings || {}),
      };
    } catch {
      return createInitialState();
    }
  }

  function save(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1,
        websites: state.websites,
        downloads: state.downloads,
        settings: state.settings,
      }));
      return true;
    } catch {
      return false;
    }
  }

  function getUsageBytes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || '';
      return new Blob([raw]).size;
    } catch {
      return 0;
    }
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJson(state) {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'WebTrack',
      version: 1,
      websites: state.websites,
      downloads: state.downloads,
    };
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`webtrack-backup-${stamp}.json`, JSON.stringify(payload, null, 2), 'application/json');
  }

  function csvCell(val) {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportWebsitesCsv(websites, downloads) {
    const header = ['Name', 'Domain', 'URL', 'Category', 'Visits', 'Downloads', 'Last Visited', 'Source', 'Notes'];
    const rows = websites.map((s) => {
      const dlCount = downloads.filter((d) => d.websiteId === s.id || d.sourceDomain === s.domain).length;
      return [
        s.name,
        s.domain,
        s.url,
        s.category,
        s.visitCount,
        dlCount,
        s.lastVisited ? new Date(s.lastVisited).toISOString() : '',
        s.source || 'manual',
        s.notes || '',
      ].map(csvCell).join(',');
    });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`webtrack-websites-${stamp}.csv`, [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
  }

  function exportDownloadsCsv(downloads, websites) {
    const siteMap = new Map(websites.map((w) => [w.id, w]));
    const header = ['File Name', 'Extension', 'Category', 'Size (Bytes)', 'Source Website', 'Source Domain', 'Source URL', 'Downloaded At', 'Status', 'Origin'];
    const rows = downloads.map((d) => {
      const site = siteMap.get(d.websiteId);
      return [
        d.fileName,
        d.ext,
        d.category,
        d.sizeBytes || 0,
        site ? site.name : (d.sourceDomain || 'Local'),
        d.sourceDomain || '',
        d.sourceUrl || '',
        d.downloadedAt ? new Date(d.downloadedAt).toISOString() : '',
        d.status || 'Completed',
        d.source || 'manual',
      ].map(csvCell).join(',');
    });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`webtrack-downloads-${stamp}.csv`, [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
  }

  window.WebTrack = window.WebTrack || {};
  window.WebTrack.storage = {
    STORAGE_KEY,
    defaultSettings,
    load,
    save,
    getUsageBytes,
    exportJson,
    exportWebsitesCsv,
    exportDownloadsCsv,
  };
})();
