# Sintricks: office network (LAN) version

This version runs the whole game on one computer in the office. Everyone on the same network plays through their browser, with about 30 ms of input delay and no internet services involved.

## Run it

- **Windows:** download `Sintricks-office.zip`, unzip it and double-click `Sintricks.exe`. Allow it through Windows Firewall on **Private networks**. The window shows the address players should open (for example `http://192.168.1.20:3000`).
- **From source:** install [Bun](https://bun.sh), then run `bun server.js` in this folder.

## Cloud version (Google Cloud Run, Johannesburg)

Runs the same server online in Johannesburg, so anyone can play from any network with about 20–40 ms of delay. The leaderboard is stored in the project's Firebase Realtime Database (shared with the online version).

1. In the Firebase console, upgrade the project to the **Blaze** (pay as you go) plan and set a budget alert. Light use stays within Cloud Run's free allowance.
2. Open [Google Cloud Shell](https://console.cloud.google.com/home/dashboard?project=sintricks-c8bef&cloudshell=true) and run:
   ```bash
   git clone https://github.com/danewentz/sintricks.git
   bash sintricks/lan/deploy-cloudrun.sh
   ```
3. When it finishes it prints the game link, like `https://sintricks-xxxxx.africa-south1.run.app`.

To update after a change: in Cloud Shell, `cd sintricks && git pull && bash lan/deploy-cloudrun.sh`.

Notes: the service runs as a single instance (`--max-instances 1`) because the game state lives in memory. Cloud Run closes connections after 60 minutes; players reconnect automatically within a second and keep their colour and score. When nobody has played for a while the server sleeps, and the first visitor waits a few seconds while it wakes.

## Build the .exe

```bash
bun build server.js --compile --minify --target=bun-windows-x64-baseline --outfile Sintricks.exe
```

For a Mac, use `--target=bun-darwin-arm64` (Apple silicon) or `--target=bun-darwin-x64` (Intel).

## How it works

- `server.js` is the game: maze, movement, scoring, power-ups, rounds and leaderboard. It serves `index.html` and talks to browsers over a WebSocket at `/ws`, sending about 30 updates a second.
- Up to 5 players. Extra visitors watch, and can join when a place frees up.
- The first player to join starts each round. If they leave, the next player takes over.
- Players who refresh or briefly lose connection get their colour, score and name back (the ID is kept per browser tab).
- The leaderboard (top 10, one entry per round winner) is saved to `sintricks-leaderboard.json` next to the program.
- Settings (environment variables): `PORT` (default 3000; tries the next 9 if busy), `SINTRICKS_DATA` (leaderboard folder), `SINTRICKS_NO_BROWSER=1` (don't open a browser on start).
