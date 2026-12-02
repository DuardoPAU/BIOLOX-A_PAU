/* ============================================================
   XOGO PAU · MAPA 3D — Fase 1
   Capa Three.js engadida POR RIBA do xogo 2D existente.

   Regras desta fase:
   · NON duplica puntuacións, vidas, estrelas nin desbloqueos:
     le e chama sempre a window.XOGO (o motor do xogo orixinal).
   · O mapa 2D segue intacto; o 3D só se amosa cando se escolle.
   · Se WebGL non está dispoñible, volve automaticamente ao 2D.
   ============================================================ */

import * as THREE from './vendor/three.module.js';
import { createDudu, pickDuduLine } from './dudu3d.js';

(function () {
  'use strict';

  /* ---------------- utilidades numéricas ---------------- */
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  function sstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function hash2(x, y, s) {
    var h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return h - Math.floor(h);
  }
  function vnoise(x, y, s) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s);
    var c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function fbm(x, y, s, oct) {
    oct = oct || 4;
    var amp = 0.5, freq = 1, sum = 0, norm = 0;
    for (var i = 0; i < oct; i++) {
      sum += vnoise(x * freq, y * freq, s + i * 17.3) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }
  function rngFrom(seed) {
    var a = (seed * 2654435761) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------- axustes segundo o dispositivo ---------------- */
  var isTouch = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var isMobileUA = /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(navigator.userAgent);
  var LOW = isTouch || isMobileUA || (navigator.hardwareConcurrency || 8) <= 4;
  var Q = {
    rings: LOW ? 16 : 26,
    segs: LOW ? 38 : 68,
    grass: LOW ? 240 : 760,
    treeMul: LOW ? 0.62 : 1,
    bushMul: LOW ? 0.6 : 1,
    rockMul: LOW ? 0.6 : 1,
    clouds: LOW ? 13 : 30,
    shadow: LOW ? 1024 : 2048,
    dpr: LOW ? 1.5 : 2,
    skySegs: LOW ? 24 : 40
  };

  var SVG_W = 1120, SVG_H = 560, SCALE = 0.16;
  var VIEW_KEY = 'xogopau_view_mode';

  /* ---------------- DOM ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  var dom = {
    shell: $('map3d-shell'),
    host: $('map3d-canvas-host'),
    labels: $('map3d-labels'),
    reset: $('map3d-reset'),
    hint: $('map3d-hint'),
    loading: $('map3d-loading'),
    nogl: $('map3d-nogl'),
    btn2d: $('vs-2d'),
    btn3d: $('vs-3d'),
    viewport2d: $('map-viewport'),
    duduBubble: $('map3d-dudu-bubble'),
    duduToggle: $('map3d-dudu-toggle')
  };
  if (!dom.shell || !dom.host) { return; }

  /* ---------------- estado ---------------- */
  var state = {
    mode: '2d',
    ready: false,
    inView: true,
    webgl: null,
    errors: [],
    building: false,
    lastMode: null
  };

  var renderer = null, scene = null, camera = null;
  var clock = null, rafId = 0, lastT = 0;
  var world = null;
  var pickables = [];
  var labelEls = [];
  var timeU = { value: 0 };
  var waterMat = null, waterUni = null;
  var waterfallMats = [];
  var selector = null, hoverRing = null;
  var hoverIdx = -1, selIdx = 0;
  var cloudGroup = null;
  var sunDir = new THREE.Vector3(0.55, 0.62, -0.56).normalize();

  /* Dudu 3D (Fase 2) */
  var dudu = null, duduIsland = -1, duduWalk = null, duduTimers = [], duduBubbleT = 0;

  /* ---------------- paleta por tema ---------------- */
  var THEME_HUE = {
    water: 192, dna: 158, mito: 22, neuron: 278, brain: 320, einstein: 40,
    grove: 172, spain: 96, earth: 205, solar: 46, milkyway: 252, universe: 300,
    cell: 142, membrane: 182, enzyme: 34, gene: 268, protein: 198,
    metabolism: 14, virus: 356, immune: 346, ecology: 120, plant: 100,
    animal: 30, heart: 352, biochem: 210, genetics: 286
  };
  function accentFor(theme, idx) {
    var hue = THEME_HUE[theme];
    if (typeof hue !== 'number') { hue = (idx * 47 + 168) % 360; }
    return new THREE.Color().setHSL(hue / 360, 0.62, 0.56);
  }

  /* ============================================================
     1. RENDERER + ESCENA
     ============================================================ */
  function webglAvailable() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) { return false; }
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) { lose.loseContext(); }
      return true;
    } catch (e) { return false; }
  }

  function captureErrors() {
    window.addEventListener('error', function (e) {
      state.errors.push(String((e && e.message) || 'error'));
      if (state.errors.length > 20) { state.errors.shift(); }
    });
    window.addEventListener('unhandledrejection', function (e) {
      state.errors.push('promise: ' + String((e && e.reason) || ''));
      if (state.errors.length > 20) { state.errors.shift(); }
    });
    var origErr = console.error.bind(console);
    console.error = function () {
      try {
        var msg = Array.prototype.slice.call(arguments).map(String).join(' ');
        if (/shader|program|webgl|three/i.test(msg)) {
          state.errors.push(msg.slice(0, 240));
          if (state.errors.length > 20) { state.errors.shift(); }
        }
      } catch (e) { }
      origErr.apply(null, arguments);
    };
  }

  function initRenderer() {
    if (renderer) { return true; }
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !LOW,
        alpha: false,
        powerPreference: 'high-performance',
        stencil: false
      });
    } catch (e) {
      state.errors.push('renderer: ' + e.message);
      return false;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
    renderer.setSize(dom.host.clientWidth || 800, dom.host.clientHeight || 480, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('aria-label', 'Arquipélago 3D de XOGO PAU');
    renderer.domElement.setAttribute('role', 'img');
    dom.host.appendChild(renderer.domElement);

    clock = new THREE.Clock();
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xc9e4f2, 380, 1250);

    camera = new THREE.PerspectiveCamera(46, 1.7, 0.5, 3000);
    camera.position.set(0, 160, 260);

    buildSky();
    buildLights();
    buildWater();
    buildClouds();
    buildSelector();
    return true;
  }

  function buildSky() {
    var geo = new THREE.SphereGeometry(1700, Q.skySegs, Math.max(12, Math.round(Q.skySegs * 0.5)));
    var pos = geo.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var cTop = new THREE.Color('#1d5f9c');
    var cMid = new THREE.Color('#7fc3e2');
    var cHor = new THREE.Color('#e6f4f8');
    var tmp = new THREE.Color();
    for (var i = 0; i < pos.count; i++) {
      var y = pos.getY(i) / 1700;
      var t = clamp((y + 0.12) / 0.95, 0, 1);
      tmp.copy(cHor).lerp(cMid, clamp(t * 1.7, 0, 1));
      tmp.lerp(cTop, clamp((t - 0.42) / 0.58, 0, 1));
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    var sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false
    }));
    sky.renderOrder = -2;
    scene.add(sky);

    // halo do sol
    var cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    var ctx = cv.getContext('2d');
    var g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,246,1)');
    g.addColorStop(0.25, 'rgba(255,244,205,0.72)');
    g.addColorStop(0.6, 'rgba(255,232,175,0.20)');
    g.addColorStop(1, 'rgba(255,230,170,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    var halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending, fog: false, opacity: 0.95
    }));
    halo.scale.setScalar(420);
    halo.position.copy(sunDir).multiplyScalar(1150);
    halo.renderOrder = -1;
    scene.add(halo);
  }

  function buildLights() {
    var hemi = new THREE.HemisphereLight(0xcdeaff, 0x27412f, 1.25);
    scene.add(hemi);

    var sun = new THREE.DirectionalLight(0xfff3da, 2.45);
    sun.position.copy(sunDir).multiplyScalar(260);
    sun.target.position.set(0, 8, 0);
    sun.castShadow = true;
    var s = sun.shadow;
    s.mapSize.set(Q.shadow, Q.shadow);
    s.camera.left = -130; s.camera.right = 130;
    s.camera.top = 130; s.camera.bottom = -130;
    s.camera.near = 20; s.camera.far = 620;
    s.bias = -0.0006;
    s.normalBias = 0.55;
    s.camera.updateProjectionMatrix();
    scene.add(sun);
    scene.add(sun.target);

    var fill = new THREE.DirectionalLight(0x9fd8ff, 0.55);
    fill.position.set(-180, 120, 150);
    scene.add(fill);
  }

  function buildWater() {
    waterUni = {
      uTime: timeU,
      uDeep: { value: new THREE.Color('#0a3f66') },
      uShallow: { value: new THREE.Color('#2fa9c4') },
      uSky: { value: new THREE.Color('#bfe3f2') },
      uIslands: { value: [] },
      uIslandCount: { value: 0 }
    };
    for (var i = 0; i < 11; i++) { waterUni.uIslands.value.push(new THREE.Vector4(9999, 9999, 0, 0.01)); }

    waterMat = new THREE.ShaderMaterial({
      uniforms: waterUni,
      transparent: false,
      side: THREE.FrontSide,
      vertexShader: [
        'varying vec3 vWorld;',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position,1.0);',
        '  vWorld = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'uniform vec3 uDeep;',
        'uniform vec3 uShallow;',
        'uniform vec3 uSky;',
        'uniform vec4 uIslands[11];',
        'uniform int uIslandCount;',
        'varying vec3 vWorld;',
        'float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }',
        'float n2(vec2 p){',
        '  vec2 i = floor(p); vec2 f = fract(p);',
        '  f = f*f*(3.0-2.0*f);',
        '  float a = h21(i);',
        '  float b = h21(i+vec2(1.0,0.0));',
        '  float c = h21(i+vec2(0.0,1.0));',
        '  float d = h21(i+vec2(1.0,1.0));',
        '  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);',
        '}',
        'void main(){',
        '  vec2 p = vWorld.xz;',
        '  float w = n2(p*0.052 + vec2(uTime*0.045, uTime*0.02))*0.62;',
        '  w += n2(p*0.13 - vec2(uTime*0.07, 0.0))*0.38;',
        '  vec3 col = mix(uDeep, uShallow, 0.30 + w*0.5);',
        '  float spec = pow(max(0.0, w*1.18 - 0.56), 3.0)*1.9;',
        '  col += vec3(1.0,0.965,0.86)*spec;',
        '  float d = length(vWorld.xz - cameraPosition.xz);',
        '  col = mix(col, uSky, smoothstep(70.0, 340.0, d)*0.45);',
        '  float foam = 0.0;',
        '  for(int i=0;i<11;i++){',
        '    if(i >= uIslandCount) break;',
        '    vec4 isl = uIslands[i];',
        '    float dd = length(p - isl.xy);',
        '    float ring = abs(dd - isl.z);',
        '    foam += smoothstep(isl.w, 0.0, ring) * (0.55 + 0.45*sin(uTime*2.1 + dd*2.6));',
        '  }',
        '  col = mix(col, vec3(0.95,0.99,1.0), clamp(foam,0.0,0.85));',
        '  col = mix(col, vec3(0.88,0.97,1.0), smoothstep(0.74,0.88,w)*0.32);',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });

    var water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1000, 1, 1), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0;
    water.receiveShadow = false;
    water.name = 'auga';
    scene.add(water);
  }

  function buildClouds() {
    var geo = new THREE.IcosahedronGeometry(1, 1);
    var mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 1, metalness: 0,
      flatShading: true, transparent: true, opacity: 0.93, fog: true
    });
    var total = Q.clouds * 4;
    var mesh = new THREE.InstancedMesh(geo, mat, total);
    var m = new THREE.Matrix4(), q = new THREE.Quaternion();
    var p = new THREE.Vector3(), sc = new THREE.Vector3();
    var rng = rngFrom(20260101);
    var n = 0;
    for (var c = 0; c < Q.clouds && n < total; c++) {
      var a = rng() * Math.PI * 2;
      var rad = 150 + rng() * 380;
      var cy = 75 + rng() * 95;
      var blobs = 3 + Math.floor(rng() * 3);
      for (var b = 0; b < blobs && n < total; b++) {
        var ox = (rng() - 0.5) * 34, oz = (rng() - 0.5) * 34, oy = (rng() - 0.5) * 8;
        p.set(Math.cos(a) * rad + ox, cy + oy, Math.sin(a) * rad + oz);
        var s = 11 + rng() * 13;
        sc.set(s * (1 + rng() * 0.5), s * (0.62 + rng() * 0.3), s * (1 + rng() * 0.5));
        q.setFromEuler(new THREE.Euler(0, rng() * Math.PI, 0));
        m.compose(p, q, sc);
        mesh.setMatrixAt(n, m);
        n++;
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    cloudGroup = new THREE.Group();
    cloudGroup.add(mesh);
    scene.add(cloudGroup);
  }

  function buildSelector() {
    var ringGeo = new THREE.TorusGeometry(1, 0.035, 6, 72);
    var ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    selector = new THREE.Mesh(ringGeo, ringMat);
    selector.rotation.x = -Math.PI / 2;
    selector.visible = false;
    selector.renderOrder = 6;
    scene.add(selector);

    var hMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9, transparent: true, opacity: 0.42,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    hoverRing = new THREE.Mesh(ringGeo, hMat);
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.visible = false;
    hoverRing.renderOrder = 5;
    scene.add(hoverRing);
  }

  /* ============================================================
     2. XEOMETRÍA DAS ILLAS
     ============================================================ */
  function makeHeightFn(seed, R, peak) {
    var rng = rngFrom(seed * 7919 + 13);
    var mounts = [];
    var nm = 1 + Math.floor(rng() * 2.2);
    for (var k = 0; k < nm; k++) {
      var a = rng() * Math.PI * 2, rr = R * (0.10 + rng() * 0.42);
      mounts.push({
        x: Math.cos(a) * rr,
        z: Math.sin(a) * rr,
        h: peak * (0.5 + rng() * 0.55),
        s: R * (0.26 + rng() * 0.26)
      });
    }
    return function (x, z) {
      var r = Math.hypot(x, z) / R;
      var h = 1.15 + (fbm(x * 0.085 + 40, z * 0.085 + 40, seed, 4) - 0.5) * peak * 0.55 * (1 - r * 0.55);
      for (var i = 0; i < mounts.length; i++) {
        var m = mounts[i];
        var dx = x - m.x, dz = z - m.z;
        h += m.h * Math.exp(-(dx * dx + dz * dz) / (2 * m.s * m.s));
      }
      h = lerp(h, 0.9, sstep(0.70, 0.95, r));
      h = lerp(h, -0.55, sstep(0.955, 1.0, r));
      return h;
    };
  }

  function buildTerrain(seed, R, peak, heightAt, accent, locked) {
    var rings = Q.rings, segs = Q.segs;
    var pos = [], col = [], idx = [];
    var cGrassA = new THREE.Color('#3f8f3a');
    var cGrassB = new THREE.Color('#7cc44a');
    var cGrassC = new THREE.Color('#2c6b34');
    var cSand = new THREE.Color('#e9d9a8');
    var cSandWet = new THREE.Color('#c8b487');
    var cRock = new THREE.Color('#8a7a66');
    var cRockD = new THREE.Color('#5b5147');
    var cSnow = new THREE.Color('#eef6fb');
    var cLock = new THREE.Color('#7f92a8');
    var tmp = new THREE.Color();
    var e = Math.max(0.7, R * 0.05);

    for (var ri = 0; ri <= rings; ri++) {
      var t = ri / rings;
      var baseR = R * Math.pow(t, 0.92);
      for (var si = 0; si <= segs; si++) {
        var a = (si / segs) * Math.PI * 2;
        var jag = 1 + (fbm(Math.cos(a) * 2.3 + 7, Math.sin(a) * 2.3 + 7, seed + 31, 3) - 0.5) * 0.17;
        var rad = baseR * lerp(1, jag, t * t) * (ri === rings ? 1 : 0.999);
        var x = Math.cos(a) * rad, z = Math.sin(a) * rad;
        var y = heightAt(x, z);
        pos.push(x, y, z);

        var hx = heightAt(x + e, z) - heightAt(x - e, z);
        var hz = heightAt(x, z + e) - heightAt(x, z - e);
        var slope = Math.hypot(hx, hz) / (2 * e);
        var hn = clamp(y / Math.max(1, peak), 0, 1);

        if (y < 1.05) {
          tmp.copy(cSandWet).lerp(cSand, clamp((y - 0.05) / 0.95, 0, 1));
        } else if (slope > 1.12 || hn > 0.80) {
          tmp.copy(cRock).lerp(cRockD, clamp((slope - 1.0) * 0.75, 0, 1));
          if (hn > 0.87) { tmp.lerp(cSnow, clamp((hn - 0.87) * 6, 0, 1)); }
        } else {
          var n = fbm(x * 0.28 + 11, z * 0.28 + 11, seed + 5, 3);
          tmp.copy(cGrassC).lerp(cGrassA, clamp(n * 1.5, 0, 1)).lerp(cGrassB, clamp((n - 0.55) * 2.4, 0, 1));
          if (n > 0.80) { tmp.lerp(accent, 0.32); }
        }
        var j = 0.93 + hash2(x, z, seed) * 0.14;
        tmp.multiplyScalar(j);
        if (locked) { tmp.lerp(cLock, 0.52); }
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }

    for (var r2 = 0; r2 < rings; r2++) {
      for (var s2 = 0; s2 < segs; s2++) {
        var i0 = r2 * (segs + 1) + s2;
        var i1 = i0 + 1;
        var i2 = i0 + (segs + 1);
        var i3 = i2 + 1;
        idx.push(i0, i1, i2, i1, i3, i2);
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.93, metalness: 0.0,
      flatShading: false, side: THREE.FrontSide
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function buildUnderside(seed, R, depth) {
    var levels = LOW ? 7 : 9, segs = Q.segs;
    var pos = [], col = [], idx = [];
    var cTop = new THREE.Color('#7c6a54');
    var cDeep = new THREE.Color('#2b2b38');
    var cLight = new THREE.Color('#9c8b73');
    var tmp = new THREE.Color();

    for (var k = 0; k <= levels; k++) {
      var t = k / levels;
      var y = -0.55 - t * depth;
      for (var s = 0; s <= segs; s++) {
        var a = (s / segs) * Math.PI * 2;
        var wob = 1 + (fbm(Math.cos(a) * 2.6 + 3, Math.sin(a) * 2.6 + 3, seed + 61, 3) - 0.5) * 0.24;
        var rad = R * (1 - 0.66 * Math.pow(t, 0.85)) * wob;
        var yy = y + (fbm(Math.cos(a) * 3.1, t * 4.0, seed + 77, 3) - 0.5) * t * 2.4;
        pos.push(Math.cos(a) * rad, yy, Math.sin(a) * rad);
        var band = fbm(a * 1.6 + 5, t * 6.0, seed + 91, 3);
        tmp.copy(cTop).lerp(cDeep, clamp(t * 0.9 + band * 0.28, 0, 1));
        if (band > 0.74) { tmp.lerp(cLight, 0.30); }
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    var stride = segs + 1;
    for (var k2 = 0; k2 < levels; k2++) {
      for (var s2 = 0; s2 < segs; s2++) {
        var a0 = k2 * stride + s2;
        var a1 = a0 + 1;
        var a2 = a0 + stride;
        var a3 = a2 + 1;
        idx.push(a0, a2, a1, a1, a2, a3);
      }
    }
    // punta inferior
    var tipIdx = pos.length / 3;
    pos.push(0, -0.55 - depth - R * 0.45, 0);
    col.push(cDeep.r, cDeep.g, cDeep.b);
    var last = levels * stride;
    for (var s3 = 0; s3 < segs; s3++) {
      idx.push(last + s3, tipIdx, last + s3 + 1);
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.97, metalness: 0.0,
      flatShading: true, side: THREE.DoubleSide
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  }

  /* ---------------- xeometrías de vexetación ---------------- */
  function makePalmCrown() {
    var pos = [], col = [], idx = [];
    var cBase = new THREE.Color('#2f7d32');
    var cTip = new THREE.Color('#93d45c');
    var FR = 9, SEG = 4, LEN = 3.3, W = 0.46;
    for (var f = 0; f < FR; f++) {
      var a = (f / FR) * Math.PI * 2 + 0.3;
      var start = pos.length / 3;
      for (var s = 0; s <= SEG; s++) {
        var u = s / SEG;
        var along = u * LEN;
        var droop = -Math.pow(u, 1.85) * 1.85;
        var y = 4.05 + droop;
        var cx = Math.cos(a) * along, cz = Math.sin(a) * along;
        var w = W * (1 - u * 0.82);
        var px = -Math.sin(a) * w, pz = Math.cos(a) * w;
        pos.push(cx + px, y - 0.05, cz + pz);
        pos.push(cx - px, y - 0.05, cz - pz);
        var c = cBase.clone().lerp(cTip, u * 0.92);
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
      for (var s2 = 0; s2 < SEG; s2++) {
        var i0 = start + s2 * 2;
        idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function makePalmTrunk() {
    var curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.10, 1.5, 0.04),
      new THREE.Vector3(0.42, 2.9, 0.10),
      new THREE.Vector3(0.95, 4.05, 0.18)
    ]);
    return new THREE.TubeGeometry(curve, 8, 0.17, 5, false);
  }

  function makeGrassTuft() {
    var pos = [], col = [], idx = [];
    var cA = new THREE.Color('#3d7a2c');
    var cB = new THREE.Color('#95d861');
    for (var b = 0; b < 3; b++) {
      var a = (b / 3) * Math.PI * 2;
      var dx = Math.cos(a), dz = Math.sin(a);
      var px = -dz * 0.085, pz = dx * 0.085;
      var h = 0.55 + b * 0.13;
      var lean = 0.14;
      var i0 = pos.length / 3;
      pos.push(-px, 0, -pz);
      pos.push(px, 0, pz);
      pos.push(dx * lean, h, dz * lean);
      col.push(cA.r, cA.g, cA.b, cA.r, cA.g, cA.b, cB.r, cB.g, cB.b);
      idx.push(i0, i0 + 1, i0 + 2);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function makeInstances(geo, mat, list, shadow) {
    if (!list.length) { return null; }
    var im = new THREE.InstancedMesh(geo, mat, list.length);
    var m = new THREE.Matrix4(), q = new THREE.Quaternion();
    var p = new THREE.Vector3(), sc = new THREE.Vector3();
    var eu = new THREE.Euler(), c = new THREE.Color();
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      eu.set(it.tx || 0, it.ry || 0, it.tz || 0);
      q.setFromEuler(eu);
      p.set(it.x, it.y, it.z);
      sc.set(it.sx || 1, it.sy || 1, it.sz || 1);
      m.compose(p, q, sc);
      im.setMatrixAt(i, m);
      if (it.color) { im.setColorAt(i, c.copy(it.color)); }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) { im.instanceColor.needsUpdate = true; }
    im.castShadow = !!shadow;
    im.receiveShadow = false;
    return im;
  }

  function buildVegetation(seed, R, peak, heightAt, accent, locked) {
    var group = new THREE.Group();
    var rng = rngFrom(seed * 3571 + 7);
    var tmpC = new THREE.Color();

    function slopeAt(x, z) {
      var e = Math.max(0.6, R * 0.06);
      var hx = heightAt(x + e, z) - heightAt(x - e, z);
      var hz = heightAt(x, z + e) - heightAt(x, z - e);
      return Math.hypot(hx, hz) / (2 * e);
    }
    function scatter(count, minR, maxR, minY, maxSlope, jitter) {
      var out = [], tries = 0, maxTries = count * 26;
      while (out.length < count && tries < maxTries) {
        tries++;
        var a = rng() * Math.PI * 2;
        var rr = Math.sqrt(rng()) * maxR;
        if (rr < minR) { continue; }
        var x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        var y = heightAt(x, z);
        if (y < minY) { continue; }
        if (slopeAt(x, z) > maxSlope) { continue; }
        out.push({
          x: x, y: y - 0.05, z: z,
          ry: rng() * Math.PI * 2,
          sx: jitter ? (0.85 + rng() * 0.4) : 1,
          sy: jitter ? (0.85 + rng() * 0.45) : 1,
          sz: jitter ? (0.85 + rng() * 0.4) : 1
        });
      }
      return out;
    }

    // palmeiras preto da praia
    var palmList = scatter(Math.round((9 + rng() * 7) * Q.treeMul), R * 0.42, R * 0.84, 0.75, 0.85, true);
    var trunkMat = new THREE.MeshStandardMaterial({ color: locked ? 0x6d6a63 : 0x8a5f38, roughness: 0.9, flatShading: true });
    var crownMat = new THREE.MeshStandardMaterial({
      color: locked ? 0x9aa6b2 : 0xffffff, vertexColors: true, roughness: 0.82,
      side: THREE.DoubleSide, flatShading: true
    });
    var trunks = makeInstances(makePalmTrunk(), trunkMat, palmList, true);
    var crowns = makeInstances(makePalmCrown(), crownMat, palmList, true);
    if (trunks) { group.add(trunks); }
    if (crowns) { group.add(crowns); }

    // árbores de copa
    var treeList = scatter(Math.round((13 + rng() * 9) * Q.treeMul), R * 0.10, R * 0.78, 1.35, 0.95, true);
    for (var i = 0; i < treeList.length; i++) {
      tmpC.setHSL(0.26 + rng() * 0.07, 0.45 + rng() * 0.2, 0.32 + rng() * 0.16);
      treeList[i].color = tmpC.clone();
      treeList[i].sx *= 1.1; treeList[i].sz *= 1.1;
    }
    var bTrunk = makeInstances(
      new THREE.CylinderGeometry(0.13, 0.24, 2.3, 5, 1),
      new THREE.MeshStandardMaterial({ color: locked ? 0x6d6a63 : 0x6f4b2e, roughness: 0.92, flatShading: true }),
      treeList, true
    );
    var canopyList = treeList.map(function (t) {
      return {
        x: t.x, y: t.y + 2.2 * t.sy, z: t.z, ry: t.ry,
        sx: 1.55 * t.sx, sy: 1.35 * t.sy, sz: 1.55 * t.sz,
        color: t.color
      };
    });
    var bCanopy = makeInstances(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        color: locked ? 0x93a1af : 0xffffff, roughness: 0.88, flatShading: true
      }),
      canopyList, true
    );
    if (bTrunk) { group.add(bTrunk); }
    if (bCanopy) { group.add(bCanopy); }

    // arbustos
    var bushList = scatter(Math.round((22 + rng() * 16) * Q.bushMul), 0, R * 0.82, 1.05, 1.0, true);
    for (var b = 0; b < bushList.length; b++) {
      tmpC.setHSL(0.25 + rng() * 0.09, 0.4 + rng() * 0.25, 0.28 + rng() * 0.14);
      bushList[b].color = tmpC.clone();
      bushList[b].sx *= 0.9 + rng() * 0.5;
      bushList[b].sy *= 0.8 + rng() * 0.5;
      bushList[b].sz *= 0.9 + rng() * 0.5;
    }
    var bushes = makeInstances(
      new THREE.IcosahedronGeometry(0.8, 0),
      new THREE.MeshStandardMaterial({ color: locked ? 0x93a1af : 0xffffff, roughness: 0.9, flatShading: true }),
      bushList, false
    );
    if (bushes) { group.add(bushes); }

    // herba
    var grassList = scatter(Math.round(Q.grass * (0.6 + R / 22)), 0, R * 0.86, 1.05, 1.15, true);
    for (var g2 = 0; g2 < grassList.length; g2++) {
      grassList[g2].sy *= 0.8 + rng() * 0.7;
      grassList[g2].sx *= 0.8 + rng() * 0.5;
    }
    var grass = makeInstances(
      makeGrassTuft(),
      new THREE.MeshStandardMaterial({
        color: locked ? 0x9aa6b2 : 0xffffff, vertexColors: true,
        roughness: 0.95, side: THREE.DoubleSide
      }),
      grassList, false
    );
    if (grass) { group.add(grass); }

    // rocas
    var rockList = scatter(Math.round((12 + rng() * 10) * Q.rockMul), R * 0.15, R * 0.92, 0.35, 1.6, true);
    for (var r3 = 0; r3 < rockList.length; r3++) {
      rockList[r3].sx *= 0.7 + rng() * 1.3;
      rockList[r3].sy *= 0.6 + rng() * 0.9;
      rockList[r3].sz *= 0.7 + rng() * 1.3;
      rockList[r3].tx = (rng() - 0.5) * 0.4;
      rockList[r3].tz = (rng() - 0.5) * 0.4;
    }
    var rocks = makeInstances(
      new THREE.DodecahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({ color: locked ? 0x8d99a6 : 0x8b8175, roughness: 0.96, flatShading: true }),
      rockList, true
    );
    if (rocks) { group.add(rocks); }

    // cristais decorativos coa cor do tema
    var crystalList = scatter(3 + Math.floor(rng() * 3), R * 0.2, R * 0.7, 1.2, 1.0, true);
    for (var c2 = 0; c2 < crystalList.length; c2++) {
      crystalList[c2].sx *= 0.5 + rng() * 0.5;
      crystalList[c2].sy *= 0.8 + rng() * 0.9;
      crystalList[c2].sz *= 0.5 + rng() * 0.5;
    }
    var crystals = makeInstances(
      new THREE.OctahedronGeometry(0.7, 0),
      new THREE.MeshStandardMaterial({
        color: accent, emissive: accent, emissiveIntensity: locked ? 0.05 : 0.35,
        roughness: 0.35, metalness: 0.1, flatShading: true
      }),
      crystalList, false
    );
    if (crystals) { group.add(crystals); }

    group.userData.peak = peak;
    return group;
  }

  /* ---------------- fervenza ---------------- */
  function buildWaterfall(island, angle, heightAt) {
    var R = island.R;
    var dx = Math.cos(angle), dz = Math.sin(angle);
    var sx = dx * R * 0.52, sz = dz * R * 0.52;
    var sy = heightAt(sx, sz) - 0.15;
    if (sy < 2) { return null; }
    var ex = dx * (R + 7), ez = dz * (R + 7);
    var ey = -island.baseY + 0.25;

    var N = 16;
    var pos = [], uv = [], idx = [];
    var midX = dx * (R * 0.95), midZ = dz * (R * 0.95);
    var midY = (sy + ey) * 0.55;
    for (var i = 0; i <= N; i++) {
      var t = i / N;
      var mt = 1 - t;
      var x = mt * mt * sx + 2 * mt * t * midX + t * t * ex;
      var y = mt * mt * sy + 2 * mt * t * midY + t * t * ey;
      var z = mt * mt * sz + 2 * mt * t * midZ + t * t * ez;
      var w = lerp(0.85, 2.5, Math.pow(t, 0.7)) * 0.5;
      var px = -dz * w, pz = dx * w;
      pos.push(x + px, y, z + pz);
      pos.push(x - px, y, z - pz);
      uv.push(0, t, 1, t);
    }
    for (var s = 0; s < N; s++) {
      var i0 = s * 2;
      idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: timeU },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: [
        'varying vec2 vUv;',
        'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'varying vec2 vUv;',
        'void main(){',
        '  float bands = 0.5 + 0.5*sin(vUv.y*24.0 - uTime*5.5 + sin(vUv.x*9.0)*1.7);',
        '  float edge = smoothstep(0.0,0.18,vUv.x)*smoothstep(1.0,0.82,vUv.x);',
        '  float a = edge*(0.30 + 0.55*bands);',
        '  vec3 col = mix(vec3(0.55,0.82,0.95), vec3(1.0), bands*0.85);',
        '  gl_FragColor = vec4(col*a, a);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    waterfallMats.push(mat);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 4;
    mesh.frustumCulled = false;

    var grp = new THREE.Group();
    grp.add(mesh);

    // néboa na base
    var mistMat = new THREE.MeshBasicMaterial({
      color: 0xeaf8ff, transparent: true, opacity: 0.16, depthWrite: false
    });
    for (var m2 = 0; m2 < 3; m2++) {
      var puff = new THREE.Mesh(new THREE.SphereGeometry(1.6 + m2 * 0.7, 8, 6), mistMat);
      puff.position.set(ex + (m2 - 1) * 1.4, ey + 0.7 + m2 * 0.5, ez + (m2 - 1) * 0.8);
      puff.userData.baseY = puff.position.y;
      puff.userData.ph = m2 * 1.7;
      grp.add(puff);
    }
    grp.userData.mist = grp.children.slice(1);
    return grp;
  }

  /* ---------------- marcadores: portal / reliquia ---------------- */
  function buildMarker(island, accent) {
    var grp = new THREE.Group();
    if (!island.unlocked) { return grp; }
    var top = island.topY;

    if (!island.completed) {
      // portal luminoso
      var ringGeo = new THREE.TorusGeometry(Math.max(1.5, island.R * 0.16), 0.13, 8, 40);
      var ringMat = new THREE.MeshBasicMaterial({
        color: accent, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      var ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(0, top + 2.6, 0);
      ring.rotation.x = Math.PI / 2;
      grp.add(ring);
      grp.userData.spin = ring;

      var beam = new THREE.Mesh(
        new THREE.CylinderGeometry(island.R * 0.1, island.R * 0.17, 9, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: accent, transparent: true, opacity: 0.11,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        })
      );
      beam.position.set(0, top + 4.5, 0);
      grp.add(beam);
    } else {
      var crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.05, 0),
        new THREE.MeshStandardMaterial({
          color: accent, emissive: accent, emissiveIntensity: 1.4,
          roughness: 0.2, metalness: 0.3, flatShading: true
        })
      );
      crystal.position.set(0, top + 3.2, 0);
      grp.add(crystal);
      grp.userData.spin = crystal;
      var glow = new THREE.Mesh(
        new THREE.SphereGeometry(2.1, 12, 10),
        new THREE.MeshBasicMaterial({
          color: accent, transparent: true, opacity: 0.14,
          blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      glow.position.copy(crystal.position);
      grp.add(glow);
    }
    return grp;
  }

  /* ============================================================
     2b. DUDU 3D — personaxe animado (Fase 2)
     ============================================================ */
  function ensureDudu() {
    if (dudu) { return dudu; }
    dudu = createDudu({ low: LOW, shadows: !LOW, autoGLB: true });
    return dudu;
  }

  function islandSpot(isl, angle, rf) {
    var rr = isl.R * (rf == null ? 0.32 : rf);
    var lx = Math.cos(angle) * rr;
    var lz = Math.sin(angle) * rr;
    return { lx: lx, lz: lz, x: isl.x + lx, z: isl.z + lz, y: isl.baseY + isl.heightAt(lx, lz) };
  }

  function bubbleLineForIsland(isl) {
    if (!isl) { return ''; }
    return 'Illa ' + isl.id + ' · ' + isl.name + (isl.completed ? ' · reliquia conseguida' : (isl.unlocked ? ' · lista para explorar' : ' · bloqueada'));
  }

  function placeDuduOnIsland(i, opts) {
    opts = opts || {};
    if (!world || !world.islands[i]) { return; }
    var isl = world.islands[i];
    var d = ensureDudu();
    if (d.root.parent !== world.group) { world.group.add(d.root); }
    var spot = islandSpot(isl, 2.2 + i * 0.65, 0.3);
    duduIsland = i;
    d.root.position.set(spot.x, spot.y, spot.z);
    d.root.rotation.y = Math.atan2(spot.x - isl.x, spot.z - isl.z);
    d.root.scale.setScalar(clamp(isl.R * 0.19, 1.05, 2.4));
    d.root.visible = true;
    if (dom.duduToggle) {
      dom.duduToggle.classList.remove('is-off');
      dom.duduToggle.setAttribute('aria-pressed', 'true');
    }
    if (opts.instant) {
      d.play('idle', { restart: true, fade: 0 });
    } else {
      d.play('teleport', { restart: true, fade: 0.1 });
      scheduleDuduWalk(1180);
    }
    setDuduBubble('Dudu', bubbleLineForIsland(isl), 2800);
  }

  function clearDuduTimers() {
    duduTimers.forEach(function (t) { clearTimeout(t); });
    duduTimers = [];
  }

  function scheduleDuduWalk(delay) {
    clearDuduTimers();
    duduTimers.push(setTimeout(function () {
      if (!dudu || !world || !world.islands[duduIsland]) { return; }
      dudu.play('walk', { restart: true, fade: 0.12 });
      duduWalk = { t: 0, dur: 1.5 };
    }, delay));
  }

  function scheduleDuduIdle(delay) {
    clearDuduTimers();
    duduTimers.push(setTimeout(function () {
      if (dudu) { dudu.play('idle', { restart: true, fade: 0.25 }); }
    }, delay));
  }

  function setDuduBubble(title, msg, ms) {
    if (!dom.duduBubble) { return; }
    var t = dom.duduBubble.querySelector('.dudu3d-b-title');
    var m = dom.duduBubble.querySelector('.dudu3d-b-msg');
    if (t) { t.textContent = title || 'Dudu'; }
    if (m) { m.textContent = msg || ''; }
    dom.duduBubble.classList.add('is-on');
    duduBubbleT = (ms || 3000) / 1000;
  }

  function hideDuduBubble() {
    if (dom.duduBubble) { dom.duduBubble.classList.remove('is-on'); }
    duduBubbleT = 0;
  }

  function talkToDudu() {
    if (!dudu) { return; }
    dudu.setMood('happy');
    dudu.play('talk', { restart: true });
    setDuduBubble('Dudu', pickDuduLine(true) || '¡Cucu!', 3400);
    scheduleDuduIdle(1900);
  }

  function duduHit(cx, cy) {
    if (!dudu || !dudu.root.visible || !camera) { return false; }
    var r = dom.host.getBoundingClientRect();
    if (!r.width || !r.height) { return false; }
    ndc.x = ((cx - r.left) / r.width) * 2 - 1;
    ndc.y = -((cy - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(dudu.root, true).length > 0;
  }

  function updateDuduBubblePos() {
    if (!dom.duduBubble || !dudu || !camera) { return; }
    if (!dudu.root.visible) {
      dom.duduBubble.style.display = 'none';
      return;
    }
    dom.duduBubble.style.display = '';
    var v = new THREE.Vector3();
    dudu.root.getWorldPosition(v);
    v.y += dudu.root.scale.y * 2.05;
    v.project(camera);
    var r = dom.host.getBoundingClientRect();
    var x = (v.x * 0.5 + 0.5) * r.width;
    var y = (-v.y * 0.5 + 0.5) * r.height;
    var hidden = v.z > 1 || x < -90 || y < -90 || x > r.width + 90 || y > r.height + 90;
    dom.duduBubble.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)';
    var on = dom.duduBubble.classList.contains('is-on');
    dom.duduBubble.style.opacity = (hidden || !on) ? '0' : '1';
  }

  function updateDudu(dt) {
    if (!dudu) { return; }
    dudu.update(dt);

    if (duduWalk && world && world.islands[duduIsland]) {
      var isl = world.islands[duduIsland];
      duduWalk.t += dt;
      var dirX = Math.sin(dudu.root.rotation.y);
      var dirZ = Math.cos(dudu.root.rotation.y);
      var speed = 0.62 * dudu.root.scale.x;
      var nx = dudu.root.position.x + dirX * speed * dt;
      var nz = dudu.root.position.z + dirZ * speed * dt;
      var lx = nx - isl.x, lz = nz - isl.z;
      if (Math.sqrt(lx * lx + lz * lz) < isl.R * 0.62) {
        dudu.root.position.x = nx;
        dudu.root.position.z = nz;
        dudu.root.position.y = isl.baseY + isl.heightAt(lx, lz);
      } else {
        duduWalk.t = duduWalk.dur;
      }
      if (duduWalk.t >= duduWalk.dur) {
        duduWalk = null;
        dudu.play('idle', { restart: true, fade: 0.2 });
      }
    }

    if (duduBubbleT > 0) {
      duduBubbleT -= dt;
      if (duduBubbleT <= 0) { hideDuduBubble(); }
    }
    updateDuduBubblePos();
  }

  /* ============================================================
     3. CONSTRUCIÓN DO ARQUIPÉLAGO
     ============================================================ */
  function clearWorld() {
    if (dudu && dudu.root.parent) { dudu.root.parent.remove(dudu.root); }
    duduWalk = null;
    hideDuduBubble();
    labelEls.forEach(function (el) { if (el.parentNode) { el.parentNode.removeChild(el); } });
    labelEls = [];
    pickables = [];
    waterfallMats = [];
    if (!world) { return; }
    scene.remove(world.group);
    world.group.traverse(function (o) {
      if (o.geometry) { o.geometry.dispose(); }
      if (o.material) {
        var mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(function (m) { if (m.map) { m.map.dispose(); } m.dispose(); });
      }
    });
    world = null;
    state.ready = false;
  }

  function buildWorld(mode) {
    var B = window.XOGO;
    if (!B || typeof B.islandsForMode !== 'function') { return false; }
    var list = B.islandsForMode(mode) || [];
    if (!list.length) { return false; }
    var st = B.mapState(mode) || { unlockedIsland: 1, islandStars: {}, islandRelics: {} };

    clearWorld();
    var group = new THREE.Group();
    group.name = 'arquipelago';
    scene.add(group);

    var islands = [];
    var unlockedMax = Math.max(1, Math.min(11, st.unlockedIsland || 1));

    for (var i = 0; i < list.length; i++) {
      var spec = list[i] || {};
      var seed = 1000 + i * 37 + (mode === 'global' ? 0 : mode * 11);
      var R = clamp((spec.rx || 68) * SCALE * (0.78 + 0.42 * hash2(seed, 7.3, 0)), 5.8, 15.6);
      var baseY = 9 + 3.3 * Math.sin(i * 1.9) + (i % 3) * 2.1;
      if (i === list.length - 1) { baseY += 3.5; }
      var peak = 5.4 + R * 0.66 + (i % 4) * 1.5;
      var accent = accentFor(spec.theme, i);
      var id = spec.id || (i + 1);
      var unlocked = id <= unlockedMax;
      var completed = !!(st.islandRelics && st.islandRelics[id]);
      var stars = (st.islandStars && st.islandStars[id]) || 0;
      var x = ((spec.x || 0) - SVG_W / 2) * SCALE;
      var z = ((spec.y || 0) - SVG_H / 2) * SCALE;

      var island = {
        idx: i, id: id, name: spec.name || ('Illa ' + (i + 1)),
        icon: spec.icon || '🏝️', relic: spec.relic || '',
        desc: spec.desc || '', theme: spec.theme || '',
        x: x, z: z, R: R, baseY: baseY, peak: peak, seed: seed,
        unlocked: unlocked, completed: completed, stars: stars,
        accent: accent, topY: baseY + peak
      };

      var heightAt = makeHeightFn(seed, R, peak);
      island.heightAt = heightAt;

      var ig = new THREE.Group();
      ig.position.set(x, baseY, z);

      var terrain = buildTerrain(seed, R, peak, heightAt, accent, !unlocked);
      ig.add(terrain);

      var under = buildUnderside(seed, R, baseY + R * 1.15 + 7);
      ig.add(under);

      var veg = buildVegetation(seed, R, peak, heightAt, accent, !unlocked);
      ig.add(veg);

      // fervenza nalgunhas illas
      if (unlocked && i % 3 === 1 && R > 8.5) {
        var wf = buildWaterfall(island, 1.1 + i * 0.7, heightAt);
        if (wf) { ig.add(wf); island.mist = wf.userData.mist; }
      }

      var marker = buildMarker(island, accent);
      if (marker.children.length) { ig.add(marker); island.marker = marker; }

      // esfera invisible para o raio de selección
      var pick = new THREE.Mesh(
        new THREE.SphereGeometry(R * 1.02, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      pick.position.set(0, peak * 0.45, 0);
      pick.userData.idx = i;
      ig.add(pick);
      pickables.push(pick);

      group.add(ig);
      island.group = ig;
      islands.push(island);
    }

    world = { mode: mode, group: group, islands: islands };
    updateWater(islands);
    buildLabels(islands);
    state.ready = true;
    state.lastMode = mode;

    var firstUnlocked = clamp(unlockedMax - 1, 0, islands.length - 1);
    selectIndex(firstUnlocked, false, true);
    placeDuduOnIsland(firstUnlocked, { instant: true });
    return true;
  }

  function updateWater(islands) {
    if (!waterUni) { return; }
    var arr = waterUni.uIslands.value;
    for (var i = 0; i < 11; i++) {
      if (i < islands.length) {
        var isl = islands[i];
        arr[i].set(isl.x, isl.z, isl.R * 0.97, Math.max(0.9, isl.R * 0.26));
      } else {
        arr[i].set(9999, 9999, 0, 0.01);
      }
    }
    waterUni.uIslandCount.value = Math.min(11, islands.length);
  }

  /* ============================================================
     4. ETIQUETAS 3D
     ============================================================ */
  function metaText(isl) {
    if (!isl.unlocked) { return '🔒 Bloqueada'; }
    if (isl.completed) {
      var s = clamp(isl.stars || 0, 0, 3);
      return '🏅 ' + '★'.repeat(s) + '☆'.repeat(3 - s);
    }
    return '🚪 Desbloqueada';
  }

  function buildLabels(islands) {
    dom.labels.innerHTML = '';
    labelEls = [];
    islands.forEach(function (isl, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lbl3d';
      btn.setAttribute('data-idx', String(i));
      var ico = document.createElement('span');
      ico.className = 'lbl3d-ico';
      ico.textContent = isl.icon;
      var nm = document.createElement('span');
      nm.className = 'lbl3d-name';
      nm.textContent = isl.name;
      var mt = document.createElement('span');
      mt.className = 'lbl3d-meta';
      mt.textContent = metaText(isl);
      btn.appendChild(ico); btn.appendChild(nm); btn.appendChild(mt);
      btn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (selIdx === i && isl.unlocked) { enterIsland(i); }
        else { selectIndex(i, true, false); }
      });
      dom.labels.appendChild(btn);
      labelEls.push(btn);
      refreshLabel(i);
    });
  }

  function refreshLabel(i) {
    var el = labelEls[i], isl = world && world.islands[i];
    if (!el || !isl) { return; }
    el.classList.toggle('is-locked', !isl.unlocked);
    el.classList.toggle('is-done', !!isl.completed);
    el.classList.toggle('is-selected', i === selIdx);
    var mt = el.querySelector('.lbl3d-meta');
    if (mt) { mt.textContent = metaText(isl); }
  }

  var _v = new THREE.Vector3();
  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw + 5 && ax + aw + 5 > bx && ay < by + bh + 3 && ay + ah + 3 > by;
  }

  function updateLabels() {
    if (!world || !camera) { return; }
    var w = dom.host.clientWidth || 1, h = dom.host.clientHeight || 1;
    var order = [];
    for (var i = 0; i < world.islands.length; i++) {
      var isl = world.islands[i], el = labelEls[i];
      if (!el) { continue; }
      _v.set(isl.x, isl.topY + 2.4, isl.z);
      _v.project(camera);
      var behind = _v.z > 1;
      var sx = (_v.x * 0.5 + 0.5) * w;
      var sy = (-_v.y * 0.5 + 0.5) * h;
      var off = sx < -80 || sx > w + 80 || sy < -60 || sy > h + 60;
      order.push({
        el: el, sx: sx, sy: sy, depth: _v.z, show: !behind && !off,
        wpx: el.offsetWidth || 120, hpx: el.offsetHeight || 24
      });
    }
    // As illas máis próximas teñen prioridade para conservar a súa etiqueta.
    order.sort(function (a, b) { return a.depth - b.depth; });
    var placed = [];
    for (var k = 0; k < order.length; k++) {
      var it = order[k];
      if (!it.show) { it.el.classList.add('is-hidden'); continue; }
      var ty = it.sy, tries = 0;
      while (tries < 7 && hitsPlaced(placed, it.sx, ty, it.wpx, it.hpx)) {
        ty -= it.hpx + 4;
        tries++;
      }
      if (hitsPlaced(placed, it.sx, ty, it.wpx, it.hpx)) {
        // segue tapada: agáchase para non bloquear clics doutra illa
        it.el.classList.add('is-hidden');
        continue;
      }
      placed.push({ x: it.sx - it.wpx / 2, y: ty - it.hpx * 1.2, w: it.wpx, h: it.hpx });
      it.el.classList.remove('is-hidden');
      it.el.style.left = it.sx.toFixed(1) + 'px';
      it.el.style.top = ty.toFixed(1) + 'px';
      it.el.style.zIndex = String(120 - Math.round(Math.min(1, Math.max(0, it.depth)) * 100));
    }
  }

  function hitsPlaced(placed, sx, ty, wpx, hpx) {
    var ax = sx - wpx / 2, ay = ty - hpx * 1.2;
    for (var i = 0; i < placed.length; i++) {
      var p = placed[i];
      if (rectsOverlap(ax, ay, wpx, hpx, p.x, p.y, p.w, p.h)) { return true; }
    }
    return false;
  }

  /* ============================================================
     5. CÁMARA E CONTROIS (ratón + táctil)
     ============================================================ */
  var cam = {
    theta: 0.42, phi: 1.02, radius: 250,
    tTheta: 0.42, tPhi: 1.02, tRadius: 250,
    target: new THREE.Vector3(0, 9, 0),
    tTarget: new THREE.Vector3(0, 9, 0)
  };
  var LIM = { phiMin: 0.24, phiMax: 1.34, rMin: 62, rMax: 360 };
  var HOME = { theta: 0.42, phi: 1.02, radius: 250, tx: 0, ty: 9, tz: 0 };

  function resetView(instant) {
    cam.tTheta = HOME.theta; cam.tPhi = HOME.phi; cam.tRadius = HOME.radius;
    cam.tTarget.set(HOME.tx, HOME.ty, HOME.tz);
    if (instant) {
      cam.theta = HOME.theta; cam.phi = HOME.phi; cam.radius = HOME.radius;
      cam.target.set(HOME.tx, HOME.ty, HOME.tz);
    }
  }

  function applyCamera(dt) {
    var k = Math.min(1, dt * 7.5);
    cam.theta = lerp(cam.theta, cam.tTheta, k);
    cam.phi = lerp(cam.phi, cam.tPhi, k);
    cam.radius = lerp(cam.radius, cam.tRadius, k);
    cam.target.x = lerp(cam.target.x, cam.tTarget.x, k);
    cam.target.y = lerp(cam.target.y, cam.tTarget.y, k);
    cam.target.z = lerp(cam.target.z, cam.tTarget.z, k);

    var sp = Math.sin(cam.phi), cp = Math.cos(cam.phi);
    var px = cam.target.x + cam.radius * sp * Math.sin(cam.theta);
    var py = cam.target.y + cam.radius * cp;
    var pz = cam.target.z + cam.radius * sp * Math.cos(cam.theta);
    // a cámara nunca baixa por debaixo da auga nin se afasta de máis
    py = Math.max(6.5, py);
    camera.position.set(px, py, pz);
    camera.lookAt(cam.target);
  }

  function bindControls() {
    var pointers = new Map();
    var dragging = false, moved = 0, downX = 0, downY = 0, downT = 0;
    var lastX = 0, lastY = 0, pinchDist = 0;

    function rect() { return dom.host.getBoundingClientRect(); }

    dom.host.addEventListener('pointerdown', function (e) {
      if (!state.ready) { return; }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { dom.host.setPointerCapture(e.pointerId); } catch (err) { }
      if (pointers.size === 1) {
        dragging = true; moved = 0;
        downX = lastX = e.clientX; downY = lastY = e.clientY; downT = Date.now();
        dom.host.classList.add('is-dragging');
        fadeHint();
      } else if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        dragging = false;
      }
    }, { passive: true });

    dom.host.addEventListener('pointermove', function (e) {
      if (!state.ready) { return; }
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (pointers.size === 2) {
        var pts = Array.from(pointers.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        cam.tRadius = clamp(cam.tRadius * (pinchDist / d), LIM.rMin, LIM.rMax);
        pinchDist = d;
        return;
      }
      if (dragging) {
        var dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        moved += Math.abs(dx) + Math.abs(dy);
        cam.tTheta -= dx * 0.006;
        cam.tPhi = clamp(cam.tPhi - dy * 0.005, LIM.phiMin, LIM.phiMax);
        return;
      }
      if (e.pointerType !== 'touch') {
        var hit = pick(e.clientX, e.clientY);
        setHover(hit);
      }
    }, { passive: true });

    function endPointer(e) {
      var wasDragging = dragging;
      var dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      var quick = Date.now() - downT < 550;
      pointers.delete(e.pointerId);
      if (pointers.size === 0) {
        dragging = false;
        dom.host.classList.remove('is-dragging');
      }
      if (wasDragging && dist < 9 && quick && moved < 14) {
        if (duduHit(e.clientX, e.clientY)) { talkToDudu(); return; }
        var idx = pick(e.clientX, e.clientY);
        if (idx >= 0) { selectIndex(idx, true, false); }
      }
    }
    dom.host.addEventListener('pointerup', endPointer, { passive: true });
    dom.host.addEventListener('pointercancel', function (e) {
      pointers.delete(e.pointerId);
      dragging = false;
      dom.host.classList.remove('is-dragging');
    }, { passive: true });

    dom.host.addEventListener('wheel', function (e) {
      if (!state.ready) { return; }
      e.preventDefault();
      cam.tRadius = clamp(cam.tRadius * Math.exp(e.deltaY * 0.0011), LIM.rMin, LIM.rMax);
      fadeHint();
    }, { passive: false });

    dom.host.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    // teclado accesible
    dom.host.tabIndex = 0;
    dom.host.addEventListener('keydown', function (e) {
      if (!state.ready) { return; }
      var step = 0.12;
      if (e.key === 'ArrowLeft') { cam.tTheta += step; }
      else if (e.key === 'ArrowRight') { cam.tTheta -= step; }
      else if (e.key === 'ArrowUp') { cam.tPhi = clamp(cam.tPhi - step, LIM.phiMin, LIM.phiMax); }
      else if (e.key === 'ArrowDown') { cam.tPhi = clamp(cam.tPhi + step, LIM.phiMin, LIM.phiMax); }
      else if (e.key === '+' || e.key === '=') { cam.tRadius = clamp(cam.tRadius * 0.9, LIM.rMin, LIM.rMax); }
      else if (e.key === '-') { cam.tRadius = clamp(cam.tRadius * 1.1, LIM.rMin, LIM.rMax); }
      else if (e.key === '0' || e.key === 'Home') { resetView(false); }
      else { return; }
      e.preventDefault();
    });

    if (dom.reset) {
      dom.reset.addEventListener('click', function (e) { e.preventDefault(); resetView(false); });
    }
  }

  var hintFaded = false;
  function fadeHint() {
    if (hintFaded || !dom.hint) { return; }
    hintFaded = true;
    setTimeout(function () { dom.hint.classList.add('is-faded'); }, 1200);
  }

  /* ============================================================
     6. SELECCIÓN (raio + ponte co xogo existente)
     ============================================================ */
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();

  function pick(cx, cy) {
    if (!world) { return -1; }
    var r = dom.host.getBoundingClientRect();
    if (!r.width || !r.height) { return -1; }
    ndc.x = ((cx - r.left) / r.width) * 2 - 1;
    ndc.y = -((cy - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    var hits = raycaster.intersectObjects(pickables, false);
    return hits.length ? hits[0].object.userData.idx : -1;
  }

  function setHover(i) {
    if (hoverIdx === i) { return; }
    hoverIdx = i;
    dom.host.style.cursor = (i >= 0) ? 'pointer' : 'grab';
    if (hoverRing) {
      if (i < 0 || !world) {
        hoverRing.visible = false;
      } else {
        var isl = world.islands[i];
        hoverRing.visible = true;
        hoverRing.position.set(isl.x, isl.topY + 0.5, isl.z);
        hoverRing.scale.setScalar(isl.R * 0.95);
      }
    }
    if (world) {
      labelEls.forEach(function (el, k) {
        el.style.opacity = (i >= 0 && k !== i && k !== selIdx) ? '0.72' : '1';
      });
    }
  }

  function selectIndex(i, focus, silent) {
    if (!world || i < 0 || i >= world.islands.length) { return; }
    var isl = world.islands[i];
    var changed = (selIdx !== i);
    selIdx = i;

    if (selector) {
      selector.visible = true;
      selector.position.set(isl.x, isl.topY + 0.6, isl.z);
      selector.scale.setScalar(isl.R * 1.06);
      selector.material.color.set(isl.unlocked ? 0xfbbf24 : 0x94a3b8);
    }
    if (focus) {
      cam.tTarget.set(isl.x, isl.baseY + isl.peak * 0.35, isl.z);
      cam.tRadius = clamp(Math.max(88, isl.R * 8.5), LIM.rMin, LIM.rMax);
    }
    for (var k = 0; k < world.islands.length; k++) { refreshLabel(k); }

    if (changed) { placeDuduOnIsland(i, { instant: !!silent }); }

    // delega no sistema de selección do xogo 2D (mesmo estado, mesmos datos)
    var B = window.XOGO;
    if (B && typeof B.selectIsland === 'function' && (changed || !silent)) {
      try { B.selectIsland(i); } catch (e) { state.errors.push('select: ' + e.message); }
    }
  }

  function enterIsland(i) {
    var B = window.XOGO;
    if (!B || typeof B.enterIsland !== 'function') { return; }
    var isl = world && world.islands[i];
    if (!isl || !isl.unlocked) { return; }
    try { B.enterIsland(i); } catch (e) { state.errors.push('enter: ' + e.message); }
  }

  /* ============================================================
     7. BUCLE DE RENDER
     ============================================================ */
  function resize() {
    if (!renderer) { return; }
    var w = dom.host.clientWidth || 800;
    var h = dom.host.clientHeight || 480;
    if (!w || !h) { return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function frame() {
    rafId = requestAnimationFrame(frame);
    if (!state.ready || !renderer) { return; }
    if (!state.inView) { return; }
    var dt = Math.min(0.05, clock.getDelta());
    timeU.value += dt;

    applyCamera(dt);

    if (selector) {
      var pulse = 1 + Math.sin(timeU.value * 2.2) * 0.02;
      selector.scale.setScalar((world.islands[selIdx] ? world.islands[selIdx].R * 1.06 : 1) * pulse);
      selector.material.opacity = 0.62 + Math.sin(timeU.value * 2.6) * 0.22;
    }
    if (hoverRing && hoverRing.visible) {
      hoverRing.material.opacity = 0.28 + Math.sin(timeU.value * 3.4) * 0.12;
    }
    if (cloudGroup) { cloudGroup.rotation.y += dt * 0.006; }

    for (var i = 0; i < world.islands.length; i++) {
      var isl = world.islands[i];
      if (isl.marker && isl.marker.userData.spin) {
        var sp = isl.marker.userData.spin;
        sp.rotation.y += dt * 0.9;
        if (sp.geometry && sp.geometry.type === 'OctahedronGeometry') {
          sp.position.y = isl.topY + 3.2 + Math.sin(timeU.value * 1.6 + i) * 0.25;
        }
      }
      if (isl.mist) {
        for (var m = 0; m < isl.mist.length; m++) {
          var puff = isl.mist[m];
          puff.position.y = puff.userData.baseY + Math.sin(timeU.value * 1.4 + puff.userData.ph) * 0.35;
        }
      }
    }

    updateDudu(dt);
    updateLabels();
    renderer.render(scene, camera);
  }

  /* ============================================================
     8. MODOS 2D / 3D
     ============================================================ */
  function showNoGL() {
    if (dom.nogl) { dom.nogl.hidden = false; }
    if (dom.loading) { dom.loading.hidden = true; }
    if (dom.btn3d) {
      dom.btn3d.disabled = true;
      dom.btn3d.title = 'O teu dispositivo non soporta WebGL';
    }
  }

  function start3D() {
    if (!state.webgl) { setMode('2d'); return; }
    if (!initRenderer()) { showNoGL(); setMode('2d'); return; }
    dom.shell.hidden = false;
    resize();
    var B = window.XOGO;
    var mode = B && typeof B.getMode === 'function' ? B.getMode() : 'global';
    if (!state.ready || state.lastMode !== mode) {
      if (dom.loading) { dom.loading.hidden = false; }
      state.building = true;
      requestAnimationFrame(function () {
        var ok = false;
        try { ok = buildWorld(mode); } catch (e) { state.errors.push('build: ' + e.message); }
        state.building = false;
        if (dom.loading) { dom.loading.hidden = true; }
        if (!ok) { state.errors.push('world: sen illas'); setMode('2d'); return; }
        resize();
        if (!rafId) { clock.getDelta(); frame(); }
      });
    } else {
      if (!rafId) { clock.getDelta(); frame(); }
    }
  }

  function stop3D() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  function mapVisible() {
    var m = document.getElementById('campaign-map');
    return !!(m && !m.hidden);
  }

  function setMode(mode, persist) {
    mode = (mode === '3d') ? '3d' : '2d';
    if (mode === '3d' && !state.webgl) {
      showNoGL();
      mode = '2d';
    }
    state.mode = mode;
    if (persist !== false) {
      try { localStorage.setItem(VIEW_KEY, mode); } catch (e) { }
    }
    document.body.classList.toggle('xogo3d-on', mode === '3d');
    if (dom.shell) { dom.shell.hidden = (mode !== '3d'); }
    if (dom.btn2d) {
      dom.btn2d.classList.toggle('is-active', mode === '2d');
      dom.btn2d.setAttribute('aria-pressed', String(mode === '2d'));
    }
    if (dom.btn3d) {
      dom.btn3d.classList.toggle('is-active', mode === '3d');
      dom.btn3d.setAttribute('aria-pressed', String(mode === '3d'));
    }
    if (mode === '3d') { if (mapVisible()) { start3D(); } } else { stop3D(); }
  }

  function savedMode() {
    try {
      var v = localStorage.getItem(VIEW_KEY);
      if (v === '2d' || v === '3d') { return v; }
    } catch (e) { }
    return null;
  }

  /* ============================================================
     9. DIAGNÓSTICO (para comprobacións automáticas)
     ============================================================ */
  function probe() {
    if (!renderer || !scene || !camera) { return { ok: false, reason: 'no-renderer' }; }
    renderer.render(scene, camera);
    var gl = renderer.getContext();
    var w = renderer.domElement.width, h = renderer.domElement.height;
    var size = Math.min(120, w, h);
    var x0 = Math.max(0, Math.floor((w - size) / 2));
    var y0 = Math.max(0, Math.floor((h - size) / 2));
    var px = new Uint8Array(size * size * 4);
    gl.readPixels(x0, y0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, px);
    var sum = 0, sum2 = 0, n = size * size, buckets = {};
    for (var i = 0; i < n; i++) {
      var r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      var l = r * 0.299 + g * 0.587 + b * 0.114;
      sum += l; sum2 += l * l;
      buckets[((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)] = 1;
    }
    var mean = sum / n;
    return {
      ok: true,
      glError: gl.getError(),
      mean: Math.round(mean * 100) / 100,
      variance: Math.round((sum2 / n - mean * mean) * 100) / 100,
      unique: Object.keys(buckets).length,
      size: size
    };
  }

  window.__XOGO3D__ = {
    get ready() { return state.ready; },
    get mode() { return state.mode; },
    get errors() { return state.errors.slice(); },
    islands: function () {
      if (!world) { return []; }
      return world.islands.map(function (i) {
        return {
          idx: i.idx, id: i.id, name: i.name, unlocked: i.unlocked,
          completed: i.completed, stars: i.stars,
          x: Math.round(i.x * 100) / 100, z: Math.round(i.z * 100) / 100,
          R: Math.round(i.R * 100) / 100,
          baseY: Math.round(i.baseY * 100) / 100,
          peak: Math.round(i.peak * 100) / 100
        };
      });
    },
    stats: function () {
      return {
        mode: state.mode,
        dpr: renderer ? renderer.getPixelRatio() : 0,
        calls: renderer ? renderer.info.render.calls : 0,
        triangles: renderer ? renderer.info.render.triangles : 0,
        programs: renderer && renderer.info.programs ? renderer.info.programs.length : 0,
        shadows: renderer ? renderer.shadowMap.enabled : false,
        low: LOW,
        errors: state.errors.slice(-4)
      };
    },
    probe: probe,
    setMode: function (m) { setMode(m); },
    resetView: function () { resetView(false); },
    select: function (i) { selectIndex(i, true, false); },
    enter: function (i) { enterIsland(i); },
    camera: function () {
      return {
        theta: cam.theta, phi: cam.phi, radius: cam.radius,
        target: { x: cam.target.x, y: cam.target.y, z: cam.target.z }
      };
    },
    dudu: function () {
      if (!dudu) { return { present: false, clips: [] }; }
      return {
        present: true,
        isGLB: dudu.isGLB(),
        glbError: dudu.glbError(),
        clip: dudu.current(),
        mood: dudu.mood(),
        clips: dudu.clips.slice(),
        bones: Object.keys(dudu.bones).length,
        triangles: (function () {
          var t = 0;
          dudu.root.traverse(function (o) {
            if (o.isMesh && o.geometry) {
              var g = o.geometry;
              t += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3;
            }
          });
          return Math.round(t);
        })(),
        size: (function () {
          var b = new THREEE.Box3().setFromObject(dudu.root);
          var s = new THREEE.Vector3();
          b.getSize(s);
          return { x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2) };
        })(),
        visible: dudu.root.visible,
        island: duduIsland,
        scale: Math.round(dudu.root.scale.x * 100) / 100,
        position: {
          x: Math.round(dudu.root.position.x * 100) / 100,
          y: Math.round(dudu.root.position.y * 100) / 100,
          z: Math.round(dudu.root.position.z * 100) / 100
        }
      };
    },
    playDudu: function (name) {
      return dudu ? dudu.play(name, { restart: true }) : false;
    },
    setDuduMood: function (m) { if (dudu) { dudu.setMood(m); } }
  };

  /* ============================================================
     10. ARRANQUE E PONTE CO XOGO
     ============================================================ */
  function boot() {
    captureErrors();
    state.webgl = webglAvailable();
    if (!state.webgl) { showNoGL(); }

    bindControls();

    if (dom.btn2d) {
      dom.btn2d.addEventListener('click', function (e) { e.preventDefault(); setMode('2d'); });
    }
    if (dom.btn3d) {
      dom.btn3d.addEventListener('click', function (e) { e.preventDefault(); setMode('3d'); });
    }

    if (dom.duduToggle) {
      dom.duduToggle.addEventListener('click', function (e) {
        e.preventDefault();
        if (!dudu) { return; }
        dudu.root.visible = !dudu.root.visible;
        dom.duduToggle.classList.toggle('is-off', !dudu.root.visible);
        dom.duduToggle.setAttribute('aria-pressed', dudu.root.visible ? 'true' : 'false');
        if (!dudu.root.visible) { hideDuduBubble(); }
      });
    }

    // o xogo abriu un mapa (campaña, bloque, proba rápida ou regreso do quiz)
    window.addEventListener('xogo:map-opened', function () {
      if (state.mode !== '3d') { return; }
      if (!state.webgl) { return; }
      if (!initRenderer()) { return; }
      dom.shell.hidden = false;
      resize();
      if (dom.loading) { dom.loading.hidden = false; }
      requestAnimationFrame(function () {
        var ok = false;
        try { ok = buildWorld(window.XOGO.getMode()); } catch (e) { state.errors.push('build: ' + e.message); }
        if (dom.loading) { dom.loading.hidden = true; }
        if (!ok) { setMode('2d'); }
      });
    });

    // Dudu 3D reacciona aos acertos e fallos do cuestionario (mesmos textos)
    window.addEventListener('xogo:dudu-reaction', function (ev) {
      if (!dudu || !world) { return; }
      var d = ev.detail || {};
      var ok = !!d.ok;
      dudu.setMood(ok ? 'happy' : 'sad');
      dudu.play(ok ? 'celebrate' : 'sad', { restart: true });
      setDuduBubble('Dudu', d.msg || pickDuduLine(ok), 3800);
      scheduleDuduIdle(ok ? 1900 : 2500);
    });

    // o xogo 2D seleccionou unha illa (dende o panel ou dende o propio mapa 2D)
    window.addEventListener('xogo:island-selected', function (ev) {
      if (state.mode !== '3d' || !state.ready) { return; }
      var d = ev.detail || {};
      if (typeof d.idx === 'number' && d.idx !== selIdx) { selectIndex(d.idx, false, true); }
    });

    if (dom.shell) {
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (entries) {
          state.inView = entries[0].isIntersecting;
        }, { threshold: 0.01 }).observe(dom.shell);
      } else {
        state.inView = true;
      }
    }

    var m = savedMode();
    var initial = (m === '2d' || m === '3d') ? m : (state.webgl ? '3d' : '2d');
    setMode(initial, false);

    // se o mapa xa está aberto (recarga estando dentro), constrúeo xa
    if (state.mode === '3d' && mapVisible()) { start3D(); }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
