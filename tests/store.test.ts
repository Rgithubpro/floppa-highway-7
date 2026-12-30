import { beforeEach, describe, expect, it } from 'vitest';
import { CARS, ratings, stockBuild, upgradePrice } from '../src/data/cars.ts';
import { COLLECTIONS, FULL_BUILDS, PARTS, type PartKind } from '../src/data/parts.ts';
import { PASS_TIERS, SKILLS } from '../src/data/progress.ts';
import { buildFromCode, buildToCode, newSave, repair, saveFromCode, saveToCode, seal, unseal } from '../src/meta/save.ts';
import * as S from '../src/meta/store.ts';

const totals = (o = {}) => ({ credits: 1000, points: 5000, passes: 10, metres: 12000, seconds: 200, bestScore: 5000, bestCombo: 6, topMph: 151, tiers: { near: 6, close: 3, insane: 1 }, crashes: 1, newBest: true, tunnelPasses: 2, nitroPasses: 1, ...o });
beforeEach(() => { S.save.value = newSave(); });

describe('catalogue', () => {
  it('has only different cars with sane numbers', () => { expect(CARS.filter(c => !c.limited).length).toBeGreaterThanOrEqual(24); expect(CARS.filter(c => c.limited)).toHaveLength(12); expect(new Set(CARS.map(c => c.id)).size).toBe(CARS.length); for (const c of CARS) for (const v of Object.values(ratings(c.spec))) expect(v).toBeGreaterThan(0); });
  it('only refers to parts that exist', () => {
    const has = (k: PartKind, id: string) => expect(PARTS[k].some(p => p.id === id), `${k}:${id}`).toBe(true);
    for (const c of CARS) { const b = stockBuild(c.id); has('paint', b.paint); has('finish', b.finish); has('livery', b.livery); has('paint', b.liveryColor); has('spoiler', b.spoiler); has('wheels', b.wheels); has('rimColor', b.rimColor); has('caliper', b.caliper); has('hood', b.hood); if (b.paint2 !== 'body') has('paint', b.paint2); }
    for (const c of COLLECTIONS) for (const [k, id] of c.parts) has(k, id);
    for (const t of PASS_TIERS) if (t.type === 'part') has(...t.part); for (const s of SKILLS) if (s.part) has(...s.part);
    expect(PASS_TIERS).toHaveLength(30); expect(PASS_TIERS.at(-1)).toEqual({ type: 'car', car: 'suzaku' });
  });
  it('never locks a part away without a way to get it', () => { for (const [kind, list] of Object.entries(PARTS) as [PartKind, (typeof PARTS)['paint']][]) for (const p of list) { const u = p.unlock; if (u?.by === 'pass') { const r = PASS_TIERS[u.tier - 1]; expect(r.type === 'part' && r.part[0] === kind && r.part[1] === p.id, `${kind}:${p.id}`).toBe(true); } if (u?.by === 'skill') { const k = SKILLS.find(s => s.id === u.id); expect(k?.part, `${kind}:${p.id}`).toEqual([kind, p.id]); } } });
});
describe('garage', () => {
  it('refuses what you cannot pay for and charges what you can', () => { expect(S.buyCar('zenith')).toBe(false); S.update(s => { s.credits = 700000; }); expect(S.buyCar('zenith')).toBe(true); expect(S.save.value.credits).toBe(20000); expect(S.save.value.current).toBe('zenith'); expect(S.buyCar('zenith')).toBe(false); });
  it('sells upgrades up to level five', () => { S.update(s => { s.credits = 1e6; }); const top = S.currentSpec.value.topMph; let paid = 0; for (let i = 0; i < 5; i++) { paid += upgradePrice(S.currentCar.value, i); expect(S.buyUpgrade('engine')).toBe(true); } expect(S.buyUpgrade('engine')).toBe(false); expect(S.save.value.credits).toBe(1e6 - paid); expect(S.currentSpec.value.topMph).toBeCloseTo(top * 1.1); });
  it('buys a part once and lets every car use it', () => { S.update(s => { s.credits = 5000; }); expect(S.partState('paint', 'cobalt')).toEqual({ state: 'buy', price: 2500 }); expect(S.buyPart('paint', 'cobalt')).toBe(true); expect(S.partState('paint', 'cobalt').state).toBe('owned'); expect(S.buyPart('paint', 'cobalt')).toBe(false); });
  it('keeps my parts when switching cars, if asked', () => { S.update(s => { s.credits = 1e6; }); S.fit({ paint: 'black', wheels: 'split5' }); S.update(s => { s.keepParts = true; }); S.buyCar('piko'); expect(S.currentBuild.value.paint).toBe('black'); });
  it('sells full builds and collections', () => { S.update(s => { s.credits = 5e6; s.coins = 5000; s.level = 20; }); for (const f of FULL_BUILDS) { expect(S.buyFullBuild(f.id)).toBe(true); expect(S.save.value.current).toBe(f.car); expect(S.missingParts(S.currentBuild.value).list).toHaveLength(0); } for (const c of COLLECTIONS) { expect(S.buyCollection(c.id)).toBe(true); expect(S.buyCollection(c.id)).toBe(false); } });
});
describe('after a drive', () => {
  it('pays credits, fills missions and the pass, and stores the best score', () => { const p = S.finishRun({ mode: 'free', map: 'loop', car: 'miraz', totals: totals() }); expect(p.credits).toBe(1000); expect(S.save.value.credits).toBeGreaterThanOrEqual(3500); expect(S.bestFor('loop', 'free')).toBe(5000); expect(S.passTier.value).toBe(1); expect(S.claimPass(1)).toBe(true); expect(S.claimPass(1)).toBe(false); expect(S.claimPass(2)).toBe(false); expect(S.claimSkill('first')).toBe(true); expect(S.claimSkill('combo12')).toBe(false); });
  it('gives rank points only in ranked, and pays multiplayer like any drive', () => { expect(S.finishRun({ mode: 'ranked', map: 'loop', car: 'miraz', totals: totals({ bestScore: 250000 }) }).rp).toBe(1000); expect(S.save.value.rank.rp).toBe(1000); const c = S.save.value.credits; S.finishRun({ mode: 'multi', map: 'loop', car: 'miraz', totals: totals() }); expect(S.save.value.credits).toBeGreaterThanOrEqual(c + 1000); expect(S.save.value.rank.rp).toBe(1000); });
  it('hands out the daily streak once a day', () => { const d = new Date(2027, 0, 5, 12); S.newDay(d); const c = S.save.value.credits; S.newDay(d); expect(S.save.value.credits).toBe(c); S.newDay(new Date(2027, 0, 6, 12)); expect(S.save.value.streak.count).toBe(2); S.newDay(new Date(2027, 0, 9, 12)); expect(S.save.value.streak.count).toBe(1); });
});
describe('saving', () => {
  it('survives a round trip and repairs damage', () => { S.update(s => { s.driver = 'ŁUKASZ 楼'; s.credits = 42; }); expect(saveFromCode(saveToCode(S.save.value))).toEqual(S.save.value); expect(saveFromCode('nonsense')).toBeNull(); expect(repair({ version: 1, credits: 'x', cars: { zenith: {} }, current: 'nope' } as never).current).toBe('miraz'); expect(repair(null).credits).toBe(2500); });
  it('shares build sheets', () => { const b = { ...stockBuild('kite'), paint: 'violet' }; expect(buildFromCode(buildToCode('kite', b))).toEqual({ car: 'kite', build: b }); expect(buildFromCode('FH7B.!!')).toBeNull(); });
});

describe('payouts', () => {
  it('pays multiplayer drives, once', () => {
    const before = S.save.value.credits; S.checkpoint('a', { credits: 400, xp: 0, metres: 1000 }); expect(S.save.value.credits).toBe(before + 400); S.checkpoint('a', { credits: 400, xp: 0, metres: 1000 }); expect(S.save.value.credits).toBe(before + 400);
    const p = S.finishRun({ id: 'a', mode: 'multi', map: 'loop', car: 'miraz', totals: totals() }), after = S.save.value.credits; expect(p.before).toBe(before); expect(p.after).toBe(after); expect(after).toBeGreaterThanOrEqual(before + 1000); expect(S.save.value.pass.metres).toBe(12000);
    S.finishRun({ id: 'a', mode: 'multi', map: 'loop', car: 'miraz', totals: totals() }); S.checkpoint('a', { credits: 9999, xp: 0, metres: 99999 }); expect(S.save.value.credits).toBe(after); expect(S.save.value.pass.metres).toBe(12000);
  });
  it('survives a reload and notices damage', () => { S.checkpoint('b', { credits: 700, xp: 0, metres: 50 }); const t = seal(S.save.value); expect(unseal(t)!.credits).toBe(S.save.value.credits); expect(unseal(t)!.ledger.b.credits).toBe(700); expect(unseal(t.replace('"credits":', '"credits":9'))).toBeNull(); expect(unseal(JSON.stringify(S.save.value))!.credits).toBe(S.save.value.credits); });
  it('sells limited cars only while they are on the market', () => {
    const now = S.market(), on = now.cars[0], off = CARS.find(c => c.limited && !now.cars.includes(c))!; S.update(s => { s.credits = 9e6; }); expect(S.buyCar(off.id)).toBe(false); expect(S.buyCar(on.id)).toBe(true); expect(S.owns(on.id)).toBe(true); expect(S.save.value.current).toBe(on.id);
    const seen = new Set<string>(); for (let k = 0; k < 3; k++) for (const c of S.market(Date.now() + k * 3 * 864e5).cars) seen.add(c.id); expect(seen.size).toBe(12);
  });
});
