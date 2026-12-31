# YMusic Remote Privacy Policy

Last updated December 31, 2026

This policy covers the YMusic Remote Chrome extension, the mobile remote at `ymusic-remote.onrender.com`, and the relay that connects them. YMusic Remote uses this information to pair your devices, control YouTube Music playback, and maintain the connection.

## What the devices share

Phone control is off by default. When enabled, the extension looks for tabs at `music.youtube.com` and uses their active and audible states locally to select a player.

- **Pairing credentials.** The extension sends randomly generated desktop and phone keys to the relay. The relay derives a persistent room identifier from the desktop key. The QR code gives the phone that identifier and a single-use code that expires after two minutes. The relay verifies the code and returns a phone key for future connections.
- **Playback status.** While connected, the extension reports whether the player is available and whether it is playing, even if no phone is connected. The relay forwards the latest status to the paired phone when it connects.
- **Remote commands.** The phone sends play/pause, previous track, next track, and volume up or down commands through the relay. The extension applies them to the selected player.

The extension does not send song titles, audio, YouTube passwords, browsing history, or tab URLs to the relay. YMusic Remote does not sell user data or use it for advertising, analytics, or credit decisions.

## Hosting and retention

The mobile page loads over HTTPS. Both devices use encrypted WebSocket connections to the relay, which processes the messages to authenticate devices and route commands.

The relay application keeps the active room, pairing information, and latest playback status in memory. It removes the room when it detects that the desktop connection has closed. The application does not write credentials, commands, or playback status to a database or application logs.

Render hosts the mobile page and relay. Render may process network information such as IP addresses and request timestamps to deliver and secure the service. Infrastructure log retention depends on the hosting plan and configuration. See [Render's privacy policy](https://render.com/privacy) and [logging documentation](https://render.com/articles/how-render-handles-logging-and-observability).

## Local storage and your choices

- **Computer.** Chrome stores the phone control setting and keys in local extension storage. Turn off **Phone control** to disconnect while keeping your pairing. Remove the extension to clear its local storage.
- **Revoke access.** Select **Forget paired phones** to replace the phone key and disconnect existing remotes. Previously paired phones will need a new QR code.
- **Phone.** The mobile browser stores the room identifier, phone key, and last selected volume locally so it can reconnect and remember your setting. Revoking access invalidates the key. To delete the saved data, clear site data for `ymusic-remote.onrender.com` in that browser.

## Contact

For privacy questions, contact the developer through [YMusic Remote on GitHub](https://github.com/mud-alvi/YMusic-Remote/issues). Issues are public. Keep QR codes, pairing links, keys, and personal information private.
