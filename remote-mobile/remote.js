const storageKey = "ym-remote-phone";
const status = document.getElementById("connection-status");
const playPause = document.getElementById("play-pause");
const volume = document.getElementById("volume");
const buttons = {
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
  volume.disabled = !canControl;
  if (!canControl) resetVolume();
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
      playPause.classList.toggle("playing", Boolean(msg.playing));
      playPause.setAttribute("aria-label", msg.playing ? "Pause" : "Play");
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

function sendCommand(cmd) {
  if (available && socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: "command", cmd }));
  }
}

for (const [id, cmd] of Object.entries(buttons)) {
  document.getElementById(id).onclick = () => sendCommand(cmd);
}

// The relay accepts relative steps only. Pace fast swipes below its message limit.
let position = 0;
let pendingSteps = 0;
let stepTimer;
let wheelTimer;
let wheelDelta = 0;

function sendStep() {
  if (!pendingSteps) {
    stepTimer = null;
    return;
  }
  sendCommand(pendingSteps > 0 ? "volup" : "voldown");
  pendingSteps -= Math.sign(pendingSteps);
  stepTimer = setTimeout(sendStep, 60);
}

function adjustVolume(steps) {
  if (!available || !steps) return;
  pendingSteps = Math.max(-10, Math.min(10, pendingSteps + steps));
  if (!stepTimer) sendStep();
}

function resetVolume() {
  position = 0;
  volume.value = "0";
  volume.setAttribute("aria-valuetext", "Centered");
  if (!available) {
    pendingSteps = 0;
    wheelDelta = 0;
  }
}

volume.addEventListener("input", () => {
  const next = volume.valueAsNumber;
  adjustVolume(next - position);
  position = next;
  volume.setAttribute("aria-valuetext", next + " steps from center");
});
volume.addEventListener("change", resetVolume);
volume.addEventListener("pointercancel", resetVolume);
volume.addEventListener("blur", resetVolume);

volume.parentElement.addEventListener("wheel", event => {
  if (!available || event.ctrlKey || !event.deltaY || volume.matches(":active")) return;
  event.preventDefault();
  clearTimeout(wheelTimer);
  if (wheelDelta * event.deltaY < 0) wheelDelta = 0;
  wheelDelta += event.deltaMode ? Math.sign(event.deltaY) * 80 : event.deltaY;
  if (Math.abs(wheelDelta) >= 80) {
    const direction = -Math.sign(wheelDelta);
    adjustVolume(direction);
    volume.value = String(direction);
    wheelDelta = 0;
  }
  wheelTimer = setTimeout(() => {
    wheelDelta = 0;
    if (!volume.matches(":active")) resetVolume();
  }, 180);
}, { passive: false });

connect();
