'use strict';

const siteCountEl = document.getElementById('siteCount');
const dlCountEl = document.getElementById('dlCount');
const statusTextEl = document.getElementById('statusText');
const syncBtn = document.getElementById('syncBtn');
const openBtn = document.getElementById('openBtn');

function refreshStats() {
  chrome.runtime.sendMessage({ type: 'WEBTRACK_STATS' }, (resp) => {
    if (chrome.runtime.lastError || !resp || !resp.ok) {
      statusTextEl.textContent = 'Check history/downloads permissions.';
      return;
    }
    siteCountEl.textContent = resp.websitesCount;
    dlCountEl.textContent = resp.downloadsCount;
    statusTextEl.textContent = 'Ready · Auto-syncs to open WebTrack tabs';
  });
}

syncBtn.addEventListener('click', () => {
  statusTextEl.textContent = 'Pushing live data to WebTrack…';
  chrome.runtime.sendMessage({ type: 'WEBTRACK_BROADCAST_NOW' }, () => {
    setTimeout(() => {
      refreshStats();
      statusTextEl.textContent = 'Synced live to open WebTrack tabs!';
    }, 650);
  });
});

openBtn.addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({
    url: ['http://127.0.0.1:8765/*', 'http://localhost:8765/*'],
  });
  const existing = tabs[0];
  if (existing && existing.id) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId) await chrome.windows.update(existing.windowId, { focused: true });
    chrome.runtime.sendMessage({ type: 'WEBTRACK_BROADCAST_NOW' });
  } else {
    chrome.tabs.create({ url: 'http://127.0.0.1:8765/index.html' });
  }
});

refreshStats();
