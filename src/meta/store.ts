// All progress lives here. Screens read the signals and call the functions; nothing else changes the save.
import { computed, effect, signal } from '@preact/signals';
import { Rng, clamp, hashString } from '../core/math.ts';
import { isFestive } from '../core/settings.ts';
import type { Build, MapId, ModeId, Settings, UpgradeId } from '../core/types.ts';
import { CARS, type CarInfo, carById, fullName, stockBuild, upgradePrice } from '../data/cars.ts';
import { COLLECTIONS, FULL_BUILDS, PARTS, type Part, type PartKind, canHaveRoofBox, partKey, partOf } from '../data/parts.ts';
import { BAY_KM, BAY_PRICE, type Counter, DAILY_MISSIONS, type Mission, PASS_KM, PASS_TIERS, type PassReward, RANKS, SEASON_DAYS, SKILLS, STREAK, levelReward, rankOf, xpFor } from '../data/progress.ts';
import { type CarSpec, UPGRADE_LEVELS, upgraded } from '../sim/car.ts';
import { DEV_CAR, devMode } from '../game/dev.ts';
import { RULES } from '../sim/scoring.ts';
import type { Totals } from '../sim/session.ts';
import { type Save, buildFromCode, dayKey, load, saveFromCode, store, weekKey } from './save.ts';

export const save = signal<Save>(load());
export const settings = computed(() => save.value.settings);
export const festive = computed(() => isFestive(save.value.settings));
export const currentCar = computed<CarInfo>(() => carById(save.value.current));
export const currentBuild = computed<Build>(() => save.value.cars[save.value.current].build);
export const currentUpgrades = computed(() => save.value.cars[save.value.current].upgrades);
export const currentSpec = computed<CarSpec>(() => upgraded(currentCar.value.spec, currentUpgrades.value));

export interface Toast { id: number; title: string; detail?: string; tone: 'good' | 'info' | 'bad' }
export const toasts = signal<Toast[]>([]); let toastId = 0;
export function toast(title: string, detail?: string, tone: Toast['tone'] = 'info') {
  const t = { id: ++toastId, title, detail, tone }; toasts.value = [...toasts.value.slice(-3), t];
  if (typeof window !== 'undefined') setTimeout(() => { toasts.value = toasts.value.filter(x => x !== t); }, 4200);
}
/** Change the save. The callback gets a private copy, so a screen never sees a half-done change. */
export function update(fn: (s: Save) => void) { const s = structuredClone(save.value); fn(s); save.value = s; }
let pending = 0, written = 0; const write = () => { clearTimeout(pending); pending = 0; written = Date.now(); return store(save.value); };
/** Puts the save away this instant. */
export const flush = () => write();
if (typeof window !== 'undefined') {
  // A change is saved at once, so not even a crash in the next moment loses it. Only a stream of changes, like dragging a slider, waits a little.
  effect(() => { save.value; if (pending) return; if (Date.now() - written > 150) write(); else pending = window.setTimeout(write, 150); });
  window.addEventListener('pagehide', write);
}

export const setSetting = <K extends keyof Settings>(key: K, value: Settings[K]) => update(s => { s.settings[key] = value; });
export const choose = (what: { map?: MapId; mode?: ModeId }) => update(s => { if (what.map && (what.map !== 'bay' || s.bay)) s.map = what.map; if (what.map === 'region') s.mode = 'free'; if (what.mode) { s.mode = what.mode; if (what.mode !== 'free') s.map = 'loop'; } });

// ── money and levels ─────────────────────────────────────────────────────────
function addXp(s: Save, xp: number) {
  s.xp += Math.round(xp);
  while (s.xp >= xpFor(s.level)) { s.xp -= xpFor(s.level); s.level++; const r = levelReward(s.level); s.credits += r.credits; s.coins += r.coins; toast(`LEVEL ${s.level}`, `+${r.credits.toLocaleString('en-US')} CR · +${r.coins} coins`, 'good'); }
}
const pay = (s: Save, price: number, coins = false) => { const k = coins ? 'coins' : 'credits'; if (s[k] < price) return false; s[k] -= price; return true; };
function attempt(price: number, coins: boolean, fn: (s: Save) => void): boolean {
  if (save.value[coins ? 'coins' : 'credits'] < price) { toast(coins ? 'NOT ENOUGH COINS' : 'NOT ENOUGH CREDITS', 'Earn more by driving, missions and the pass', 'bad'); return false; }
  update(s => { pay(s, price, coins); fn(s); }); return true;
}

// ── cars ─────────────────────────────────────────────────────────────────────
export const owns = (car: string) => !!save.value.cars[car];
const give = (s: Save, car: string) => { s.cars[car] ??= { build: stockBuild(car), upgrades: { engine: 0, turbo: 0, tires: 0, nitro: 0 }, metres: 0 }; };
/** The test car is in the garage only while test mode is on. It is never written down as yours. */
export const devCar = () => { const on = devMode.value, has = !!save.value.cars[DEV_CAR]; if (on !== has) update(s => { if (on) give(s, DEV_CAR); else { delete s.cars[DEV_CAR]; if (s.current === DEV_CAR) s.current = 'miraz'; } }); };
export function selectCar(car: string) {
  if (!owns(car)) return;
  update(s => {
    if (s.keepParts && s.current !== car) {      // "Keep my parts": bring the look over, as far as it fits
      const from = s.cars[s.current].build, to = s.cars[car].build;
      s.cars[car].build = { ...from, spoiler: from.spoiler, roofBox: from.roofBox && canHaveRoofBox(car), livery: from.livery, plate: to.plate };
    }
    s.current = car;
  });
}
const MARKET_DAYS = 3;
/** The four limited cars on the market now, and how long they stay. Everybody sees the same ones. */
export const market = (now = Date.now()) => { const len = MARKET_DAYS * 864e5, n = Math.floor(now / len), all = CARS.filter(c => c.limited); return { cars: Array.from({ length: 4 }, (_, i) => all[(n * 4 + i) % all.length]), next: Array.from({ length: 4 }, (_, i) => all[((n + 1) * 4 + i) % all.length]), endsIn: (n + 1) * len - now }; };
/** What stands for sale at a lot today: a different car every day, for exactly the price in the shop. One lot has a limited car from the market. The same for everybody. */
export function saleAt(place: string, day = dayKey()) { let h = 2166136261; for (const c of place + day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; const rare = market(Date.parse(day + 'T12:00:00Z')).cars, special = +place.slice(-1) % 8 === hashString(day) % 8, all = special ? rare : CARS.filter(c => !c.limited && !c.reward && c.price > 0), c = all[h % all.length]; return { car: c.id, price: c.price, limited: !!c.limited }; }
/** Buy the car that stands at a lot. */
export function buyUsed(place: string): boolean { const { car, price } = saleAt(place), s = save.value; if (s.cars[car] || s.credits < price) return false; update(q => { q.credits -= price; give(q, car); }); toast(carById(car).name.join(' ').trim(), `Yours for ${price.toLocaleString('en-US')} CR. It is in your garage.`, 'good'); return true; }
/** Cars hidden in the region: which one stands where. */
export const HIDDEN: Record<string, string> = { hid1: 'brawler_hammer', hid2: 'kite_tsukimi', hid3: 'nordhaus_nacht', hid4: 'zenith_aurora' };
/** The first visit to a place on the region map pays once. A hidden car is yours. */
export function discover(id: string, kind: string, name: string): boolean { if (save.value.found[id]) return false; const pay = kind === 'treasure' ? 5000 : kind === 'photo' ? 1500 : 500, car = HIDDEN[id]; update(s => { s.found[id] = 1; s.credits += pay; if (car) give(s, car); }); toast(car ? `FOUND: ${carById(car).name.join(' ').trim()}` : name.toUpperCase(), car ? 'It is in your garage now' : `Discovered. ${pay.toLocaleString('en-US')} CR`, 'good'); return true; }
/** Best speed at a speed camera, or best time on the climb. Better than before pays. */
export function record(id: string, value: number, low = false): { best: number; pay: number } { const key = `region:${id}`, was = save.value.best[key] ?? 0, better = !was || (low ? value < was : value > was); if (!better) return { best: was, pay: 0 }; const pay = low ? 4000 : Math.round(value * 10 / 50) * 50; update(s => { s.best[key] = value; s.credits += pay; }); return { best: value, pay }; }
export function buyCar(car: string, coins = false): boolean {
  const c = carById(car); if (c.limited && !market().cars.includes(c)) return false; if (owns(car) || c.reward || (coins && !c.coins)) return false;
  const ok = attempt(coins ? c.coins! : c.price, coins, s => { give(s, car); });
  if (ok) { selectCar(car); toast(fullName(c), 'Added to your garage', 'good'); } return ok;
}
/** Cars that can also be earned for nothing: text and whether you have done it. */
export const earnable = (c: CarInfo) => c.also === 'rank' ? { text: `Or reach the ${RANKS[RANKS.length - 1].name} rank`, done: rankOf(save.value.rank.best) >= RANKS.length - 1 } : c.also === 'skills' ? { text: `Or finish all ${SKILLS.length} skill challenges`, done: SKILLS.every(k => save.value.skills[k.id]) } : null;
export function earnCar(car: string): boolean { const c = carById(car); if (owns(car) || !earnable(c)?.done) return false; update(s => give(s, car)); selectCar(car); toast(fullName(c), 'Earned. It is in your garage.', 'good'); return true; }
export function buyUpgrade(id: UpgradeId): boolean {
  const lvl = currentUpgrades.value[id]; if (lvl >= UPGRADE_LEVELS) return false;
  return attempt(upgradePrice(currentCar.value, lvl), false, s => { s.cars[s.current].upgrades[id]++; });
}

// ── parts ────────────────────────────────────────────────────────────────────
const stockHas = (kind: PartKind, id: string) => Object.keys(save.value.cars).some(car => { const st = stockBuild(car) as unknown as Record<string, unknown>; return kind === 'paint' ? [st.paint, st.paint2, st.liveryColor].includes(id) && id !== 'custom' : st[kind] === id; });
export type PartState = { state: 'owned' } | { state: 'buy'; price: number } | { state: 'locked'; reason: string };
export function partState(kind: PartKind, id: string): PartState {
  const s = save.value; if (id === 'body') return { state: 'owned' }; const p = partOf(kind, id);
  if (s.parts[partKey(kind, id)] || stockHas(kind, id)) return { state: 'owned' };
  const u = p.unlock;
  if (u?.by === 'level' && s.level < u.level) return { state: 'locked', reason: `Level ${u.level}` };
  if (u?.by === 'rank') return rankOf(s.rank.best) >= u.tier ? { state: 'owned' } : { state: 'locked', reason: `${RANKS[u.tier].name} rank` };
  if (u?.by === 'skill') return { state: 'locked', reason: SKILLS.find(x => x.id === u.id)?.text ?? 'Skill challenge' };
  if (u?.by === 'pass') return { state: 'locked', reason: `First Light, tier ${u.tier}` };
  return p.price ? { state: 'buy', price: p.price } : { state: 'owned' };
}
export function buyPart(kind: PartKind, id: string): boolean { const st = partState(kind, id); return st.state === 'buy' && attempt(st.price, false, s => { s.parts[partKey(kind, id)] = 1; }); }
export const fit = (patch: Partial<Build>) => update(s => { const c = s.cars[s.current]; c.build = { ...c.build, ...patch }; if (!canHaveRoofBox(s.current)) c.build.roofBox = false; });
export const fitStock = () => update(s => { s.cars[s.current].build = stockBuild(s.current); });
/** Which parts of a build are not owned yet, and what they cost together. */
export function missingParts(b: Partial<Build>): { list: [PartKind, Part][]; price: number; locked: string[] } {
  const list: [PartKind, Part][] = [], locked: string[] = [], seen = new Set<string>();
  const look = (kind: PartKind, id: unknown) => { const key = typeof id === 'boolean' ? (id ? 'on' : 'off') : String(id ?? ''); if (!key || key === 'body' || seen.has(kind + key) || !PARTS[kind].some(p => p.id === key)) return; seen.add(kind + key); const st = partState(kind, key); if (st.state === 'buy') list.push([kind, partOf(kind, key)]); if (st.state === 'locked') locked.push(`${partOf(kind, key).name}: ${st.reason}`); };
  look('paint', b.paint); look('paint', b.paint2); if (b.livery && b.livery !== 'none') look('paint', b.liveryColor);
  for (const k of ['finish', 'livery', 'kit', 'spoiler', 'hood', 'roofBox', 'wheels', 'rimColor', 'caliper', 'headlight', 'tail', 'underglow', 'cabin', 'trim', 'gauges', 'charm', 'pipes', 'flame', 'backfire', 'stitch', 'rim', 'ambient', 'engine', 'exhaust', 'blowoff', 'horn'] as const) look(k, b[k]);
  return { list, price: list.reduce((a, [, p]) => a + p.price, 0), locked };
}
export const saveBuild = (name: string) => update(s => { s.builds = [{ name: name.slice(0, 24) || 'MY BUILD', car: s.current, build: { ...s.cars[s.current].build } }, ...s.builds].slice(0, 12); });
export const deleteBuild = (i: number) => update(s => { s.builds.splice(i, 1); });
/** Fits a complete look. Buys what is missing if you can afford it. */
export function fitBuild(b: Partial<Build>, discount = 1): boolean {
  const m = missingParts(b); if (m.locked.length) { toast('SOME PARTS ARE LOCKED', m.locked[0], 'bad'); return false; }
  const ok = attempt(Math.round(m.price * discount), false, s => { for (const [k, p] of m.list) s.parts[partKey(k, p.id)] = 1; }); if (ok) fit(b); return ok;
}
export const readBuildCode = (code: string) => buildFromCode(code);

export const BUILD_DISCOUNT = 0.7;
export function fullBuildPrice(id: string) {
  const f = FULL_BUILDS.find(x => x.id === id)!, car = carById(f.car), have = owns(f.car);
  const parts = missingParts({ ...f.build }).list.reduce((a, [, p]) => a + p.price, 0);
  return { full: (have ? 0 : car.price) + parts, price: Math.round(((have ? 0 : car.price) + parts) * BUILD_DISCOUNT / 50) * 50, have };
}
export function buyFullBuild(id: string): boolean {
  const f = FULL_BUILDS.find(x => x.id === id); if (!f) return false; const { price } = fullBuildPrice(id), miss = missingParts(f.build);
  const ok = attempt(price, false, s => { give(s, f.car); for (const [k, p] of miss.list) s.parts[partKey(k, p.id)] = 1; const locked = f.build.finish === 'candy' && s.level < 12; s.cars[f.car].build = { ...stockBuild(f.car), ...f.build }; if (locked) s.parts[partKey('finish', 'candy')] = 1; s.current = f.car; });
  if (ok) toast(f.name, 'In your garage and ready to drive', 'good'); return ok;
}
export const ownsCollection = (id: string) => COLLECTIONS.find(x => x.id === id)!.parts.every(([k, p]) => partState(k, p).state === 'owned');
export function buyCollection(id: string): boolean {
  const c = COLLECTIONS.find(x => x.id === id); if (!c || ownsCollection(id)) return false;
  const ok = attempt(c.coins, true, s => { for (const [k, p] of c.parts) s.parts[partKey(k, p)] = 1; }); if (ok) toast(c.name, `${c.parts.length} parts added`, 'good'); return ok;
}

// ── roads ────────────────────────────────────────────────────────────────────
export const bayFree = computed(() => (save.value.stats.metres ?? 0) >= BAY_KM * 1000);
export function unlockBay(): boolean { if (save.value.bay) return true; const ok = attempt(bayFree.value ? 0 : BAY_PRICE, false, s => { s.bay = true; s.map = 'bay'; s.mode = 'free'; }); if (ok) toast('BAYSIDE LINE', 'A new road is open', 'good'); return ok; }

// ── missions, challenges, pass ───────────────────────────────────────────────
export const todaysMissions = (day = dayKey()): Mission[] => { const r = new Rng(hashString('missions' + day)); return DAILY_MISSIONS.map(row => r.pick(row)); };
export const dailySeed = (day = dayKey()) => hashString('daily' + day);
export const dailyCar = (day = dayKey()): CarInfo => new Rng(hashString('car' + day)).pick(CARS.filter(c => !c.limited && c.spec.topMph > 180));
export const missionProgress = (m: Mission) => clamp((save.value.daily.progress[m.counter] ?? 0) / m.goal);
export const skillProgress = (m: Mission) => clamp((save.value.stats[m.counter] ?? 0) / m.goal);
export function claimMission(m: Mission): boolean { const s0 = save.value; if (missionProgress(m) < 1 || s0.daily.claimed.includes(m.id)) return false; update(s => { s.daily.claimed.push(m.id); s.credits += m.credits; s.coins += m.coins ?? 0; addXp(s, 500); }); toast('MISSION DONE', `+${m.credits.toLocaleString('en-US')} CR${m.coins ? ` · +${m.coins} coins` : ''}`, 'good'); return true; }
export function claimSkill(id: string): boolean { const k = SKILLS.find(x => x.id === id); if (!k || skillProgress(k) < 1 || save.value.skills[id]) return false; update(s => { s.skills[id] = 1; s.credits += k.credits; s.coins += k.coins ?? 0; if (k.part) s.parts[partKey(...k.part)] = 1; addXp(s, 1000); }); toast(k.name.toUpperCase(), `+${k.credits.toLocaleString('en-US')} CR${k.part ? ` · ${partOf(...k.part).name}` : ''}`, 'good'); return true; }
export const passTier = computed(() => Math.min(PASS_TIERS.length, Math.floor(save.value.pass.metres / (PASS_KM * 1000))));
export const rewardName = (r: PassReward) => r.type === 'part' ? r.name : r.type === 'car' ? carById(r.car).name.join(' ').trim() : `${r.amount.toLocaleString('en-US')} ${r.type === 'coins' ? 'coins' : 'CR'}`;
export function claimPass(tier: number): boolean {
  const r = PASS_TIERS[tier - 1]; if (!r || tier > passTier.value || save.value.pass.claimed.includes(tier)) return false;
  update(s => { s.pass.claimed.push(tier); if (r.type === 'credits') s.credits += r.amount; else if (r.type === 'coins') s.coins += r.amount; else if (r.type === 'car') give(s, r.car); else s.parts[partKey(...r.part)] = 1; }); toast(`TIER ${tier}`, rewardName(r), 'good'); return true;
}
export const claimable = computed(() => ({
  missions: todaysMissions().filter(m => missionProgress(m) >= 1 && !save.value.daily.claimed.includes(m.id)).length + SKILLS.filter(k => skillProgress(k) >= 1 && !save.value.skills[k.id]).length,
  pass: Array.from({ length: passTier.value }, (_, i) => i + 1).filter(t => !save.value.pass.claimed.includes(t)).length,
}));

// ── the calendar ─────────────────────────────────────────────────────────────
export const season = (now = Date.now()) => { const len = SEASON_DAYS * 864e5, n = Math.floor(now / len); return { number: n, endsIn: (n + 1) * len - now }; };
/** Call at start-up and when returning to the menu: new day, new week, new season, daily streak. */
export function newDay(now = new Date()) {
  const s0 = save.value, day = dayKey(now), week = weekKey(now), sn = season(now.getTime()).number;
  if (s0.daily.day === day && s0.streak.day === day && s0.rank.season === sn) return;
  update(s => {
    if (s.daily.day !== day) s.daily = { ...s.daily, day, progress: {}, claimed: [], best: 0 };
    if (s.daily.week !== week) { s.daily.week = week; s.daily.weekly = {}; }
    if (s.rank.season !== sn) s.rank = { ...s.rank, season: sn, rp: 0 };
    if (s.streak.day !== day) { const y = new Date(now); y.setDate(y.getDate() - 1); s.streak = { day, count: s.streak.day === dayKey(y) ? s.streak.count + 1 : 1 }; const gift = STREAK[(s.streak.count - 1) % STREAK.length]; s.credits += gift; toast(`DAY ${s.streak.count}`, `Daily streak: +${gift.toLocaleString('en-US')} CR`, 'good'); }
  });
}

// ── the end of a drive ───────────────────────────────────────────────────────
export interface RunResult { /** A drive with the test car: pays nothing and counts nowhere. */ test?: boolean; id?: string; mode: ModeId; map: MapId; car: string; totals: Totals; loaner?: boolean }
export interface Payout { before: number; after: number; saved: boolean; credits: number; xp: number; rp: number; rpBefore: number; levelBefore: number; best: boolean; bestBefore: number; weekly: number }
export const bestFor = (map: MapId, mode: ModeId) => save.value.best[`${map}:${mode}`] ?? 0;
export const runXp = (t: Totals) => Math.round(t.points / 25 + t.metres / 20 + t.passes * 10);
/** Pays the difference between what a drive has earned and what it was paid before. */
function pay2(s: Save, id: string, now: { credits: number; xp: number; metres: number }) {
  const p = s.ledger[id] ??= { from: s.credits, credits: 0, xp: 0, metres: 0, at: Date.now(), done: false }; if (p.done) return p;
  const c = Math.max(0, Math.round(now.credits) - p.credits), x = Math.max(0, now.xp - p.xp), m = Math.max(0, now.metres - p.metres); p.credits += c; p.xp += x; p.metres += m; s.credits += c; s.pass.metres += m; if (x) addXp(s, x);
  const old = Object.entries(s.ledger).sort((a, b) => b[1].at - a[1].at).slice(30); for (const [k] of old) delete s.ledger[k]; return p;
}
/** In between: puts what was earned so far in the bank and on disk, in case the tab, the server or the line goes away. */
export function checkpoint(id: string, now: { credits: number; xp: number; metres: number }): boolean { const p = save.value.ledger[id]; if (p?.done) return false; if (!p || Math.round(now.credits) > p.credits || now.metres > p.metres + 1) update(s => { pay2(s, id, now); }); return store(save.value); }
export function finishRun(r: RunResult): Payout {
  const id = r.id ?? `${Date.now()}-${Math.random()}`, t = r.totals, key = `${r.map}:${r.mode}`, before = save.value, bestBefore = before.best[key] ?? 0;
  const out: Payout = { before: before.ledger[id]?.from ?? before.credits, after: before.credits, saved: false, credits: t.credits, xp: runXp(t), rp: 0, rpBefore: before.rank.rp, levelBefore: before.level, best: t.bestScore > bestBefore, bestBefore, weekly: 0 };
  if (before.ledger[id]?.done) return { ...out, best: false, saved: true };       // this drive was settled already
  if (r.mode === 'ranked') out.rp = Math.min(RULES.maxRp, Math.floor(t.bestScore / RULES.pointsPerRp)) - RANKS[rankOf(before.rank.rp)].entry;
  if (r.test) return { ...out, credits: 0, xp: 0, rp: 0, best: false, saved: true };
  if (t.seconds < 3) return { ...out, credits: 0, xp: 0, rp: 0, saved: true };
  update(s => {
    pay2(s, id, { credits: out.credits, xp: out.xp, metres: t.metres }).done = true;
    s.best[key] = Math.max(bestBefore, t.bestScore);
    if (!r.loaner && s.cars[r.car]) s.cars[r.car].metres += t.metres;
    s.rank.rp = Math.max(0, s.rank.rp + out.rp); s.rank.best = Math.max(s.rank.best, s.rank.rp);
    if (r.mode === 'daily') { s.daily.best = Math.max(s.daily.best, t.bestScore); s.daily.weekly[s.daily.day] = Math.max(s.daily.weekly[s.daily.day] ?? 0, t.bestScore); out.weekly = Object.values(s.daily.weekly).reduce((a, b) => a + b, 0); }
    const sum: Partial<Record<Counter, number>> = { passes: t.passes, close: t.tiers.close, insane: t.tiers.insane, metres: t.metres, tunnelPasses: t.tunnelPasses, nitroPasses: t.nitroPasses, drives: 1, daily: r.mode === 'daily' ? 1 : 0, ranked: r.mode === 'ranked' ? 1 : 0, score: t.points };
    const max: Partial<Record<Counter, number>> = { bank: t.bestScore, combo: t.bestCombo, topMph: Math.round(t.topMph) };
    for (const box of [s.stats, s.daily.progress]) { for (const [k, v] of Object.entries(sum) as [Counter, number][]) box[k] = (box[k] ?? 0) + v; for (const [k, v] of Object.entries(max) as [Counter, number][]) box[k] = Math.max(box[k] ?? 0, v); }
    if (t.bestScore > 0) s.runs = [...s.runs, { at: Date.now(), map: r.map, mode: r.mode, car: r.car, score: t.bestScore, passes: t.passes, combo: t.bestCombo, topMph: Math.round(t.topMph) }].sort((a, b) => b.score - a.score).slice(0, 60);
  });
  out.after = save.value.credits; if (out.after > out.before) toast(`${out.before.toLocaleString('en-US')} → +${(out.after - out.before).toLocaleString('en-US')} → ${out.after.toLocaleString('en-US')} CR`, 'Saved', 'good'); out.saved = typeof localStorage === 'undefined' || store(save.value); return out;
}
export function signIn(name: string) { const driver = name.trim().toUpperCase().replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 16); if (!driver) return false; update(s => { s.driver = driver; s.signedIn = true; }); return true; }
export const signOut = () => update(s => { s.driver = 'GUEST DRIVER'; s.signedIn = false; });
export function importSave(code: string): boolean { const s = saveFromCode(code); if (!s) return false; save.value = s; newDay(); return true; }
