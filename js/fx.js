// 游戏 UI 微动效：数字滚动（资源栏、城市面板 KPI）。只改显示过程，最终文字与原文完全一致。
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SEL = '.res-val, .kpi strong';
const done = new WeakMap();          // 元素 -> 最终文字
const NUM = /\d[\d,]*(?:\.\d+)?/;

function countUp(el) {
  const final = el.textContent;
  if (done.get(el) === final) return;
  done.set(el, final);
  const m = final.match(NUM);
  if (reduce || !m) return;
  const raw = m[0], target = parseFloat(raw.replace(/,/g, ''));
  if (!isFinite(target) || target === 0) return;
  const dec = (raw.split('.')[1] || '').length, comma = raw.includes(',');
  const fmt = (v) => { const s = v.toFixed(dec); return comma ? Number(s).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; };
  const pre = final.slice(0, m.index), post = final.slice(m.index + raw.length);
  const t0 = performance.now(), dur = 750;
  el.classList.add('fx-counting');
  const step = (now) => {
    if (done.get(el) !== final) return;                 // 期间内容被改了就放弃
    const t = Math.min(1, (now - t0) / dur), e = 1 - (1 - t) ** 3;
    const txt = t < 1 ? pre + fmt(target * e) + post : final;
    if (el.textContent !== txt) { el.textContent = txt; done.set(el, final); }
    if (t < 1) requestAnimationFrame(step); else el.classList.remove('fx-counting');
  };
  requestAnimationFrame(step);
}

const scan = (root) => {
  if (root.nodeType !== 1) return;
  if (root.matches?.(SEL)) countUp(root);
  root.querySelectorAll?.(SEL).forEach(countUp);
};
new MutationObserver((list) => {
  for (const r of list) {
    if (r.type === 'childList') r.addedNodes.forEach(scan);
    const host = r.target.nodeType === 1 ? r.target : r.target.parentElement;
    const el = host?.closest?.(SEL);
    if (el && !el.classList.contains('fx-counting') && done.get(el) !== el.textContent) countUp(el);
  }
}).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
