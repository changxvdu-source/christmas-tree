import * as THREE from 'three';
import { groundHeight } from './terrain.js';

// ------------------------------------------------------------------
// 圣诞树旁睡觉的小狐狸：团成一团睡觉，双击叫醒后钻进树里翻出一个苹果送给你
// ------------------------------------------------------------------
const C = c => new THREE.Color(c);
const lerp = THREE.MathUtils.lerp;
const clamp01 = v => Math.min(1, Math.max(0, v));
const ss = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const angLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export function createFox(scene, { sounds, burst, tree, onGive, press, depthAt }) {
  const fur = new THREE.MeshPhysicalMaterial({ color: C('#a8481a'), roughness: 0.85, sheen: 1, sheenColor: C('#ffb27a'), sheenRoughness: 0.45, emissive: C('#3a1406'), emissiveIntensity: 0.35 });
  const cream = new THREE.MeshPhysicalMaterial({ color: C('#f6efe4'), roughness: 0.9, sheen: 1, sheenColor: C('#ffffff'), sheenRoughness: 0.4, emissive: C('#2a2622'), emissiveIntensity: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: C('#2a1a12'), roughness: 0.7 });
  const black = new THREE.MeshStandardMaterial({ color: C('#0d0b0b'), roughness: 0.25 });
  const shine = new THREE.MeshBasicMaterial({ color: C('#ffffff') });
  const sph = (r, mat, w = 20, h = 14) => new THREE.Mesh(new THREE.SphereGeometry(r, w, h), mat);

  // ---------------- 毛发：多层"壳"渲染，一根根细毛从根部到毛尖由深变浅 ----------------
  const FUR_N = 16, furTime = { value: 0 };
  const layerAttr = new Float32Array(FUR_N).map((_, i) => (i + 1) / FUR_N);
  function addFur(mesh, rootC, tipC, len, den = 300, scale = null) {
    const g = mesh.geometry.clone();
    g.setAttribute('aLayer', new THREE.InstancedBufferAttribute(layerAttr, 1));
    const sc = scale ?? (mesh.scale.x + mesh.scale.y + mesh.scale.z) / 3;
    const U = { uLen: { value: len / sc }, uRoot: { value: C(rootC) }, uTip: { value: C(tipC) }, uDen: { value: den }, uTime: furTime };
    const mat = new THREE.MeshStandardMaterial({ color: C('#ffffff'), roughness: 0.92 });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLayer; uniform float uLen, uTime; varying float vL; varying vec2 vFU;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float L = aLayer;
          transformed += objectNormal * L * uLen;
          transformed.z -= L * L * uLen * 0.55;                 // 毛顺着往后梳
          transformed.y -= L * L * uLen * 0.25;                 // 毛尖微微下垂
          transformed.x += sin(uTime * 1.6 + position.y * 9.0 + position.z * 7.0) * L * L * uLen * 0.12;
          vL = L; vFU = uv;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uRoot, uTip; uniform float uDen; varying float vL; varying vec2 vFU;
          float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace('#include <map_fragment>', `
          vec2 gc = vFU * vec2(uDen * 2.0, uDen);
          vec2 id = floor(gc);
          vec2 f = fract(gc) - 0.5 - (vec2(fh(id), fh(id + 7.3)) - 0.5) * 0.5;
          float n = fh(id + 3.1);
          if (length(f) > 0.5 * (1.0 - vL) + 0.06 || n < vL * 0.8) discard;
          diffuseColor.rgb = mix(uRoot * 0.5, uTip, pow(vL, 1.3)) * (0.8 + 0.3 * n);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.06;');
    };
    mat.customProgramCacheKey = () => 'fox-fur';
    const im = new THREE.InstancedMesh(g, mat, FUR_N);
    im.frustumCulled = false; im.receiveShadow = true;
    mesh.add(im);
    return im;
  }

  const root = new THREE.Group();
  scene.add(root);
  const model = new THREE.Group(); model.scale.setScalar(2.0); root.add(model);

  // 身体
  const body = new THREE.Group(); model.add(body);
  const torso = sph(1, fur, 28, 18); torso.scale.set(0.17, 0.15, 0.27); body.add(torso);
  const chest = sph(1, cream); chest.scale.set(0.11, 0.11, 0.12); chest.position.set(0, -0.03, 0.17); body.add(chest);

  // 头
  const head = new THREE.Group(); model.add(head);
  const skull = sph(0.12, fur, 24, 18); skull.scale.set(1, 0.92, 1.02); head.add(skull);
  const muzzleG = new THREE.ConeGeometry(0.068, 0.14, 18); muzzleG.rotateX(Math.PI / 2); muzzleG.translate(0, 0, 0.07);
  const muzzle = new THREE.Mesh(muzzleG, cream); muzzle.position.set(0, -0.035, 0.08); muzzle.scale.set(1, 0.8, 1); head.add(muzzle);
  const cheeks = [];
  for (const s of [-1, 1]) { const ch = sph(0.06, cream); ch.position.set(s * 0.06, -0.045, 0.06); ch.scale.set(1, 0.8, 1); head.add(ch); cheeks.push(ch); }
  // 胡须
  const whiskerMat = new THREE.MeshBasicMaterial({ color: C('#f4efe6'), transparent: true, opacity: 0.75 });
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0006, 0.14, 4), whiskerMat);
    w.geometry.translate(0, 0.07, 0);
    w.position.set(s * 0.035, -0.045 + k * 0.008, 0.175);
    w.rotation.set(0.1 * (k - 1), 0, -s * (1.25 + (k - 1) * 0.18));
    head.add(w);
  }
  const nose = sph(0.02, black, 12, 8); nose.position.set(0, -0.03, 0.225); head.add(nose);
  const ears = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(s * 0.065, 0.085, -0.01); ear.rotation.z = -s * 0.3;
    const e = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.12, 14), fur); e.position.y = 0.06; e.scale.z = 0.55;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.045, 10), dark); tip.position.y = 0.105; tip.scale.z = 0.55;
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.07, 10), cream); inner.position.set(0, 0.05, 0.012); inner.scale.z = 0.3;
    ear.add(e, tip, inner); head.add(ear); ears.push(ear); ear.userData.e = e; ear.userData.inner = inner;
  }
  // 眼睛：睡着时是两道弯弯的线，醒来是亮亮的圆眼
  const eyesClosed = [], eyesOpen = [];
  for (const s of [-1, 1]) {
    const cl = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0055, 6, 12, Math.PI), black);
    cl.position.set(s * 0.052, 0.012, 0.103); cl.rotation.set(0, s * 0.35, Math.PI);
    head.add(cl); eyesClosed.push(cl);
    const op = new THREE.Group(); op.position.set(s * 0.052, 0.012, 0.1); op.rotation.y = s * 0.35;
    const ball = sph(0.02, black, 12, 10); ball.scale.z = 0.6;
    const hl = sph(0.006, shine, 8, 6); hl.position.set(0.006, 0.007, 0.012);
    op.add(ball, hl); head.add(op); eyesOpen.push(op);
  }
  // 嘴里叼的苹果
  // ---------------- 高质量的苹果（平安果） ----------------
  const appleSkin = (() => {
    const W = 512, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    // 画布顶部 = 苹果顶部（果蒂附近偏黄绿）
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0.0, '#8f9a2e'); gr.addColorStop(0.1, '#b8442a'); gr.addColorStop(0.25, '#b5121b');
    gr.addColorStop(0.6, '#c3161f'); gr.addColorStop(0.85, '#d4442c'); gr.addColorStop(0.95, '#e0a64a'); gr.addColorStop(1, '#a8902e');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 柔和的红晕
    for (let i = 0; i < 14; i++) {
      const x = Math.random() * W, y = H * (0.25 + Math.random() * 0.5), r = 60 + Math.random() * 120;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      const col = Math.random() < 0.5 ? '120,6,14' : '232,60,40';
      rg.addColorStop(0, `rgba(${col},0.35)`); rg.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
      if (x < r) { g.save(); g.translate(W, 0); g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); }
    }
    // 纵向条纹
    for (let i = 0; i < 520; i++) {
      const x = Math.random() * W, y0 = H * (0.08 + Math.random() * 0.2), y1 = H * (0.7 + Math.random() * 0.25);
      g.strokeStyle = `rgba(${Math.random() < 0.6 ? '110,4,12' : '214,70,48'},${0.08 + Math.random() * 0.22})`;
      g.lineWidth = 0.6 + Math.random() * 2.2;
      g.beginPath(); g.moveTo(x, y0);
      g.bezierCurveTo(x + (Math.random() - 0.5) * 14, y0 + (y1 - y0) * 0.33, x + (Math.random() - 0.5) * 14, y0 + (y1 - y0) * 0.66, x + (Math.random() - 0.5) * 8, y1);
      g.stroke();
    }
    // 果点
    for (let i = 0; i < 1400; i++) {
      const x = Math.random() * W, y = H * (0.1 + Math.random() * 0.82), r = 0.5 + Math.random() * 1.3;
      g.fillStyle = `rgba(250,215,150,${0.25 + Math.random() * 0.35})`;
      g.beginPath(); g.ellipse(x, y, r, r * 1.4, 0, 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping;
    return t;
  })();
  const leafTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, '#3e8a2e'); gr.addColorStop(1, '#2a6a22');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = 'rgba(200,230,150,0.75)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.stroke();
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(190,225,140,0.45)';
    for (let i = 1; i < 8; i++) { const x = i * 30; for (const sgn of [-1, 1]) { g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + 14, 64 + sgn * 30, x + 30, 64 + sgn * 56); g.stroke(); } }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const appleMat = new THREE.MeshPhysicalMaterial({
    map: appleSkin, bumpMap: appleSkin, bumpScale: 0.6, roughness: 0.34, clearcoat: 0.9, clearcoatRoughness: 0.18,
    sheen: 0.4, sheenColor: C('#ffd6c8'), sheenRoughness: 0.6, envMapIntensity: 7, emissive: C('#ffffff'), emissiveMap: appleSkin, emissiveIntensity: 0.12,
  });
  const appleGeo = (() => {
    const pts = [[0.0, -0.66], [0.1, -0.74], [0.28, -0.82], [0.52, -0.76], [0.76, -0.55], [0.93, -0.22], [1.0, 0.1], [0.98, 0.4], [0.88, 0.66], [0.66, 0.84], [0.4, 0.9], [0.2, 0.8], [0.06, 0.64], [0.0, 0.6]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    const prof = new THREE.SplineCurve(pts).getPoints(64);
    prof[0].x = 0; prof[prof.length - 1].x = 0;
    return new THREE.LatheGeometry(prof, 96);          // 由下往上：v=1 是苹果顶部，对应画布顶部
  })();
  const stemGeo = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(0.02, 0.95, 0), new THREE.Vector3(0.16, 1.12, 0.02)), 16, 0.04, 8, false);
  const leafGeo = (() => {
    const g = new THREE.PlaneGeometry(1, 0.5, 12, 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + 0.5, y = p.getY(i) / 0.25;                 // x: 0..1 沿叶长，y: -1..1 横向
      const w = Math.pow(Math.sin(Math.PI * Math.min(1, x * 1.02)), 0.8) * 0.36 * (1 - 0.25 * x);
      p.setXYZ(i, x * 0.9, y * w, x * x * 0.22 - Math.abs(y) * w * 0.35);
    }
    g.computeVertexNormals(); return g;
  })();
  const stemMat = new THREE.MeshStandardMaterial({ color: C('#4b2d16'), roughness: 0.8 });
  const leafMat = new THREE.MeshPhysicalMaterial({ map: leafTex, roughness: 0.45, clearcoat: 0.4, side: THREE.DoubleSide });
  function appleMesh() {
    const grp = new THREE.Group();
    const a = new THREE.Mesh(appleGeo, appleMat);
    const stem = new THREE.Mesh(stemGeo, stemMat);
    const leaf = new THREE.Mesh(leafGeo, leafMat); leaf.position.set(0.06, 0.9, 0); leaf.rotation.set(0.5, -0.4, 0.35);
    // 底部的萼片
    for (let k = 0; k < 5; k++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 5), stemMat);
      const ang = k / 5 * Math.PI * 2;
      sp.position.set(Math.cos(ang) * 0.04, -0.66, Math.sin(ang) * 0.04); sp.rotation.set(Math.sin(ang) * 1.2, 0, -Math.cos(ang) * 1.2);
      grp.add(sp);
    }
    grp.add(a, stem, leaf);
    grp.traverse(o => { o.castShadow = true; });
    return grp;
  }
  const mouthApple = appleMesh(); mouthApple.scale.setScalar(0.05); mouthApple.position.set(0, -0.07, 0.2); mouthApple.visible = false;
  head.add(mouthApple);

  // 四条腿
  const legs = [];
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const leg = new THREE.Group();
    const lgG = new THREE.CylinderGeometry(0.03, 0.026, 0.2, 10); lgG.translate(0, -0.1, 0);
    const l = new THREE.Mesh(lgG, dark);
    const paw = sph(0.033, dark, 10, 8); paw.position.set(0, -0.2, 0.012); paw.scale.set(1, 0.6, 1.3);
    leg.add(l, paw); leg.userData.l = l; leg.userData.base = [x * 0.085, z * 0.14]; leg.userData.ph = (x + 1) * 0.5 * Math.PI + (z > 0 ? 0 : Math.PI);
    model.add(leg); legs.push(leg);
  }

  // 大尾巴：一串毛球，尾尖是白色
  const TN = 9, tail = [];
  for (let i = 0; i < TN; i++) {
    const t = i / (TN - 1);
    const m = sph(1, t > 0.78 ? cream : fur, 18, 12);
    m.userData.r = 0.055 + 0.065 * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.08)) + (t > 0.85 ? -0.02 : 0);
    model.add(m); tail.push(m);
  }
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // 给各部位长毛（壳不投影）
  addFur(torso, '#8a3410', '#e57a32', 0.03, 300);
  addFur(chest, '#cfc5b8', '#ffffff', 0.036, 320);
  addFur(skull, '#8a3410', '#e27830', 0.016, 380);
  addFur(muzzle, '#d8d0c4', '#ffffff', 0.007, 420);
  cheeks.forEach(c => addFur(c, '#d8d0c4', '#ffffff', 0.03, 360));
  ears.forEach(e => { addFur(e.userData.e, '#7a2e10', '#d8702c', 0.006, 380); addFur(e.userData.inner, '#d8c8b8', '#ffffff', 0.012, 400); });
  legs.forEach(l => addFur(l.userData.l, '#1a0f0a', '#4a3020', 0.008, 360, 1));
  tail.forEach((m, i) => { const white = i / (TN - 1) > 0.78; addFur(m, white ? '#cfc5b8' : '#9a3f16', white ? '#ffffff' : '#e88036', 0.055, 200, m.userData.r); });

  // 睡觉时冒出的 Z
  const zc = document.createElement('canvas'); zc.width = zc.height = 64;
  const zg = zc.getContext('2d'); zg.fillStyle = '#ffffff'; zg.font = 'italic bold 52px Georgia, serif'; zg.textAlign = 'center'; zg.textBaseline = 'middle'; zg.fillText('z', 32, 34);
  const zTex = new THREE.CanvasTexture(zc); zTex.colorSpace = THREE.SRGBColorSpace;
  const zs = [0, 1, 2].map(i => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: zTex, transparent: true, depthWrite: false, color: C('#dfe8ff') })); sp.userData.ph = i / 3; scene.add(sp); return sp; });

  // 送出的苹果（飞到你面前）
  const gift = appleMesh(); gift.visible = false; scene.add(gift);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,220,150,0.9)'); gr.addColorStop(0.4, 'rgba(255,170,90,0.25)'); gr.addColorStop(1, 'rgba(255,150,80,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.visible = false; scene.add(halo);
  const giftLight = new THREE.PointLight('#fff0dc', 0, 3, 1.6); scene.add(giftLight);   // 苹果面前的补光

  // ---------------- 位置与路线 ----------------
  const HOME = new THREE.Vector3(2.9, 0, 3.55);
  const dir = HOME.clone().normalize();
  const ENTRY = dir.clone().multiplyScalar(1.8), INSIDE = dir.clone().multiplyScalar(0.45);
  const GIVE = new THREE.Vector3(2.1, 0, 4.5);
  const SLEEP_H = -Math.PI / 2 - 0.25;
  const headingTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);

  let state = 'sleep', t0 = 0, heading = SLEEP_H, twitch = -9, gave = false, shake = 0, appleT = -1, appleFrom = new THREE.Vector3(), appleTo = new THREE.Vector3();
  let lastSnd = 0, appear = 0;
  const pos = HOME.clone();
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();

  function wake(now, camera) {
    if (state !== 'sleep') return false;
    state = 'awake'; t0 = now; gave = false;
    sounds.chime('sparkle');
    camRef = camera;
    return true;
  }
  let camRef = null;
  function poke(now) {
    if (state !== 'sleep') return false;
    twitch = now; sounds.bell(2349, 0, 0.05, 0.8);
    return true;
  }

  // 路线：按时间返回位置、朝向、是否在走、站立程度等
  function plan(u) {
    const P = { pos: HOME, head: null, walk: 0, stand: 0, eye: 0, alert: 0, hide: false, dip: 0, apple: false, spin: 0, yawn: 0 };
    if (u < 0.8) { P.eye = ss(0, 0.5, u); P.alert = ss(0.1, 0.8, u); }
    else if (u < 1.4) { P.eye = 1; P.alert = 1; P.stand = ss(0.8, 1.35, u); P.head = headingTo(HOME, ENTRY); }
    else if (u < 2.5) { const k = ss(1.4, 2.5, u); P.pos = tmp.lerpVectors(HOME, ENTRY, k); P.walk = 1; P.stand = 1; P.eye = 1; P.alert = 1; P.head = headingTo(HOME, ENTRY); }
    else if (u < 2.95) { const k = ss(2.5, 2.95, u); P.pos = tmp.lerpVectors(ENTRY, INSIDE, k); P.dip = k; P.walk = 1; P.stand = 1; P.eye = 1; P.alert = 1; P.head = headingTo(HOME, ENTRY); }
    else if (u < 5.0) { P.pos = INSIDE; P.hide = true; P.stand = 1; P.eye = 1; }
    else if (u < 5.6) { const k = ss(5.0, 5.6, u); P.pos = tmp.lerpVectors(INSIDE, ENTRY, k); P.dip = 1 - k; P.walk = 1; P.stand = 1; P.eye = 1; P.alert = 1; P.apple = true; P.head = headingTo(INSIDE, ENTRY); }
    else if (u < 6.6) { const k = ss(5.6, 6.6, u); P.pos = tmp.lerpVectors(ENTRY, GIVE, k); P.walk = 1; P.stand = 1; P.eye = 1; P.alert = 1; P.apple = true; P.head = headingTo(ENTRY, GIVE); }
    else if (u < 8.2) {
      P.pos = GIVE; P.stand = lerp(1, 0.72, ss(6.6, 7.0, u)); P.eye = 1; P.alert = 1; P.apple = u < 7.0; P.head = camRef ? headingTo(GIVE, camRef.position) : 0;
      P.yawn = ss(7.4, 7.8, u) * (1 - ss(8.0, 8.2, u)); P.eye = 1 - P.yawn * 0.8;
    }
    else if (u < 9.3) { const k = ss(8.2, 9.3, u); P.pos = tmp.lerpVectors(GIVE, HOME, k); P.walk = 1; P.stand = 1; P.eye = 0.7; P.alert = 0.6; P.head = headingTo(GIVE, HOME); }
    else if (u < 10.3) { P.stand = 1; P.eye = 0.5; P.alert = 0.4; P.walk = 0.6; P.spin = ss(9.3, 10.3, u); P.head = headingTo(GIVE, HOME); }
    else { const k = ss(10.3, 11.3, u); P.stand = 1 - k; P.eye = 0.5 * (1 - k); P.alert = 0.4 * (1 - k); P.head = SLEEP_H; }
    return P;
  }

  let bedAt = 0, stepAcc = 0, stepSide = 1; const lastPos = HOME.clone();
  function update(now, dt, camera, visible) {
    camRef = camera; furTime.value = now;
    appear += ((visible ? 1 : 0) - appear) * Math.min(1, dt * 3);
    root.visible = appear > 0.01;
    let P;
    if (state === 'awake') {
      const u = now - t0;
      P = plan(u);
      // 在树里翻找：树在抖，雪和松针簌簌落下
      shake = P.hide ? ss(2.95, 3.3, u) * (1 - ss(4.6, 5.0, u)) : 0;
      if (P.hide && now - lastSnd > 0.3) {
        lastSnd = now; sounds.crunch(0.1);
        if (Math.random() < 0.45) sounds.bell([1318.5, 1568, 1760, 2093][Math.random() * 4 | 0], 0, 0.06, 1.2);
        const sp = tree.randomSurfacePoint ? tree.randomSurfacePoint() : new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 3, (Math.random() - 0.5) * 3);
        burst(sp, { n: 14, color: '#e4ecff', speed: 0.6, grav: -2.5, life: 1.2, size: 1.2, up: 0 });
      }
      if (u > 2.6 && u < 2.7 && now - lastSnd > 0.2) { lastSnd = now; sounds.crunch(0.18); burst(tmp2.set(ENTRY.x * 0.6, 0.3, ENTRY.z * 0.6), { n: 30, color: '#e4ecff', speed: 1.2, grav: -3, life: 1, size: 1.4, up: 0.7 }); }
      // 放下苹果，苹果飞到你面前
      if (u >= 7.0 && !gave) {
        gave = true; appleT = now;
        head.updateMatrixWorld(true);
        mouthApple.getWorldPosition(appleFrom);
        const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
        appleTo.copy(camera.position).addScaledVector(fwd, 2.6).add(new THREE.Vector3(0, -0.25, 0));
        gift.visible = halo.visible = true;
        sounds.chime('magic');
        burst(appleFrom.clone(), { n: 40, color: '#ffd9a0', speed: 1.2, grav: -0.4, life: 1.2, size: 1.4 });
        setTimeout(() => onGive && onGive(), 700);
      }
      if (u > 11.3) { state = 'sleep'; heading = SLEEP_H; }
    } else {
      P = { pos: HOME, head: SLEEP_H, walk: 0, stand: 0, eye: 0, alert: 0, hide: false, dip: 0, apple: false, spin: 0, yawn: 0 };
      shake = 0;
    }

    // 姿态
    pos.copy(P.pos);
    if (P.head !== null) heading = angLerp(heading, P.head, Math.min(1, dt * 7));
    const s = P.stand, walk = P.walk;
    const step = now * 13;
    root.position.set(pos.x, groundHeight(pos.x, pos.z) + depthAt(pos.x, pos.z) * 0.6 - 0.02 - P.dip * 0.45 + (walk ? Math.abs(Math.sin(step)) * 0.02 * walk : 0), pos.z);
    root.rotation.y = heading + P.spin * Math.PI * 2;
    model.visible = !P.hide;
    model.scale.setScalar(2.0 * Math.max(0.001, appear) * (1 - P.dip * 0.25));

    // 呼吸：睡着时肚子一起一伏，醒着时轻一些
    const br = Math.sin(now * 1.9), bAmt = lerp(1, 0.3, s);
    const bodyY = lerp(0.12, 0.27, s);
    body.position.set(0, bodyY + br * 0.007 * bAmt, 0);
    body.rotation.set(lerp(0, -0.05, s), 0, lerp(0.12, 0, s));
    torso.scale.set(0.17 * (1 + br * 0.05 * bAmt), 0.15 * (1 + br * 0.075 * bAmt), lerp(0.25, 0.27, s));
    chest.scale.setScalar(0.11 * (1 + br * 0.04 * bAmt));

    // 头：睡着时侧枕在尾巴上，醒来抬头竖耳
    head.position.set(lerp(0.12, 0, s), lerp(0.1, 0.42, s) + P.alert * (1 - s) * 0.09, lerp(0.24, 0.29, s));
    head.rotation.set(lerp(0.25, -0.05, s) - P.alert * (1 - s) * 0.25 - P.yawn * 0.55, lerp(0.95, 0, s) * (1 - P.alert * 0.5), lerp(0.18, 0, s));
    if (P.walk && s > 0.5) head.rotation.x += Math.sin(step * 2) * 0.03;
    head.position.y += br * 0.005 * (1 - s);
    const tw = now - twitch;
    ears.forEach((e, i) => {
      const sgn = i ? 1 : -1;
      e.rotation.z = -sgn * lerp(0.45, 0.25, P.alert) + (tw < 0.5 && i ? Math.sin(tw * 40) * 0.35 * (1 - tw / 0.5) : 0);
      e.rotation.x = lerp(0.35, -0.05, P.alert);
    });
    eyesClosed.forEach(e => { e.visible = P.eye < 0.5; });
    eyesOpen.forEach(e => { e.visible = P.eye >= 0.5; e.scale.set(1, Math.max(0.15, (P.eye - 0.5) * 2), 1); });
    mouthApple.visible = P.apple;

    // 腿
    legs.forEach(l => {
      const [x, z] = l.userData.base;
      l.position.set(x, bodyY - 0.07, z);
      l.scale.set(1, lerp(0.25, 1, s), 1);
      l.rotation.x = walk * Math.sin(step + l.userData.ph) * 0.65 + (s < 0.9 && s > 0.6 && z < 0 ? -0.9 * (1 - s) : 0);
      l.rotation.z = (1 - s) * x * 0.4;
    });

    // 尾巴：睡着时绕到身前，像一条围巾裹住自己；醒着时在身后摇
    const curlR = 0.29;
    for (let i = 0; i < TN; i++) {
      const t = i / (TN - 1);
      const ph = Math.PI - t * (Math.PI - 0.15);
      const cx = Math.sin(ph) * curlR * (1 + t * 0.1), cz = Math.cos(ph) * curlR * 0.95 - 0.02, cy = 0.085 + Math.sin(t * Math.PI) * 0.02;
      const sway = Math.sin(now * (walk ? 9 : 3) - t * 2.2) * (0.04 + 0.08 * t) * s;
      const ox = sway, oy = bodyY + 0.03 + t * 0.2 - t * t * 0.12, oz = -0.24 - t * 0.42;
      const m = tail[i], r = m.userData.r;
      m.position.set(lerp(cx, ox, s), lerp(cy, oy, s), lerp(cz, oz, s));
      m.scale.setScalar(r * (1 + br * 0.03 * (1 - s) * (1 - t)));
    }

    // 睡觉的地方被压出一个雪窝（和雪人一样深），一直保持
    if (state === 'sleep' && appear > 0.5 && now > bedAt) {
      bedAt = now + 2;
      const fx = Math.sin(heading), fz = Math.cos(heading);
      press(HOME.x, HOME.z, 0.62);
      press(HOME.x + fx * 0.32, HOME.z + fz * 0.32, 0.5);
      press(HOME.x - fx * 0.3 + fz * 0.25, HOME.z - fz * 0.3 - fx * 0.25, 0.5);
    }
    // 走路时在雪地上留下一串小脚印
    if (walk > 0 && !P.hide && P.dip < 0.5) {
      stepAcc += Math.hypot(pos.x - lastPos.x, pos.z - lastPos.z);
      while (stepAcc > 0.17) {
        stepAcc -= 0.17; stepSide = -stepSide;
        const hx = Math.cos(heading), hz = -Math.sin(heading);
        press(pos.x + hx * 0.07 * stepSide, pos.z + hz * 0.07 * stepSide, 0.075);
      }
    }
    lastPos.copy(pos);

    // Zzz
    zs.forEach(z => {
      const k = (now * 0.35 + z.userData.ph) % 1;
      const show = state === 'sleep' && appear > 0.5;
      z.visible = show;
      if (!show) return;
      head.getWorldPosition(tmp2);
      z.position.set(tmp2.x + 0.12 + k * 0.25 + Math.sin(k * 6) * 0.05, tmp2.y + 0.18 + k * 0.6, tmp2.z + 0.05);
      z.scale.setScalar(0.1 + k * 0.14);
      z.material.opacity = Math.sin(k * Math.PI) * 0.85;
    });

    // 飞向你的苹果
    if (appleT > 0) {
      const a = now - appleT;
      if (a < 1.3) {
        const k = ss(0, 1.3, a);
        gift.position.lerpVectors(appleFrom, appleTo, k); gift.position.y += Math.sin(k * Math.PI) * 0.8;
        gift.scale.setScalar(lerp(0.065, 0.16, k));
      } else if (a < 4.2) {
        gift.position.copy(appleTo); gift.position.y += Math.sin(a * 2) * 0.04;
        gift.scale.setScalar(0.16);
      } else if (a < 5.2) {
        const k = ss(4.2, 5.2, a);
        gift.position.copy(appleTo); gift.position.y += k * 1.2;
        gift.scale.setScalar(0.16 * (1 - k));
        if (a > 5.0 && halo.visible) { burst(gift.position.clone(), { n: 70, color: '#ffcf8a', speed: 1.8, grav: -0.3, life: 1.6, size: 1.6 }); halo.visible = false; }
      } else { gift.visible = halo.visible = false; appleT = -1; giftLight.intensity = 0; }
      gift.rotation.y = a * 1.6;
      halo.position.copy(gift.position); halo.scale.setScalar(gift.scale.x * 9);
      tmp2.copy(camera.position).sub(gift.position).normalize();
      giftLight.position.copy(gift.position).addScaledVector(tmp2, 0.7).add(new THREE.Vector3(0.35, 0.45, 0));
      giftLight.intensity = gift.visible ? 3.2 * Math.min(1, gift.scale.x / 0.1) : 0;
      halo.material.opacity = 0.75 + Math.sin(a * 5) * 0.15;
    }
  }

  return {
    root, hitTargets: [root], wake, poke, update,
    get shake() { return shake; },
    get asleep() { return state === 'sleep'; },
  };
}
