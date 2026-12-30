// Multiplayer without a server of our own: the browser of the player who opens a room is the host and applies the room rules; the others are connected to it directly.
// The browsers find each other by room code through the public PeerJS go-between. Only the code and the connection details pass there, never the drive itself.
import type { DataConnection, Peer } from 'peerjs';
import { createRooms, newCode, type Seat } from '../../server/rooms.mjs';

/** The part of a WebSocket that the game uses. */
export interface Line { readonly readyState: number; readonly bufferedAmount: number; send(s: string): void; close(): void }
export interface Ears { message: (m: any) => void; lost: () => void }
const NAME = 'floppa-highway-7-', BEAT = 2000, SILENCE = 12000, FULL = 60000, wait = 9000;
const buffered = (c: DataConnection) => c.dataChannel?.bufferedAmount ?? 0;

/** Watches one connection: a sign of life now and then, and the end is noticed even when the other side just disappears. */
function watch(c: DataConnection, got: (m: unknown) => void, end: () => void) {
  let heard = Date.now(), over = false; const stop = () => { if (over) return; over = true; clearInterval(beat); try { c.close(); } catch { /* already gone */ } end(); };
  const beat = setInterval(() => { if (Date.now() - heard > SILENCE) stop(); else if (c.open) void c.send({ t: 'beat' }); }, BEAT);
  c.on('data', m => { heard = Date.now(); if ((m as { t?: string } | null)?.t !== 'beat') got(m); }); c.on('close', stop); c.on('error', stop); return stop;
}
/** The game takes messages a moment later, as from a real server, so that nobody has to think about calls inside calls. */
const later = (f: () => void) => { queueMicrotask(f); };

/** Opens a room on this computer. 'no' when the go-between can't be reached. */
export async function hostLine(ears: Ears): Promise<Line | 'no'> {
  const { Peer } = await import('peerjs');
  for (let n = 0; n < 5; n++) {
    const code = newCode(), peer = new Peer(NAME + code), ok = await new Promise<'open' | 'taken' | 'no'>(done => { const t = setTimeout(() => done('no'), wait); peer.once('open', () => { clearTimeout(t); done('open'); }); peer.on('error', e => { if (e.type === 'unavailable-id') { clearTimeout(t); done('taken'); } else if (!peer.open) { clearTimeout(t); done('no'); } }); });
    if (ok === 'taken') { peer.destroy(); continue; } if (ok === 'no') { peer.destroy(); return 'no'; }
    const rooms = createRooms(() => code), stops = new Set<() => void>(); let open = true; const me = rooms.connect(m => later(() => { if (open) ears.message(m); }));
    peer.on('connection', c => c.on('open', () => {
      if (stops.size >= 8) { c.close(); return; } const seat: Seat = rooms.connect(m => { const live = (m as { t: string }).t; if (c.open && ((live !== 's' && live !== 'c') || buffered(c) < FULL)) void c.send(m); });
      const stop = watch(c, m => { try { seat.message(m); } catch { /* somebody sent nonsense */ } }, () => { stops.delete(stop); seat.close(); }); stops.add(stop);
    }));
    again(peer); const close = () => { if (!open) return; open = false; window.removeEventListener('pagehide', close); for (const s of [...stops]) s(); peer.destroy(); }; window.addEventListener('pagehide', close);
    return { get readyState() { return open ? 1 : 3; }, bufferedAmount: 0, send: s => { me.message(JSON.parse(s)); }, close };
  }
  return 'no';
}
/** Goes to the room with this code: a line, or why there is none. */
export async function joinLine(code: string, ears: Ears): Promise<Line | 'none' | 'no'> {
  const { Peer } = await import('peerjs'), peer = new Peer();
  const c = await new Promise<DataConnection | 'none' | 'no'>(done => { const t = setTimeout(() => done('no'), wait * 1.5), say = (x: DataConnection | 'none' | 'no') => { clearTimeout(t); done(x); }; peer.on('error', e => say(e.type === 'peer-unavailable' ? 'none' : 'no')); peer.once('open', () => { const c = peer.connect(NAME + code, { reliable: true, serialization: 'json' }); c.on('open', () => say(c)); c.on('error', () => say('no')); }); });
  if (typeof c === 'string') { peer.destroy(); return c; }
  let open = true; const stop = watch(c, m => ears.message(m), () => { const was = open; open = false; window.removeEventListener('pagehide', close); peer.destroy(); if (was) ears.lost(); }), close = () => { open = false; stop(); }; window.addEventListener('pagehide', close);
  return { get readyState() { return open && c.open ? 1 : 3; }, get bufferedAmount() { return buffered(c); }, send: s => { void c.send(JSON.parse(s)); }, close };
}
/** The go-between may drop us while the room is open; then we say hello again, so that friends can still come in. Who is in already doesn't need it. */
function again(peer: Peer) { let t = 1000; peer.on('disconnected', () => { setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, t); t = Math.min(30000, t * 2); }); peer.on('open', () => { t = 1000; }); }
