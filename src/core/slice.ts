// Long work in short pieces, so the page can keep drawing while a road is being built.
let since = 0; const wake: (() => void)[] = [], door = typeof MessageChannel === 'undefined' ? null : new MessageChannel(); if (door) { door.port1.onmessage = () => wake.shift()?.(); (door.port1 as { unref?: () => void }).unref?.(); }
/** Gives the page a turn, whatever the time. */
export const pause = () => new Promise<void>(done => { const go = () => { since = performance.now(); done(); }; if (door) { wake.push(go); door.port2.postMessage(0); } else setTimeout(go); });
/** Call it between small pieces of work: `const w = breathe(); if (w) await w;`. It only takes a break once `ms` have gone by since the last one, so calling it often costs nothing. */
export const breathe = (ms = 7): Promise<void> | null => performance.now() - since < ms ? null : pause();
/** Runs a generator to its end in short pieces. The same generator can be run in one go with `rush`. */
export async function sliced<T>(work: Generator<number | void, T>, progress?: (part: number) => void, ms = 7): Promise<T> { for (;;) { const r = work.next(); if (r.done) return r.value; if (typeof r.value === 'number') progress?.(r.value); const w = breathe(ms); if (w) await w; } }
export function rush<T>(work: Generator<number | void, T>): T { for (;;) { const r = work.next(); if (r.done) return r.value; } }
