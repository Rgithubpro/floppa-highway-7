import type { PartKind } from './parts.ts';

export type Counter = 'passes' | 'close' | 'insane' | 'metres' | 'bank' | 'combo' | 'topMph' | 'tunnelPasses' | 'nitroPasses' | 'drives' | 'daily' | 'ranked' | 'score';
export interface Mission { id: string; text: string; counter: Counter; goal: number; mode: 'sum' | 'max'; credits: number; coins?: number }
/** Three of these each day, one from each row, picked by the date. */
export const DAILY_MISSIONS: readonly (readonly Mission[])[] = [
  [
    { id: 'd1', text: 'Score 40 near misses', counter: 'passes', goal: 40, mode: 'sum', credits: 1500 }, { id: 'd2', text: 'Drive 15 kilometres', counter: 'metres', goal: 15000, mode: 'sum', credits: 1500 },
    { id: 'd3', text: 'Finish 4 drives', counter: 'drives', goal: 4, mode: 'sum', credits: 1500 }, { id: 'd4', text: 'Reach 150 mph', counter: 'topMph', goal: 150, mode: 'max', credits: 1500 },
  ], [
    { id: 'd5', text: 'Score 15 close calls', counter: 'close', goal: 15, mode: 'sum', credits: 2500 }, { id: 'd6', text: 'Bank 15,000 points in one go', counter: 'bank', goal: 15000, mode: 'max', credits: 2500 },
    { id: 'd7', text: 'Pass 10 cars in a tunnel', counter: 'tunnelPasses', goal: 10, mode: 'sum', credits: 2500 }, { id: 'd8', text: 'Drive today’s Daily Race', counter: 'daily', goal: 1, mode: 'sum', credits: 2500 },
  ], [
    { id: 'd9', text: 'Reach a ×12 combo', counter: 'combo', goal: 12, mode: 'max', credits: 5000, coins: 15 }, { id: 'd10', text: 'Score 8 insane passes', counter: 'insane', goal: 8, mode: 'sum', credits: 5000, coins: 15 },
    { id: 'd11', text: 'Bank 60,000 points in one go', counter: 'bank', goal: 60000, mode: 'max', credits: 5000, coins: 15 }, { id: 'd12', text: 'Score 12 near misses on nitro', counter: 'nitroPasses', goal: 12, mode: 'sum', credits: 5000, coins: 15 },
  ],
];
/** Skill challenges: done once, kept forever. Some unlock a part. */
export const SKILLS: readonly (Mission & { name: string; part?: [PartKind, string] })[] = [
  { id: 'first', name: 'First blood', text: 'Score your first near miss', counter: 'passes', goal: 1, mode: 'sum', credits: 500 },
  { id: 'combo5', name: 'Warm-up', text: 'Reach a ×5 combo', counter: 'combo', goal: 5, mode: 'max', credits: 1500 },
  { id: 'combo12', name: 'Unbroken', text: 'Reach a ×12 combo', counter: 'combo', goal: 12, mode: 'max', credits: 5000, coins: 25, part: ['finish', 'flip'] },
  { id: 'insane10', name: 'Paper thin', text: 'Score 10 insane passes', counter: 'insane', goal: 10, mode: 'sum', credits: 5000, coins: 25, part: ['rimColor', 'neon'] },
  { id: 'tunnel', name: 'Tunnel vision', text: 'Score 50 passes in tunnels', counter: 'tunnelPasses', goal: 50, mode: 'sum', credits: 5000, coins: 25, part: ['livery', 'wave'] },
  { id: 'bank100', name: 'Six figures', text: 'Bank 100,000 points in one go', counter: 'bank', goal: 100000, mode: 'max', credits: 15000, coins: 50 },
  { id: 'bank500', name: 'Half a million', text: 'Bank 500,000 points in one go', counter: 'bank', goal: 500000, mode: 'max', credits: 50000, coins: 100 },
  { id: 'mph200', name: 'Double ton', text: 'Reach 200 mph', counter: 'topMph', goal: 200, mode: 'max', credits: 10000, coins: 25 },
  { id: 'mph260', name: 'Low flying', text: 'Reach 260 mph', counter: 'topMph', goal: 260, mode: 'max', credits: 30000, coins: 75 },
  { id: 'km100', name: 'Commuter', text: 'Drive 100 kilometres', counter: 'metres', goal: 100000, mode: 'sum', credits: 10000, coins: 25 },
  { id: 'km500', name: 'Long hauler', text: 'Drive 500 kilometres', counter: 'metres', goal: 500000, mode: 'sum', credits: 40000, coins: 100 },
  { id: 'pass1000', name: 'Thread the needle', text: 'Score 1,000 near misses', counter: 'passes', goal: 1000, mode: 'sum', credits: 40000, coins: 100 },
];
/** Season 1, First Light: every 10 km driven opens a tier. All of it is free. */
export type PassReward = { type: 'part'; part: [PartKind, string]; name: string } | { type: 'credits'; amount: number } | { type: 'coins'; amount: number } | { type: 'car'; car: string };
export const PASS_KM = 10;
const c = (amount: number): PassReward => ({ type: 'credits', amount }), k = (amount: number): PassReward => ({ type: 'coins', amount }), t = (kind: PartKind, id: string, name: string): PassReward => ({ type: 'part', part: [kind, id], name });
export const PASS_TIERS: readonly PassReward[] = [
  t('livery', 'phoenix', 'Phoenix livery'), c(3000), t('caliper', 'gold', 'Gold calipers'), c(4000), k(50), t('paint', 'sunrise', 'First Light paint'), t('gauges', 'ice', 'Ice gauges'), c(5000), t('headlight', 'yellow', 'Endurance headlights'), k(50),
  t('charm', 'caracal', 'Little caracal charm'), c(8000), t('underglow', 'amber', 'Amber underglow'), c(10000), t('horn', 'meow', 'Caracal horn'), k(75), t('wheels', 'turbine', 'Turbine wheels'), t('livery', 'caracal', 'Caracal livery'), c(15000), k(75),
  t('trim', 'cream', 'Cream leather'), c(20000), t('exhaust', 'valve', 'Valved exhaust'), t('underglow', 'spectrum', 'Slow spectrum underglow'), k(100), c(30000), t('kit', 'track', 'Track body kit'), t('spoiler', 'swan', 'Swan neck wing'), k(150), { type: 'car', car: 'suzaku' },
];
export const SEASON = { number: 1, name: 'First Light' } as const;
export const RANKS = [
  { name: 'ROOKIE', rp: 0, entry: 0 }, { name: 'STREET', rp: 800, entry: 15 }, { name: 'PRO', rp: 2500, entry: 35 }, { name: 'ELITE', rp: 6000, entry: 60 }, { name: 'APEX', rp: 12000, entry: 100 },
] as const;
export const rankOf = (rp: number) => { let i = 0; while (i < RANKS.length - 1 && rp >= RANKS[i + 1].rp) i++; return i; };
export const SEASON_DAYS = 14;
export const STREAK = [500, 1000, 1500, 2000, 3000, 4000, 5000] as const;
/** Experience to go from this level to the next, and what the new level pays. */
export const xpFor = (level: number) => 2500 + level * 1500;
export const levelReward = (level: number) => ({ credits: 1000 + level * 250, coins: level % 5 === 0 ? 40 : 10 });
export const BAY_PRICE = 150000;
export const BAY_KM = 60;     // the second road also opens for free after this many kilometres
