/* Pruebas Fases 4-6: mostras recollibles, audio procedural, calidade e ZIP */
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pw from '/opt/appjet/browser/node_modules/playwright/index.js';
const { chromium } = pw;

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 4477;
const BASE = `http://127.0.0.1:${PORT}`;

let pass = 0, fail = 0;
const failures = [];
function check(name, ok, extra) {
  if (ok) { pass++; console.log(`  ok  ${name}${extra ? ' · ' + extra : ''}`); }
  else { fail++; failures.push(name); console.log(`  FAIL ${name}${extra ? ' · ' + extra : ''}`); }
}

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.js'], {
      cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe']
    });
    let ready = false;
    const timer = setTimeout(() => reject(new Error('servidor non arrancou')), 15000);
    child.stdout.on('data', (b) => {
      if (!ready && /http|listen|3000|4477/i.test(String(b))) { ready = true; clearTimeout(timer); resolve(child); }
    });
    child.stderr.on('data', (b) => { if (!ready) { console.log('server stderr:', String(b).slice(0, 200)); } });
    child.on('exit', (code) => { if (!ready) { clearTimeout(timer); reject(new Error('servidor saíu ' + code)); } });
    setTimeout(() => { if (!ready) { ready = true; clearTimeout(timer); resolve(child); } }, 2500);
  });
}

let server, browser;
try {
  server = await startServer();
  check('servidor responde', true, BASE);

  browser = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox']
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') { pageErrors.push(m.text()); } });

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });

  /* ---------- descarga ZIP (Fase 6) ---------- */
  const res = await fetch(BASE + '/descargar/xogo-pau.zip');
  const buf = Buffer.from(await res.arrayBuffer());
  check('ZIP responde 200', res.status === 200, 'status ' + res.status);
  check('ZIP tipo correcto', String(res.headers.get('content-type')).includes('zip'));
  check('ZIP con disposición de descarga', /attachment; filename="xogo-pau\.zip"/.test(String(res.headers.get('content-disposition'))));
  check('ZIP comeza con sinatura PK', buf.slice(0, 2).toString() === 'PK');
  check('ZIP tamaño razoable', buf.length > 400000, (buf.length / 1024).toFixed(0) + ' KB');
  const tmp = '/tmp/xogo-pau-test.zip';
  writeFileSync(tmp, buf);
  const list = execFileSync('unzip', ['-l', tmp], { encoding: 'utf8' });
  const need = ['index.html', 'mundo3d.js', 'mundos3d.js', 'dudu3d.js', 'audio3d.js', 'server.js', 'README.md', 'Dockerfile', 'vendor/three.module.js', 'assets/dudu/LEEME-GLB.md', 'tests/mundos3d.check.mjs', 'respaldo/index-2d-original.html'];
  for (const f of need) { check('ZIP contén ' + f, list.includes(f)); }
  try { unlinkSync(tmp); } catch { /* xa borrado */ }

  /* ---------- entrar ao mundo interior ---------- */
  await page.click('#hm button');
  await page.waitForSelector('#campaign-map:not([hidden])', { timeout: 15000 });
  await page.click('#explore-island-btn');
  await page.waitForSelector('#world3d-shell:not([hidden])', { timeout: 20000 });
  await page.waitForFunction(() => window.MUNDOS3D && window.MUNDOS3D.world(), null, { timeout: 20000 });

  const start = await page.evaluate(() => window.MUNDOS3D.world().samples);
  check('mundo con 3 mostras', start.total === 3, 'total ' + start.total);
  check('ningunha mostra recollida ao entrar', start.collected === 0);
  check('portal sen potenciar ao entrar', start.powered === false);
  check('HUD mostra 0/3', (await page.textContent('#world3d-samples')).includes('0/3'));

  /* ---------- recoller as tres mostras (Fase 4) ---------- */
  for (let i = 0; i < start.nodes.length; i++) {
    const node = start.nodes[i];
    await page.evaluate(({ x, z }) => window.MUNDOS3D.teleport(x, z), { x: node.x, z: node.z });
    await page.waitForFunction((n) => window.MUNDOS3D.world().samples.collected >= n, i + 1, { timeout: 8000 });
    check('mostra ' + (i + 1) + ' recollida', true, node.label);
  }
  const after = await page.evaluate(() => window.MUNDOS3D.world().samples);
  check('as tres mostras contan', after.collected === 3);
  check('portal potenciado tras as mostras', after.powered === true);
  check('todas as mostras consumidas', after.nodes.every((n) => n.taken));
  check('HUD mostra 3/3', (await page.textContent('#world3d-samples')).includes('3/3'));
  check('HUD marca completado', await page.evaluate(() => document.getElementById('world3d-samples').classList.contains('is-done')));

  /* ---------- audio (Fase 5) ---------- */
  const audio = await page.evaluate(() => ({
    exists: !!window.XOGO_AUDIO,
    api: window.XOGO_AUDIO ? Object.keys(window.XOGO_AUDIO).sort() : [],
    state: window.XOGO_AUDIO ? window.XOGO_AUDIO.state() : null,
    btn: !!document.getElementById('xogo-audio-btn')
  }));
  check('API de audio presente', audio.exists, audio.api.join(','));
  check('audio soportado no navegador', !!(audio.state && audio.state.supported));
  check('botón de son no DOM', audio.btn);
  await page.click('#xogo-audio-btn');
  const mutedOn = await page.evaluate(() => ({
    muted: window.XOGO_AUDIO.state().muted,
    stored: localStorage.getItem('xogopau_audio_muted'),
    pressed: document.getElementById('xogo-audio-btn').getAttribute('aria-pressed')
  }));
  check('silenciar funciona', mutedOn.muted === true && mutedOn.pressed === 'true');
  check('preferencia de son gardada', mutedOn.stored === '1');
  await page.click('#xogo-audio-btn');
  const mutedOff = await page.evaluate(() => ({
    muted: window.XOGO_AUDIO.state().muted, stored: localStorage.getItem('xogopau_audio_muted')
  }));
  check('reactivar son funciona', mutedOff.muted === false && mutedOff.stored === '0');

  /* ---------- calidade (Fase 6) ---------- */
  const qLow = await page.evaluate(() => {
    window.MUNDOS3D.setQuality('low');
    return { q: window.MUNDOS3D.stats().quality, pr: window.MUNDOS3D.stats().pixelRatio, label: document.getElementById('world3d-quality').textContent, stored: localStorage.getItem('xogopau_world_quality') };
  });
  check('calidade rápida aplicada', qLow.q === 'low' && qLow.pr <= 1, 'pixelRatio ' + qLow.pr);
  check('etiqueta de calidade actualizada', /Rápida/.test(qLow.label), qLow.label);
  check('calidade gardada', qLow.stored === 'low');
  const qHigh = await page.evaluate(() => {
    window.MUNDOS3D.setQuality('high');
    return { q: window.MUNDOS3D.stats().quality, label: document.getElementById('world3d-quality').textContent };
  });
  check('volta a calidade alta', qHigh.q === 'high' && /Alta/.test(qHigh.label));

  /* ---------- estado do xogo intacto ---------- */
  const gameState = await page.evaluate(() => {
    const list = window.XOGO.getIslands();
    const isl = list[0];
    const ms = window.XOGO.getMapState ? window.XOGO.getMapState() : null;
    return {
      name: isl.name, id: isl.id, count: list.length,
      hasStarsMap: !!(ms && ms.islandStars), unlocked: ms ? ms.unlockedIsland : null
    };
  });
  check('illa 1 conserva nome', gameState.name === 'Illa do ADN', gameState.name);
  check('estado de xogo accesible', gameState.count === 11 && typeof gameState.id === 'number', gameState.count + ' illas');
  check('mapa de estrelas intacto', gameState.hasStarsMap && gameState.unlocked >= 1);

  /* ---------- portal -> misión orixinal ---------- */
  await page.evaluate(() => {
    const w = window.MUNDOS3D.world();
    window.MUNDOS3D.teleport(w.portal.x, w.portal.z - 1.5);
  });
  await page.waitForFunction(() => window.MUNDOS3D.nearPortal(), null, { timeout: 8000 });
  check('portal detecta proximidade', true);
  await page.click('#world3d-enter');
  await page.waitForSelector('#quiz:not([hidden])', { timeout: 15000 });
  check('misión orixinal aberta', true);
  const quiz = await page.evaluate(() => ({
    q: (document.getElementById('q') || {}).textContent || '',
    opts: document.querySelectorAll('#opts .opt, #opts button').length
  }));
  check('pregunta visible', quiz.q.trim().length > 10, quiz.q.slice(0, 48) + '…');
  check('opcións de resposta presentes', quiz.opts >= 2, quiz.opts + ' opcións');

  /* ---------- volver ao mapa 2D ---------- */
  await page.evaluate(() => window.XOGO.backToMap());
  await page.waitForSelector('#campaign-map:not([hidden])', { timeout: 15000 });
  await page.click('#vs-2d');
  await page.waitForTimeout(600);
  const map2d = await page.evaluate(() => ({
    visible: !document.getElementById('campaign-map').hidden,
    islands: document.querySelectorAll('#map-nodes-layer .island-node').length
  }));
  check('mapa 2D segue dispoñible', map2d.visible && map2d.islands >= 11, map2d.islands + ' illas');

  check('sen erros de páxina', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

  await browser.close();
  server.kill('SIGTERM');
} catch (err) {
  console.log('ERRO:', err && err.message);
  fail++;
  try { if (browser) { await browser.close(); } } catch { /* xa pechado */ }
  try { if (server) { server.kill('SIGTERM'); } } catch { /* xa pechado */ }
}

console.log(`\n${pass} pasaron, ${fail} fallaron`);
if (fail) { console.log('Fallos: ' + failures.join(', ')); process.exit(1); }
