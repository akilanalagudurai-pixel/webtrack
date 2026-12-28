'use strict';

// Automatically connects your local WebTrack dashboard to your real browser history & downloads.
// Runs strictly on localhost, 127.0.0.1, and file:// origins (never on public websites).

function isWebTrackPage() {
  return Boolean(
    document.getElementById('appShell') &&
    document.title &&
    document.title.toLowerCase().includes('webtrack')
  );
}

function sendPong() {
  chrome.runtime.sendMessage({ type: 'WEBTRACK_PING' }, (resp) => {
    if (chrome.runtime.lastError || !resp || !resp.ok) return;
    window.postMessage({
      source: 'WEBTRACK_EXTENSION',
      type: 'PONG',
      payload: { version: resp.version, autoSync: Boolean(resp.autoSync) },
    }, '*');
  });
}

function pushFreshData(reason = 'auto') {
  chrome.runtime.sendMessage({ type: 'WEBTRACK_FETCH' }, (resp) => {
    if (chrome.runtime.lastError || !resp || !resp.ok) return;
    window.postMessage({
      source: 'WEBTRACK_EXTENSION',
      type: 'SYNC_DATA',
      reason,
      payload: resp.payload,
    }, '*');
  });
}

// Listen for requests from the WebTrack web page
window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || typeof event.data !== 'object') return;
  if (event.data.source !== 'WEBTRACK_APP') return;

  if (event.data.type === 'PING') {
    sendPong();
  }

  if (event.data.type === 'REQUEST_SYNC') {
    pushFreshData('manual');
  }
});

// Listen for live real-time pushes from background.js when user visits sites or downloads files
chrome.runtime.onMessage.addListener((message) => {
  if (message && message.type === 'WEBTRACK_LIVE_PUSH' && message.payload && isWebTrackPage()) {
    window.postMessage({
      source: 'WEBTRACK_EXTENSION',
      type: 'SYNC_DATA',
      reason: 'live',
      payload: message.payload,
    }, '*');
  }
});

// Auto-connect and push real browser data immediately when WebTrack opens!
if (isWebTrackPage()) {
  sendPong();
  setTimeout(() => pushFreshData('auto'), 250);
}
