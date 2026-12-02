const storageKey = "ym-remote-phone";
const status = document.getElementById("connection-status");
const playPause = document.getElementById("play-pause");
const buttons = {
  "volume-up": "volup",
  "volume-down": "voldown",
  previous: "prev",
  next: "next",
  "play-pause": "toggle",
};

let socket;
let available = false;
let retryDelay = 1000;

const pairing = new URLSearchParams(location.hash.slice(1));
const scannedRoom = pairing.get("room");
const scannedCode = pairing.get("code");

if (location.hash) history.replaceState(null, "", location.pathname);

let credentials;
try {
  credentials = scannedRoom && scannedCode
    ? { type: "pair", room: scannedRoom, key: scannedCode }
    : JSON.parse(localStorage.getItem(storageKey));
} catch {
  credentials = null;
}

function show(message, canControl = false) {
  status.textContent = message;
  available = canControl;
  for (const id of Object.keys(buttons)) {
    document.getElementById(id).disabled = !canControl;
  }
}

function connect() {
  if (!credentials) {
    show("Scan the QR code from the Chrome extension.");
    return;
  }

  const url = new URL("/ws", location.origin);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const current = new WebSocket(url);
  socket = current;
  show("Connecting…");

  current.onopen = () => current.send(JSON.stringify(credentials));

  current.onmessage = event => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }

    if (msg?.type === "ready") {
      retryDelay = 1000;
      if (msg.key && credentials.type === "pair") {
        credentials = { type: "phone", room: credentials.room, key: msg.key };
        try {
          localStorage.setItem(storageKey, JSON.stringify(credentials));
        } catch {
          // Controls still work in this tab when browser storage is unavailable.
        }
      }
      show("Connected. Checking YouTube Music…");
    } else if (msg?.type === "status") {
      playPause.textContent = msg.playing ? "❚❚" : "▶";
      show(msg.available ? "Connected" : "Open YouTube Music on your computer.", msg.available);
    }
  };

  current.onclose = event => {
    if (event.code === 1008) {
      credentials = null;
      try { localStorage.removeItem(storageKey); } catch {}
      show("Pairing expired or was revoked. Scan a new QR code.");
      return;
    }

    if (event.code === 1000 && event.reason === "Phone replaced") {
      show("This remote was opened on another phone or tab.");
      return;
    }

    show("Phone control is off or the computer is offline. Retrying…");
    setTimeout(connect, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 10_000);
  };
}

for (const [id, cmd] of Object.entries(buttons)) {
  document.getElementById(id).onclick = () => {
    if (available && socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "command", cmd }));
    }
  };
}

connect();