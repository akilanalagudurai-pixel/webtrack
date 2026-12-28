(function () {
  'use strict';

  const { PALETTE, fileCategoryLabel, escapeHtml } = window.WebTrack.data;

  const DONUT_COLORS = [
    PALETTE.navy,
    PALETTE.rose,
    PALETTE.indigo,
    '#6B6D92',
    '#E2C6C6',
    '#4D4F78',
    '#B8A5A5',
  ];

  function buildDailyBuckets(websites, downloads, rangeDays) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets = [];
    const indexByKey = new Map();

    for (let i = rangeDays - 1; i >= 0; i -= 1) {
      const d = new Date(today.getTime() - i * 86400000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = rangeDays <= 7
        ? d.toLocaleDateString(undefined, { weekday: 'short' })
        : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      const fullLabel = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      indexByKey.set(key, buckets.length);
      buckets.push({ key, label, fullLabel, visits: 0, downloads: 0 });
    }

    const toKey = (ts) => {
      const d = new Date(Number(ts));
      if (Number.isNaN(d.getTime())) return '';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    for (const site of websites) {
      const history = Array.isArray(site.visitHistory) && site.visitHistory.length
        ? site.visitHistory
        : [site.lastVisited];
      for (const ts of history) {
        const idx = indexByKey.get(toKey(ts));
        if (idx !== undefined) buckets[idx].visits += 1;
      }
    }

    for (const dl of downloads) {
      const idx = indexByKey.get(toKey(dl.downloadedAt));
      if (idx !== undefined) buckets[idx].downloads += 1;
    }

    return buckets;
  }

  function renderActivityChart(websites, downloads, rangeDays = 7) {
    const buckets = buildDailyBuckets(websites, downloads, rangeDays);
    const width = 680;
    const height = 228;
    const padLeft = 34;
    const padRight = 14;
    const padTop = 16;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const gridSteps = 4;
    const maxVal = Math.max(
      gridSteps,
      ...buckets.map((b) => Math.max(b.visits, b.downloads))
    );
    const stepSize = Math.ceil(maxVal / gridSteps);
    const niceMax = stepSize * gridSteps;

    let gridSvg = '';
    for (let i = 0; i <= gridSteps; i += 1) {
      const val = stepSize * i;
      const y = padTop + plotH - (i / gridSteps) * plotH;
      gridSvg += `
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="rgba(59,59,94,0.12)" stroke-dasharray="${i === 0 ? '' : '3 4'}" />
        <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="rgba(59,59,94,0.68)">${val}</text>
      `;
    }

    const slotW = plotW / buckets.length;
    const barGap = rangeDays > 10 ? 2 : 5;
    const barW = Math.max(4, Math.min(20, (slotW * 0.62 - barGap) / 2));
    const labelEvery = rangeDays > 14 ? 5 : (rangeDays > 7 ? 2 : 1);

    let barsSvg = '';
    buckets.forEach((b, i) => {
      const cx = padLeft + slotW * i + slotW / 2;
      const vH = (b.visits / niceMax) * plotH;
      const dH = (b.downloads / niceMax) * plotH;
      const vY = padTop + plotH - vH;
      const dY = padTop + plotH - dH;
      const showLabel = i % labelEvery === 0 || i === buckets.length - 1;

      barsSvg += `
        <g class="chart-bar-group" data-tip-title="${escapeHtml(b.fullLabel)}" data-tip-visits="${b.visits}" data-tip-downloads="${b.downloads}">
          <rect x="${(cx - slotW / 2).toFixed(1)}" y="${padTop}" width="${slotW.toFixed(1)}" height="${plotH}" fill="transparent" />
          <rect class="bar-visit" x="${(cx - barW - barGap / 2).toFixed(1)}" y="${vY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(vH, b.visits > 0 ? 3 : 0).toFixed(1)}" rx="4" fill="${PALETTE.navy}" />
          <rect class="bar-dl" x="${(cx + barGap / 2).toFixed(1)}" y="${dY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(dH, b.downloads > 0 ? 3 : 0).toFixed(1)}" rx="4" fill="${PALETTE.rose}" />
          ${showLabel ? `<text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="10.5" font-weight="500" fill="rgba(59,59,94,0.78)">${escapeHtml(b.label)}</text>` : ''}
        </g>
      `;
    });

    return `
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Daily visits and downloads chart">
        ${gridSvg}
        ${barsSvg}
      </svg>
    `;
  }

  function renderFileTypeDonut(downloads) {
    const counts = new Map();
    for (const d of downloads) {
      const cat = d.category || 'other';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }

    const entries = Array.from(counts.entries())
      .map(([key, count]) => ({ key, label: fileCategoryLabel(key), count }))
      .sort((a, b) => b.count - a.count);

    const total = downloads.length;
    const size = 168;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 62;
    const strokeW = 22;
    const circ = 2 * Math.PI * radius;

    let arcsSvg = `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="${PALETTE.cream}" stroke-width="${strokeW}" />`;
    if (total > 0) {
      let offset = 0;
      entries.forEach((e, idx) => {
        const seg = (e.count / total) * circ;
        const color = DONUT_COLORS[idx % DONUT_COLORS.length];
        arcsSvg += `
          <circle
            cx="${cx}" cy="${cy}" r="${radius}"
            fill="none"
            stroke="${color}"
            stroke-width="${strokeW}"
            stroke-dasharray="${Math.max(1, seg - 2).toFixed(2)} ${(circ - Math.max(1, seg - 2)).toFixed(2)}"
            stroke-dashoffset="${(-offset).toFixed(2)}"
            transform="rotate(-90 ${cx} ${cy})"
            style="cursor:pointer; transition: stroke-opacity 0.16s ease;"
            data-filter-file-type="${escapeHtml(e.key)}"
          />
        `;
        offset += seg;
      });
    }

    const legendHtml = entries.length
      ? entries.map((e, idx) => `
          <button type="button" class="donut-legend-row" data-filter-file-type="${escapeHtml(e.key)}">
            <span class="donut-dot" style="background:${DONUT_COLORS[idx % DONUT_COLORS.length]}"></span>
            <span class="donut-label">${escapeHtml(e.label)}</span>
            <span class="donut-count">${e.count} · ${Math.round((e.count / total) * 100)}%</span>
          </button>
        `).join('')
      : `<div style="font-size:0.82rem;color:var(--text-muted);text-align:center;">No downloads tracked yet.</div>`;

    return `
      <div class="donut-layout">
        <div class="donut-svg-wrap">
          <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Downloads by file type">
            ${arcsSvg}
          </svg>
          <div class="donut-center">
            <strong>${total}</strong>
            <span>${total === 1 ? 'File' : 'Files'}</span>
          </div>
        </div>
        <div class="donut-legend-list">${legendHtml}</div>
      </div>
    `;
  }

  window.WebTrack = window.WebTrack || {};
  window.WebTrack.charts = {
    renderActivityChart,
    renderFileTypeDonut,
  };
})();
