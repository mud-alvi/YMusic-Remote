const enabled = document.getElementById("enabled");
const status = document.getElementById("status");
const canvas = document.getElementById("qr");
const newCode = document.getElementById("new-code");
const forget = document.getElementById("forget");

let busy = false;
let reading = false;
let displayedLink = null;

function renderQr(link) {
  canvas.hidden = !link;
  if (!link || link === displayedLink) return;

  const code = qrcode(0, "M");
  code.addData(link);
  code.make();

  const size = code.getModuleCount();
  const cell = 4;
  const margin = 4;
  canvas.width = canvas.height = (size + margin * 2) * cell;
  const context = canvas.getContext("2d");

  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (code.isDark(row, col)) {
        context.fillRect((col + margin) * cell, (row + margin) * cell, cell, cell);
      }
    }
  }

  displayedLink = link;
}

function render(state) {
  enabled.checked = state.enabled;
  enabled.disabled = false;
  newCode.disabled = !state.connected;
  forget.disabled = false;

  if (!state.enabled) {
    status.textContent = "Phone control is off.";
  } else if (!state.connected) {
    status.textContent = "Connecting to the relay…";
  } else if (state.pairUrl) {
    status.textContent = "Scan with your phone camera. The code expires in two minutes.";
  } else {
    status.textContent = "Ready. Choose New QR code to pair a phone.";
  }

  renderQr(state.pairUrl);
}

async function update(action = "get", value) {
  if (action === "get" && (busy || reading)) return;
  reading = true;

  try {
    const result = await chrome.runtime.sendMessage({ source: "popup", action, value });
    if (!result || result.error) throw new Error(result?.error);

    if (action !== "get" || !busy) render(result);
  } catch {
    status.textContent = "Couldn’t update phone control. Try reopening the popup.";
  } finally {
    reading = false;
  }
}

async function change(action, value) {
  if (busy) return;
  busy = true;
  enabled.disabled = newCode.disabled = forget.disabled = true;
  try {
    await update(action, value);
  } finally {
    busy = false;
  }
  await update();
}

enabled.onchange = () => change("enable", enabled.checked);
newCode.onclick = () => change("new-code");
forget.onclick = () => change("forget");

update();
setInterval(update, 750);