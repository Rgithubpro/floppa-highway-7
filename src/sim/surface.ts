// What each kind of ground does to a wheel.
export type Surface = 'asphalt' | 'gutter' | 'gravel' | 'dirt' | 'grass' | 'walk' | 'water' | 'rock' | 'snow';
export interface Feel { grip: number; drag: number; bump: number; loose: 'none' | 'dust' | 'stones' | 'grass' | 'water' }
export const FEEL: Record<Surface, Feel> = {
  asphalt: { grip: 1, drag: 0.012, bump: 0.05, loose: 'none' },      // wet asphalt: grip falls to 0.8 with the amount of water, see Car.gripNow
  gutter: { grip: 0.92, drag: 0.018, bump: 0.18, loose: 'dust' },
  gravel: { grip: 0.68, drag: 0.042, bump: 0.45, loose: 'stones' },
  dirt: { grip: 0.6, drag: 0.055, bump: 0.55, loose: 'dust' },
  grass: { grip: 0.48, drag: 0.085, bump: 0.7, loose: 'grass' },
  rock: { grip: 0.66, drag: 0.07, bump: 0.8, loose: 'stones' }, snow: { grip: 0.42, drag: 0.08, bump: 0.4, loose: 'dust' },
  walk: { grip: 0.96, drag: 0.016, bump: 0.16, loose: 'none' }, water: { grip: 0.3, drag: 0.55, bump: 0.3, loose: 'water' },
};
export interface Wheel { on: Surface; grip: number; drag: number; bump: number }
export const wheel = (): Wheel => ({ on: 'asphalt', grip: 1, drag: 0.012, bump: 0.05 });
