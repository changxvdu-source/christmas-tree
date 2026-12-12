import * as THREE from 'three';
import { NOISE } from './glsl.js';

// 月亮方向（右前上方，开场后在画面右上角可见）
export const MOON_DIR = new THREE.Vector3(0.40, 0.36, -0.84).normalize();

// ------------------------------------------------------------------
// 天空穹顶：渐变 + 银河 + 气辉 + 月亮
// ------------------------------------------------------------------
function createDome() {
  const mat = new THREE.ShaderMaterial({
    depthWrite: false, side: THREE.BackSide,
    uniforms: { uTime: { value: 0 }, uMoonDir: { value: MOON_DIR } },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      varying vec3 vDir; uniform float uTime; uniform vec3 uMoonDir;
      ${NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 zenith = vec3(0.0008, 0.0014, 0.0055), horizon = vec3(0.018, 0.026, 0.052);
        vec3 col = mix(horizon, zenith, pow(smoothstep(-0.02, 0.6, h), 0.45));
        col += vec3(0.006, 0.020, 0.018) * exp(-max(h, 0.0) * 12.0);            // 地平线气辉

        // 银河
        vec3 N = normalize(vec3(0.62, 0.42, 0.66));
        float bd = dot(d, N);
        float band = exp(-bd * bd * 14.0);
        vec3 core = normalize(vec3(-0.55, 0.32, -0.77));
        float coreF = pow(max(dot(d, core), 0.0), 4.0);
        float cl = fbm(d * 5.0), cl2 = fbm(d * 13.0 + 3.0);
        float dust = smoothstep(0.42, 0.72, fbm(d * 8.0 + 7.0)) * exp(-bd * bd * 70.0);
        float mw = band * (0.06 + 1.5 * pow(cl * cl2, 1.5)) * (1.0 - dust * 0.95);
        vec3 mwCol = mix(vec3(0.50, 0.58, 0.85), vec3(1.0, 0.80, 0.60), coreF);
        col += mwCol * mw * (0.13 + 0.55 * coreF) * smoothstep(-0.05, 0.15, h);

        // 密集的暗星（亮星由 Points 绘制）
        vec3 q = d * 900.0; vec3 id = floor(q); float n = hash13(id);
        float star = step(0.976, n) * smoothstep(0.3, 0.0, length(fract(q) - 0.5));
        col += vec3(0.8, 0.85, 1.0) * star * (0.07 + 0.4 * band) * (0.6 + 0.4 * sin(uTime * 2.0 + n * 100.0)) * smoothstep(0.0, 0.1, h);
        vec3 q2 = d * 1900.0; float n2s = hash13(floor(q2) + 17.0);
        float star2 = step(0.97, n2s) * smoothstep(0.3, 0.0, length(fract(q2) - 0.5));
        col += vec3(0.75, 0.82, 1.0) * star2 * (0.035 + 0.22 * band) * smoothstep(0.0, 0.1, h);

        // 月亮
        float md = dot(d, uMoonDir);
        float disc = smoothstep(0.99968, 0.99978, md);
        float maria = 0.78 + 0.22 * fbm(d * 2400.0);
        col = mix(col, vec3(1.0, 0.96, 0.88) * 0.95 * maria, disc);
        col += vec3(0.30, 0.36, 0.52) * pow(max(md, 0.0), 1500.0) * 0.22;
        col += vec3(0.03, 0.04, 0.07) * pow(max(md, 0.0), 40.0);

        col *= mix(0.25, 1.0, smoothstep(-0.12, 0.0, h));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 64, 32), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return mesh;
}

// ------------------------------------------------------------------
// 亮星：清晰的点光源，带色温与闪烁
// ------------------------------------------------------------------
function createStars() {
  const N = 10000, pos = [], col = [], size = [], ph = [];
  const temps = ['#a9bcff', '#cad7ff', '#ffffff', '#fff4e8', '#ffe2b8', '#ffc58a'].map(c => new THREE.Color(c));
  const band = new THREE.Vector3(0.62, 0.42, 0.66).normalize();
  const v = new THREE.Vector3();
  while (pos.length < N * 3) {
    v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
    if (v.lengthSq() > 1 || v.lengthSq() < 0.01) continue;
    v.normalize();
    if (v.y < -0.05) continue;
    const b = Math.exp(-Math.pow(v.dot(band), 2) * 14);
    if (Math.random() > 0.35 + 0.65 * b) continue;                    // 银河附近星更密
    pos.push(v.x * 900, v.y * 900, v.z * 900);
    const m = Math.pow(Math.random(), 7);
    size.push(0.9 + m * 7.0);
    const c = temps[Math.random() * temps.length | 0];
    col.push(c.r, c.g, c.b);
    ph.push(Math.random() * 100);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
  g.setAttribute('aPh', new THREE.Float32BufferAttribute(ph, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: 1 }, uFade: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uTime, uPR; attribute vec3 aColor; attribute float aSize, aPh;
      varying vec3 vC; varying float vS;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.65 + 0.35 * sin(uTime * (1.5 + fract(aPh) * 4.0) + aPh);
        float horizon = smoothstep(-0.02, 0.12, normalize(position).y);
        gl_PointSize = aSize * uPR * (0.85 + 0.3 * tw);
        vC = aColor * tw * horizon; vS = aSize;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vC; varying float vS; uniform float uFade;
      void main(){
        vec2 p = gl_PointCoord - 0.5; float d = length(p);
        float core = exp(-d * d * 60.0);
        float halo = exp(-d * d * 12.0) * 0.25;
        float spike = (exp(-abs(p.x) * 40.0) * exp(-abs(p.y) * 6.0) + exp(-abs(p.y) * 40.0) * exp(-abs(p.x) * 6.0)) * smoothstep(5.0, 8.0, vS) * 0.5;
        gl_FragColor = vec4(vC * (core + halo + spike) * uFade, 1.0);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.renderOrder = -9;
  return pts;
}

// ------------------------------------------------------------------
// 流星：带拖尾，可飞向天空或落到圣诞树上
// ------------------------------------------------------------------
const TRAIL = 64, MAX_M = 170;
function createMeteors() {
  // 拖尾：每颗流星一条面向镜头的带子（像素宽度，头宽尾细）
  const NV = MAX_M * TRAIL * 2;
  const pos = new Float32Array(NV * 3), nxt = new Float32Array(NV * 3), info = new Float32Array(NV * 4), col = new Float32Array(NV * 3);
  const side = new Float32Array(NV);
  for (let i = 0; i < NV; i++) side[i] = i % 2 ? 1 : -1;
  const idx = [];
  for (let m = 0; m < MAX_M; m++) for (let k = 0; k < TRAIL - 1; k++) {
    const v = (m * TRAIL + k) * 2;
    idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aNext', new THREE.BufferAttribute(nxt, 3));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));     // k(0头→1尾), 亮度, 半宽(px), 闪烁种子
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setIndex(idx);
  const uni = { uPR: { value: 1 }, uResY: { value: 900 }, uAspect: { value: 1 }, uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: uni,
    vertexShader: /* glsl */`
      uniform float uPR, uResY, uAspect, uTime; attribute vec3 aNext, aColor; attribute vec4 aInfo; attribute float aSide;
      varying vec3 vC; varying float vI, vS, vK;
      void main(){
        mat4 mvp = projectionMatrix * modelViewMatrix;
        vec4 c0 = mvp * vec4(position, 1.0), c1 = mvp * vec4(aNext, 1.0);
        vec2 d = c1.xy / c1.w - c0.xy / c0.w; d.x *= uAspect;
        float L = length(d); d = L > 1e-7 ? d / L : vec2(1.0, 0.0);
        vec2 n = vec2(-d.y, d.x); n.x /= uAspect;
        float k = aInfo.x;
        float w = max(aInfo.z * pow(1.0 - k, 1.4), 0.6) * uPR;
        c0.xy += n * aSide * w * 2.0 / uResY * c0.w;
        gl_Position = c0;
        vK = k; vS = aSide; vC = aColor;
        vI = aInfo.y * pow(1.0 - k, 1.8) * (0.8 + 0.2 * sin(k * 70.0 - uTime * 40.0 + aInfo.w * 30.0));
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vC; varying float vI, vS, vK;
      void main(){
        float a = exp(-vS * vS * 2.6);
        // 头部白热 → 本色 → 尾部偏青的冷光
        vec3 c = mix(vec3(1.0, 0.98, 0.95), vC, smoothstep(0.0, 0.18, vK));
        c = mix(c, vec3(0.45, 0.75, 0.9) * dot(vC, vec3(0.33)), smoothstep(0.45, 1.0, vK) * 0.6);
        gl_FragColor = vec4(c * a * vI * 1.6, 1.0);
      }`,
  });
  const ribbons = new THREE.Mesh(g, mat);
  ribbons.frustumCulled = false; ribbons.renderOrder = -7;

  // 头部光晕
  const hg = new THREE.BufferGeometry();
  const hpos = new Float32Array(MAX_M * 3), hinf = new Float32Array(MAX_M * 2), hcol = new Float32Array(MAX_M * 3);
  hg.setAttribute('position', new THREE.BufferAttribute(hpos, 3));
  hg.setAttribute('aInfo', new THREE.BufferAttribute(hinf, 2));
  hg.setAttribute('aColor', new THREE.BufferAttribute(hcol, 3));
  const hmat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: uni,
    vertexShader: /* glsl */`
      uniform float uPR, uTime; attribute vec2 aInfo; attribute vec3 aColor; varying vec3 vC; varying float vI;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        float fl = 0.85 + 0.15 * sin(uTime * 37.0 + aInfo.y * 9.0);
        gl_PointSize = aInfo.y * uPR * fl; vC = aColor; vI = aInfo.x * fl; }`,
    fragmentShader: /* glsl */`
      varying vec3 vC; varying float vI;
      void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p);
        float core = exp(-d * d * 90.0), halo = exp(-d * d * 14.0) * 0.35;
        float flare = (exp(-abs(p.x) * 60.0) * exp(-abs(p.y) * 7.0) + exp(-abs(p.y) * 60.0) * exp(-abs(p.x) * 7.0)) * 0.25;
        gl_FragColor = vec4((vec3(1.0) * core + vC * (halo + flare)) * vI, 1.0); }`,
  });
  const heads = new THREE.Points(hg, hmat);
  heads.frustumCulled = false; heads.renderOrder = -6;
  const group = new THREE.Group(); group.add(ribbons, heads);

  const list = [];
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const curvePoint = (m, p, out) => {           // 二次贝塞尔
    const u = 1 - p;
    return out.set(
      u * u * m.p0.x + 2 * u * p * m.p1.x + p * p * m.p2.x,
      u * u * m.p0.y + 2 * u * p * m.p1.y + p * p * m.p2.y,
      u * u * m.p0.z + 2 * u * p * m.p1.z + p * p * m.p2.z);
  };

  function launch({ from, to, ctrl, start, dur, color, trailLen = 0.22, onArrive, width = 2.2, glow = 14 }) {
    const m = { p0: from.clone(), p2: to.clone(), p1: ctrl ? ctrl.clone() : from.clone().lerp(to, 0.5),
      start, dur, color: new THREE.Color(color), trailLen, onArrive, arrived: false, width, glow, seed: Math.random() };
    if (list.length >= MAX_M) {
      // 优先挤掉已经结束的流星，而不是还没出发的
      const now = performance.now() / 1000;
      const j = list.findIndex(o => (now - o.start) / o.dur > 1.4);
      list.splice(j >= 0 ? j : 0, 1);
    }
    list.push(m);
    return m;
  }

  function update(now) {
    uni.uTime.value = now;
    uni.uResY.value = innerHeight * uni.uPR.value;
    uni.uAspect.value = innerWidth / innerHeight;
    for (let i = 0; i < MAX_M; i++) {
      const m = list[i];
      let headOn = 0;
      for (let k = 0; k < TRAIL; k++) {
        const v = (i * TRAIL + k) * 2;
        if (!m || now < m.start) { info[v * 4 + 1] = info[v * 4 + 5] = 0; continue; }
        const raw = (now - m.start) / m.dur;
        const p = Math.pow(Math.min(raw, 1), 1.35);
        const fade = raw > 1 ? Math.max(0, 1 - (raw - 1) * 3) : Math.min(1, raw * 6);
        let pk = p - k / (TRAIL - 1) * m.trailLen * Math.min(1, raw * 2.5 + 0.2);   // 刚出现时拖尾短，逐渐拉长
        if (pk < 0) { pk = 0; }
        curvePoint(m, pk, tmp); curvePoint(m, Math.min(1, pk + 0.003), tmp2);
        if (tmp2.distanceToSquared(tmp) < 1e-8) tmp2.copy(tmp).addScaledVector(tmp.clone().sub(m.p0).normalize(), 0.01);
        const vis = pk <= 0 && k > 0 ? 0 : fade;
        for (let s2 = 0; s2 < 2; s2++) {
          const w = v + s2;
          pos.set([tmp.x, tmp.y, tmp.z], w * 3); nxt.set([tmp2.x, tmp2.y, tmp2.z], w * 3);
          info.set([k / (TRAIL - 1), vis, m.width, m.seed], w * 4);
          col.set([m.color.r, m.color.g, m.color.b], w * 3);
        }
        if (k === 0) { headOn = fade; hpos.set([tmp.x, tmp.y, tmp.z], i * 3); }
      }
      hinf[i * 2] = m ? headOn * (m.arrived ? 0 : 1) : 0; hinf[i * 2 + 1] = m ? m.glow : 0;
      if (m) hcol.set([m.color.r, m.color.g, m.color.b], i * 3);
      if (m && !m.arrived && (now - m.start) / m.dur >= 1) { m.arrived = true; m.onArrive && m.onArrive(m.p2); }
    }
    for (const n of ['position', 'aNext', 'aInfo', 'aColor']) g.attributes[n].needsUpdate = true;
    for (const n of ['position', 'aInfo', 'aColor']) hg.attributes[n].needsUpdate = true;
  }

  return { points: group, launch, update, material: mat, uniforms: uni, clear() { list.length = 0; } };
}

// ------------------------------------------------------------------
// 极光（彩蛋）
// ------------------------------------------------------------------
function createAurora() {
  const geo = new THREE.CylinderGeometry(800, 800, 320, 160, 1, true, Math.PI - 1.3, 2.6);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uAmt: { value: 0 } },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform float uTime, uAmt;
      ${NOISE}
      void main(){
        float x = vUv.x * 6.0;
        float fold = sin(x * 9.0 + sin(x * 2.3 + uTime * 0.25) * 3.0 + uTime * 0.15) * 0.5 + 0.5;
        float base = 0.25 + 0.2 * sin(x * 1.7 + uTime * 0.1);                          // 极光下缘起伏
        float v = vUv.y;
        float vert = smoothstep(base, base + 0.06, v) * exp(-(v - base) * 3.2);
        float rays = pow(vnoise(vec3(x * 40.0, uTime * 0.6, 1.0)), 2.0) * 1.4 + 0.3;
        float n = fbm(vec3(x * 2.0, v * 1.5 - uTime * 0.05, uTime * 0.04));
        float a = vert * (0.35 + 0.65 * fold) * rays * smoothstep(0.25, 0.7, n);
        vec3 c = mix(vec3(0.15, 1.0, 0.55), vec3(0.75, 0.25, 0.95), smoothstep(base + 0.05, base + 0.5, v));
        float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        gl_FragColor = vec4(c * a * uAmt * edge * 0.55, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 190; mesh.renderOrder = -8; mesh.frustumCulled = false;
  return mesh;
}

export function createSky(scene) {
  const dome = createDome(), stars = createStars(), meteors = createMeteors(), aurora = createAurora();
  scene.add(dome, stars, meteors.points, aurora);
  return {
    dome, stars, meteors, aurora,
    setPR(pr) { stars.material.uniforms.uPR.value = pr; meteors.material.uniforms.uPR.value = pr; },
    update(t, camera) {
      dome.position.copy(camera.position);
      stars.position.copy(camera.position);
      stars.rotation.y = t * 0.002;                 // 星空缓慢转动
      dome.material.uniforms.uTime.value = t;
      stars.material.uniforms.uTime.value = t;
      aurora.material.uniforms.uTime.value = t;
      meteors.update(t);
    },
  };
}
