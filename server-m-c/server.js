const crypto = require("node:crypto");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { WebSocket, WebSocketServer } = require("ws");

const root = path.join(__dirname, "..");
const files = new Map([
  ["/", ["remote-mobile/remote.html", "text/html; charset=utf-8"]],
  ["/remote.js", ["remote-mobile/remote.js", "text/javascript; charset=utf-8"]],
  ["/remote.css", ["remote-mobile/remote.css", "text/css; charset=utf-8"]],
  ["/images/logo.png", ["images/logo.png", "image/png"]],
]);
const commands = new Set(["toggle", "next", "prev", "volup", "voldown"]);
const rooms = new Map();

const hex = (value, size) =>
  typeof value === "string" && value.length === size && /^[0-9a-f]+$/.test(value);

function send(socket, data) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  const file = files.get(req.url.split("?")[0]);
  if (req.method !== "GET" || !file) return res.writeHead(404).end();

  fs.readFile(path.join(root, file[0]), (err, body) => {
    if (err) return res.writeHead(500).end();
    res.writeHead(200, {
      "Content-Type": file[1],
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'self'; connect-src 'self' wss:; frame-ancestors 'none'",
    }).end(body);
  });
});

const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 2048 });

wss.on("connection", socket => {
  let role, id, room;
  let windowStart = Date.now();
  let count = 0;
  const deadline = setTimeout(() => {
    if (!role) socket.close(1008, "Sign-in required");
  }, 5000);

  socket.alive = true;
  socket.on("error", () => socket.terminate());
  socket.on("pong", () => { socket.alive = true; });

  socket.on("close", () => {
    clearTimeout(deadline);
    if (role === "desktop" && rooms.get(id) === room) {
      rooms.delete(id);
      room.phone?.close(1013, "Desktop unavailable");
    } else if (role === "phone" && room.phone === socket) {
      room.phone = null;
    }
  });

  socket.on("message", (raw, binary) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (Date.now() - windowStart >= 1000) {
      windowStart = Date.now();
      count = 0;
    }
    if (++count > 30) return socket.close(1008, "Too many messages");

    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (binary || !msg || typeof msg !== "object" || Array.isArray(msg)) return;

    if (!role && msg.type === "desktop" && hex(msg.key, 64) && hex(msg.phoneKey, 64)) {
      id = crypto.createHash("sha256").update(msg.key).digest("hex");
      role = "desktop";
      const old = rooms.get(id);
      room = { desktop: socket, phoneKey: msg.phoneKey, phone: null, qr: null, status: null };
      rooms.set(id, room);
      old?.phone?.close(1013, "Desktop reconnecting");
      old?.desktop.close(1000);
      return send(socket, { type: "ready", room: id });
    }

    if (!role) {
      const pairing = msg.type === "pair";
      if ((!pairing && msg.type !== "phone") || !hex(msg.room, 64)) {
        return socket.close(1008, "Invalid sign-in");
      }

      id = msg.room;
      room = rooms.get(id);
      if (room?.desktop.readyState !== WebSocket.OPEN) {
        return socket.close(1013, "Desktop unavailable");
      }

      const expected = pairing ? room.qr?.code : room.phoneKey;
      const valid = hex(msg.key, pairing ? 32 : 64) && expected &&
        crypto.timingSafeEqual(Buffer.from(msg.key, "hex"), Buffer.from(expected, "hex"));
      if (!valid || (pairing && room.qr.expiresAt <= Date.now())) {
        return socket.close(1008, "Scan a new QR code");
      }

      if (pairing) {
        room.qr = null;
        send(room.desktop, { type: "paired" });
      }

      role = "phone";
      room.phone?.close(1000, "Phone replaced");
      room.phone = socket;
      send(socket, { type: "ready", ...(pairing ? { key: room.phoneKey } : {}) });
      if (room.status) send(socket, room.status);
      return;
    }

    if (rooms.get(id) !== room) return;

    if (role === "phone") {
      if (room.phone === socket && msg.type === "command" && commands.has(msg.cmd)) {
        send(room.desktop, { type: "command", cmd: msg.cmd });
      }
      return;
    }

    if (msg.type === "pair") {
      room.qr = {
        code: crypto.randomBytes(16).toString("hex"),
        expiresAt: Date.now() + 120_000,
      };
      send(socket, { type: "qr", ...room.qr });
    } else if (msg.type === "status") {
      room.status = {
        type: "status",
        available: msg.available === true,
        playing: msg.playing === true,
      };
      send(room.phone, room.status);
    }
  });
});

setInterval(() => {
  for (const socket of wss.clients) {
    if (socket.readyState !== WebSocket.OPEN) continue;
    if (!socket.alive) {
      socket.terminate();
      continue;
    }
    socket.alive = false;
    socket.ping();
  }
}, 30_000).unref();

server.listen(Number(process.env.PORT || 8080), "0.0.0.0");