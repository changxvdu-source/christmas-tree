import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TREE = { H: 7.4, R: 3.0, Y0: 0.85 };
const { H, R, Y0 } = TREE;
const rnd = (a, b) => a + Math.random() * (b - a);
const C = c => new THREE.Color(c);

// 树的外轮廓：h ∈ [0,1]
const radiusAt = h => R * Math.pow(1 - h, 1.05);
// 树表面的一个点（考虑枝条下垂）
function surface(h, a, inset = 0.92) {
  const r = radiusAt(h) * inset;
  return new THREE.Vector3(Math.cos(a) * r, Y0 + h * H - 0.18 * (r / R) - 0.05, Math.sin(a) * r);
}

// ------------------------------------------------------------------
// 画布纹理
// ------------------------------------------------------------------
function branchTexture() {
  const w = 512, h = 256, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.lineCap = 'round';
  const needle = (x, y, ang, len, light) => {
    const hue = 135 + Math.random() * 25, sat = 30 + Math.random() * 25, lum = 10 + Math.random() * 14 + light * 14;
    g.strokeStyle = `hsl(${hue},${sat}%,${lum}%)`;
    g.lineWidth = 2.2 + Math.random();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
  };
  const twig = (x0, y0, ang, len, width, depth) => {
    const steps = Math.floor(len / 3);
    let x = x0, y = y0;
    g.strokeStyle = '#3a2a1c'; g.lineWidth = width;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len); g.stroke();
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      x = x0 + Math.cos(ang) * len * t; y = y0 + Math.sin(ang) * len * t;
      const nl = (depth ? 16 : 24) * (1 - t * 0.45) * rnd(0.8, 1.15);
      for (const s of [-1, 1]) needle(x, y, ang + s * rnd(0.9, 1.25), nl, t);
      if (depth === 0 && i % 14 === 7 && t < 0.8) {
        for (const s of [-1, 1]) twig(x, y, ang + s * rnd(0.55, 0.8), len * (1 - t) * rnd(0.35, 0.5), width * 0.5, 1);
      }
    }
    for (let k = 0; k < 7; k++) needle(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len, ang + rnd(-0.8, 0.8), 12, 1);
  };
  twig(6, h / 2, 0, w - 30, 5, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function stripeTexture(c1, c2, n = 8, diag = true) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = c1; g.fillRect(0, 0, 64, 256);
  g.fillStyle = c2;
  for (let i = -2; i < n + 2; i++) {
    const y = i * 256 / n;
    g.beginPath(); g.moveTo(0, y); g.lineTo(64, y + (diag ? 40 : 0)); g.lineTo(64, y + (diag ? 40 : 0) + 256 / n / 2.4); g.lineTo(0, y + 256 / n / 2.4); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function paperTexture(bg, fg, kind) {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, s, s);
  g.fillStyle = fg; g.strokeStyle = fg;
  if (kind === 'dots') for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.beginPath(); g.arc(x * 32 + (y % 2) * 16 + 8, y * 32 + 16, 5, 0, 7); g.fill(); }
  if (kind === 'stripes') { g.lineWidth = 10; for (let i = -8; i < 16; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 256, 256); g.stroke(); } }
  if (kind === 'stars') for (let i = 0; i < 26; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = rnd(5, 11);
    g.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? r * 0.42 : r, a = k * Math.PI / 5 - Math.PI / 2; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill();
  }
  if (kind === 'flakes') { g.lineWidth = 2; for (let i = 0; i < 18; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = rnd(6, 12);
    for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; g.beginPath(); g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke(); }
  } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.2, 'rgba(255,200,120,.6)'); gr.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ------------------------------------------------------------------
// 几何
// ------------------------------------------------------------------
function branchGeometry() {
  const mk = () => {
    const p = new THREE.PlaneGeometry(1, 0.5, 8, 2);
    p.translate(0.5, 0, 0);
    const pos = p.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i); pos.setY(i, pos.getY(i) - 0.16 * x * x); }
    return p;
  };
  const a = mk();                                 // 竖直面
  const b = mk(); b.rotateX(Math.PI / 2);         // 水平面
  const pos = b.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i); pos.setY(i, pos.getY(i) - 0.16 * x * x); }
  const g = mergeGeometries([a, b]);
  // 法线统一朝上偏外，让枝叶像一个体积一样受光
  const n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) { v.set(0.55, 1, 0).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

function starGeometry() {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.2 : 0.48, a = i / 10 * Math.PI * 2 + Math.PI / 2;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.04, bevelSegments: 4 });
  g.center();
  return g;
}

function bowGeometry() {
  const loop = s => { const t = new THREE.TorusGeometry(0.07, 0.026, 10, 24); t.scale(1, 0.62, 0.55); t.rotateZ(s * 0.5); t.translate(s * 0.07, 0.01, 0); return t; };
  const knot = new THREE.SphereGeometry(0.035, 12, 8);
  const tail = s => { const b = new THREE.BoxGeometry(0.035, 0.14, 0.012); b.translate(0, -0.07, 0); b.rotateZ(s * 0.35); b.translate(s * 0.02, -0.01, 0); return b; };
  return mergeGeometries([loop(1), loop(-1), knot, tail(1), tail(-1)].map(g => g.toNonIndexed()));
}

function caneGeometry() {
  const pts = [new THREE.Vector3(0, -0.22, 0), new THREE.Vector3(0, 0.08, 0)];
  for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI; pts.push(new THREE.Vector3(0.065 - Math.cos(a) * 0.065, 0.08 + Math.sin(a) * 0.065, 0)); }
  pts.push(new THREE.Vector3(0.13, 0.02, 0));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.017, 10, false);
}

// ------------------------------------------------------------------
// 创建圣诞树
// ------------------------------------------------------------------
export function createTree(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const uniforms = { uReveal: { value: -1 }, uGlow: { value: 0 }, uTime: { value: 0 } };

  // 让材质支持"显现"：普通部件自下而上、带噪声溶解边缘；枝条则从树干向外生长
  const uGrow = { value: 0 };
  const revealable = (mat, opts = {}) => {
    mat.onBeforeCompile = sh => {
      sh.uniforms.uReveal = uniforms.uReveal; sh.uniforms.uGlow = uniforms.uGlow; sh.uniforms.uGrow = uGrow;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          varying float vWY; varying vec3 vWP; varying float vGG; uniform float uGrow;
          ${opts.grow ? 'attribute float aGrow;' : ''}
          ${opts.snow ? 'attribute float aSnow; varying float vSnowA; varying vec2 vUv2;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vGG = 0.0;
          ${opts.grow ? `
          float gk = clamp((uGrow - aGrow) / 0.16, 0.0, 1.0);
          float ge = 1.0 - pow(1.0 - gk, 3.0);
          transformed *= ge * (1.0 + 0.14 * sin(gk * 3.14159));
          vGG = (1.0 - gk) * step(0.0001, gk);` : ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 wp4 = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp4 = instanceMatrix * wp4;
          #endif
          wp4 = modelMatrix * wp4; vWY = wp4.y; vWP = wp4.xyz;
          ${opts.snow ? 'vSnowA = aSnow; vUv2 = uv;' : ''}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vWY; varying vec3 vWP; varying float vGG; uniform float uReveal, uGlow;
          ${opts.snow ? 'varying float vSnowA; varying vec2 vUv2;' : ''}
          float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float cut = ${opts.grow ? '1.0' : 'uReveal - vWY + (n3(vWP * 4.0) - 0.5) * 0.7'};
          if (cut < 0.0) discard;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.35) * (smoothstep(0.22, 0.0, cut) * 2.2 + vGG * 1.8) * uGlow;`);
      if (opts.snow) {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          float tip = smoothstep(0.45, 1.0, vUv2.x);
          float sn = vSnowA * tip * smoothstep(0.35, 0.6, fract(sin(dot(floor(vUv2 * vec2(40.0, 20.0)), vec2(12.9898, 78.233))) * 43758.5453));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 1.0), sn * 0.85);`);
      }
    };
    return mat;
  };

  // ---------------- 成树时的金色螺旋粒子 ----------------
  const VN = 4200, vAttr = new Float32Array(VN * 4);
  for (let i = 0; i < VN; i++) vAttr.set([Math.pow(Math.random(), 0.8), Math.random() * Math.PI * 2, Math.random(), Math.random()], i * 4);
  const vGeo = new THREE.BufferGeometry();
  vGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(VN * 3), 3));
  vGeo.setAttribute('aV', new THREE.BufferAttribute(vAttr, 4));
  const vortexMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uV: { value: 0 }, uTime: uniforms.uTime, uPR: { value: Math.min(devicePixelRatio, 2) } },
    vertexShader: `
      uniform float uV, uTime, uPR; attribute vec4 aV; varying float vA; varying float vW;
      void main(){
        float h = aV.x, d = aV.z * 0.45 + (1.0 - h) * 0.0;
        float p = clamp((uV - d) / 0.55, 0.0, 1.0);
        float e = 1.0 - pow(1.0 - p, 3.0);
        float rT = ${R.toFixed(2)} * pow(1.0 - h, 1.05) * (0.75 + 0.25 * aV.w);
        float r = mix(5.5 + aV.w * 2.0, rT, e);
        float y = mix(${(Y0 + H + 7).toFixed(2)} + aV.w * 4.0, ${Y0.toFixed(2)} + h * ${H.toFixed(2)}, e);
        float a = aV.y + (1.0 - e) * 9.0 + uTime * (0.25 + 0.3 * aV.w);
        vec3 pos = vec3(cos(a) * r, y, sin(a) * r);
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.6 + 0.4 * sin(uTime * 6.0 + aV.w * 80.0);
        gl_PointSize = (1.5 + aV.w * 2.5) * uPR * 22.0 / -mv.z * tw;
        vA = step(0.0001, p) * (1.0 - smoothstep(0.85, 1.0, p) * 0.85) * (1.0 - smoothstep(1.3, 1.6, uV));
        vW = aV.w;
      }`,
    fragmentShader: `
      varying float vA; varying float vW;
      void main(){ float d = length(gl_PointCoord - 0.5);
        vec3 c = mix(vec3(1.0, 0.72, 0.35), vec3(1.0, 0.95, 0.85), vW);
        gl_FragColor = vec4(c * exp(-d * d * 20.0) * vA * 1.8, 1.0); }`,
  });
  const vortex = new THREE.Points(vGeo, vortexMat);
  vortex.frustumCulled = false;
  group.add(vortex);

  // ---------------- 枝叶 ----------------
  const bTex = branchTexture();
  const branchMat = revealable(new THREE.MeshStandardMaterial({
    map: bTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, color: C('#bcd6bc'),
  }), { snow: true, grow: true });
  const bGeo = branchGeometry();
  const mats = [], growD = [];
  const tmpM = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX');
  const place = (y, yaw, len, pitch, roll) => {
    e.set(roll, -yaw, pitch);
    q.setFromEuler(e);
    tmpM.compose(new THREE.Vector3(0, y, 0), q, new THREE.Vector3(len, len, len));
    mats.push(tmpM.clone());
    growD.push(THREE.MathUtils.clamp((y - Y0) / H, 0, 1) * 0.85 + Math.random() * 0.1);
  };
  for (let y = Y0 + 0.05; y < Y0 + H - 0.3; y += 0.085) {
    const h = (y - Y0) / H, r = radiusAt(h);
    const n = Math.max(4, Math.round(r * 9));
    for (let i = 0; i < n; i++) {
      const yaw = i / n * Math.PI * 2 + y * 2.1 + rnd(-0.25, 0.25);
      place(y, yaw, r * rnd(0.78, 1.1) + 0.22, rnd(-0.32, -0.05) + h * 0.35, rnd(-0.4, 0.4));
      if (i % 2 === 0) place(y + 0.04, yaw + 0.3, (r + 0.2) * rnd(0.45, 0.65), rnd(-0.1, 0.3), rnd(-0.4, 0.4));
    }
  }
  for (let i = 0; i < 9; i++) place(Y0 + H - 0.5 + i * 0.05, i * 2.4, rnd(0.4, 0.6), 1.1 + rnd(0, 0.3), rnd(-0.3, 0.3));
  const branches = new THREE.InstancedMesh(bGeo, branchMat, mats.length);
  const snowA = new Float32Array(mats.length);
  mats.forEach((m, i) => { branches.setMatrixAt(i, m); snowA[i] = Math.random() < 0.7 ? rnd(0.3, 0.9) : 0; });
  bGeo.setAttribute('aSnow', new THREE.InstancedBufferAttribute(snowA, 1));
  bGeo.setAttribute('aGrow', new THREE.InstancedBufferAttribute(new Float32Array(growD), 1));
  branches.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: bTex, alphaTest: 0.42 });
  branches.castShadow = false;
  group.add(branches);

  // ---------------- 树干 ----------------
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.26, H * 0.95, 14),
    revealable(new THREE.MeshStandardMaterial({ color: C('#4a3222'), roughness: 0.95 })));
  trunk.position.y = H * 0.95 / 2;
  group.add(trunk);

  // ---------------- 装饰物（统一做"弹出"动画） ----------------
  const pops = [];     // { mesh, index, base matrix parts, h }
  const addPop = (mesh, i, pos, quat, scale, h) => pops.push({ mesh, i, pos, quat, scale, h, bump: 0 });

  // 金属彩球 + 丝绒彩球
  const ballGeo = new THREE.SphereGeometry(1, 32, 24);
  const capGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.25, 12); capGeo.translate(0, 1.05, 0);
  const ballMat = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.14, envMapIntensity: 9 });
  const velvetMat = new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 6 });
  const metalCols = ['#c9142f', '#d8a64a', '#e2e4ea', '#1d4f99', '#d8a64a', '#8e0f24'].map(C);
  const velvetCols = ['#a50d24', '#0f5c3a', '#f2ede4', '#6b0e1e'].map(C);
  const ballsA = new THREE.InstancedMesh(ballGeo, ballMat, 90);
  const ballsB = new THREE.InstancedMesh(ballGeo, velvetMat, 44);
  const caps = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: C('#d9b36a'), metalness: 1, roughness: 0.3, envMapIntensity: 8 }), 134);
  ballsA.castShadow = ballsB.castShadow = true;
  let ci = 0;
  const ballInfo = [];
  for (const [mesh, count, cols] of [[ballsA, 90, metalCols], [ballsB, 44, velvetCols]]) {
    for (let i = 0; i < count; i++) {
      const h = Math.pow(Math.random(), 1.15) * 0.86 + 0.04;
      const p = surface(h, Math.random() * Math.PI * 2, rnd(0.86, 0.98));
      const s = rnd(0.13, 0.2) * (1.1 - h * 0.4);
      mesh.setColorAt(i, cols[i % cols.length]);
      const qq = new THREE.Quaternion();
      addPop(mesh, i, p, qq, s, h);
      addPop(caps, ci++, p, qq, s, h);
      ballInfo.push({ mesh, i, pos: p });
    }
  }
  group.add(ballsA, ballsB, caps);

  // 拐杖糖
  const caneGeo = caneGeometry();
  const canes = new THREE.InstancedMesh(caneGeo, new THREE.MeshPhysicalMaterial({ map: stripeTexture('#fbf6ef', '#c8102e', 10), roughness: 0.3, clearcoat: 1 }), 20);
  for (let i = 0; i < 20; i++) {
    const h = rnd(0.08, 0.78), a = Math.random() * Math.PI * 2;
    const p = surface(h, a, 0.95);
    const qq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, rnd(-0.2, 0.2)));
    addPop(canes, i, p, qq, rnd(1.1, 1.5), h);
  }
  group.add(canes);

  // 红色丝绒蝴蝶结
  const bows = new THREE.InstancedMesh(bowGeometry(), new THREE.MeshPhysicalMaterial({ color: C('#a30c22'), roughness: 0.65, sheen: 1, sheenColor: C('#ff6b81'), sheenRoughness: 0.4 }), 18);
  for (let i = 0; i < 18; i++) {
    const h = rnd(0.1, 0.8), a = i / 18 * Math.PI * 2 * 2.3;
    const p = surface(h, a, 0.97);
    const qq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, 0));
    addPop(bows, i, p, qq, rnd(1.4, 1.9), h);
  }
  group.add(bows);

  // 金色珠链（螺旋）
  const gpts = [];
  for (let i = 0; i <= 400; i++) {
    const t = i / 400, h = 0.04 + t * 0.86, a = t * Math.PI * 2 * 4.5;
    gpts.push(surface(h, a, 0.99));
  }
  const garlandGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gpts), 1400, 0.022, 6, false);
  const garland = new THREE.Mesh(garlandGeo, revealable(new THREE.MeshStandardMaterial({ color: C('#e3b866'), metalness: 1, roughness: 0.28, envMapIntensity: 8 })));
  group.add(garland);

  // 彩灯
  const LIGHTS = 380;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), LIGHTS);
  const bulbInfo = [];
  for (let i = 0; i < LIGHTS; i++) {
    const strand = i % 3, t = (i / LIGHTS);
    const h = 0.03 + t * 0.9, a = t * Math.PI * 2 * 7 + strand * 2.1 + rnd(-0.15, 0.15);
    const p = surface(h, a, rnd(0.9, 1.0));
    bulbInfo.push({ h, ph: Math.random() * 100, k: Math.random() });
    addPop(bulbs, i, p, new THREE.Quaternion(), 0.032, h);
    bulbs.setColorAt(i, C('#000'));
  }
  group.add(bulbs);

  // 树顶星
  const star = new THREE.Mesh(starGeometry(), new THREE.MeshStandardMaterial({
    color: C('#ffd27a'), emissive: C('#ffb347'), emissiveIntensity: 0, metalness: 0.8, roughness: 0.22, envMapIntensity: 8,
  }));
  star.position.set(0, Y0 + H + 0.32, 0); star.scale.setScalar(0.0001);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  halo.scale.set(2.0, 2.0, 1); star.add(halo);
  group.add(star);
  const starLight = new THREE.PointLight('#ffc070', 0, 14, 2);
  starLight.position.copy(star.position); group.add(starLight);
  const treeLight = new THREE.PointLight('#ffae5e', 0, 36, 1.1);
  treeLight.position.set(0, 1.6, 0.6); group.add(treeLight);

  // ---------------- 礼物 ----------------
  const papers = [
    paperTexture('#8e1023', '#e8c27a', 'stars'), paperTexture('#0f4a35', '#f3ead8', 'dots'),
    paperTexture('#f1ece2', '#b0122b', 'stripes'), paperTexture('#1c3466', '#dfe8ff', 'flakes'),
    paperTexture('#c7a253', '#7a0f1f', 'dots'),
  ];
  const ribbonCols = ['#e8c27a', '#b3122e', '#b3122e', '#e0e6f0', '#7a0f1f'];
  const bowG = bowGeometry();
  const makeBox = (w, hgt, d, k) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: papers[k].clone(), roughness: 0.55 });
    mat.map.repeat.set(w * 2, hgt * 2); mat.map.needsUpdate = true;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, d), mat);
    box.position.y = hgt / 2; box.castShadow = box.receiveShadow = true; g.add(box);
    const rm = new THREE.MeshStandardMaterial({ color: C(ribbonCols[k]), metalness: 0.5, roughness: 0.35, envMapIntensity: 6 });
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, hgt + 0.01, d * 0.14), rm); r1.position.y = hgt / 2;
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, hgt + 0.01, d + 0.01), rm); r2.position.y = hgt / 2;
    const bw = new THREE.Mesh(bowG, rm); bw.scale.setScalar(w * 2.8); bw.position.y = hgt + 0.03; bw.rotation.x = -0.3;
    g.add(r1, r2, bw);
    return g;
  };
  const gifts = new THREE.Group(); group.add(gifts);
  const giftSpots = [[-1.6, 1.3], [1.7, 1.0], [-2.3, -0.4], [2.2, -1.0], [-0.9, -2.0], [0.9, 2.2], [-2.0, 1.9], [0.4, -2.4]];
  giftSpots.forEach(([x, z], i) => {
    const b = makeBox(rnd(0.45, 0.85), rnd(0.35, 0.7), rnd(0.45, 0.8), i % papers.length);
    b.position.set(x, 0.02, z); b.rotation.y = rnd(-0.6, 0.6); b.scale.setScalar(0.0001);
    b.userData.h = 0.02 + i * 0.01;
    gifts.add(b);
  });

  // 特别的礼物：可以打开
  const special = new THREE.Group();
  special.position.set(0.15, 0.02, 3.05);
  special.rotation.y = -0.2;
  const sw = 0.78, sh = 0.62;
  const sMat = new THREE.MeshStandardMaterial({ map: paperTexture('#7d0a1c', '#f0cf86', 'stars'), roughness: 0.5 });
  sMat.map.repeat.set(1.5, 1.2);
  const gold = new THREE.MeshStandardMaterial({ color: C('#f0c770'), metalness: 0.9, roughness: 0.25, emissive: C('#ffb347'), emissiveIntensity: 0, envMapIntensity: 8 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, sw), sMat); body.position.y = sh / 2; body.castShadow = true;
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.01, sh, sw * 0.13), gold); b1.position.y = sh / 2;
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(sw * 0.13, sh, sw + 0.01), gold); b2.position.y = sh / 2;
  const lid = new THREE.Group(); lid.position.y = sh;
  const lidBox = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.06, 0.14, sw + 0.06), sMat); lidBox.position.y = 0.07; lidBox.castShadow = true;
  const l1 = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.07, 0.145, sw * 0.13), gold); l1.position.y = 0.07;
  const l2 = new THREE.Mesh(new THREE.BoxGeometry(sw * 0.13, 0.145, sw + 0.07), gold); l2.position.y = 0.07;
  const lBow = new THREE.Mesh(bowG, gold); lBow.scale.setScalar(2.6); lBow.position.y = 0.2; lBow.rotation.x = -0.25;
  lid.add(lidBox, l1, l2, lBow);
  const innerGlow = new THREE.PointLight('#ffcf80', 0, 6, 2); innerGlow.position.y = sh * 0.8;
  const beam = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
  beam.scale.set(2.5, 2.5, 1); beam.position.y = sh;
  special.add(body, b1, b2, lid, innerGlow, beam);
  special.scale.setScalar(0.0001);
  group.add(special);

  // 用于点击检测的隐形圆锥
  const hitCone = new THREE.Mesh(new THREE.ConeGeometry(R * 0.95, H, 24), new THREE.MeshBasicMaterial({ visible: false }));
  hitCone.position.y = Y0 + H / 2; group.add(hitCone);

  // ---------------- 状态与动画 ----------------
  let decor = 0, lightsOn = 0, starOn = 0, mode = 0, giftOpen = -1;
  const LIGHT_MODES = [
    i => C('#ffc66e'),
    i => C(['#ff2a3d', '#2dff6a', '#3d7bff', '#ffd23d', '#ff4fd8'][i % 5]),
    i => C(i % 4 ? '#bfe3ff' : '#ffffff'),
    i => C(i % 2 ? '#ff3355' : '#ffd27a'),
  ];
  const dummy = new THREE.Object3D(), col = new THREE.Color();

  function update(t, dt) {
    uniforms.uTime.value = t;
    // 装饰弹出
    for (const p of pops) {
      const k = THREE.MathUtils.clamp((decor * 1.25 - p.h) * 5, 0, 1);
      const pop = k <= 0 ? 0 : 1 + Math.sin(k * Math.PI) * 0.35 * (1 - k) + 0;
      p.bump = Math.max(0, p.bump - dt * 1.8);
      const bump = 1 + Math.sin(p.bump * Math.PI * 4) * 0.25 * p.bump;
      dummy.position.copy(p.pos);
      if (p.bump > 0) dummy.position.y += Math.sin(p.bump * Math.PI) * 0.08;
      dummy.quaternion.copy(p.quat);
      dummy.scale.setScalar(Math.max(1e-4, p.scale * k * pop * bump));
      dummy.updateMatrix();
      p.mesh.setMatrixAt(p.i, dummy.matrix);
    }
    for (const m of [ballsA, ballsB, caps, canes, bows, bulbs]) m.instanceMatrix.needsUpdate = true;

    // 彩灯闪烁
    for (let i = 0; i < LIGHTS; i++) {
      const b = bulbInfo[i];
      const on = THREE.MathUtils.clamp((lightsOn * 1.2 - b.h) * 6, 0, 1);
      let tw = 0.55 + 0.45 * Math.sin(t * (1.5 + b.k * 2.5) + b.ph);
      if (mode === 3) tw = 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.sin(t * 4 - b.h * 18), 3);
      col.copy(LIGHT_MODES[mode](i)).multiplyScalar(on * (0.45 + 1.9 * tw));
      bulbs.setColorAt(i, col);
    }
    bulbs.instanceColor.needsUpdate = true;
    treeLight.intensity = lightsOn * 13;
    treeLight.color.copy(LIGHT_MODES[mode](0)).lerp(C('#ffae5e'), mode === 1 ? 0.6 : 0.3);

    // 星星
    const ss = starOn > 0 ? 1 + Math.sin(Math.min(starOn, 1) * Math.PI) * 0.4 * (1 - Math.min(starOn, 1)) : 0;
    star.scale.setScalar(Math.max(1e-4, Math.min(starOn, 1) * ss * (1 + 0.03 * Math.sin(t * 3))));
    star.rotation.y = Math.sin(t * 0.6) * 0.35;
    star.material.emissiveIntensity = Math.min(starOn, 1) * (2.2 + 0.5 * Math.sin(t * 2.1));
    halo.material.opacity = Math.min(starOn, 1) * (0.4 + 0.1 * Math.sin(t * 2.1));
    starLight.intensity = Math.min(starOn, 1) * 6;

    // 礼物
    gifts.children.forEach(g => g.scale.setScalar(Math.max(1e-4, THREE.MathUtils.clamp((decor - 0.05) * 3, 0, 1))));
    const sp = THREE.MathUtils.clamp((decor - 0.25) * 2.5, 0, 1);
    special.scale.setScalar(Math.max(1e-4, sp));
    if (giftOpen < 0) {
      gold.emissiveIntensity = sp * (0.6 + 0.5 * Math.sin(t * 3));
      innerGlow.intensity = 0;
    } else {
      const o = Math.min(1, (t - giftOpen) / 1.4), eo = 1 - Math.pow(1 - o, 3);
      lid.position.set(eo * 0.9, sh + eo * 1.4 - o * o * 0.9, eo * -0.3);
      lid.rotation.set(eo * -0.6, eo * 1.2, eo * 1.9);
      innerGlow.intensity = 8 * Math.min(1, (t - giftOpen) * 2) * (0.8 + 0.2 * Math.sin(t * 5));
      beam.material.opacity = Math.min(1, (t - giftOpen) * 2) * 0.85;
      gold.emissiveIntensity = 0.4;
    }
  }

  return {
    group, branches, trunk, star, special, hitCone, ballsA, ballsB, ballInfo,
    uniforms, update,
    set decor(v) { decor = v; }, get decor() { return decor; },
    set grow(v) { uGrow.value = v; },
    set vortex(v) { vortexMat.uniforms.uV.value = v; vortex.visible = v > 0 && v < 1.6; },
    set lights(v) { lightsOn = v; },
    set starOn(v) { starOn = v; },
    get giftOpened() { return giftOpen >= 0; },
    openGift(t) { if (giftOpen < 0) giftOpen = t; },
    resetGift() { giftOpen = -1; lid.position.set(0, sh, 0); lid.rotation.set(0, 0, 0); beam.material.opacity = 0; },
    nextLightMode() { mode = (mode + 1) % LIGHT_MODES.length; return mode; },
    bumpBall(mesh, i) {
      const p = pops.find(p => p.mesh === mesh && p.i === i);
      if (p) { p.bump = 1; const c = pops.find(c => c.mesh === caps && c.pos === p.pos); if (c) c.bump = 1; }
    },
    giftTop() { return special.localToWorld(new THREE.Vector3(0, sh + 0.2, 0)); },
    randomSurfacePoint() { const h = Math.pow(Math.random(), 0.8) * 0.95; return surface(h, Math.random() * Math.PI * 2, rnd(0.3, 0.95)); },
    setShadows(on) { branches.castShadow = on; trunk.castShadow = on; },
  };
}
