# Sintricks: office network (LAN) version

This version runs the whole game on one computer in the office. Everyone on the same network plays through their browser, with about 30 ms of input delay and no internet services involved.

## Run it

- **Windows:** download `Sintricks-office.zip`, unzip it and double-click `Sintricks.exe`. Allow it through Windows Firewall on **Private networks**. The window shows the address players should open (for example `http://192.168.1.20:3000`).
- **From source:** install [Bun](https://bun.sh), then run `bun server.js` in this folder.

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
