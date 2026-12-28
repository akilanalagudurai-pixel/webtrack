(function () {
  'use strict';

  const PALETTE = {
    cream: '#F4F0EB',
    rose: '#D5B0B0',
    indigo: '#3B3B5E',
    navy: '#1A1D46',
  };

  const SITE_CATEGORIES = [
    'Development',
    'Design',
    'Research',
    'Productivity',
    'Media',
    'Reference',
    'Other',
  ];

  const FILE_CATEGORIES = [
    { key: 'all', label: 'All Types' },
    { key: 'document', label: 'Documents' },
    { key: 'image', label: 'Images' },
    { key: 'archive', label: 'Archives' },
    { key: 'code', label: 'Code' },
    { key: 'media', label: 'Media' },
    { key: 'installer', label: 'Installers' },
    { key: 'other', label: 'Other' },
  ];

  const EXTENSION_MAP = {
    document: ['pdf', 'doc', 'docx', 'txt', 'md', 'rtf', 'ppt', 'pptx', 'xls', 'xlsx', 'csv', 'odt', 'epub'],
    image: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'avif', 'ico', 'bmp', 'psd', 'fig', 'sketch'],
    archive: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso'],
    code: ['js', 'ts', 'jsx', 'tsx', 'html', 'css', 'scss', 'json', 'py', 'java', 'go', 'rs', 'c', 'cpp', 'sql', 'xml', 'yaml', 'yml', 'sh'],
    media: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a'],
    installer: ['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'appimage', 'apk'],
  };

  const SOURCE_LABELS = {
    sample: 'Sample',
    manual: 'Manual',
    folder: 'Local Folder',
    import: 'Imported',
    extension: 'Live Extension',
  };

  const AVATAR_STYLES = ['mono-navy', 'mono-indigo', 'mono-rose', 'mono-cream'];

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }

  function getDomain(url) {
    try {
      const parsed = new URL(normalizeUrl(url));
      return parsed.hostname.replace(/^www\./i, '');
    } catch {
      return String(url || '').trim().toLowerCase() || 'unknown';
    }
  }

  function inferSiteName(url) {
    const domain = getDomain(url);
    if (!domain || domain === 'unknown') return 'Unknown Site';
    const root = domain.split('.')[0];
    return root
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }

  function getInitials(name) {
    const cleaned = String(name || 'W').trim();
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
  }

  function avatarToneFor(str) {
    let hash = 0;
    const s = String(str || 'w');
    for (let i = 0; i < s.length; i += 1) {
      hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    }
    return AVATAR_STYLES[hash % AVATAR_STYLES.length];
  }

  function getExtension(fileName) {
    const name = String(fileName || '');
    const dot = name.lastIndexOf('.');
    if (dot <= 0 || dot === name.length - 1) return 'file';
    return name.slice(dot + 1).toLowerCase().slice(0, 8);
  }

  function classifyFile(fileName, mimeType = '') {
    const ext = getExtension(fileName);
    for (const [cat, exts] of Object.entries(EXTENSION_MAP)) {
      if (exts.includes(ext)) return cat;
    }
    const mime = String(mimeType || '').toLowerCase();
    if (mime.startsWith('image/')) return 'image';
    if (mime.startsWith('video/') || mime.startsWith('audio/')) return 'media';
    if (mime.includes('pdf') || mime.includes('word') || mime.includes('sheet') || mime.includes('presentation') || mime.startsWith('text/')) {
      return 'document';
    }
    if (mime.includes('zip') || mime.includes('tar') || mime.includes('compressed') || mime.includes('archive')) {
      return 'archive';
    }
    return 'other';
  }

  function fileCategoryLabel(category) {
    const found = FILE_CATEGORIES.find((c) => c.key === category);
    return found ? found.label : 'Other';
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '—';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
    const val = n / Math.pow(1024, i);
    return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
  }

  function formatRelativeTime(timestamp) {
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || ts <= 0) return 'Unknown';
    const diffMs = Date.now() - ts;
    const sec = Math.round(diffMs / 1000);
    if (sec < 45) return 'Just now';
    const min = Math.round(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.round(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const day = Math.round(hr / 24);
    if (day === 1) return 'Yesterday';
    if (day < 30) return `${day}d ago`;
    return formatDateShort(ts);
  }

  function formatDateShort(timestamp) {
    const d = new Date(Number(timestamp));
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatDateTime(timestamp) {
    const d = new Date(Number(timestamp));
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function isSafeHref(url) {
    try {
      const parsed = new URL(normalizeUrl(url));
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  function createSampleData() {
    const now = Date.now();
    const min = 60 * 1000;
    const hr = 60 * min;
    const day = 24 * hr;

    const websites = [
      {
        id: 'site_github',
        name: 'GitHub',
        url: 'https://github.com/explore',
        domain: 'github.com',
        category: 'Development',
        visitCount: 28,
        lastVisited: now - 22 * min,
        visitHistory: [now - 22 * min, now - 4 * hr, now - 1 * day - 2 * hr, now - 2 * day, now - 5 * day],
        notes: 'Tracked repositories, release archives, and open-source UI kits.',
        source: 'sample',
      },
      {
        id: 'site_figma',
        name: 'Figma',
        url: 'https://www.figma.com/community',
        domain: 'figma.com',
        category: 'Design',
        visitCount: 19,
        lastVisited: now - 2 * hr,
        visitHistory: [now - 2 * hr, now - 1 * day - 5 * hr, now - 3 * day, now - 6 * day],
        notes: 'Design system files, color palette cards, and exported assets.',
        source: 'sample',
      },
      {
        id: 'site_mdn',
        name: 'MDN Web Docs',
        url: 'https://developer.mozilla.org/en-US/docs/Web/API',
        domain: 'developer.mozilla.org',
        category: 'Reference',
        visitCount: 22,
        lastVisited: now - 4 * hr - 15 * min,
        visitHistory: [now - 4 * hr - 15 * min, now - 1 * day, now - 4 * day, now - 8 * day],
        notes: 'File System Access API and History API documentation.',
        source: 'sample',
      },
      {
        id: 'site_arxiv',
        name: 'arXiv',
        url: 'https://arxiv.org/list/cs.HC/recent',
        domain: 'arxiv.org',
        category: 'Research',
        visitCount: 11,
        lastVisited: now - 1 * day - 3 * hr,
        visitHistory: [now - 1 * day - 3 * hr, now - 4 * day - 1 * hr, now - 11 * day],
        notes: 'Human-computer interaction and privacy dashboard papers.',
        source: 'sample',
      },
      {
        id: 'site_unsplash',
        name: 'Unsplash',
        url: 'https://unsplash.com/t/architecture',
        domain: 'unsplash.com',
        category: 'Media',
        visitCount: 14,
        lastVisited: now - 1 * day - 9 * hr,
        visitHistory: [now - 1 * day - 9 * hr, now - 3 * day - 4 * hr, now - 7 * day],
        notes: 'High-resolution photography downloaded for mockups.',
        source: 'sample',
      },
      {
        id: 'site_notion',
        name: 'Notion',
        url: 'https://www.notion.so',
        domain: 'notion.so',
        category: 'Productivity',
        visitCount: 31,
        lastVisited: now - 58 * min,
        visitHistory: [now - 58 * min, now - 6 * hr, now - 2 * day - 2 * hr, now - 5 * day - 3 * hr],
        notes: 'Weekly sprint exports and product requirement backups.',
        source: 'sample',
      },
      {
        id: 'site_googlefonts',
        name: 'Google Fonts',
        url: 'https://fonts.google.com',
        domain: 'fonts.google.com',
        category: 'Design',
        visitCount: 9,
        lastVisited: now - 3 * day - 2 * hr,
        visitHistory: [now - 3 * day - 2 * hr, now - 9 * day],
        notes: 'Typography pairings for web dashboard builds.',
        source: 'sample',
      },
      {
        id: 'site_nodejs',
        name: 'Node.js',
        url: 'https://nodejs.org/en/download',
        domain: 'nodejs.org',
        category: 'Development',
        visitCount: 6,
        lastVisited: now - 5 * day - 1 * hr,
        visitHistory: [now - 5 * day - 1 * hr, now - 14 * day],
        notes: 'LTS installer downloads and release changelogs.',
        source: 'sample',
      },
    ];

    const downloads = [
      {
        id: 'dl_1',
        fileName: 'webtrack-design-tokens-v2.json',
        ext: 'json',
        category: 'code',
        sizeBytes: 42800,
        downloadedAt: now - 38 * min,
        websiteId: 'site_figma',
        sourceDomain: 'figma.com',
        sourceUrl: 'https://www.figma.com/community',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_2',
        fileName: 'dashboard-icons-pack.zip',
        ext: 'zip',
        category: 'archive',
        sizeBytes: 18432000,
        downloadedAt: now - 2 * hr - 10 * min,
        websiteId: 'site_github',
        sourceDomain: 'github.com',
        sourceUrl: 'https://github.com/explore',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_3',
        fileName: 'Q4-product-roadmap-export.pdf',
        ext: 'pdf',
        category: 'document',
        sizeBytes: 2945000,
        downloadedAt: now - 5 * hr,
        websiteId: 'site_notion',
        sourceDomain: 'notion.so',
        sourceUrl: 'https://www.notion.so',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_4',
        fileName: 'browser-privacy-ux-study-2026.pdf',
        ext: 'pdf',
        category: 'document',
        sizeBytes: 4120000,
        downloadedAt: now - 1 * day - 2 * hr,
        websiteId: 'site_arxiv',
        sourceDomain: 'arxiv.org',
        sourceUrl: 'https://arxiv.org/list/cs.HC/recent',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_5',
        fileName: 'minimal-studio-hero.jpg',
        ext: 'jpg',
        category: 'image',
        sizeBytes: 3680000,
        downloadedAt: now - 1 * day - 8 * hr,
        websiteId: 'site_unsplash',
        sourceDomain: 'unsplash.com',
        sourceUrl: 'https://unsplash.com/t/architecture',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_6',
        fileName: 'navy-editorial-banner.webp',
        ext: 'webp',
        category: 'image',
        sizeBytes: 1120000,
        downloadedAt: now - 2 * day - 4 * hr,
        websiteId: 'site_unsplash',
        sourceDomain: 'unsplash.com',
        sourceUrl: 'https://unsplash.com/t/architecture',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_7',
        fileName: 'plus-jakarta-sans-variable.zip',
        ext: 'zip',
        category: 'archive',
        sizeBytes: 8450000,
        downloadedAt: now - 3 * day - 1 * hr,
        websiteId: 'site_googlefonts',
        sourceDomain: 'fonts.google.com',
        sourceUrl: 'https://fonts.google.com',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_8',
        fileName: 'release-notes-analytics.csv',
        ext: 'csv',
        category: 'document',
        sizeBytes: 186400,
        downloadedAt: now - 3 * day - 6 * hr,
        websiteId: 'site_github',
        sourceDomain: 'github.com',
        sourceUrl: 'https://github.com/explore',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_9',
        fileName: 'file-system-access-demo.ts',
        ext: 'ts',
        category: 'code',
        sizeBytes: 18400,
        downloadedAt: now - 4 * day - 2 * hr,
        websiteId: 'site_mdn',
        sourceDomain: 'developer.mozilla.org',
        sourceUrl: 'https://developer.mozilla.org/en-US/docs/Web/API',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_10',
        fileName: 'node-v22-lts-x64.msi',
        ext: 'msi',
        category: 'installer',
        sizeBytes: 29800000,
        downloadedAt: now - 5 * day - 1 * hr,
        websiteId: 'site_nodejs',
        sourceDomain: 'nodejs.org',
        sourceUrl: 'https://nodejs.org/en/download',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_11',
        fileName: 'onboarding-walkthrough.mp4',
        ext: 'mp4',
        category: 'media',
        sizeBytes: 14250000,
        downloadedAt: now - 6 * day - 3 * hr,
        websiteId: 'site_figma',
        sourceDomain: 'figma.com',
        sourceUrl: 'https://www.figma.com/community',
        status: 'Completed',
        source: 'sample',
      },
      {
        id: 'dl_12',
        fileName: 'workspace-backup-march.html',
        ext: 'html',
        category: 'code',
        sizeBytes: 642000,
        downloadedAt: now - 10 * day,
        websiteId: 'site_notion',
        sourceDomain: 'notion.so',
        sourceUrl: 'https://www.notion.so',
        status: 'Completed',
        source: 'sample',
      },
    ];

    return { websites, downloads };
  }

  window.WebTrack = window.WebTrack || {};
  window.WebTrack.data = {
    PALETTE,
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
  };
})();
