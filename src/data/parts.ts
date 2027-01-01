// Every part you can fit. Nothing here changes performance, and nothing costs real money: parts are bought with credits
// earned by driving, or unlocked by a level, a rank, a skill challenge or the pass. Once owned, a part fits every car.
import type { Build } from '../core/types.ts';

export type Unlock = { by: 'level'; level: number } | { by: 'rank'; tier: number } | { by: 'skill'; id: string } | { by: 'pass'; tier: number };
export interface Part { id: string; name: string; price: number; unlock?: Unlock; hex?: string; hex2?: string; note?: string }
export type PartKind = 'paint' | 'finish' | 'livery' | 'kit' | 'spoiler' | 'hood' | 'roofBox' | 'wheels' | 'rimColor' | 'caliper' | 'headlight' | 'tail' | 'underglow' | 'cabin' | 'trim' | 'gauges' | 'charm' | 'exhaust' | 'blowoff' | 'horn' | 'pipes' | 'flame' | 'backfire' | 'stitch' | 'rim' | 'ambient' | 'engine';
const p = (id: string, name: string, price = 0, more: Partial<Part> = {}): Part => ({ id, name, price, ...more });
const lvl = (level: number): Partial<Part> => ({ unlock: { by: 'level', level } });
const rank = (tier: number): Partial<Part> => ({ unlock: { by: 'rank', tier } });
const skill = (id: string): Partial<Part> => ({ unlock: { by: 'skill', id } });
const pass = (tier: number): Partial<Part> => ({ unlock: { by: 'pass', tier } });

export const PARTS: Record<PartKind, readonly Part[]> = {
  paint: [
    p('ember', 'Ember Red', 0, { hex: '#a30d12' }), p('glacier', 'Glacier Silver', 0, { hex: '#aeb6bd' }), p('black', 'Carbon Black', 0, { hex: '#08090b' }), p('chalk', 'Chalk White', 0, { hex: '#e4e3dc' }),
    p('nardo', 'Storm Grey', 1500, { hex: '#6d7174' }), p('silver', 'Mercury', 1500, { hex: '#c4c8cc' }), p('midnight', 'Midnight Blue', 1500, { hex: '#0a1838' }), p('cobalt', 'Cobalt', 2500, { hex: '#0b3bb0' }),
    p('signal', 'Signal Yellow', 2500, { hex: '#f0b400' }), p('tangerine', 'Tangerine', 2500, { hex: '#e8490a' }), p('rosso', 'Rosso', 2500, { hex: '#c8060a' }), p('forest', 'Forest Green', 2500, { hex: '#0c3a24' }),
    p('champagne', 'Champagne', 4000, { hex: '#b09a78' }), p('plum', 'Plum Crazy', 4000, { hex: '#4a1466' }), p('mint', 'Mint', 4000, { hex: '#7fc4a8' }), p('papaya', 'Papaya', 4000, { hex: '#ff6a13' }), p('gold', 'Shrine Gold', 4000, { hex: '#b5761a' }),
    p('teal', 'Harbour Teal', 4000, { hex: '#0b5b66' }), p('sakura', 'Sakura Pink', 4000, { hex: '#d9748f' }), p('acid', 'Acid Green', 8000, { hex: '#7fc41c' }), p('violet', 'Ultraviolet', 8000, { hex: '#5a1fd0' }), p('pearl', 'Moon Pearl', 8000, { hex: '#d9dde6' }),
    p('magenta', 'Neon Magenta', 8000, { hex: '#c4117a' }), p('wine', 'Garnet', 1500, { hex: '#5c0a18' }), p('copper', 'Burnt Copper', 4000, { hex: '#a8541f' }), p('viper', 'Lizard Green', 4000, { hex: '#16913a' }), p('ice', 'Ice Cyan', 4000, { hex: '#37d6ee' }), p('custom', 'Your own colour', 5000, { hex: '#888888', note: 'Any colour you like, from the wheel' }), p('sunrise', 'First Light', 0, { hex: '#d9603f', ...pass(6) }), p('apex', 'Apex Chrome Blue', 0, { hex: '#3a7bd5', ...rank(4) }),
  ],
  finish: [p('gloss', 'Gloss'), p('metallic', 'Metallic', 3000), p('pearl', 'Pearl', 6000), p('satin', 'Satin', 6000), p('matte', 'Matte', 8000), p('candy', 'Candy', 12000, lvl(12)), p('chrome', 'Chrome', 30000, lvl(20)), p('flip', 'Colour flip', 0, skill('combo12'))],
  livery: [
    p('none', 'None'), p('twin', 'Twin stripes', 2000), p('offset', 'Offset stripe', 2000), p('side', 'Side stripe', 2000), p('split', 'Two-tone', 3500), p('hoops', 'Endurance bands', 3500), p('checker', 'Checker fade', 5000), p('slash', 'Slash', 5000),
    p('camo', 'City camo', 7500, lvl(10)), p('circuit', 'Circuit', 7500, lvl(15)), p('wave', 'Great Wave', 0, skill('tunnel')), p('phoenix', 'Phoenix', 0, pass(1)), p('caracal', 'Caracal', 0, pass(18)), p('crew', 'Kuro Crew', 0, rank(3)), p('blade', 'Side blades', 3500), p('cline', 'Curved two-tone', 3500),
  ],
  kit: [p('stock', 'Stock'), p('street', 'Street', 6000, { note: 'Lip, skirts and a small diffuser' }), p('track', 'Track', 14000, { note: 'Splitter, canards and a deep diffuser' }), p('wide', 'Wide body', 28000, { note: 'Bolt-on arches and a full aero set' })],
  spoiler: [p('none', 'None'), p('lip', 'Lip', 1500), p('duck', 'Ducktail', 3000), p('gt', 'GT wing', 8000), p('swan', 'Swan neck', 12000), p('maxi', 'Maxi wing', 20000, { note: 'As wide as the car and twice as serious' })],
  pipes: [p('stock', 'Factory'), p('quad', 'Four round', 3000), p('titan', 'Burnt titanium', 6000, { note: 'Blue and gold at the tips' }), p('big', 'One big bore', 4500)],
  hood: [p('stock', 'Stock'), p('vent', 'Vented', 4000)],
  roofBox: [p('off', 'None'), p('on', 'Roof box', 2500, { note: 'Wagon, SUV and hatch' })],
  wheels: [p('split5', 'Split Five'), p('mesh', 'Mesh', 2500), p('retro8', 'Retro Eight', 2500), p('deep6', 'Deep Six', 4000), p('star', 'Star', 4000), p('aero', 'Aero Disc', 4000), p('forged10', 'Forged Ten', 6000), p('turbine', 'Turbine', 6000), p('monoblock', 'Monoblock', 9000), p('wire', 'Wire', 9000)],
  rimColor: [p('gunmetal', 'Gunmetal', 0, { hex: '#3b3f45' }), p('silver', 'Silver', 0, { hex: '#c2c6ca' }), p('black', 'Black', 0, { hex: '#0b0c0e' }), p('white', 'White', 1500, { hex: '#e6e6e2' }), p('bronze', 'Bronze', 1500, { hex: '#7a4e24' }), p('gold', 'Gold', 3000, { hex: '#b8862b' }), p('red', 'Red', 3000, { hex: '#b01016' }), p('blue', 'Blue', 3000, { hex: '#1547b8' }), p('twotone', 'Diamond cut', 4500, { hex: '#85898f' }), p('chrome', 'Chrome', 6000, { hex: '#eef1f4' }), p('neon', 'Neon', 0, { hex: '#9cff3a', ...skill('insane10') })],
  caliper: [p('red', 'Red', 0, { hex: '#c4080d' }), p('black', 'Black', 0, { hex: '#101113' }), p('yellow', 'Yellow', 800, { hex: '#eab308' }), p('blue', 'Blue', 800, { hex: '#1d5fd6' }), p('green', 'Acid', 800, { hex: '#7ccf1f' }), p('gold', 'Gold', 1500, { hex: '#b8862b' }), p('bronze', 'Bronze', 800, { hex: '#8a5a2b' })],
  headlight: [p('white', 'Daylight', 0, { hex: '#eaf2ff' }), p('warm', 'Warm', 0, { hex: '#ffd9a0' }), p('yellow', 'Endurance yellow', 2500, { hex: '#ffd23a' }), p('ice', 'Ice', 2500, { hex: '#a9d4ff' }), p('violet', 'Violet', 6000, { hex: '#c3a4ff', ...lvl(8) })],
  tail: [p('stock', 'Stock'), p('smoked', 'Smoked', 2500), p('clear', 'Clear', 2500), p('scan', 'Scanner', 6000, { note: 'Sweeps once when you unlock the car' })],
  underglow: [p('none', 'None'), p('white', 'White', 4000, { hex: '#e8f0ff' }), p('red', 'Red', 4000, { hex: '#ff1a1a' }), p('blue', 'Blue', 4000, { hex: '#1a5cff' }), p('purple', 'Purple', 4000, { hex: '#9b2bff' }), p('green', 'Green', 4000, { hex: '#2bff6a' }), p('pink', 'Pink', 4000, { hex: '#ff2ba0' }), p('amber', 'Amber', 4000, { hex: '#ff9a1a' }), p('cyan', 'Cyan', 4000, { hex: '#19e0ff' }), p('spectrum', 'Slow spectrum', 0, { hex: '#ff2ba0', hex2: '#1a5cff', ...pass(24) })],
  flame: [p('blue', 'Blue', 0, { hex: '#4080ff' }), p('violet', 'Violet', 2500, { hex: '#9a4dff' }), p('green', 'Green', 2500, { hex: '#3dff7a' }), p('pink', 'Pink', 2500, { hex: '#ff4dc0' }), p('amber', 'Amber', 2500, { hex: '#ffa733' })],
  backfire: [p('orange', 'Orange', 0, { hex: '#ff8a26' }), p('blue', 'Blue', 2500, { hex: '#4d8dff' }), p('violet', 'Violet', 2500, { hex: '#a24dff' }), p('green', 'Green', 2500, { hex: '#52ff6e' })],
  stitch: [p('match', 'Matching', 0), p('red', 'Red', 800, { hex: '#d01a1a' }), p('yellow', 'Yellow', 800, { hex: '#eab308' }), p('white', 'White', 800, { hex: '#e6e6e2' }), p('blue', 'Blue', 800, { hex: '#2f6bff' })],
  rim: [p('black', 'Black leather', 0, { hex: '#15161a' }), p('suede', 'Grey suede', 1500, { hex: '#3a3c40' }), p('red', 'Red leather', 1500, { hex: '#7a0f12' }), p('tan', 'Tan leather', 1500, { hex: '#7a4a28' }), p('white', 'White leather', 2500, { hex: '#d9d6cc' }), p('carbon', 'Carbon', 4000, { hex: '#1c1f24' })],
  ambient: [p('none', 'Off'), p('amber', 'Amber', 2000, { hex: '#ff9a3a' }), p('blue', 'Blue', 2000, { hex: '#2f7bff' }), p('red', 'Red', 2000, { hex: '#ff2a2a' }), p('violet', 'Violet', 2000, { hex: '#9b4dff' }), p('white', 'White', 2000, { hex: '#dfe8ff' })],
  engine: [p('factory', 'Factory', 0, { note: 'The voice it was born with' }), p('boxer4', 'Boxer four', 6000, { note: 'An uneven, woody rumble' }), p('rotary', 'Rotary', 9000, { note: 'A chainsaw with manners' }), p('i6t', 'Turbo six', 9000, { note: 'Smooth, then a hard whistle' }), p('v8', 'V8', 9000, { note: 'Deep and lazy' }), p('v10', 'V10', 14000, { note: 'A hard, clear wail' }), p('v12', 'V12', 18000, { note: 'Twelve voices, one note' }), p('ev', 'Electric', 6000, { note: 'Only a whine' })],
  cabin: [p('sport', 'Sport'), p('classic', 'Classic', 4000, { note: 'Thin wheel, round dials, wood' }), p('lux', 'Lux', 6000, { note: 'Two-tone leather, big screen' }), p('race', 'Race', 9000, { note: 'Bare carbon, yoke, shift lights' })],
  trim: [p('black', 'Black', 0, { hex: '#15161a', hex2: '#b5331c' }), p('tan', 'Saddle', 2000, { hex: '#6b3f22', hex2: '#d9b383' }), p('red', 'Oxblood', 2000, { hex: '#4c0c10', hex2: '#1a1a1c' }), p('cream', 'Cream', 2000, { hex: '#b8ab92', hex2: '#3a2c20' }), p('blue', 'Navy', 2000, { hex: '#101c38', hex2: '#d9d9d9' }), p('green', 'Racing green', 2000, { hex: '#102a1c', hex2: '#c9a15a' })],
  gauges: [p('amber', 'Amber', 0, { hex: '#ffb347' }), p('ice', 'Ice', 1000, { hex: '#8fd0ff' }), p('red', 'Night red', 1000, { hex: '#ff4a3a' }), p('mono', 'Mono', 1000, { hex: '#f0ede4' }), p('retro', 'Retro green', 2500, { hex: '#6bff9a' })],
  charm: [p('none', 'None'), p('dice', 'Fuzzy dice', 1500), p('omamori', 'Omamori', 1500, { note: 'A traffic safety charm. You need it' }), p('caracal', 'Little caracal', 0, pass(11))],
  exhaust: [p('stock', 'Stock', 0, { note: 'Quiet and smooth, as it left the factory' }), p('sport', 'Sport', 5000, { note: 'Deeper and sharper, burbles when you lift' }), p('race', 'Straight pipe', 12000, { note: 'Raw, metallic and very loud' }), p('antilag', 'Turbo anti-lag', 14000, { note: 'Loud spool, flutter and bangs on every lift' }), p('pops', 'Pops and bangs', 16000, { note: 'Crackles and spits flames all the way down' }), p('valve', 'Valved', 9000, { note: 'Quiet until you floor it' })],
  blowoff: [p('soft', 'Soft'), p('flutter', 'Flutter', 3000), p('whoosh', 'Whoosh', 3000)],
  horn: [p('city', 'City'), p('twin', 'Twin tone', 1000), p('truck', 'Air horn', 2500), p('meow', 'Caracal', 0, pass(15))],
};
export const partOf = (kind: PartKind, id: string): Part => PARTS[kind].find(x => x.id === id) ?? PARTS[kind][0];
export const partKey = (kind: PartKind, id: string) => `${kind}:${id}`;
export const partHex = (kind: PartKind, id: string) => partOf(kind, id).hex ?? '#888888';

/** The customise screen: six tabs, each with its rows of parts. */
export const CATEGORIES: readonly { id: string; name: string; groups: readonly { kind: PartKind; field: keyof Build; name: string }[]; sliders?: readonly { field: 'ride' | 'tint' | 'stance'; name: string; from: string; to: string }[] }[] = [
  { id: 'paint', name: 'Paint', groups: [{ kind: 'paint', field: 'paint', name: 'Colour' }, { kind: 'finish', field: 'finish', name: 'Finish' }, { kind: 'livery', field: 'livery', name: 'Livery' }, { kind: 'paint', field: 'liveryColor', name: 'Livery colour' }, { kind: 'paint', field: 'paint2', name: 'Roof and mirrors' }] },
  { id: 'wheels', name: 'Wheels', groups: [{ kind: 'wheels', field: 'wheels', name: 'Rims' }, { kind: 'rimColor', field: 'rimColor', name: 'Rim colour' }, { kind: 'caliper', field: 'caliper', name: 'Calipers' }], sliders: [{ field: 'stance', name: 'Width', from: 'Tucked', to: 'Flush' }] },
  { id: 'body', name: 'Body', groups: [{ kind: 'spoiler', field: 'spoiler', name: 'Wing' }, { kind: 'kit', field: 'kit', name: 'Body kit' }, { kind: 'hood', field: 'hood', name: 'Hood' }, { kind: 'pipes', field: 'pipes', name: 'Pipes' }, { kind: 'roofBox', field: 'roofBox', name: 'Roof' }], sliders: [{ field: 'ride', name: 'Height', from: 'Stock', to: 'Slammed' }] },
  { id: 'lights', name: 'Lights', groups: [{ kind: 'underglow', field: 'underglow', name: 'Underglow' }, { kind: 'headlight', field: 'headlight', name: 'Headlights' }, { kind: 'tail', field: 'tail', name: 'Tail lights' }, { kind: 'flame', field: 'flame', name: 'Nitro flame' }, { kind: 'backfire', field: 'backfire', name: 'Exhaust flame' }], sliders: [{ field: 'tint', name: 'Window tint', from: 'Clear', to: 'Limo' }] },
  { id: 'cabin', name: 'Inside', groups: [{ kind: 'trim', field: 'trim', name: 'Leather' }, { kind: 'stitch', field: 'stitch', name: 'Stitching' }, { kind: 'rim', field: 'rim', name: 'Steering wheel' }, { kind: 'gauges', field: 'gauges', name: 'Dials' }, { kind: 'ambient', field: 'ambient', name: 'Ambient light' }, { kind: 'cabin', field: 'cabin', name: 'Dashboard' }, { kind: 'charm', field: 'charm', name: 'Mirror charm' }] },
  { id: 'sound', name: 'Sound', groups: [{ kind: 'engine', field: 'engine', name: 'Engine' }, { kind: 'exhaust', field: 'exhaust', name: 'Exhaust' }, { kind: 'blowoff', field: 'blowoff', name: 'Turbo' }, { kind: 'horn', field: 'horn', name: 'Horn' }] },
];
export const canHaveRoofBox = (car: string) => ['nordhaus', 'boreal', 'piko', 'mochi', 'hako'].includes(car.split('_')[0]);

/** Complete looks for a car. The price covers the car (if you don't own it) and all its parts, at a discount. */
export interface FullBuild { id: string; name: string; car: string; blurb: string; build: Partial<Build>; parts: PartKind[] }
export const FULL_BUILDS: readonly FullBuild[] = [
  { id: 'strike', name: 'COBALT STRIKE', car: 'heide', blurb: 'Boxy, blue and very low.', build: { paint: 'cobalt', livery: 'side', liveryColor: 'silver', kit: 'wide', spoiler: 'gt', wheels: 'mesh', rimColor: 'white', ride: 0.8, exhaust: 'race' }, parts: ['paint', 'livery', 'kit', 'spoiler', 'wheels', 'exhaust'] },
  { id: 'violet', name: 'VIOLET HOUR', car: 'arroyo', blurb: 'What midnight looks like at 180.', build: { paint: 'violet', finish: 'pearl', livery: 'twin', liveryColor: 'black', kit: 'street', hood: 'vent', wheels: 'deep6', underglow: 'purple', ride: 0.5 }, parts: ['paint', 'finish', 'livery', 'kit', 'hood', 'wheels', 'underglow'] },
  { id: 'sunflare', name: 'SUNFLARE', car: 'hibana', blurb: 'Leaves an orange line in the dark.', build: { paint: 'papaya', finish: 'candy', livery: 'slash', liveryColor: 'black', kit: 'track', spoiler: 'swan', wheels: 'monoblock', rimColor: 'gold', headlight: 'yellow' }, parts: ['paint', 'finish', 'livery', 'kit', 'spoiler', 'wheels', 'headlight'] },
  { id: 'redline', name: 'RED LINE', car: 'nova', blurb: 'Track day, every day.', build: { paint: 'rosso', livery: 'side', liveryColor: 'chalk', kit: 'track', spoiler: 'swan', wheels: 'monoblock', rimColor: 'white', caliper: 'yellow', exhaust: 'race' }, parts: ['paint', 'livery', 'kit', 'spoiler', 'wheels', 'exhaust'] },
  { id: 'nightshift', name: 'NIGHT SHIFT', car: 'nordhaus', blurb: 'The school run, after dark.', build: { paint: 'black', finish: 'satin', kit: 'wide', wheels: 'turbine', rimColor: 'bronze', roofBox: true, ride: 0.7, tail: 'smoked', exhaust: 'valve', tint: 0.8 }, parts: ['paint', 'finish', 'kit', 'wheels', 'roofBox', 'tail', 'exhaust'] },
];
/** Ready-made looks for any car you own. */
export const LOOKS: readonly { id: string; name: string; blurb: string; build: Partial<Build> }[] = [
  { id: 'stealth', name: 'Stealth', blurb: 'Nobody saw anything.', build: { paint: 'black', finish: 'satin', paint2: 'body', livery: 'none', kit: 'street', wheels: 'deep6', rimColor: 'black', caliper: 'black', tail: 'smoked', tint: 0.9, ride: 0.5, underglow: 'none' } },
  { id: 'neon', name: 'After Dark', blurb: 'Made for wet streets.', build: { paint: 'magenta', finish: 'pearl', paint2: 'black', livery: 'none', kit: 'street', wheels: 'star', rimColor: 'black', underglow: 'pink', ride: 0.6, tint: 0.6, ambient: 'violet', flame: 'pink' } },
  { id: 'track', name: 'Track Day', blurb: 'Numbers optional.', build: { paint: 'chalk', finish: 'gloss', livery: 'side', liveryColor: 'rosso', kit: 'track', spoiler: 'gt', hood: 'vent', wheels: 'forged10', rimColor: 'white', caliper: 'yellow', ride: 0.4 } },
  { id: 'golden', name: 'Golden Era', blurb: 'The nineties called. It was right.', build: { paint: 'midnight', finish: 'metallic', livery: 'none', spoiler: 'duck', wheels: 'mesh', rimColor: 'gold', caliper: 'gold', trim: 'tan', rim: 'tan', ride: 0.35, gauges: 'retro' } },
  { id: 'show', name: 'Meet Winner', blurb: 'Parked sideways on purpose.', build: { paint: 'teal', finish: 'metallic', livery: 'offset', liveryColor: 'acid', kit: 'wide', spoiler: 'maxi', wheels: 'split5', rimColor: 'bronze', stance: 0.9, ride: 1, underglow: 'cyan', pipes: 'titan' } },
];
/** Cosmetic collections. Earned with coins from driving; none of them make a car faster. */
export interface Collection { id: string; name: string; coins: number; blurb: string; car?: string; parts: [PartKind, string][] }
export const COLLECTIONS: readonly Collection[] = [
  { id: 'supporter', name: 'STREET PACK', coins: 150, blurb: 'Three easy favourites for any car.', parts: [['underglow', 'pink'], ['wheels', 'forged10'], ['charm', 'dice']] },
  { id: 'founder', name: 'EXPRESSWAY COLLECTION', coins: 350, blurb: 'Eight parts with a green and gold theme.', parts: [['paint', 'forest'], ['rimColor', 'gold'], ['caliper', 'gold'], ['livery', 'hoops'], ['trim', 'green'], ['gauges', 'retro'], ['spoiler', 'duck'], ['exhaust', 'sport']] },
  { id: 'ultimate', name: 'THE WHOLE CITY', coins: 900, blurb: 'Fourteen parts: a full garage in one go.', parts: [['paint', 'magenta'], ['paint', 'acid'], ['finish', 'pearl'], ['finish', 'matte'], ['kit', 'wide'], ['spoiler', 'swan'], ['wheels', 'monoblock'], ['wheels', 'wire'], ['rimColor', 'chrome'], ['underglow', 'blue'], ['underglow', 'green'], ['cabin', 'race'], ['exhaust', 'race'], ['horn', 'truck']] },
];
