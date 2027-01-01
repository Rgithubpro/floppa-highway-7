// Revs every exhaust and every engine in the garage with the REV button and measures how loud each one really is.
//   PORT=8787 node tools/sounds.mjs
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }); let bad = 0;
await Promise.all([0, 1].map(async group => {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); p.on('pageerror', e => { bad++; console.log('PAGE ERROR', e.message); }); await p.goto(`http://localhost:${process.env.PORT ?? 8787}/?test&go=garage&quality=low`); await p.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
  if (!group) { await p.mouse.move(640, 300); await p.mouse.down(); await p.mouse.move(1100, 290, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(900); await p.screenshot({ path: 'shots/f_garage.png' }); }
  await p.locator('.baybar .tabs button', { hasText: /^customize$/i }).click(); await p.locator('.tabs.cats button', { hasText: /^sound$/i }).click(); await p.locator('.groups > button').nth(group).click(); await p.waitForTimeout(150); const parts = p.locator('.strip.parts .part'), n = await parts.count(), rev = p.locator('button', { hasText: /^\s*(hold to )?rev/i }).first();
  for (let i = 0; i < n; i++) { await parts.nth(i).evaluate(e => e.click()); const name = (await parts.nth(i).locator('b').innerText()).trim(), box = await rev.boundingBox(); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await p.waitForTimeout(700); const on = await p.evaluate(() => window.audioLevel()); await p.mouse.up(); const lift = await p.evaluate(() => window.audioLevel()); if (!(on > 0.002)) bad++; console.log(`${on > 0.002 ? 'ok  ' : 'FAIL'} ${group ? 'exhaust' : 'engine '} ${name.padEnd(22)} revving ${on.toFixed(3)}  lifting off ${lift.toFixed(3)}`); }
}));
console.log(bad ? `${bad} FAILED` : 'all good'); await b.close(); process.exit(bad ? 1 : 0);
