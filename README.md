# Sintricks

An online maze battle for up to 5 players, in a single HTML file. No install and no accounts.

## Play

- **Online:** turn on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root), then open the Pages link.
- **Offline copy:** download `index.html` and open it in any modern browser.

One player clicks **Host a game** and shares the 5-letter room code (or the invite link). Everyone else clicks **Join** and types the code.

## Rules

- Arrow keys or WASD to move (swipe on a phone).
- Pellets are worth 10 points.
- There are 8 power pellets. One powers you up for 5 seconds and comes back 10 seconds after being eaten. While powered up, pellets are worth double (20 points), and catching a player who isn't powered up eats them for 20 points. Eaten players respawn after 3 seconds, with a countdown in the side panel. Players without power pass straight through each other.
- Rounds last 3 minutes or until the pellets run out.
- Only the top scorer of each round enters a name and goes on the leaderboard (top 10).

## How it works

The host's browser runs the game. Players first try to connect straight to the host (peer to peer, through PeerJS). If that doesn't open within about 6 seconds, which often happens between different networks such as office Wi-Fi and mobile data, they connect through a free public relay server instead (MQTT over secure WebSockets, through HiveMQ or EMQX). Mixed groups work fine. The leaderboard is saved in the host's browser. If the host closes their tab, the game ends for everyone.
