import { MPH, clamp } from '../core/math.ts';
import type { PassTier } from '../core/types.ts';

export const RULES = {
  comboSeconds: 3.6, comboCap: 12, nearGap: 1.3, closeGap: 0.8, insaneGap: 0.38, minPassSpeed: 5, nitroBonus: 1.25,
  base: { near: 150, close: 300, insane: 600 } as Record<PassTier, number>,
  refill: { near: 0.12, close: 0.2, insane: 0.32 } as Record<PassTier, number>,
  perMphSecond: 0.2, minBankSeconds: 1.5, timedSeconds: 180, pointsPerRp: 250, maxRp: 4000,
};
export const tierFor = (gap: number): PassTier | null => gap >= RULES.nearGap ? null : gap < RULES.insaneGap ? 'insane' : gap < RULES.closeGap ? 'close' : 'near';
export const speedBonus = (mph: number) => clamp(1 + (mph - 100) / 100, 1, 2);
export const creditsFor = (points: number, passes: number) => Math.round(points / 5) + 15 * passes;

export class Scoring {
  score = 0; combo = 1; timer = 0; passes = 0; time = 0; furthest = 0; topCombo = 1; topMph = 0; best = 0;
  tiers: Record<PassTier, number> = { near: 0, close: 0, insane: 0 };
  /** Set while nothing counts: on the shoulder, or not on new road. */
  paused: '' | 'shoulder' | 'wrongway' = '';

  addPass(tier: PassTier, mph: number, nitro: boolean) {
    const points = Math.round(RULES.base[tier] * this.combo * speedBonus(mph) * (nitro ? RULES.nitroBonus : 1));
    this.score += points; this.passes++; this.tiers[tier]++;
    this.combo = Math.min(this.combo + 1, RULES.comboCap); this.timer = RULES.comboSeconds; this.topCombo = Math.max(this.topCombo, this.combo);
    return points;
  }
  /** Returns the multiplier that was lost. */
  breakCombo() { const c = this.combo; this.combo = 1; this.timer = 0; return c; }
  /** Returns the lost multiplier when the timer ran out in this step. */
  step(dt: number, s: number, speed: number, shoulder: boolean, nitro: boolean): number {
    let lost = 0; const mph = Math.max(0, speed) * MPH;
    this.time += dt; this.topMph = Math.max(this.topMph, mph);
    if (this.timer > 0 && (this.timer -= dt) <= 0) lost = this.breakCombo();
    const fresh = s > this.furthest;
    this.paused = shoulder ? 'shoulder' : !fresh && s < this.furthest - 2 ? 'wrongway' : '';
    if (fresh && !shoulder) this.score += RULES.perMphSecond * mph * this.combo * (nitro ? RULES.nitroBonus : 1) * dt;
    if (fresh) this.furthest = s;
    return lost;
  }
  restart(s: number) { this.score = 0; this.passes = 0; this.time = 0; this.furthest = s; this.topCombo = 1; this.topMph = 0; this.tiers = { near: 0, close: 0, insane: 0 }; this.paused = ''; this.breakCombo(); }
}
