// The rules of the rooms: who is in, who is host, who may send what. The server uses this for everybody; without a server the browser of the player who opens the room does (src/net/peer.ts).
const MAX = 4, COLORS = ['#ffb347', '#5ec8ff', '#ff5e8a', '#8dff6a'], LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
export const text = (v, n) => String(v ?? '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, n);
const build = b => { if (!b || typeof b !== 'object') return {}; const o = {}; for (const [k, v] of Object.entries(b).slice(0, 30)) if (typeof v === 'string') o[text(k, 16)] = text(v, 24); else if (typeof v === 'number' && Number.isFinite(v)) o[text(k, 16)] = Math.max(0, Math.min(1, v)); else if (typeof v === 'boolean') o[text(k, 16)] = v; return o; };
export const profile = m => ({ name: text(m?.name, 16) || 'DRIVER', car: text(m?.car, 16) || 'miraz', build: build(m?.build) });
const shown = (r, you) => ({ code: r.code, kind: r.kind, state: r.state, seed: r.seed, countdown: 0, offline: false, players: r.players.map(p => ({ id: p.id, name: p.name, car: p.car, build: p.build, ready: p.ready, host: p.id === r.host, bot: !!p.bot, you: p.id === you, color: p.color, ping: 0 })) });
const color = r => COLORS.find(k => !r.players.some(p => p.color === k)) ?? COLORS[0];

/** `code` gives the code for a new room. */
export function createRooms(code = newCode) {
  const rooms = new Map(); let ids = 0;
  const tell = r => { for (const p of r.players) if (p.link) p.link.send({ t: 'room', room: shown(r, p.id) }); }, others = (r, c, m) => { for (const p of r.players) if (p.link && p.link !== c) p.link.send(m); };
  const leave = c => { const r = c.room; c.room = null; if (!r) return; const was = r.host === c.id; r.players = r.players.filter(p => p.id !== c.id); const people = r.players.filter(p => p.link); if (!people.length) { rooms.delete(r.code); return; } if (was) { r.host = people[0].id; if (r.state === 'driving') { r.state = 'lobby'; r.players.forEach(p => { p.ready = !!p.bot; }); for (const p of people) p.link.send({ t: 'end', text: 'The host left, so this drive is over.' }); } } tell(r); };
  /** One player comes in. `send` brings a message to them. */
  return { connect(send) {
    const c = { id: 'p' + ++ids, room: null, send }; let budget = 60, last = Date.now();
    return { id: c.id, close: () => leave(c), /** False if this message is not about rooms. */ message(m) {
      const now = Date.now(); budget = Math.min(120, budget + (now - last) * 0.06); last = now; if (--budget < 0 || !m || typeof m !== 'object') return true; const r = c.room, host = r && r.host === c.id;
      switch (m.t) {
        case 'host': { leave(c); let k; do k = code(); while (rooms.has(k)); const n = { code: k, kind: m.kind === 'duel' ? 'duel' : 'free', state: 'lobby', seed: 1, host: c.id, players: [] }; n.players.push({ id: c.id, link: c, ready: false, color: COLORS[0], ...profile(m.me) }); rooms.set(k, n); c.room = n; tell(n); break; }
        case 'join': { const n = rooms.get(String(m.code ?? '').toUpperCase().slice(0, 4)); if (!n) { send({ t: 'err', text: 'There is no room with that code.' }); break; } if (n === r) break; if (n.state === 'driving') { send({ t: 'err', text: 'That room is already driving. Try again in a moment.' }); break; } if (n.players.length >= MAX) { const bot = n.players.findIndex(p => p.bot); if (bot < 0) { send({ t: 'err', text: 'That room is full.' }); break; } n.players.splice(bot, 1); } leave(c); n.players.push({ id: c.id, link: c, ready: false, color: color(n), ...profile(m.me) }); c.room = n; tell(n); break; }
        case 'leave': leave(c); break;
        case 'ready': if (r) { r.players.find(p => p.id === c.id).ready = !!m.on; tell(r); } break;
        case 'me': if (r && r.state === 'lobby') { Object.assign(r.players.find(p => p.id === c.id), profile(m.me)); tell(r); } break;
        case 'kind': if (host) { r.kind = m.kind === 'duel' ? 'duel' : 'free'; tell(r); } break;
        case 'bot': if (host && r.state === 'lobby') { if (m.remove) r.players = r.players.filter(p => !(p.bot && p.id === m.remove)); else if (r.players.length < MAX) r.players.push({ id: 'b' + ++ids, bot: true, ready: true, color: color(r), ...profile(m.me) }); tell(r); } break;
        case 'start': if (host && r.state === 'lobby') { r.state = 'driving'; r.seed = Math.floor(Math.random() * 2 ** 31); tell(r); } break;
        case 'done': if (r && r.state === 'driving') { r.players.find(p => p.id === c.id).ready = false; if (host) r.state = 'lobby'; tell(r); } break;
        case 's': if (r && r.state === 'driving' && Array.isArray(m.p) && m.p.length <= MAX) others(r, c, { t: 's', p: m.p.filter(x => Array.isArray(x) && x.length <= 12 && (x[0] === c.id || (host && r.players.some(b => b.bot && b.id === x[0])))) }); break;
        case 'c': if (host && r.state === 'driving' && Array.isArray(m.c) && m.c.length <= 80) others(r, c, { t: 'c', c: m.c }); break;
        default: return false;
      }
      return true;
    } };
  } };
}
