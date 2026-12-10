const RELAY_ORIGIN = "https://ymusic-remote.onrender.com/";
const MUSIC_URL = "https://music.youtube.com/*";
const RETRY_ALARM = "remote-reconnect";
const COMMANDS = new Set(["toggle", "next", "prev", "volup", "voldown"]);

let settings;
let socket = null;
let room = null;
let qr = null;
let retryTimer;
let statusTimer;
let pingTimer;
let lastStatus;
let pendingChange = Promise.resolve();

function randomKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

const initialized = (async () => {
  const { remote } = await chrome.storage.local.get("remote");
  settings = remote ?? { enabled: false, key: randomKey(), phoneKey: randomKey() };
  if (!remote) await chrome.storage.local.set({ remote: settings });
})();

function send(current, message) {
  if (socket === current && current?.readyState === WebSocket.OPEN) {
    current.send(JSON.stringify(message));
  }
}

function resetConnection() {
  const old = socket;
  socket = null;
  room = qr = null;
  lastStatus = undefined;
  clearTimeout(retryTimer);
  clearInterval(statusTimer);
  clearInterval(pingTimer);
  old?.close();
}

async function findMusicTab() {
  const tabs = await chrome.tabs.query({ url: MUSIC_URL });
  return tabs.find(tab => tab.audible) ?? tabs.find(tab => tab.active) ?? tabs[0];
}

async function reportStatus(current) {
  let playback;
  try {
    const tab = await findMusicTab();
    if (tab?.id != null) {
      playback = await chrome.tabs.sendMessage(tab.id, { type: "remote-status" });
    }
  } catch {
    // The tab may still be loading or may have closed.
  }

  if (socket !== current || !settings.enabled) return;
  const status = {
    type: "status",
    available: playback?.available === true,
    playing: playback?.playing === true,
  };
  const key = `${status.available}/${status.playing}`;
  if (key !== lastStatus) {
    lastStatus = key;
    send(current, status);
  }
}

async function deliverCommand(current, cmd) {
  try {
    const tab = await findMusicTab();
    if (settings.enabled && socket === current && tab?.id != null) {
      await chrome.tabs.sendMessage(tab.id, { cmd });
    }
  } catch {
    // The next status check will reflect the current tab.
  }
}

async function connect() {
  await initialized;
  if (!settings.enabled || socket) return;

  const url = new URL("/ws", RELAY_ORIGIN);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const current = new WebSocket(url);
  socket = current;

  current.onopen = () => {
    send(current, { type: "desktop", key: settings.key, phoneKey: settings.phoneKey });
  };

  current.onmessage = event => {
    if (socket !== current || !settings.enabled) return;
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }

    switch (msg?.type) {
      case "ready":
        room = msg.room;
        send(current, { type: "pair" });
        reportStatus(current);
        statusTimer = setInterval(() => reportStatus(current), 2000);
        pingTimer = setInterval(() => send(current, { type: "ping" }), 20_000);
        break;
      case "qr":
        qr = { code: msg.code, expiresAt: msg.expiresAt };
        break;
      case "paired":
        qr = null;
        break;
      case "command":
        if (COMMANDS.has(msg.cmd)) deliverCommand(current, msg.cmd);
        break;
    }
  };

  current.onclose = () => {
    if (socket !== current) return;
    resetConnection();
    if (settings.enabled) retryTimer = setTimeout(connect, 4000);
  };
}

function viewState() {
  let pairUrl = null;
  if (room && qr?.expiresAt > Date.now()) {
    const url = new URL("/", RELAY_ORIGIN);
    url.hash = new URLSearchParams({ room, code: qr.code }).toString();
    pairUrl = url.href;
  }
  return { enabled: settings.enabled, connected: Boolean(room), pairUrl };
}

async function handlePopup({ action, value }) {
  await initialized;

  if (action === "enable" || action === "forget") {
    const change = pendingChange.then(async () => {
      const next = action === "forget"
        ? { ...settings, phoneKey: randomKey() }
        : { ...settings, enabled: value === true };

      await chrome.storage.local.set({ remote: next });
      settings = next;
      resetConnection();
      if (settings.enabled) await connect();
    });
    pendingChange = change.catch(() => {});
    await change;
  } else if (action === "new-code" && room) {
    qr = null;
    send(socket, { type: "pair" });
  }

  return viewState();
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.source !== "popup" || sender.url !== chrome.runtime.getURL("popup/hello.html")) return;
  handlePopup(msg).then(reply, () => reply({ error: "Could not update remote control" }));
  return true;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("popup/hello.html") });
  }
});

chrome.alarms.create(RETRY_ALARM, { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === RETRY_ALARM) connect();
});
chrome.runtime.onStartup.addListener(connect);
connect();