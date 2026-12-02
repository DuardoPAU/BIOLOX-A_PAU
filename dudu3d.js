/* ============================================================
   XOGO PAU · DUDU 3D — Fase 2
   Personaxe 3D REAL construído con Three.js: malla con volume,
   esqueleto articulado (14 ósos) e 8 animacións independentes.

   Identidade conservada do Dudu 2D (getDuduSVG):
   · cabeza redondeada e pel #e0ab82
   · pelo escuro #231712 con flocos na fronte
   · lentes de montura escura con cristais translúcidos
   · bata branca de científico, colo en V e corbata cyan #0891b2
   · placa co nome "Dudu"
   · humor feliz / triste (boca e cellas)

   Non toca puntuacións, vidas, estrelas, reliquias nin desbloqueos:
   só debuxa e anima o personaxe.
   ============================================================ */

import * as THREE from './vendor/three.module.js';

export var DUDU_CLIP_NAMES = ['idle', 'walk', 'run', 'talk', 'celebrate', 'sad', 'point', 'teleport'];

var COL = {
  skin: 0xe0ab82,
  skinDark: 0xc08558,
  hair: 0x231712,
  coat: 0xf8fafc,
  trim: 0xcbd5e1,
  frame: 0x1e293b,
  tie: 0x0891b2,
  pants: 0x0f172a,
  shoe: 0x111827,
  eye: 0x1e1b18,
  mouth: 0x3b1d0e
};

/* ---------------- utilidades ---------------- */

function eulerQuat(x, y, z) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(x || 0, y || 0, z || 0, 'XYZ'));
}

function qTrack(boneName, times, eulers) {
  var values = [];
  for (var i = 0; i < eulers.length; i++) {
    var q = eulerQuat(eulers[i][0], eulers[i][1], eulers[i][2]);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(boneName + '.quaternion', times, values);
}

function vTrack(boneName, prop, times, vecs) {
  var values = [];
  for (var i = 0; i < vecs.length; i++) {
    values.push(vecs[i][0], vecs[i][1], vecs[i][2]);
  }
  return new THREE.VectorKeyframeTrack(boneName + '.' + prop, times, values);
}

function badgeTexture() {
  try {
    if (typeof document === 'undefined' || !document.createElement) { return null; }
    var c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    var g = c.getContext('2d');
    if (!g) { return null; }
    g.fillStyle = '#e2e8f0'; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = '#64748b'; g.lineWidth = 10; g.strokeRect(5, 5, 246, 118);
    g.fillStyle = '#0f172a';
    g.font = 'bold 66px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('Dudu', 128, 68);
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace && 'colorSpace' in t) { t.colorSpace = THREE.SRGBColorSpace; }
    return t;
  } catch (e) { return null; }
}

/* ---------------- animacións ---------------- */

function buildClips() {
  var clips = [];

  /* 1. idle — respira e balancea suavemente */
  clips.push(new THREE.AnimationClip('idle', 2.6, [
    qTrack('spine', [0, 1.3, 2.6], [[0, 0, 0], [0.025, 0, 0], [0, 0, 0]]),
    qTrack('chest', [0, 1.3, 2.6], [[0, 0, 0], [-0.02, 0, 0], [0, 0, 0]]),
    qTrack('head', [0, 0.9, 1.8, 2.6], [[0, 0.05, 0], [0.02, -0.05, 0.02], [0, 0.03, 0], [0, 0.05, 0]]),
    qTrack('armL', [0, 1.3, 2.6], [[0.06, 0, 0.10], [0.02, 0, 0.16], [0.06, 0, 0.10]]),
    qTrack('armR', [0, 1.3, 2.6], [[0.06, 0, -0.10], [0.02, 0, -0.16], [0.06, 0, -0.10]]),
    qTrack('forearmL', [0, 1.3, 2.6], [[0.10, 0, 0], [0.04, 0, 0], [0.10, 0, 0]]),
    qTrack('forearmR', [0, 1.3, 2.6], [[0.10, 0, 0], [0.04, 0, 0], [0.10, 0, 0]]),
    vTrack('hips', 'position', [0, 1.3, 2.6], [[0, 0.86, 0], [0, 0.872, 0], [0, 0.86, 0]])
  ]));

  /* 2. walk — camiñar */
  var wt = [0, 0.225, 0.45, 0.675, 0.9];
  clips.push(new THREE.AnimationClip('walk', 0.9, [
    qTrack('thighL', wt, [[0.55, 0, 0], [0, 0, 0], [-0.55, 0, 0], [0, 0, 0], [0.55, 0, 0]]),
    qTrack('thighR', wt, [[-0.55, 0, 0], [0, 0, 0], [0.55, 0, 0], [0, 0, 0], [-0.55, 0, 0]]),
    qTrack('shinL', wt, [[-0.15, 0, 0], [-0.7, 0, 0], [-0.10, 0, 0], [-0.05, 0, 0], [-0.15, 0, 0]]),
    qTrack('shinR', wt, [[-0.10, 0, 0], [-0.05, 0, 0], [-0.15, 0, 0], [-0.7, 0, 0], [-0.10, 0, 0]]),
    qTrack('footL', wt, [[0.1, 0, 0], [0.25, 0, 0], [0, 0, 0], [0, 0, 0], [0.1, 0, 0]]),
    qTrack('footR', wt, [[0, 0, 0], [0, 0, 0], [0.1, 0, 0], [0.25, 0, 0], [0, 0, 0]]),
    qTrack('armL', wt, [[-0.45, 0, 0.08], [0, 0, 0.12], [0.45, 0, 0.08], [0, 0, 0.12], [-0.45, 0, 0.08]]),
    qTrack('armR', wt, [[0.45, 0, -0.08], [0, 0, -0.12], [-0.45, 0, -0.08], [0, 0, -0.12], [0.45, 0, -0.08]]),
    qTrack('forearmL', wt, [[0.25, 0, 0], [0.15, 0, 0], [0.25, 0, 0], [0.15, 0, 0], [0.25, 0, 0]]),
    qTrack('forearmR', wt, [[0.25, 0, 0], [0.15, 0, 0], [0.25, 0, 0], [0.15, 0, 0], [0.25, 0, 0]]),
    qTrack('spine', wt, [[0.05, 0.06, 0], [0.05, 0, 0], [0.05, -0.06, 0], [0.05, 0, 0], [0.05, 0.06, 0]]),
    vTrack('hips', 'position', wt, [[0, 0.86, 0], [0, 0.895, 0], [0, 0.86, 0], [0, 0.895, 0], [0, 0.86, 0]])
  ]));

  /* 3. run — correr */
  var rt = [0, 0.155, 0.31, 0.465, 0.62];
  clips.push(new THREE.AnimationClip('run', 0.62, [
    qTrack('spine', rt, [[0.22, 0.05, 0], [0.22, 0, 0], [0.22, -0.05, 0], [0.22, 0, 0], [0.22, 0.05, 0]]),
    qTrack('thighL', rt, [[0.95, 0, 0], [0.1, 0, 0], [-0.8, 0, 0], [0, 0, 0], [0.95, 0, 0]]),
    qTrack('thighR', rt, [[-0.8, 0, 0], [0, 0, 0], [0.95, 0, 0], [0.1, 0, 0], [-0.8, 0, 0]]),
    qTrack('shinL', rt, [[-0.55, 0, 0], [-1.25, 0, 0], [-0.2, 0, 0], [-0.15, 0, 0], [-0.55, 0, 0]]),
    qTrack('shinR', rt, [[-0.2, 0, 0], [-0.15, 0, 0], [-0.55, 0, 0], [-1.25, 0, 0], [-0.2, 0, 0]]),
    qTrack('armL', rt, [[-0.95, 0, 0.1], [0, 0, 0.14], [0.95, 0, 0.1], [0, 0, 0.14], [-0.95, 0, 0.1]]),
    qTrack('armR', rt, [[0.95, 0, -0.1], [0, 0, -0.14], [-0.95, 0, -0.1], [0, 0, -0.14], [0.95, 0, -0.1]]),
    qTrack('forearmL', rt, [[-1.15, 0, 0], [-0.95, 0, 0], [-1.15, 0, 0], [-0.95, 0, 0], [-1.15, 0, 0]]),
    qTrack('forearmR', rt, [[-1.15, 0, 0], [-0.95, 0, 0], [-1.15, 0, 0], [-0.95, 0, 0], [-1.15, 0, 0]]),
    qTrack('head', rt, [[-0.12, 0, 0], [-0.08, 0, 0], [-0.12, 0, 0], [-0.08, 0, 0], [-0.12, 0, 0]]),
    vTrack('hips', 'position', rt, [[0, 0.84, 0], [0, 0.90, 0], [0, 0.84, 0], [0, 0.90, 0], [0, 0.84, 0]])
  ]));

  /* 4. talk — fala coas mans */
  clips.push(new THREE.AnimationClip('talk', 1.8, [
    qTrack('head', [0, 0.45, 0.9, 1.35, 1.8], [[0, 0.12, 0], [0.10, -0.10, 0], [-0.04, 0.06, 0.03], [0.06, 0.02, 0], [0, 0.12, 0]]),
    qTrack('neck', [0, 0.9, 1.8], [[0, 0.04, 0], [0, -0.05, 0], [0, 0.04, 0]]),
    qTrack('armR', [0, 0.45, 0.9, 1.35, 1.8], [[0.1, 0, -0.55], [0.45, 0, -0.75], [0.05, 0, -0.5], [0.35, 0, -0.7], [0.1, 0, -0.55]]),
    qTrack('forearmR', [0, 0.45, 0.9, 1.35, 1.8], [[-1.05, 0, 0], [-1.5, 0, 0.2], [-0.9, 0, 0], [-1.45, 0, 0.15], [-1.05, 0, 0]]),
    qTrack('handR', [0, 0.45, 0.9, 1.35, 1.8], [[0, 0, 0.2], [0.3, 0, 0.5], [-0.2, 0, 0.1], [0.25, 0, 0.45], [0, 0, 0.2]]),
    qTrack('armL', [0, 0.9, 1.8], [[0.05, 0, 0.22], [0.2, 0, 0.34], [0.05, 0, 0.22]]),
    qTrack('forearmL', [0, 0.9, 1.8], [[-0.55, 0, 0], [-0.9, 0, -0.1], [-0.55, 0, 0]]),
    vTrack('hips', 'position', [0, 0.9, 1.8], [[0, 0.86, 0], [0, 0.872, 0], [0, 0.86, 0]])
  ]));

  /* 5. celebrate — salta e celebra un acerto */
  clips.push(new THREE.AnimationClip('celebrate', 1.5, [
    vTrack('hips', 'position', [0, 0.35, 0.7, 0.95, 1.5], [[0, 0.86, 0], [0, 1.12, 0], [0, 0.86, 0], [0, 1.02, 0], [0, 0.86, 0]]),
    qTrack('armL', [0, 0.3, 0.7, 1.1, 1.5], [[0, 0, 0.15], [0.15, 0, 2.45], [0.1, 0, 2.55], [0.2, 0, 2.5], [0, 0, 0.15]]),
    qTrack('armR', [0, 0.3, 0.7, 1.1, 1.5], [[0, 0, -0.15], [0.15, 0, -2.45], [0.1, 0, -2.55], [0.2, 0, -2.5], [0, 0, -0.15]]),
    qTrack('forearmL', [0, 0.35, 0.7, 1.5], [[0, 0, 0], [-0.35, 0, 0], [-0.25, 0, 0], [0, 0, 0]]),
    qTrack('forearmR', [0, 0.35, 0.7, 1.5], [[0, 0, 0], [-0.35, 0, 0], [-0.25, 0, 0], [0, 0, 0]]),
    qTrack('head', [0, 0.35, 0.7, 1.5], [[0, 0, 0], [-0.28, 0, 0], [-0.18, 0.05, 0], [0, 0, 0]]),
    qTrack('spine', [0, 0.35, 0.7, 1.5], [[0, 0, 0], [-0.14, 0, 0], [-0.06, 0, 0], [0, 0, 0]]),
    qTrack('thighL', [0, 0.35, 0.7, 1.5], [[0, 0, 0], [-0.25, 0, 0], [0, 0, 0], [0, 0, 0]]),
    qTrack('thighR', [0, 0.35, 0.7, 1.5], [[0, 0, 0], [-0.25, 0, 0], [0, 0, 0], [0, 0, 0]])
  ]));

  /* 6. sad — tristeza ante un fallo */
  clips.push(new THREE.AnimationClip('sad', 2.0, [
    qTrack('head', [0, 0.5, 1.2, 2.0], [[0, 0, 0], [0.34, -0.12, 0], [0.30, 0.10, 0], [0.34, -0.05, 0]]),
    qTrack('neck', [0, 0.5, 2.0], [[0, 0, 0], [0.16, 0, 0], [0.14, 0, 0]]),
    qTrack('spine', [0, 0.5, 2.0], [[0, 0, 0], [0.18, 0, 0], [0.16, 0, 0]]),
    qTrack('chest', [0, 0.5, 2.0], [[0, 0, 0], [0.10, 0, 0], [0.09, 0, 0]]),
    qTrack('armL', [0, 0.5, 2.0], [[0, 0, 0.1], [0.25, 0, 0.26], [0.22, 0, 0.24]]),
    qTrack('armR', [0, 0.5, 2.0], [[0, 0, -0.1], [0.25, 0, -0.26], [0.22, 0, -0.24]]),
    qTrack('forearmL', [0, 0.5, 2.0], [[0, 0, 0], [-0.35, 0, 0], [-0.3, 0, 0]]),
    qTrack('forearmR', [0, 0.5, 2.0], [[0, 0, 0], [-0.35, 0, 0], [-0.3, 0, 0]]),
    vTrack('hips', 'position', [0, 0.5, 2.0], [[0, 0.86, 0], [0, 0.828, 0], [0, 0.832, 0]])
  ]));

  /* 7. point — sinala unha illa */
  clips.push(new THREE.AnimationClip('point', 1.3, [
    qTrack('armR', [0, 0.35, 0.9, 1.3], [[0, 0, -0.1], [-0.25, 0, -1.45], [-0.3, 0, -1.52], [-0.25, 0, -1.45]]),
    qTrack('forearmR', [0, 0.35, 0.9, 1.3], [[0, 0, 0], [-0.12, 0, 0], [-0.05, 0, 0], [-0.1, 0, 0]]),
    qTrack('handR', [0, 0.35, 1.3], [[0, 0, 0], [0, 0, -0.25], [0, 0, -0.2]]),
    qTrack('head', [0, 0.35, 1.3], [[0, 0, 0], [-0.1, -0.3, 0], [-0.08, -0.26, 0]]),
    qTrack('spine', [0, 0.35, 1.3], [[0, 0, 0], [0, -0.14, 0], [0, -0.12, 0]]),
    qTrack('armL', [0, 0.35, 1.3], [[0, 0, 0.1], [0.1, 0, 0.2], [0.08, 0, 0.18]])
  ]));

  /* 8. teleport — aparece cun portal */
  clips.push(new THREE.AnimationClip('teleport', 1.2, [
    vTrack('root', 'scale', [0, 0.7, 1.2], [[0.04, 0.04, 0.04], [1.16, 1.16, 1.16], [1, 1, 1]]),
    qTrack('root', [0, 0.85, 1.2], [[0, 0, 0], [0, 6.28, 0], [0, 6.28, 0]]),
    qTrack('armL', [0, 0.4, 0.9, 1.2], [[0, 0, 0.1], [0.4, 0, 1.5], [0.1, 0, 0.4], [0, 0, 0.1]]),
    qTrack('armR', [0, 0.4, 0.9, 1.2], [[0, 0, -0.1], [0.4, 0, -1.5], [0.1, 0, -0.4], [0, 0, -0.1]]),
    qTrack('head', [0, 0.4, 1.2], [[0, 0, 0], [-0.2, 0, 0], [0, 0, 0]]),
    vTrack('hips', 'position', [0, 0.7, 1.2], [[0, 0.86, 0], [0, 1.02, 0], [0, 0.86, 0]])
  ]));

  return clips;
}

/* ---------------- personaxe ---------------- */

export function createDudu(opts) {
  opts = opts || {};
  var low = !!opts.low;
  var shadows = opts.shadows !== false && !low;
  var seg = low ? 10 : 20;

  var holder = new THREE.Group();
  holder.name = 'dudu-holder';

  var mats = {
    skin: new THREE.MeshStandardMaterial({ color: COL.skin, roughness: 0.72, metalness: 0.02 }),
    skinDark: new THREE.MeshStandardMaterial({ color: COL.skinDark, roughness: 0.75 }),
    hair: new THREE.MeshStandardMaterial({ color: COL.hair, roughness: 0.86 }),
    coat: new THREE.MeshStandardMaterial({ color: COL.coat, roughness: 0.52 }),
    trim: new THREE.MeshStandardMaterial({ color: COL.trim, roughness: 0.6 }),
    frame: new THREE.MeshStandardMaterial({ color: COL.frame, roughness: 0.34, metalness: 0.35 }),
    lens: new THREE.MeshStandardMaterial({
      color: 0xcfeaff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.38
    }),
    tie: new THREE.MeshStandardMaterial({ color: COL.tie, roughness: 0.44 }),
    pants: new THREE.MeshStandardMaterial({ color: COL.pants, roughness: 0.8 }),
    shoe: new THREE.MeshStandardMaterial({ color: COL.shoe, roughness: 0.55 }),
    eye: new THREE.MeshStandardMaterial({ color: COL.eye, roughness: 0.3 }),
    mouth: new THREE.MeshStandardMaterial({ color: COL.mouth, roughness: 0.6 }),
    blush: new THREE.MeshStandardMaterial({ color: 0xe8877a, roughness: 0.8, transparent: true, opacity: 0.55 })
  };

  function put(geo, material, parent, pos, rot, scl) {
    var m = new THREE.Mesh(geo, material);
    if (pos) { m.position.set(pos[0], pos[1], pos[2]); }
    if (rot) { m.rotation.set(rot[0], rot[1], rot[2]); }
    if (scl) { m.scale.set(scl[0], scl[1], scl[2]); }
    m.castShadow = shadows;
    m.receiveShadow = shadows;
    parent.add(m);
    return m;
  }

  function makeBone(name, parent, x, y, z) {
    var b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    if (parent) { parent.add(b); }
    return b;
  }

  /* -------- esqueleto -------- */
  var bones = {};
  bones.root = makeBone('root', null, 0, 0, 0);
  bones.hips = makeBone('hips', bones.root, 0, 0.86, 0);
  bones.spine = makeBone('spine', bones.hips, 0, 0.14, 0);
  bones.chest = makeBone('chest', bones.spine, 0, 0.18, 0);
  bones.neck = makeBone('neck', bones.chest, 0, 0.09, 0);
  bones.head = makeBone('head', bones.neck, 0, 0.10, 0);

  ['L', 'R'].forEach(function (side) {
    var s = side === 'L' ? 1 : -1;
    bones['shoulder' + side] = makeBone('shoulder' + side, bones.chest, 0.19 * s, 0.02, 0);
    bones['arm' + side] = makeBone('arm' + side, bones['shoulder' + side], 0, 0, 0);
    bones['forearm' + side] = makeBone('forearm' + side, bones['arm' + side], 0, -0.26, 0);
    bones['hand' + side] = makeBone('hand' + side, bones['forearm' + side], 0, -0.24, 0);
    bones['thigh' + side] = makeBone('thigh' + side, bones.hips, 0.085 * s, -0.02, 0);
    bones['shin' + side] = makeBone('shin' + side, bones['thigh' + side], 0, -0.40, 0);
    bones['foot' + side] = makeBone('foot' + side, bones['shin' + side], 0, -0.37, 0);
  });

  holder.add(bones.root);

  /* -------- torso: bata branca -------- */
  put(new THREE.CylinderGeometry(0.20, 0.235, 0.36, seg), mats.coat, bones.spine, [0, 0.16, 0]);
  put(new THREE.CylinderGeometry(0.235, 0.29, 0.34, seg), mats.coat, bones.hips, [0, -0.19, 0]);

  /* colo en V + camisa */
  put(new THREE.BoxGeometry(0.16, 0.20, 0.03), mats.trim, bones.chest, [0, 0.10, 0.155]);
  put(new THREE.BoxGeometry(0.10, 0.13, 0.02), mats.coat, bones.chest, [-0.075, 0.13, 0.175], [0, 0, 0.42]);
  put(new THREE.BoxGeometry(0.10, 0.13, 0.02), mats.coat, bones.chest, [0.075, 0.13, 0.175], [0, 0, -0.42]);

  /* corbata cyan (identidade do Dudu orixinal) */
  put(new THREE.BoxGeometry(0.075, 0.075, 0.02), mats.tie, bones.chest, [0, 0.14, 0.185], [0, 0, Math.PI / 4]);
  put(new THREE.BoxGeometry(0.05, 0.15, 0.02), mats.tie, bones.chest, [0, 0.045, 0.19], [0.12, 0, Math.PI / 4]);

  /* placa co nome Dudu */
  var badgeTex = badgeTexture();
  var badgeMat = badgeTex
    ? new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.5 })
    : new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
  put(new THREE.PlaneGeometry(0.14, 0.07), badgeMat, bones.chest, [0.085, -0.01, 0.196], [0, 0.18, 0]);

  /* botóns e petos */
  put(new THREE.SphereGeometry(0.012, 8, 6), mats.frame, bones.spine, [0.02, 0.02, 0.208]);
  put(new THREE.SphereGeometry(0.012, 8, 6), mats.frame, bones.spine, [0.02, -0.10, 0.222]);
  put(new THREE.BoxGeometry(0.09, 0.005, 0.01), mats.trim, bones.spine, [-0.10, -0.06, 0.205]);

  /* -------- cabeza -------- */
  var headGroup = new THREE.Group();
  headGroup.name = 'dudu-head';
  bones.head.add(headGroup);

  put(new THREE.SphereGeometry(0.20, seg, low ? 12 : 18), mats.skin, headGroup, [0, 0.16, 0], null, [1, 1.06, 0.96]);
  put(new THREE.SphereGeometry(0.035, 8, 6), mats.skin, headGroup, [0.193, 0.155, 0]);
  put(new THREE.SphereGeometry(0.035, 8, 6), mats.skin, headGroup, [-0.193, 0.155, 0]);

  /* pelo escuro: casquete + flocos */
  put(new THREE.SphereGeometry(0.207, seg, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), mats.hair, headGroup, [0, 0.165, 0]);
  put(new THREE.SphereGeometry(0.075, 10, 8), mats.hair, headGroup, [0.02, 0.325, 0.06], null, [1.5, 0.7, 1]);
  put(new THREE.SphereGeometry(0.05, 8, 6), mats.hair, headGroup, [-0.09, 0.30, 0.10], null, [1.3, 0.6, 1]);
  put(new THREE.SphereGeometry(0.045, 8, 6), mats.hair, headGroup, [0.12, 0.30, 0.09], null, [1.1, 0.6, 1]);

  /* orellas */
  put(new THREE.SphereGeometry(0.038, 8, 6), mats.skin, headGroup, [0.196, 0.145, 0.005], null, [0.5, 1, 0.8]);
  put(new THREE.SphereGeometry(0.038, 8, 6), mats.skin, headGroup, [-0.196, 0.145, 0.005], null, [0.5, 1, 0.8]);

  /* ollos */
  put(new THREE.SphereGeometry(0.030, 10, 8), mats.eye, headGroup, [0.072, 0.175, 0.172]);
  put(new THREE.SphereGeometry(0.030, 10, 8), mats.eye, headGroup, [-0.072, 0.175, 0.172]);

  /* lentes: montura + cristais + ponte + patillas */
  [1, -1].forEach(function (s) {
    put(new THREE.TorusGeometry(0.058, 0.0085, 8, low ? 12 : 20), mats.frame, headGroup,
      [0.072 * s, 0.175, 0.183], [0, 0, 0], [1.12, 0.92, 1]);
    put(new THREE.CircleGeometry(0.055, low ? 12 : 20), mats.lens, headGroup,
      [0.072 * s, 0.175, 0.180], [0, 0, 0], [1.12, 0.92, 1]);
    put(new THREE.BoxGeometry(0.008, 0.008, 0.11), mats.frame, headGroup, [0.185 * s, 0.178, 0.13]);
  });
  put(new THREE.BoxGeometry(0.036, 0.008, 0.008), mats.frame, headGroup, [0, 0.178, 0.186]);

  /* cellas */
  var browL = put(new THREE.BoxGeometry(0.062, 0.011, 0.012), mats.hair, headGroup, [0.074, 0.238, 0.176], [0, 0, -0.10]);
  var browR = put(new THREE.BoxGeometry(0.062, 0.011, 0.012), mats.hair, headGroup, [-0.074, 0.238, 0.176], [0, 0, 0.10]);

  /* nariz */
  put(new THREE.SphereGeometry(0.026, 10, 8), mats.skinDark, headGroup, [0, 0.135, 0.192], null, [0.9, 1, 0.8]);

  /* boca: sorriso e bágoa de tristeza */
  var smile = put(new THREE.TorusGeometry(0.045, 0.0085, 6, 14, Math.PI), mats.mouth, headGroup,
    [0, 0.088, 0.186], [0, 0, Math.PI]);
  var frown = put(new THREE.TorusGeometry(0.040, 0.0085, 6, 14, Math.PI), mats.mouth, headGroup,
    [0, 0.062, 0.186], [0, 0, 0]);
  frown.visible = false;

  /* meixelas */
  put(new THREE.CircleGeometry(0.032, 10), mats.blush, headGroup, [0.125, 0.105, 0.155], [0, 0.45, 0]);
  put(new THREE.CircleGeometry(0.032, 10), mats.blush, headGroup, [-0.125, 0.105, 0.155], [0, -0.45, 0]);

  /* -------- brazos -------- */
  ['L', 'R'].forEach(function (side) {
    var s = side === 'L' ? 1 : -1;
    /* manga superior */
    put(new THREE.CylinderGeometry(0.058, 0.052, 0.26, low ? 8 : 14), mats.coat, bones['arm' + side], [0, -0.13, 0]);
    put(new THREE.SphereGeometry(0.062, 10, 8), mats.coat, bones['arm' + side], [0, -0.005, 0]);
    /* antebrazo */
    put(new THREE.CylinderGeometry(0.050, 0.044, 0.23, low ? 8 : 14), mats.coat, bones['forearm' + side], [0, -0.115, 0]);
    put(new THREE.TorusGeometry(0.048, 0.009, 6, 12), mats.trim, bones['forearm' + side], [0, -0.228, 0], [Math.PI / 2, 0, 0]);
    /* man */
    var hand = put(new THREE.SphereGeometry(0.050, 12, 10), mats.skin, bones['hand' + side], [0, -0.045, 0], null, [1, 1.05, 0.85]);
    put(new THREE.SphereGeometry(0.020, 8, 6), mats.skin, bones['hand' + side], [0.040 * s, -0.028, 0.020], null, [1.2, 0.9, 1]);
    put(new THREE.SphereGeometry(0.017, 8, 6), mats.skin, bones['hand' + side], [0.018 * s, -0.082, 0.012]);
    hand.name = 'hand-mesh-' + side;
  });

  /* -------- pernas -------- */
  ['L', 'R'].forEach(function (side) {
    var s = side === 'L' ? 1 : -1;
    put(new THREE.CylinderGeometry(0.064, 0.052, 0.40, low ? 8 : 14), mats.pants, bones['thigh' + side], [0, -0.20, 0]);
    put(new THREE.CylinderGeometry(0.050, 0.042, 0.36, low ? 8 : 14), mats.pants, bones['shin' + side], [0, -0.18, 0]);
    put(new THREE.BoxGeometry(0.095, 0.062, 0.17), mats.shoe, bones['foot' + side], [0, -0.032, 0.028]);
    put(new THREE.SphereGeometry(0.052, 8, 6), mats.shoe, bones['foot' + side], [0, -0.045, 0.10], null, [1, 0.7, 1]);
    void s;
  });

  /* -------- sombra de contacto e portal -------- */
  var blobMat = new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.28, depthWrite: false });
  var blob = new THREE.Mesh(new THREE.CircleGeometry(0.34, 18), blobMat);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.012;
  blob.renderOrder = 2;
  holder.add(blob);

  var portalMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false
  });
  var portal = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 32), portalMat);
  portal.rotation.x = -Math.PI / 2;
  portal.position.y = 0.5;
  portal.visible = false;
  holder.add(portal);

  /* -------- animacións -------- */
  var clips = buildClips();
  var mixer = new THREE.AnimationMixer(holder);
  var actions = {};
  var onceClips = { celebrate: 1, sad: 1, point: 1, teleport: 1 };

  clips.forEach(function (clip) {
    var action = mixer.clipAction(clip);
    action.enabled = true;
    if (onceClips[clip.name]) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    actions[clip.name] = action;
  });

  var state = { current: null, isGLB: false, glbError: null, mood: 'happy', portalT: 0, glbActions: null, glbMixer: null };

  function play(name, o) {
    o = o || {};
    var useGLB = state.isGLB && state.glbActions && state.glbActions[name];
    var action = useGLB ? state.glbActions[name] : actions[name];
    if (!action) { return false; }
    var prev = useGLB ? (state.glbActions[state.current] || null) : (actions[state.current] || null);
    if (state.current === name && !o.restart && action.isRunning()) { return true; }

    action.reset();
    action.enabled = true;
    action.setEffectiveTimeScale(o.timeScale || 1);
    action.setEffectiveWeight(1);
    if (o.once) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    if (prev && prev !== action && o.fade !== 0) {
      action.crossFadeFrom(prev, o.fade == null ? 0.18 : o.fade, false);
    }
    action.play();
    state.current = name;

    if (name === 'teleport') {
      state.portalT = 1.2;
      portal.visible = true;
      portalMat.opacity = 0.85;
    }
    return true;
  }

  function setMood(mood) {
    state.mood = mood === 'sad' ? 'sad' : 'happy';
    var sad = state.mood === 'sad';
    smile.visible = !sad;
    frown.visible = sad;
    browL.rotation.z = sad ? 0.32 : -0.10;
    browR.rotation.z = sad ? -0.32 : 0.10;
  }

  function update(dt) {
    if (!(dt > 0)) { return; }
    mixer.update(dt);
    if (state.glbMixer) { state.glbMixer.update(dt); }
    if (state.portalT > 0) {
      state.portalT = Math.max(0, state.portalT - dt);
      var t = state.portalT / 1.2;
      portal.visible = t > 0.02;
      portal.scale.setScalar(1 + (1 - t) * 0.9);
      portalMat.opacity = 0.85 * t;
      portal.rotation.z += dt * 3.2;
    }
  }

  /* -------- GLB opcional (modelo xerado externamente) -------- */
  function fitGLB(obj) {
    var box = new THREE.Box3().setFromObject(obj);
    var size = new THREE.Vector3();
    box.getSize(size);
    var h = size.y || 1;
    var s = 1.72 / h;
    obj.scale.multiplyScalar(s);
    var box2 = new THREE.Box3().setFromObject(obj);
    obj.position.y -= box2.min.y;
    obj.position.x -= (box2.min.x + box2.max.x) / 2;
    obj.position.z -= (box2.min.z + box2.max.z) / 2;
  }

  function tryLoadGLB(url) {
    return import('./vendor/GLTFLoader.js').then(function (mod) {
      var Loader = mod.GLTFLoader || (mod.default && mod.default.GLTFLoader);
      if (!Loader) { throw new Error('GLTFLoader non dispoñible'); }
      var loader = new Loader();
      return new Promise(function (resolve, reject) { loader.load(url, resolve, undefined, reject); });
    }).then(function (gltf) {
      var scene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!scene) { throw new Error('GLB sen escena'); }
      fitGLB(scene);
      scene.traverse(function (o) {
        if (o.isMesh) {
          o.castShadow = shadows;
          o.receiveShadow = shadows;
          if (o.material && o.material.map && THREE.SRGBColorSpace && 'colorSpace' in o.material.map) {
            o.material.map.colorSpace = THREE.SRGBColorSpace;
          }
        }
      });
      while (holder.children.length) { holder.remove(holder.children[0]); }
      holder.add(scene);
      state.isGLB = true;
      state.glbUrl = url;
      state.glbError = null;
      if (gltf.animations && gltf.animations.length) {
        state.glbMixer = new THREE.AnimationMixer(scene);
        state.glbActions = {};
        gltf.animations.forEach(function (clip) {
          var a = state.glbMixer.clipAction(clip);
          state.glbActions[clip.name.toLowerCase()] = a;
          if (onceClips[clip.name.toLowerCase()]) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
        });
      }
      play('idle', { restart: true });
      return true;
    }).catch(function (err) {
      state.glbError = String((err && err.message) || err);
      return false;
    });
  }

  if (opts.glbUrl) {
    tryLoadGLB(opts.glbUrl);
  } else if (opts.autoGLB) {
    // Só se carga un GLB externo se o xogo o declara (evita un 404 en cada visita):
    //   window.XOGO_DUDU_GLB = 'assets/dudu/dudu.glb'  ou
    //   <div id="map3d-shell" data-dudu-glb="assets/dudu/dudu.glb">
    var declared = (typeof window !== 'undefined' && window.XOGO_DUDU_GLB) || '';
    if (!declared && typeof document !== 'undefined') {
      var host = document.getElementById('map3d-shell');
      declared = (host && host.getAttribute('data-dudu-glb')) || '';
    }
    if (declared) { tryLoadGLB(declared); }
  }

  /* -------- API -------- */
  var api = {
    root: holder,
    bones: bones,
    clips: DUDU_CLIP_NAMES.slice(),
    actions: actions,
    mixer: mixer,
    isGLB: function () { return state.isGLB; },
    glbError: function () { return state.glbError; },
    current: function () { return state.current; },
    mood: function () { return state.mood; },
    play: play,
    setMood: setMood,
    update: update,
    tryLoadGLB: tryLoadGLB,
    height: 1.73,
    dispose: function () {
      mixer.stopAllAction();
      if (state.glbMixer) { state.glbMixer.stopAllAction(); }
      holder.traverse(function (o) {
        if (o.isMesh) {
          if (o.geometry) { o.geometry.dispose(); }
          if (o.material) {
            if (o.material.map) { o.material.map.dispose(); }
            o.material.dispose();
          }
        }
      });
      if (holder.parent) { holder.parent.remove(holder); }
    }
  };

  play('idle', { fade: 0 });
  return api;
}

/* Textos de humor: sempre os do xogo orixinal (index.html). */
export function pickDuduLine(ok) {
  var pool = ok ? (typeof window !== 'undefined' && window.HUMOR_OK) : (typeof window !== 'undefined' && window.HUMOR_KO);
  if (!pool || !pool.length) { return ''; }
  return pool[Math.floor(Math.random() * pool.length)];
}
