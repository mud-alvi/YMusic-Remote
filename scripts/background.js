// Background service worker: keeps a WebSocket open to the relay and
// forwards commands to the YouTube Music tab's content script.

let ws = null;
let keepAliveTimer = null;
let lastStatus = null;

function setBadge(text, color) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
}

async function getSettings() {
  const { serverUrl, token } = await chrome.storage.local.get(["serverUrl", "token"]);
  return { serverUrl, token };
}

async function connect() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

  const { serverUrl, token } = await getSettings();
  if (!serverUrl || !token) {
    setBadge("!", "#d33");
    return;
  }

  const url = `${serverUrl}?role=ext&token=${encodeURIComponent(token)}`;
  try {
    ws = new WebSocket(url);
  } catch (e) {
    setBadge("!", "#d33");
    return;
  }

  ws.onopen = () => {
    setBadge("ON", "#2a2");
    // Ping every 20s: WebSocket traffic keeps the MV3 service worker alive.
    clearInterval(keepAliveTimer);
    keepAliveTimer = setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
    }, 20000);
    if (lastStatus) ws.send(JSON.stringify({ type: "status", ...lastStatus }));
  };

  ws.onmessage = async (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!msg.cmd) return;
    const tab = await findMusicTab();
    if (!tab) return;
    chrome.tabs.sendMessage(tab.id, msg).catch(() => {});
  };

  ws.onclose = () => {
    clearInterval(keepAliveTimer);
    setBadge("OFF", "#888");
    ws = null;
  };

  ws.onerror = () => {
    try { ws.close(); } catch {}
  };
}

async function findMusicTab() {
  const tabs = await chrome.tabs.query({ url: "https://music.youtube.com/*" });
  if (!tabs.length) return null;
  // Prefer a tab that is currently making sound
  return tabs.find((t) => t.audible) || tabs[0];
}

// Status updates from the content script get relayed to the phone.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "status") {
    lastStatus = { title: msg.title, artist: msg.artist, playing: msg.playing, volume: msg.volume };
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "status", ...lastStatus }));
    }
  }
  if (msg && msg.type === "reconnect") {
    if (ws) { try { ws.close(); } catch {} }
    ws = null;
    connect();
  }
});

// Reconnect if the socket dropped (alarms are the only reliable timer in MV3)
chrome.alarms.create("reconnect", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "reconnect") connect();
});

chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(connect);
chrome.storage.onChanged.addListener(() => {
  if (ws) { try { ws.close(); } catch {} }
  ws = null;
  connect();
});

connect();
