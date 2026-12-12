import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// ------------------------------------------------------------------
// 空气里的雪花/花瓣被点击推开：沿点击射线打开一个旋转的空洞，几秒后慢慢合拢
// ------------------------------------------------------------------
export const AIR = {
  uPO: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
  uPD: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, -1)) },
  uPT: { value: [-99, -99, -99, -99] },
  uNow: { value: 0 },
};
let airIdx = 0;
export function pushAir(origin, dir, now) {
  AIR.uPO.value[airIdx].copy(origin);
  AIR.uPD.value[airIdx].copy(dir).normalize();
  AIR.uPT.value[airIdx] = now;
  airIdx = (airIdx + 1) % 4;
}
export const AIR_GLSL = /* glsl */`
  uniform vec3 uPO[4]; uniform vec3 uPD[4]; uniform float uPT[4]; uniform float uNow;
  vec3 airPush(vec3 p){
    for (int i = 0; i < 4; i++) {
      float a = uNow - uPT[i];
      if (a < 0.0 || a > 6.0) continue;
      vec3 o = uPO[i], d = uPD[i];
      float s = max(dot(p - o, d), 0.0);
      vec3 v = p - (o + d * s); float dist = length(v);
      float R = 0.85 + s * 0.04;                                           // 远处的洞大一些，透视下看起来差不多
      float open = smoothstep(0.0, 0.22, a) * (1.0 - smoothstep(1.0, 5.0, a));   // 一下子推开，慢慢合拢
      float k = (1.0 - smoothstep(0.0, R * 1.6, dist)) * open;
      vec3 dir = dist > 1e-4 ? v / dist : vec3(0.0, 1.0, 0.0);
      p += (dir * R * 1.1 + cross(d, dir) * R * 0.4 * (1.0 - a / 6.0)) * k;   // 推开并带一点旋涡
    }
    return p;
  }`;

// ------------------------------------------------------------------
// 飘雪：围绕镜头循环的雪花，近大远小、随风飘
// ------------------------------------------------------------------
export function createSnowfall(scene, PR) {
  const N = 9000, B = 70, HH = 30;
  const pos = new Float32Array(N * 3), seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    pos.set([Math.random() * B, Math.random() * HH, Math.random() * B], i * 3);
    seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...AIR, uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uPR: { value: PR }, uAmt: { value: 0 } },
    vertexShader: /* glsl */`
      uniform float uTime, uPR; uniform vec3 uCam; attribute vec4 aSeed; varying float vA;
      ${AIR_GLSL}
      void main(){
        vec3 p = position;
        p.y -= uTime * (0.45 + aSeed.x * 0.55);
        p.x += uTime * 0.35 + sin(uTime * 0.7 + aSeed.y * 6.28) * 0.9;
        p.z += cos(uTime * 0.5 + aSeed.z * 6.28) * 0.7;
        vec3 base = uCam - vec3(${B / 2}.0, 10.0, ${B / 2}.0);
        p = mod(p - base, vec3(${B}.0, ${HH}.0, ${B}.0)) + base;
        p = airPush(p);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = min((0.035 + aSeed.w * 0.06) * uPR * 900.0 / d, 36.0 * uPR);
        vA = smoothstep(0.3, 2.0, d) * (1.0 - smoothstep(40.0, 60.0, d)) * (0.55 + aSeed.w * 0.45);
      }`,
    fragmentShader: /* glsl */`
      uniform float uAmt; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(vec3(0.93, 0.96, 1.0), a * vA * uAmt);
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return {
    update(t, camera, amt) {
      mat.uniforms.uTime.value = t; mat.uniforms.uCam.value.copy(camera.position); mat.uniforms.uAmt.value = amt;
      pts.visible = amt > 0.001;
    },
  };
}

// ------------------------------------------------------------------
// 成树瞬间：从树根向外扩散的金色光波
// ------------------------------------------------------------------
export function createShockwave(scene) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uP: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uP;
      void main(){
        float r = length(vUv - 0.5) * 2.0;
        float ring = exp(-pow((r - uP) * 14.0, 2.0)) + exp(-pow((r - uP * 0.75) * 30.0, 2.0)) * 0.4;
        float a = ring * (1.0 - uP) * step(0.001, uP);
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.38) * a * 1.6, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), mat);
  m.rotation.x = -Math.PI / 2; m.position.y = 0.25;
  scene.add(m);
  return { set(p) { mat.uniforms.uP.value = p; m.visible = p > 0 && p < 1; } };
}

// ------------------------------------------------------------------
// 后期：以圣诞树为中心的暖光衰减
// ------------------------------------------------------------------
export function createWarmFalloff() {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1 },
      uAmt: { value: 0 }, uK: { value: 2.2 }, uMin: { value: 0.3 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 uCenter; uniform float uAspect, uAmt, uK, uMin; varying vec2 vUv;
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        vec2 d = vUv - uCenter; d.x *= uAspect; d.y *= 0.85;
        float r2 = dot(d, d);
        float fall = mix(uMin, 1.0, exp(-r2 * uK));
        float warm = exp(-r2 * uK * 2.5);
        vec3 col = c.rgb * mix(1.0, fall, uAmt);
        col += c.rgb * vec3(0.20, 0.10, 0.0) * warm * uAmt;          // 中心更暖
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, vec3(l) * vec3(0.8, 0.88, 1.1), (1.0 - fall) * 0.35 * uAmt);   // 边缘偏冷、略去饱和
        gl_FragColor = vec4(col, c.a);
      }`,
  });
}
