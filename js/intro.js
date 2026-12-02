import { startMusic } from './audio.js';
// 开场页：主视觉（循环动态）+ “进入地图”。地图数据在后台照常加载；链接带 #map 时直接进地图。
const intro = document.getElementById('intro');
const app = document.getElementById('app');

function setupVideo() {
  const v = document.getElementById('intro-video');
  if (!v) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = navigator.connection?.saveData;
  if (reduce || saveData) { v.remove(); return; }           // 静态主视觉兜底
  const portrait = matchMedia('(max-aspect-ratio: 6/5)');
  const pick = () => {
    const src = portrait.matches ? v.dataset.port : v.dataset.land;
    if (v.getAttribute('src') === src) return;
    v.classList.remove('is-ready');
    v.src = src; v.load();
    v.play().catch(() => {});                                // 自动播放被拦就停在静态图
  };
  v.addEventListener('playing', () => v.classList.add('is-ready'));
  portrait.addEventListener?.('change', pick);
  pick();
}

if (intro) {
  if (location.hash === '#map') {
    intro.remove();
  } else {
    app?.setAttribute('inert', '');
    setupVideo();
    const btn = document.getElementById('intro-enter');
    let done = false;
    const enter = () => {
      if (done) return; done = true;
      startMusic();
      intro.classList.add('is-out');
      app?.removeAttribute('inert');
      document.getElementById('map')?.focus({ preventScroll: true });
      setTimeout(() => { intro.querySelector('video')?.pause(); intro.remove(); }, 900);
    };
    btn?.addEventListener('click', enter);
    intro.addEventListener('keydown', (e) => { if (e.key === 'Escape') enter(); });
    btn?.focus({ preventScroll: true });
  }
}
