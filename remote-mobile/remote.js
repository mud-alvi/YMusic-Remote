
const params = new URLSearchParams(window.location.search);
const TOKEN = params.get("token");

const protocol = location.protocol === "https:" ? "wss:" : "ws:";

const socket = new WebSocket(
    `${protocol}//${location.host}/?role=phone&token=${encodeURIComponent(TOKEN)}`
);

socket.onopen = () => {
    console.log("Connected to relay server");
};

socket.onmessage = (event) => {
    const data = JSON.parse(event.data);

    console.log("Received:", data);

    if (data.type === "status") {
        document.getElementById("play-pause").textContent =
            data.playing ? "❚❚" : "▶";
    }
};

socket.onclose = (event) => {
    console.log("Disconnected:", event.reason);
};

socket.onerror = (error) => {
    console.error("WebSocket error:", error);
};

function sendCommand(command) {
    if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({
            cmd: command
        }));
    }
}

// Connect HTML buttons to commands

document.getElementById("volume-up").onclick =
    () => sendCommand("volup");

document.getElementById("volume-down").onclick =
    () => sendCommand("voldown");

document.getElementById("previous").onclick =
    () => sendCommand("prev");

document.getElementById("next").onclick =
    () => sendCommand("next");

document.getElementById("play-pause").onclick =
    () => sendCommand("toggle");
