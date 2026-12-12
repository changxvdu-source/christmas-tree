import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import snowDiffUrl from '../assets/snow_02_diff_2k.jpg';
import snowNorUrl from '../assets/snow_02_nor_gl_2k.jpg';
import snowRoughUrl from '../assets/snow_02_rough_2k.jpg';
import rockDiffUrl from '../assets/dark_rock_diff_2k.jpg';
import rockNorUrl from '../assets/dark_rock_nor_gl_1k.jpg';

const loader = new THREE.TextureLoader();
function tex(url, repeat, srgb, aniso) {
  const t = loader.load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const perlin = new ImprovedNoise();
const n2 = (x, z, s = 0) => perlin.noise(x, s, z);
function fbm(x, z, oct = 5) { let v = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { v += a * n2(x * f, z * f, i * 7.1); f *= 2.02; a *= 0.5; } return v; }
function ridged(x, z) {
  let v = 0, a = 0.55, f = 1, w = 1;
  for (let i = 0; i < 7; i++) {
    let s = 1 - Math.abs(n2(x * f, z * f, i * 3.3));
    s = s * s * w; w = Math.min(1, s * 1.6);
    v += s * a; f *= 2.05; a *= 0.5;
  }
  return v;
}
const sstep = THREE.MathUtils.smoothstep;

// 雪地高度：厚实起伏的雪丘、被风堆起的雪包，树下有一圈积雪
export function groundHeight(x, z) {
  const r = Math.hypot(x, z);
  let h = fbm(x * 0.02, z * 0.02, 3) * 1.8 + fbm(x * 0.07, z * 0.07, 2) * 0.3;
  h *= 0.2 + 0.8 * sstep(r, 4, 18);                             // 树附近平缓些，但不是死平
  h += fbm(x * 0.32, z * 0.32, 2) * 0.28 * sstep(r, 2.6, 5.5);  // 近处软软的厚雪包
  h += 0.3 * Math.exp(-r * r / 5) + 0.42 * Math.exp(-r * r / 0.9);   // 树根堆起厚厚的雪，树干陷进去
  h += 0.28 * Math.exp(-Math.pow((r - 6.9) / 1.0, 2));         // 空地边缘被推起的雪堤
  h += sstep(r, 150, 260) * 30;                                 // 远处抬升接入山脚
  return h;
}

// 雪地压痕贴图的范围（以树为中心 ±DEF 米）
const DEF = 24, DN = 768, DRANGE = 0.45;

export function createTerrain(scene, { aniso = 8 } = {}) {
  // ---------------- 厚雪地：网格向中心加密，压痕可以真正凹下去 ----------------
  const SEG = 640, HALF = 300, EXP = 2.2;
  const gGeo = new THREE.PlaneGeometry(2, 2, SEG, SEG);
  gGeo.rotateX(-Math.PI / 2);
  const gp = gGeo.attributes.position, guv = gGeo.attributes.uv;
  const warp = u => Math.sign(u) * HALF * Math.pow(Math.abs(u), EXP);
  for (let i = 0; i < gp.count; i++) {
    const x = warp(gp.getX(i)), z = warp(gp.getZ(i));
    gp.setXYZ(i, x, groundHeight(x, z), z);
    guv.setXY(i, x / (HALF * 2) + 0.5, 0.5 - z / (HALF * 2));
  }
  gGeo.computeVertexNormals();
  gGeo.computeBoundingSphere();

  // 压痕高度图（CPU 写入，GPU 位移 + 法线）
  const defData = new Uint8Array(DN * DN).fill(128);
  const defVal = new Float32Array(DN * DN), defTime = new Float32Array(DN * DN);
  let bI0 = DN, bI1 = -1, bJ0 = DN, bJ1 = -1, nextFade = 0;    // 有压痕的范围，只扫描这一块
  const defTex = new THREE.DataTexture(defData, DN, DN, THREE.RedFormat, THREE.UnsignedByteType);
  defTex.magFilter = defTex.minFilter = THREE.LinearFilter;
  defTex.needsUpdate = true;
  let defDirty = false;

  const snowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#eef3ff'),
    map: tex(snowDiffUrl, 100, true, aniso),
    normalMap: tex(snowNorUrl, 100, false, aniso),
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: tex(snowRoughUrl, 100, false, aniso),
    roughness: 1.0,
  });
  const snowUniforms = { uTime: { value: 0 }, uFront: { value: -1 }, uDef: { value: defTex } };
  snowMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, snowUniforms);
    const DEC = `uniform sampler2D uDef;
      float defH(vec2 xz){ vec2 u = xz / ${(DEF * 2).toFixed(1)} + 0.5;
        if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) return 0.0;
        return (texture2D(uDef, u).r * 255.0 - 128.0) / 127.0 * ${DRANGE.toFixed(3)}; }`;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${DEC}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += defH(transformed.xz);')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; uniform float uTime, uFront;
        ${DEC}
        float hsh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float vn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          float a = hsh(vec3(i, 1.0)), b = hsh(vec3(i + vec2(1, 0), 1.0)), c = hsh(vec3(i + vec2(0, 1), 1.0)), d = hsh(vec3(i + vec2(1, 1), 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`)
      .replace('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        sampledDiffuseColor.rgb = mix(vec3(0.84, 0.87, 0.93), sampledDiffuseColor.rgb, 0.45);
        // 大尺度的明暗变化，打破贴图重复
        float macro = vn2(vWPos.xz * 0.07) * 0.6 + vn2(vWPos.xz * 0.23) * 0.4;
        sampledDiffuseColor.rgb *= 0.9 + 0.14 * macro;
        diffuseColor *= sampledDiffuseColor;
        float rr = length(vWPos.xz);
        // 压痕：被压实的雪透出淡淡的蓝色
        float dh = defH(vWPos.xz);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.58, 0.70, 1.0), clamp(-dh / 0.2, 0.0, 1.0) * 0.85);
        // 玫瑰花田下的雪被枝叶遮住，偏暗偏绿
        float field = clamp((uFront - rr) / 3.0, 0.0, 1.0) * smoothstep(6.3, 7.4, rr) * (1.0 - step(0.0, vWPos.z) * (1.0 - smoothstep(0.7, 1.1, abs(vWPos.x))));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.20, 0.27, 0.22), field * 0.9);
        // 亮度以圣诞树为中心向外衰减，远处不再发白
        diffuseColor.rgb *= mix(1.0, 0.5, smoothstep(10.0, 220.0, rr));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // 第二层大尺度法线，避免贴图一眼重复
          vec3 nB = texture2D(normalMap, vNormalMapUv * 0.17).xyz * 2.0 - 1.0;
          normal = normalize(normal + (viewMatrix * vec4(nB.x, 0.0, -nB.y, 0.0)).xyz * 0.3);
          // 压痕法线
          float e = ${(DEF * 2 / DN).toFixed(4)};
          float gx = (defH(vWPos.xz + vec2(e, 0.0)) - defH(vWPos.xz - vec2(e, 0.0))) / (2.0 * e);
          float gz = (defH(vWPos.xz + vec2(0.0, e)) - defH(vWPos.xz - vec2(0.0, e))) / (2.0 * e);
          normal = normalize(normal + (viewMatrix * vec4(-gx, 0.0, -gz, 0.0)).xyz * 2.6);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // 雪粒闪光：随视角变化的微小亮点
        vec3 cell = floor(vWPos * 55.0);
        float g = hsh(cell);
        float view = sin(dot(normalize(cameraPosition - vWPos), vec3(41.0, 23.0, 17.0)) + g * 300.0 + uTime * 0.4);
        float sp = step(0.9965, g) * smoothstep(0.75, 1.0, view) * (1.0 - field);
        float dist = length(cameraPosition - vWPos);
        totalEmissiveRadiance += vec3(0.85, 0.92, 1.0) * sp * 3.0 * smoothstep(45.0, 4.0, dist);`);
  };
  const ground = new THREE.Mesh(gGeo, snowMat);
  ground.receiveShadow = true;
  scene.add(ground);

  // 雪球滚过：中间压下去，两边挤出一道小雪埂
  function press(x, z, r) {
    const D = Math.min(0.34, 0.12 + r * 0.32), W = r * 0.78, R = W * 1.6;
    const cell = (DEF * 2) / DN;
    const ci = (x + DEF) / cell, cj = (z + DEF) / cell, n = Math.ceil(R / cell), now = performance.now() / 1000;
    bI0 = Math.max(0, Math.min(bI0, Math.floor(ci - n))); bI1 = Math.min(DN - 1, Math.max(bI1, Math.ceil(ci + n)));
    bJ0 = Math.max(0, Math.min(bJ0, Math.floor(cj - n))); bJ1 = Math.min(DN - 1, Math.max(bJ1, Math.ceil(cj + n)));
    for (let j = Math.max(0, Math.floor(cj - n)); j <= Math.min(DN - 1, Math.ceil(cj + n)); j++) {
      for (let i = Math.max(0, Math.floor(ci - n)); i <= Math.min(DN - 1, Math.ceil(ci + n)); i++) {
        const d = Math.hypot(i - ci, j - cj) * cell / W;
        if (d > 1.6) continue;
        const k = j * DN + i;
        let v = defVal[k];
        if (d < 1) v = Math.min(v, -D * (1 - d * d));
        else if (v >= 0) v = Math.max(v, D * 0.32 * Math.sin((d - 1) / 0.6 * Math.PI));
        if (v !== defVal[k] || d < 1) defTime[k] = now;
        defVal[k] = v;
        defData[k] = Math.max(0, Math.min(255, Math.round(128 + v / DRANGE * 127)));
      }
    }
    defDirty = true;
  }
  const depthAt = (x, z) => {
    const cell = (DEF * 2) / DN, i = Math.round((x + DEF) / cell), j = Math.round((z + DEF) / cell);
    return i < 0 || j < 0 || i >= DN || j >= DN ? 0 : defVal[j * DN + i];
  };

  // ---------------- 远处的 3D 雪山（恢复原来的岩石+积雪质感，放得更远） ----------------
  const S = 3000, MSEG = 560;
  const mGeo = new THREE.PlaneGeometry(S, S, MSEG, MSEG);
  mGeo.rotateX(-Math.PI / 2);
  const mp = mGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i), z = mp.getZ(i), r = Math.hypot(x, z);
    const mask = sstep(r, 380, 620);
    const big = 0.55 + 0.45 * fbm(x * 0.0014, z * 0.0014, 3);
    let h = 30 * sstep(r, 220, 300) + mask * (25 + 230 * Math.pow(ridged(x * 0.0032, z * 0.0032), 1.6) * big * (0.6 + 0.4 * mask));
    if (r < 210) h = -8;
    mp.setY(i, h);
  }
  mGeo.computeVertexNormals();
  // 积雪分布：平缓处与高处积雪，陡峭处露出岩石
  const nrm = mGeo.attributes.normal, snowAttr = new Float32Array(mp.count);
  for (let i = 0; i < mp.count; i++) {
    const ny = nrm.getY(i), h = mp.getY(i);
    let s = sstep(ny, 0.35, 0.65) + sstep(h, 90, 220) * 0.55;
    s += fbm(mp.getX(i) * 0.02, mp.getZ(i) * 0.02, 3) * 0.6;
    snowAttr[i] = THREE.MathUtils.clamp(s, 0, 1);
  }
  mGeo.setAttribute('aSnow', new THREE.BufferAttribute(snowAttr, 1));

  const rockMap = tex(rockDiffUrl, 170, true, aniso);
  const rockNor = tex(rockNorUrl, 170, false, aniso);
  const mSnowMap = tex(snowDiffUrl, 1, true, aniso);
  const mountMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e3ebff'), map: rockMap, normalMap: rockNor, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.9,
  });
  mountMat.onBeforeCompile = sh => {
    sh.uniforms.uSnowMap = { value: mSnowMap };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSnow; varying float vSnow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = aSnow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSnow; uniform sampler2D uSnowMap;')
      .replace('#include <map_fragment>', `
        vec4 rockC = texture2D(map, vMapUv);
        vec3 snowC = texture2D(uSnowMap, vMapUv * 1.3).rgb;
        float sn = smoothstep(0.35, 0.65, vSnow + (rockC.r - 0.25) * 0.6);
        diffuseColor.rgb *= mix(rockC.rgb * 1.15, snowC * 1.08, sn);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.95, 0.7, sn);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += snowC * sn * vec3(0.10, 0.12, 0.17);')
      // 空气透视：越远越淡、越蓝，显得遥远
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        float md = length(vViewPosition);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.026, 0.037, 0.072), smoothstep(250.0, 1100.0, md) * 0.72);`);
  };
  const mountains = new THREE.Mesh(mGeo, mountMat);
  scene.add(mountains);

  // ---------------- 碎石：半埋在雪里，顶上落着一层雪 ----------------
  const rocks = createRocks(scene, aniso);

  return {
    ground, mountains, rocks, press, depthAt,
    update(t, front = -1) {
      snowUniforms.uTime.value = t; snowUniforms.uFront.value = front;
      // 痕迹保留一分钟，之后慢慢被新雪抚平
      if (t > nextFade && bI1 >= 0) {
        nextFade = t + 0.25;
        let any = false;
        for (let j = bJ0; j <= bJ1; j++) for (let i = bI0; i <= bI1; i++) {
          const k = j * DN + i, v = defVal[k];
          if (v === 0) continue;
          any = true;
          if (t - defTime[k] < 60) continue;
          const nv = Math.abs(v) < 0.004 ? 0 : v * 0.86;
          defVal[k] = nv; defData[k] = Math.round(128 + nv / DRANGE * 127); defDirty = true;
        }
        if (!any) { bI0 = bJ0 = DN; bI1 = bJ1 = -1; }
      }
      if (defDirty) { defTex.needsUpdate = true; defDirty = false; }
    },
  };
}

function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = perlin.noise(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3) * 0.45 + perlin.noise(v.x * 3.1, v.y * 3.1 + seed, v.z * 3.1) * 0.15;
    v.multiplyScalar(1 + n);
    if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.3;     // 底部压平，像埋在雪里
    p.setXYZ(i, v.x * (1 + seed * 0.08), v.y * 0.8, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function createRocks(scene, aniso) {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8a90a0'), map: tex(rockDiffUrl, 1, true, aniso), normalMap: tex(rockNorUrl, 1, false, aniso),
    normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.85,
  });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying vec3 vRP; varying vec3 vWP;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        mat3 wm = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          wm = wm * mat3(instanceMatrix);
        #endif
        vWN = normalize(wm * objectNormal); vRP = position;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 rw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rw = instanceMatrix * rw;
        #endif
        vWP = (modelMatrix * rw).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWN; varying vec3 vRP; varying vec3 vWP;')
      .replace('#include <map_fragment>', `
        // 按世界坐标三向投影贴图，大石头也不会被拉伸
        vec3 bw = pow(abs(vWN), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 tp = texture2D(map, vWP.zy * 0.35).rgb * bw.x + texture2D(map, vWP.xz * 0.35).rgb * bw.y + texture2D(map, vWP.xy * 0.35).rgb * bw.z;
        diffuseColor.rgb *= tp;
        float cap = smoothstep(0.22, 0.55, vWN.y + (sin(vRP.x * 9.0) * sin(vRP.z * 7.0)) * 0.12);
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.75, vec3(0.88, 0.91, 0.98), cap);
        diffuseColor.rgb *= mix(1.0, 0.5, smoothstep(10.0, 220.0, length(vWP.xz)));   // 和雪地一样，越远越暗`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, cap);');
  };
  const geos = [0, 1, 2].map(s => rockGeometry(s * 3.7));
  const lists = [[], [], []];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const add = (r, s) => {
    const a = Math.random() * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > 0 && Math.abs(x) < 1.6) return;                // 不挡住通往镜头的小路
    lists[Math.floor(Math.random() * 3)].push([x, z, s]);
  };
  for (let i = 0; i < 12; i++) add(rnd(3.8, 6.3), rnd(0.07, 0.16));     // 树旁空地上的小石子
  for (let i = 0; i < 90; i++) add(rnd(7, 60), rnd(0.12, 0.4));       // 花田与雪原里的碎石
  for (let i = 0; i < 70; i++) add(rnd(45, 200), rnd(0.8, 2.8));       // 远处的大石块
  // 更远处的大块碎石：成堆散落在雪原上
  for (let c = 0; c < 60; c++) {
    const a = Math.random() * Math.PI * 2, r = rnd(110, 270);
    if (Math.sin(a) > 0 && Math.abs(Math.cos(a) * r) < 20) continue;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, n = 2 + Math.floor(Math.random() * 4), big = rnd(3, 9);
    for (let k = 0; k < n; k++) {
      const s = big * (k ? rnd(0.25, 0.65) : 1), ox = rnd(-1, 1) * big * 1.3, oz = rnd(-1, 1) * big * 1.3;
      lists[Math.floor(Math.random() * 3)].push([cx + ox, cz + oz, s]);
    }
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  return lists.map((list, k) => {
    const im = new THREE.InstancedMesh(geos[k], mat, list.length);
    list.forEach(([x, z, s], i) => {
      e.set(rnd(-0.2, 0.2), Math.random() * 6.28, rnd(-0.2, 0.2)); q.setFromEuler(e);
      sc.set(s * rnd(0.8, 1.4), s * rnd(0.7, 1.2), s * rnd(0.8, 1.3));
      p.set(x, groundHeight(x, z) - s * 0.45, z);
      m.compose(p, q, sc); im.setMatrixAt(i, m);
    });
    im.castShadow = im.receiveShadow = true;
    scene.add(im);
    return im;
  });
}
