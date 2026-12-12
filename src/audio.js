// 全部用 WebAudio 实时合成，不需要音频文件。
// 音乐为《Jingle Bells》（1857，公有领域）的八音盒编曲。
let ctx = null, master = null, musicGain = null, playing = false, timer = null, songGain = null;

function impulse(sec) {
  const len = ctx.sampleRate * sec, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
  return buf;
}

export function ensureAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.55;
    const verb = ctx.createConvolver(); verb.buffer = impulse(3);
    const wet = ctx.createGain(); wet.gain.value = 0.32;
    master.connect(ctx.destination); master.connect(verb); verb.connect(wet); wet.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.5; musicGain.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// 铃声：多个非整数倍泛音 + 指数衰减
export function bell(freq, when = 0, vol = 0.25, dur = 2.4, out) {
  ensureAudio();
  const t = ctx.currentTime + when;
  const partials = [[1, 1], [2.0, 0.55], [2.76, 0.4], [5.4, 0.22], [8.93, 0.1]];
  for (const [m, a] of partials) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq * m;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol * a, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur / (1 + m * 0.6));
    o.connect(g); g.connect(out || master);
    o.start(t); o.stop(t + dur);
  }
}

// 踩雪 / 滚雪球的"咯吱"声：带通滤波的噪声颗粒
let noiseBuf = null;
export function crunch(vol = 0.18) {
  ensureAudio();
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.08 ? 1 : 0.25);
  }
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = 0.8 + Math.random() * 0.5;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400 + Math.random() * 900; bp.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  src.connect(bp); bp.connect(g); g.connect(master);
  src.start(t); src.stop(t + 0.35);
}

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const freqOf = (n, oct) => 440 * Math.pow(2, (NOTE[n] + (oct - 4) * 12 - 9) / 12);

export function chime(kind = 'sparkle') {
  const scale = ['C', 'D', 'E', 'G', 'A'];
  if (kind === 'sparkle') for (let i = 0; i < 5; i++) bell(freqOf(scale[(i * 2) % 5], 6 + (i > 2 ? 1 : 0)), i * 0.07, 0.12, 1.8);
  if (kind === 'ding') bell(freqOf(scale[Math.random() * 5 | 0], 6), 0, 0.22, 2.2);
  if (kind === 'magic') for (let i = 0; i < 9; i++) bell(freqOf(scale[i % 5], 5 + Math.floor(i / 5)), i * 0.09, 0.14, 2.6);
  if (kind === 'wish') { bell(freqOf('G', 6), 0, 0.15, 3); bell(freqOf('D', 7), 0.18, 0.12, 3); }
}

// 旋律：音名 + 时值（4=四分音符，8=八分，2=二分，1=全音符，"."=附点）
const MELODY = (
  'E4 E4 E2 E4 E4 E2 E4 G4 C4. D8 E1 F4 F4 F4. F8 F4 E4 E4 E8 E8 E4 D4 D4 E4 D2 G2 ' +
  'E4 E4 E2 E4 E4 E2 E4 G4 C4. D8 E1 F4 F4 F4. F8 F4 E4 E4 E8 E8 G4 G4 F4 D4 C1'
).split(' ');
const BASS = ['C', 'C', 'C', 'C', 'F', 'C', 'D', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G', 'C'];

function scheduleLoop() {
  const beat = 0.34;
  let t = 0.05;
  for (const tok of MELODY) {
    const n = tok[0], dotted = tok.endsWith('.');
    const v = parseInt(tok.slice(1), 10);
    let d = 4 / v * beat; if (dotted) d *= 1.5;
    bell(freqOf(n, 6), t, 0.16, 1.6, songGain);
    t += d;
  }
  BASS.forEach((n, i) => { bell(freqOf(n, 4), 0.05 + i * beat * 4, 0.1, 2.6, songGain); bell(freqOf(n, 5), 0.05 + i * beat * 4 + beat * 2, 0.05, 1.6, songGain); });
  timer = setTimeout(() => { if (playing) scheduleLoop(); }, (t + beat * 2) * 1000);
}

export function toggleMusic() {
  ensureAudio();
  playing = !playing;
  clearTimeout(timer);
  // 已经排进音频时间线的音符也要一起停掉：每次播放用独立的音量节点，关闭时淡出并断开
  if (songGain) {
    const g = songGain, t = ctx.currentTime;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.25);
    setTimeout(() => g.disconnect(), 400);
    songGain = null;
  }
  if (playing) {
    songGain = ctx.createGain(); songGain.gain.value = 1; songGain.connect(musicGain);
    scheduleLoop();
  }
  return playing;
}
export const isPlaying = () => playing;
