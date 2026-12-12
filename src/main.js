import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createSky, MOON_DIR } from './sky.js';
import { createTerrain } from './terrain.js';
import { createTree, TREE } from './tree.js';
import { createRoses } from './roses.js';
import { createSnowFun } from './snowman.js';
import { createFox } from './fox.js';
import { createSnowfall, createShockwave, createWarmFalloff, AIR, pushAir } from './effects.js';
import { loadEnv } from './env.js';
import { bell, chime, crunch, toggleMusic, ensureAudio, isPlaying } from './audio.js';
import fontUrl from '../assets/GreatVibes-Regular.ttf';

// 花体字（Great Vibes，SIL OFL 1.1）
const font = new FontFace('Great Vibes', `url(${fontUrl})`);
font.load().then(f => document.fonts.add(f)).catch(() => {});

// ==================================================================
// 渲染器 / 场景
// ==================================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const PR = Math.min(devicePixelRatio, 2);
renderer.setPixelRatio(PR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const FOG_COLOR = new THREE.Color().setRGB(0.018, 0.026, 0.052);
const FOG_D = 0.0016;
scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_D);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 3000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.enablePan = false; controls.minDistance = 5; controls.maxDistance = 48;
controls.maxPolarAngle = Math.PI * 0.49; controls.rotateSpeed = 0.5;
controls.enabled = false;

// 灯光：月光 + 天光（成树后变暗，让圣诞树的暖光成为主角）
const moon = new THREE.DirectionalLight('#c8d3ff', 1.3);
moon.position.set(0.45, 0.78, -0.45).multiplyScalar(60);
moon.castShadow = true;
Object.assign(moon.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 20, far: 120 });
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03;
const hemi = new THREE.HemisphereLight('#5d72aa', '#1a1e2a', 0.9);
scene.add(moon, hemi);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environmentIntensity = 0.08;
loadEnv().then(tex => { scene.environment = pmrem.fromEquirectangular(tex).texture; tex.dispose(); }).catch(() => {});

// ==================================================================
// 场景组成
// ==================================================================
const sky = createSky(scene);
sky.setPR(PR);
const terrain = createTerrain(scene, { aniso: renderer.capabilities.getMaxAnisotropy() });
const tree = createTree(scene);
const roses = createRoses(scene, { fogColor: FOG_COLOR, fogDensity: FOG_D });
roses.setPR(PR);
const snowfall = createSnowfall(scene, PR);
const shock = createShockwave(scene);

// ---------------- 火花 / 雪尘粒子池 ----------------
const SP = 5000;
const spPos = new Float32Array(SP * 3), spCol = new Float32Array(SP * 3), spA = new Float32Array(SP * 2);
const spVel = new Float32Array(SP * 3), spLife = new Float32Array(SP), spMax = new Float32Array(SP), spGrav = new Float32Array(SP);
let spHead = 0;
const spGeo = new THREE.BufferGeometry();
spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
spGeo.setAttribute('aColor', new THREE.BufferAttribute(spCol, 3));
spGeo.setAttribute('aA', new THREE.BufferAttribute(spA, 2));
const sparks = new THREE.Points(spGeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uPR: { value: PR } },
  vertexShader: `uniform float uPR; attribute vec3 aColor; attribute vec2 aA; varying vec3 vC; varying float vA;
    void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = aA.y * uPR * 30.0 / -mv.z; vC = aColor; vA = aA.x; }`,
  fragmentShader: `varying vec3 vC; varying float vA;
    void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC * exp(-d * d * 18.0) * vA, 1.0); }`,
}));
sparks.frustumCulled = false; scene.add(sparks);

function burst(p, { n = 30, color = '#ffd58a', speed = 2.5, grav = -1.2, life = 1.4, size = 2.2, up = 0.5 } = {}) {
  const c = new THREE.Color(color);
  for (let k = 0; k < n; k++) {
    const i = spHead; spHead = (spHead + 1) % SP;
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1), s = speed * (0.3 + Math.random() * 0.7);
    spPos.set([p.x, p.y, p.z], i * 3);
    spVel.set([Math.sin(ph) * Math.cos(th) * s, Math.cos(ph) * s * 0.7 + up * speed, Math.sin(ph) * Math.sin(th) * s], i * 3);
    spCol.set([c.r * 2, c.g * 2, c.b * 2], i * 3);
    spMax[i] = spLife[i] = life * (0.6 + Math.random() * 0.6); spGrav[i] = grav;
    spA[i * 2 + 1] = size * (0.5 + Math.random());
  }
}
function updateSparks(dt) {
  for (let i = 0; i < SP; i++) {
    if (spLife[i] <= 0) { spA[i * 2] = 0; continue; }
    spLife[i] -= dt;
    spVel[i * 3 + 1] += spGrav[i] * dt;
    for (let k = 0; k < 3; k++) { spVel[i * 3 + k] *= 1 - dt * 0.9; spPos[i * 3 + k] += spVel[i * 3 + k] * dt; }
    spA[i * 2] = Math.max(0, spLife[i] / spMax[i]);
  }
  spGeo.attributes.position.needsUpdate = true; spGeo.attributes.aA.needsUpdate = true; spGeo.attributes.aColor.needsUpdate = true;
}

// ---------------- 爱心彩蛋：花田里升起一颗光之心 ----------------
const HN = 2600, hFrom = new Float32Array(HN * 3), hTo = new Float32Array(HN * 3), hR = new Float32Array(HN);
for (let i = 0; i < HN; i++) {
  const t = Math.random() * Math.PI * 2, k = i < HN * 0.45 ? 1 : Math.sqrt(Math.random());
  const x = 16 * Math.pow(Math.sin(t), 3), y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  hTo.set([x * k * 0.15, 7.2 + y * k * 0.15, 5 + (Math.random() - 0.5) * 0.4], i * 3);
  const a = Math.random() * Math.PI * 2, r = 7 + Math.random() * 16;
  hFrom.set([Math.cos(a) * r, 0.45, Math.sin(a) * r], i * 3);
  hR[i] = Math.random();
}
const hGeo = new THREE.BufferGeometry();
hGeo.setAttribute('position', new THREE.BufferAttribute(hTo, 3));
hGeo.setAttribute('aFrom', new THREE.BufferAttribute(hFrom, 3));
hGeo.setAttribute('aR', new THREE.BufferAttribute(hR, 1));
const heartMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uP: { value: 0 }, uTime: { value: 0 }, uPR: { value: PR }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 1, 0) } },
  vertexShader: `uniform float uP, uTime, uPR; uniform vec3 uRight, uUp; attribute vec3 aFrom; attribute float aR; varying float vA;
    void main(){
      float rise = smoothstep(aR * 0.4, aR * 0.4 + 0.6, uP);
      float beat = 1.0 + 0.06 * pow(max(sin(uTime * 5.0), 0.0), 8.0);
      vec2 o = (position.xy - vec2(0.0, 7.2)) * beat;
      vec3 to = vec3(0.0, 7.6, 4.0) + uRight * o.x + uUp * o.y + cross(uRight, uUp) * (position.z - 5.0);
      vec3 p = mix(aFrom, to, rise);
      p.y += sin(rise * 3.14159) * 2.5 * aR;
      float fall = clamp(uP - 1.0, 0.0, 1.0);
      p += vec3(sin(aR * 40.0), 1.5 + aR, cos(aR * 30.0)) * fall * 4.0;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
      gl_PointSize = (1.5 + aR * 2.5) * uPR * 40.0 / -mv.z;
      vA = step(0.001, uP) * (1.0 - fall) * (0.6 + 0.4 * sin(uTime * 3.0 + aR * 50.0));
    }`,
  fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(vec3(1.0, 0.28, 0.42) * exp(-d * d * 16.0) * vA * 1.6, 1.0); }`,
});
const heart = new THREE.Points(hGeo, heartMat);
heart.frustumCulled = false; scene.add(heart);
let heartStart = -99;

// ==================================================================
// 后期：泛光 → 暖光衰减 → 色调映射
// ==================================================================
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.62, 0.6, 0.85);
composer.addPass(bloom);
const falloff = createWarmFalloff();
composer.addPass(falloff);
composer.addPass(new OutputPass());

let fit = 1;
function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h); composer.setSize(w, h);
  fit = Math.max(1, 1.05 / camera.aspect);
  falloff.uniforms.uAspect.value = camera.aspect;
}
addEventListener('resize', resize); resize();

// ==================================================================
// 界面
// ==================================================================
const $ = id => document.getElementById(id);
// 诗句逐词浮现
document.querySelectorAll('[data-split]').forEach(p => {
  let i = 0;
  const html = p.innerHTML.split(/(<br>)/).map(part => part === '<br>' ? part :
    (/[一-鿿]/.test(part) ? [...part] : part.split(/(\s+)/)).map(w => w.trim() === '' ? w : `<span class="w" style="--i:${i++}">${w}</span>`).join('')).join('');
  p.innerHTML = html;
});
const captions = [
  { el: $('cap1'), a: 0.8, b: 6.6 },
  { el: $('cap2'), a: 7.6, b: 13.0 },
  { el: $('cap3'), a: 13.8, b: 19.6 },
];
let toastTimer = null;
function toast(en, zh, small = '', ms = 4000) {
  const el = $('toast');
  el.innerHTML = `${small ? `<small>${small}</small>` : ''}<span class="t script">${en}</span>${zh ? `<span class="zh kai">${zh}</span>` : ''}`;
  el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

const EGGS = {
  gift:    { en: 'A Garden of Roses', zh: '雪原上开满了玫瑰', hint: '' },
  snowman: { en: 'Hello, Snowman!', zh: '你堆了一个雪人', hint: '在雪地上点一点，滚个雪球吧' },
  bauble:  { en: 'Singing Baubles', zh: '会唱歌的彩球', hint: '试试轻点树上的彩球' },
  star:    { en: 'Falling Stars', zh: '一场流星雨', hint: '树顶的星星好像在等你' },
  wish:    { en: 'Make a Wish', zh: '向流星许个愿', hint: '夜空那么大，点一下许个愿吧' },
  lights:  { en: 'A Change of Heart', zh: '灯光换了心情', hint: '双击圣诞树会怎样？' },
  love:    { en: 'Love', zh: '心动的形状', hint: '悄悄在键盘上输入 love' },
  fox:     { en: 'An Apple for You', zh: '小狐狸从树里翻出一个平安果送给你', hint: '树旁的小狐狸睡得正香，双击轻轻叫醒它' },
};
const TOTAL = Object.keys(EGGS).length;
const found = new Set();
function egg(id, extraZh) {
  if (found.has(id)) return;
  found.add(id);
  toast(EGGS[id].en, extraZh || EGGS[id].zh, `彩蛋 ${found.size} / ${TOTAL}`);
  if (found.size === TOTAL) setTimeout(finale, 3000);
}
let hintIdx = 0, hintLock = 0;
function showHint(text, ms = 7000) { $('hint').textContent = text; $('hint').classList.add('show'); hintLock = performance.now() + ms; }
setInterval(() => {
  if (!introDone || performance.now() < hintLock) return;
  const left = Object.keys(EGGS).filter(k => !found.has(k) && EGGS[k].hint && (tree.giftOpened || k === 'snowman' || k === 'fox'));
  if (!left.length) { $('hint').classList.remove('show'); return; }
  $('hint').textContent = EGGS[left[hintIdx++ % left.length]].hint;
  $('hint').classList.add('show');
}, 8000);

const WISHES = ['愿你所求皆如愿，所行皆坦途', '愿新的一年，平安喜乐，万事胜意', '愿你被这个世界温柔以待', '愿有人陪你看每一场雪', '愿你眼里有光，心中有爱', '愿所有的美好都如期而至'];

const fox = createFox(scene, {
  sounds: { bell, chime, crunch }, burst, tree, press: terrain.press, depthAt: terrain.depthAt,
  onGive: () => { if (found.has('fox')) toast('An Apple for You', '平安夜，平平安安', '', 3600); else egg('fox'); },
});

const snowFun = createSnowFun(scene, {
  sounds: { bell, chime, crunch },
  burst,
  onSnowman: () => { egg('snowman'); setTimeout(() => showHint('点一下雪人换一身装扮，按住可以拖着走', 7000), 4500); },
  onHint: t => showHint(t, 6000),
  press: terrain.press,
  depthAt: terrain.depthAt,
});

// ==================================================================
// 时间线
// ==================================================================
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const smooth = (a, b, v) => { const t = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const KEYS = [
  { t: 0,  pos: [0, 2.0, 36], look: [0, 330, -330] },
  { t: 7,  pos: [0, 2.2, 34], look: [-40, 300, -330] },
  { t: 13.5, pos: [0, 3.0, 28], look: [0, 18, -260] },
  { t: 21, pos: [0, 4.6, 19.5], look: [0, 3.1, 0] },
];
const vA = new THREE.Vector3(), vB = new THREE.Vector3(), look = new THREE.Vector3();
function camKey(T) {
  let i = 0; while (i < KEYS.length - 2 && T > KEYS[i + 1].t) i++;
  const k0 = KEYS[i], k1 = KEYS[i + 1];
  const p = ease(THREE.MathUtils.clamp((T - k0.t) / (k1.t - k0.t), 0, 1));
  const z = k => (k === KEYS.length - 1 ? fit : 1);
  vA.fromArray(k0.pos); vA.z *= z(i); vB.fromArray(k1.pos); vB.z *= z(i + 1);
  camera.position.lerpVectors(vA, vB, p);
  vA.fromArray(k0.look); vB.fromArray(k1.look);
  look.lerpVectors(vA, vB, p);
  camera.lookAt(look);
}

let t0 = 0, started = false, last = performance.now();
let meteorsPlanned = false, starRang = false, introDone = false, shockRang = false;
let roseStart = -1, camTween = null;

THREE.DefaultLoadingManager.onLoad = () => { if (!started) begin(); };
setTimeout(() => { if (!started) begin(); }, 4000);
function begin() {
  started = true; t0 = performance.now() / 1000;
  $('loading').classList.add('hide');
}

function planMeteors(now) {
  for (let i = 0; i < 6; i++) skyMeteor(now + 2.5 + i * 1.6 + Math.random(), '#d6e4ff');
  for (let i = 0; i < 46; i++) {
    const az = (Math.random() - 0.5) * 1.9, el = 0.35 + Math.random() * 0.45, d = 380;
    const from = new THREE.Vector3(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, -Math.cos(az) * Math.cos(el) * d - 40);
    const to = new THREE.Vector3(Math.cos(i) * 0.3, TREE.Y0 + TREE.H + 4 + Math.random() * 3, Math.sin(i) * 0.3);   // 先落到树顶上空，汇入金色漩涡
    const ctrl = from.clone().lerp(to, 0.6).add(new THREE.Vector3((Math.random() - 0.5) * 80, 60 + Math.random() * 40, 30));
    sky.meteors.launch({
      from, to, ctrl, start: now + 12.4 + i * 0.1 + Math.random() * 0.4, dur: 2.0 + Math.random() * 0.8,
      color: Math.random() < 0.7 ? '#ffe0a8' : '#fff4e0', trailLen: 0.09,
      onArrive: p => { burst(p, { n: 16, speed: 1.4, grav: -0.4, life: 1.0, size: 1.6 }); if (Math.random() < 0.2) bell(1568 + Math.random() * 800, 0, 0.05, 1.5); },
    });
  }
}
function skyMeteor(start, color = '#d6e4ff', dir) {
  const az = dir ? Math.atan2(dir.x, -dir.z) : (Math.random() - 0.5) * 2.4;
  const el = dir ? Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) : 0.35 + Math.random() * 0.5;
  const d = 520;
  const c = new THREE.Vector3(Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, -Math.cos(az) * Math.cos(el) * d);
  const side = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
  const span = 70 + Math.random() * 60, s = Math.random() < 0.5 ? 1 : -1;
  const from = c.clone().addScaledVector(side, span * s).add(new THREE.Vector3(0, span * 0.55, 0));
  const to = c.clone().addScaledVector(side, -span * s).add(new THREE.Vector3(0, -span * 0.55, 0));
  sky.meteors.launch({ from, to, start, dur: 1.3 + Math.random() * 0.6, color, trailLen: 0.5, width: 2.6, glow: 20 });
}

// 流星雨：从同一个辐射点四散划过夜空，先稀后密再渐渐稀疏，偶尔有金色的火流星
let shower = null;   // 同一时间只下一场流星雨
function meteorShower(now, { dur = 16, count = 110 } = {}) {
  if (shower) return false;
  shower = { start: now, end: now + 1.8 + dur + 3.2 };
  // 辐射点放在画面上方之外，流星从画面上半部分的天空里划过——你正在看的那片天
  const unproj = (x, y) => new THREE.Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
  // 所有流星朝同一个方向划落：沿画面对角线，从高处斜向下（每场随机向左或向右）
  const dirS = Math.random() < 0.5 ? 1 : -1;
  const axis = new THREE.Vector3().crossVectors(unproj(-0.5 * dirS, 0.9), unproj(0.35 * dirS, 0.15)).normalize();
  const R = 520;
  // 每颗流星在出现的那一刻才按当前视角选位置——转头看哪里，哪里就有流星；方向整场保持一致
  const skyY = () => {
    const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
    const y = camera.position.clone().add(f.multiplyScalar(Math.cos(0.23)).add(new THREE.Vector3(0, Math.sin(0.23), 0)).multiplyScalar(500)).project(camera).y;
    return THREE.MathUtils.clamp(y, -0.95, 0.85);
  };
  for (let i = 0; i < count; i++) {
    const f = (Math.random() + Math.random() + Math.random()) / 3;          // 中段最密
    setTimeout(() => oneMeteor(performance.now() / 1000), (1.8 + f * dur) * 1000);   // 等镜头抬起来再开始
  }
  return true;
  function oneMeteor(start) {
    const yMin = skyY();
    const p0 = unproj(Math.random() * 2.3 - 1.15, yMin + Math.random() * (1.12 - yMin));
    if (p0.y < 0.04) { p0.y = 0.04 + Math.random() * 0.05; p0.normalize(); }
    const fire = Math.random() < 0.07;
    const len = fire ? 0.3 + Math.random() * 0.15 : 0.08 + Math.random() * 0.18;
    const p2 = p0.clone().applyAxisAngle(axis, len * (0.92 + Math.random() * 0.16));
    if (p2.y < 0.02) p2.y = 0.02;
    const from = p0.multiplyScalar(R), to = p2.normalize().multiplyScalar(R);
    const pal = fire ? '#ffd98a' : ['#dfe9ff', '#cfe0ff', '#eef4ff', '#ffe6c2', '#d2fff0'][Math.random() * 5 | 0];
    sky.meteors.launch({
      from, to, start, color: pal,
      dur: fire ? 2.0 + Math.random() * 0.6 : 0.6 + Math.random() * 0.9,
      trailLen: fire ? 0.75 : 0.4 + Math.random() * 0.3,
      width: fire ? 4.8 : 1.6 + Math.random() * 1.5,
      glow: fire ? 34 : 10 + Math.random() * 8,
    });
    if (fire) bell(1568 + Math.random() * 600, 0, 0.06, 2.2);
  }
}

function openGift(now) {
  if (tree.giftOpened) return;
  ensureAudio();
  tree.openGift(now);
  burst(tree.giftTop(), { n: 260, speed: 4, grav: -1.5, life: 2.2, size: 2.4, up: 1 });
  chime('magic');
  roseStart = now + 0.8;
  $('gifthint').classList.remove('show');
  if (!isPlaying()) { toggleMusic(); $('music').classList.add('on'); }
  camTween = { from: camera.position.clone(), to: new THREE.Vector3(-4, 4.8, 25 * fit), fromLook: controls.target.clone(), toLook: new THREE.Vector3(0, 5.0, 0), start: now + 0.6, dur: 5 };
  setTimeout(() => egg('gift'), 2200);
}

function finale() {
  const now = performance.now() / 1000;
  toast('Merry Christmas', '你找到了所有彩蛋 · 圣诞快乐', `${TOTAL} / ${TOTAL}`, 6500);
  meteorShower(now, { dur: 18, count: 160 });
  heartStart = now + 1; chime('magic');
}

// ==================================================================
// 交互
// ==================================================================
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
// 按住雪人可以拖动（捕获阶段先拦下，不让镜头跟着转）
renderer.domElement.addEventListener('pointerdown', e => {
  if (!introDone || e.button !== 0) return;
  setRay(e);
  const h = raycaster.intersectObjects(snowFun.hitTargets, true)[0];
  if (h && snowFun.startDrag(h.object, camera.position)) {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    renderer.domElement.setPointerCapture(e.pointerId);
    renderer.domElement.style.cursor = 'grabbing';
    e.stopImmediatePropagation();
  }
}, { capture: true });
renderer.domElement.addEventListener('pointermove', e => {
  if (!snowFun.dragging) {
    if (introDone && !down) {          // 悬停在雪人上时显示"可抓取"
      setRay(e);
      renderer.domElement.style.cursor = raycaster.intersectObjects(snowFun.hitTargets, true).length ? 'grab' : '';
    }
    return;
  }
  setRay(e);
  const g = raycaster.intersectObject(terrain.ground)[0];
  if (g) snowFun.dragTo(g.point, camera.position, roseStart > 0);
});
addEventListener('pointerup', () => {
  if (snowFun.dragging) { snowFun.endDrag(performance.now() / 1000); renderer.domElement.style.cursor = 'grab'; }
});
renderer.domElement.addEventListener('pointerup', e => {
  if (!down) return;
  const click = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 450;
  down = null;
  if (click) { setRay(e); pushAir(raycaster.ray.origin, raycaster.ray.direction, performance.now() / 1000); }   // 点到哪里，空中的雪花和花瓣就被推开
  if (click && introDone) handleClick(e);
});
renderer.domElement.addEventListener('dblclick', e => {
  if (!introDone) return;
  setRay(e);
  const fh = raycaster.intersectObjects([...fox.hitTargets, tree.hitCone], true)[0];
  if (fh && fh.object !== tree.hitCone) {
    if (fox.wake(performance.now() / 1000, camera)) showHint('小狐狸醒啦，它要去树里找点什么…', 5000);
    return;
  }
  if (raycaster.intersectObject(tree.hitCone).length) {
    const m = tree.nextLightMode();
    chime('sparkle');
    toast(['Golden Glow', 'Carnival', 'Ice & Silver', 'Heartbeat'][m], ['暖金', '缤纷', '冰蓝', '心跳'][m] + ' 灯光', '', 1800);
    egg('lights');
  }
});
function setRay(e) {
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}
const isIn = (obj, root) => { for (let o = obj; o; o = o.parent) if (o === root) return true; return false; };
function handleClick(e) {
  setRay(e);
  const now = performance.now() / 1000;
  const hits = raycaster.intersectObjects([tree.special, tree.star, tree.ballsA, tree.ballsB, tree.hitCone, terrain.ground, ...snowFun.hitTargets, ...fox.hitTargets], true);
  const h = hits[0];
  if (h && fox.hitTargets.some(r => isIn(h.object, r))) { if (fox.poke(now)) showHint('嘘… 小狐狸睡得正香，双击轻轻叫醒它', 4000); return; }
  if (h && snowFun.hitTargets.some(r => isIn(h.object, r))) { snowFun.poke(h.object, now); return; }
  if (h && isIn(h.object, tree.special)) { openGift(now); return; }
  if (h && h.object === tree.star) {
    if (!meteorShower(now, { dur: 16, count: 140 })) { showHint('流星雨还在下呢，抬头看完这一场吧 ✦', 2600); return; }
    chime('magic');
    burst(tree.star.getWorldPosition(new THREE.Vector3()), { n: 120, speed: 3, grav: -0.8, life: 1.8 });
    egg('star'); return;
  }
  if (h && (h.object === tree.ballsA || h.object === tree.ballsB)) {
    tree.bumpBall(h.object, h.instanceId);
    const notes = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093];
    bell(notes[Math.min(5, Math.max(0, Math.floor((1 - h.point.y / 9) * 6)))], 0, 0.25, 2.4);
    burst(h.point, { n: 26, speed: 1.4, grav: -0.5, life: 1, size: 1.4, color: '#fff0d0' });
    egg('bauble'); return;
  }
  if (h && h.object === tree.hitCone) return;
  if (h && h.object === terrain.ground) {
    ensureAudio();
    if (!snowFun.click(h.point, camera.position, roseStart > 0, now))
      burst(h.point, { n: 30, speed: 1.4, grav: -3, life: 1, size: 1.6, color: '#9fb4e6', up: 0.9 });
    return;
  }
  const d = raycaster.ray.direction;
  if (d.y > 0.02) {
    skyMeteor(now, '#e8f0ff', d);
    chime('wish');
    const w = WISHES[Math.random() * WISHES.length | 0];
    if (found.has('wish')) toast('Make a Wish', w, '', 3600); else egg('wish', w);
  }
}

let typed = '';
addEventListener('keydown', e => {
  typed = (typed + e.key.toLowerCase()).slice(-8);
  if (introDone && typed.endsWith('love')) { heartStart = performance.now() / 1000; chime('magic'); egg('love'); }
});

$('music').addEventListener('click', () => { $('music').classList.toggle('on', toggleMusic()); });
$('replay').addEventListener('click', () => location.reload());
$('skip').addEventListener('click', () => { t0 = performance.now() / 1000 - 20.4; sky.meteors.clear(); });

// ==================================================================
// 主循环
// ==================================================================
const treeCenter = new THREE.Vector3(0, 3.4, 0), proj = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const nowMs = performance.now(), now = nowMs / 1000;
  const dt = Math.min(0.05, (nowMs - last) / 1000); last = nowMs;
  const T = started ? now - t0 : 0;

  if (started && !meteorsPlanned) { meteorsPlanned = true; planMeteors(now); }

  // 镜头
  if (!introDone) {
    camKey(T);
    if (T > 21) {
      introDone = true;
      controls.target.copy(look); controls.enabled = true;
      tree.setShadows(true);
      $('skip').classList.add('hide');
    }
  } else if (camTween && now > camTween.start) {
    const p = ease(Math.min(1, (now - camTween.start) / camTween.dur));
    controls.enabled = false;
    camera.position.lerpVectors(camTween.from, camTween.to, p);
    controls.target.lerpVectors(camTween.fromLook, camTween.toLook, p);
    camera.lookAt(controls.target);
    if (p >= 1) { camTween = null; controls.enabled = true; }
  }
  if (controls.enabled) {
    controls.update();
    // 流星雨期间，视线缓缓抬向星空，看完再慢慢落回圣诞树
    if (shower) {
      const up = smooth(shower.start, shower.start + 2.2, now) * (1 - smooth(shower.end - 2.6, shower.end, now));
      if (up > 0) camera.rotateX(up * 0.55);
      if (now > shower.end) shower = null;
    }
  }

  // 成树：流星汇成金色漩涡 → 光粒螺旋落下 → 枝条由内向外生长 → 光波扩散
  tree.vortex = Math.max(0, (T - 13.4) / 5.6);
  tree.grow = THREE.MathUtils.clamp((T - 15.0) / 5.4, 0, 1.15);
  tree.uniforms.uReveal.value = T < 14.4 ? -50 : TREE.Y0 - 1 + (TREE.H + 2.2) * smooth(14.4, 20.4, T);
  tree.uniforms.uGlow.value = 1 - smooth(21.0, 23.2, T);
  tree.decor = smooth(20.4, 23.4, T);
  tree.lights = smooth(21.2, 23.8, T);
  tree.starOn = Math.max(0, (T - 22.4) / 0.7);
  if (!shockRang && T > 21.0) { shockRang = true; chime('sparkle'); }
  shock.set(THREE.MathUtils.clamp((T - 21.0) / 2.4, 0, 1));
  if (!starRang && T > 22.4) {
    starRang = true; chime('magic');
    burst(new THREE.Vector3(0, TREE.Y0 + TREE.H + 0.3, 0), { n: 160, speed: 3.2, grav: -0.6, life: 2 });
  }

  // 暖光：成树后月光与天光变暗，亮度以树为中心衰减
  const warm = smooth(20.5, 25, T);
  moon.intensity = THREE.MathUtils.lerp(1.3, 0.6, warm);
  hemi.intensity = THREE.MathUtils.lerp(0.9, 0.38, warm);
  proj.copy(treeCenter).project(camera);
  falloff.uniforms.uCenter.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
  falloff.uniforms.uAmt.value = warm * (proj.z < 1 ? 1 : 0);

  // 文案
  captions.forEach(c => {
    const on = T > c.a && T < c.b;
    c.el.classList.toggle('show', on);
    c.el.classList.toggle('out', T >= c.b);
  });
  $('title').classList.toggle('show', T > 23.6);
  $('gifthint').classList.toggle('show', T > 26.5 && !tree.giftOpened);

  // 下雪
  snowfall.update(now, camera, smooth(6.5, 11, T));

  // 玫瑰花田
  const front = roseStart < 0 ? -1 : 6 + 140 * Math.pow(THREE.MathUtils.clamp((now - roseStart) / 14, 0, 1), 0.8);
  roses.update(now, front, roseStart < 0 ? 0 : smooth(roseStart + 2, roseStart + 6, now));

  // 极光
  sky.aurora.visible = false;
  AIR.uNow.value = now;

  // 爱心
  const hp = now - heartStart;
  heartMat.uniforms.uP.value = hp < 0 ? 0 : hp < 3.5 ? hp / 3.5 : hp < 10 ? 1 : Math.min(2, 1 + (hp - 10) / 3);
  heartMat.uniforms.uTime.value = now;
  heartMat.uniforms.uRight.value.setFromMatrixColumn(camera.matrixWorld, 0);
  heartMat.uniforms.uUp.value.setFromMatrixColumn(camera.matrixWorld, 1);
  heart.visible = hp > 0 && hp < 13.5;
  roses.uniforms.uHeart.value = heart.visible ? 1 : 0;

  sky.update(now, camera);
  terrain.update(now, front);
  tree.update(now, dt);
  snowFun.update(now, dt, camera.position);
  fox.update(now, dt, camera, T > 21.5);
  tree.group.rotation.z = Math.sin(now * 37) * 0.006 * fox.shake;
  tree.group.rotation.x = Math.cos(now * 29) * 0.005 * fox.shake;
  updateSparks(dt);
  composer.render();
}
requestAnimationFrame(frame);
