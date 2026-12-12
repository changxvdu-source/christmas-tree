import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundHeight } from './terrain.js';
import snowDiffUrl from '../assets/snow_02_diff_2k.jpg';
import snowNorUrl from '../assets/snow_02_nor_gl_2k.jpg';

const rnd = (a, b) => a + Math.random() * (b - a);
const easeIO = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const elastic = t => t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 8 - 0.75) * (2 * Math.PI / 3)) + 1;
const C = c => new THREE.Color(c);

function stripes(c1, c2, n = 6) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? c2 : c1; g.fillRect(0, i * 64 / n, 64, 64 / n); }
  // 毛线纹理
  g.globalAlpha = 0.15; g.strokeStyle = '#000';
  for (let x = 0; x < 64; x += 4) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 2, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 手工滚出来的雪球：略带凹凸
function lumpySphere() {
  const g = new THREE.IcosahedronGeometry(1, 5), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = Math.sin(v.x * 7.1 + v.y * 3.3) * Math.sin(v.y * 6.7 + v.z * 4.1) * Math.sin(v.z * 5.9 + v.x * 2.7);
    v.multiplyScalar(1 + n * 0.045 + (Math.random() - 0.5) * 0.006);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function createSnowFun(scene, { sounds, burst, onSnowman, onHint, press, depthAt }) {
  const sink = (x, z) => groundHeight(x, z) + depthAt(x, z) * 0.8;   // 压在自己踩出的雪坑里
  const loader = new THREE.TextureLoader();
  const sMap = loader.load(snowDiffUrl); sMap.colorSpace = THREE.SRGBColorSpace; sMap.wrapS = sMap.wrapT = THREE.RepeatWrapping; sMap.repeat.set(2, 1);
  const sNor = loader.load(snowNorUrl); sNor.wrapS = sNor.wrapT = THREE.RepeatWrapping; sNor.repeat.set(2, 1);
  const ballMat = new THREE.MeshPhysicalMaterial({
    color: C('#f6f8ff'), map: sMap, normalMap: sNor, normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.95, sheen: 1, sheenColor: C('#e2ebff'), sheenRoughness: 0.7, emissive: C('#1c2640'),
  });
  const ballGeo = lumpySphere();

  // 雪地上滚过的压痕：直接把雪压下去（见 terrain.press）
  const stamp = (pt, r) => press(pt.x, pt.z, r);

  const rolling = [], snowmen = [];
  let pendingBody = null;
  const hitTargets = [];

  // 花田盛开后，雪球只在树周围的空地里滚
  function clampPoint(p, roseOn) {
    let r = Math.hypot(p.x, p.z); const a = Math.atan2(p.z, p.x);
    r = roseOn ? THREE.MathUtils.clamp(r, 4.0, 5.9) : THREE.MathUtils.clamp(r, 4.0, 18.0);
    return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  }

  function roll(start, end, r0, r1, role, now) {
    const mesh = new THREE.Mesh(ballGeo, ballMat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.scale.setScalar(r0);
    mesh.quaternion.random();
    const dir = end.clone().sub(start), len = dir.length();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(len * rnd(-0.35, 0.35));
    const ctrl = start.clone().lerp(end, 0.5).add(side);
    const b = { mesh, start, end, ctrl, t0: now, dur: 1.6 + len * 0.45, r0, r1, role, last: start.clone(), acc: 0, snd: 0, done: false, pos: start.clone(), r: r0 };
    scene.add(mesh);
    rolling.push(b);
    return b;
  }

  function click(point, camPos, roseOn, now) {
    if (rolling.some(b => !b.done) || snowmen.some(s => !s.ready)) return false;
    if (snowmen.length) { onHint('雪人只有一个哦 ☃ 按住它可以拖到别处'); return false; }   // 只堆一个雪人
    const start = clampPoint(point, roseOn);
    if (!pendingBody || !pendingBody.mesh.parent) {
      const away = new THREE.Vector3(start.x - camPos.x, 0, start.z - camPos.z).normalize();
      away.applyAxisAngle(new THREE.Vector3(0, 1, 0), rnd(-0.9, 0.9));
      let end = clampPoint(start.clone().addScaledVector(away, 2.6), roseOn);
      if (end.distanceTo(start) < 1.4) {            // 空地太窄时，沿着空地绕一段
        const a = Math.atan2(start.z, start.x) + (Math.random() < 0.5 ? 0.55 : -0.55), r = Math.hypot(start.x, start.z);
        end = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      }
      roll(start, end, 0.12, rnd(0.55, 0.62), 'body', now);
    } else {
      const body = pendingBody;
      const dir = new THREE.Vector3(start.x - body.pos.x, 0, start.z - body.pos.z);
      if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
      dir.normalize();
      const target = body.pos.clone().addScaledVector(dir, body.r + 0.62);
      const from = start.distanceTo(target) < 1.2 ? target.clone().addScaledVector(dir, 1.8) : start;
      const b = roll(roseOn ? clampPoint(from, true) : from, target, 0.1, rnd(0.37, 0.42), 'head', now);
      b.body = body;
    }
    sounds.crunch();
    return true;
  }

  // ---------------- 雪人装饰 ----------------
  const coal = new THREE.MeshStandardMaterial({ color: C('#141418'), roughness: 0.35, metalness: 0.1 });
  const carrot = new THREE.MeshStandardMaterial({ color: C('#ff7a1c'), roughness: 0.55 });
  const twig = new THREE.MeshStandardMaterial({ color: C('#5a3b22'), roughness: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: C('#ffffff'), roughness: 0.3, emissive: C('#ffffff'), emissiveIntensity: 0.4 });
  const cheekMat = new THREE.MeshBasicMaterial({ color: C('#ff8fa6'), transparent: true, opacity: 0.55, depthWrite: false });

  const armGeo = (() => {
    const a = new THREE.CylinderGeometry(0.018, 0.03, 0.7, 6); a.translate(0, 0.35, 0);
    const f = new THREE.CylinderGeometry(0.01, 0.017, 0.22, 5); f.translate(0, 0.11, 0); f.rotateZ(-0.7); f.translate(0, 0.46, 0);
    const f2 = new THREE.CylinderGeometry(0.009, 0.014, 0.16, 5); f2.translate(0, 0.08, 0); f2.rotateZ(0.6); f2.translate(0, 0.6, 0);
    return mergeGeometries([a, f, f2]);
  })();

  const onSphere = (center, r, dir) => center.clone().addScaledVector(dir.clone().normalize(), r);

  // ---------------- 可替换的装扮 ----------------
  const knitMat = (map, color, sheen = '#ffffff') => new THREE.MeshPhysicalMaterial({ map: map || null, color: C(color || '#ffffff'), roughness: 0.85, sheen: 1, sheenColor: C(sheen), sheenRoughness: 0.5 });
  const fluff = color => new THREE.MeshPhysicalMaterial({ color: C(color), roughness: 1, sheen: 1, sheenColor: C('#ffffff'), sheenRoughness: 0.3 });
  function plaid() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#2d5e3e'; g.fillRect(0, 0, 64, 64);
    g.globalAlpha = 0.55; g.fillStyle = '#b3122a'; g.fillRect(0, 22, 64, 14); g.fillRect(22, 0, 14, 64);
    g.globalAlpha = 0.7; g.fillStyle = '#f2c14e'; g.fillRect(0, 44, 64, 3); g.fillRect(44, 0, 3, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3);
    return t;
  }
  // 围巾：绕脖一圈 + 两条垂下的尾巴，尾端有流苏
  function scarfOf(mat, br, hr, bc, fringeMat) {
    const g = new THREE.Group(); g.position.y = bc.y + br * 0.8;
    const ringR = Math.min(br, hr) * 0.86;
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(ringR, hr * 0.21, 14, 40), mat); wrap.rotation.x = Math.PI / 2; wrap.scale.set(1, 1, 1.15);
    g.add(wrap);
    const tail = (len, x, rotZ, rotX) => {
      const t = new THREE.Group(); t.position.set(x, -hr * 0.05, ringR * 0.9); t.rotation.set(rotX, 0, rotZ);
      const w = hr * 0.44;
      const bG = new THREE.BoxGeometry(w, len, hr * 0.11, 1, 5, 1); bG.translate(0, -len / 2, 0);
      const pz = bG.attributes.position; for (let i = 0; i < pz.count; i++) pz.setZ(i, pz.getZ(i) + Math.sin(-pz.getY(i) / len * 2.4) * hr * 0.12);
      bG.computeVertexNormals();
      t.add(new THREE.Mesh(bG, mat));
      for (let k = 0; k < 6; k++) {
        const f = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.02, hr * 0.016, hr * 0.24, 5), fringeMat || mat);
        f.position.set(-w / 2 + (k + 0.5) * w / 6, -len - hr * 0.12, Math.sin(2.4) * hr * 0.12);
        t.add(f);
      }
      g.add(t);
    };
    tail(hr * 1.35, ringR * 0.42, 0.16, 0.22);
    tail(hr * 1.05, ringR * 0.05, -0.08, 0.3);
    g.traverse(o => { o.castShadow = true; });
    return g;
  }
  const OUTFITS = [
    // 经典：黑礼帽 + 红色流苏毛线围巾
    (br, hr, bc, hc) => {
      const hat = new THREE.Group(); hat.position.copy(hc).add(new THREE.Vector3(0, hr * 0.72, 0)); hat.rotation.set(-0.1, 0, 0.14);
      const felt = new THREE.MeshStandardMaterial({ color: C('#16161c'), roughness: 0.55 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.95, hr * 0.95, hr * 0.06, 36), felt);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.6, hr * 0.56, hr * 0.95, 36), felt); crown.position.y = hr * 0.5;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(hr * 0.575, hr * 0.575, hr * 0.17, 36), new THREE.MeshStandardMaterial({ color: C('#b3122a'), roughness: 0.4 })); band.position.y = hr * 0.14;
      const holly = new THREE.MeshStandardMaterial({ color: C('#1f6b3a'), roughness: 0.5 });
      for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.13, 10, 6), holly); l.scale.set(1.4, 0.25, 0.6); l.position.set(hr * 0.42 + s * hr * 0.1, hr * 0.2, hr * 0.38); l.rotation.y = s * 0.6; hat.add(l); }
      for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.045, 8, 6), new THREE.MeshStandardMaterial({ color: C('#e0142c'), roughness: 0.3 })); b.position.set(hr * (0.38 + (k - 1) * 0.06), hr * 0.25, hr * 0.47); hat.add(b); }
      hat.add(brim, crown, band); hat.traverse(o => { o.castShadow = true; });
      const red = knitMat(stripes('#c8162b', '#a80f22', 10), '#ffffff', '#ffd0d0');
      return [hat, scarfOf(red, br, hr, bc)];
    },
    // 毛线帽 + 条纹围巾
    (br, hr, bc, hc) => {
      const pal = [['#2c4f9e', '#f4efe6'], ['#1f5f45', '#f4efe6'], ['#e8a33a', '#7a1020']][Math.floor(Math.random() * 3)];
      const knit = knitMat(stripes(pal[0], pal[1], 8), '#ffffff', pal[1]);
      const hat = new THREE.Group(); hat.position.copy(hc); hat.rotation.set(-0.12, 0, 0.16);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(hr * 1.06, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), knit); dome.position.y = hr * 0.05;
      const brim = new THREE.Mesh(new THREE.TorusGeometry(hr * 0.86, hr * 0.17, 12, 36), knitMat(null, pal[0])); brim.rotation.x = Math.PI / 2; brim.position.y = hr * 0.32;
      const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(hr * 0.24, 3), fluff(pal[1])); pom.position.y = hr * 1.12;
      hat.add(dome, brim, pom); hat.traverse(o => { o.castShadow = true; });
      return [hat, scarfOf(knit, br, hr, bc)];
    },
    // 圣诞帽 + 绿色围巾
    (br, hr, bc, hc) => {
      const h = hr * 1.5, cg = new THREE.ConeGeometry(hr * 0.88, h, 28, 10, true); cg.translate(0, h / 2, 0);
      const cp = cg.attributes.position;
      for (let i = 0; i < cp.count; i++) { const t = cp.getY(i) / h; cp.setX(i, cp.getX(i) + t * t * hr * 0.95); cp.setY(i, cp.getY(i) - t * t * t * hr * 0.55); }
      cg.computeVertexNormals();
      const hat = new THREE.Group(); hat.position.copy(hc).add(new THREE.Vector3(0, hr * 0.42, 0)); hat.rotation.set(-0.1, 0, 0.1);
      const cone = new THREE.Mesh(cg, new THREE.MeshPhysicalMaterial({ color: C('#c8102e'), roughness: 0.8, sheen: 1, sheenColor: C('#ff8a8a') })); cone.material.side = THREE.DoubleSide;
      const brim = new THREE.Mesh(new THREE.TorusGeometry(hr * 0.86, hr * 0.17, 12, 36), fluff('#f7f7f4')); brim.rotation.x = Math.PI / 2;
      const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(hr * 0.2, 3), fluff('#f7f7f4')); pom.position.set(hr * 0.95, h - hr * 0.55, 0);
      hat.add(cone, brim, pom); hat.traverse(o => { o.castShadow = true; });
      return [hat, scarfOf(knitMat(stripes('#1f6b3a', '#185a30', 10)), br, hr, bc, knitMat(null, '#f4efe6'))];
    },
    // 毛绒耳罩 + 格子围巾
    (br, hr, bc, hc) => {
      const g = new THREE.Group(); g.position.copy(hc);
      const band = new THREE.Mesh(new THREE.TorusGeometry(hr * 1.02, hr * 0.06, 8, 32, Math.PI), new THREE.MeshStandardMaterial({ color: C('#d9d2e8'), roughness: 0.3, metalness: 0.4 }));
      g.add(band);
      for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(hr * 0.3, 3), fluff('#f4a6c0')); m.position.set(s * hr * 1.0, 0, 0); m.scale.set(0.75, 1, 1); g.add(m); }
      g.rotation.z = 0.06;
      g.traverse(o => { o.castShadow = true; });
      return [g, scarfOf(knitMat(plaid()), br, hr, bc)];
    },
  ];
  function addPart(sm, obj, at, note) {
    obj.userData.target = obj.scale.clone(); obj.scale.setScalar(1e-4);
    sm.root.add(obj); const p = { obj, at, note, played: false }; sm.parts.push(p); return p;
  }
  function wear(sm, idx, at) {
    if (sm.outfit) for (const o of sm.outfit) { sm.root.remove(o); sm.parts = sm.parts.filter(p => p.obj !== o); }
    sm.outfitIdx = idx;
    sm.outfit = OUTFITS[idx](sm.body.r, sm.head.r, sm.bc, sm.hc);
    sm.outfit.forEach((o, k) => addPart(sm, o, at + k * 0.25, k ? 4 : 0));
  }

  function build(body, head, now, camPos) {
    const root = new THREE.Group();
    root.position.set(body.pos.x, groundHeight(body.pos.x, body.pos.z), body.pos.z);
    root.rotation.y = Math.atan2(camPos.x - body.pos.x, camPos.z - body.pos.z);
    root.userData.face = root.rotation.y;
    scene.add(root);
    const br = body.r, hr = head.r;
    const bc = new THREE.Vector3(0, br * 0.9, 0), hc = new THREE.Vector3(0, br * 0.9 + br * 0.78 + hr * 0.82, 0);
    // 把两个雪球放进雪人
    for (const [ball, c] of [[body, bc], [head, hc]]) {
      root.attach(ball.mesh);
      ball.c = c;
    }
    const sm = { root, body, head, bc, hc, parts: [], t0: now, ready: false, wave: 0, jump: 0, ph: Math.random() * 6, armR: null, outfit: null, outfitIdx: 0 };
    const add = (obj, delay, note) => { addPart(sm, obj, now + 1.1 + delay, note); return obj; };

    wear(sm, 0, now + 1.1);                // 第一套：经典礼帽 + 红围巾

    // 眼睛（带高光）
    for (const s of [-1, 1]) {
      const eye = new THREE.Group(); eye.position.copy(onSphere(hc, hr * 0.97, new THREE.Vector3(s * 0.33, 0.22, 0.92)));
      const ball = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.12, 16, 12), coal);
      const hl = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.035, 8, 6), white); hl.position.set(hr * 0.035, hr * 0.045, hr * 0.09);
      eye.add(ball, hl);
      add(eye, 0.35 + (s + 1) * 0.06, 1);
    }
    // 胡萝卜鼻子
    const noseG = new THREE.ConeGeometry(hr * 0.13, hr * 0.7, 16); noseG.rotateX(Math.PI / 2); noseG.translate(0, 0, hr * 0.35);
    const nose = new THREE.Mesh(noseG, carrot); nose.position.copy(onSphere(hc, hr * 0.9, new THREE.Vector3(0, 0.02, 1))); nose.rotation.x = 0.12;
    nose.castShadow = true;
    add(nose, 0.6, 2);
    // 微笑
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 1.15, x = Math.sin(a) * 0.42, y = -0.28 - Math.cos(a) * 0.1 + 0.1;
      const d = new THREE.Vector3(x, y, Math.sqrt(Math.max(0.05, 1 - x * x - y * y)));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(hr * 0.055, 10, 8), coal); dot.position.copy(onSphere(hc, hr * 0.98, d));
      add(dot, 0.8 + i * 0.05, 3);
    }
    // 腮红
    for (const s of [-1, 1]) {
      const d = new THREE.Vector3(s * 0.56, -0.08, 0.82).normalize();
      const ck = new THREE.Mesh(new THREE.CircleGeometry(hr * 0.15, 20), cheekMat);
      ck.position.copy(onSphere(hc, hr * 1.012, d));
      ck.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
      add(ck, 1.1, 3);
    }
    // 树枝手臂
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(armGeo, twig);
      arm.position.set(s * br * 0.88, bc.y + br * 0.28, 0);
      arm.rotation.set(0, 0, -s * 1.05);
      arm.castShadow = true;
      if (s > 0) sm.armR = arm;
      add(arm, 1.55 + (s + 1) * 0.08, 5);
    }
    // 纽扣
    [0.42, 0.12, -0.18].forEach((y, i) => {
      const bt = new THREE.Mesh(new THREE.SphereGeometry(br * 0.075, 12, 10), coal);
      bt.position.copy(onSphere(bc, br * 0.99, new THREE.Vector3(0, y, Math.sqrt(1 - y * y))));
      add(bt, 1.85 + i * 0.1, 6);
    });

    snowmen.push(sm);
    hitTargets.push(root);
    for (let k = 0; k < 6; k++) press(root.position.x + rnd(-0.05, 0.05), root.position.z + rnd(-0.05, 0.05), br * 0.85);
    return sm;
  }

  const NOTES = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093, 2349];
  const tmp = new THREE.Vector3(), axis = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let lastCam = new THREE.Vector3();

  function update(now, dt, camPos) {
    lastCam.copy(camPos);
    for (const b of rolling) {
      if (b.done) continue;
      const s = Math.min(1, (now - b.t0) / b.dur), e = easeIO(s);
      const u = 1 - e;
      tmp.set(
        u * u * b.start.x + 2 * u * e * b.ctrl.x + e * e * b.end.x, 0,
        u * u * b.start.z + 2 * u * e * b.ctrl.z + e * e * b.end.z);
      b.r = b.r0 + (b.r1 - b.r0) * Math.pow(e, 0.8);
      const d = Math.hypot(tmp.x - b.last.x, tmp.z - b.last.z);
      if (d > 1e-5) {
        axis.set(tmp.z - b.last.z, 0, -(tmp.x - b.last.x)).normalize();
        q.setFromAxisAngle(axis, d / b.r);
        b.mesh.quaternion.premultiply(q);
        b.acc += d;
        while (b.acc > 0.04) { b.acc -= 0.04; stamp(tmp, b.r); }
      }
      b.last.copy(tmp);
      b.pos.copy(tmp);
      b.mesh.scale.setScalar(b.r);
      b.mesh.position.set(tmp.x, sink(tmp.x, tmp.z) + b.r * 0.92, tmp.z);
      if (now - b.snd > 0.32 && s < 0.95) { b.snd = now; sounds.crunch(); }
      if (s >= 1) {
        b.done = true;
        if (b.role === 'body') { pendingBody = b; onHint('再点一下雪地，滚一个小雪球当脑袋 ☃'); }
        else { b.lift = now; }
      }
    }
    // 小雪球跳到大雪球上
    for (const b of rolling) {
      if (b.role !== 'head' || !b.done || b.built) continue;
      const body = b.body;
      const k = Math.min(1, (now - b.lift) / 0.9), e = easeIO(k);
      const from = new THREE.Vector3(b.pos.x, groundHeight(b.pos.x, b.pos.z) + b.r * 0.9, b.pos.z);
      const to = new THREE.Vector3(body.pos.x, groundHeight(body.pos.x, body.pos.z) + body.r * 0.9 + body.r * 0.78 + b.r * 0.82, body.pos.z);
      b.mesh.position.lerpVectors(from, to, e);
      b.mesh.position.y += Math.sin(k * Math.PI) * 0.9;
      if (k >= 1) {
        b.built = true;
        burst(b.mesh.position.clone(), { n: 50, color: '#dfe8ff', speed: 1.6, grav: -2.5, life: 1.1, size: 1.6, up: 0.6 });
        sounds.bell(1568, 0, 0.18, 2);
        // 让雪人的脸朝向镜头，把两个球的旋转摆正
        body.mesh.quaternion.identity(); b.mesh.quaternion.identity();
        build(body, b, now, lastCam);
        pendingBody = null;
      }
    }
    // 雪人动画
    for (const sm of snowmen) {
      let allIn = true;
      for (const p of sm.parts) {
        const k = (now - p.at) / 0.6;
        if (k < 1) allIn = false;
        if (k > 0 && !p.played) { p.played = true; sounds.bell(NOTES[p.note], 0, 0.12, 1.4); }
        const s = Math.max(1e-4, elastic(Math.min(Math.max(k, 0), 1)));
        p.obj.scale.copy(p.obj.userData.target).multiplyScalar(s);
      }
      sm.body.mesh.position.copy(sm.bc); sm.head.mesh.position.copy(sm.hc);
      if (allIn && !sm.ready) { sm.ready = true; sm.wave = now; onSnowman(sm); }
      // 摇摆、挥手、跳跃
      // 雪人一直压着身下的雪坑，不让它被抚平
      if (sm.ready && !sm.dragging && now > (sm.keep || 0)) { sm.keep = now + 2; press(sm.root.position.x, sm.root.position.z, sm.body.r * 0.85); }
      // 拖动：跟随目标点滑行，在雪里犁出一道痕
      if (sm.target) {
        const p = sm.root.position, dx = sm.target.x - p.x, dz = sm.target.z - p.z, dist = Math.hypot(dx, dz);
        const step = Math.min(dist, Math.max(dist * Math.min(1, dt * 10), 0));
        if (dist > 1e-4) {
          p.x += dx / dist * step; p.z += dz / dist * step;
          sm.trail = (sm.trail || 0) + step;
          while (sm.trail > 0.05) { sm.trail -= 0.05; press(p.x, p.z, sm.body.r * 0.85); }
          sm.lean += ((dist > 0.02 ? 0.12 : 0) - sm.lean) * Math.min(1, dt * 8);
          sm.leanDir = Math.atan2(dx, dz);
        } else sm.lean += (0 - sm.lean) * Math.min(1, dt * 8);
        sm.root.rotation.y += Math.atan2(Math.sin(sm.face - sm.root.rotation.y), Math.cos(sm.face - sm.root.rotation.y)) * Math.min(1, dt * 6);
      }
      sm.lean = sm.lean || 0;
      sm.root.rotation.x = sm.dragging ? Math.sin(now * 14) * 0.03 : 0;
      sm.root.rotation.z = Math.sin(now * 1.3 + sm.ph) * 0.025 + (sm.dragging ? Math.sin(now * 9) * 0.06 : 0);
      const w = now - sm.wave;
      if (sm.armR && sm.ready) sm.armR.rotation.z = -1.05 + (w < 2 ? Math.sin(w * 11) * 0.45 * (1 - w / 2) : 0);
      const j = now - sm.jump;
      sm.root.position.y = sink(sm.root.position.x, sm.root.position.z) + (sm.dragging ? 0.06 : 0) + (j < 0.9 ? Math.abs(Math.sin(j / 0.9 * Math.PI * 2)) * 0.28 * (1 - j / 0.9) : 0);
    }
  }

  function poke(obj, now) {
    const sm = snowmen.find(s => { for (let o = obj; o; o = o.parent) if (o === s.root) return true; return false; });
    if (!sm || !sm.ready) return false;
    sm.jump = now; sm.wave = now;
    wear(sm, (sm.outfitIdx + 1) % OUTFITS.length, now + 0.15);   // 换一身装扮
    burst(sm.root.position.clone().add(new THREE.Vector3(0, sm.hc.y + 0.3, 0)), { n: 40, color: '#ffe6b0', speed: 1.4, grav: -0.6, life: 1.1, size: 1.5 });
    sounds.chime('sparkle');
    return true;
  }

  // ---------------- 拖动雪人 ----------------
  const owner = obj => snowmen.find(s => { for (let o = obj; o; o = o.parent) if (o === s.root) return true; return false; });
  let dragged = null;
  function startDrag(obj, camPos) {
    const sm = owner(obj);
    if (!sm || !sm.ready) return false;
    dragged = sm; sm.dragging = true; sm.target = sm.root.position.clone(); sm.lean = 0;
    sm.face = Math.atan2(camPos.x - sm.root.position.x, camPos.z - sm.root.position.z);
    sounds.crunch(0.12);
    return true;
  }
  function dragTo(point, camPos, roseOn) {
    if (!dragged) return;
    let r = Math.hypot(point.x, point.z); const a = Math.atan2(point.z, point.x);
    r = roseOn ? THREE.MathUtils.clamp(r, 3.9, 5.9) : THREE.MathUtils.clamp(r, 3.9, 19);   // 不进树里，也不踩进花田
    dragged.target.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    dragged.face = Math.atan2(camPos.x - dragged.target.x, camPos.z - dragged.target.z);
  }
  function endDrag(now) {
    if (!dragged) return;
    const sm = dragged; dragged = null; sm.dragging = false;
    sm.jump = now; sounds.crunch(0.16);
    burst(sm.root.position.clone().setY(sm.root.position.y + 0.1), { n: 30, color: '#dfe8ff', speed: 1.2, grav: -3, life: 0.9, size: 1.4, up: 0.6 });
  }

  return { click, update, poke, hitTargets, startDrag, dragTo, endDrag, get dragging() { return !!dragged; }, get busy() { return rolling.some(b => !b.done); } };
}
