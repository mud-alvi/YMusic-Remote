// Content script on music.youtube.com: performs the actual actions.

const $ = (sel) => document.querySelector(sel);

function getVideo() {
  return $("video");
}

function isPlaying() {
  const v = getVideo();
  return !!v && !v.paused;
}

function clickPlayPause() {
  const btn = $("#play-pause-button");
  if (btn) btn.click();
}

function setVolume(percent) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  // Use the player's own volume slider so YouTube Music keeps the value
  const slider = $("#volume-slider");
  if (slider) {
    slider.value = clamped;
    slider.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const v = getVideo();
  if (v) v.volume = clamped / 100;
}

function getVolume() {
  const v = getVideo();
  return v ? Math.round(v.volume * 100) : 0;
}

const STEP = 10;

function handle(msg) {
  switch (msg.cmd) {
    case "play":
      if (!isPlaying()) clickPlayPause();
      break;
    case "pause":
      if (isPlaying()) clickPlayPause();
      break;
    case "toggle":
      clickPlayPause();
      break;
    case "next":
      $(".next-button")?.click();
      break;
    case "prev":
      $(".previous-button")?.click();
      break;
    case "volup":
      setVolume(getVolume() + STEP);
      break;
    case "voldown":
      setVolume(getVolume() - STEP);
      break;
    case "volume":
      if (typeof msg.value === "number") setVolume(msg.value);
      break;
    case "mute":
      setVolume(0);
      break;
    case "unmute":
      setVolume(Math.max(getVolume(), 50));
      break;
  }
  setTimeout(sendStatus, 300);
}

function sendStatus() {
  const title = $("ytmusic-player-bar .title")?.textContent?.trim() || "";
  const artist = $("ytmusic-player-bar .byline")?.textContent?.trim() || "";
  chrome.runtime
    .sendMessage({ type: "status", title, artist, playing: isPlaying(), volume: getVolume() })
    .catch(() => {});
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.cmd) handle(msg);
});

// Report status periodically so the phone stays in sync
setInterval(sendStatus, 2000);
sendStatus();
