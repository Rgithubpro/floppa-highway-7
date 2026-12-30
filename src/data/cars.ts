import { MPH, clamp } from '../core/math.ts';
import type { Build } from '../core/types.ts';
import type { CarSpec } from '../sim/car.ts';

export interface EngineSound { kind: 'i3' | 'i4' | 'i6' | 'v6' | 'v8' | 'v8flat' | 'v10' | 'v12' | 'w16' | 'flat6' | 'rotary' | 'ev'; idle: number; redline: number; turbo: number; growl: number; bright: number }
export interface CarInfo {
  id: string; name: [string, string]; cls: string; blurb: string;
  /** Price in credits. Collector cars can be bought with credits OR with coins; both are only ever earned by driving. */
  price: number; coins?: number;
  /** Cars that are a reward instead of a purchase. */
  reward?: 'start' | 'pass' | 'rank' | 'found';
  /** Uses the body of this other car. */
  body?: string;
  /** Only for sale while it is on the Limited Market. */
  limited?: boolean;
  hp: number; spec: CarSpec; sound: EngineSound; layout: string; stock: Partial<Build>;
}
type Row = [id: string, a: string, b: string, cls: string, price: number, top: number, t100: number, grip: number, brake: number, hp: number, drive: CarSpec['drive'], layout: string, L: number, W: number, gears: number, mass: number, sound: EngineSound, stock: Partial<Build>, blurb: string, extra?: Partial<CarInfo>];
const S = (kind: EngineSound['kind'], idle: number, redline: number, turbo: number, growl: number, bright: number): EngineSound => ({ kind, idle, redline, turbo, growl, bright });

const rows: Row[] = [
  ['miraz', 'MIRAZ', 'S', 'SPORT COUPE', 0, 160, 5.6, 11.3, 13.0, 260, 'RWD', 'Front 2.4 turbo four', 4.38, 1.85, 6, 0.95, S('i4', 900, 7200, 0.5, 0.35, 0.5), { paint: 'ember', wheels: 'split5' }, 'Your first car. Light, honest and quicker than it looks.', { reward: 'start' }],
  ['hako', 'HAKO', '660', 'KEI VAN', 4000, 104, 11.5, 11.8, 13.0, 64, 'RWD', 'Under-seat 0.66 turbo three', 3.40, 1.48, 5, 0.75, S('i3', 950, 7600, 0.5, 0.25, 0.7), { paint: 'glacier', wheels: 'retro8', paint2: 'black', roofBox: true }, 'A cardboard box with a licence plate. Nobody ever sees it coming.'],
  ['mochi', 'MOCHI', '660', 'KEI SPORT', 6000, 128, 7.4, 12.6, 13.4, 110, 'AWD', 'Front 0.66 turbo three', 3.40, 1.48, 6, 0.62, S('i3', 1000, 8600, 0.7, 0.2, 0.8), { paint: 'mint', wheels: 'retro8', paint2: 'chalk' }, 'Slow. Tiny. Fits through gaps nothing else can.'],
  ['piko', 'PIKO', 'R', 'HOT HATCH', 9000, 168, 5.0, 11.9, 13.4, 315, 'FWD', 'Front 2.0 turbo four', 4.26, 1.83, 6, 0.92, S('i4', 850, 7000, 0.8, 0.4, 0.55), { paint: 'glacier', wheels: 'forged10', caliper: 'red' }, 'A shopping car with a grudge.'],
  ['emberline', 'EMBERLINE', 'T', 'GRAND TOURER', 12000, 180, 5.0, 11.6, 13.2, 380, 'RWD', 'Front 3.0 twin-turbo six', 4.65, 1.90, 7, 1.05, S('i6', 750, 7000, 0.45, 0.4, 0.6), { paint: 'champagne', wheels: 'mesh' }, 'Made for crossing the city without spilling the coffee.'],
  ['regent', 'REGENT', 'S', 'SPORTS SEDAN', 18000, 186, 4.6, 11.7, 13.6, 480, 'RWD', 'Front 3.0 twin-turbo six', 4.80, 1.90, 7, 1.12, S('i6', 750, 7200, 0.55, 0.5, 0.6), { paint: 'midnight', wheels: 'deep6' }, 'Four doors, a boot, and a very short temper.'],
  ['brawler', 'BRAWLER', 'V8', 'MUSCLE', 24000, 192, 4.2, 11.2, 13.3, 560, 'RWD', 'Front 6.4 V8', 4.80, 1.95, 6, 1.15, S('v8', 650, 6500, 0, 1.0, 0.3), { paint: 'tangerine', wheels: 'split5', livery: 'twin', liveryColor: 'black' }, 'Subtle as a thunderstorm.'],
  ['wren', 'WREN', '120', 'LIGHTWEIGHT', 28000, 158, 4.7, 13.3, 14.6, 190, 'RWD', 'Mid 1.8 four', 3.79, 1.72, 6, 0.58, S('i4', 950, 8600, 0, 0.35, 0.85), { paint: 'signal', wheels: 'forged10', paint2: 'black' }, 'Weighs nothing, forgives nothing.'],
  ['volta', 'VOLTA', 'E', 'ELECTRIC SEDAN', 48000, 200, 3.1, 11.6, 14.2, 780, 'AWD', 'Twin electric motors', 4.97, 1.97, 1, 1.4, S('ev', 0, 18000, 0, 0, 1), { paint: 'pearl', wheels: 'aero', paint2: 'black' }, 'No noise, no warning.'],
  ['noirette', 'NOIRETTE', 'GT', 'SPORT COUPE', 52000, 205, 4.2, 12.0, 13.8, 530, 'RWD', 'Front 4.0 twin-turbo V8', 4.60, 1.93, 8, 1.08, S('v8flat', 700, 7200, 0.4, 0.75, 0.5), { paint: 'black', wheels: 'mesh', finish: 'satin' }, 'Dressed for dinner, built for the outside lane.'],
  ['tsubame', 'TSUBAME', 'R', 'ROTARY COUPE', 60000, 194, 4.6, 12.7, 13.9, 420, 'RWD', 'Front twin-turbo rotary', 4.28, 1.76, 6, 0.84, S('rotary', 1000, 9200, 0.8, 0.4, 0.95), { paint: 'gold', wheels: 'split5', spoiler: 'duck' }, 'No pistons, no manners, nine thousand revs.'],
  ['nordhaus', 'NORDHAUS', 'RS', 'PERFORMANCE WAGON', 78000, 190, 3.4, 12.1, 14.2, 630, 'AWD', 'Front 4.0 twin-turbo V8', 4.99, 1.99, 8, 1.35, S('v8', 700, 6800, 0.6, 0.95, 0.35), { paint: 'nardo', wheels: 'deep6', caliper: 'red', paint2: 'black' }, 'Room for the dog, two bikes and a V8 with two turbos.'],
  ['kazan', 'KAZAN', 'R4', 'ALL-WHEEL-DRIVE COUPE', 90000, 208, 3.8, 12.5, 14.0, 540, 'AWD', 'Front 2.6 twin-turbo six', 4.60, 1.79, 6, 1.1, S('i6', 850, 8200, 0.85, 0.5, 0.7), { paint: 'midnight', wheels: 'deep6', spoiler: 'gt' }, 'Square outside, very clever underneath.'],
  ['kite', 'KITE', 'R', 'REAR-ENGINE ICON', 95000, 212, 3.9, 12.9, 14.4, 510, 'RWD', 'Rear 4.0 flat six', 4.52, 1.88, 7, 0.95, S('flat6', 850, 9000, 0, 0.55, 0.85), { paint: 'signal', wheels: 'forged10' }, 'The engine is in the wrong place. It works anyway.'],
  ['boreal', 'BOREAL', 'GT', 'PERFORMANCE SUV', 125000, 190, 4.0, 11.6, 14.0, 640, 'AWD', 'Front 4.0 twin-turbo V8', 4.95, 2.03, 8, 1.45, S('v8', 700, 6800, 0.55, 0.85, 0.4), { paint: 'ember', wheels: 'star', caliper: 'red', paint2: 'black' }, 'Two tonnes that have never been told about physics.'],
  ['rifter', 'RIFTER', 'R', 'SUPER COUPE', 160000, 224, 3.2, 12.3, 14.3, 620, 'AWD', 'Front 3.8 twin-turbo V6', 4.70, 1.90, 6, 1.2, S('v6', 800, 7400, 0.9, 0.6, 0.5), { paint: 'cobalt', wheels: 'split5' }, 'All four wheels pulling, all the time.'],
  ['strato', 'STRATO', 'V10', 'MID-ENGINE V10', 180000, 205, 3.6, 12.7, 14.9, 610, 'AWD', 'Mid 5.2 V10', 4.43, 1.94, 7, 1.0, S('v10', 900, 8700, 0, 0.5, 0.95), { paint: 'acid', wheels: 'turbine' }, 'Ten cylinders singing right behind your head.'],
  ['aureon', 'AUREON', 'GT', 'SUPERCAR', 260000, 236, 3.5, 12.5, 14.9, 670, 'RWD', 'Mid 3.9 twin-turbo V8', 4.57, 1.95, 7, 0.95, S('v8flat', 850, 8000, 0.35, 0.5, 0.85), { paint: 'rosso', wheels: 'star', caliper: 'yellow' }, 'Drawn with one long line and a bit of swearing.'],
  ['heide', 'HEIDE', 'GT', 'BOXY CLASSIC', 290000, 205, 4.1, 12.6, 13.9, 440, 'RWD', 'Front 3.2 straight six', 4.35, 1.70, 6, 0.85, S('i6', 850, 8200, 0, 0.6, 0.8), { paint: 'silver', wheels: 'mesh', spoiler: 'duck' }, 'All corners, no filler.', { coins: 450 }],
  ['arroyo', 'ARROYO', 'T2', 'CLASSIC MUSCLE', 310000, 188, 4.4, 11.3, 12.8, 520, 'RWD', 'Front 7.0 V8', 4.90, 1.95, 5, 1.2, S('v8', 600, 6200, 0, 1.0, 0.25), { paint: 'plum', wheels: 'retro8', hood: 'vent' }, 'Older than the road, louder than the tunnel.', { coins: 480 }],
  ['soprano', 'SOPRANO', 'GT', 'FRONT V12', 340000, 238, 3.4, 12.6, 14.8, 740, 'RWD', 'Front 6.3 V12', 4.66, 1.97, 7, 1.02, S('v12', 850, 8600, 0, 0.55, 0.95), { paint: 'rosso', wheels: 'star', paint2: 'black', caliper: 'yellow' }, 'The bonnet arrives first. The noise was already there.'],
  ['stellar', 'STELLAR', 'RS', 'MID-ENGINE', 420000, 244, 3.3, 12.7, 15.1, 720, 'RWD', 'Mid 4.0 twin-turbo V8', 4.55, 1.94, 7, 0.92, S('v8flat', 850, 8200, 0.5, 0.5, 0.75), { paint: 'papaya', wheels: 'forged10' }, 'Shaped by the wind, painted by an optimist.'],
  ['raijin', 'RAIJIN', 'RZ', 'JDM LEGEND', 450000, 224, 3.6, 12.4, 14.1, 660, 'RWD', 'Front 3.0 single-turbo six', 4.52, 1.86, 6, 1.02, S('i6', 800, 7800, 1.0, 0.55, 0.65), { paint: 'gold', wheels: 'turbine', spoiler: 'gt' }, 'Wait for the turbo. Then hold on.', { coins: 700 }],
  ['kohle', 'KOHLE', 'GT', 'TRACK GRAND TOURER', 480000, 222, 3.3, 13.9, 15.7, 730, 'RWD', 'Front 4.0 twin-turbo V8', 4.70, 2.01, 7, 0.98, S('v8', 750, 7200, 0.5, 0.9, 0.4), { paint: 'acid', finish: 'satin', wheels: 'monoblock', spoiler: 'swan', paint2: 'black' }, 'A front splitter with a car behind it.'],
  ['venomtail', 'VENOMTAIL', 'X10', 'FRONT V10', 520000, 236, 3.4, 12.8, 14.8, 700, 'RWD', 'Front 8.4 V10', 4.46, 1.98, 6, 1.08, S('v10', 700, 6800, 0, 0.95, 0.35), { paint: 'chalk', wheels: 'deep6', livery: 'twin', liveryColor: 'rosso', spoiler: 'gt' }, 'Two metres of bonnet and no apologies.', { coins: 760 }],
  ['cuneo', 'CUNEO', 'V12', 'SEVENTIES WEDGE', 560000, 208, 4.2, 12.1, 13.1, 455, 'RWD', 'Mid 5.2 V12', 4.14, 2.00, 5, 0.98, S('v12', 850, 7800, 0, 0.75, 0.85), { paint: 'chalk', wheels: 'retro8', rimColor: 'gold' }, 'You can’t see out of it. Everyone else is looking in.', { coins: 820 }],
  ['zenith', 'ZENITH', 'GT', 'SUPERCAR', 680000, 268, 2.95, 13.0, 15.6, 780, 'AWD', 'Mid 6.5 V12', 4.80, 2.04, 7, 1.05, S('v12', 900, 8800, 0, 0.6, 1), { paint: 'violet', wheels: 'star' }, 'Every line points at the horizon.'],
  ['blanc', 'BLANC', 'RS', 'TRACK COUPE', 750000, 188, 3.4, 14.4, 16.2, 525, 'RWD', 'Rear 4.0 flat six', 4.57, 1.95, 7, 0.88, S('flat6', 900, 9200, 0, 0.6, 0.95), { paint: 'chalk', wheels: 'monoblock', spoiler: 'swan', hood: 'vent', rimColor: 'bronze' }, 'Loses on top speed. Wins everywhere else.'],
  ['hibana', 'HIBANA', 'RX', 'GT RACER', 820000, 244, 3.1, 14.0, 15.9, 760, 'RWD', 'Mid 4.5 V8', 4.60, 1.98, 6, 0.85, S('v8flat', 1000, 8800, 0, 0.7, 0.9), { paint: 'tangerine', wheels: 'monoblock', spoiler: 'swan' }, 'Somebody bolted number plates to a race car.', { coins: 980 }],
  ['fornace', 'FORNACE', '40', 'TURBO ICON', 900000, 226, 3.7, 13.1, 14.6, 480, 'RWD', 'Mid 2.9 twin-turbo V8', 4.36, 1.97, 5, 0.76, S('v8flat', 950, 7900, 1.0, 0.6, 0.65), { paint: 'rosso', wheels: 'split5', spoiler: 'gt', rimColor: 'silver' }, 'No carpets, no radio, no patience.', { coins: 1050 }],
  ['zefiro', 'ZEFIRO', 'V12', 'ART HYPERCAR', 1050000, 262, 2.8, 13.7, 16.1, 860, 'RWD', 'Mid 6.0 twin-turbo V12', 4.60, 2.04, 7, 0.94, S('v12', 850, 7400, 0.4, 0.65, 0.95), { paint: 'silver', paint2: 'black', wheels: 'turbine', rimColor: 'gold' }, 'Somebody spent three weeks on the gear lever.'],
  ['obsidian', 'OBSIDIAN', 'X', 'HYPERCAR', 1200000, 278, 2.75, 13.4, 16.0, 1500, 'AWD', 'Mid 8.0 quad-turbo W16', 4.60, 2.05, 7, 1.2, S('w16', 700, 6900, 0.8, 0.9, 0.4), { paint: 'midnight', wheels: 'turbine', paint2: 'black', finish: 'pearl' }, 'Sixteen cylinders and one idea.'],
  ['peregrin', 'PEREGRIN', 'VX', 'TRACK HYPERCAR', 1450000, 250, 2.6, 14.6, 16.8, 1160, 'RWD', 'Mid 6.5 V12 hybrid', 4.50, 1.92, 7, 0.78, S('v12', 1100, 11000, 0, 0.5, 1), { paint: 'teal', paint2: 'black', wheels: 'aero', spoiler: 'swan' }, 'Half car, half air.'],
  ['fjellrav', 'FJELLRAV', 'R', 'NORDIC HYPERCAR', 1800000, 310, 2.4, 13.5, 16.4, 1600, 'RWD', 'Mid 5.0 twin-turbo V8', 4.61, 2.03, 9, 1.0, S('v8flat', 850, 8500, 0.75, 0.8, 0.7), { paint: 'pearl', paint2: 'black', wheels: 'turbine', rimColor: 'black' }, 'Three hundred miles an hour, with a cup holder.'],
  ['suzaku', 'SUZAKU', '9', 'LE MANS HOMOLOGATION', 0, 252, 2.95, 13.9, 15.8, 800, 'RWD', 'Mid 3.5 twin-turbo V8', 4.80, 2.00, 6, 0.86, S('v8flat', 1000, 8400, 0.7, 0.6, 0.8), { paint: 'chalk', wheels: 'mesh', rimColor: 'gold', livery: 'phoenix', liveryColor: 'rosso', spoiler: 'swan' }, 'Drove to Le Mans, won, drove home. Final reward of the First Light pass.', { reward: 'pass' }],
];
/** Limited editions: known bodies with more power and their own look. Four are on the market at a time and each comes back every nine days. */
const L = (body: string, id: string, b: string, price: number, top: number, t100: number, grip: number, brake: number, hp: number, stock: Partial<Build>, blurb: string): Row => { const r = rows.find(x => x[0] === body)!; return [id, r[1], b, r[3], price, top, t100, grip, brake, hp, r[10], r[11], r[12], r[13], r[14], r[15], { ...r[16], turbo: Math.min(1, r[16].turbo + 0.15), growl: Math.min(1, r[16].growl + 0.1) }, { ...r[17], ...stock }, blurb, { body, limited: true }]; };
rows.push(
  L('mochi', 'mochi_turbo', 'TURBO R', 48000, 164, 5.1, 13.2, 14.1, 190, { paint: 'magenta', paint2: 'black', kit: 'street', wheels: 'mesh', rimColor: 'white', livery: 'offset', liveryColor: 'chalk' }, 'Somebody put a second turbo on a lunchbox.'),
  L('nordhaus', 'nordhaus_nacht', 'NACHT', 240000, 214, 2.9, 12.9, 15.0, 790, { paint: 'black', finish: 'satin', kit: 'wide', wheels: 'forged10', rimColor: 'gold', caliper: 'gold', roofBox: true, tail: 'smoked', exhaust: 'race' }, 'The fastest way to move a wardrobe.'),
  L('kite', 'kite_tsukimi', 'TSUKIMI', 380000, 231, 3.2, 13.8, 15.4, 640, { paint: 'pearl', livery: 'hoops', liveryColor: 'gold', kit: 'track', spoiler: 'gt', wheels: 'monoblock', rimColor: 'gold' }, 'Moon-white, and it only comes out at night.'),
  L('obsidian', 'obsidian_noir', 'NOIR', 2400000, 304, 2.3, 13.9, 16.6, 1850, { paint: 'black', finish: 'gloss', paint2: 'body', livery: 'split', liveryColor: 'midnight', wheels: 'aero', rimColor: 'black', caliper: 'gold' }, 'Three hundred miles an hour in a black suit.'),
  L('piko', 'piko_cup', 'CUP', 64000, 193, 4.1, 13.1, 14.4, 420, { paint: 'signal', paint2: 'black', kit: 'wide', spoiler: 'gt', wheels: 'split5', rimColor: 'white', exhaust: 'race' }, 'Won the cup. Kept the number plates.'),
  L('raijin', 'raijin_storm', 'TEMPEST', 690000, 247, 3.0, 13.1, 14.9, 860, { paint: 'cobalt', finish: 'pearl', kit: 'wide', spoiler: 'gt', wheels: 'deep6', rimColor: 'chrome', exhaust: 'race', blowoff: 'whoosh' }, 'One turbo, the size of a dinner plate.'),
  L('brawler', 'brawler_hammer', 'HAMMER', 150000, 218, 3.4, 11.9, 14.0, 850, { paint: 'nardo', livery: 'twin', liveryColor: 'rosso', kit: 'track', hood: 'vent', wheels: 'star', exhaust: 'race' }, 'It has a supercharger and an opinion.'),
  L('zenith', 'zenith_aurora', 'AURORA', 1450000, 289, 2.6, 13.6, 16.1, 990, { paint: 'teal', finish: 'flip', kit: 'track', spoiler: 'swan', wheels: 'turbine', rimColor: 'gold' }, 'Changes colour when you look away.'),
  L('heide', 'heide_evo', 'EVO', 520000, 227, 3.5, 13.7, 15.2, 590, { paint: 'rosso', kit: 'wide', spoiler: 'gt', wheels: 'mesh', rimColor: 'gold', caliper: 'yellow' }, 'Homologation special. The wing is not a joke.'),
  L('volta', 'volta_zero', 'ZERO', 320000, 223, 2.3, 12.4, 15.1, 1100, { paint: 'chalk', paint2: 'black', livery: 'side', liveryColor: 'cobalt', kit: 'street', wheels: 'aero', rimColor: 'blue', underglow: 'blue' }, 'Leaves the lights before they change.'),
  L('strato', 'strato_wind', 'SIROCCO', 540000, 229, 2.9, 13.6, 15.7, 740, { paint: 'papaya', livery: 'slash', liveryColor: 'black', kit: 'track', spoiler: 'swan', wheels: 'monoblock', rimColor: 'black' }, 'A hot wind with ten cylinders.'),
  L('boreal', 'boreal_summit', 'SUMMIT', 290000, 209, 3.2, 12.4, 14.9, 820, { paint: 'forest', paint2: 'black', kit: 'wide', roofBox: true, wheels: 'star', rimColor: 'bronze', caliper: 'gold' }, 'Took the mountain road to work. Every day.'),
);
export const DEFAULT_BUILD: Build = {
  paint: 'ember', finish: 'gloss', paint2: 'body', livery: 'none', liveryColor: 'chalk', kit: 'stock', spoiler: 'none', hood: 'stock', roofBox: false, ride: 0,
  wheels: 'split5', rimColor: 'gunmetal', caliper: 'red', headlight: 'white', tail: 'stock', underglow: 'none', tint: 0.35, plate: 'FLOPPA 7',
  cabin: 'sport', trim: 'black', gauges: 'amber', charm: 'none', exhaust: 'stock', blowoff: 'soft', horn: 'city',
};
export const CARS: readonly CarInfo[] = rows.map(([id, a, b, cls, price, topMph, zeroTo100, grip, brake, hp, drive, layout, L, W, gears, mass, sound, stock, blurb, extra]) => ({
  id, name: [a, b], cls, blurb, price, hp, layout, sound, stock,
  spec: { topMph, zeroTo100, brake, grip, nitroSeconds: 2.5, halfWidth: W / 2, halfLength: L / 2, gears, mass, drive, electric: sound.kind === 'ev' }, ...extra,
}));
export const carById = (id: string): CarInfo => CARS.find(c => c.id === id) ?? CARS[0];
export const stockBuild = (id: string): Build => ({ ...DEFAULT_BUILD, ...carById(id).stock });
export const fullName = (c: CarInfo) => c.name.join(' ');

const ten = (v: number, lo: number, hi: number) => Math.round(clamp((v - lo) / (hi - lo) * 9.2 + 0.8, 0.5, 10) * 10) / 10;
/** Garage ratings out of 10, worked out from the real driving numbers. */
export const ratings = (s: CarSpec) => ({ top: Math.round(s.topMph), accel: ten(1 / s.zeroTo100, 1 / 8, 1 / 2.4), handling: ten(s.grip, 11, 15.5), brakes: ten(s.brake, 12.6, 17), nitro: Math.round(s.nitroSeconds * 10) / 10 });
export const metresToMiles = (m: number) => m / 1609.344;
export const topMps = (s: CarSpec) => s.topMph / MPH;
/** Price of the next upgrade level (0 = from stock to 1). */
export const upgradePrice = (car: CarInfo, level: number) => Math.round((1000 + 0.022 * (car.price || 9000)) * [1, 1.8, 3, 5, 8][level] / 50) * 50;
