/* ============================================================
   XOGO PAU · MUNDOS INTERIORES 3D — Fase 3
   Mundos explorables en terceira persoa, un por illa, construídos
   con Three.js sobre o estado que xa existe no xogo.

   Regras desta fase:
   · NON duplica puntuacións, vidas, estrelas, reliquias nin
     desbloqueos: le sempre window.XOGO e inicia a misión coa
     función que xa usa o xogo (XOGO.enterIsland).
   · O mapa 2D e o cuestionario orixinais quedan intactos.
   · Só se constrúe un mundo á vez e libérase ao saír.
   · Se WebGL non está dispoñible, non se abre e séguese no 2D.
   ============================================================ */

import * as THREE from './vendor/three.module.js';
import { createDudu } from './dudu3d.js';

(function () {
  'use strict';

  /* ---------------- utilidades ---------------- */
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(x, z, seed) {
    var n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function valueNoise(x, z, seed) {
    var xi = Math.floor(x), zi = Math.floor(z);
    var xf = x - xi, zf = z - zi;
    var u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    var a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
    var c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  function fbm(x, z, seed) {
    var s = 0, amp = 0.6, f = 1;
    for (var i = 0; i < 3; i++) { s += valueNoise(x * f, z * f, seed + i * 13) * amp; amp *= 0.5; f *= 2.07; }
    return s;
  }

  /* ---------------- calidade / dispositivo ---------------- */
  var isTouch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var LOW = isTouch || (navigator.hardwareConcurrency || 4) <= 4 ||
    (window.devicePixelRatio || 1) > 2.5;

  var R_WORLD = 26;          // radio do mundo interior
  var WATER_Y = -0.62;
  var SPAWN = { x: 0, z: 6.4 };
  var PORTAL = { x: 0, z: -6.4 };

  /* ---------------- paletas e estilos por illa ---------------- */
  var PALETTES = {
    dna:      { sky: ['#071a2e', '#123a5a'], fog: '#0b2740', ground: ['#1b3b52', '#2f6f7a', '#3fa08c'], accent: '#22d3ee', water: '#0b4f6c', prop: 'dna' },
    ice:      { sky: ['#062b3f', '#0e7490'], fog: '#0b4a63', ground: ['#cfe9f5', '#7cc7e8', '#2b6f8f'], accent: '#67e8f9', water: '#0e7490', prop: 'molecule' },
    sugar:    { sky: ['#3b1d0f', '#7c3f12'], fog: '#4a2612', ground: ['#f5d08a', '#e0a44a', '#8a5a24'], accent: '#fbbf24', water: '#7c4a12', prop: 'molecule' },
    lipid:    { sky: ['#2a1206', '#5b2c12'], fog: '#3a1a08', ground: ['#d9b382', '#a9784a', '#5f4326'], accent: '#f59e0b', water: '#5b2c12', prop: 'molecule' },
    protein:  { sky: ['#1a1030', '#3b2a5a'], fog: '#241640', ground: ['#b9a7d6', '#7c6bb0', '#3f3570'], accent: '#c084fc', water: '#2a1f52', prop: 'helix' },
    enzyme:   { sky: ['#0f2027', '#203a43'], fog: '#16303a', ground: ['#9fd6c1', '#4f9e86', '#2a5c50'], accent: '#34d399', water: '#1f5a52', prop: 'helix' },
    cell:     { sky: ['#071b2a', '#0f3b4a'], fog: '#0c2e3c', ground: ['#a7e3d0', '#4fb59a', '#1f6b5c'], accent: '#2dd4bf', water: '#0f4a52', prop: 'cell' },
    membrane: { sky: ['#1b1220', '#432a4a'], fog: '#2a1c33', ground: ['#e9c7e0', '#b07fb0', '#5a3f66'], accent: '#f0abfc', water: '#3a2a4a', prop: 'cell' },
    mito:     { sky: ['#2b0d0d', '#5a1f12'], fog: '#3a1410', ground: ['#f2b08a', '#c96a3f', '#6e2f1d'], accent: '#fb7185', water: '#5a1f12', prop: 'mito' },
    chloro:   { sky: ['#08240f', '#0f4a22'], fog: '#0d3a1a', ground: ['#b8f2a0', '#4caf50', '#1b5e20'], accent: '#86efac', water: '#0f4a22', prop: 'chloro' },
    neuron:   { sky: ['#0b1026', '#1e2a5a'], fog: '#131a3a', ground: ['#c7d2fe', '#7c8cf8', '#3b3f8f'], accent: '#a5b4fc', water: '#1a2050', prop: 'neuron' },
    brain:    { sky: ['#1a0b20', '#3f1a4a'], fog: '#2a1233', ground: ['#f0c8e8', '#b06aa8', '#5a2f5a'], accent: '#f9a8d4', water: '#3a1a42', prop: 'brain' },
    lab2:     { sky: ['#1a1206', '#3a2a10'], fog: '#2a1e0a', ground: ['#e8d9a8', '#b39a5c', '#5c4a22'], accent: '#fde047', water: '#3a2a10', prop: 'lab' },
    grove:    { sky: ['#04222b', '#0a5a6a'], fog: '#063a46', ground: ['#f0e2b8', '#c2b280', '#5c6a4a'], accent: '#38bdf8', water: '#0a5a6a', prop: 'grove' },
    spain:    { sky: ['#1b2a12', '#3f5a20'], fog: '#26361a', ground: ['#f5e6b8', '#c9b06a', '#6a5a2a'], accent: '#fbbf24', water: '#2a4a5a', prop: 'spain' },
    earth:    { sky: ['#04121f', '#0a3a5a'], fog: '#082a44', ground: ['#a7f3d0', '#22c55e', '#1e3a8a'], accent: '#38bdf8', water: '#0a3a5a', prop: 'earth' },
    solar:    { sky: ['#05040f', '#1a1030'], fog: '#0a0820', ground: ['#d9c7a8', '#8a6a4a', '#3a2a1a'], accent: '#fbbf24', water: null, prop: 'solar', stars: true },
    galaxy:   { sky: ['#02030a', '#0a0a24'], fog: '#05051a', ground: ['#c7d2fe', '#4c4a8f', '#1a1a3a'], accent: '#a78bfa', water: null, prop: 'galaxy', stars: true },
    universe: { sky: ['#01020a', '#050518'], fog: '#03031a', ground: ['#dbeafe', '#5b6bb0', '#141a3a'], accent: '#f0abfc', water: null, prop: 'universe', stars: true },
    microbe:  { sky: ['#0a1a10', '#123a20'], fog: '#0d2a18', ground: ['#c8f0b0', '#6aa84f', '#2a5a2a'], accent: '#a3e635', water: '#12402a', prop: 'microbe' },
    immune:   { sky: ['#2a0a14', '#5a1220'], fog: '#3a0f1a', ground: ['#ffd0c8', '#e07a6a', '#7a2a2a'], accent: '#fca5a5', water: '#5a1220', prop: 'immune' },
    crystal:  { sky: ['#0a1020', '#1a2440'], fog: '#101a30', ground: ['#c7e0ff', '#6a8ac0', '#2a3a6a'], accent: '#93c5fd', water: '#122a44', prop: 'crystal' }
  };

  // Correspondencia dos 66 temas do xogo coas paletas anteriores.
  var THEME_ALIAS = {
    dna: 'dna', replication: 'dna', transcription: 'dna', translation: 'dna', geneticCode: 'dna', mutation: 'dna', nucleotide: 'dna', nucleus: 'cell', cycle: 'cell',
    water: 'ice', membrane: 'membrane', cellTheory: 'cell', wall: 'chloro', cytoskeleton: 'cell', er: 'cell', golgi: 'cell', lysosome: 'cell',
    mito: 'mito', krebs: 'mito', respChain: 'mito', atp: 'mito', glycolysis: 'mito', lightPhase: 'chloro', calvin: 'chloro', chloro: 'chloro',
    neuron: 'neuron', brain: 'brain', einstein: 'lab2', grove: 'grove', spain: 'spain', earth: 'earth', solar: 'solar', milkyway: 'galaxy', universe: 'universe',
    sugar: 'sugar', steroid: 'lipid', polysac: 'sugar', lipid: 'lipid', amino: 'protein', protein: 'protein', enzyme: 'enzyme',
    bacteria: 'microbe', archaea: 'microbe', yeast: 'microbe', protozoa: 'microbe', virus: 'microbe', retrovirus: 'microbe', growth: 'microbe',
    sterile: 'lab2', biotech: 'lab2', crispr: 'lab2', health: 'immune', barrier: 'immune', phagocyte: 'immune', complement: 'immune',
    antigen: 'immune', bcell: 'immune', tcell: 'immune', primaryResp: 'immune', memoryResp: 'immune', vaccine: 'immune', allergy: 'immune', immunoDef: 'immune'
  };
  function styleFor(theme) {
    var key = THEME_ALIAS[theme] || 'crystal';
    return PALETTES[key] || PALETTES.crystal;
  }

  /* ---------------- estado ---------------- */
  var shell = null, host = null, renderer = null, scene = null, camera = null;
  var worldGroup = null, dudu = null, duduApi = null;
  var portalGroup = null, portalRing = null, portalCore = null;
  var waterMat = null, skyMat = null, starPts = null;
  var clock = null, raf = 0;
  var state = {
    open: false, idx: -1, mode: -1, name: '', theme: '', relic: '', stars: 0, hasRelic: false,
    seed: 1, style: PALETTES.dna, ready: false, errors: [], nearPortal: false, entering: false
  };
  var player = { x: SPAWN.x, y: 0, z: SPAWN.z, yaw: Math.PI, speed: 0, clip: 'idle', scale: 1 };
  var cam = { yaw: 0, pitch: 0.34, dist: 11, tx: 0, ty: 1.1, tz: 0 };
  var input = { x: 0, y: 0, run: false, keys: {} };
  var keys = input.keys;
  var pointers = {};
  var drag = null, pinch = null;
  var joy = null;
  var el = {};
  var lastTime = 0;

  /* ---------------- obxectivos (Fase 4) e calidade (Fase 6) ---------------- */
  var objectives = {
    samples: 0, total: 0, nodes: [], powered: false,
    emote: null, emoteT: 0, stepT: 0,
    quality: LOW ? 'low' : 'high'
  };
  try {
    var savedQuality = localStorage.getItem('xogopau_world_quality');
    if (savedQuality === 'low' || savedQuality === 'high') { objectives.quality = savedQuality; }
  } catch (e) { /* almacenamento bloqueado */ }

  /* ---------------- DOM ---------------- */
  function ensureShell() {
    if (shell) { return shell; }
    shell = document.createElement('div');
    shell.id = 'world3d-shell';
    shell.hidden = true;
    shell.innerHTML =
      '<div id="world3d-canvas-host"></div>' +
      '<div id="world3d-top">' +
        '<div class="w3d-tag"><b id="world3d-title">Mundo</b><span id="world3d-sub"></span></div>' +
        '<div class="w3d-stars" id="world3d-stars" aria-label="Estrelas da illa"></div>' +
        '<b class="w3d-samples" id="world3d-samples" aria-live="polite">🔬 0/3</b>' +
        '<button type="button" class="w3d-btn" id="world3d-quality">✨ Calidade: Alta</button>' +
        '<button type="button" class="w3d-btn" id="world3d-exit">← Volver ao arquipélago</button>' +
      '</div>' +
      '<div id="world3d-bubble"><b>Dudu</b><span id="world3d-bubble-msg"></span></div>' +
      '<div id="world3d-prompt" hidden>Pulsa <kbd>E</kbd> ou toca «Entrar na misión»</div>' +
      '<div id="world3d-actions">' +
        '<button type="button" class="w3d-go" id="world3d-enter">🚪 Entrar na misión</button>' +
        '<button type="button" class="w3d-btn" id="world3d-run" aria-pressed="false">🏃 Correr</button>' +
      '</div>' +
      '<div id="world3d-joystick" aria-hidden="true"><i></i></div>' +
      '<div id="world3d-hint">WASD / frechas para andar · arrastra para xirar · roda ou pellizca para achegar</div>' +
      '<div id="world3d-loading"><span></span> Abrindo o mundo…</div>' +
      '<div id="world3d-nogl" hidden>O teu dispositivo non pode amosar este mundo 3D. Segues a xogar no mapa 2D sen perder nada.</div>';
    document.body.appendChild(shell);

    el.title = document.getElementById('world3d-title');
    el.sub = document.getElementById('world3d-sub');
    el.stars = document.getElementById('world3d-stars');
    el.samples = document.getElementById('world3d-samples');
    el.quality = document.getElementById('world3d-quality');
    el.exit = document.getElementById('world3d-exit');
    el.enter = document.getElementById('world3d-enter');
    el.run = document.getElementById('world3d-run');
    el.prompt = document.getElementById('world3d-prompt');
    el.bubbleMsg = document.getElementById('world3d-bubble-msg');
    el.hint = document.getElementById('world3d-hint');
    el.loading = document.getElementById('world3d-loading');
    el.nogl = document.getElementById('world3d-nogl');
    el.joy = document.getElementById('world3d-joystick');
    el.joyKnob = el.joy.querySelector('i');
    host = document.getElementById('world3d-canvas-host');

    el.exit.onclick = function () { close(true); };
    el.enter.onclick = function () { enterMission(); };
    el.run.onclick = function () {
      input.run = !input.run;
      el.run.setAttribute('aria-pressed', input.run ? 'true' : 'false');
      el.run.classList.toggle('is-on', input.run);
    };
    el.quality.textContent = '✨ Calidade: ' + qualityLabel();
    el.quality.onclick = function () {
      setQuality(objectives.quality === 'low' ? 'high' : 'low');
      playSfx('click');
    };
    if (!isTouch) { el.joy.style.display = 'none'; }
    return shell;
  }

  /* ---------------- WebGL ---------------- */
  var webglChecked = null;
  function supported() {
    if (webglChecked !== null) { return webglChecked; }
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
      webglChecked = !!gl;
      var lose = gl && gl.getExtension('WEBGL_lose_context');
      if (lose) { lose.loseContext(); }
    } catch (e) { webglChecked = false; }
    return webglChecked;
  }

  /* ---------------- altura do terreo ---------------- */
  function terrainHeight(x, z) {
    var r = Math.hypot(x, z);
    var flat = smoothstep(7.5, 13, r);           // zona central chairada
    var h = (fbm(x * 0.075, z * 0.075, state.seed) - 0.5) * 4.4 * flat;
    h += smoothstep(18, 26, r) * 1.5;            // bordo elevado
    return h;
  }

  /* ---------------- mundo ---------------- */
  function buildWorld(isl) {
    var style = state.style;
    state.ready = false;
    state.errors = [];

    renderer = new THREE.WebGLRenderer({ antialias: !LOW, powerPreference: 'high-performance', alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW ? 1.25 : 2));
    renderer.setSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight, false);
    renderer.domElement.id = 'world3d-canvas';
    host.appendChild(renderer.domElement);
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = !LOW;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) { renderer.outputColorSpace = THREE.SRGBColorSpace; }
    if ('toneMapping' in renderer) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; }

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(new THREE.Color(style.fog), 30, 92);

    camera = new THREE.PerspectiveCamera(52, 1, 0.1, 700);
    worldGroup = new THREE.Group();
    scene.add(worldGroup);

    /* ceo */
    skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(style.sky[0]) }, bottom: { value: new THREE.Color(style.sky[1]) }, uTime: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; uniform float uTime; varying vec3 vP;' +
        'void main(){ float h = clamp(vP.y/320.0*0.5+0.5, 0.0, 1.0); vec3 c = mix(bottom, top, pow(h,0.85));' +
        'float glow = pow(max(0.0, dot(normalize(vP), normalize(vec3(0.45,0.55,0.35)))), 8.0);' +
        'c += glow * 0.16; gl_FragColor = vec4(c,1.0); }'
    });
    var sky = new THREE.Mesh(new THREE.SphereGeometry(320, 28, 18), skyMat);
    worldGroup.add(sky);

    /* estrelas nas illas cósmicas */
    if (style.stars) {
      var n = LOW ? 500 : 1000;
      var pos = new Float32Array(n * 3);
      var rnd = mulberry32(state.seed + 7);
      for (var i = 0; i < n; i++) {
        var u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, rad = 150 + rnd() * 140;
        var s = Math.sqrt(1 - u * u);
        pos[i * 3] = Math.cos(th) * s * rad;
        pos[i * 3 + 1] = Math.abs(u) * rad * 0.9 + 10;
        pos[i * 3 + 2] = Math.sin(th) * s * rad;
      }
      var sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      starPts = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.15, sizeAttenuation: true, transparent: true, opacity: 0.9, fog: false }));
      worldGroup.add(starPts);
    }

    /* luces */
    var hemi = new THREE.HemisphereLight(new THREE.Color(style.sky[1]), new THREE.Color(style.ground[2]), 1.15);
    worldGroup.add(hemi);
    var sun = new THREE.DirectionalLight(0xfff2d6, 2.1);
    sun.position.set(14, 22, 10);
    sun.castShadow = !LOW;
    if (sun.shadow) {
      sun.shadow.mapSize.set(LOW ? 512 : 1024, LOW ? 512 : 1024);
      sun.shadow.camera.left = -22; sun.shadow.camera.right = 22;
      sun.shadow.camera.top = 22; sun.shadow.camera.bottom = -22;
      sun.shadow.camera.near = 1; sun.shadow.camera.far = 60;
      sun.shadow.bias = -0.0007;
    }
    worldGroup.add(sun);
    worldGroup.add(new THREE.AmbientLight(0xffffff, 0.22));

    /* terreo */
    var seg = LOW ? 48 : 78;
    var geo = new THREE.PlaneGeometry(R_WORLD * 2, R_WORLD * 2, seg, seg);
    geo.rotateX(-Math.PI / 2);
    var posAttr = geo.attributes.position;
    var colors = new Float32Array(posAttr.count * 3);
    var cLow = new THREE.Color(style.ground[0]);
    var cMid = new THREE.Color(style.ground[1]);
    var cHigh = new THREE.Color(style.ground[2]);
    var tmp = new THREE.Color();
    for (var v = 0; v < posAttr.count; v++) {
      var vx = posAttr.getX(v), vz = posAttr.getZ(v);
      var rr = Math.hypot(vx, vz);
      var edge = smoothstep(R_WORLD, R_WORLD * 0.82, rr); // 1 dentro, 0 no bordo
      var h = terrainHeight(vx, vz) - (1 - edge) * 2.2;
      posAttr.setY(v, h);
      var t = clamp((h + 1.2) / 3.2, 0, 1);
      if (t < 0.5) { tmp.copy(cLow).lerp(cMid, t / 0.5); }
      else { tmp.copy(cMid).lerp(cHigh, (t - 0.5) / 0.5); }
      colors[v * 3] = tmp.r; colors[v * 3 + 1] = tmp.g; colors[v * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    var groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02 });
    var ground = new THREE.Mesh(geo, groundMat);
    ground.receiveShadow = !LOW;
    worldGroup.add(ground);

    /* acantilado / bordo */
    var cliffMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.ground[2]).multiplyScalar(0.55), roughness: 0.98, metalness: 0.0, side: THREE.DoubleSide });
    var cliff = new THREE.Mesh(new THREE.CylinderGeometry(R_WORLD * 0.99, R_WORLD * 0.82, 9, 56, 1, true), cliffMat);
    cliff.position.y = -4.6;
    worldGroup.add(cliff);

    /* auga */
    if (style.water) {
      waterMat = new THREE.ShaderMaterial({
        transparent: true, fog: false, depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uDeep: { value: new THREE.Color(style.water) },
          uShallow: { value: new THREE.Color(style.accent) }
        },
        vertexShader: 'uniform float uTime; varying vec2 vUv; varying float vWave;' +
          'void main(){ vUv = uv; vec3 p = position;' +
          'p.y += sin(p.x*0.55 + uTime*1.1)*0.10 + sin(p.z*0.42 + uTime*1.5)*0.08;' +
          'vWave = p.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }',
        fragmentShader: 'uniform vec3 uDeep; uniform vec3 uShallow; uniform float uTime; varying vec2 vUv; varying float vWave;' +
          'void main(){ float d = smoothstep(-0.18, 0.18, vWave);' +
          'vec3 c = mix(uDeep, uShallow, d*0.55);' +
          'float sparkle = pow(max(0.0, sin(vUv.x*90.0 + uTime*2.0)*sin(vUv.y*70.0 - uTime*1.6)), 24.0);' +
          'c += sparkle * 0.35; gl_FragColor = vec4(c, 0.86); }'
      });
      var water = new THREE.Mesh(new THREE.PlaneGeometry(220, 220, 72, 72), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.y = WATER_Y;
      worldGroup.add(water);
    }

    /* vexetación instanciada */
    scatterVegetation(style);

    /* decoración temática */
    buildProps(style.prop, style);

    /* portal de misión */
    buildPortal(style);

    /* pedestais de estrelas (só lectura do estado) */
    buildPedestals(style);

    /* mostras biolóxicas recollibles (Fase 4) */
    buildSamples(style);

    /* Dudu en terceira persoa */
    duduApi = createDudu({ low: LOW, shadows: !LOW });
    dudu = duduApi.root;
    var box = new THREE.Box3().setFromObject(dudu);
    var size = new THREE.Vector3();
    box.getSize(size);
    player.scale = size.y > 0.01 ? 1.78 / size.y : 0.52;
    dudu.scale.setScalar(player.scale);
    dudu.position.set(player.x, terrainHeight(player.x, player.z), player.z);
    dudu.rotation.y = player.yaw;
    worldGroup.add(dudu);
    duduApi.play('idle', { restart: true });

    clock = new THREE.Clock();
    resize();
    state.ready = true;
  }

  /* ---------------- vexetación ---------------- */
  function scatterVegetation(style) {
    var rnd = mulberry32(state.seed + 31);
    var kind = 'forest';
    if (/grove|spain|earth/.test(state.theme)) { kind = 'tropical'; }
    if (/solar|galaxy|universe/.test(state.theme)) { kind = 'crystal'; }
    if (/dna|mito|neuron|brain|lab2|cell|membrane/.test(state.theme)) { kind = 'none'; }

    var count = LOW ? 90 : 190;
    var trunkGeo = new THREE.CylinderGeometry(0.13, 0.2, 1.6, 6);
    var leafGeo = new THREE.ConeGeometry(0.95, 2.2, 7);
    var bushGeo = new THREE.SphereGeometry(0.55, 8, 6);
    var trunkMat = new THREE.MeshStandardMaterial({ color: kind === 'tropical' ? 0x8a6a44 : 0x5b4632, roughness: 0.95 });
    var leafMat = new THREE.MeshStandardMaterial({ color: kind === 'crystal' ? 0x93c5fd : (kind === 'tropical' ? 0x2f9e6a : 0x2f7d4f), roughness: 0.86, metalness: kind === 'crystal' ? 0.35 : 0.02, flatShading: true });

    if (kind === 'none') { return; }
    var imTrunk = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    var imLeaf = new THREE.InstancedMesh(leafGeo, leafMat, count);
    var imBush = new THREE.InstancedMesh(bushGeo, leafMat, Math.floor(count * 0.7));
    var d = new THREE.Object3D();
    var placed = 0, bush = 0;
    for (var i = 0; i < count * 3 && placed < count; i++) {
      var ang = rnd() * Math.PI * 2;
      var rad = 13 + rnd() * 10.5;
      var x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      var y = terrainHeight(x, z);
      var s = 0.75 + rnd() * 0.9;
      d.position.set(x, y + 0.8 * s, z);
      d.rotation.set(0, rnd() * Math.PI, 0);
      d.scale.set(s, s, s);
      d.updateMatrix();
      imTrunk.setMatrixAt(placed, d.matrix);
      d.position.set(x, y + 2.1 * s, z);
      d.updateMatrix();
      imLeaf.setMatrixAt(placed, d.matrix);
      placed++;
      if (bush < imBush.count && rnd() > 0.45) {
        var bx = x + (rnd() - 0.5) * 3, bz = z + (rnd() - 0.5) * 3;
        d.position.set(bx, terrainHeight(bx, bz) + 0.4, bz);
        d.scale.setScalar(0.7 + rnd() * 0.6);
        d.updateMatrix();
        imBush.setMatrixAt(bush++, d.matrix);
      }
    }
    imTrunk.count = placed; imLeaf.count = placed; imBush.count = bush;
    imTrunk.instanceMatrix.needsUpdate = true;
    imLeaf.instanceMatrix.needsUpdate = true;
    imBush.instanceMatrix.needsUpdate = true;
    imTrunk.castShadow = imLeaf.castShadow = !LOW;
    imTrunk.receiveShadow = imLeaf.receiveShadow = !LOW;
    worldGroup.add(imTrunk, imLeaf, imBush);

    /* rochas */
    var rockGeo = new THREE.DodecahedronGeometry(0.7, 0);
    var rockMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.ground[2]).multiplyScalar(0.8), roughness: 0.98, flatShading: true });
    var rocks = new THREE.InstancedMesh(rockGeo, rockMat, LOW ? 26 : 52);
    for (var k = 0; k < rocks.count; k++) {
      var a2 = rnd() * Math.PI * 2, r2 = 12 + rnd() * 12;
      var rx = Math.cos(a2) * r2, rz = Math.sin(a2) * r2;
      d.position.set(rx, terrainHeight(rx, rz) + 0.25, rz);
      d.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      d.scale.setScalar(0.6 + rnd() * 1.2);
      d.updateMatrix();
      rocks.setMatrixAt(k, d.matrix);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.castShadow = !LOW;
    worldGroup.add(rocks);
  }

  /* ---------------- decoración temática ---------------- */
  function addMesh(geo, mat, x, y, z, parent) {
    var m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (!LOW) { m.castShadow = true; m.receiveShadow = true; }
    (parent || worldGroup).add(m);
    return m;
  }
  function capsule(r, len, cap) {
    if (THREE.CapsuleGeometry) { return new THREE.CapsuleGeometry(r, len, cap || 6, 12); }
    return new THREE.CylinderGeometry(r, r, len + r * 2, 12);
  }

  function buildProps(kind, style) {
    var g = new THREE.Group();
    var accent = new THREE.Color(style.accent);
    var glow = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.6, roughness: 0.35, metalness: 0.2 });
    var solid = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.ground[1]), roughness: 0.7, metalness: 0.15 });
    var rnd = mulberry32(state.seed + 91);
    var i, t, a;

    if (kind === 'dna') {
      var rungs = LOW ? 26 : 44, hel = 1.35, rad = 3.4, baseY = 0;
      var sph = new THREE.SphereGeometry(0.42, 10, 8);
      var bar = new THREE.CylinderGeometry(0.07, 0.07, 1, 6);
      for (i = 0; i < rungs; i++) {
        t = i * 0.34;
        var y = baseY + i * hel * 0.42;
        for (var sgn = -1; sgn <= 1; sgn += 2) {
          var x = Math.cos(t) * rad * sgn, z = Math.sin(t) * rad * sgn;
          var m = new THREE.Mesh(sph, sgn > 0 ? glow : solid);
          m.position.set(x, y, z); g.add(m);
        }
        var barM = new THREE.Mesh(bar, solid);
        barM.position.set(Math.cos(t) * rad / 2, y, Math.sin(t) * rad / 2);
        barM.rotation.z = Math.PI / 2;
        barM.rotation.y = -t;
        barM.scale.set(1, rad * 2, 1);
        g.add(barM);
      }
      g.position.set(0, terrainHeight(0, -17) + 2, -17);
      g.scale.setScalar(0.9);
    } else if (kind === 'mito') {
      for (i = 0; i < 3; i++) {
        var cap = new THREE.Mesh(capsule(1.5, 4.2), solid);
        cap.position.set(-4 + i * 4, terrainHeight(-4 + i * 4, -15) + 2.4, -15);
        cap.rotation.z = Math.PI / 2 + (i - 1) * 0.3;
        g.add(cap);
        var crista = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.12, 8, 20), glow);
        crista.position.copy(cap.position);
        crista.rotation.y = Math.PI / 2;
        g.add(crista);
      }
    } else if (kind === 'neuron') {
      var soma = new THREE.Mesh(new THREE.SphereGeometry(2.1, 16, 12), solid);
      soma.position.set(0, terrainHeight(0, -16) + 2.6, -16);
      g.add(soma);
      for (i = 0; i < 7; i++) {
        a = i / 7 * Math.PI * 2;
        var den = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 5.2, 6), glow);
        den.position.set(Math.cos(a) * 3.6, soma.position.y + Math.sin(a) * 1.5 + 0.4, -16 + Math.sin(a) * 3.6);
        den.rotation.z = Math.PI / 2 - a * 0.3;
        den.rotation.x = a * 0.2;
        g.add(den);
      }
    } else if (kind === 'brain') {
      for (i = 0; i < 2; i++) {
        var hem = new THREE.Mesh(new THREE.SphereGeometry(3, 18, 14), solid);
        hem.scale.set(0.85, 0.95, 1.15);
        hem.position.set(i ? 2.7 : -2.7, terrainHeight(0, -16) + 3, -16);
        g.add(hem);
        var fold = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.16, 6, 18), glow);
        fold.position.copy(hem.position);
        fold.position.y += 1.4;
        fold.rotation.x = Math.PI / 2;
        g.add(fold);
      }
    } else if (kind === 'lab') {
      var volc = new THREE.Mesh(new THREE.ConeGeometry(5, 7, 14), solid);
      volc.position.set(-7, terrainHeight(-7, -17) + 3.2, -17);
      g.add(volc);
      var lava = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.2, 12), glow);
      lava.position.set(-7, volc.position.y + 3.4, -17);
      g.add(lava);
      for (i = 0; i < 3; i++) {
        var flask = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.2, 10), new THREE.MeshStandardMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.55, roughness: 0.2 }));
        flask.position.set(3 + i * 2.2, terrainHeight(3 + i * 2.2, -14) + 1.1, -14);
        g.add(flask);
        var bub = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), glow);
        bub.position.set(flask.position.x, flask.position.y + 1.6, -14);
        g.add(bub);
      }
    } else if (kind === 'grove') {
      for (i = 0; i < 5; i++) {
        a = i / 5 * Math.PI * 2;
        var px = Math.cos(a) * 15, pz = Math.sin(a) * 15;
        var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, 4.4, 6), solid);
        trunk.position.set(px, terrainHeight(px, pz) + 2.2, pz);
        trunk.rotation.z = 0.14;
        g.add(trunk);
        for (var l = 0; l < 5; l++) {
          var leaf = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.6, 5), glow);
          leaf.position.set(px + Math.cos(l * 1.256) * 0.8, trunk.position.y + 2.6, pz + Math.sin(l * 1.256) * 0.8);
          leaf.rotation.z = Math.cos(l * 1.256) * 0.9;
          leaf.rotation.x = Math.sin(l * 1.256) * 0.9;
          g.add(leaf);
        }
      }
      for (i = 0; i < 6; i++) {
        var sh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffe6c0, roughness: 0.6 }));
        sh.scale.set(1, 0.6, 1.3);
        sh.position.set((rnd() - 0.5) * 10, terrainHeight(0, 2) + 0.2, 2 + (rnd() - 0.5) * 6);
        g.add(sh);
      }
    } else if (kind === 'spain') {
      var mesa = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 2.4, 10), solid);
      mesa.position.set(0, terrainHeight(0, -17) + 1.2, -17);
      g.add(mesa);
      var faro = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 6, 10), solid);
      faro.position.set(9, terrainHeight(9, -12) + 3, -12);
      g.add(faro);
      var luz = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2, 10), glow);
      luz.position.set(9, faro.position.y + 3.6, -12);
      g.add(luz);
    } else if (kind === 'earth') {
      var globe = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 18), new THREE.MeshStandardMaterial({ color: 0x1e6fd9, roughness: 0.5, metalness: 0.1 }));
      globe.position.set(0, terrainHeight(0, -17) + 6, -17);
      g.add(globe);
      for (i = 0; i < 5; i++) {
        var cont = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), new THREE.MeshStandardMaterial({ color: 0x2fa84f, roughness: 0.8 }));
        a = i / 5 * Math.PI * 2;
        cont.position.set(Math.cos(a) * 3.6, globe.position.y + Math.sin(a * 2) * 2.2, -17 + Math.sin(a) * 3.6);
        cont.scale.set(1, 0.75, 1.2);
        g.add(cont);
      }
    } else if (kind === 'solar') {
      var sunM = new THREE.Mesh(new THREE.SphereGeometry(2.2, 18, 14), glow);
      sunM.position.set(0, terrainHeight(0, -17) + 5, -17);
      g.add(sunM);
      for (i = 0; i < 3; i++) {
        var ring = new THREE.Mesh(new THREE.TorusGeometry(5 + i * 3, 0.12, 8, 48), new THREE.MeshStandardMaterial({ color: style.accent, emissive: style.accent, emissiveIntensity: 0.7, roughness: 0.4 }));
        ring.position.copy(sunM.position);
        ring.rotation.x = Math.PI / 2 + i * 0.18;
        g.add(ring);
        var pl = new THREE.Mesh(new THREE.SphereGeometry(0.8 + i * 0.25, 14, 10), solid);
        pl.position.set(5 + i * 3, sunM.position.y, -17);
        g.add(pl);
      }
    } else if (kind === 'galaxy') {
      var n = LOW ? 420 : 900;
      var arr = new Float32Array(n * 3);
      for (i = 0; i < n; i++) {
        var arm = i % 3, tt = i / n;
        var ang = arm * (Math.PI * 2 / 3) + tt * 7.5;
        var rr = 2 + tt * 16;
        arr[i * 3] = Math.cos(ang) * rr;
        arr[i * 3 + 1] = (rnd() - 0.5) * 2.2;
        arr[i * 3 + 2] = Math.sin(ang) * rr;
      }
      var gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      var pts = new THREE.Points(gg, new THREE.PointsMaterial({ color: accent, size: 0.32, sizeAttenuation: true, transparent: true, opacity: 0.95 }));
      pts.position.set(0, terrainHeight(0, -17) + 6, -17);
      pts.rotation.x = 0.5;
      g.add(pts);
      var core = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), glow);
      core.position.copy(pts.position);
      g.add(core);
    } else if (kind === 'universe') {
      var m = LOW ? 260 : 520;
      var ua = new Float32Array(m * 3);
      for (i = 0; i < m; i++) {
        var u2 = rnd() * 2 - 1, th2 = rnd() * Math.PI * 2, rad2 = 6 + rnd() * 18;
        var sq = Math.sqrt(1 - u2 * u2);
        ua[i * 3] = Math.cos(th2) * sq * rad2;
        ua[i * 3 + 1] = u2 * rad2 * 0.7 + 8;
        ua[i * 3 + 2] = Math.sin(th2) * sq * rad2 - 6;
      }
      var ug = new THREE.BufferGeometry();
      ug.setAttribute('position', new THREE.BufferAttribute(ua, 3));
      g.add(new THREE.Points(ug, new THREE.PointsMaterial({ color: accent, size: 0.5, sizeAttenuation: true, transparent: true, opacity: 0.9 })));
      var sn = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), glow);
      sn.position.set(0, 8, -14);
      g.add(sn);
    } else if (kind === 'microbe') {
      for (i = 0; i < 4; i++) {
        var bac = new THREE.Mesh(capsule(0.7, 2.2), solid);
        bac.position.set(-6 + i * 4, terrainHeight(-6 + i * 4, -15) + 1.2, -15);
        bac.rotation.z = Math.PI / 2 + rnd() * 0.6;
        g.add(bac);
        var sp = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.9, 5), glow);
        sp.position.set(bac.position.x, bac.position.y + 1.1, bac.position.z);
        g.add(sp);
      }
    } else if (kind === 'immune') {
      for (i = 0; i < 3; i++) {
        var ab = new THREE.Group();
        var stem = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.4, 8), solid);
        stem.position.y = 1.7;
        ab.add(stem);
        for (var arm = -1; arm <= 1; arm += 2) {
          var a2m = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.2, 8), solid);
          a2m.position.set(arm * 0.8, 3.9, 0);
          a2m.rotation.z = arm * -0.7;
          ab.add(a2m);
        }
        ab.position.set(-5 + i * 5, terrainHeight(-5 + i * 5, -15), -15);
        g.add(ab);
      }
    } else if (kind === 'cell') {
      var cell = new THREE.Mesh(new THREE.SphereGeometry(3.6, 20, 16), new THREE.MeshStandardMaterial({ color: 0x7fe3c4, transparent: true, opacity: 0.45, roughness: 0.3 }));
      cell.position.set(0, terrainHeight(0, -17) + 4, -17);
      g.add(cell);
      var nuc = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), glow);
      nuc.position.copy(cell.position);
      g.add(nuc);
    } else {
      /* cristais xenéricos */
      for (i = 0; i < 7; i++) {
        a = i / 7 * Math.PI * 2;
        var cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.6 + rnd() * 0.9, 0), i % 2 ? glow : solid);
        cr.position.set(Math.cos(a) * 13, terrainHeight(Math.cos(a) * 13, Math.sin(a) * 13) + 1, Math.sin(a) * 13);
        cr.rotation.set(rnd(), rnd(), rnd());
        g.add(cr);
      }
    }

    if (g.children.length) { worldGroup.add(g); }
  }

  /* ---------------- portal e pedestais ---------------- */
  function buildPortal(style) {
    portalGroup = new THREE.Group();
    var py = terrainHeight(PORTAL.x, PORTAL.z) + 2.0;
    portalGroup.position.set(PORTAL.x, py, PORTAL.z);
    var ringMat = new THREE.MeshStandardMaterial({ color: style.accent, emissive: style.accent, emissiveIntensity: 1.8, roughness: 0.3, metalness: 0.4 });
    portalRing = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.16, 12, 44), ringMat);
    portalGroup.add(portalRing);
    portalCore = new THREE.Mesh(new THREE.CircleGeometry(1.66, 40), new THREE.MeshBasicMaterial({ color: style.accent, transparent: true, opacity: 0.3, side: THREE.DoubleSide }));
    portalGroup.add(portalCore);
    var pl = new THREE.PointLight(new THREE.Color(style.accent), 2.2, 14);
    portalGroup.add(pl);
    var n = LOW ? 24 : 44;
    var arr = new Float32Array(n * 3);
    var rnd = mulberry32(state.seed + 5);
    for (var i = 0; i < n; i++) {
      var a = rnd() * Math.PI * 2, r = 1.9 + rnd() * 0.9;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = (rnd() - 0.5) * 3.6;
      arr[i * 3 + 2] = Math.sin(a) * r * 0.25;
    }
    var pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    portalGroup.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: style.accent, size: 0.13, transparent: true, opacity: 0.9 })));
    worldGroup.add(portalGroup);
  }

  function buildPedestals(style) {
    var starMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffb703, emissiveIntensity: 1.4, roughness: 0.35, metalness: 0.5 });
    var offMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8, metalness: 0.2 });
    var baseMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(style.ground[2]), roughness: 0.9 });
    for (var i = 0; i < 3; i++) {
      var x = -2.8 + i * 2.8, z = -1.6;
      var y = terrainHeight(x, z);
      addMesh(new THREE.CylinderGeometry(0.55, 0.75, 0.9, 10), baseMat, x, y + 0.45, z);
      var lit = i < state.stars;
      var orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), lit ? starMat : offMat);
      orb.position.set(x, y + 1.6, z);
      worldGroup.add(orb);
      orb.userData.spin = 0.6 + i * 0.2;
    }
    var rx = 4.8, rz = 3.2, ry = terrainHeight(rx, rz);
    addMesh(new THREE.CylinderGeometry(0.7, 0.95, 1.1, 10), baseMat, rx, ry + 0.55, rz);
    var relicMat = new THREE.MeshStandardMaterial({
      color: state.hasRelic ? 0xffd166 : 0x64748b,
      emissive: state.hasRelic ? 0xffb703 : 0x1e293b,
      emissiveIntensity: state.hasRelic ? 1.7 : 0.25,
      roughness: 0.28, metalness: 0.6
    });
    var relic = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), relicMat);
    relic.position.set(rx, ry + 2.1, rz);
    relic.userData.spin = 0.9;
    worldGroup.add(relic);
    worldGroup.userData.relic = relic;
  }

  /* ---------------- mostras biolóxicas (Fase 4) ---------------- */
  var SAMPLE_LABELS = ['Mostra molecular', 'Mostra celular', 'Mostra de ecosistema'];

  function buildSamples(style) {
    objectives.nodes = [];
    objectives.samples = 0;
    objectives.total = SAMPLE_LABELS.length;
    objectives.powered = false;
    objectives.emote = null;
    objectives.emoteT = 0;
    var rnd = mulberry32(state.seed + 91);
    var coreMat = new THREE.MeshStandardMaterial({
      color: 0xd9f99d, emissive: 0x65a30d, emissiveIntensity: 1.6, roughness: 0.32, metalness: 0.25
    });
    var ringMat = new THREE.MeshStandardMaterial({
      color: 0xecfccb, emissive: 0x84cc16, emissiveIntensity: 0.9, roughness: 0.45, metalness: 0.2, transparent: true, opacity: 0.8
    });
    for (var i = 0; i < SAMPLE_LABELS.length; i++) {
      var a = (Math.PI * 2 / SAMPLE_LABELS.length) * i + rnd() * 0.8 + 0.55;
      var r = 8.4 + rnd() * 2.8;
      var x = Math.cos(a) * r, z = Math.sin(a) * r;
      var y = terrainHeight(x, z);
      var g = new THREE.Group();
      g.position.set(x, y + 1.15, z);
      g.userData.spin = 1.05;
      var core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), coreMat);
      g.add(core);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 8, 26), ringMat);
      ring.rotation.x = Math.PI / 2.6;
      g.add(ring);
      if (!LOW) {
        var halo = new THREE.PointLight(0xa3e635, 0.85, 5.5);
        g.add(halo);
      }
      worldGroup.add(g);
      objectives.nodes.push({ group: g, x: x, z: z, y: y, taken: false, label: SAMPLE_LABELS[i] });
    }
  }

  function setBubble(msg) {
    if (el.bubbleMsg) { el.bubbleMsg.textContent = msg; }
  }

  function playSfx(name) {
    try {
      if (window.XOGO_AUDIO && window.XOGO_AUDIO.play) { window.XOGO_AUDIO.play(name); }
    } catch (e) { /* sen audio */ }
  }

  function emote(name, dur) {
    if (!duduApi) { return; }
    objectives.emote = name;
    objectives.emoteT = dur || 1.2;
    player.clip = name;
    duduApi.play(name, { restart: true });
  }

  function powerPortal() {
    if (portalRing && portalRing.material) {
      portalRing.material.emissiveIntensity = 3.4;
      portalRing.material.color.set(0xffffff);
      portalRing.material.emissive.set(0xffffff);
    }
    if (portalCore && portalCore.material) { portalCore.material.opacity = 0.58; }
    if (portalGroup) { portalGroup.scale.setScalar(1.09); }
    try {
      window.dispatchEvent(new CustomEvent('xogo:portal-powered', { detail: { idx: state.idx } }));
    } catch (e) { /* sen efecto */ }
  }

  function collectSample(node) {
    if (!node || node.taken) { return; }
    node.taken = true;
    objectives.samples++;
    if (node.group) { node.group.visible = false; }
    playSfx('pickup');
    if (objectives.samples >= objectives.total) {
      objectives.powered = true;
      powerPortal();
      emote('celebrate', 1.5);
      setBubble('Atopei as tres mostras! O portal está potenciado: cruza a porta.');
    } else {
      setBubble('Mostra rexistrada: ' + node.label + ' (' + objectives.samples + '/' + objectives.total + ').');
    }
    refreshHud();
    try {
      window.dispatchEvent(new CustomEvent('xogo:sample-collected', {
        detail: { collected: objectives.samples, total: objectives.total, label: node.label, powered: objectives.powered }
      }));
    } catch (e) { /* sen efecto */ }
  }

  /* ---------------- calidade (Fase 6) ---------------- */
  function qualityLabel() { return objectives.quality === 'low' ? 'Rápida' : 'Alta'; }

  function applyQuality() {
    if (!renderer || !host) { return; }
    var low = objectives.quality === 'low';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 2));
    if (renderer.shadowMap) { renderer.shadowMap.enabled = !low; }
    renderer.setSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight, false);
  }

  function setQuality(q) {
    objectives.quality = q === 'low' ? 'low' : 'high';
    try { localStorage.setItem('xogopau_world_quality', objectives.quality); } catch (e) { /* almacenamento bloqueado */ }
    applyQuality();
    if (el.quality) { el.quality.textContent = '✨ Calidade: ' + qualityLabel(); }
    return objectives.quality;
  }

  /* ---------------- controis ---------------- */
  function onKeyDown(e) {
    if (!state.open) { return; }
    var tag = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) { return; }
    var k = e.key.toLowerCase();
    keys[k] = true;
    if (/arrow| /.test(e.key)) { e.preventDefault(); }
    if (k === 'e' && state.nearPortal) { enterMission(); }
    if (k === 'escape') { close(true); }
  }
  function onKeyUp(e) {
    var k = e.key.toLowerCase();
    keys[k] = false;
  }
  function keyVector() {
    var x = 0, y = 0;
    if (keys.w || keys.arrowup) { y += 1; }
    if (keys.s || keys.arrowdown) { y -= 1; }
    if (keys.a || keys.arrowleft) { x -= 1; }
    if (keys.d || keys.arrowright) { x += 1; }
    return { x: x, y: y };
  }

  function onPointerDown(e) {
    if (!state.open) { return; }
    if (e.target && e.target.closest && e.target.closest('#world3d-joystick, #world3d-actions, #world3d-top')) { return; }
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (Object.keys(pointers).length === 2) {
      var ids = Object.keys(pointers);
      var a = pointers[ids[0]], b = pointers[ids[1]];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: cam.dist };
      drag = null;
    } else {
      drag = { x: e.clientX, y: e.clientY };
    }
  }
  function onPointerMove(e) {
    if (!state.open) { return; }
    if (pointers[e.pointerId]) { pointers[e.pointerId] = { x: e.clientX, y: e.clientY }; }
    if (pinch && Object.keys(pointers).length === 2) {
      var ids = Object.keys(pointers);
      var a = pointers[ids[0]], b = pointers[ids[1]];
      var d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 10) { cam.dist = clamp(pinch.dist * (pinch.d / d), 4.5, 26); }
      return;
    }
    if (!drag) { return; }
    cam.yaw -= (e.clientX - drag.x) * 0.0055;
    cam.pitch = clamp(cam.pitch + (e.clientY - drag.y) * 0.0038, 0.02, 1.15);
    drag = { x: e.clientX, y: e.clientY };
  }
  function onPointerUp(e) {
    delete pointers[e.pointerId];
    if (Object.keys(pointers).length < 2) { pinch = null; }
    if (!Object.keys(pointers).length) { drag = null; }
  }
  function onWheel(e) {
    if (!state.open) { return; }
    e.preventDefault();
    cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0012), 4.5, 26);
  }

  function wireJoystick() {
    if (!el.joy || el.joyWired) { return; }
    el.joyWired = true;
    var base = el.joy, knob = el.joyKnob, id = null, cx = 0, cy = 0, R = 46;
    function set(px, py) {
      var dx = px - cx, dy = py - cy;
      var d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      input.x = dx / R;
      input.y = -dy / R;
    }
    base.addEventListener('pointerdown', function (e) {
      if (!state.open) { return; }
      e.preventDefault();
      var r = base.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      id = e.pointerId; base.setPointerCapture(id);
      set(e.clientX, e.clientY);
    });
    base.addEventListener('pointermove', function (e) {
      if (e.pointerId !== id) { return; }
      set(e.clientX, e.clientY);
    });
    function end(e) {
      if (e.pointerId !== id) { return; }
      id = null; input.x = 0; input.y = 0;
      knob.style.transform = 'translate(0,0)';
    }
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
  }

  function resize() {
    if (!renderer || !camera) { return; }
    var w = host.clientWidth || window.innerWidth;
    var h = host.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  /* ---------------- bucle ---------------- */
  function update(dt) {
    var kv = keyVector();
    var ix = clamp(kv.x + input.x, -1, 1);
    var iy = clamp(kv.y + input.y, -1, 1);
    var mag = Math.hypot(ix, iy);
    if (mag > 1) { ix /= mag; iy /= mag; mag = 1; }

    var run = input.run || keys.shift;
    var speed = (run ? 6.2 : 3.3) * mag;

    var fwdX = -Math.sin(cam.yaw), fwdZ = -Math.cos(cam.yaw);
    var rightX = Math.cos(cam.yaw), rightZ = -Math.sin(cam.yaw);
    var dx = fwdX * iy + rightX * ix;
    var dz = fwdZ * iy + rightZ * ix;
    var dl = Math.hypot(dx, dz);
    if (dl > 0.001) { dx /= dl; dz /= dl; }

    player.x += dx * speed * dt;
    player.z += dz * speed * dt;
    var r = Math.hypot(player.x, player.z);
    if (r > R_WORLD - 2.2) {
      player.x = player.x / r * (R_WORLD - 2.2);
      player.z = player.z / r * (R_WORLD - 2.2);
    }
    player.y = terrainHeight(player.x, player.z);
    player.speed = speed;

    if (speed > 0.15) {
      var targetYaw = Math.atan2(dx, dz);
      var diff = ((targetYaw - player.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      player.yaw += diff * Math.min(1, dt * 12);
    }
    dudu.position.set(player.x, player.y, player.z);
    dudu.rotation.y = player.yaw;

    if (objectives.emoteT > 0) {
      objectives.emoteT -= dt;
      if (objectives.emoteT <= 0) { objectives.emote = null; player.clip = ''; }
    } else {
      var want = speed > 4.6 ? 'run' : (speed > 0.2 ? 'walk' : 'idle');
      if (want !== player.clip) { player.clip = want; duduApi.play(want, { restart: false }); }
    }
    duduApi.update(dt);

    /* pasos con son (Fase 5) */
    if (speed > 0.4) {
      objectives.stepT -= dt;
      if (objectives.stepT <= 0) {
        objectives.stepT = speed > 4.6 ? 0.3 : 0.48;
        playSfx('step');
      }
    } else {
      objectives.stepT = 0;
    }

    /* cámara de seguimento */
    var tx = player.x, ty = player.y + 1.15, tz = player.z;
    var k = 1 - Math.exp(-dt * 9);
    cam.tx = lerp(cam.tx, tx, k); cam.ty = lerp(cam.ty, ty, k); cam.tz = lerp(cam.tz, tz, k);
    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var cx = cam.tx + Math.sin(cam.yaw) * cp * cam.dist;
    var cy = cam.ty + sp * cam.dist;
    var cz = cam.tz + Math.cos(cam.yaw) * cp * cam.dist;
    var groundY = terrainHeight(cx, cz) + 0.9;
    if (cy < groundY) { cy = groundY; }
    camera.position.set(cx, cy, cz);
    camera.lookAt(cam.tx, cam.ty, cam.tz);

    /* portal e pedestais */
    if (portalRing) {
      portalRing.rotation.z += dt * 0.8;
      portalCore.material.opacity = 0.24 + Math.sin(performance.now() * 0.003) * 0.08;
      portalCore.lookAt(camera.position);
    }
    worldGroup.traverse(function (o) {
      if (o.userData && o.userData.spin) { o.rotation.y += dt * o.userData.spin; o.position.y += Math.sin(performance.now() * 0.002 + o.position.x) * dt * 0.12; }
    });
    if (waterMat) { waterMat.uniforms.uTime.value += dt; }
    if (skyMat) { skyMat.uniforms.uTime.value += dt; }
    if (starPts) { starPts.rotation.y += dt * 0.006; }

    /* recollida de mostras (Fase 4) */
    for (var si = 0; si < objectives.nodes.length; si++) {
      var node = objectives.nodes[si];
      if (node.taken) { continue; }
      if (Math.hypot(player.x - node.x, player.z - node.z) < 1.85) { collectSample(node); }
    }

    var near = Math.hypot(player.x - PORTAL.x, player.z - PORTAL.z) < 3.6;
    if (near !== state.nearPortal) {
      state.nearPortal = near;
      el.prompt.hidden = !near;
      el.enter.classList.toggle('is-near', near);
    }
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    if (!state.open || !renderer) { return; }
    var dt = Math.min(0.05, clock.getDelta());
    if (document.hidden) { return; }
    update(dt);
    renderer.render(scene, camera);
  }

  /* ---------------- HUD ---------------- */
  function refreshHud() {
    el.title.textContent = state.name;
    el.sub.textContent = 'Reliquia: ' + state.relic;
    var s = '';
    for (var i = 0; i < 3; i++) { s += '<i class="' + (i < state.stars ? 'on' : '') + '">★</i>'; }
    el.stars.innerHTML = s;
    if (el.samples) {
      el.samples.textContent = '🔬 ' + objectives.samples + '/' + objectives.total;
      el.samples.classList.toggle('is-done', objectives.total > 0 && objectives.samples >= objectives.total);
    }
    if (objectives.emoteT > 0) { return; }
    el.bubbleMsg.textContent = state.hasRelic
      ? 'Xa tes a reliquia «' + state.relic + '». Podo acompañarte outra vez.'
      : 'Recolle as 3 mostras e cruza o portal para gañar «' + state.relic + '».';
  }

  /* ---------------- API pública ---------------- */
  function open(idx) {
    var B = window.XOGO;
    if (!B) { return { ok: false, reason: 'no-game' }; }
    if (!supported()) { ensureShell(); el.nogl.hidden = false; return { ok: false, reason: 'nowebgl' }; }
    var islands = B.getIslands();
    if (!islands || !islands.length) { return { ok: false, reason: 'no-islands' }; }
    var isl = islands[idx];
    if (!isl) { return { ok: false, reason: 'bad-index' }; }
    var mode = B.getMode();
    var ms = B.mapState(mode) || {};
    if (isl.id > (ms.unlockedIsland || 1)) { return { ok: false, reason: 'locked' }; }
    if (state.open) { close(false); }

    ensureShell();
    wireJoystick();
    shell.hidden = false;
    el.nogl.hidden = true;
    el.loading.hidden = false;

    state.idx = idx; state.mode = mode; state.name = isl.icon + ' ' + isl.name;
    state.theme = isl.theme || ''; state.relic = isl.relic || '';
    state.stars = (ms.islandStars && ms.islandStars[isl.id]) || 0;
    state.hasRelic = !!(ms.islandRelics && ms.islandRelics[isl.id]);
    state.seed = (isl.id * 97 + (mode + 2) * 131) >>> 0;
    state.style = styleFor(state.theme);
    state.open = true;
    state.ready = false;

    player.x = SPAWN.x; player.z = SPAWN.z; player.y = 0; player.yaw = Math.PI; player.clip = 'idle';
    objectives.samples = 0; objectives.total = 0; objectives.nodes = [];
    objectives.powered = false; objectives.emote = null; objectives.emoteT = 0; objectives.stepT = 0;
    cam.yaw = 0; cam.pitch = 0.34; cam.dist = LOW ? 13 : 11;
    cam.tx = player.x; cam.ty = 1.1; cam.tz = player.z;
    input.x = 0; input.y = 0; input.run = false;
    if (el.run) { el.run.setAttribute('aria-pressed', 'false'); el.run.classList.remove('is-on'); }

    try {
      buildWorld(isl);
    } catch (e) {
      state.errors.push(String((e && e.message) || e));
      el.loading.hidden = true;
      shell.hidden = true;
      state.open = false;
      return { ok: false, reason: 'build', error: String((e && e.message) || e) };
    }

    refreshHud();
    el.loading.hidden = true;
    el.prompt.hidden = true;
    el.enter.classList.remove('is-near');

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', resize);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    clock = new THREE.Clock();
    lastTime = performance.now();
    loop();
    try {
      window.dispatchEvent(new CustomEvent('xogo:world-opened', { detail: { idx: idx, id: isl.id, name: isl.name, mode: mode } }));
    } catch (e) { /* sen efecto */ }
    return { ok: true, idx: idx, name: isl.name, theme: state.theme };
  }

  function disposeWorld() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    objectives.nodes = [];
    objectives.powered = false;
    objectives.emote = null;
    objectives.emoteT = 0;
    portalGroup = null; portalRing = null; portalCore = null;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', resize);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    if (renderer && renderer.domElement) {
      renderer.domElement.removeEventListener('wheel', onWheel);
    }
    if (duduApi) { duduApi.dispose(); duduApi = null; dudu = null; }
    if (worldGroup) {
      worldGroup.traverse(function (o) {
        if (o.isMesh || o.isPoints || o.isLine) {
          if (o.geometry) { o.geometry.dispose(); }
          if (o.material) {
            var mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach(function (m) {
              if (m.map) { m.map.dispose(); }
              if (m.uniforms) { Object.keys(m.uniforms).forEach(function (u) { if (m.uniforms[u] && m.uniforms[u].value && m.uniforms[u].value.dispose) { m.uniforms[u].value.dispose(); } }); }
              m.dispose();
            });
          }
        }
      });
      scene.remove(worldGroup);
      worldGroup = null;
    }
    if (renderer) {
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) { renderer.domElement.parentNode.removeChild(renderer.domElement); }
      renderer = null;
    }
    scene = null; camera = null; clock = null;
    portalGroup = portalRing = portalCore = null;
    waterMat = skyMat = starPts = null;
    state.ready = false;
  }

  function close(toMap) {
    if (!state.open) {
      if (toMap && window.XOGO && window.XOGO.backToMap) { window.XOGO.backToMap(); }
      return false;
    }
    var wasIdx = state.idx;
    disposeWorld();
    state.open = false;
    state.nearPortal = false;
    state.idx = -1;
    if (shell) { shell.hidden = true; }
    if (el.loading) { el.loading.hidden = true; }
    try {
      window.dispatchEvent(new CustomEvent('xogo:world-closed', { detail: { idx: wasIdx } }));
    } catch (e) { /* sen efecto */ }
    if (toMap && window.XOGO && window.XOGO.backToMap) { window.XOGO.backToMap(); }
    return true;
  }

  function enterMission() {
    if (!state.open || state.entering) { return false; }
    var idx = state.idx;
    state.entering = true;
    playSfx('portal');
    try {
      window.dispatchEvent(new CustomEvent('xogo:enter-mission', { detail: { idx: idx } }));
    } catch (e) { /* sen efecto */ }
    var B = window.XOGO;
    close(false);
    state.entering = false;
    if (B && B.enterIsland) { B.enterIsland(idx); return true; }
    return false;
  }

  function stats() {
    return {
      idx: state.idx,
      theme: state.theme,
      ready: state.ready,
      triangles: renderer ? renderer.info.render.triangles : 0,
      calls: renderer ? renderer.info.render.calls : 0,
      programs: renderer && renderer.info.programs ? renderer.info.programs.length : 0,
      shadows: renderer ? renderer.shadowMap.enabled : false,
      low: LOW,
      errors: state.errors.slice(-4),
      water: !!waterMat,
      samples: objectives.samples,
      sampleTotal: objectives.total,
      portalPowered: objectives.powered,
      quality: objectives.quality,
      pixelRatio: renderer ? renderer.getPixelRatio() : 0
    };
  }

  function probe() {
    if (!renderer) { return { ok: false }; }
    renderer.render(scene, camera);
    var c = document.createElement('canvas');
    var w = 160, h = 120;
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    ctx.drawImage(renderer.domElement, 0, 0, w, h);
    var data = ctx.getImageData(0, 0, w, h).data;
    var seen = {}, sum = 0, n = 0, min = 255, max = 0;
    for (var i = 0; i < data.length; i += 4 * 7) {
      var lum = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
      sum += lum; n++;
      if (lum < min) { min = lum; }
      if (lum > max) { max = lum; }
      seen[(data[i] >> 3) + ',' + (data[i + 1] >> 3) + ',' + (data[i + 2] >> 3)] = 1;
    }
    var mean = sum / n, varSum = 0;
    for (var j = 0; j < data.length; j += 4 * 7) {
      var l2 = (data[j] * 0.299 + data[j + 1] * 0.587 + data[j + 2] * 0.114);
      varSum += (l2 - mean) * (l2 - mean);
    }
    var gl = renderer.getContext();
    return {
      ok: true,
      unique: Object.keys(seen).length,
      mean: Math.round(mean),
      variance: Math.round(varSum / n),
      min: min, max: max,
      glError: gl ? gl.getError() : -1
    };
  }

  window.MUNDOS3D = {
    supported: supported,
    open: open,
    close: close,
    isOpen: function () { return state.open; },
    enterMission: enterMission,
    teleport: function (x, z) {
      if (!state.open) { return false; }
      player.x = clamp(x, -R_WORLD + 3, R_WORLD - 3);
      player.z = clamp(z, -R_WORLD + 3, R_WORLD - 3);
      player.y = terrainHeight(player.x, player.z);
      cam.tx = player.x; cam.tz = player.z;
      return true;
    },
    world: function () {
      return {
        idx: state.idx, name: state.name, theme: state.theme,
        relic: state.relic, stars: state.stars, hasRelic: state.hasRelic,
        ready: state.ready, seed: state.seed,
        portal: { x: PORTAL.x, z: PORTAL.z, y: terrainHeight(PORTAL.x, PORTAL.z) + 2 },
        spawn: { x: SPAWN.x, z: SPAWN.z },
        samples: {
          collected: objectives.samples,
          total: objectives.total,
          powered: objectives.powered,
          nodes: objectives.nodes.map(function (n) {
            return { x: Math.round(n.x * 100) / 100, z: Math.round(n.z * 100) / 100, taken: n.taken, label: n.label };
          })
        },
        quality: objectives.quality
      };
    },
    player: function () {
      return {
        x: Math.round(player.x * 100) / 100,
        y: Math.round(player.y * 100) / 100,
        z: Math.round(player.z * 100) / 100,
        yaw: Math.round(player.yaw * 100) / 100,
        clip: player.clip,
        moving: player.speed > 0.2,
        speed: Math.round(player.speed * 100) / 100,
        scale: Math.round(player.scale * 100) / 100,
        bones: duduApi ? Object.keys(duduApi.bones).length : 0,
        triangles: (function () {
          if (!duduApi) { return 0; }
          var t = 0;
          duduApi.root.traverse(function (o) {
            if (o.isMesh && o.geometry) {
              var g = o.geometry;
              t += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3;
            }
          });
          return Math.round(t);
        })()
      };
    },
    camera: function () { return { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist }; },
    nearPortal: function () { return state.nearPortal; },
    setQuality: setQuality,
    stats: stats,
    probe: probe
  };

  /* ---------------- ponte co botón do panel de illa ---------------- */
  function syncExploreButton() {
    var btn = document.getElementById('explore-island-btn');
    if (!btn) { return; }
    var B = window.XOGO;
    if (!B) { return; }
    var idx = B.getSelectedIndex();
    var isl = B.getIslands()[idx];
    if (!isl) { return; }
    var ms = B.mapState(B.getMode()) || {};
    var unlocked = isl.id <= (ms.unlockedIsland || 1);
    var ok = unlocked && supported();
    btn.disabled = !ok;
    btn.dataset.idx = String(idx);
    btn.title = !unlocked ? 'Illa bloqueada pola néboa' : (supported() ? 'Explorar o mundo interior en 3D' : 'O teu dispositivo non pode amosar 3D');
    btn.textContent = unlocked ? '🌍 Explorar en 3D' : '🔒 Mundo bloqueado';
  }

  function wire() {
    var btn = document.getElementById('explore-island-btn');
    if (btn && !btn.dataset.wired) {
      btn.dataset.wired = '1';
      btn.addEventListener('click', function () {
        var B = window.XOGO;
        if (!B) { return; }
        var idx = B.getSelectedIndex();
        var res = open(idx);
        if (!res.ok && res.reason === 'locked') {
          btn.textContent = '🔒 Mundo bloqueado';
        }
      });
    }
    window.addEventListener('xogo:island-selected', syncExploreButton);
    window.addEventListener('xogo:map-opened', function () { setTimeout(syncExploreButton, 30); });
    document.addEventListener('DOMContentLoaded', syncExploreButton);
    syncExploreButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
