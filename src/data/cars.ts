import { MPH, clamp } from '../core/math.ts';
import type { Build } from '../core/types.ts';
import type { CarSpec } from '../sim/car.ts';

export interface EngineSound { kind: 'i3' | 'i4' | 'b4' | 'i6' | 'v6' | 'v8' | 'v8flat' | 'v10' | 'v12' | 'w16' | 'flat6' | 'rotary' | 'ev'; idle: number; redline: number; turbo: number; growl: number; bright: number }
export interface CarInfo {
  id: string; name: [string, string]; cls: string; blurb: string;
  /** Price in credits. Collector cars can be bought with credits OR with coins; both are only ever earned by driving. */
  price: number; coins?: number;
  /** Cars that are a reward instead of a purchase. */
  reward?: 'start' | 'pass' | 'rank' | 'found';
  /** Can also be earned for nothing: by reaching the highest rank, or by finishing every skill challenge. */
  also?: 'rank' | 'skills';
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
  ['calyx', 'CALYX', 'S', 'FASTBACK SEDAN', 32000, 190, 4.0, 12.1, 14.0, 560, 'AWD', 'Front 4.0 twin-turbo V8', 4.92, 1.96, 8, 1.22, S('v8', 700, 7000, 0.55, 0.8, 0.45), { paint: 'rosso', finish: 'metallic', wheels: 'star', rimColor: 'twotone', caliper: 'black' }, 'Room for four, if three of them are brave.'],
  ['nova', 'NOVA', 'RS', 'MID-ENGINE TRACK CAR', 90000, 184, 3.6, 13.9, 15.4, 500, 'RWD', 'Mid 4.0 flat six', 4.46, 1.90, 7, 0.86, S('flat6', 900, 9000, 0, 0.6, 0.9), { paint: 'viper', wheels: 'forged10', rimColor: 'black', caliper: 'yellow', spoiler: 'swan', hood: 'vent' }, 'Goes round corners like the corner asked for it.'],
  ['vesper', 'VESPER', 'R', 'HYBRID SUPERCAR', 750000, 265, 2.7, 13.6, 16.0, 990, 'AWD', 'Mid 4.0 twin-turbo V8 and three motors', 4.70, 1.99, 8, 1.02, S('v8flat', 900, 8200, 0.45, 0.6, 0.9), { paint: 'rosso', paint2: 'black', wheels: 'star', rimColor: 'silver', caliper: 'yellow' }, 'Leaves without a sound. Arrives with a great deal of it.'],
  ['ayame', 'AYAME', '4', 'COMPACT SEDAN', 3000, 150, 6.0, 11.9, 13.3, 240, 'FWD', 'Front 2.0 four', 4.30, 1.74, 6, 0.88, S('i4', 900, 8200, 0, 0.35, 0.8), { paint: 'glacier', wheels: 'mesh', rimColor: 'bronze' }, 'Your neighbour has one. Not like this, though.'],
  ['hako', 'HAKO', '660', 'KEI VAN', 4000, 104, 11.5, 11.8, 13.0, 64, 'RWD', 'Under-seat 0.66 turbo three', 3.40, 1.48, 5, 0.75, S('i3', 950, 7600, 0.5, 0.25, 0.7), { paint: 'glacier', wheels: 'retro8', paint2: 'black', roofBox: true }, 'A cardboard box with a licence plate. Nobody ever sees it coming.'],
  ['mochi', 'MOCHI', '660', 'KEI SPORT', 6000, 128, 7.4, 12.6, 13.4, 110, 'AWD', 'Front 0.66 turbo three', 3.40, 1.48, 6, 0.62, S('i3', 1000, 8600, 0.7, 0.2, 0.8), { paint: 'mint', wheels: 'retro8', paint2: 'chalk' }, 'Slow. Tiny. Fits through gaps nothing else can.'],
  ['piko', 'PIKO', 'R', 'HOT HATCH', 9000, 168, 5.0, 11.9, 13.4, 315, 'FWD', 'Front 2.0 turbo four', 4.26, 1.83, 6, 0.92, S('i4', 850, 7000, 0.8, 0.4, 0.55), { paint: 'glacier', wheels: 'forged10', caliper: 'red' }, 'A shopping car with a grudge.'],
  ['emberline', 'CINDER', 'S', 'SPORT COUPE', 1500, 155, 5.5, 11.8, 13.2, 320, 'RWD', 'Front 3.0 turbo six', 4.65, 1.90, 7, 1.0, S('i6', 750, 7000, 0.45, 0.4, 0.6), { paint: 'wine', wheels: 'mesh', rimColor: 'silver' }, 'Long bonnet, short temper. The first car most people keep.'],
  ['regent', 'RHEIN', 'GT', 'SPORTS SEDAN', 14000, 180, 4.4, 12.0, 13.8, 500, 'RWD', 'Front 3.0 twin-turbo six', 4.80, 1.90, 8, 1.15, S('i6', 750, 7200, 0.55, 0.5, 0.6), { paint: 'forest', finish: 'metallic', wheels: 'deep6', rimColor: 'black', trim: 'tan', caliper: 'gold' }, 'Four doors, a boot, and a very short temper.'],
  ['brawler', 'TORQUE', 'V8', 'MUSCLE', 500, 155, 5.9, 11.3, 13.0, 430, 'RWD', 'Front 6.2 V8', 4.80, 1.95, 6, 1.12, S('v8', 650, 6500, 0, 1.0, 0.3), { paint: 'gold', finish: 'metallic', wheels: 'split5', rimColor: 'black', hood: 'vent' }, 'Loud, gold and far too cheap. Somebody wanted it gone by Monday.'],
  ['wren', 'WREN', '120', 'LIGHTWEIGHT', 28000, 158, 4.7, 13.3, 14.6, 190, 'RWD', 'Mid 1.8 four', 3.79, 1.72, 6, 0.58, S('i4', 950, 8600, 0, 0.35, 0.85), { paint: 'signal', wheels: 'forged10', paint2: 'black' }, 'Weighs nothing, forgives nothing.'],
  ['volta', 'VOLTA', 'E', 'ELECTRIC SEDAN', 48000, 200, 3.1, 11.6, 14.2, 780, 'AWD', 'Twin electric motors', 4.97, 1.97, 1, 1.4, S('ev', 0, 18000, 0, 0, 1), { paint: 'pearl', wheels: 'aero', paint2: 'black' }, 'No noise, no warning.'],
  ['noirette', 'NOCTIS', 'GT', 'SPORT COUPE', 22000, 180, 4.2, 12.3, 14.0, 510, 'RWD', 'Front 3.0 twin-turbo six', 4.60, 1.93, 8, 1.06, S('i6', 750, 7400, 0.6, 0.6, 0.6), { paint: 'cobalt', finish: 'metallic', wheels: 'forged10', rimColor: 'black', caliper: 'blue', trim: 'cream' }, 'Two doors, two turbos, and two nostrils you can see from space.'],
  ['tsubame', 'TSUBAME', 'R', 'ROTARY COUPE', 60000, 194, 4.6, 12.7, 13.9, 420, 'RWD', 'Front twin-turbo rotary', 4.28, 1.76, 6, 0.84, S('rotary', 1000, 9200, 0.8, 0.4, 0.95), { paint: 'gold', wheels: 'split5', spoiler: 'duck' }, 'No pistons, no manners, nine thousand revs.'],
  ['nordhaus', 'NORDHAUS', 'RS', 'PERFORMANCE WAGON', 78000, 190, 3.4, 12.1, 14.2, 630, 'AWD', 'Front 4.0 twin-turbo V8', 4.99, 1.99, 8, 1.35, S('v8', 700, 6800, 0.6, 0.95, 0.35), { paint: 'nardo', wheels: 'deep6', caliper: 'red', paint2: 'black' }, 'Room for the dog, two bikes and a V8 with two turbos.'],
  ['kazan', 'KAZAN', 'R4', 'ALL-WHEEL-DRIVE COUPE', 90000, 208, 3.8, 12.5, 14.0, 540, 'AWD', 'Front 2.6 twin-turbo six', 4.60, 1.79, 6, 1.1, S('i6', 850, 8200, 0.85, 0.5, 0.7), { paint: 'midnight', wheels: 'deep6', spoiler: 'gt' }, 'Square outside, very clever underneath.'],
  ['kite', 'KESTREL', 'R', 'REAR-ENGINE ICON', 65000, 191, 3.8, 13.0, 14.6, 480, 'RWD', 'Rear 4.0 flat six', 4.52, 1.88, 7, 0.95, S('flat6', 850, 9000, 0, 0.55, 0.85), { paint: 'nardo', wheels: 'forged10', rimColor: 'silver', caliper: 'red' }, 'The engine is in the wrong place. It works anyway.'],
  ['boreal', 'TAIGA', 'GT', 'PERFORMANCE SUV', 45000, 190, 3.9, 11.9, 14.1, 640, 'AWD', 'Front 4.0 twin-turbo V8', 4.95, 2.03, 8, 1.45, S('v8', 700, 6800, 0.55, 0.85, 0.4), { paint: 'teal', finish: 'metallic', wheels: 'star', rimColor: 'black', caliper: 'red', paint2: 'black', hood: 'vent' }, 'Two tonnes that have never been told about physics.'],
  ['rifter', 'RIFT', 'R', 'ALL-WHEEL-DRIVE COUPE', 8000, 174, 4.8, 12.1, 13.6, 400, 'AWD', 'Front 2.5 turbo four', 4.70, 1.90, 6, 1.08, S('i4', 850, 7400, 0.9, 0.55, 0.5), { paint: 'tangerine', wheels: 'forged10', rimColor: 'gunmetal', caliper: 'red', paint2: 'black' }, 'All four wheels pulling, all the time.'],
  ['strato', 'STRADA', 'V10', 'MID-ENGINE V10', 130000, 205, 3.4, 12.8, 14.9, 620, 'AWD', 'Mid 5.2 V10', 4.43, 1.94, 7, 1.0, S('v10', 900, 8700, 0, 0.5, 0.95), { paint: 'acid', livery: 'blade', liveryColor: 'black', wheels: 'turbine', rimColor: 'black' }, 'Ten cylinders singing right behind your head.'],
  ['aureon', 'AURELIA', 'GT', 'SUPERCAR', 400000, 217, 3.2, 12.9, 15.1, 650, 'AWD', 'Mid 5.2 V10', 4.57, 1.97, 7, 1.0, S('v10', 900, 8600, 0, 0.6, 0.95), { paint: 'copper', finish: 'metallic', paint2: 'black', wheels: 'turbine', rimColor: 'black', spoiler: 'gt' }, 'Folded out of one sheet of copper, by somebody in a hurry.'],
  ['heide', 'HEIDE', 'GT', 'BOXY CLASSIC', 290000, 205, 4.1, 12.6, 13.9, 440, 'RWD', 'Front 3.2 straight six', 4.35, 1.70, 6, 0.85, S('i6', 850, 8200, 0, 0.6, 0.8), { paint: 'silver', wheels: 'mesh', spoiler: 'duck' }, 'All corners, no filler.', { coins: 450 }],
  ['arroyo', 'ARROYO', 'T2', 'CLASSIC MUSCLE', 310000, 188, 4.4, 11.3, 12.8, 520, 'RWD', 'Front 7.0 V8', 4.90, 1.95, 5, 1.2, S('v8', 600, 6200, 0, 1.0, 0.25), { paint: 'plum', wheels: 'retro8', hood: 'vent' }, 'Older than the road, louder than the tunnel.', { coins: 480 }],
  ['soprano', 'SOPRANO', 'GT', 'FRONT V12', 340000, 238, 3.4, 12.6, 14.8, 740, 'RWD', 'Front 6.3 V12', 4.66, 1.97, 7, 1.02, S('v12', 850, 8600, 0, 0.55, 0.95), { paint: 'rosso', wheels: 'star', paint2: 'black', caliper: 'yellow' }, 'The bonnet arrives first. The noise was already there.'],
  ['stellar', 'APEX', 'GT', 'MID-ENGINE', 200000, 212, 3.2, 13.0, 15.1, 690, 'RWD', 'Mid 4.0 twin-turbo V8', 4.55, 1.94, 7, 0.92, S('v8flat', 850, 8200, 0.5, 0.5, 0.75), { paint: 'wine', finish: 'metallic', paint2: 'black', wheels: 'forged10', rimColor: 'gunmetal', caliper: 'bronze' }, 'Shaped by the wind, then left out in the rain.'],
  ['raijin', 'RAIJIN', 'RZ', 'JDM LEGEND', 450000, 224, 3.6, 12.4, 14.1, 660, 'RWD', 'Front 3.0 single-turbo six', 4.52, 1.86, 6, 1.02, S('i6', 800, 7800, 1.0, 0.55, 0.65), { paint: 'gold', wheels: 'turbine', spoiler: 'gt' }, 'Wait for the turbo. Then hold on.', { coins: 700 }],
  ['kohle', 'KOHLE', 'GT', 'TRACK GRAND TOURER', 480000, 222, 3.3, 13.9, 15.7, 730, 'RWD', 'Front 4.0 twin-turbo V8', 4.70, 2.01, 7, 0.98, S('v8', 750, 7200, 0.5, 0.9, 0.4), { paint: 'acid', finish: 'satin', wheels: 'monoblock', spoiler: 'swan', paint2: 'black' }, 'A front splitter with a car behind it.'],
  ['venomtail', 'VENOMTAIL', 'X10', 'FRONT V10', 520000, 236, 3.4, 12.8, 14.8, 700, 'RWD', 'Front 8.4 V10', 4.46, 1.98, 6, 1.08, S('v10', 700, 6800, 0, 0.95, 0.35), { paint: 'chalk', wheels: 'deep6', livery: 'twin', liveryColor: 'rosso', spoiler: 'gt' }, 'Two metres of bonnet and no apologies.', { coins: 760 }],
  ['cuneo', 'CUNEO', 'V12', 'SEVENTIES WEDGE', 560000, 208, 4.2, 12.1, 13.1, 455, 'RWD', 'Mid 5.2 V12', 4.14, 2.00, 5, 0.98, S('v12', 850, 7800, 0, 0.75, 0.85), { paint: 'chalk', wheels: 'retro8', rimColor: 'gold' }, 'You can’t see out of it. Everyone else is looking in.', { coins: 820 }],
  ['zenith', 'ZENITH', 'GT', 'SUPERCAR', 680000, 268, 2.95, 13.0, 15.6, 780, 'AWD', 'Mid 6.5 V12', 4.80, 2.04, 7, 1.05, S('v12', 900, 8800, 0, 0.6, 1), { paint: 'violet', wheels: 'star' }, 'Every line points at the horizon.'],
  ['blanc', 'WEISS', 'RS', 'TRACK COUPE', 290000, 184, 3.2, 14.5, 16.3, 525, 'RWD', 'Rear 4.0 flat six', 4.57, 1.95, 7, 0.88, S('flat6', 900, 9200, 0, 0.6, 0.95), { paint: 'chalk', wheels: 'monoblock', rimColor: 'red', caliper: 'yellow', spoiler: 'swan', hood: 'vent', exhaust: 'sport' }, 'Loses on top speed. Wins everywhere else.'],
  ['hibana', 'HIBANA', 'RX', 'GT RACER', 820000, 244, 3.1, 14.0, 15.9, 760, 'RWD', 'Mid 4.5 V8', 4.60, 1.98, 6, 0.85, S('v8flat', 1000, 8800, 0, 0.7, 0.9), { paint: 'tangerine', wheels: 'monoblock', spoiler: 'swan' }, 'Somebody bolted number plates to a race car.', { coins: 980 }],
  ['fornace', 'FORNACE', '40', 'TURBO ICON', 900000, 226, 3.7, 13.1, 14.6, 480, 'RWD', 'Mid 2.9 twin-turbo V8', 4.36, 1.97, 5, 0.76, S('v8flat', 950, 7900, 1.0, 0.6, 0.65), { paint: 'rosso', wheels: 'split5', spoiler: 'gt', rimColor: 'silver' }, 'No carpets, no radio, no patience.', { coins: 1050 }],
  ['zefiro', 'ZEFIRO', 'V12', 'ART HYPERCAR', 1050000, 262, 2.8, 13.7, 16.1, 860, 'RWD', 'Mid 6.0 twin-turbo V12', 4.60, 2.04, 7, 0.94, S('v12', 850, 7400, 0.4, 0.65, 0.95), { paint: 'silver', paint2: 'black', wheels: 'turbine', rimColor: 'gold' }, 'Somebody spent three weeks on the gear lever.'],
  ['obsidian', 'SPECTRE', 'X', 'HYPERCAR', 600000, 261, 2.8, 13.3, 15.8, 1480, 'AWD', 'Mid 8.0 quad-turbo W16', 4.60, 2.05, 7, 1.2, S('w16', 700, 6900, 0.8, 0.9, 0.4), { paint: 'silver', livery: 'cline', liveryColor: 'midnight', wheels: 'turbine', rimColor: 'gunmetal', trim: 'tan', caliper: 'blue' }, 'Sixteen cylinders and one idea.'],
  ['peregrin', '', 'CREW', 'TRACK HYPERCAR', 900000, 270, 2.6, 14.4, 16.6, 1160, 'RWD', 'Mid 6.5 V12 hybrid', 4.50, 1.92, 7, 0.78, S('v12', 1100, 11000, 0, 0.5, 1), { paint: 'teal', livery: 'offset', liveryColor: 'acid', wheels: 'monoblock', rimColor: 'black', spoiler: 'none' }, 'Half car, half air. The rest of the crew is behind you.', { also: 'rank' }],
  ['fjellrav', 'VOLTRIS', 'B8', 'NORDIC HYPERCAR', 1200000, 275, 2.45, 13.9, 16.5, 1600, 'RWD', 'Mid 5.0 twin-turbo V8', 4.61, 2.03, 9, 1.0, S('v8flat', 850, 8500, 0.75, 0.8, 0.7), { paint: 'tangerine', paint2: 'black', kit: 'track', spoiler: 'maxi', wheels: 'aero', rimColor: 'black' }, 'The wing arrives a second after the car. Both are early.', { also: 'skills' }],
  ['suzaku', 'SUZAKU', '9', 'LE MANS HOMOLOGATION', 0, 252, 2.95, 13.9, 15.8, 800, 'RWD', 'Mid 3.5 twin-turbo V8', 4.80, 2.00, 6, 0.86, S('v8flat', 1000, 8400, 0.7, 0.6, 0.8), { paint: 'chalk', wheels: 'mesh', rimColor: 'gold', livery: 'phoenix', liveryColor: 'rosso', spoiler: 'swan' }, 'Drove to Le Mans, won, drove home. Final reward of Season 1, First Light.', { reward: 'pass' }],
  ['akari', 'AKARI', 'RX', 'GT RACER', 860000, 258, 2.9, 14.3, 16.2, 840, 'RWD', 'Mid 4.5 twin-turbo V8', 4.60, 1.98, 6, 0.84, S('v8flat', 1000, 9000, 0.5, 0.7, 0.9), { paint: 'black', paint2: 'body', finish: 'satin', livery: 'circuit', liveryColor: 'magenta', wheels: 'monoblock', rimColor: 'gold', spoiler: 'swan', kit: 'track', underglow: 'pink' }, 'Painted after dark, raced after dark.', { coins: 1000 }],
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
  paint: 'ember', finish: 'gloss', paint2: 'body', hex: '#8a1f2b', livery: 'none', liveryColor: 'chalk', kit: 'stock', spoiler: 'none', hood: 'stock', roofBox: false, ride: 0, pipes: 'stock',
  wheels: 'split5', rimColor: 'gunmetal', caliper: 'red', stance: 0.2, headlight: 'white', tail: 'stock', underglow: 'none', flame: 'blue', backfire: 'orange', tint: 0.35, plate: 'FLOPPA 7',
  cabin: 'sport', trim: 'black', gauges: 'amber', stitch: 'match', rim: 'black', ambient: 'none', charm: 'none', engine: 'factory', exhaust: 'stock', blowoff: 'soft', horn: 'city',
};
const toCar = ([id, a, b, cls, price, topMph, zeroTo100, grip, brake, hp, drive, layout, L, W, gears, mass, sound, stock, blurb, extra]: Row): CarInfo => ({
  id, name: [a, b], cls, blurb, price, hp, layout, sound, stock,
  spec: { topMph, zeroTo100, brake, grip, nitroSeconds: 2.5, halfWidth: W / 2, halfLength: L / 2, gears, mass, drive, electric: sound.kind === 'ev' }, ...extra,
}) as CarInfo;
export const CARS: readonly CarInfo[] = rows.map(toCar);
/** The test car: see game/dev.ts. Not in any list, so no shop, market, pass or custom order can ever show it. */
const DEV: CarInfo = toCar(['dev00', 'FH7', 'PROTOTYPE', 'DEV-00 · TEST CAR', 0, 325, 2.0, 15.4, 19, 2200, 'AWD', 'Mid 6.5 V12 and four motors', 4.80, 2.00, 8, 0.95, S('v12', 1100, 11500, 0.3, 0.7, 1), { paint: 'black', finish: 'satin', livery: 'grid', liveryColor: 'ice', wheels: 'monoblock', rimColor: 'black', headlight: 'ice', underglow: 'cyan', spoiler: 'swan', kit: 'track', flame: 'violet', backfire: 'violet', plate: 'DEV 00', gauges: 'ice', ambient: 'blue', exhaust: 'race' }, 'Never leaves the lab. Officially.', { body: 'suzaku', reward: 'start' }]);
export const carById = (id: string): CarInfo => CARS.find(c => c.id === id) ?? (id === DEV.id ? DEV : CARS[0]);
export const stockBuild = (id: string): Build => ({ ...DEFAULT_BUILD, ...carById(id).stock });
export const fullName = (c: CarInfo) => c.name.join(' ').trim();
/** Newton metres and kilograms, worked out from the same numbers the physics uses. */
export const torqueOf = (c: CarInfo) => Math.round(c.hp * 7127 / (c.sound.kind === 'ev' ? 5200 : c.sound.redline * (c.sound.turbo > 0.3 ? 0.66 : 0.82)) / 5) * 5;
export const weightOf = (c: CarInfo) => Math.round(c.spec.mass * 148) * 10;
export const ENGINE_NAMES: Record<EngineSound['kind'], string> = { i3: 'Three', i4: 'Four', b4: 'Boxer four', i6: 'Straight six', v6: 'V6', v8: 'V8', v8flat: 'Flat-plane V8', v10: 'V10', v12: 'V12', w16: 'W16', flat6: 'Flat six', rotary: 'Rotary', ev: 'Electric' };

const ten = (v: number, lo: number, hi: number) => Math.round(clamp((v - lo) / (hi - lo) * 9.2 + 0.8, 0.5, 10) * 10) / 10;
/** Garage ratings out of 10, worked out from the real driving numbers. */
export const ratings = (s: CarSpec) => ({ top: Math.round(s.topMph), accel: ten(1 / s.zeroTo100, 1 / 8, 1 / 2.4), handling: ten(s.grip, 11, 15.5), brakes: ten(s.brake, 12.6, 17), nitro: Math.round(s.nitroSeconds * 10) / 10 });
export const metresToMiles = (m: number) => m / 1609.344;
export const topMps = (s: CarSpec) => s.topMph / MPH;
/** Price of the next upgrade level (0 = from stock to 1). */
export const upgradePrice = (car: CarInfo, level: number) => Math.round((1000 + 0.022 * (car.price || 9000)) * [1, 1.8, 3, 5, 8][level] / 50) * 50;

const SWAPS: Record<string, EngineSound> = { boxer4: S('b4', 850, 7000, 0.6, 0.7, 0.4), rotary: S('rotary', 1000, 9200, 0.8, 0.4, 0.95), i6t: S('i6', 800, 7800, 1.0, 0.55, 0.65), v8: S('v8', 650, 6800, 0.2, 1.0, 0.35), v10: S('v10', 900, 8700, 0, 0.55, 0.95), v12: S('v12', 900, 9000, 0, 0.55, 1), ev: S('ev', 0, 18000, 0, 0, 1) };
/** The engine you hear: the car's own, or the one you fitted. Only the sound changes. */
export const voiceOf = (c: CarInfo, engine: string): EngineSound => SWAPS[engine] ?? c.sound;
