// Relay: phones send commands, the extension receives them,
// the extension sends status back to phones.
//   TOKEN=yoursecret node server.js
// Serves the phone page at / so you only need to open one URL on your phone.

const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;
const TOKEN = process.env.TOKEN;
if (!TOKEN) {
  console.error("Set a TOKEN first, e.g.  TOKEN=mysecret node server.js");
  process.exit(1);
}

const ALLOWED_CMDS = new Set(["play", "pause", "toggle", "next", "prev", "volup", "voldown", "volume", "mute", "unmute"]);


const ROOT = path.join(__dirname, "..");

const FILES = {
    "/": [
        "remote-mobile/remote.html",
        "text/html"
    ],
    "/remote.css": [
        "remote-mobile/remote.css",
        "text/css"
    ],
    "/remote.js": [
        "remote-mobile/remote.js",
        "application/javascript"
    ],
    "/images/logo.png": [
        "images/logo.png",
        "image/png"
    ]
};

const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");

    const file = FILES[url.pathname];

    if (!file) {
        res.writeHead(404);
        return res.end("File not found");
    }

    fs.readFile(path.join(ROOT, file[0]), (err, data) => {
        if (err) {
            res.writeHead(500);
            return res.end("Unable to load file");
        }

        res.writeHead(200, {
            "Content-Type": file[1]
        });

        res.end(data);
    });
});


const wss = new WebSocketServer({ server });

let lastStatus = null;

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, "http://x");
  if (url.searchParams.get("token") !== TOKEN) return ws.close(1008, "bad token");

  const role = url.searchParams.get("role");
  if (role !== "phone" && role !== "ext") return ws.close(1008, "bad role");
  ws.role = role;
  ws.isAlive = true;
  ws.on("pong", () => (ws.isAlive = true));

  console.log(`[+] ${role} connected`);

  // Give a newly connected phone the latest known status right away
  if (role === "phone" && lastStatus) ws.send(JSON.stringify(lastStatus));

  ws.on("message", (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    if (role === "phone") {
      // Only forward known commands to the extension
      if (!ALLOWED_CMDS.has(msg.cmd)) return;
      const out = { cmd: msg.cmd };
      if (msg.cmd === "volume") {
        if (typeof msg.value !== "number") return;
        out.value = msg.value;
      }
      broadcast("ext", out);
    } else {
      // Extension -> phones: status updates only (ignore pings)
      if (msg.type === "status") {
        lastStatus = msg;
        broadcast("phone", msg);
      }
    }
  });

  ws.on("close", () => console.log(`[-] ${role} disconnected`));
});

function broadcast(toRole, obj) {
  const payload = JSON.stringify(obj);
  for (const c of wss.clients) {
    if (c.readyState === 1 && c.role === toRole) c.send(payload);
  }
}

// Drop dead connections (phones that went to sleep, etc.)
setInterval(() => {
  for (const c of wss.clients) {
    if (!c.isAlive) { c.terminate(); continue; }
    c.isAlive = false;
    c.ping();
  }
}, 30000);

server.listen(PORT, () => console.log(`Relay listening on :${PORT}`));
