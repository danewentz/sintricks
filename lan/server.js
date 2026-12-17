// Sintricks office-network (LAN) server.
// Runs the whole game and serves the page. Players open http://<this-computer>:3000
import html from './index.html' with { type: 'text' };
import { networkInterfaces } from 'os';
import { readFileSync, writeFileSync } from 'fs';
import { join as pjoin, dirname } from 'path';

const VERSION = '3.1';
const W = 41, H = 23, ROUND = Number(process.env.SINTRICKS_ROUND) || 180, POWER = 5, PP_RESPAWN = 10, MAXP = 5;
const COLN = ['Teal', 'Lime', 'Sky', 'Pink', 'Orange'];
const DIRS = [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 0 }];
const SPAWN = [{ x: 5, y: 5 }, { x: 35, y: 5 }, { x: 5, y: 17 }, { x: 35, y: 17 }, { x: 20, y: 11 }];
const PPOS = [{ x: 1, y: 1 }, { x: 39, y: 1 }, { x: 1, y: 21 }, { x: 39, y: 21 }, { x: 13, y: 11 }, { x: 27, y: 11 }, { x: 19, y: 1 }, { x: 21, y: 21 }];

// Where to keep the leaderboard: next to the .exe when compiled, next to this file otherwise.
const compiled = import.meta.dir.includes('$bunfs') || import.meta.dir.includes('~BUN');
const BASE = process.env.SINTRICKS_DATA || (compiled ? dirname(process.execPath) : import.meta.dir);
const LBFILE = pjoin(BASE, 'sintricks-leaderboard.json');
const LB_URL = process.env.LEADERBOARD_URL || '';  // optional Firebase Realtime Database URL (cloud version)

const clean = n => String(n == null ? '' : n).replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').trim().slice(0, 16);
const okId = j => typeof j === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(j);

/* ---------- state ---------- */
let map = null, pel = null, left = 0, pp = [], phase = 'lobby', tm = 0, round = 0;
let P = [null, null, null, null, null], names = COLN.slice(), award = null, endInfo = null;
let evLog = [], evId = 0, evq = [], order = [];
let lb = loadLb();
const clients = new Set();          // every open socket (players and watchers)
const slotOf = new Map();           // socket -> slot (-1 = watching)
const sockOf = [null, null, null, null, null];
const idOf = [null, null, null, null, null];
const recent = {};                  // player id -> {slot, score, round, name, until}

// Optional: keep the leaderboard in a Firebase Realtime Database (used by the cloud version).
const tidyLb = a => (Array.isArray(a) ? a : a && typeof a === 'object' ? Object.values(a) : [])
  .filter(e => e && typeof e.s === 'number' && typeof e.n === 'string').map(e => ({ n: clean(e.n) || 'Player', s: Math.max(0, e.s | 0), c: Math.abs(e.c | 0) % 5, d: Math.max(0, Math.floor(Number(e.d) || 0)) }))
  .sort((x, y) => y.s - x.s).slice(0, 10);
async function pullLb() {
  if (!LB_URL) return;
  try { const r = await fetch(LB_URL); if (r.ok) { lb = tidyLb(await r.json()); send(null, { t: 'lb', lb }); } } catch (e) { console.log('  (Could not load the leaderboard: ' + e.message + ')'); }
}
async function pushLb(entry) {
  try {
    let cur = [];
    try { const r = await fetch(LB_URL); if (r.ok) cur = tidyLb(await r.json()); } catch (e) {}
    const key = e => e.n + '|' + e.s + '|' + e.d;
    const seen = new Set(cur.map(key));
    for (const e of [...lb, entry]) if (e && !seen.has(key(e))) { cur.push(e); seen.add(key(e)); }
    lb = tidyLb(cur);
    await fetch(LB_URL, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(lb) });
    send(null, { t: 'lb', lb });
  } catch (e) { console.log('  (Could not save the leaderboard: ' + e.message + ')'); }
}
function loadLb() {
  if (LB_URL) return [];
  try { const a = JSON.parse(readFileSync(LBFILE, 'utf8')); return Array.isArray(a) ? a.filter(e => e && typeof e.s === 'number').slice(0, 10) : []; }
  catch (e) { return []; }
}
function saveLb(entry) { if (LB_URL) { pushLb(entry); return; } try { writeFileSync(LBFILE, JSON.stringify(lb, null, 1)); } catch (e) { console.log('  (Could not save the leaderboard file: ' + e.message + ')'); } }

/* ---------- maze ---------- */
function genMaze() {
  const R = Math.random, CW = 10, CH = 11, N = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const g = Array.from({ length: H }, () => Array(W).fill('#'));
  const seen = Array.from({ length: CH }, () => Array(CW).fill(0));
  const st = [[0, 0]]; seen[0][0] = 1; g[1][1] = '.';
  while (st.length) {
    const [cx, cy] = st[st.length - 1];
    const nb = N.filter(([dx, dy]) => { const x = cx + dx, y = cy + dy; return x >= 0 && y >= 0 && x < CW && y < CH && !seen[y][x]; });
    if (!nb.length) { st.pop(); continue; }
    const [dx, dy] = nb[R() * nb.length | 0], nx = cx + dx, ny = cy + dy;
    seen[ny][nx] = 1; g[1 + 2 * cy + dy][1 + 2 * cx + dx] = '.'; g[1 + 2 * ny][1 + 2 * nx] = '.'; st.push([nx, ny]);
  }
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
    const x = 1 + 2 * cx, y = 1 + 2 * cy;
    const ok = N.filter(([dx, dy]) => { const nx = cx + dx, ny = cy + dy; return ny >= 0 && ny < CH && nx >= 0 && (nx < CW || cx === CW - 1); });
    const shut = ok.filter(([dx, dy]) => g[y + dy][x + dx] === '#');
    const open = ok.length - shut.length;
    if (shut.length && (open <= 1 || R() < .12)) { const [dx, dy] = shut[R() * shut.length | 0]; g[y + dy][x + dx] = '.'; }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < 20; x++) g[y][40 - x] = g[y][x];
  for (let y = 1; y < H; y += 2) if (R() < .3) g[y][20] = '.';
  g[11][20] = '.'; g[11][0] = '.'; g[11][W - 1] = '.';
  for (let y = 2; y < H - 2; y += 2) for (let x = 2; x < W - 2; x += 2)
    if (g[y][x] === '#' && g[y - 1][x] !== '#' && g[y + 1][x] !== '#' && g[y][x - 1] !== '#' && g[y][x + 1] !== '#') g[y][x] = '.';
  return g.map(r => r.join(''));
}
function buildRound() {
  map = genMaze(); pel = new Uint8Array(W * H); left = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sp = SPAWN.some(q => q.x === x && q.y === y) || PPOS.some(q => q.x === x && q.y === y);
    if (map[y][x] === '.' && x > 0 && x < W - 1 && !sp) { pel[y * W + x] = 1; left++; }
  }
  pp = PPOS.map(q => ({ x: q.x, y: q.y, on: true, rt: 0 }));
}
const wall = (c, r) => { if (!map || r < 0 || r >= H) return true; c = (c % W + W) % W; return map[r][c] === '#'; };
const rev = (a, b) => a && b && a.x === -b.x && a.y === -b.y;

/* ---------- movement ---------- */
function step(e, dist, choose) {
  let guard = 0;
  while (dist > 1e-6 && guard++ < 40) {
    const cx = Math.round(e.x), cy = Math.round(e.y);
    if (Math.abs(e.x - cx) < 1e-4 && Math.abs(e.y - cy) < 1e-4) { e.x = cx; e.y = cy; choose(e, cx, cy); if (!e.dir) return; }
    const d = e.dir; if (!d) return;
    const rem = d.x ? (d.x > 0 ? Math.floor(e.x + 1e-4) + 1 - e.x : e.x - (Math.ceil(e.x - 1e-4) - 1))
                    : (d.y > 0 ? Math.floor(e.y + 1e-4) + 1 - e.y : e.y - (Math.ceil(e.y - 1e-4) - 1));
    const s = Math.min(dist, rem);
    e.x += d.x * s; e.y += d.y * s; dist -= s;
    if (e.x < -.5) e.x += W; else if (e.x > W - .5) e.x -= W;
  }
}
function pChoose(p, cx, cy) {
  if (p.want && !wall(cx + p.want.x, cy + p.want.y)) p.dir = p.want;
  else if (p.dir && wall(cx + p.dir.x, cy + p.dir.y)) p.dir = null;
}
function steer(slot, di) {
  const p = P[slot]; if (!p) return;
  const d = DIRS[di];
  if (!p.alive) { p.queued = d; return; }
  p.want = d; if (rev(d, p.dir)) p.dir = d;
}
function spawnP(p) { const s = SPAWN[p.slot]; Object.assign(p, { x: s.x, y: s.y, dir: null, want: p.queued || null, queued: null, alive: true, deadT: 0, inv: 1.5, power: 0 }); }
function newPlayer(slot) { P[slot] = { slot, score: 0 }; spawnP(P[slot]); }

/* ---------- rules ---------- */
function tick(dt) {
  if (phase === 'count') { tm -= dt; if (tm <= 0) { phase = 'play'; tm = ROUND; evq.push(['go']); } }
  else if (phase === 'play') tm = Math.max(0, tm - dt);
  const move = phase !== 'count';
  for (const p of P) {
    if (!p) continue;
    if (!p.alive) { p.deadT -= dt; if (p.deadT <= 0) spawnP(p); continue; }
    if (p.inv > 0) p.inv -= dt;
    if (p.power > 0) p.power -= dt;
    if (move) step(p, (p.power > 0 ? 7.2 : 6.4) * dt, pChoose);
    if (phase === 'play') eat(p);
  }
  if (phase === 'play') {
    for (const q of pp) if (!q.on) { q.rt -= dt; if (q.rt <= 0) q.on = true; }
    const L = P.filter(p => p && p.alive);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (!a.alive || !b.alive) continue;
      let dx = Math.abs(a.x - b.x); dx = Math.min(dx, W - dx);
      if (dx * dx + (a.y - b.y) ** 2 > .5) continue;
      if (a.power > 0 && b.power <= 0 && b.inv <= 0) gobble(a, b);
      else if (b.power > 0 && a.power <= 0 && a.inv <= 0) gobble(b, a);
    }
    if (left <= 0 || tm <= 0) endRound();
  }
  if (phase === 'end' && award) { award.t -= dt; if (award.t <= 0) saveName(null); }
}
function eat(p) {
  const c = (Math.round(p.x) % W + W) % W, r = Math.round(p.y), i = r * W + c;
  if (pel[i]) { pel[i] = 0; left--; p.score += p.power > 0 ? 20 : 10; }
  for (const q of pp) if (q.on && q.x === c && q.y === r) { q.on = false; q.rt = PP_RESPAWN; p.power = POWER; p.score += 50; evq.push(['pow', p.slot]); }
}
function gobble(a, b) {
  a.score += 20; b.alive = false; b.deadT = 3; b.power = 0;
  evq.push(['eat', a.slot, b.slot, +b.x.toFixed(2), +b.y.toFixed(2)]);
}
function startRound() {
  round++; buildRound();
  P.forEach(p => { if (p) { p.score = 0; spawnP(p); } });
  phase = 'count'; tm = 3; award = null; endInfo = null;
  send(null, { t: 'map', map, r: round });
}
function endRound() {
  phase = 'end';
  const ranked = P.filter(Boolean).sort((a, b) => b.score - a.score);
  const w = ranked[0] && ranked[0].score > 0 ? ranked[0] : null;
  award = w ? { slot: w.slot, score: w.score, t: 60 } : null;
  endInfo = { w: w ? w.slot : -1, s: w ? w.score : 0, sc: ranked.map(p => [p.slot, p.score]), saved: !w, name: '' };
}
function saveName(n) {
  if (!award) return;
  const a = award, nm = clean(n) || names[a.slot] || COLN[a.slot];
  award = null;
  const entry = { n: nm, s: a.score, c: a.slot, d: Date.now() };
  lb.push(entry);
  lb.sort((x, y) => y.s - x.s); lb = lb.slice(0, 10);
  saveLb(entry);
  if (P[a.slot]) names[a.slot] = nm;
  if (endInfo) { endInfo.saved = true; endInfo.name = nm; }
  send(null, { t: 'lb', lb });
}

/* ---------- players coming and going ---------- */
function ctrlSlot() { return order.find(s => P[s]) ?? -1; }
function join(ws, id) {
  if (slotOf.has(ws) && slotOf.get(ws) >= 0) return;
  // same id already connected (e.g. two tabs sharing an id): drop the old socket's claim
  const dup = idOf.indexOf(id);
  if (dup >= 0 && sockOf[dup] && sockOf[dup] !== ws) { const old = sockOf[dup]; leave(old, true); try { old.close(4000, 'replaced'); } catch (e) {} }
  const back = recent[id] && recent[id].until > Date.now() ? recent[id] : null;
  delete recent[id];
  let slot = back && !P[back.slot] ? back.slot : P.findIndex(p => !p);
  if (slot < 0) { slotOf.set(ws, -1); sendTo(ws, { t: 'you', you: -1 }); return; }
  slotOf.set(ws, slot); sockOf[slot] = ws; idOf[slot] = id;
  newPlayer(slot); names[slot] = COLN[slot];
  if (back && back.round === round) { P[slot].score = back.score; if (back.name) names[slot] = back.name; }
  order = order.filter(s => s !== slot); order.push(slot);
  evq.push(['join', slot]);
  sendTo(ws, { t: 'you', you: slot });
  console.log(`  ${names[slot]} joined (${P.filter(Boolean).length}/${MAXP} players)`);
}
function leave(ws, quiet) {
  const slot = slotOf.get(ws); slotOf.delete(ws);
  if (slot == null || slot < 0 || sockOf[slot] !== ws) return;
  const p = P[slot], id = idOf[slot];
  if (id) recent[id] = { slot, score: p ? p.score : 0, round, name: COLN.includes(names[slot]) ? '' : names[slot], until: Date.now() + 90000 };
  const nm = names[slot];
  sockOf[slot] = null; idOf[slot] = null; P[slot] = null; names[slot] = COLN[slot];
  order = order.filter(s => s !== slot);
  if (award && award.slot === slot) saveName(null);
  if (!quiet) console.log(`  ${nm} left (${P.filter(Boolean).length}/${MAXP} players)`);
}
function onMessage(ws, d) {
  if (!d || typeof d !== 'object') return;
  const slot = slotOf.get(ws);
  if (d.t === 'hello') { if (okId(d.id)) join(ws, d.id); return; }
  if (slot == null || slot < 0) return;
  if (d.t === 'dir' && Number.isInteger(d.d) && d.d >= 0 && d.d < 4) steer(slot, d.d);
  else if (d.t === 'name' && award && award.slot === slot) saveName(d.n);
  else if (d.t === 'start' && slot === ctrlSlot() && (phase === 'lobby' || phase === 'end')) startRound();
}

/* ---------- network ---------- */
function sendTo(ws, m) { try { ws.send(JSON.stringify(m)); } catch (e) {} }
function send(_, m) { const s = JSON.stringify(m); for (const ws of clients) { try { ws.send(s); } catch (e) {} } }
function pelHex() { let s = ''; for (let i = 0; i < W * H; i += 4) s += ((pel[i] | 0) | (pel[i + 1] | 0) << 1 | (pel[i + 2] | 0) << 2 | (pel[i + 3] | 0) << 3).toString(16); return s; }
function state() {
  const m = {
    t: 's', ph: phase, tm: +tm.toFixed(2), r: round, ctrl: ctrlSlot(), n: P.filter(Boolean).length,
    pl: P.filter(Boolean).map(p => [p.slot, +p.x.toFixed(3), +p.y.toFixed(3), p.dir ? DIRS.indexOf(p.dir) : -1, p.score, +Math.max(0, p.power).toFixed(1), p.alive ? 1 : 0, p.inv > 0 ? 1 : 0, p.alive ? 0 : +Math.max(0, p.deadT).toFixed(1)]),
    pb: pelHex(), pp: pp.map(q => q.on ? 1 : 0), nm: names, ev: evLog
  };
  if (phase === 'end' && endInfo) m.end = endInfo;
  return m;
}
function lanAddresses(port) {
  const out = [];
  for (const list of Object.values(networkInterfaces())) for (const a of list || [])
    if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push(`http://${a.address}:${port}`);
  return out;
}

let server = null, port = Number(process.env.PORT) || 3000;
for (let tries = 0; tries < 10 && !server; tries++) {
  try {
    server = Bun.serve({
      port, hostname: '0.0.0.0',
      fetch(req, srv) {
        const url = new URL(req.url);
        if (url.pathname === '/ws') return srv.upgrade(req) ? undefined : new Response('Expected a WebSocket', { status: 400 });
        if (url.pathname === '/' || url.pathname === '/index.html')
          return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
        return new Response('Not found', { status: 404 });
      },
      websocket: {
        idleTimeout: 30,
        open(ws) {
          clients.add(ws);
          sendTo(ws, { t: 'welcome', v: VERSION, map, r: round, lb, addrs: lanAddresses(port) });
        },
        message(ws, raw) { if (raw.length > 2000) return; let d; try { d = JSON.parse(raw); } catch (e) { return; } onMessage(ws, d); },
        close(ws) { clients.delete(ws); leave(ws); }
      }
    });
  } catch (e) { port++; }
}
if (!server) { console.log('Could not start: ports 3000-3009 are all in use.'); process.exit(1); }

buildRound();
pullLb();
if (LB_URL) setInterval(() => { if (clients.size) pullLb(); }, 120000);
let last = performance.now(), pubT = 0;
setInterval(() => {
  const now = performance.now(); let el = Math.min(1, (now - last) / 1000); last = now;
  while (el > 1e-4) { const dt = Math.min(.02, el); el -= dt; tick(dt); }
  if (evq.length) { for (const e of evq) evLog.push([++evId, ...e]); evLog = evLog.slice(-16); evq = []; }
  pubT += 1;
  if (pubT >= 2) { pubT = 0; if (clients.size) send(null, state()); }   // ~30 updates a second
}, 16);

const addrs = lanAddresses(port);
console.log(`
  SINTRICKS office server (version ${VERSION}) is running.

  Players on the same network open:
${addrs.length ? addrs.map(a => '     ' + a).join('\n') : '     (no network found: check that this computer is on Wi-Fi or a cable)'}
  On this computer you can also use  http://localhost:${port}

  Keep this window open while you play. Close it to stop the game.
  Leaderboard: ${LB_URL ? 'Firebase database' : LBFILE}
`);
if (!process.env.SINTRICKS_NO_BROWSER) {
  try {
    const url = `http://localhost:${port}`;
    if (process.platform === 'win32') Bun.spawn(['cmd', '/c', 'start', '', url]);
    else if (process.platform === 'darwin') Bun.spawn(['open', url]);
    else Bun.spawn(['xdg-open', url]);
  } catch (e) {}
}

// Export a test hook (used by the automated tests only).
globalThis.__sintricks = { get P() { return P; }, set P(v) { P = v; }, tick, steer, eat, gobble, endRound, saveName, startRound, buildRound, genMaze, wall,
  get pel() { return pel; }, get left() { return left; }, set left(v) { left = v; }, get pp() { return pp; }, get map() { return map; },
  get phase() { return phase; }, set phase(v) { phase = v; }, get tm() { return tm; }, set tm(v) { tm = v; }, get award() { return award; }, set award(v) { award = v; },
  get lb() { return lb; }, set lb(v) { lb = v; }, get endInfo() { return endInfo; }, get names() { return names; }, get round() { return round; }, set round(v) { round = v; },
  newPlayer, spawnP, join, leave, recent, SPAWN, PPOS, DIRS, W, H, POWER, ROUND, port: () => port, LBFILE };
