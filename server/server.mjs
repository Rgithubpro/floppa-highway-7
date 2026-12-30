// Multiplayer server for Floppa Highway 7: rooms of up to four, a relay for positions and traffic, and the leaderboards.
// It also serves the built game, so one command runs everything:  npm run build && npm start  ->  http://localhost:8787
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createRooms, profile, text } from './rooms.mjs';

const here = dirname(fileURLToPath(import.meta.url)), dist = normalize(process.env.DIST ?? join(here, '..', 'dist')), dataFile = process.env.DATA ?? join(here, 'data', 'boards.json'), PORT = +(process.env.PORT ?? 8787), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
// Files are kept ready in memory, squeezed where that helps, and a browser that already has a file is only told that it is still the same one.
const ready = new Map(), SQUEEZE = new Set(['.html', '.js', '.css', '.json', '.svg', '.glb', '.wasm']), send200 = (q, a, f) => {
  const { mtimeMs, size } = statSync(f), tag = `"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`, kind = extname(f), head = { 'content-type': TYPES[kind] ?? 'application/octet-stream', etag: tag, vary: 'accept-encoding', 'cache-control': f.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' }; if (q.headers['if-none-match'] === tag) { a.writeHead(304, head).end(); return; }
  const small = SQUEEZE.has(kind) && /\bgzip\b/.test(q.headers['accept-encoding'] ?? ''); if (!small) { a.writeHead(200, { ...head, 'content-length': size }); if (q.method === 'HEAD') a.end(); else createReadStream(f).pipe(a); return; }
  let r = ready.get(f); if (r?.tag !== tag) ready.set(f, r = { tag, data: gzipSync(readFileSync(f), { level: 6 }) }); a.writeHead(200, { ...head, 'content-encoding': 'gzip', 'content-length': r.data.length }).end(q.method === 'HEAD' ? undefined : r.data);
};
const http = createServer((q, a) => { let path; try { path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); } catch { a.writeHead(400).end(); return; } let f = join(dist, path); if (f !== dist && !f.startsWith(dist + sep)) { a.writeHead(403).end(); return; } if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html'); if (!existsSync(f)) { a.writeHead(404, { 'content-type': 'text/plain' }).end('Not found. Run "npm run build" first.'); return; } send200(q, a, f); });
const wss = new WebSocketServer({ server: http, maxPayload: 24000 }), rooms = createRooms();
let boards = {}; try { boards = JSON.parse(readFileSync(dataFile, 'utf8')); } catch { /* first start */ } let dirty = false;
setInterval(() => { if (dirty) { dirty = false; mkdirSync(dirname(dataFile), { recursive: true }); writeFileSync(dataFile, JSON.stringify(boards)); } }, 5000).unref();

const send = (c, m) => { if (c.readyState === 1) c.send(JSON.stringify(m)); };
wss.on('connection', c => {
  const seat = rooms.connect(m => send(c, m)); c.alive = true; c.on('pong', () => { c.alive = true; }); c.on('error', () => {}); c.on('close', () => seat.close());
  c.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; } if (seat.message(m)) return;
    switch (m.t) {
      case 'score': { const key = `${['free', 'ranked', 'daily', 'weekly'].includes(m.board) ? m.board : 'free'}:${m.map === 'bay' ? 'bay' : 'loop'}:${text(m.period, 12)}`, score = Math.floor(+m.score); if (!(score > 0 && score < 1e8)) break; const me = profile(m.me), id = text(m.id, 40), list = boards[key] ??= [], old = list.find(x => x.id === id); if (old) { if (old.score >= score) break; Object.assign(old, { score, name: me.name, car: me.car }); } else list.push({ id, name: me.name, car: me.car, score }); list.sort((a, b) => b.score - a.score); list.length = Math.min(list.length, 100); dirty = true; break; }
      case 'board': { const key = `${text(m.board, 8)}:${m.map === 'bay' ? 'bay' : 'loop'}:${text(m.period, 12)}`, id = text(m.id, 40); send(c, { t: 'board', q: m.q, rows: (boards[key] ?? []).slice(0, 50).map((x, i) => ({ rank: i + 1, name: x.name, car: x.car, score: x.score, you: x.id === id, rival: false })) }); break; }
    }
  });
});
setInterval(() => { for (const c of wss.clients) { if (!c.alive) { c.terminate(); continue; } c.alive = false; c.ping(); } }, 20000).unref();
http.listen(PORT, () => console.log(`Floppa Highway 7 server: http://localhost:${PORT}`));
