// Screenshots and measurements of the real game in headless Chrome, on the real graphics card.
//   node tools/shot.mjs [options] name="go=drive&view=chase&auto&s=5000" other="go=garage"
// Each name=query opens the game with ?test&query and saves shots/<name>.png.
// Options: --wait=4 (seconds before the shot)  --size=1920x1080  --port=5173  --webgl  --perf (FPS, frame times, draw calls; run it alone)
//   Free camera for inspection: add &cam=ds,d,y,yaw,pitch[,fov] to the query (metres ahead of the player, metres right of the centre line, height, degrees).
//          --eval="js" (runs in the page before the shot; can be async)  --dir=shots  --shots=3 --every=0.5 (a series)  --mobile  --page=index.html
import { closeSync, mkdirSync, openSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
const opt = {}, jobs = []; for (const a of process.argv.slice(2)) { const m = a.match(/^--([\w-]+)(?:=([\s\S]*))?$/); if (m) opt[m[1]] = m[2] ?? true; else { const i = a.indexOf('='); jobs.push([a.slice(0, i), a.slice(i + 1)]); } }
const [w, h] = (opt.size ?? (opt.mobile ? '844x390' : '1920x1080')).split('x').map(Number), dir = opt.dir ?? 'shots'; mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...(opt.perf ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
let bad = 0;
// Several people work on this machine at once: at most SLOTS pages of the game run at a time, and a --perf run waits until it is alone.
const SLOTS = 5, held = [], slotFile = i => join(tmpdir(), `fh7-slot-${i}`), nap = ms => new Promise(r => setTimeout(r, ms));
const grab = i => { const f = slotFile(i); try { closeSync(openSync(f, 'wx')); held.push(f); return f; } catch { try { if (Date.now() - statSync(f).mtimeMs > 150000) rmSync(f); } catch { /* someone else freed it */ } return null; } };
const free = f => { try { rmSync(f); } catch { /* gone */ } held.splice(held.indexOf(f), 1); };
const slot = async () => { for (;;) { for (let i = 0; i < SLOTS; i++) { const f = grab(i); if (f) return f; } await nap(300 + Math.random() * 300); } };
process.on('exit', () => { for (const f of [...held]) try { rmSync(f); } catch { /* gone */ } }); process.on('SIGINT', () => process.exit(1));
if (opt.perf) for (let i = 0; i < SLOTS; i++) while (!grab(i)) await nap(400);
const run = async job => { const f = opt.perf ? null : await slot(); try { await shoot(job); } catch (e) { bad++; console.log(`[${job[0]}] FAILED ${e.message}`); } finally { if (f) free(f); } };
const shoot = async ([name, query]) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, ...(opt.mobile ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) }), seen = new Set();
  const say = t => { t = t.slice(0, 700); if (!seen.has(t) && !/powerPreference option/.test(t)) { seen.add(t); console.log(`[${name}] ${t}`); } };
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' || opt.log) say(`${m.type()}: ${m.text()}`); }); page.on('pageerror', e => { bad++; say(`PAGE ERROR ${e.stack ?? e.message}`); });
  await page.goto(`http://localhost:${opt.port ?? 5173}/${opt.page ?? 'index.html'}?test&${query}${opt.webgl ? '&webgl' : ''}`);
  try { await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 }); } catch { bad++; say('never became ready: ' + await page.evaluate(() => document.getElementById('ui')?.innerText?.slice(0, 200))); await page.screenshot({ path: `${dir}/${name}.png` }); await page.close(); return; }
  await page.waitForTimeout((opt.wait ?? 4) * 1000);
  for (const c of (new URLSearchParams(query).get('click') ?? '').split('|').filter(Boolean)) { await page.waitForTimeout(500); await page.locator(c.startsWith('.') ? c : `button:has-text("${c}")`).first().click({ timeout: 4000 }).catch(e => { bad++; say(`click ${c}: ${e.message.split('\n')[0]}`); }); }
  if (opt.eval) { const r = await page.evaluate(async code => { const v = await (0, eval)(`(async()=>{${/\breturn\b/.test(code) ? code : 'return (' + code + ')'}})()`); return typeof v === 'object' ? JSON.stringify(v) : String(v); }, opt.eval); console.log(`[${name}] eval: ${r}`); await page.waitForTimeout(300); }
  if (opt.perf) {
    const r = await page.evaluate(async sec => { const t = [], R = window.game.engine.renderer; let last = performance.now(), calls = 0, tris = 0; const end = last + sec * 1000; while (last < end) { await new Promise(requestAnimationFrame); const n = performance.now(); t.push(n - last); last = n; calls = Math.max(calls, R.info.render.drawCalls); tris = Math.max(tris, R.info.render.triangles); } t.sort((a, b) => a - b); const mean = t.reduce((a, b) => a + b) / t.length; return { backend: window.game.engine.backend, frames: t.length, fps: +(1000 / mean).toFixed(1), low1: +(1000 / t[Math.floor(t.length * 0.99)]).toFixed(1), worstMs: +t.at(-1).toFixed(1), drawCalls: calls, triangles: tris, textures: R.info.memory.textures, geometries: R.info.memory.geometries }; }, +(opt.perf === true ? 8 : opt.perf));
    console.log(`[${name}] perf ${JSON.stringify(r)}`);
  }
  const n = +(opt.shots ?? 1); for (let i = 0; i < n; i++) { if (i) await page.waitForTimeout((opt.every ?? 0.5) * 1000); await page.screenshot({ path: `${dir}/${name}${n > 1 ? '_' + i : ''}.png` }); }
  await page.close();
};
if (opt.perf) for (const j of jobs) await run(j); else { const q = [...jobs]; await Promise.all(Array.from({ length: Math.min(3, q.length) }, async () => { while (q.length) await run(q.shift()); })); }
await browser.close(); console.log(bad ? `${bad} problem(s)` : `ok: ${jobs.map(j => `${dir}/${j[0]}.png`).join(' ')}`); process.exit(bad ? 1 : 0);
