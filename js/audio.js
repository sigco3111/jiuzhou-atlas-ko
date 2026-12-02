// 音乐与音效：默认开启（记在 localStorage）。浏览器要求先有一次用户操作才能出声，
// 所以背景音乐在点“进入地图”（或第一次点击页面）时淡入。音效全部用 Web Audio 现场合成。
const KEY = 'jz-sound';
const BGM_SRC = './assets/audio/bgm.mp3';
const BGM_VOL = 0.32;
let on = localStorage.getItem(KEY) !== 'off';
let ctx = null, master = null, bgm = null, unlocked = false;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, t0, dur, { type = 'sine', vol = 0.3, attack = 0.005, bend = 1 } = {}) {
  const c = ctx, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * bend, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
}
function noise(t0, dur, { vol = 0.2, from = 400, to = 2400, q = 0.8 } = {}) {
  const c = ctx, n = c.sampleRate * dur, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(from, t0); f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t0); s.stop(t0 + dur);
}
const SFX = {
  click() { const t = ctx.currentTime; tone(1480, t, 0.09, { type: 'triangle', vol: 0.12 }); tone(2960, t, 0.05, { vol: 0.04 }); },
  hover() { const t = ctx.currentTime; tone(2200, t, 0.04, { vol: 0.025 }); },
  chime() { const t = ctx.currentTime; tone(880, t, 0.9, { vol: 0.12 }); tone(1318.5, t + 0.04, 0.8, { vol: 0.08 }); tone(2637, t + 0.04, 0.5, { vol: 0.025 }); },
  whoosh() { noise(ctx.currentTime, 0.32, { vol: 0.07, from: 300, to: 2600 }); },
  close() { noise(ctx.currentTime, 0.22, { vol: 0.05, from: 2200, to: 400 }); },
  gong() {
    const t = ctx.currentTime;
    [[98, 0.42, 3.2], [147, 0.18, 2.6], [196, 0.12, 2.2], [262, 0.07, 1.6], [415, 0.04, 1.2]].forEach(([f, v, d]) => tone(f, t, d, { vol: v, attack: 0.01, bend: 0.985 }));
    noise(t, 1.4, { vol: 0.05, from: 3000, to: 800, q: 0.5 });
  },
};
export function sfx(name) {
  if (!on || !unlocked || matchMedia('(prefers-reduced-motion: reduce)').matches && name === 'hover') return;
  if (!ac()) return;
  try { SFX[name]?.(); } catch {}
}

function ensureBgm() {
  if (bgm) return bgm;
  bgm = new Audio(BGM_SRC); bgm.loop = true; bgm.preload = 'auto'; bgm.volume = 0;
  return bgm;
}
let fadeTimer = 0;
function fadeTo(target, ms = 1600) {
  const a = ensureBgm(); clearInterval(fadeTimer);
  const start = a.volume, t0 = performance.now();
  if (target > 0 && a.paused) a.play().catch(() => {});
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    a.volume = start + (target - start) * k;
    if (k >= 1) { clearInterval(fadeTimer); if (target === 0) a.pause(); }
  }, 40);
}
export function startMusic() { unlocked = true; if (on) fadeTo(BGM_VOL); }

function render() {
  document.querySelectorAll('.sound-toggle').forEach((b) => {
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? '음악과 효과음 끄기' : '음악과 효과음 켜기');
    b.title = on ? '음악·효과음: 켜짐(눌러서 끄기)' : '음악·효과음: 꺼짐(눌러서 켜기)';
    b.classList.toggle('is-off', !on);
  });
}
function toggle() {
  if (on && !unlocked) { startMusic(); sfx('click'); return; }   // 还没出声时，第一次点就是“开始播放”
  on = !on; localStorage.setItem(KEY, on ? 'on' : 'off'); render();
  unlocked = true;
  if (on) { fadeTo(BGM_VOL, 800); sfx('click'); } else fadeTo(0, 500);
}

// 事件：开关、点击音、面板、视角
document.addEventListener('click', (e) => {
  const t = e.target.closest?.('.sound-toggle');
  if (t) { e.preventDefault(); toggle(); return; }
  if (!unlocked) startMusic();                      // 带 #map 直接进地图时，第一次点击后开始
  if (e.target.closest('#intro-enter')) { sfx('gong'); return; }
  if (e.target.closest('.btn, .res, .wonder-item, .chip, .search-list li, .intro-links a, .foot-cta')) sfx('click');
}, true);
document.addEventListener('pointerover', (e) => { if (e.target.closest?.('.btn, .res, .lens')) sfx('hover'); }, true);
document.addEventListener('visibilitychange', () => {
  if (!bgm || !on || !unlocked) return;
  if (document.hidden) bgm.pause(); else bgm.play().catch(() => {});
});
const panel = document.getElementById('panel');
if (panel) new MutationObserver(() => sfx(panel.hidden ? 'close' : 'whoosh')).observe(panel, { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver((list) => {
  for (const r of list) if (r.target.classList?.contains('lens') && r.target.classList.contains('on') && !(r.oldValue || '').includes(' on')) { sfx('chime'); break; }
}).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
render();
