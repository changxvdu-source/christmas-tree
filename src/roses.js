import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundHeight } from './terrain.js';
import { AIR, AIR_GLSL } from './effects.js';

const rnd = (a, b) => a + Math.random() * (b - a);

// 花田配色：深红、绯红、粉、浅粉、白、香槟、珊瑚、酒红
export const PALETTE = ['#c4081f', '#d6112b', '#a80619', '#e01b34', '#8e0716', '#b80d22', '#cf1530', '#ee6f8a'].map(c => new THREE.Color(c));
export const CLEAR_R = 6.6;          // 圣诞树周围留出的空地半径
const ROW = 0.42;                    // 种植行距

// 花田的色块：一圈圈的花垄 + 按扇区变化的颜色，像真正的花田
function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
export function colorIndexAt(r, a) {
  // 参照真实玫瑰园：几乎全是红色，深浅不一，极少数粉色
  const h = hash(r * 13.1 + a * 71.7);
  return h < 0.015 ? 7 : Math.floor(hash(r * 3.7 + a * 19.3) * 7);
}
const isPath = (x, z) => z > 0 && Math.abs(x) < 0.75;

// ------------------------------------------------------------------
// 程序化 3D 玫瑰：花瓣用明度渐变（颜色由每株实例决定），茎叶为绿色
// ------------------------------------------------------------------
function paint(g, petal, fn) {
  const p = g.attributes.position, uv = g.attributes.uv, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { fn(col, uv.getX(i), uv.getY(i)); c.set([col.r, col.g, col.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aPetal', new THREE.BufferAttribute(new Float32Array(p.count).fill(petal), 1));
  return g;
}

function petal(t, i) {
  const w = 0.42 + 0.75 * t, h = 0.55 + 0.55 * t;
  const g = new THREE.PlaneGeometry(1, 1, 4, 4);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const u = p.getX(k), v = p.getY(k) + 0.5;
    const width = w * (0.55 + 0.45 * Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.85));
    const z = -(u * u) * width * 1.6 + v * v * (0.05 + 0.55 * t) + THREE.MathUtils.smoothstep(v, 0.72, 1.0) * 0.18 * t;
    p.setXYZ(k, u * width, v * h, z);
  }
  g.rotateX(-(0.08 + 0.35 * t));
  g.translate(0, 0, 0.04 + 0.2 * t);
  g.rotateY(i * 2.399963);
  g.computeVertexNormals();
  return paint(g, 1, (c, u, v) => { const l = (0.42 + 0.58 * Math.min(1, 0.2 + v * 0.8)) * (0.7 + 0.3 * t); c.setRGB(l, l, l); });
}

function leaf(a, y, s, tilt = -1.1) {
  const g = new THREE.PlaneGeometry(1, 1, 2, 3);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const u = p.getX(k), v = p.getY(k) + 0.5, w = Math.sin(v * Math.PI) * 0.45;
    p.setXYZ(k, u * w, v, -u * u * 0.4 - v * v * 0.25);
  }
  g.rotateX(tilt); g.scale(s, s, s); g.rotateY(a); g.translate(0, y, 0);
  g.computeVertexNormals();
  const k = 0.8 + Math.random() * 0.4;
  return paint(g, 0, (c, u) => { const mid = 1 - Math.abs(u - 0.5) * 1.2; c.setRGB(0.03 * k, (0.10 + 0.05 * mid) * k, 0.04 * k); });
}

export function roseGeometry() {
  const parts = [];
  for (let i = 0; i < 9; i++) parts.push(petal(i / 8, i));
  for (let i = 0; i < 5; i++) {
    const s = new THREE.PlaneGeometry(0.18, 0.5, 1, 3); s.translate(0, 0.25, 0);
    const p = s.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, p.getY(k) * p.getY(k) * 0.8);
    s.rotateX(-1.6); s.translate(0, 0.05, 0.05); s.rotateY(i * 1.2566);
    s.computeVertexNormals();
    parts.push(paint(s, 0, c => c.setRGB(0.04, 0.14, 0.05)));
  }
  // 高高的花茎，花下是一圈浓密的叶子（远看就是红花点缀在绿叶之上）
  const stem = new THREE.CylinderGeometry(0.035, 0.05, 3.8, 5, 1, true); stem.translate(0, -1.9, 0);
  parts.push(paint(stem, 0, c => c.setRGB(0.04, 0.12, 0.04)));
  for (let i = 0; i < 5; i++) parts.push(leaf(i * 1.257 + 0.3, -0.55 - (i % 2) * 0.25, 0.75 + (i % 3) * 0.12, -1.25));
  parts.push(leaf(0.9, -1.6, 0.8), leaf(3.4, -2.3, 0.85), leaf(5.2, -2.9, 0.75));
  const g = mergeGeometries(parts.map(p => p.toNonIndexed()));
  g.scale(0.21, 0.21, 0.21);
  g.translate(0, 0.8, 0);
  return g;
}

// ------------------------------------------------------------------
// 玫瑰花田：近处 3D 玫瑰，远处粒子花毯
// ------------------------------------------------------------------
export function createRoses(scene, { fogColor, fogDensity }) {
  const uniforms = { uFront: { value: -1 }, uTime: { value: 0 }, uHeart: { value: 0 } };
  const NEAR_R = 23;

  const spots = [];
  for (let r = CLEAR_R; r <= NEAR_R; r += ROW) {
    const n = Math.floor(Math.PI * 2 * r / 0.42), off = Math.random() * 6.28;
    for (let k = 0; k < n; k++) {
      const a = off + k / n * Math.PI * 2 + rnd(-0.03, 0.03), rr = r + rnd(-0.08, 0.08);
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (isPath(x, z)) continue;
      spots.push([x, z, rr, Math.atan2(z, x)]);
    }
  }

  const geo = roseGeometry();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aInfo; attribute float aPetal; uniform float uFront, uTime, uHeart;')
      .replace('#include <color_vertex>', `
        vColor = vec4(1.0);
        vColor.rgb *= color.rgb;
        vColor.rgb *= mix(vec3(1.0), instanceColor.xyz, aPetal);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float grow = clamp((uFront - aInfo.x) / 2.2, 0.0, 1.0);
        grow = grow * grow * (3.0 - 2.0 * grow);
        float bloom = 1.0 + 0.12 * sin(uTime * 2.0 + aInfo.y * 6.28) * uHeart;
        transformed *= grow * bloom;
        transformed.x += sin(uTime * 1.1 + aInfo.y * 6.28 + aInfo.x * 0.35) * 0.05 * max(position.y, 0.0) * max(position.y, 0.0) * 2.0 * grow;
        transformed.z += cos(uTime * 0.9 + aInfo.y * 6.28) * 0.03 * max(position.y, 0.0) * max(position.y, 0.0) * 2.0 * grow;`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const info = new Float32Array(spots.length * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const tint = new THREE.Color();
  spots.forEach(([x, z, r, a], i) => {
    e.set(rnd(-0.15, 0.15), Math.random() * 6.28, rnd(-0.15, 0.15));
    q.setFromEuler(e);
    const k = rnd(0.85, 1.15); s.set(k, k * rnd(0.7, 1.35), k);      // 高低错落
    p.set(x, groundHeight(x, z) - 0.14, z);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    let ci = colorIndexAt(r, a);
    if (Math.random() < 0.06) ci = Math.floor(Math.random() * PALETTE.length);      // 少量混色，更自然
    tint.copy(PALETTE[ci]).multiplyScalar(rnd(0.82, 1.08));
    mesh.setColorAt(i, tint);
    info[i * 2] = r + rnd(-0.6, 0.6); info[i * 2 + 1] = Math.random();
  });
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 2));
  mesh.frustumCulled = false;
  scene.add(mesh);

  // 远处：粒子花毯（延续花垄与配色）
  const FAR = 240000, fpos = [], finfo = [], fcol = [];
  for (let i = 0; i < FAR; i++) {
    const r = NEAR_R - 0.5 + Math.pow(Math.random(), 0.8) * 170, a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (isPath(x, z)) continue;
    fpos.push(x, groundHeight(x, z) + 0.62, z);
    finfo.push(r, Math.random());
    const c = PALETTE[colorIndexAt(r, Math.atan2(z, x))];
    fcol.push(c.r, c.g, c.b);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3));
  fg.setAttribute('aInfo', new THREE.Float32BufferAttribute(finfo, 2));
  fg.setAttribute('aColor', new THREE.Float32BufferAttribute(fcol, 3));
  const fmat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uPR: { value: 1 }, uFogColor: { value: fogColor }, uFogD: { value: fogDensity } },
    vertexShader: /* glsl */`
      uniform float uFront, uTime, uPR, uFogD; attribute vec2 aInfo; attribute vec3 aColor;
      varying float vR, vFog, vK; varying vec3 vC;
      void main(){
        float grow = clamp((uFront - aInfo.x) / 3.0, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = grow * (0.5 + aInfo.y * 0.2) * uPR * 900.0 / -mv.z;
        float d = -mv.z; vFog = 1.0 - exp(-uFogD * uFogD * d * d);
        vR = aInfo.y; vK = grow; vC = aColor;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uFogColor; varying float vR, vFog, vK; varying vec3 vC;
      void main(){
        vec2 p = gl_PointCoord - 0.5; float d = length(p);
        // 叶丛轮廓带点锯齿
        float ang = atan(p.y, p.x);
        float edge = 0.42 + 0.08 * sin(ang * 5.0 + vR * 40.0);
        if (d > edge || vK <= 0.0) discard;
        // 中心是一朵红花（三成的点只有叶子）
        float bloomR = vR < 0.12 ? 0.0 : 0.24 + 0.1 * fract(vR * 7.0);
        vec2 bp = p - vec2(0.03, -0.06) * (vR - 0.5);
        float isBloom = 1.0 - smoothstep(bloomR - 0.03, bloomR, length(bp));
        float shade = 0.65 + 0.35 * (1.0 - d * 2.0) - p.y * 0.35;
        vec3 leafC = vec3(0.010, 0.028, 0.016) * (0.8 + 0.5 * fract(vR * 13.0)) * shade;
        vec3 roseC = vC * (0.26 + 0.12 * vR) * (0.75 + 0.45 * (1.0 - length(bp) / max(bloomR, 0.01)));
        vec3 c = mix(leafC, roseC, isBloom);
        gl_FragColor = vec4(mix(c, uFogColor, vFog), 1.0);
      }`,
  });
  const far = new THREE.Points(fg, fmat);
  far.frustumCulled = false;
  scene.add(far);

  // 飘飞的花瓣（多种颜色）
  const PET = 900, ppos = new Float32Array(PET * 3), pseed = new Float32Array(PET * 4), pcol = new Float32Array(PET * 3);
  for (let i = 0; i < PET; i++) {
    ppos.set([rnd(-30, 30), rnd(0, 12), rnd(-30, 20)], i * 3);
    pseed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    const c = PALETTE[Math.floor(Math.random() * PALETTE.length)]; pcol.set([c.r, c.g, c.b], i * 3);
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
  pg.setAttribute('aSeed', new THREE.BufferAttribute(pseed, 4));
  pg.setAttribute('aColor', new THREE.BufferAttribute(pcol, 3));
  const pmat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...AIR, uTime: uniforms.uTime, uAmt: { value: 0 }, uPR: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float uTime, uPR; attribute vec4 aSeed; attribute vec3 aColor; varying float vRot; varying vec3 vC;
      ${AIR_GLSL}
      void main(){
        vec3 p = position;
        float t = uTime * (0.3 + aSeed.x * 0.4);
        p.x = mod(p.x + t * 2.5 + 30.0, 60.0) - 30.0;
        p.y = mod(p.y - t * 0.6 + sin(t + aSeed.y * 6.0) * 0.6, 12.0) + 0.2;
        p.z += sin(t * 0.7 + aSeed.z * 6.28) * 1.5;
        p = airPush(p);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (5.0 + aSeed.w * 6.0) * uPR * 10.0 / -mv.z;
        vRot = uTime * (1.0 + aSeed.y * 2.0) + aSeed.z * 6.28; vC = aColor;
      }`,
    fragmentShader: /* glsl */`
      uniform float uAmt; varying float vRot; varying vec3 vC;
      void main(){
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vRot), s = sin(vRot); p = mat2(c, -s, s, c) * p;
        float e = length(p * vec2(1.0, 2.0 + sin(vRot) * 0.8));
        if (e > 0.45) discard;
        gl_FragColor = vec4(vC * 0.8 * (1.0 - e), uAmt * smoothstep(0.45, 0.3, e));
      }`,
  });
  const petals = new THREE.Points(pg, pmat);
  petals.frustumCulled = false;
  scene.add(petals);

  return {
    uniforms, near: mesh, far, petals, count: spots.length,
    setPR(pr) { fmat.uniforms.uPR.value = pr; pmat.uniforms.uPR.value = pr; },
    update(t, front, petalAmt) {
      uniforms.uTime.value = t; uniforms.uFront.value = front;
      fmat.uniforms.uFront.value = front; fmat.uniforms.uTime.value = t;
      pmat.uniforms.uAmt.value = petalAmt;
    },
  };
}
