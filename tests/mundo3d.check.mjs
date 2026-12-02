/* Verificación Fase 1 — Mapa 3D de XOGO PAU.
   Comproba que o arquipélago se renderiza con WebGL real (shaders compilados
   e píxeles con variación), que as 11 illas existen, que a selección se
   sincroniza co xogo 2D, que se pode entrar nunha misión e que a volta ao
   mapa 2D non perde nada.

   Uso: node tests/mundo3d.check.mjs     (código de saída 0 = todo OK)
*/
import pw from '/opt/appjet/browser/node_modules/playwright/index.js';
import { spawn } from 'node:child_process';

const { chromium } = pw;
const PORT = Number(process.env.XOGO_TEST_PORT || 3123);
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
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400));
  });
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 400)));

  await page.goto(BASE, { waitUntil: 'load' });
  check('a portada carga', await page.locator('#hm button').count() > 0);

  // 1) O mapa 2D orixinal segue funcionando
  await page.locator('#hm button').first().click();
  await page.waitForSelector('#campaign-map:not([hidden])', { timeout: 10000 });
  const nodes2d = await page.locator('#map-nodes-layer > *').count();
  check('mapa 2D amosa as 11 illas', nodes2d === 11, nodes2d + ' nodos');
  check('selector 2D/3D visible', await page.locator('#view-switch').isVisible());

  // 2) Cambio a 3D: WebGL real
  await page.click('#vs-3d');
  await page.waitForFunction(() => window.__XOGO3D__ && window.__XOGO3D__.ready === true, null, { timeout: 60000 });
  check('mapa 3D listo', true);

  const webglOk = await page.evaluate(() => {
    const c = document.querySelector('#map3d-canvas-host canvas');
    if (!c) return { ok: false };
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    return { ok: !!gl, w: c.width, h: c.height, version: gl ? gl.getParameter(gl.VERSION) : '' };
  });
  check('canvas WebGL creado', webglOk.ok && webglOk.w > 100, `${webglOk.w}×${webglOk.h} ${webglOk.version}`);

  const stats = await page.evaluate(() => window.__XOGO3D__.stats());
  const probe = await page.evaluate(() => window.__XOGO3D__.probe());
  const islands = await page.evaluate(() => window.__XOGO3D__.islands());

  check('shaders compilados e ligados', stats.programs >= 3 && !stats.errors.length,
    `programs=${stats.programs} errors=${JSON.stringify(stats.errors)}`);
  check('xeometría 3D real (triángulos)', stats.triangles > 50000, `${stats.triangles} triángulos, ${stats.calls} draw calls`);
  check('sen erros GL', probe.glError === 0, 'glError=' + probe.glError);
  check('píxeles con profundidade e cor', probe.unique >= 40 && probe.variance > 50,
    `unique=${probe.unique} variance=${probe.variance} mean=${probe.mean}`);
  check('11 illas no mundo 3D', islands.length === 11, islands.map(i => i.name).join(' | '));
  check('alturas e tamaños distintos', new Set(islands.map(i => i.peak)).size >= 5 &&
    new Set(islands.map(i => i.R)).size >= 5,
    'peaks=' + new Set(islands.map(i => i.peak)).size + ' radios=' + new Set(islands.map(i => i.R)).size);

  const labels = await page.locator('.lbl3d').count();
  check('11 etiquetas flotantes', labels === 11, labels + ' etiquetas');
  check('mapa 2D agochado pero intacto', await page.locator('#map-viewport').isHidden());
  check('aviso sen WebGL oculto', await page.locator('#map3d-nogl').isHidden());

  // 2b) DUDU 3D (Fase 2)
  const dudu = await page.evaluate(() => window.__XOGO3D__.dudu());
  const EXPECTED_CLIPS = ['idle', 'walk', 'run', 'talk', 'celebrate', 'sad', 'point', 'teleport'];
  check('Dudu 3D presente no arquipélago', dudu.present && dudu.visible,
    `island=${dudu.island} scale=${dudu.scale} pos=${JSON.stringify(dudu.position)}`);
  check('Dudu ten esqueleto articulado (ósos)', dudu.bones >= 14, dudu.bones + ' ósos');
  check('Dudu ten as 8 animacións', EXPECTED_CLIPS.every(n => dudu.clips.includes(n)) && dudu.clips.length === 8,
    dudu.clips.join(','));
  check('Dudu non é un sprite: xeometría 3D real (GLB ou malla)', dudu.present && (dudu.isGLB || dudu.bones >= 14),
    dudu.isGLB ? 'GLB externo' : 'malla procedural con ósos');

  // xeometría propia de Dudu: moitos triángulos e volume real (non un plano)
  const dims = await page.evaluate(() => window.__XOGO3D__.dudu());
  check('Dudu é xeometría 3D con volume (non un sprite plano)',
    dims.triangles > 2000 && dims.size.z > 0.4 && dims.size.y > 1.5,
    `triángulos=${dims.triangles} tamaño=${JSON.stringify(dims.size)}`);

  // botón para amosar/agochar o personaxe
  await page.click('#map3d-dudu-toggle');
  await page.waitForTimeout(250);
  const afterHide = await page.evaluate(() => window.__XOGO3D__.dudu());
  await page.click('#map3d-dudu-toggle');
  await page.waitForTimeout(250);
  const afterShow = await page.evaluate(() => window.__XOGO3D__.dudu());
  check('botón Dudu 3D agocha e amosa o personaxe',
    afterHide.visible === false && afterShow.visible === true,
    `agochado=${afterHide.visible} amosado=${afterShow.visible}`);

  // as 8 animacións actívanse dende JavaScript
  const clipResults = [];
  for (const name of EXPECTED_CLIPS) {
    await page.evaluate((n) => window.__XOGO3D__.playDudu(n), name);
    await page.waitForTimeout(120);
    const cur = (await page.evaluate(() => window.__XOGO3D__.dudu())).clip;
    clipResults.push(`${name}:${cur === name ? 'ok' : 'fail(' + cur + ')'}`);
  }
  check('as 8 animacións actívanse por JavaScript',
    clipResults.every(s => s.endsWith(':ok')), clipResults.join(' '));

  // reaccións ligadas ao sistema actual (mesmos textos do xogo)
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('xogo:dudu-reaction', { detail: { ok: false, msg: 'Proba triste' } })));
  await page.waitForTimeout(200);
  const sadState = await page.evaluate(() => window.__XOGO3D__.dudu());
  const sadBubble = await page.locator('#map3d-dudu-bubble').innerText();
  check('Dudu reacciona a un fallo (triste)', sadState.mood === 'sad' && sadState.clip === 'sad',
    `mood=${sadState.mood} clip=${sadState.clip}`);
  check('burbulla de Dudu amosa o texto do xogo', /Proba triste/.test(sadBubble) &&
    (await page.locator('#map3d-dudu-bubble').getAttribute('class')).includes('is-on'), sadBubble.replace(/\s+/g, ' '));

  await page.evaluate(() => window.dispatchEvent(new CustomEvent('xogo:dudu-reaction', { detail: { ok: true, msg: 'Proba acerto' } })));
  await page.waitForTimeout(200);
  const happyState = await page.evaluate(() => window.__XOGO3D__.dudu());
  check('Dudu celebra un acerto', happyState.mood === 'happy' && happyState.clip === 'celebrate',
    `mood=${happyState.mood} clip=${happyState.clip}`);

  // visibilidade dende varios ángulos de cámara
  const angleVis = [];
  for (const dx of [-260, 0, 260]) {
    if (dx !== 0) {
      await page.mouse.move(640, 520);
      await page.mouse.down();
      await page.mouse.move(640 + dx, 520, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(300);
    }
    const st = await page.evaluate(() => {
      const d = window.__XOGO3D__.dudu();
      const b = document.getElementById('map3d-dudu-bubble');
      return { visible: d.visible, island: d.island, bubble: b ? b.style.display !== 'none' : false };
    });
    angleVis.push(st.visible && st.island === 0);
  }
  check('Dudu visible ao xirar a cámara', angleVis.every(Boolean), angleVis.join(','));
  await page.click('#map3d-reset');
  await page.waitForTimeout(400);

  // o Dudu 2D orixinal segue dispoñible (a función que o debuxa non se tocou)
  const dudu2d = await page.evaluate(() => {
    let fn = null, name = '';
    for (const k in window) {
      if (/^getDudu/i.test(k) && typeof window[k] === 'function') { fn = window[k]; name = k; break; }
    }
    const happy = fn ? fn('happy', false) : '';
    const sad = fn ? fn('sad', false) : '';
    return { name, happy: happy.length, sad: sad.length, hasSvg: /<svg/i.test(happy) && /<svg/i.test(sad) };
  });
  check('Dudu 2D orixinal conservado (getDuduSVG)',
    dudu2d.hasSvg && dudu2d.happy > 500, `${dudu2d.name} happy=${dudu2d.happy} sad=${dudu2d.sad}`);

  // 3) Selección sincronizada co xogo existente
  const targetLabel = page.locator('.lbl3d:not(.is-selected):not(.is-hidden)').first();
  const clickedName = await targetLabel.locator('.lbl3d-name').innerText();
  await targetLabel.click();
  await page.waitForTimeout(400);
  const dockTitle = await page.locator('#selected-island-title').innerText();
  const dockDesc = await page.locator('#selected-island-desc').innerText();
  check('selección no 3D actualiza o panel do xogo', dockTitle.includes(clickedName), clickedName + ' → ' + dockTitle);
  check('descrición e vidas do sistema orixinal', /15 preguntas/.test(dockDesc), dockDesc.slice(0, 60));
  check('illa bloqueada recoñécese e non deixa entrar',
    !(await page.locator('#enter-island-btn').isEnabled()) && /Bloqueada/i.test(await page.locator('#enter-island-btn').innerText()),
    await page.locator('#enter-island-btn').innerText());
  check('marcado visual da illa seleccionada', await page.locator('.lbl3d.is-selected').count() === 1);
  check('a illa seleccionada segue no mapa (non entra soa)', await page.locator('#map3d-shell').isVisible());

  // 4) Cámara: xiro, zoom e vista inicial
  const p0 = await page.locator('.lbl3d').nth(2).boundingBox();
  await page.mouse.move(640, 520);
  await page.mouse.down();
  await page.mouse.move(880, 548, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  const p1 = await page.locator('.lbl3d').nth(2).boundingBox();
  check('arrastrar xira a cámara', p0 && p1 && Math.abs(p0.x - p1.x) > 3,
    `Δx=${p0 && p1 ? Math.round(Math.abs(p0.x - p1.x)) : 'n/a'}px`);

  await page.mouse.wheel(0, -420);
  await page.waitForTimeout(350);
  const p2 = await page.locator('.lbl3d').nth(2).boundingBox();
  check('roda fai zoom', p1 && p2 && (Math.abs(p1.x - p2.x) > 1 || Math.abs(p1.y - p2.y) > 1),
    `Δ=${p1 && p2 ? Math.round(Math.hypot(p1.x - p2.x, p1.y - p2.y)) : 'n/a'}px`);

  await page.click('#map3d-reset');
  await page.waitForTimeout(400);
  const probeReset = await page.evaluate(() => window.__XOGO3D__.probe());
  check('botón vista inicial restaura sen erros', probeReset.ok && probeReset.glError === 0);

  // 5) Illa desbloqueada + entrar na misión co sistema actual
  const unlockedLabel = page.locator('.lbl3d[data-idx="0"]');
  check('etiqueta da illa desbloqueada visible', await unlockedLabel.isVisible());
  await unlockedLabel.click();
  await page.waitForTimeout(400);
  check('illa desbloqueada permite entrar', await page.locator('#enter-island-btn').isEnabled(),
    await page.locator('#enter-island-btn').innerText());
  check('panel sincronizado coa illa desbloqueada',
    (await page.locator('#selected-island-title').innerText()).includes(islands[0].name),
    await page.locator('#selected-island-title').innerText());
  await page.click('#enter-island-btn');
  await page.waitForSelector('#quiz:not([hidden])', { timeout: 10000 });
  const quizText = (await page.locator('#quiz').innerText()).replace(/\s+/g, ' ');
  const questionText = await page.locator('#q').innerText();
  check('entrar na illa abre o cuestionario orixinal',
    /Obxectivo\s*1\/15/.test(quizText) && questionText.trim().length > 10,
    quizText.slice(0, 55) + ' | ' + questionText.slice(0, 45));

  // 6) Volta ao mapa (botón do propio cuestionario) e despois ao mapa 2D
  await page.locator('#mn').click();
  await page.waitForTimeout(700);
  if (!(await page.locator('#campaign-map').isVisible())) {
    await page.locator('#hm button').first().click();
    await page.waitForSelector('#campaign-map:not([hidden])');
  }
  await page.click('#vs-2d');
  await page.waitForTimeout(400);
  check('volta ao mapa 2D visible', await page.locator('#map-viewport').isVisible());
  check('mapa 3D agochado tras volver', await page.locator('#map3d-shell').isHidden());
  const nodesBack = await page.locator('#map-nodes-layer > *').count();
  check('as 11 illas 2D seguen aí', nodesBack === 11, nodesBack + ' nodos');
  const stateOk = await page.evaluate(() => {
    const B = window.XOGO;
    if (!B) { return null; }
    const g = B.mapState(-1), b0 = B.mapState(0), b4 = B.mapState(4);
    return {
      globalUnlocked: g.unlockedIsland, block0: b0.unlockedIsland, block4: b4.unlockedIsland,
      islands: B.islandsForMode(-1).length + B.islandsForMode(0).length,
      stars: Object.keys(g.islandStars || {}).length,
      relics: Object.keys(g.islandRelics || {}).length,
      key: localStorage.getItem('xogopau_v7_block_worlds') !== null
    };
  });
  check('estado, desbloqueos e illas orixinais intactos',
    !!stateOk && stateOk.islands === 22 && stateOk.globalUnlocked >= 1 && stateOk.block4 >= 1,
    JSON.stringify(stateOk));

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
