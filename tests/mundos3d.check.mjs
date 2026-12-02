/* Verificación Fase 3 — Mundos interiores 3D de XOGO PAU.
   Comproba que o mundo se constrúe con WebGL real (shaders e píxeles),
   que Dudu aparece en terceira persoa, que a cámara e os controis
   responden, que o portal abre o cuestionario orixinal e que ao volver
   non se perde nada do estado (illa, estrelas, reliquias, desbloqueos).

   Uso: node tests/mundos3d.check.mjs     (código de saída 0 = todo OK)
*/
import pw from '/opt/appjet/browser/node_modules/playwright/index.js';
import { spawn } from 'node:child_process';

const { chromium } = pw;
const PORT = Number(process.env.XOGO_TEST_PORT || 3131);
const BASE = `http://127.0.0.1:${PORT}/`;

const results = [];
function check(name, ok, info) {
  results.push({ name, ok: !!ok, info: info === undefined ? '' : String(info) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info === undefined ? '' : '  → ' + info}`);
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.js'], {
      cwd: new URL('..', import.meta.url).pathname,
      env: { ...process.env, PORT: String(PORT) },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; reject(new Error('O servidor non arrancou en 15s')); }
    }, 15000);
    child.stdout.on('data', (buf) => {
      if (!settled && /servidor estático en/.test(String(buf))) {
        settled = true; clearTimeout(timer); resolve(child);
      }
    });
    child.stderr.on('data', (buf) => process.stderr.write('[server] ' + buf));
    child.on('exit', (code) => {
      if (!settled) { settled = true; clearTimeout(timer); reject(new Error('Servidor saíu con código ' + code)); }
    });
  });
}

let server, browser;
try {
  server = await startServer();
  check('servidor estático responde ao arrancar', true, BASE);

  browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)); });
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 400)));

  await page.goto(BASE, { waitUntil: 'load' });
  check('a portada carga', await page.locator('#hm button').count() > 0);

  await page.locator('#hm button').first().click();
  await page.waitForSelector('#campaign-map:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(400);
  check('mapa 2D amosa as 11 illas', await page.locator('#map-nodes-layer > *').count() === 11);

  // ---------- botón de exploración ligado ao estado do xogo ----------
  const explore = page.locator('#explore-island-btn');
  check('botón «Explorar en 3D» visible', await explore.isVisible());
  check('illa desbloqueada permite explorar', await explore.isEnabled(), await explore.innerText());

  await page.evaluate(() => window.XOGO.selectIsland(5));
  await page.waitForTimeout(250);
  check('illa bloqueada desactiva a exploración',
    !(await explore.isEnabled()) && /Bloqueado/i.test(await explore.innerText()),
    await explore.innerText());
  const lockedOpen = await page.evaluate(() => window.MUNDOS3D.open(5));
  check('o mundo non se abre nunha illa bloqueada', lockedOpen && lockedOpen.ok === false && lockedOpen.reason === 'locked',
    JSON.stringify(lockedOpen));

  await page.evaluate(() => window.XOGO.selectIsland(0));
  await page.waitForTimeout(250);
  check('illa 1 volve estar dispoñible', await explore.isEnabled());

  // ---------- abrir o mundo interior ----------
  await explore.click();
  await page.waitForFunction(
    () => window.MUNDOS3D && window.MUNDOS3D.isOpen() && window.MUNDOS3D.world().ready === true,
    null, { timeout: 60000 });
  check('mundo interior aberto e listo', await page.evaluate(() => window.MUNDOS3D.isOpen()));

  const canvasInfo = await page.evaluate(() => {
    const c = document.querySelector('#world3d-canvas-host canvas');
    if (!c) return { ok: false };
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    return { ok: !!gl, w: c.width, h: c.height, version: gl ? gl.getParameter(gl.VERSION) : '' };
  });
  check('canvas WebGL do mundo creado', canvasInfo.ok && canvasInfo.w > 100,
    `${canvasInfo.w}×${canvasInfo.h} ${canvasInfo.version}`);

  const stats = await page.evaluate(() => window.MUNDOS3D.stats());
  const probe = await page.evaluate(() => window.MUNDOS3D.probe());
  const world = await page.evaluate(() => window.MUNDOS3D.world());
  const player = await page.evaluate(() => window.MUNDOS3D.player());

  check('shaders compilados e ligados', stats.programs >= 3 && !stats.errors.length,
    `programs=${stats.programs} errors=${JSON.stringify(stats.errors)}`);
  check('xeometría 3D real (triángulos)', stats.triangles > 20000,
    `${stats.triangles} triángulos, ${stats.calls} draw calls`);
  check('sen erros GL', probe.glError === 0, 'glError=' + probe.glError);
  check('píxeles con profundidade e cor', probe.unique >= 30 && probe.variance > 40,
    `unique=${probe.unique} variance=${probe.variance} mean=${probe.mean}`);

  const islands = await page.evaluate(() => window.XOGO.getIslands());
  check('mundo correspondente á illa seleccionada',
    world.idx === 0 && world.name.includes(islands[0].name) && world.relic === islands[0].relic,
    `${world.name} · reliquia=${world.relic}`);
  check('estrelas do mundo len do estado do xogo (sen duplicar)',
    world.stars === ((await page.evaluate(() => window.XOGO.mapState(0).islandStars || {}))[islands[0].id] || 0),
    'stars=' + world.stars);
  check('portal e punto de aparición definidos',
    Number.isFinite(world.portal.x) && Number.isFinite(world.portal.y) && world.spawn.z > world.portal.z,
    JSON.stringify(world.portal) + ' spawn=' + JSON.stringify(world.spawn));

  // ---------- Dudu en terceira persoa ----------
  check('Dudu 3D presente con esqueleto', player.bones >= 14, player.bones + ' ósos');
  check('Dudu é malla 3D con volume', player.triangles > 2000 && player.scale > 0.5 && player.scale < 2.5,
    `triángulos=${player.triangles} escala=${player.scale} alto≈${(1.73 * player.scale).toFixed(2)} m`);
  check('Dudu apoia no terreo do mundo', Number.isFinite(player.y) && Math.abs(player.y) < 6,
    'y=' + player.y);

  // ---------- cámara ----------
  const cam0 = await page.evaluate(() => window.MUNDOS3D.camera());
  await page.mouse.move(640, 470);
  await page.mouse.down();
  await page.mouse.move(900, 500, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const cam1 = await page.evaluate(() => window.MUNDOS3D.camera());
  check('arrastrar xira a cámara', Math.abs(cam1.yaw - cam0.yaw) > 0.2,
    `Δyaw=${Math.round((cam1.yaw - cam0.yaw) * 100) / 100}`);

  await page.mouse.move(640, 470);
  await page.mouse.wheel(0, -420);
  await page.waitForTimeout(300);
  const cam2 = await page.evaluate(() => window.MUNDOS3D.camera());
  check('roda achega a vista', cam2.dist < cam1.dist - 0.5,
    `${Math.round(cam1.dist * 10) / 10} → ${Math.round(cam2.dist * 10) / 10}`);
  check('zoom limitado (non se perde o mundo)', cam2.dist >= 4.4 && cam2.dist <= 26.1, 'dist=' + cam2.dist);

  // ---------- movemento e animación ----------
  const before = await page.evaluate(() => window.MUNDOS3D.player());
  await page.keyboard.down('w');
  let walkedOk = true;
  try {
    await page.waitForFunction((start) => {
      const p = window.MUNDOS3D.player();
      return Math.hypot(p.x - start.x, p.z - start.z) > 0.8;
    }, before, { timeout: 25000, polling: 120 });
  } catch (e) { walkedOk = false; }
  const walking = await page.evaluate(() => window.MUNDOS3D.player());
  await page.keyboard.up('w');

  const moved = Math.hypot(walking.x - before.x, walking.z - before.z);
  check('W anda polo mundo', walkedOk, 'Δ=' + Math.round(moved * 100) / 100 + ' unidades');
  check('animación de camiñar mentres se move', walking.clip === 'walk' && walking.moving,
    `clip=${walking.clip} speed=${walking.speed}`);

  let idleOk = true;
  try {
    await page.waitForFunction(
      () => window.MUNDOS3D.player().clip === 'idle' && !window.MUNDOS3D.player().moving,
      null, { timeout: 20000, polling: 120 });
  } catch (e) { idleOk = false; }
  const stoppedClip = await page.evaluate(() => window.MUNDOS3D.player().clip);
  check('volve a idle ao parar', idleOk, 'clip=' + stoppedClip);

  await page.click('#world3d-run');
  await page.keyboard.down('w');
  let runOk = true;
  try {
    await page.waitForFunction(
      () => window.MUNDOS3D.player().clip === 'run' && window.MUNDOS3D.player().speed > 4.5,
      null, { timeout: 20000, polling: 120 });
  } catch (e) { runOk = false; }
  const running = await page.evaluate(() => window.MUNDOS3D.player());
  await page.keyboard.up('w');
  await page.click('#world3d-run');
  check('botón correr activa a animación run', runOk,
    `clip=${running.clip} speed=${running.speed}`);

  // ---------- portal e misión existente ----------
  await page.evaluate(() => window.MUNDOS3D.teleport(0, -5.2));
  await page.waitForFunction(() => window.MUNDOS3D.nearPortal() === true, null, { timeout: 5000 });
  check('ao achegarse ao portal actívase o aviso', await page.locator('#world3d-prompt').isVisible());

  await page.click('#world3d-enter');
  await page.waitForSelector('#quiz:not([hidden])', { timeout: 10000 });
  const quizText = (await page.locator('#quiz').innerText()).replace(/\s+/g, ' ');
  const questionText = await page.locator('#q').innerText();
  check('o portal abre o cuestionario orixinal',
    /Obxectivo\s*1\/15/.test(quizText) && questionText.trim().length > 10,
    quizText.slice(0, 55) + ' | ' + questionText.slice(0, 45));
  check('ao entrar péchase o mundo 3D', await page.evaluate(() => !window.MUNDOS3D.isOpen()));

  // ---------- volta ao mapa sen perder nada ----------
  await page.locator('#mn').click();
  await page.waitForSelector('#campaign-map:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(500);
  check('volta ao mapa 2D con 11 illas', await page.locator('#map-nodes-layer > *').count() === 11);

  await page.waitForTimeout(300);
  check('botón de exploración segue dispoñible tras a misión', await explore.isEnabled());
  await explore.click();
  await page.waitForFunction(
    () => window.MUNDOS3D && window.MUNDOS3D.isOpen() && window.MUNDOS3D.world().ready === true,
    null, { timeout: 60000 });
  await page.click('#world3d-exit');
  await page.waitForSelector('#campaign-map:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(400);
  check('botón «Volver ao arquipélago» pecha o mundo',
    (await page.evaluate(() => !window.MUNDOS3D.isOpen())) &&
    await page.locator('#map-nodes-layer > *').count() === 11);

  const stateOk = await page.evaluate(() => {
    const B = window.XOGO;
    if (!B) return null;
    const g = B.mapState(-1), b0 = B.mapState(0);
    return {
      globalUnlocked: g.unlockedIsland,
      block0: b0.unlockedIsland,
      globalIslands: B.islandsForMode(-1).length,
      blockIslands: B.islandsForMode(0).length,
      currentIslands: B.getIslands().length,
      firstName: B.getIslands()[0].name,
      maps: Object.keys(B.progress().maps || {}).length,
      mode: B.getMode()
    };
  });
  check('estado, desbloqueos e illas orixinais intactos',
    !!stateOk && stateOk.globalIslands === 11 && stateOk.blockIslands === 11 &&
    stateOk.currentIslands === 11 && stateOk.globalUnlocked >= 1 && stateOk.block0 >= 1 &&
    stateOk.maps >= 1 && stateOk.firstName === islands[0].name,
    JSON.stringify(stateOk));

  // ---------- móbil: viewport pequeno, joystick táctil e calidade adaptada ----------
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2
  });
  const mpage = await mobileCtx.newPage();
  const mErrors = [];
  mpage.on('pageerror', (e) => mErrors.push(String(e).slice(0, 300)));
  await mpage.goto(BASE, { waitUntil: 'load' });
  await mpage.locator('#hm button').first().click();
  await mpage.waitForSelector('#campaign-map:not([hidden])', { timeout: 10000 });
  await mpage.waitForTimeout(400);
  await mpage.evaluate(() => window.XOGO.selectIsland(0));
  await mpage.waitForTimeout(300);
  await mpage.locator('#explore-island-btn').click();
  await mpage.waitForFunction(
    () => window.MUNDOS3D && window.MUNDOS3D.isOpen() && window.MUNDOS3D.world().ready === true,
    null, { timeout: 90000 });

  const mobile = await mpage.evaluate(() => ({
    stats: window.MUNDOS3D.stats(),
    joyVisible: !!document.querySelector('#world3d-joystick') &&
      getComputedStyle(document.querySelector('#world3d-joystick')).display !== 'none',
    player: window.MUNDOS3D.player(),
    canvas: !!document.querySelector('#world3d-canvas-host canvas')
  }));
  check('móbil: o mundo 3D constrúese no viewport pequeno',
    mobile.canvas && mobile.stats.triangles > 5000 && !mobile.stats.errors.length,
    `triángulos=${mobile.stats.triangles} low=${mobile.stats.low}`);
  check('móbil: joystick táctil visible e Dudu presente',
    mobile.joyVisible && mobile.player.bones >= 14, 'joy=' + mobile.joyVisible);

  const joyBox = await mpage.locator('#world3d-joystick').boundingBox();
  let joyWalkOk = false;
  if (joyBox) {
    const cx = joyBox.x + joyBox.width / 2, cy = joyBox.y + joyBox.height / 2;
    const mBefore = await mpage.evaluate(() => window.MUNDOS3D.player());
    const cdp = await mobileCtx.newCDPSession(mpage);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1, radiusX: 8, radiusY: 8, force: 1 }]
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: cx, y: cy - 44, id: 1, radiusX: 8, radiusY: 8, force: 1 }]
    });
    try {
      await mpage.waitForFunction((start) => {
        const p = window.MUNDOS3D.player();
        return Math.hypot(p.x - start.x, p.z - start.z) > 0.4;
      }, mBefore, { timeout: 25000, polling: 120 });
      joyWalkOk = true;
    } catch (e) { joyWalkOk = false; }
    const knobMoved = await mpage.evaluate(() => {
      const t = document.querySelector('#world3d-joystick i').style.transform;
      return t && t !== 'translate(0px,0px)' && t !== 'translate(0, 0)';
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    check('móbil: o joystick móvese ao arrastrar', !!knobMoved, 'transform=' + knobMoved);
  }
  check('móbil: arrastrar o joystick move a Dudu', joyWalkOk, 'joystick=' + !!joyBox);
  check('móbil: sen excepcións JS', mErrors.length === 0, mErrors.join(' / '));
  await mobileCtx.close();

  check('sen excepcións JS na páxina', pageErrors.length === 0, pageErrors.join(' / '));
  const shaderErrors = consoleErrors.filter(t => /Shader Error|WebGLProgram|INVALID_OPERATION|INVALID_VALUE/i.test(t));
  check('sen erros de shader en consola', shaderErrors.length === 0, shaderErrors.join(' / '));

  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} comprobacións OK`);
  process.exitCode = failed.length ? 1 : 0;
} catch (err) {
  console.error('ERRO na verificación:', err && err.message ? err.message : err);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) server.kill('SIGTERM');
}
