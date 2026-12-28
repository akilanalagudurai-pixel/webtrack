(function () {
  'use strict';

  const {
    SITE_CATEGORIES,
    FILE_CATEGORIES,
    SOURCE_LABELS,
    uid,
    escapeHtml,
    normalizeUrl,
    getDomain,
    inferSiteName,
    getInitials,
    avatarToneFor,
    getExtension,
    classifyFile,
    fileCategoryLabel,
    formatBytes,
    formatRelativeTime,
    formatDateShort,
    formatDateTime,
    isSafeHref,
    createSampleData,
  } = window.WebTrack.data;

  const storage = window.WebTrack.storage;
  const sync = window.WebTrack.sync;
  const charts = window.WebTrack.charts;

  // =========================================================================
  // Application State
  // =========================================================================
  const state = storage.load();

  const ui = {
    view: 'dashboard',
    search: '',
    chartRange: 7,
    siteViewMode: 'grid',
    dlViewMode: 'table',
    siteFilters: {
      category: 'all',
      dateRange: 'all',
      source: 'all',
      sort: 'recent',
    },
    dlFilters: {
      type: 'all',
      websiteId: 'all',
      dateRange: 'all',
      source: 'all',
      sort: 'newest',
    },
    expandedSiteGroups: new Set(),
    drawerSiteId: null,
  };

  const VIEW_META = {
    dashboard: {
      title: 'Dashboard',
      subtitle: 'Overview of your recent browsing and download activity',
    },
    websites: {
      title: 'Websites',
      subtitle: 'Recently opened and visited websites with names, icons, and URLs',
    },
    downloads: {
      title: 'Downloads',
      subtitle: 'Complete download history with file types, dates, and source websites',
    },
    'by-site': {
      title: 'By Source Site',
      subtitle: 'Every downloaded file grouped under the website it came from',
    },
    sync: {
      title: 'Import & Sync',
      subtitle: 'Connect real browser data with explicit, local-first permissions',
    },
    privacy: {
      title: 'Privacy & Permissions',
      subtitle: 'Manage browser access, local storage, exports, and data controls',
    },
  };

  // DOM refs
  const els = {
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    menuToggleBtn: document.getElementById('menuToggleBtn'),
    sidebarCloseBtn: document.getElementById('sidebarCloseBtn'),
    navWebsiteCount: document.getElementById('navWebsiteCount'),
    navDownloadCount: document.getElementById('navDownloadCount'),
    sidebarSyncDot: document.getElementById('sidebarSyncDot'),
    sidebarSyncTitle: document.getElementById('sidebarSyncTitle'),
    sidebarSyncDesc: document.getElementById('sidebarSyncDesc'),
    sidebarQuickSyncBtn: document.getElementById('sidebarQuickSyncBtn'),
    pageTitle: document.getElementById('pageTitle'),
    pageSubtitle: document.getElementById('pageSubtitle'),
    globalSearchInput: document.getElementById('globalSearchInput'),
    globalSearchClear: document.getElementById('globalSearchClear'),
    quickFolderBtn: document.getElementById('quickFolderBtn'),
    quickAddBtn: document.getElementById('quickAddBtn'),
    sampleBanner: document.getElementById('sampleBanner'),
    bannerSyncBtn: document.getElementById('bannerSyncBtn'),
    bannerClearSampleBtn: document.getElementById('bannerClearSampleBtn'),
    contentArea: document.getElementById('contentArea'),
    drawerOverlay: document.getElementById('drawerOverlay'),
    drawerSiteIdent: document.getElementById('drawerSiteIdent'),
    drawerBody: document.getElementById('drawerBody'),
    drawerCloseBtn: document.getElementById('drawerCloseBtn'),
    modalOverlay: document.getElementById('modalOverlay'),
    modalTitle: document.getElementById('modalTitle'),
    modalBody: document.getElementById('modalBody'),
    modalCloseBtn: document.getElementById('modalCloseBtn'),
    toastStack: document.getElementById('toastStack'),
    hiddenImportInput: document.getElementById('hiddenImportInput'),
    hiddenDropFileInput: document.getElementById('hiddenDropFileInput'),
  };

  // =========================================================================
  // Helpers
  // =========================================================================
  function persist() {
    storage.save(state);
    updateShellIndicators();
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
    els.toastStack.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 3200);
  }

  function findSiteByIdOrDomain(websiteId, domain) {
    if (websiteId) {
      const byId = state.websites.find((w) => w.id === websiteId);
      if (byId) return byId;
    }
    if (domain && domain !== 'local-folder' && domain !== 'manual-drop' && domain !== 'imported') {
      return state.websites.find((w) => w.domain === domain) || null;
    }
    return null;
  }

  function getSiteDownloadStats(site) {
    const files = state.downloads.filter(
      (d) => d.websiteId === site.id || (!d.websiteId && d.sourceDomain === site.domain)
    );
    const totalBytes = files.reduce((acc, f) => acc + (Number(f.sizeBytes) || 0), 0);
    return { files, count: files.length, totalBytes };
  }

  function matchesDateRange(ts, range) {
    if (range === 'all') return true;
    const t = Number(ts) || 0;
    const now = Date.now();
    if (range === 'today') {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      return t >= start.getTime();
    }
    if (range === '7d') return t >= now - 7 * 86400000;
    if (range === '30d') return t >= now - 30 * 86400000;
    return true;
  }

  function renderSiteAvatar(name, domain, sizeClass = '') {
    const tone = avatarToneFor(domain || name);
    const initials = getInitials(name || domain);
    const favicon = sync.getFaviconUrl(domain, state.settings.fetchRemoteFavicons);
    const classes = `site-avatar ${sizeClass} ${favicon ? '' : tone}`.trim();
    if (favicon) {
      return `
        <div class="${classes}" data-fallback-tone="${escapeHtml(tone)}" data-fallback-text="${escapeHtml(initials)}">
          <img src="${escapeHtml(favicon)}" alt="" loading="lazy" referrerpolicy="no-referrer" />
        </div>
      `;
    }
    return `<div class="${classes}">${escapeHtml(initials)}</div>`;
  }

  function bindAvatarFallbacks(root) {
    root.querySelectorAll('.site-avatar img').forEach((img) => {
      img.addEventListener('error', () => {
        const parent = img.parentElement;
        if (!parent) return;
        const tone = parent.getAttribute('data-fallback-tone') || 'mono-navy';
        const text = parent.getAttribute('data-fallback-text') || 'W';
        parent.classList.add(tone);
        parent.textContent = text;
      }, { once: true });
    });
  }

  function hasSampleData() {
    return (
      state.websites.some((w) => w.source === 'sample') ||
      state.downloads.some((d) => d.source === 'sample')
    );
  }

  function updateShellIndicators() {
    els.navWebsiteCount.textContent = state.websites.length;
    els.navDownloadCount.textContent = state.downloads.length;

    const ext = sync.getExtensionStatus();
    const folder = sync.getActiveFolderInfo();
    if (ext.connected) {
      els.sidebarSyncDot.classList.add('connected');
      els.sidebarSyncTitle.textContent = 'Live Auto-Sync Active';
      els.sidebarSyncDesc.textContent = state.settings.lastExtensionSyncAt
        ? `Auto-synced ${formatRelativeTime(state.settings.lastExtensionSyncAt)} from your browser.`
        : 'Real browser history & downloads sync automatically.';
    } else if (folder.active) {
      els.sidebarSyncDot.classList.add('connected');
      els.sidebarSyncTitle.textContent = `Folder: ${folder.name}`;
      els.sidebarSyncDesc.textContent = 'Read-only Downloads folder access granted this session.';
    } else {
      els.sidebarSyncDot.classList.remove('connected');
      els.sidebarSyncTitle.textContent = 'Local Private Mode';
      els.sidebarSyncDesc.textContent = 'Zero server uploads. Connect a folder or extension for live sync.';
    }

    const showSample = hasSampleData() && !state.settings.sampleBannerDismissed;
    els.sampleBanner.hidden = !showSample;

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === ui.view);
    });

    const meta = VIEW_META[ui.view] || VIEW_META.dashboard;
    els.pageTitle.textContent = meta.title;
    els.pageSubtitle.textContent = meta.subtitle;

    els.globalSearchClear.hidden = !ui.search;
    const kbd = document.querySelector('.search-kbd');
    if (kbd) kbd.hidden = Boolean(ui.search);
  }

  // =========================================================================
  // Filtering & Sorting
  // =========================================================================
  function getFilteredWebsites() {
    const q = ui.search.trim().toLowerCase();
    const f = ui.siteFilters;
    const list = state.websites.filter((s) => {
      if (q) {
        const hay = `${s.name} ${s.domain} ${s.url} ${s.category} ${s.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (f.category !== 'all' && s.category !== f.category) return false;
      if (f.source !== 'all' && (s.source || 'manual') !== f.source) return false;
      if (!matchesDateRange(s.lastVisited, f.dateRange)) return false;
      return true;
    });

    list.sort((a, b) => {
      if (f.sort === 'visits') return (b.visitCount || 0) - (a.visitCount || 0);
      if (f.sort === 'downloads') return getSiteDownloadStats(b).count - getSiteDownloadStats(a).count;
      if (f.sort === 'name') return a.name.localeCompare(b.name);
      return (b.lastVisited || 0) - (a.lastVisited || 0);
    });
    return list;
  }

  function getFilteredDownloads() {
    const q = ui.search.trim().toLowerCase();
    const f = ui.dlFilters;
    const list = state.downloads.filter((d) => {
      const site = findSiteByIdOrDomain(d.websiteId, d.sourceDomain);
      if (q) {
        const hay = `${d.fileName} ${d.ext} ${d.category} ${d.sourceDomain || ''} ${site ? site.name : ''} ${d.sourceUrl || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (f.type !== 'all' && d.category !== f.type) return false;
      if (f.source !== 'all' && (d.source || 'manual') !== f.source) return false;
      if (f.websiteId !== 'all') {
        if (f.websiteId === '__local__') {
          if (site) return false;
        } else {
          const matchId = d.websiteId === f.websiteId;
          const matchDomain = site && site.id === f.websiteId;
          if (!matchId && !matchDomain) return false;
        }
      }
      if (!matchesDateRange(d.downloadedAt, f.dateRange)) return false;
      return true;
    });

    list.sort((a, b) => {
      if (f.sort === 'oldest') return (a.downloadedAt || 0) - (b.downloadedAt || 0);
      if (f.sort === 'size') return (b.sizeBytes || 0) - (a.sizeBytes || 0);
      if (f.sort === 'name') return a.fileName.localeCompare(b.fileName);
      return (b.downloadedAt || 0) - (a.downloadedAt || 0);
    });
    return list;
  }

  // =========================================================================
  // Core Data Mutations
  // =========================================================================
  function openAndTrackSite(siteId) {
    const site = state.websites.find((w) => w.id === siteId);
    if (!site) return;
    if (state.settings.autoTrackOpenedLinks) {
      const now = Date.now();
      site.visitCount = (Number(site.visitCount) || 0) + 1;
      site.lastVisited = now;
      site.visitHistory = [now, ...(Array.isArray(site.visitHistory) ? site.visitHistory : [])].slice(0, 40);
      persist();
    }
    if (isSafeHref(site.url)) {
      window.open(normalizeUrl(site.url), '_blank', 'noopener,noreferrer');
      showToast(`Opened ${site.name} · Visit recorded`);
    } else {
      showToast('Invalid URL — please edit this website.');
    }
    render();
    if (ui.drawerSiteId === site.id) openSiteDrawer(site.id);
  }

  function upsertWebsite({ id, name, url, category, notes, source = 'manual' }) {
    const cleanUrl = normalizeUrl(url);
    if (!isSafeHref(cleanUrl)) {
      showToast('Please enter a valid http:// or https:// URL.');
      return null;
    }
    const domain = getDomain(cleanUrl);
    const cleanName = (name || '').trim() || inferSiteName(cleanUrl);
    const now = Date.now();

    if (id) {
      const existing = state.websites.find((w) => w.id === id);
      if (existing) {
        existing.name = cleanName;
        existing.url = cleanUrl;
        existing.domain = domain;
        existing.category = category || 'Other';
        existing.notes = (notes || '').trim();
        persist();
        return existing;
      }
    }

    const byDomain = state.websites.find((w) => w.domain === domain);
    if (byDomain) {
      byDomain.name = cleanName;
      byDomain.url = cleanUrl;
      byDomain.category = category || byDomain.category;
      if (notes) byDomain.notes = notes.trim();
      byDomain.visitCount = (Number(byDomain.visitCount) || 0) + 1;
      byDomain.lastVisited = now;
      byDomain.visitHistory = [now, ...(byDomain.visitHistory || [])].slice(0, 40);
      persist();
      return byDomain;
    }

    const site = {
      id: uid('site'),
      name: cleanName,
      url: cleanUrl,
      domain,
      category: category || 'Other',
      visitCount: 1,
      lastVisited: now,
      visitHistory: [now],
      notes: (notes || '').trim(),
      source,
    };
    state.websites.unshift(site);
    persist();
    return site;
  }

  function addDownloadRecord({ fileName, sizeBytes, websiteId, sourceUrl, downloadedAt, status, source = 'manual' }) {
    const cleanName = String(fileName || '').trim();
    if (!cleanName) return null;
    let resolvedSite = null;
    let domain = 'local-folder';
    let cleanUrl = '';

    if (websiteId && websiteId !== '__local__') {
      resolvedSite = state.websites.find((w) => w.id === websiteId) || null;
      if (resolvedSite) {
        domain = resolvedSite.domain;
        cleanUrl = resolvedSite.url;
      }
    } else if (sourceUrl && sourceUrl.trim()) {
      cleanUrl = normalizeUrl(sourceUrl.trim());
      if (isSafeHref(cleanUrl)) {
        domain = getDomain(cleanUrl);
        resolvedSite = upsertWebsite({
          name: inferSiteName(cleanUrl),
          url: cleanUrl,
          category: 'Other',
          source,
        });
      }
    }

    const record = {
      id: uid('dl'),
      fileName: cleanName,
      ext: getExtension(cleanName),
      category: classifyFile(cleanName),
      sizeBytes: Number(sizeBytes) || 0,
      downloadedAt: Number(downloadedAt) || Date.now(),
      websiteId: resolvedSite ? resolvedSite.id : null,
      sourceDomain: resolvedSite ? resolvedSite.domain : domain,
      sourceUrl: cleanUrl || (resolvedSite ? resolvedSite.url : ''),
      status: status || 'Completed',
      source,
    };
    state.downloads.unshift(record);
    persist();
    return record;
  }

  function mergeSyncedPayload(payload, originLabel = 'import') {
    let addedSites = 0;
    let addedDls = 0;

    const existingDomains = new Map(state.websites.map((w) => [w.domain, w]));
    for (const s of payload.websites || []) {
      const domain = s.domain || getDomain(s.url);
      if (!domain) continue;
      const found = existingDomains.get(domain);
      if (found) {
        found.visitCount = Math.max(Number(found.visitCount) || 1, Number(s.visitCount) || 1);
        if ((Number(s.lastVisited) || 0) > (Number(found.lastVisited) || 0)) {
          found.lastVisited = Number(s.lastVisited);
          found.url = s.url || found.url;
        }
        if (originLabel === 'extension') found.source = 'extension';
      } else {
        const entry = {
          id: s.id || uid('site'),
          name: s.name || inferSiteName(s.url),
          url: normalizeUrl(s.url),
          domain,
          category: s.category || 'Other',
          visitCount: Number(s.visitCount) || 1,
          lastVisited: Number(s.lastVisited) || Date.now(),
          visitHistory: Array.isArray(s.visitHistory) && s.visitHistory.length ? s.visitHistory : [Number(s.lastVisited) || Date.now()],
          notes: s.notes || '',
          source: originLabel,
        };
        state.websites.push(entry);
        existingDomains.set(domain, entry);
        addedSites += 1;
      }
    }

    const existingDlKeys = new Set(
      state.downloads.map((d) => `${d.fileName.toLowerCase()}|${d.sizeBytes || 0}|${d.sourceDomain || ''}`)
    );

    for (const d of payload.downloads || []) {
      const dom = d.sourceDomain || (d.sourceUrl ? getDomain(d.sourceUrl) : 'local-folder');
      const key = `${String(d.fileName).toLowerCase()}|${Number(d.sizeBytes) || 0}|${dom}`;
      if (existingDlKeys.has(key)) continue;

      let matchedSite = existingDomains.get(dom) || null;
      if (!matchedSite && d.sourceUrl && isSafeHref(d.sourceUrl)) {
        matchedSite = {
          id: uid('site'),
          name: inferSiteName(d.sourceUrl),
          url: normalizeUrl(d.sourceUrl),
          domain: dom,
          category: 'Other',
          visitCount: 1,
          lastVisited: Number(d.downloadedAt) || Date.now(),
          visitHistory: [Number(d.downloadedAt) || Date.now()],
          notes: '',
          source: originLabel,
        };
        state.websites.push(matchedSite);
        existingDomains.set(dom, matchedSite);
        addedSites += 1;
      }

      state.downloads.push({
        id: d.id || uid('dl'),
        fileName: d.fileName,
        ext: d.ext || getExtension(d.fileName),
        category: d.category || classifyFile(d.fileName),
        sizeBytes: Number(d.sizeBytes) || 0,
        downloadedAt: Number(d.downloadedAt) || Date.now(),
        websiteId: matchedSite ? matchedSite.id : null,
        sourceDomain: dom,
        sourceUrl: d.sourceUrl || '',
        status: d.status || 'Completed',
        source: originLabel,
      });
      existingDlKeys.add(key);
      addedDls += 1;
    }

    if (originLabel === 'folder') state.settings.lastFolderSyncAt = Date.now();
    if (originLabel === 'extension') state.settings.lastExtensionSyncAt = Date.now();
    if (originLabel === 'import') state.settings.lastImportAt = Date.now();

    persist();
    return { addedSites, addedDls };
  }

  // =========================================================================
  // View Renderers
  // =========================================================================
  function render() {
    updateShellIndicators();
    let html = '';
    if (ui.view === 'dashboard') html = renderDashboardView();
    else if (ui.view === 'websites') html = renderWebsitesView();
    else if (ui.view === 'downloads') html = renderDownloadsView();
    else if (ui.view === 'by-site') html = renderBySiteView();
    else if (ui.view === 'sync') html = renderSyncView();
    else if (ui.view === 'privacy') html = renderPrivacyView();

    els.contentArea.innerHTML = html;
    bindAvatarFallbacks(els.contentArea);
    bindViewEvents();
  }

  function renderDashboardView() {
    const q = ui.search.trim().toLowerCase();
    const websites = q
      ? state.websites.filter((s) => `${s.name} ${s.domain} ${s.url} ${s.category}`.toLowerCase().includes(q))
      : state.websites;
    const downloads = q
      ? state.downloads.filter((d) => {
          const site = findSiteByIdOrDomain(d.websiteId, d.sourceDomain);
          return `${d.fileName} ${d.ext} ${d.category} ${d.sourceDomain || ''} ${site ? site.name : ''}`.toLowerCase().includes(q);
        })
      : state.downloads;

    const totalVisits = websites.reduce((sum, w) => sum + (Number(w.visitCount) || 1), 0);
    const totalBytes = downloads.reduce((sum, d) => sum + (Number(d.sizeBytes) || 0), 0);
    const recentVisits7d = websites.filter((w) => matchesDateRange(w.lastVisited, '7d')).length;
    const recentDls7d = downloads.filter((d) => matchesDateRange(d.downloadedAt, '7d')).length;

    const topRecentSites = [...websites].sort((a, b) => (b.lastVisited || 0) - (a.lastVisited || 0)).slice(0, 6);
    const topRecentDls = [...downloads].sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0)).slice(0, 6);

    return `
      ${q ? `<div class="results-summary"><span>Showing matches for <strong>"${escapeHtml(ui.search)}"</strong> · ${websites.length} website(s), ${downloads.length} download(s)</span><button class="btn-link" data-action="clear-search">Clear search</button></div>` : ''}

      <section class="kpi-grid">
        <article class="kpi-card kpi-featured">
          <div class="kpi-top">
            <span class="kpi-label">Total Website Visits</span>
            <div class="kpi-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
            </div>
          </div>
          <div class="kpi-value">${totalVisits.toLocaleString()}</div>
          <div class="kpi-meta"><span class="trend-pill">${recentVisits7d} active</span><span>sites in last 7 days</span></div>
        </article>

        <article class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Tracked Websites</span>
            <div class="kpi-icon indigo">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/></svg>
            </div>
          </div>
          <div class="kpi-value">${websites.length}</div>
          <div class="kpi-meta"><span class="trend-pill">${new Set(websites.map((w) => w.category)).size}</span><span>categories organized</span></div>
        </article>

        <article class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Files Downloaded</span>
            <div class="kpi-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
            </div>
          </div>
          <div class="kpi-value">${downloads.length}</div>
          <div class="kpi-meta"><span class="trend-pill">${recentDls7d} new</span><span>in the last 7 days</span></div>
        </article>

        <article class="kpi-card">
          <div class="kpi-top">
            <span class="kpi-label">Download Volume</span>
            <div class="kpi-icon indigo">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3"/></svg>
            </div>
          </div>
          <div class="kpi-value">${totalBytes > 0 ? formatBytes(totalBytes) : '0 B'}</div>
          <div class="kpi-meta"><span>Stored metadata stays local</span></div>
        </article>
      </section>

      <section class="dashboard-charts-grid">
        <article class="card">
          <div class="card-header">
            <div class="card-title-group">
              <h2>Activity Overview</h2>
              <p>Visits &amp; downloaded files recorded over time</p>
            </div>
            <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
              <div class="chart-legend">
                <span class="legend-item"><span class="legend-swatch" style="background:var(--navy)"></span>Visits</span>
                <span class="legend-item"><span class="legend-swatch" style="background:var(--rose)"></span>Downloads</span>
              </div>
              <div class="segmented" role="group" aria-label="Chart range">
                <button type="button" class="${ui.chartRange === 7 ? 'active' : ''}" data-chart-range="7">7D</button>
                <button type="button" class="${ui.chartRange === 30 ? 'active' : ''}" data-chart-range="30">30D</button>
              </div>
            </div>
          </div>
          <div class="activity-chart-wrap" id="activityChartWrap">
            ${charts.renderActivityChart(websites, downloads, ui.chartRange)}
          </div>
        </article>

        <article class="card">
          <div class="card-header">
            <div class="card-title-group">
              <h2>File Types</h2>
              <p>Click a category to filter downloads</p>
            </div>
            <button class="btn-link" data-nav="downloads">All Files</button>
          </div>
          ${charts.renderFileTypeDonut(downloads)}
        </article>
      </section>

      <section class="dashboard-lists-grid">
        <article class="card">
          <div class="card-header">
            <div class="card-title-group">
              <h2>Recently Opened Websites</h2>
              <p>Click any site to view visits &amp; linked files</p>
            </div>
            <button class="btn-link" data-nav="websites">View all</button>
          </div>
          ${topRecentSites.length ? `
            <div class="compact-list">
              ${topRecentSites.map((s) => {
                const stats = getSiteDownloadStats(s);
                return `
                  <div class="site-row-item" data-open-drawer="${escapeHtml(s.id)}">
                    ${renderSiteAvatar(s.name, s.domain)}
                    <div class="site-row-main">
                      <div class="site-row-name">${escapeHtml(s.name)}</div>
                      <div class="site-row-url">${escapeHtml(s.domain)} · ${s.visitCount} ${s.visitCount === 1 ? 'visit' : 'visits'}</div>
                    </div>
                    <div class="site-row-meta">
                      <span class="site-row-time">${escapeHtml(formatRelativeTime(s.lastVisited))}</span>
                      ${stats.count ? `<span class="badge badge-rose">${stats.count} ${stats.count === 1 ? 'file' : 'files'}</span>` : `<span class="badge badge-cream">${escapeHtml(s.category)}</span>`}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : renderEmptyMini('No matching websites found.', 'Track New Website', 'open-add-site')}
        </article>

        <article class="card">
          <div class="card-header">
            <div class="card-title-group">
              <h2>Recent Downloads</h2>
              <p>Latest files with type and source website</p>
            </div>
            <button class="btn-link" data-nav="downloads">View all</button>
          </div>
          ${topRecentDls.length ? `
            <div class="table-scroll">
              <table class="data-table" style="min-width:460px;">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>Source</th>
                    <th style="text-align:right;">Date</th>
                  </tr>
                </thead>
                <tbody>
                  ${topRecentDls.map((d) => {
                    const site = findSiteByIdOrDomain(d.websiteId, d.sourceDomain);
                    return `
                      <tr>
                        <td>
                          <div class="table-primary-cell">
                            <div class="file-icon-box type-${escapeHtml(d.category)}">${escapeHtml(d.ext)}</div>
                            <div class="table-primary-text">
                              <strong title="${escapeHtml(d.fileName)}">${escapeHtml(d.fileName)}</strong>
                              <span>${escapeHtml(fileCategoryLabel(d.category))} · ${escapeHtml(formatBytes(d.sizeBytes))}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          ${site
                            ? `<button type="button" class="dl-source-chip" data-open-drawer="${escapeHtml(site.id)}">${renderSiteAvatar(site.name, site.domain, 'sm')}<span>${escapeHtml(site.name)}</span></button>`
                            : `<span class="badge badge-cream">${escapeHtml(SOURCE_LABELS[d.source] || 'Local')}</span>`
                          }
                        </td>
                        <td style="text-align:right;white-space:nowrap;font-size:0.8rem;color:var(--text-muted);">
                          ${escapeHtml(formatRelativeTime(d.downloadedAt))}
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          ` : renderEmptyMini('No matching downloads yet.', 'Log a Download', 'open-add-download')}
        </article>
      </section>
    `;
  }

  function renderWebsitesView() {
    const sites = getFilteredWebsites();
    const f = ui.siteFilters;

    return `
      <div class="chip-row" role="group" aria-label="Filter websites by category">
        <button class="filter-chip ${f.category === 'all' ? 'active' : ''}" data-site-cat="all">All Categories</button>
        ${SITE_CATEGORIES.map((cat) => `
          <button class="filter-chip ${f.category === cat ? 'active' : ''}" data-site-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>
        `).join('')}
      </div>

      <div class="filter-bar">
        <div class="filter-group">
          <select class="select-control" id="siteDateFilter" aria-label="Filter by date range">
            <option value="all" ${f.dateRange === 'all' ? 'selected' : ''}>All Time</option>
            <option value="today" ${f.dateRange === 'today' ? 'selected' : ''}>Visited Today</option>
            <option value="7d" ${f.dateRange === '7d' ? 'selected' : ''}>Last 7 Days</option>
            <option value="30d" ${f.dateRange === '30d' ? 'selected' : ''}>Last 30 Days</option>
          </select>

          <select class="select-control" id="siteSourceFilter" aria-label="Filter by data source">
            <option value="all" ${f.source === 'all' ? 'selected' : ''}>All Sources</option>
            <option value="manual" ${f.source === 'manual' ? 'selected' : ''}>Manual</option>
            <option value="extension" ${f.source === 'extension' ? 'selected' : ''}>Live Extension</option>
            <option value="import" ${f.source === 'import' ? 'selected' : ''}>Imported</option>
            <option value="sample" ${f.source === 'sample' ? 'selected' : ''}>Sample</option>
          </select>

          <select class="select-control" id="siteSortFilter" aria-label="Sort websites">
            <option value="recent" ${f.sort === 'recent' ? 'selected' : ''}>Sort: Recently Visited</option>
            <option value="visits" ${f.sort === 'visits' ? 'selected' : ''}>Sort: Most Visited</option>
            <option value="downloads" ${f.sort === 'downloads' ? 'selected' : ''}>Sort: Most Downloads</option>
            <option value="name" ${f.sort === 'name' ? 'selected' : ''}>Sort: Name A–Z</option>
          </select>
        </div>

        <div style="display:flex;align-items:center;gap:10px;">
          <button class="btn btn-secondary btn-sm" data-action="export-sites">Export CSV</button>
          <div class="view-toggle" role="group" aria-label="Layout mode">
            <button type="button" class="${ui.siteViewMode === 'grid' ? 'active' : ''}" data-site-view="grid" title="Grid cards" aria-label="Grid view">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
            </button>
            <button type="button" class="${ui.siteViewMode === 'table' ? 'active' : ''}" data-site-view="table" title="Table view" aria-label="Table view">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
            </button>
          </div>
        </div>
      </div>

      <div class="results-summary">
        <span>Showing <strong>${sites.length}</strong> of ${state.websites.length} tracked websites</span>
        ${(f.category !== 'all' || f.dateRange !== 'all' || f.source !== 'all' || ui.search) ? `<button class="btn-link" data-action="reset-site-filters">Reset filters</button>` : ''}
      </div>

      ${!sites.length ? `
        <div class="empty-state">
          <div class="empty-icon"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/></svg></div>
          <h3>No websites match these filters</h3>
          <p>Try clearing your search, importing your browser history JSON/CSV, or tracking a website manually.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
            <button class="btn btn-primary btn-sm" data-action="open-add-site">Add Website</button>
            <button class="btn btn-secondary btn-sm" data-nav="sync">Import History</button>
          </div>
        </div>
      ` : ui.siteViewMode === 'grid' ? `
        <div class="sites-grid">
          ${sites.map((s) => {
            const stats = getSiteDownloadStats(s);
            return `
              <article class="site-card" data-open-drawer="${escapeHtml(s.id)}">
                <div class="site-card-top">
                  ${renderSiteAvatar(s.name, s.domain, 'lg')}
                  <div class="site-card-title-wrap">
                    <div class="site-card-title">${escapeHtml(s.name)}</div>
                    <div class="site-card-domain" title="${escapeHtml(s.url)}">${escapeHtml(s.domain)}</div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
                      <span class="badge badge-indigo">${escapeHtml(s.category)}</span>
                      <span class="badge badge-cream">${escapeHtml(SOURCE_LABELS[s.source] || 'Manual')}</span>
                    </div>
                  </div>
                </div>
                <div class="site-card-stats">
                  <div class="mini-stat">
                    <span class="mini-stat-label">Visits</span>
                    <span class="mini-stat-val">${s.visitCount}</span>
                  </div>
                  <div class="mini-stat">
                    <span class="mini-stat-label">Downloaded Files</span>
                    <span class="mini-stat-val">${stats.count}</span>
                  </div>
                </div>
                <div class="site-card-footer">
                  <span class="site-card-time">Opened ${escapeHtml(formatRelativeTime(s.lastVisited))}</span>
                  <div class="site-card-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-visit-site="${escapeHtml(s.id)}" title="Open website and log a visit">
                      Open
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M7 17 17 7M9 7h8v8"/></svg>
                    </button>
                  </div>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="table-card">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Website</th>
                  <th>Category</th>
                  <th>Visits</th>
                  <th>Downloads</th>
                  <th>Last Opened</th>
                  <th>Origin</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${sites.map((s) => {
                  const stats = getSiteDownloadStats(s);
                  return `
                    <tr>
                      <td>
                        <div class="table-primary-cell" style="cursor:pointer;" data-open-drawer="${escapeHtml(s.id)}">
                          ${renderSiteAvatar(s.name, s.domain, 'sm')}
                          <div class="table-primary-text">
                            <strong>${escapeHtml(s.name)}</strong>
                            <span>${escapeHtml(s.url)}</span>
                          </div>
                        </div>
                      </td>
                      <td><span class="badge badge-indigo">${escapeHtml(s.category)}</span></td>
                      <td style="font-weight:600;font-variant-numeric:tabular-nums;">${s.visitCount}</td>
                      <td>${stats.count ? `<span class="badge badge-rose">${stats.count} ${stats.count === 1 ? 'file' : 'files'}</span>` : '—'}</td>
                      <td style="white-space:nowrap;">${escapeHtml(formatRelativeTime(s.lastVisited))}</td>
                      <td><span class="badge badge-cream">${escapeHtml(SOURCE_LABELS[s.source] || 'Manual')}</span></td>
                      <td>
                        <div class="table-actions">
                          <button type="button" class="btn btn-secondary btn-sm" data-visit-site="${escapeHtml(s.id)}">Open</button>
                          <button type="button" class="icon-btn icon-btn-sm" data-open-drawer="${escapeHtml(s.id)}" title="View details">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>
                          </button>
                          <button type="button" class="icon-btn icon-btn-sm" data-delete-site="${escapeHtml(s.id)}" title="Delete website">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;
  }

  function renderDownloadsView() {
    const downloads = getFilteredDownloads();
    const f = ui.dlFilters;
    const totalBytes = downloads.reduce((acc, d) => acc + (Number(d.sizeBytes) || 0), 0);

    return `
      <div class="chip-row" role="group" aria-label="Filter downloads by file type">
        ${FILE_CATEGORIES.map((c) => `
          <button class="filter-chip ${f.type === c.key ? 'active' : ''}" data-dl-type="${escapeHtml(c.key)}">${escapeHtml(c.label)}</button>
        `).join('')}
      </div>

      <div class="filter-bar">
        <div class="filter-group">
          <select class="select-control" id="dlSiteFilter" aria-label="Filter by source website">
            <option value="all" ${f.websiteId === 'all' ? 'selected' : ''}>All Source Websites</option>
            ${state.websites.map((w) => `
              <option value="${escapeHtml(w.id)}" ${f.websiteId === w.id ? 'selected' : ''}>${escapeHtml(w.name)} (${escapeHtml(w.domain)})</option>
            `).join('')}
            <option value="__local__" ${f.websiteId === '__local__' ? 'selected' : ''}>Local Folder / Unassigned</option>
          </select>

          <select class="select-control" id="dlDateFilter" aria-label="Filter by download date">
            <option value="all" ${f.dateRange === 'all' ? 'selected' : ''}>All Time</option>
            <option value="today" ${f.dateRange === 'today' ? 'selected' : ''}>Today</option>
            <option value="7d" ${f.dateRange === '7d' ? 'selected' : ''}>Last 7 Days</option>
            <option value="30d" ${f.dateRange === '30d' ? 'selected' : ''}>Last 30 Days</option>
          </select>

          <select class="select-control" id="dlSourceFilter" aria-label="Filter by tracking origin">
            <option value="all" ${f.source === 'all' ? 'selected' : ''}>All Origins</option>
            <option value="folder" ${f.source === 'folder' ? 'selected' : ''}>Local Folder</option>
            <option value="extension" ${f.source === 'extension' ? 'selected' : ''}>Live Extension</option>
            <option value="import" ${f.source === 'import' ? 'selected' : ''}>Imported</option>
            <option value="manual" ${f.source === 'manual' ? 'selected' : ''}>Manual</option>
            <option value="sample" ${f.source === 'sample' ? 'selected' : ''}>Sample</option>
          </select>

          <select class="select-control" id="dlSortFilter" aria-label="Sort downloads">
            <option value="newest" ${f.sort === 'newest' ? 'selected' : ''}>Sort: Newest First</option>
            <option value="oldest" ${f.sort === 'oldest' ? 'selected' : ''}>Sort: Oldest First</option>
            <option value="size" ${f.sort === 'size' ? 'selected' : ''}>Sort: Largest Size</option>
            <option value="name" ${f.sort === 'name' ? 'selected' : ''}>Sort: File Name A–Z</option>
          </select>
        </div>

        <div style="display:flex;align-items:center;gap:10px;">
          <button class="btn btn-secondary btn-sm" data-action="export-downloads">Export CSV</button>
          <div class="view-toggle" role="group" aria-label="Layout mode">
            <button type="button" class="${ui.dlViewMode === 'grid' ? 'active' : ''}" data-dl-view="grid" title="Grid cards" aria-label="Grid view">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
            </button>
            <button type="button" class="${ui.dlViewMode === 'table' ? 'active' : ''}" data-dl-view="table" title="Table view" aria-label="Table view">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
            </button>
          </div>
        </div>
      </div>

      <div class="results-summary">
        <span>Showing <strong>${downloads.length}</strong> file(s) · Total size <strong>${formatBytes(totalBytes)}</strong></span>
        ${(f.type !== 'all' || f.websiteId !== 'all' || f.dateRange !== 'all' || f.source !== 'all' || ui.search) ? `<button class="btn-link" data-action="reset-dl-filters">Reset filters</button>` : ''}
      </div>

      ${!downloads.length ? `
        <div class="empty-state">
          <div class="empty-icon"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg></div>
          <h3>No downloads match these filters</h3>
          <p>Scan your local Downloads folder with explicit permission, drop files in Import &amp; Sync, or log a download manually.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
            <button class="btn btn-primary btn-sm" data-action="scan-folder">Scan Downloads Folder</button>
            <button class="btn btn-secondary btn-sm" data-action="open-add-download">Log Download</button>
          </div>
        </div>
      ` : ui.dlViewMode === 'grid' ? `
        <div class="downloads-grid">
          ${downloads.map((d) => {
            const site = findSiteByIdOrDomain(d.websiteId, d.sourceDomain);
            return `
              <article class="dl-card">
                <div class="dl-card-head">
                  <div class="file-icon-box type-${escapeHtml(d.category)}">${escapeHtml(d.ext)}</div>
                  <div class="dl-card-info">
                    <div class="dl-card-name" title="${escapeHtml(d.fileName)}">${escapeHtml(d.fileName)}</div>
                    <div class="dl-card-meta">${escapeHtml(fileCategoryLabel(d.category))} · ${escapeHtml(formatBytes(d.sizeBytes))}</div>
                  </div>
                  <button type="button" class="icon-btn icon-btn-sm" data-delete-dl="${escapeHtml(d.id)}" title="Remove record">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
                  </button>
                </div>
                <div>
                  ${site
                    ? `<button type="button" class="dl-source-chip" data-open-drawer="${escapeHtml(site.id)}">${renderSiteAvatar(site.name, site.domain, 'sm')}<span>${escapeHtml(site.name)}</span></button>`
                    : `<span class="badge badge-cream">${escapeHtml(SOURCE_LABELS[d.source] || 'Local Folder')}</span>`
                  }
                </div>
                <div class="dl-card-foot">
                  <span>${escapeHtml(formatDateShort(d.downloadedAt))}</span>
                  <span class="badge badge-rose">${escapeHtml(d.status || 'Completed')}</span>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="table-card">
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>File Name</th>
                  <th>Type</th>
                  <th>Size</th>
                  <th>Source Website</th>
                  <th>Downloaded Date</th>
                  <th>Origin</th>
                  <th style="text-align:right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${downloads.map((d) => {
                  const site = findSiteByIdOrDomain(d.websiteId, d.sourceDomain);
                  return `
                    <tr>
                      <td>
                        <div class="table-primary-cell">
                          <div class="file-icon-box type-${escapeHtml(d.category)}">${escapeHtml(d.ext)}</div>
                          <div class="table-primary-text">
                            <strong title="${escapeHtml(d.fileName)}">${escapeHtml(d.fileName)}</strong>
                            <span>.${escapeHtml(d.ext)} · ${escapeHtml(d.status || 'Completed')}</span>
                          </div>
                        </div>
                      </td>
                      <td><span class="badge badge-indigo">${escapeHtml(fileCategoryLabel(d.category))}</span></td>
                      <td style="font-variant-numeric:tabular-nums;white-space:nowrap;">${escapeHtml(formatBytes(d.sizeBytes))}</td>
                      <td>
                        ${site
                          ? `<button type="button" class="dl-source-chip" data-open-drawer="${escapeHtml(site.id)}">${renderSiteAvatar(site.name, site.domain, 'sm')}<span>${escapeHtml(site.name)}</span></button>`
                          : `<span class="badge badge-cream">${escapeHtml(d.sourceDomain === 'local-folder' ? 'Local Folder' : (d.sourceDomain || 'Unassigned'))}</span>`
                        }
                      </td>
                      <td style="white-space:nowrap;">${escapeHtml(formatDateTime(d.downloadedAt))}</td>
                      <td><span class="badge badge-rose">${escapeHtml(SOURCE_LABELS[d.source] || 'Manual')}</span></td>
                      <td>
                        <div class="table-actions">
                          ${site ? `<button type="button" class="icon-btn icon-btn-sm" data-visit-site="${escapeHtml(site.id)}" title="Open source website"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 17 17 7M9 7h8v8"/></svg></button>` : ''}
                          <button type="button" class="icon-btn icon-btn-sm" data-delete-dl="${escapeHtml(d.id)}" title="Remove record">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `}
    `;
  }

  function renderBySiteView() {
    const q = ui.search.trim().toLowerCase();
    const groups = [];

    for (const site of state.websites) {
      const files = state.downloads.filter(
        (d) => d.websiteId === site.id || (!d.websiteId && d.sourceDomain === site.domain)
      );
      if (q) {
        const siteMatch = `${site.name} ${site.domain} ${site.url}`.toLowerCase().includes(q);
        const fileMatch = files.some((f) => f.fileName.toLowerCase().includes(q));
        if (!siteMatch && !fileMatch) continue;
      }
      const totalBytes = files.reduce((acc, f) => acc + (Number(f.sizeBytes) || 0), 0);
      groups.push({ key: site.id, site, files, totalBytes });
    }

    const unassigned = state.downloads.filter((d) => !findSiteByIdOrDomain(d.websiteId, d.sourceDomain));
    const filteredUnassigned = q
      ? unassigned.filter((f) => `${f.fileName} ${f.sourceDomain || ''}`.toLowerCase().includes(q))
      : unassigned;
    if (filteredUnassigned.length) {
      groups.push({
        key: '__local__',
        site: null,
        files: filteredUnassigned,
        totalBytes: filteredUnassigned.reduce((acc, f) => acc + (Number(f.sizeBytes) || 0), 0),
      });
    }

    groups.sort((a, b) => b.files.length - a.files.length);

    if (ui.expandedSiteGroups.size === 0 && groups.length > 0) {
      ui.expandedSiteGroups.add(groups[0].key);
      if (groups[1]) ui.expandedSiteGroups.add(groups[1].key);
    }

    if (!groups.length) {
      return `
        <div class="empty-state">
          <div class="empty-icon"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg></div>
          <h3>No grouped sites yet</h3>
          <p>Add websites or download records to see every file neatly organized under its source website.</p>
          <button class="btn btn-primary btn-sm" data-action="open-add-download">Log Download</button>
        </div>
      `;
    }

    return `
      <div class="results-summary">
        <span><strong>${groups.length}</strong> source group(s) · Click any website header to expand its downloaded files</span>
        <div style="display:flex;gap:12px;">
          <button class="btn-link" data-action="expand-all-groups">Expand all</button>
          <button class="btn-link btn-link-muted" data-action="collapse-all-groups">Collapse all</button>
        </div>
      </div>

      <div class="source-groups-list">
        ${groups.map((g) => {
          const isOpen = ui.expandedSiteGroups.has(g.key);
          const title = g.site ? g.site.name : 'Local Folder & Unassigned';
          const subtitle = g.site ? g.site.url : 'Files scanned from disk or dropped without a source URL';
          return `
            <section class="source-group-card ${isOpen ? 'expanded' : ''}">
              <button type="button" class="source-group-head" data-toggle-group="${escapeHtml(g.key)}" aria-expanded="${isOpen ? 'true' : 'false'}">
                ${g.site ? renderSiteAvatar(g.site.name, g.site.domain, 'lg') : `<div class="site-avatar lg mono-indigo">LF</div>`}
                <div class="source-group-title">
                  <h3>${escapeHtml(title)}</h3>
                  <p>${escapeHtml(subtitle)}</p>
                </div>
                <div class="source-group-stats">
                  <span class="badge badge-navy">${g.files.length} ${g.files.length === 1 ? 'file' : 'files'}</span>
                  <span class="badge badge-rose">${escapeHtml(formatBytes(g.totalBytes))}</span>
                  ${g.site ? `<span class="badge badge-cream">${g.site.visitCount} ${g.site.visitCount === 1 ? 'visit' : 'visits'}</span>` : ''}
                  <span class="source-group-chevron" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>
                  </span>
                </div>
              </button>
              ${isOpen ? `
                <div class="source-group-body">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:14px;">
                    <span style="font-size:0.8rem;color:var(--text-muted);">
                      ${g.site ? `Last opened ${escapeHtml(formatRelativeTime(g.site.lastVisited))}` : 'Scanned or manually logged local files'}
                    </span>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                      ${g.site ? `<button type="button" class="btn btn-secondary btn-sm" data-open-drawer="${escapeHtml(g.site.id)}">Website Details</button>` : ''}
                      ${g.site ? `<button type="button" class="btn btn-primary btn-sm" data-add-dl-for-site="${escapeHtml(g.site.id)}">+ Log File Here</button>` : ''}
                    </div>
                  </div>
                  ${g.files.length ? `
                    <div class="source-file-list">
                      ${g.files.map((file) => `
                        <div class="source-file-mini">
                          <div class="file-icon-box type-${escapeHtml(file.category)}">${escapeHtml(file.ext)}</div>
                          <div class="source-file-mini-info">
                            <div class="source-file-mini-name" title="${escapeHtml(file.fileName)}">${escapeHtml(file.fileName)}</div>
                            <div class="source-file-mini-meta">${escapeHtml(formatBytes(file.sizeBytes))} · ${escapeHtml(formatDateShort(file.downloadedAt))}</div>
                          </div>
                          <button type="button" class="icon-btn icon-btn-sm" data-delete-dl="${escapeHtml(file.id)}" title="Remove">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                          </button>
                        </div>
                      `).join('')}
                    </div>
                  ` : `<p style="font-size:0.84rem;color:var(--text-muted);padding-top:12px;">No downloaded files logged from this website yet.</p>`}
                </div>
              ` : ''}
            </section>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderSyncView() {
    const folder = sync.getActiveFolderInfo();
    const ext = sync.getExtensionStatus();
    const supportsDir = sync.supportsDirectoryPicker();

    return `
      <section class="sync-hero">
        <div>
          <h2>Connect real browser data, safely.</h2>
          <p>For your privacy, modern browsers block websites from silently reading your history or downloads. WebTrack uses three transparent, permission-based methods so all data stays 100% under your control.</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;position:relative;z-index:2;">
          <button class="btn btn-rose" data-action="scan-folder">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>
            Scan Downloads Folder
          </button>
          <button class="btn btn-secondary" data-action="trigger-import">Import History File</button>
        </div>
      </section>

      <div class="feature-grid-2">
        <article class="sync-card">
          <div class="sync-card-head">
            <div style="display:flex;gap:13px;">
              <div class="sync-card-icon navy">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>
              </div>
              <div>
                <h3>1. Local Downloads Folder Sync</h3>
                <p>Grant explicit read-only access to your Downloads folder to index real filenames, types, sizes, and modified dates.</p>
              </div>
            </div>
            <span class="badge ${folder.active ? 'badge-navy' : 'badge-cream'}">${folder.active ? 'Connected' : (supportsDir ? 'Ready' : 'Fallback')}</span>
          </div>
          <p style="font-size:0.8rem;color:var(--indigo);">
            ${supportsDir
              ? 'Supported in this browser via the File System Access API. Files are never uploaded — only local metadata is read.'
              : 'Your browser does not support folder picking; use the drag-and-drop file selector below to log real downloaded files.'
            }
          </p>
          ${state.settings.lastFolderSyncAt ? `<div style="font-size:0.78rem;color:var(--text-muted);">Last synced <strong>${escapeHtml(state.settings.lastFolderName || 'folder')}</strong> · ${escapeHtml(formatRelativeTime(state.settings.lastFolderSyncAt))}</div>` : ''}
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:auto;">
            <button class="btn btn-primary btn-sm" data-action="scan-folder">${folder.active ? 'Pick Another Folder' : 'Choose Downloads Folder'}</button>
            ${folder.active ? `<button class="btn btn-secondary btn-sm" data-action="rescan-folder">Rescan Now</button><button class="btn btn-ghost btn-sm" data-action="revoke-folder">Revoke Access</button>` : ''}
          </div>
        </article>

        <article class="sync-card">
          <div class="sync-card-head">
            <div style="display:flex;gap:13px;">
              <div class="sync-card-icon indigo">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z"/></svg>
              </div>
              <div>
                <h3>2. Companion Browser Extension</h3>
                <p>Use the included Manifest V3 extension for automatic <code>chrome.history</code> and <code>chrome.downloads</code> syncing with source URLs.</p>
              </div>
            </div>
            <span class="badge ${ext.connected ? 'badge-navy' : 'badge-rose'}">${ext.connected ? 'Live Sync' : 'Not Detected'}</span>
          </div>
          <ol class="steps-list">
            <li>Open <code>chrome://extensions</code> or <code>edge://extensions</code></li>
            <li>Enable <strong>Developer mode</strong> (top right)</li>
            <li>Click <strong>Load unpacked</strong> and select the <code>extension/</code> folder inside <code>Desktop\web development\</code></li>
            <li>Refresh this page — your real history &amp; downloads will <strong>auto-sync live</strong>!</li>
          </ol>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:auto;">
            <button class="btn btn-primary btn-sm" data-action="sync-extension">Detect &amp; Sync Extension</button>
            <button class="btn btn-secondary btn-sm" data-nav="privacy">View Permissions</button>
          </div>
        </article>
      </div>

      <div class="feature-grid-2">
        <article class="sync-card">
          <h3>3. Import Browser History / Bookmarks</h3>
          <p>Supports <strong>Google Takeout</strong> (<code>BrowserHistory.json</code>), <strong>WebTrack JSON backups</strong>, <strong>CSV files</strong>, and exported <strong>HTML Bookmarks</strong>.</p>
          <div class="dropzone" id="importDropzone" role="button" tabindex="0">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--navy)" stroke-width="1.9" stroke-linecap="round"><path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
            <strong>Drop a history export or click to browse</strong>
            <span>.json · .csv · .html (processed 100% in your browser)</span>
          </div>
        </article>

        <article class="sync-card">
          <h3>4. Log Real Downloaded Files by Drop</h3>
          <p>Drop any downloaded files here to immediately capture their real filenames, extensions, MIME types, sizes, and timestamps.</p>
          <div class="dropzone" id="fileLogDropzone" role="button" tabindex="0">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--navy)" stroke-width="1.9" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M12 18v-6m0 0-3 3m3-3 3 3"/></svg>
            <strong>Drop downloaded files to record metadata</strong>
            <span>File contents are never read or uploaded anywhere</span>
          </div>
        </article>
      </div>

      <article class="card">
        <div class="card-header">
          <div class="card-title-group">
            <h3>Export Your WebTrack Data</h3>
            <p>Take your tracked websites and downloads anywhere in open formats</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" data-action="export-json">Export Full JSON Backup</button>
            <button class="btn btn-secondary btn-sm" data-action="export-sites">Websites CSV</button>
            <button class="btn btn-secondary btn-sm" data-action="export-downloads">Downloads CSV</button>
          </div>
        </div>
        <div class="code-block">Supported JSON formats:
• WebTrack Backup: { "websites": [...], "downloads": [...] }
• Google Takeout:  { "Browser History": [{ "title", "url", "time_usec" }] }
• Generic Array:   [{ "filename" | "url", "startTime" | "lastVisitTime", "fileSize" }]</div>
      </article>
    `;
  }

  function renderPrivacyView() {
    const usage = formatBytes(storage.getUsageBytes());
    const folder = sync.getActiveFolderInfo();
    const ext = sync.getExtensionStatus();

    return `
      <section class="feature-grid-2">
        <article class="card">
          <div class="card-header">
            <div class="card-title-group">
              <h2>Browser Permission Status</h2>
              <p>Live state of every permission WebTrack can use</p>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:12px;">
            <div class="permission-row">
              <div class="permission-row-info">
                <strong>Local Browser Storage</strong>
                <p>Stores your WebTrack websites, download logs, and preferences exclusively in this browser (${escapeHtml(usage)} used). No external server exists.</p>
              </div>
              <span class="badge badge-navy">Active · Local Only</span>
            </div>

            <div class="permission-row">
              <div class="permission-row-info">
                <strong>Downloads Folder Access (File System Access API)</strong>
                <p>${folder.active ? `Currently granted read-only access to "${escapeHtml(folder.name)}" for this browser session.` : 'Not granted. WebTrack never scans your files unless you explicitly pick a folder.'}</p>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="badge ${folder.active ? 'badge-navy' : 'badge-cream'}">${folder.active ? 'Granted' : 'Not Granted'}</span>
                ${folder.active
                  ? `<button class="btn btn-secondary btn-sm" data-action="revoke-folder">Revoke</button>`
                  : `<button class="btn btn-primary btn-sm" data-action="scan-folder">Grant</button>`
                }
              </div>
            </div>

            <div class="permission-row">
              <div class="permission-row-info">
                <strong>History &amp; Downloads API (Companion Extension)</strong>
                <p>${ext.connected ? 'Companion extension connected and permitted to share chrome.history & chrome.downloads metadata.' : 'Websites cannot directly access browser history. Load the included extension/ folder to opt in.'}</p>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <span class="badge ${ext.connected ? 'badge-navy' : 'badge-rose'}">${ext.connected ? 'Connected' : 'Restricted by Browser'}</span>
                <button class="btn btn-secondary btn-sm" data-action="sync-extension">Check</button>
              </div>
            </div>
          </div>
        </article>

        <article class="card">
          <div class="card-header">
            <div class="card-title-group">
              <h2>Privacy Controls</h2>
              <p>Tune how WebTrack handles icons and opened links</p>
            </div>
          </div>

          <div class="toggle-row">
            <div class="toggle-row-text">
              <strong>Fetch Website Favicons</strong>
              <span>When enabled, displays real site icons via Google's favicon service. Turn off for zero network requests (uses local monogram icons).</span>
            </div>
            <label class="switch" aria-label="Toggle remote website favicons">
              <input type="checkbox" id="toggleFavicons" ${state.settings.fetchRemoteFavicons ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>

          <div class="toggle-row">
            <div class="toggle-row-text">
              <strong>Auto-Track Links Opened from WebTrack</strong>
              <span>Automatically increments visit count and updates "Last Opened" when you launch a website from this dashboard.</span>
            </div>
            <label class="switch" aria-label="Toggle auto-tracking opened links">
              <input type="checkbox" id="toggleAutoTrack" ${state.settings.autoTrackOpenedLinks ? 'checked' : ''} />
              <span class="slider"></span>
            </label>
          </div>

          <div class="toggle-row">
            <div class="toggle-row-text">
              <strong>Zero Telemetry Guarantee</strong>
              <span>WebTrack has no backend, no analytics scripts, no cookies, and never sends your URLs or filenames to any third party.</span>
            </div>
            <span class="badge badge-navy">Enforced</span>
          </div>
        </article>
      </section>

      <article class="card danger-card">
        <div class="card-header">
          <div class="card-title-group">
            <h2>Data Management</h2>
            <p>Export a backup anytime, remove sample items, or permanently clear local data</p>
          </div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" data-action="export-json">Export JSON Backup</button>
          <button class="btn btn-secondary btn-sm" data-action="load-sample">Load Sample Dataset</button>
          ${hasSampleData() ? `<button class="btn btn-secondary btn-sm" data-action="clear-sample">Remove Sample Items Only</button>` : ''}
          <button class="btn btn-danger-outline btn-sm" data-action="clear-downloads">Clear Downloads</button>
          <button class="btn btn-danger-outline btn-sm" data-action="clear-websites">Clear Websites</button>
          <button class="btn btn-primary btn-sm" data-action="wipe-all">Delete All Local Data</button>
        </div>
      </article>
    `;
  }

  function renderEmptyMini(text, btnLabel, actionName) {
    return `
      <div style="padding:28px 16px;text-align:center;background:var(--cream);border-radius:var(--radius-md);border:1px dashed var(--rose);">
        <p style="font-size:0.86rem;color:var(--text-muted);margin-bottom:12px;">${escapeHtml(text)}</p>
        <button type="button" class="btn btn-primary btn-sm" data-action="${escapeHtml(actionName)}">${escapeHtml(btnLabel)}</button>
      </div>
    `;
  }

  // =========================================================================
  // Slide-Over Website Drawer
  // =========================================================================
  function openSiteDrawer(siteId) {
    const site = state.websites.find((w) => w.id === siteId);
    if (!site) return;
    ui.drawerSiteId = site.id;

    const stats = getSiteDownloadStats(site);
    const visits = Array.isArray(site.visitHistory) && site.visitHistory.length
      ? site.visitHistory
      : [site.lastVisited];

    els.drawerSiteIdent.innerHTML = `
      ${renderSiteAvatar(site.name, site.domain, 'lg')}
      <div style="min-width:0;">
        <h2 id="drawerTitle">${escapeHtml(site.name)}</h2>
        <p title="${escapeHtml(site.url)}">${escapeHtml(site.url)}</p>
      </div>
    `;

    els.drawerBody.innerHTML = `
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" data-visit-site="${escapeHtml(site.id)}">Open Website</button>
        <button class="btn btn-rose btn-sm" data-add-dl-for-site="${escapeHtml(site.id)}">+ Log Download</button>
        <button class="btn btn-secondary btn-sm" data-edit-site="${escapeHtml(site.id)}">Edit</button>
        <button class="btn btn-danger-outline btn-sm" data-delete-site="${escapeHtml(site.id)}" style="margin-left:auto;">Delete</button>
      </div>

      <div class="site-card-stats" style="background:var(--surface-elevated);border:1px solid var(--navy-border);grid-template-columns:repeat(3,1fr);">
        <div class="mini-stat"><span class="mini-stat-label">Visits</span><span class="mini-stat-val">${site.visitCount}</span></div>
        <div class="mini-stat"><span class="mini-stat-label">Downloads</span><span class="mini-stat-val">${stats.count}</span></div>
        <div class="mini-stat"><span class="mini-stat-label">Total Size</span><span class="mini-stat-val">${escapeHtml(formatBytes(stats.totalBytes))}</span></div>
      </div>

      <div class="drawer-section">
        <h3>
          <span>Downloaded Files (${stats.count})</span>
          <button class="btn-link" data-add-dl-for-site="${escapeHtml(site.id)}">+ Add</button>
        </h3>
        ${stats.files.length ? `
          <div class="compact-list">
            ${stats.files.map((f) => `
              <div class="source-file-mini">
                <div class="file-icon-box type-${escapeHtml(f.category)}">${escapeHtml(f.ext)}</div>
                <div class="source-file-mini-info">
                  <div class="source-file-mini-name" title="${escapeHtml(f.fileName)}">${escapeHtml(f.fileName)}</div>
                  <div class="source-file-mini-meta">${escapeHtml(fileCategoryLabel(f.category))} · ${escapeHtml(formatBytes(f.sizeBytes))} · ${escapeHtml(formatDateShort(f.downloadedAt))}</div>
                </div>
                <button type="button" class="icon-btn icon-btn-sm" data-delete-dl="${escapeHtml(f.id)}" title="Remove">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
              </div>
            `).join('')}
          </div>
        ` : `<p style="font-size:0.83rem;color:var(--text-muted);">No files downloaded from ${escapeHtml(site.name)} yet.</p>`}
      </div>

      <div class="drawer-section">
        <h3><span>Notes</span><span class="badge badge-indigo">${escapeHtml(site.category)}</span></h3>
        <textarea class="textarea-control" id="drawerNotesInput" style="width:100%;" placeholder="Add notes about this website...">${escapeHtml(site.notes || '')}</textarea>
        <div style="display:flex;justify-content:flex-end;margin-top:8px;">
          <button class="btn btn-secondary btn-sm" id="drawerSaveNotesBtn">Save Notes</button>
        </div>
      </div>

      <div class="drawer-section">
        <h3><span>Recent Visits</span><span class="badge badge-cream">${escapeHtml(SOURCE_LABELS[site.source] || 'Manual')}</span></h3>
        <div class="compact-list">
          ${visits.slice(0, 8).map((ts) => `
            <div style="display:flex;justify-content:space-between;font-size:0.82rem;padding:7px 10px;background:var(--cream);border-radius:9px;">
              <span style="color:var(--navy);font-weight:500;">${escapeHtml(formatDateTime(ts))}</span>
              <span style="color:var(--text-muted);">${escapeHtml(formatRelativeTime(ts))}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    bindAvatarFallbacks(els.drawerSiteIdent);
    els.drawerOverlay.hidden = false;

    const saveNotesBtn = document.getElementById('drawerSaveNotesBtn');
    const notesInput = document.getElementById('drawerNotesInput');
    if (saveNotesBtn && notesInput) {
      saveNotesBtn.addEventListener('click', () => {
        site.notes = notesInput.value.trim();
        persist();
        showToast('Notes saved.');
      });
    }

    bindActionButtons(els.drawerBody);
  }

  function closeSiteDrawer() {
    ui.drawerSiteId = null;
    els.drawerOverlay.hidden = true;
  }

  // =========================================================================
  // Modals (Track Website / Log Download / Edit / Confirm)
  // =========================================================================
  function openModal(title, html) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = html;
    els.modalOverlay.hidden = false;
  }

  function closeModal() {
    els.modalOverlay.hidden = true;
    els.modalBody.innerHTML = '';
  }

  function openTrackModal(initialTab = 'website', presetSiteId = '', editSite = null) {
    const isEdit = Boolean(editSite);
    const title = isEdit ? `Edit ${editSite.name}` : 'Track New Activity';

    const renderForm = (tab) => {
      if (tab === 'website') {
        openModal(title, `
          ${!isEdit ? `
            <div class="segmented" style="margin-bottom:16px;width:100%;display:grid;grid-template-columns:1fr 1fr;">
              <button type="button" class="active" data-modal-tab="website">Website</button>
              <button type="button" data-modal-tab="download">Download</button>
            </div>
          ` : ''}
          <form class="form-grid" id="trackSiteForm">
            <div class="form-field">
              <label for="siteUrlInput">Website URL *</label>
              <input class="input-control" id="siteUrlInput" type="text" required placeholder="https://github.com" value="${escapeHtml(editSite ? editSite.url : '')}" />
            </div>
            <div class="form-row-2">
              <div class="form-field">
                <label for="siteNameInput">Website Name</label>
                <input class="input-control" id="siteNameInput" type="text" placeholder="Auto-detected from URL" value="${escapeHtml(editSite ? editSite.name : '')}" />
              </div>
              <div class="form-field">
                <label for="siteCatInput">Category</label>
                <select class="select-control" id="siteCatInput">
                  ${SITE_CATEGORIES.map((c) => `<option value="${escapeHtml(c)}" ${(editSite && editSite.category === c) ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="form-field">
              <label for="siteNotesInput">Notes (optional)</label>
              <textarea class="textarea-control" id="siteNotesInput" placeholder="What do you use this site for?">${escapeHtml(editSite ? (editSite.notes || '') : '')}</textarea>
            </div>
            <div class="form-actions">
              <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
              <button type="submit" class="btn btn-primary">${isEdit ? 'Save Changes' : 'Save Website'}</button>
            </div>
          </form>
        `);
        bindModalTabs();
        document.getElementById('trackSiteForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const saved = upsertWebsite({
            id: editSite ? editSite.id : null,
            url: document.getElementById('siteUrlInput').value,
            name: document.getElementById('siteNameInput').value,
            category: document.getElementById('siteCatInput').value,
            notes: document.getElementById('siteNotesInput').value,
            source: editSite ? editSite.source : 'manual',
          });
          if (!saved) return;
          closeModal();
          render();
          if (ui.drawerSiteId === saved.id) openSiteDrawer(saved.id);
          showToast(isEdit ? `Updated ${saved.name}` : `Tracked ${saved.name}`);
        });
      } else {
        openModal('Track New Activity', `
          <div class="segmented" style="margin-bottom:16px;width:100%;display:grid;grid-template-columns:1fr 1fr;">
            <button type="button" data-modal-tab="website">Website</button>
            <button type="button" class="active" data-modal-tab="download">Download</button>
          </div>
          <form class="form-grid" id="trackDownloadForm">
            <div class="form-field">
              <label for="dlPickFile">Auto-fill from a local file (optional)</label>
              <input class="input-control" id="dlPickFile" type="file" style="padding-top:6px;" />
            </div>
            <div class="form-row-2">
              <div class="form-field">
                <label for="dlFileNameInput">File Name *</label>
                <input class="input-control" id="dlFileNameInput" type="text" required placeholder="report-2026.pdf" />
              </div>
              <div class="form-field">
                <label for="dlSizeInput">File Size (KB)</label>
                <input class="input-control" id="dlSizeInput" type="number" min="0" step="1" placeholder="e.g. 2400" />
              </div>
            </div>
            <div class="form-field">
              <label for="dlWebsiteSelect">Source Website</label>
              <select class="select-control" id="dlWebsiteSelect">
                ${state.websites.map((w) => `<option value="${escapeHtml(w.id)}" ${presetSiteId === w.id ? 'selected' : ''}>${escapeHtml(w.name)} (${escapeHtml(w.domain)})</option>`).join('')}
                <option value="__local__" ${presetSiteId === '__local__' ? 'selected' : ''}>Local / Other URL</option>
              </select>
            </div>
            <div class="form-field" id="dlCustomUrlWrap" style="display:${presetSiteId === '__local__' ? 'flex' : 'none'};">
              <label for="dlCustomUrlInput">Custom Source URL (optional)</label>
              <input class="input-control" id="dlCustomUrlInput" type="text" placeholder="https://example.com/file" />
            </div>
            <div class="form-actions">
              <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
              <button type="submit" class="btn btn-primary">Log Download</button>
            </div>
          </form>
        `);
        bindModalTabs();

        const pickEl = document.getElementById('dlPickFile');
        const nameEl = document.getElementById('dlFileNameInput');
        const sizeEl = document.getElementById('dlSizeInput');
        const siteSel = document.getElementById('dlWebsiteSelect');
        const customWrap = document.getElementById('dlCustomUrlWrap');

        siteSel.addEventListener('change', () => {
          customWrap.style.display = siteSel.value === '__local__' ? 'flex' : 'none';
        });
        pickEl.addEventListener('change', () => {
          const f = pickEl.files && pickEl.files[0];
          if (!f) return;
          nameEl.value = f.name;
          sizeEl.value = Math.max(1, Math.round(f.size / 1024));
        });

        document.getElementById('trackDownloadForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const chosenSite = siteSel.value;
          const kb = Number(sizeEl.value) || 0;
          const rec = addDownloadRecord({
            fileName: nameEl.value,
            sizeBytes: kb * 1024,
            websiteId: chosenSite,
            sourceUrl: chosenSite === '__local__' ? document.getElementById('dlCustomUrlInput').value : '',
            source: 'manual',
          });
          if (!rec) return;
          closeModal();
          render();
          if (ui.drawerSiteId) openSiteDrawer(ui.drawerSiteId);
          showToast(`Logged download: ${rec.fileName}`);
        });
      }
    };

    const bindModalTabs = () => {
      els.modalBody.querySelectorAll('[data-modal-tab]').forEach((btn) => {
        btn.addEventListener('click', () => renderForm(btn.dataset.modalTab));
      });
      els.modalBody.querySelectorAll('[data-close-modal]').forEach((btn) => {
        btn.addEventListener('click', closeModal);
      });
    };

    renderForm(initialTab);
  }

  function openConfirmModal(title, message, confirmLabel, onConfirm) {
    openModal(title, `
      <p style="font-size:0.9rem;color:var(--indigo);margin-bottom:18px;line-height:1.55;">${escapeHtml(message)}</p>
      <div class="form-actions">
        <button type="button" class="btn btn-ghost" id="confirmCancelBtn">Cancel</button>
        <button type="button" class="btn btn-primary" id="confirmOkBtn">${escapeHtml(confirmLabel)}</button>
      </div>
    `);
    document.getElementById('confirmCancelBtn').addEventListener('click', closeModal);
    document.getElementById('confirmOkBtn').addEventListener('click', () => {
      closeModal();
      onConfirm();
    });
  }

  // =========================================================================
  // Sync & File Action Handlers
  // =========================================================================
  async function handleScanFolder() {
    if (!sync.supportsDirectoryPicker()) {
      showToast('Folder picking needs Chrome/Edge. Opening file selector instead.');
      els.hiddenDropFileInput.click();
      return;
    }
    try {
      const { folderName, files } = await sync.pickAndScanFolder();
      state.settings.lastFolderName = folderName;
      const res = mergeSyncedPayload({ websites: [], downloads: files }, 'folder');
      render();
      showToast(`Scanned "${folderName}": added ${res.addedDls} new file(s).`);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      showToast('Folder permission was not granted.');
    }
  }

  async function handleRescanFolder() {
    try {
      const { folderName, files } = await sync.rescanActiveFolder();
      const res = mergeSyncedPayload({ websites: [], downloads: files }, 'folder');
      render();
      showToast(`Rescanned "${folderName}": ${res.addedDls} new file(s) found.`);
    } catch {
      showToast('Could not rescan folder. Please grant access again.');
    }
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = sync.parseImportedContent(file.name, String(reader.result || ''));
        const res = mergeSyncedPayload(parsed, 'import');
        render();
        showToast(`Imported ${parsed.format}: ${res.addedSites} site(s), ${res.addedDls} file(s).`);
      } catch (err) {
        showToast(err.message || 'Could not import that file.');
      }
    };
    reader.readAsText(file);
  }

  function handleDroppedLocalFiles(fileList) {
    const items = sync.buildFilesFromFileList(fileList, 'folder');
    if (!items.length) return;
    const res = mergeSyncedPayload({ websites: [], downloads: items }, 'folder');
    render();
    showToast(`Logged ${res.addedDls} real file(s) into Downloads.`);
  }

  function handleAction(action) {
    switch (action) {
      case 'open-add-site':
        openTrackModal('website');
        break;
      case 'open-add-download':
        openTrackModal('download');
        break;
      case 'clear-search':
        ui.search = '';
        els.globalSearchInput.value = '';
        render();
        break;
      case 'reset-site-filters':
        ui.search = '';
        els.globalSearchInput.value = '';
        ui.siteFilters = { category: 'all', dateRange: 'all', source: 'all', sort: 'recent' };
        render();
        break;
      case 'reset-dl-filters':
        ui.search = '';
        els.globalSearchInput.value = '';
        ui.dlFilters = { type: 'all', websiteId: 'all', dateRange: 'all', source: 'all', sort: 'newest' };
        render();
        break;
      case 'expand-all-groups':
        state.websites.forEach((w) => ui.expandedSiteGroups.add(w.id));
        ui.expandedSiteGroups.add('__local__');
        render();
        break;
      case 'collapse-all-groups':
        ui.expandedSiteGroups.clear();
        render();
        break;
      case 'scan-folder':
        handleScanFolder();
        break;
      case 'rescan-folder':
        handleRescanFolder();
        break;
      case 'revoke-folder':
        sync.revokeFolderAccess();
        render();
        showToast('Revoked Downloads folder permission for this session.');
        break;
      case 'trigger-import':
        els.hiddenImportInput.click();
        break;
      case 'sync-extension':
        sync.pingExtension();
        sync.requestExtensionSync();
        setTimeout(() => {
          const ext = sync.getExtensionStatus();
          if (ext.connected) {
            showToast('Extension connected — syncing browser history & downloads.');
          } else {
            showToast('Companion extension not detected. Load the extension/ folder first.');
          }
          render();
        }, 450);
        break;
      case 'export-json':
        storage.exportJson(state);
        showToast('Exported WebTrack JSON backup.');
        break;
      case 'export-sites':
        storage.exportWebsitesCsv(state.websites, state.downloads);
        showToast('Exported websites CSV.');
        break;
      case 'export-downloads':
        storage.exportDownloadsCsv(state.downloads, state.websites);
        showToast('Exported downloads CSV.');
        break;
      case 'load-sample': {
        const sample = createSampleData();
        state.settings.sampleBannerDismissed = false;
        const res = mergeSyncedPayload(sample, 'sample');
        render();
        showToast(`Loaded sample data (${res.addedSites} sites, ${res.addedDls} files).`);
        break;
      }
      case 'clear-sample':
        openConfirmModal(
          'Remove Sample Data',
          'This removes only the preview items tagged as "Sample" while keeping all websites, imports, and downloads you tracked.',
          'Remove Sample',
          () => {
            state.websites = state.websites.filter((w) => w.source !== 'sample');
            state.downloads = state.downloads.filter((d) => d.source !== 'sample');
            persist();
            render();
            showToast('Sample items removed.');
          }
        );
        break;
      case 'clear-downloads':
        openConfirmModal(
          'Clear Download History',
          'Remove all download records stored in WebTrack? Your actual files on disk are never touched.',
          'Clear Downloads',
          () => {
            state.downloads = [];
            persist();
            render();
            showToast('Download history cleared.');
          }
        );
        break;
      case 'clear-websites':
        openConfirmModal(
          'Clear Tracked Websites',
          'Remove all website records stored in WebTrack?',
          'Clear Websites',
          () => {
            state.websites = [];
            persist();
            render();
            showToast('Website list cleared.');
          }
        );
        break;
      case 'wipe-all':
        openConfirmModal(
          'Delete All Local Data',
          'This permanently erases all WebTrack websites, download logs, and settings from this browser.',
          'Delete Everything',
          () => {
            state.websites = [];
            state.downloads = [];
            state.settings = storage.defaultSettings();
            sync.revokeFolderAccess();
            persist();
            closeSiteDrawer();
            render();
            showToast('All local WebTrack data deleted.');
          }
        );
        break;
      default:
        break;
    }
  }

  // =========================================================================
  // Event Binding
  // =========================================================================
  function bindActionButtons(root) {
    root.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => navigate(el.dataset.nav));
    });
    root.querySelectorAll('[data-action]').forEach((el) => {
      el.addEventListener('click', () => handleAction(el.dataset.action));
    });
    root.querySelectorAll('[data-open-drawer]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-visit-site]') || e.target.closest('[data-delete-site]')) return;
        openSiteDrawer(el.dataset.openDrawer);
      });
    });
    root.querySelectorAll('[data-visit-site]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openAndTrackSite(el.dataset.visitSite);
      });
    });
    root.querySelectorAll('[data-edit-site]').forEach((el) => {
      el.addEventListener('click', () => {
        const site = state.websites.find((w) => w.id === el.dataset.editSite);
        if (site) openTrackModal('website', '', site);
      });
    });
    root.querySelectorAll('[data-delete-site]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = el.dataset.deleteSite;
        const site = state.websites.find((w) => w.id === id);
        if (!site) return;
        openConfirmModal(
          `Remove ${site.name}?`,
          'This removes the website from WebTrack. Downloads linked to it will remain in your history under its domain.',
          'Remove Website',
          () => {
            state.websites = state.websites.filter((w) => w.id !== id);
            persist();
            if (ui.drawerSiteId === id) closeSiteDrawer();
            render();
            showToast(`Removed ${site.name}.`);
          }
        );
      });
    });
    root.querySelectorAll('[data-delete-dl]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = el.dataset.deleteDl;
        state.downloads = state.downloads.filter((d) => d.id !== id);
        persist();
        render();
        if (ui.drawerSiteId) openSiteDrawer(ui.drawerSiteId);
        showToast('Download record removed.');
      });
    });
    root.querySelectorAll('[data-add-dl-for-site]').forEach((el) => {
      el.addEventListener('click', () => openTrackModal('download', el.dataset.addDlForSite));
    });
  }

  function bindViewEvents() {
    bindActionButtons(els.contentArea);

    // Chart range switcher
    els.contentArea.querySelectorAll('[data-chart-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.chartRange = Number(btn.dataset.chartRange) || 7;
        render();
      });
    });

    // Chart interactive tooltip
    const chartWrap = document.getElementById('activityChartWrap');
    if (chartWrap) {
      let tooltip = null;
      const removeTip = () => {
        if (tooltip) { tooltip.remove(); tooltip = null; }
      };
      chartWrap.querySelectorAll('.chart-bar-group').forEach((grp) => {
        grp.addEventListener('mouseenter', (e) => {
          removeTip();
          tooltip = document.createElement('div');
          tooltip.className = 'chart-tooltip';
          tooltip.innerHTML = `<strong>${escapeHtml(grp.dataset.tipTitle)}</strong><br/>Visits: ${grp.dataset.tipVisits} &nbsp;·&nbsp; Downloads: ${grp.dataset.tipDownloads}`;
          document.body.appendChild(tooltip);
          tooltip.style.left = `${e.clientX}px`;
          tooltip.style.top = `${e.clientY}px`;
        });
        grp.addEventListener('mousemove', (e) => {
          if (!tooltip) return;
          tooltip.style.left = `${e.clientX}px`;
          tooltip.style.top = `${e.clientY}px`;
        });
        grp.addEventListener('mouseleave', removeTip);
      });
    }

    // Donut click-to-filter
    els.contentArea.querySelectorAll('[data-filter-file-type]').forEach((el) => {
      el.addEventListener('click', () => {
        ui.dlFilters.type = el.dataset.filterFileType;
        navigate('downloads');
      });
    });

    // Websites filters
    els.contentArea.querySelectorAll('[data-site-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.siteFilters.category = btn.dataset.siteCat;
        render();
      });
    });
    const bindSelect = (id, cb) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change', () => cb(el.value));
    };
    bindSelect('siteDateFilter', (v) => { ui.siteFilters.dateRange = v; render(); });
    bindSelect('siteSourceFilter', (v) => { ui.siteFilters.source = v; render(); });
    bindSelect('siteSortFilter', (v) => { ui.siteFilters.sort = v; render(); });
    els.contentArea.querySelectorAll('[data-site-view]').forEach((btn) => {
      btn.addEventListener('click', () => { ui.siteViewMode = btn.dataset.siteView; render(); });
    });

    // Downloads filters
    els.contentArea.querySelectorAll('[data-dl-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.dlFilters.type = btn.dataset.dlType;
        render();
      });
    });
    bindSelect('dlSiteFilter', (v) => { ui.dlFilters.websiteId = v; render(); });
    bindSelect('dlDateFilter', (v) => { ui.dlFilters.dateRange = v; render(); });
    bindSelect('dlSourceFilter', (v) => { ui.dlFilters.source = v; render(); });
    bindSelect('dlSortFilter', (v) => { ui.dlFilters.sort = v; render(); });
    els.contentArea.querySelectorAll('[data-dl-view]').forEach((btn) => {
      btn.addEventListener('click', () => { ui.dlViewMode = btn.dataset.dlView; render(); });
    });

    // By Source Site accordions
    els.contentArea.querySelectorAll('[data-toggle-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggleGroup;
        if (ui.expandedSiteGroups.has(key)) ui.expandedSiteGroups.delete(key);
        else ui.expandedSiteGroups.add(key);
        render();
      });
    });

    // Dropzones
    const setupDropzone = (id, onClick, onFiles) => {
      const dz = document.getElementById(id);
      if (!dz) return;
      dz.addEventListener('click', onClick);
      dz.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); }
      });
      dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
          onFiles(e.dataTransfer.files);
        }
      });
    };
    setupDropzone('importDropzone', () => els.hiddenImportInput.click(), (files) => handleImportFile(files[0]));
    setupDropzone('fileLogDropzone', () => els.hiddenDropFileInput.click(), (files) => handleDroppedLocalFiles(files));

    // Privacy toggles
    const toggleFav = document.getElementById('toggleFavicons');
    if (toggleFav) {
      toggleFav.addEventListener('change', () => {
        state.settings.fetchRemoteFavicons = toggleFav.checked;
        persist();
        render();
        showToast(toggleFav.checked ? 'Remote website favicons enabled.' : 'Local-only monogram icons enabled (zero network calls).');
      });
    }
    const toggleTrack = document.getElementById('toggleAutoTrack');
    if (toggleTrack) {
      toggleTrack.addEventListener('change', () => {
        state.settings.autoTrackOpenedLinks = toggleTrack.checked;
        persist();
        showToast(toggleTrack.checked ? 'Auto-tracking opened links enabled.' : 'Auto-tracking paused.');
      });
    }
  }

  function navigate(view) {
    if (!VIEW_META[view]) return;
    ui.view = view;
    closeMobileSidebar();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openMobileSidebar() {
    els.sidebar.classList.add('open');
    els.sidebarBackdrop.classList.add('open');
  }

  function closeMobileSidebar() {
    els.sidebar.classList.remove('open');
    els.sidebarBackdrop.classList.remove('open');
  }

  // Global listeners
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.view));
  });

  els.menuToggleBtn.addEventListener('click', openMobileSidebar);
  els.sidebarCloseBtn.addEventListener('click', closeMobileSidebar);
  els.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

  els.sidebarQuickSyncBtn.addEventListener('click', () => navigate('sync'));
  els.bannerSyncBtn.addEventListener('click', () => navigate('sync'));
  els.bannerClearSampleBtn.addEventListener('click', () => handleAction('clear-sample'));
  els.quickFolderBtn.addEventListener('click', handleScanFolder);
  els.quickAddBtn.addEventListener('click', () => openTrackModal(ui.view === 'downloads' ? 'download' : 'website'));

  els.globalSearchInput.addEventListener('input', (e) => {
    ui.search = e.target.value;
    render();
  });
  els.globalSearchClear.addEventListener('click', () => {
    ui.search = '';
    els.globalSearchInput.value = '';
    els.globalSearchInput.focus();
    render();
  });

  els.drawerCloseBtn.addEventListener('click', closeSiteDrawer);
  els.drawerOverlay.addEventListener('click', (e) => {
    if (e.target === els.drawerOverlay) closeSiteDrawer();
  });

  els.modalCloseBtn.addEventListener('click', closeModal);
  els.modalOverlay.addEventListener('click', (e) => {
    if (e.target === els.modalOverlay) closeModal();
  });

  els.hiddenImportInput.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) handleImportFile(f);
    e.target.value = '';
  });

  els.hiddenDropFileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length) {
      handleDroppedLocalFiles(e.target.files);
    }
    e.target.value = '';
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.modalOverlay.hidden) closeModal();
      else if (!els.drawerOverlay.hidden) closeSiteDrawer();
      else closeMobileSidebar();
    } else if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      els.globalSearchInput.focus();
    }
  });

  // Companion browser extension bridge (live auto-sync)
  sync.initExtensionBridge((event) => {
    if (event.type === 'status') {
      updateShellIndicators();
      if (ui.view === 'sync' || ui.view === 'privacy') render();
    } else if (event.type === 'sync' && event.payload) {
      const hasRealPayload =
        (Array.isArray(event.payload.websites) && event.payload.websites.length > 0) ||
        (Array.isArray(event.payload.downloads) && event.payload.downloads.length > 0);
      let clearedSample = false;
      if (hasRealPayload && hasSampleData()) {
        state.websites = state.websites.filter((w) => w.source !== 'sample');
        state.downloads = state.downloads.filter((d) => d.source !== 'sample');
        state.settings.sampleBannerDismissed = true;
        clearedSample = true;
      }
      const res = mergeSyncedPayload(event.payload, 'extension');
      render();
      if (clearedSample) {
        showToast(`Replaced sample data with your browser: ${res.addedSites} sites, ${res.addedDls} downloads.`);
      } else if (res.addedSites > 0 || res.addedDls > 0 || event.reason === 'manual') {
        showToast(`Auto-synced: +${res.addedSites} site(s), +${res.addedDls} download(s).`);
      }
    }
  });

  // Initial render
  render();
})();
