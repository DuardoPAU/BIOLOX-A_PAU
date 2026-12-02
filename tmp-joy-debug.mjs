import pw from '/opt/appjet/browser/node_modules/playwright/index.js';
import { spawn } from 'node:child_process';
const { chromium } = pw;
const PORT = 3155, BASE = `http://127.0.0.1:${PORT}/`;
const srv = spawn(process.execPath, ['server.js'], { cwd: process.cwd(), env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((res) => srv.stdout.on('data', (b) => { if (/servidor estático en/.test(String(b))) res(); }));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'load' });
await page.locator('#hm button').first().click();
await page.waitForSelector('#campaign-map:not([hidden])', { timeout: 10000 });
await page.waitForTimeout(400);
await page.evaluate(() => window.XOGO.selectIsland(0));
await page.waitForTimeout(300);
await page.locator('#explore-island-btn').click();
await page.waitForFunction(() => window.MUNDOS3D && window.MUNDOS3D.isOpen() && window.MUNDOS3D.world().ready === true, null, { timeout: 90000 });

const info = await page.evaluate(() => {
  const j = document.querySelector('#world3d-joystick');
  const r = j.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const hit = document.elementFromPoint(cx, cy);
  const cs = getComputedStyle(j);
  return { rect: { x: r.x, y: r.y, w: r.width, h: r.height }, cx, cy, hit: hit && (hit.id || hit.tagName), pe: cs.pointerEvents, display: cs.display, opacity: cs.opacity };
});
console.log('JOY', JSON.stringify(info));

const before = await page.evaluate(() => window.MUNDOS3D.player());
const cdp = await ctx.newCDPSession(page);
const { cx, cy } = info;
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - 30, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - 44, id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
await page.waitForTimeout(2500);
const mid = await page.evaluate(() => ({ p: window.MUNDOS3D.player(), knob: document.querySelector('#world3d-joystick i').style.transform }));
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(400);
const after = await page.evaluate(() => window.MUNDOS3D.player());
const d = Math.hypot(mid.p.x - before.x, mid.p.z - before.z);
console.log('TOUCH drag Δ=', d.toFixed(2), 'clip=', mid.p.clip, 'knob=', mid.knob, 'afterClip=', after.clip);

// tamén probamos o rato por se acaso
const before2 = await page.evaluate(() => window.MUNDOS3D.player());
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.mouse.move(cx, cy - 44, { steps: 4 });
await page.waitForTimeout(2500);
const mid2 = await page.evaluate(() => ({ p: window.MUNDOS3D.player(), knob: document.querySelector('#world3d-joystick i').style.transform }));
await page.mouse.up();
console.log('MOUSE drag Δ=', Math.hypot(mid2.p.x - before2.x, mid2.p.z - before2.z).toFixed(2), 'clip=', mid2.p.clip, 'knob=', mid2.knob);

await browser.close();
srv.kill('SIGTERM');
