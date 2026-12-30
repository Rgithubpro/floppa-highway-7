// Online play: rooms, the start signal and the leaderboards. Without a server everything still works, against computer drivers.
import { signal } from '@preact/signals';
import type { Build, MapId } from '../core/types.ts';
import { Rng } from '../core/math.ts';
import { CARS, stockBuild } from '../data/cars.ts';
import { dayKey } from '../meta/save.ts';
import { bestFor, currentBuild, save } from '../meta/store.ts';
import type { Ears, Line } from './peer.ts';

export interface RoomPlayer { id: string; name: string; car: string; build: Build; ready: boolean; host: boolean; bot: boolean; you: boolean; color: string; ping: number }
export interface Room { code: string; kind: 'free' | 'duel'; state: 'lobby' | 'countdown' | 'driving' | 'finished'; players: RoomPlayer[]; seed: number; countdown: number; offline: boolean }
export interface BoardRow { rank: number; name: string; car: string; score: number; you: boolean; rival: boolean }     // rival = computer driver, shown when offline
export type BoardId = 'free' | 'ranked' | 'daily' | 'weekly' | 'cars';
export const PLAYER_COLORS = ['#ffb347', '#5ec8ff', '#ff5e8a', '#8dff6a'];
export const MAX_PLAYERS = 4;
export const room = signal<Room | null>(null);
export const connection = signal<'offline' | 'connecting' | 'online'>('offline');
/** Why the last attempt failed, in words for the player. */
export const netMessage = signal<string | null>(null);
/** The game listens here: a drive starts, a drive was ended by the server, and live data from the others. */
export const link: { start: ((r: Room) => void) | null; end: (() => void) | null; players: ((p: number[][]) => void) | null; traffic: ((c: number[][]) => void) | null } = { start: null, end: null, players: null, traffic: null };

const NAMES = ['KAZE', 'MIDORI', 'TETSU', 'ROOK', 'SABLE', 'OKTA', 'JUNO', 'VESPER', 'HALO', 'BRICK', 'NIMBUS', 'PIXEL', 'TORA', 'WREN', 'COMET', 'ONYX', 'RAMEN', 'DUSK', 'FJORD', 'ZIPPY'];
const profile = () => ({ name: save.value.driver, car: save.value.current, build: currentBuild.value });
const me = (): RoomPlayer => ({ id: 'me', ...profile(), ready: false, host: true, bot: false, you: true, color: PLAYER_COLORS[0], ping: 0 });
const ENV = (import.meta as unknown as { env: Record<string, string | boolean | undefined> }).env;
/** The version on a plain web host (GitHub Pages) has no server: there the players connect to each other. */
export const direct = !!ENV.VITE_DIRECT;
let ws: Line | null = null, trying: Promise<boolean> | null = null, asks = 0; const waiting = new Map<number, (rows: BoardRow[]) => void>();
function address(): string | null { if (direct) return null; if (ENV.VITE_SERVER) return String(ENV.VITE_SERVER); if (ENV.DEV) return `ws://${location.hostname}:8787`; if (!/^https?:$/.test(location.protocol) || /claude/.test(location.hostname)) return null; return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`; }
export const say = (m: unknown) => { if (ws?.readyState === 1 && ws.bufferedAmount < 60000) ws.send(JSON.stringify(m)); };
function hear(m: any) { if (!m || typeof m !== 'object') return; if (m.t === 's') link.players?.(m.p); else if (m.t === 'c') link.traffic?.(m.c); else if (m.t === 'room') { const was = room.value?.state; room.value = m.room; netMessage.value = null; if (m.room.state === 'driving' && was !== 'driving') link.start?.(m.room); } else if (m.t === 'err') netMessage.value = m.text; else if (m.t === 'end') { netMessage.value = m.text; link.end?.(); } else if (m.t === 'board') { waiting.get(m.q)?.(m.rows); waiting.delete(m.q); } }
function lost(text: string) { ws = null; connection.value = 'offline'; if (room.value && !room.value.offline) { room.value = null; netMessage.value = text; link.end?.(); } }
/** Straight to another player, without a server. Each try replaces the one before; null means that this one was replaced or called off. */
let tries = 0; async function straight(open: (ears: Ears) => Promise<Line | 'none' | 'no'>): Promise<Line | null | 'none' | 'no'> { hangUp(); const n = ++tries; connection.value = 'connecting'; let l: Line | 'none' | 'no'; try { l = await open({ message: m => { if (n === tries) hear(m); }, lost: () => { if (n === tries) lost('The host left or the connection was lost.'); } }); } catch { l = 'no'; } if (n !== tries) { if (typeof l === 'object') l.close(); return null; } if (typeof l === 'object') { ws = l; connection.value = 'online'; } else connection.value = 'offline'; return l; }
function hangUp() { tries++; const l = ws; ws = null; if (direct) l?.close(); }
function connect(): Promise<boolean> {
  if (direct) return Promise.resolve(false); if (ws?.readyState === 1) return Promise.resolve(true); if (trying) return trying; const url = address(); if (!url) return Promise.resolve(false); connection.value = 'connecting';
  return trying = new Promise<boolean>(done => {
    let s: WebSocket; const finish = (ok: boolean) => { trying = null; connection.value = ok ? 'online' : 'offline'; if (!ok) ws = null; done(ok); }; try { s = ws = new WebSocket(url); } catch { finish(false); return; } const late = setTimeout(() => s.close(), 2500); s.onopen = () => { clearTimeout(late); finish(true); };
    s.onclose = () => { clearTimeout(late); if (trying) finish(false); else if (ws === s) lost('The connection was lost.'); };
    s.onmessage = e => { try { hear(JSON.parse(e.data)); } catch { /* not for us */ } };
  });
}
export async function hostRoom(kind: Room['kind'] = 'free'): Promise<boolean> { if (direct) { const p = await import('./peer.ts'), l = await straight(p.hostLine); if (l && typeof l === 'object') { say({ t: 'host', kind, me: profile() }); return true; } if (l === null) return false; netMessage.value = 'Rooms can’t be reached right now, so you drive against computer drivers.'; } else if (await connect()) { say({ t: 'host', kind, me: profile() }); return true; } room.value = { code: 'BOTS', kind, state: 'lobby', players: [me()], seed: 1, countdown: 0, offline: true }; addBot(); addBot(); return true; }
export async function joinRoom(code: string): Promise<boolean> { const c = code.trim().toUpperCase(); if (c.length !== 4) { netMessage.value = 'A room code has four characters.'; return false; } if (direct) { if (room.value?.code === c) return true; if (online()) say({ t: 'leave' }); const p = await import('./peer.ts'); netMessage.value = 'Looking for the room…'; const l = await straight(ears => p.joinLine(c, ears)); if (l === null) return false; if (typeof l === 'string') { room.value = null; await hostRoom(); netMessage.value = l === 'none' ? 'There is no room with that code. This is a new room of your own.' : 'Your network or theirs doesn’t let the two of you connect. This is a new room of your own.'; return false; } } else if (!await connect()) { netMessage.value = 'No server found. You can still drive against computer drivers.'; return false; } say({ t: 'join', code: c, me: profile() }); return true; }
const online = () => !!room.value && !room.value.offline;
export function leaveRoom() { if (online()) say({ t: 'leave' }); if (direct) { hangUp(); connection.value = 'offline'; } room.value = null; netMessage.value = null; }
export function setReady(on: boolean) { if (online()) say({ t: 'ready', on }); else patch(r => { for (const p of r.players) if (p.you) p.ready = on; }); }
export function setKind(kind: Room['kind']) { if (online()) say({ t: 'kind', kind }); else patch(r => { r.kind = kind; }); }
export function addBot() { const n = room.value?.players.length ?? 1, used = new Set(room.value?.players.map(p => p.name)), free = NAMES.filter(x => !used.has(x)), stock = CARS.filter(x => !x.limited), c = stock[Math.floor(Math.random() * stock.length)], bot = { name: free[Math.floor(Math.random() * free.length)], car: c.id, build: stockBuild(c.id) }; if (online()) say({ t: 'bot', me: bot }); else patch(r => { if (r.players.length < MAX_PLAYERS) r.players.push({ id: 'bot' + Math.random().toString(36).slice(2, 7), ...bot, ready: true, host: false, bot: true, you: false, color: PLAYER_COLORS.find(k => !r.players.some(p => p.color === k)) ?? PLAYER_COLORS[n % 4], ping: 0 }); }); }
export function removeBot(id: string) { if (online()) say({ t: 'bot', remove: id }); else patch(r => { r.players = r.players.filter(p => p.id !== id || !p.bot); }); }
/** Host only. Starts the drive for everyone in the room. */
export function startRoom() { if (online()) { say({ t: 'start' }); return; } patch(r => { r.state = 'driving'; r.seed = Math.floor(Math.random() * 2 ** 31); }); if (room.value) link.start?.(room.value); }
/** Your drive is over: back to the lobby. */
export function finished() { if (online()) say({ t: 'done' }); else patch(r => { r.state = 'lobby'; }); }

const week = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d); }, period = (b: BoardId) => (b === 'daily' ? dayKey() : b === 'weekly' ? week() : 'all');
export async function submitScore(mode: string, map: MapId, car: string, score: number) { if (score < 1 || !save.value.signedIn || !await connect()) return; const p = { ...profile(), car, build: {} }; for (const board of (mode === 'free' ? ['free', 'weekly'] : mode === 'ranked' || mode === 'daily' ? [mode, 'weekly'] : []) as BoardId[]) say({ t: 'score', board, map, period: period(board), id: save.value.id, me: p, score }); }
/** The server's board if there is one; otherwise your own score between computer drivers, the same ones all day. */
export async function leaderboard(board: BoardId, map: MapId = 'loop'): Promise<{ rows: BoardRow[]; online: boolean }> {
  const s = save.value; if (board === 'cars') return { online: true, rows: [...s.runs].sort((a, b) => b.score - a.score).slice(0, 50).map((r, i) => ({ rank: i + 1, name: `${r.mode === 'free' ? 'Free Drive' : r.mode === 'ranked' ? 'Ranked' : r.mode === 'daily' ? 'Daily Race' : 'Multiplayer'} · ${new Date(r.at).toLocaleDateString()}`, car: r.car, score: r.score, you: true, rival: false })) };
  let people: BoardRow[] = []; if (await connect()) { const q = ++asks, rows = await new Promise<BoardRow[] | null>(done => { waiting.set(q, done); setTimeout(() => done(null), 2500); say({ t: 'board', q, board, map, period: period(board), id: s.id }); }); if (rows && rows.length >= 8) return { rows, online: true }; if (rows) people = rows; }
  let h = 0; for (const c of board + map + period(board)) h = (h * 31 + c.charCodeAt(0)) >>> 0; const r = new Rng(h), top = { free: 96000, ranked: 52000, daily: 41000, weekly: 78000 }[board], rows: BoardRow[] = NAMES.map((name, i) => ({ rank: 0, name, car: CARS[r.int(CARS.length)].id, score: Math.round(top * 0.8 ** i * r.range(0.88, 1.08)), you: false, rival: true })), mine = bestFor(map, board === 'weekly' ? 'free' : board); rows.push(...people); if (mine > 0 && !people.some(x => x.you)) rows.push({ rank: 0, name: s.driver, car: s.current, score: mine, you: true, rival: false }); rows.sort((a, b) => b.score - a.score); rows.forEach((x, i) => { x.rank = i + 1; }); return { rows, online: false };
}
function patch(fn: (r: Room) => void) { if (room.value) { const r = structuredClone(room.value); fn(r); room.value = r; } }
