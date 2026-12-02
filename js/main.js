// 入口：载入数据，拼装地图、视角、面板与交互。
import './intro.js';
import { APP_TITLE, APP_SUBTITLE, DATA_BASE } from './config.js';
import { loadData } from './data.js';
import { buildLens } from './lenses.js';
import { MapView } from './map.js';
import { NanhaiInset } from './inset.js';
import { computeAdvisors } from './advisors.js';
import { Explorer } from './explorer.js';
import {
  initTips, infoIcon, renderLegend, cellTooltipContent, renderCityPanel, renderWonderPanel,
  renderAdvisorPanel, renderSources, initSearch,
} from './ui.js';
import { el, clamp } from './util.js';
import { renderResourceBar } from './hud.js';

const $ = (id) => document.getElementById(id);

document.title = `${APP_TITLE} · ${APP_SUBTITLE}`;
$('app-title').textContent = APP_TITLE;
$('app-subtitle').textContent = APP_SUBTITLE;
initTips();

async function start() {
  const loading = $('loading');
  let m;
  try {
    m = await loadData(DATA_BASE, (k, n) => { loading.textContent = `데이터를 불러오는 중… ${k}/${n}`; });
  } catch (err) {
    loading.textContent = `데이터를 불러오지 못했습니다: ${err.message}. 로컬 서버로 열었는지 확인하세요(예: web 폴더에서 python -m http.server 실행).`;
    loading.classList.add('err');
    console.error(err);
    return;
  }
  const tData = performance.now();
  loading.remove();
  $('foot-note').textContent = m.mock
    ? '시연용 가짜 데이터이며 숫자는 실제 통계를 나타내지 않습니다'
    : `${m.year || 2025}년 통계 위주(일부 지표의 연도는 출처 참조) · 일부는 추정 또는 추산 · 경계는 DataV.GeoAtlas에서 가져왔으며 데이터 시각화 참고용입니다`;

  const wrap = $('map-wrap');
  const map = new MapView(wrap, $('map'), m);
  // 宋体子集加载完后清掉字宽缓存重画，名牌宽度按真实字体算
  document.fonts?.load('600 12px "JZ Serif UI"').then(() => { map.textW.clear(); map.request(); }).catch(() => {});
  new NanhaiInset($('inset'), m);
  const lensCache = new Map();
  let current = null;

  // ------------------------------------------------ 视角
  const lensList = $('lens-list');
  const lenses = m.lenses.length ? m.lenses : [{ id: 'terrain', name: '지형', field: 'terrain', scale: 'category', description: '지형' }];
  let hud = null;
  const setLens = (id) => {
    const lens = lenses.find((l) => l.id === id) || lenses[0];
    hud?.setActive(lens.id);
    let b = lensCache.get(lens.id);
    if (!b) { b = buildLens(lens, m); lensCache.set(lens.id, b); }
    current = b;
    $('tooltip').hidden = true;
    map.setLens(b);
    renderLegend($('legend'), b);
    lensList.querySelectorAll('.lens').forEach((n) => {
      const on = n.dataset.id === lens.id;
      n.classList.toggle('on', on);
      n.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const onBtn = lensList.querySelector('.lens.on');
    onBtn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  for (const l of lenses) {
    lensList.append(el('div', {
      class: 'lens', role: 'radio', tabindex: 0, 'data-id': l.id, 'aria-checked': 'false',
      onclick: () => setLens(l.id),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setLens(l.id); } },
    }, [el('span', { class: 'lens-name', text: l.name }), infoIcon(l.description || l.name, l.name)]));
  }
  hud = renderResourceBar($('resbar'), m, { onLens: (id) => setLens(id), hasLens: (id) => lenses.some((l) => l.id === id) });
  setLens(lenses[0].id);

  // ------------------------------------------------ 面板
  const panel = $('panel'), main = $('main'), pBody = $('panel-body'), pTitle = $('panel-title');
  let panelKind = null;
  const openPanel = (kind, title) => {
    panelKind = kind;
    $('tooltip').hidden = true;
    pTitle.textContent = title;
    panel.hidden = false;
    main.classList.add('panel-open');
    document.querySelectorAll('.tools .btn').forEach((b) => b.classList.toggle('on', b.dataset.panel === kind));
    pBody.scrollTop = 0;
  };
  const closePanel = () => {
    panel.hidden = true; panelKind = null;
    main.classList.remove('panel-open');
    document.querySelectorAll('.tools .btn').forEach((b) => b.classList.remove('on'));
    map.setSelected(null); map.setSelectedWonder(null); map.setHighlight([]);
  };
  $('panel-close').addEventListener('click', closePanel);

  const flyCity = (c, z = 1.3) => { if (Array.isArray(c.xy)) map.flyTo(c.xy[0], c.xy[1], Math.max(map.view.z, z)); };
  const flyProv = (p) => {
    const b = m.provBounds.get(p.adcode);
    if (b) map.fitBounds(b);
    else if (Array.isArray(p.centroid_xy)) map.flyTo(p.centroid_xy[0], p.centroid_xy[1], 0.8);
  };
  const flyWonder = (w) => { if (Array.isArray(w.xy)) map.flyTo(w.xy[0], w.xy[1], Math.max(map.view.z, 1.2)); };

  const openSources = () => { renderSources($('sources-body'), m.sources, m.mock, m.year, m.provinces.length, m.provinces.filter((p) => !['710000', '810000', '820000'].includes(p.adcode)).length); $('sources-dialog').showModal(); };
  $('open-sources').addEventListener('click', openSources);
  $('sources-close').addEventListener('click', () => $('sources-dialog').close());
  $('sources-dialog').addEventListener('click', (e) => { if (e.target === $('sources-dialog')) $('sources-dialog').close(); });

  const showCity = (c, fly = true) => {
    openPanel('city', c.name);
    renderCityPanel(pBody, m, c, { onFlyProvince: flyProv, openSources });
    map.setSelected(c); map.setSelectedWonder(null); map.setHighlight([]);
    if (fly) flyCity(c);
  };

  const wonderState = { type: '', selected: null };
  const showWonders = (w = null) => {
    if (w) wonderState.selected = w;
    openPanel('wonders', '명소');
    renderWonderPanel(pBody, m, wonderState, { onPick: (x) => showWonders(x) });
    map.setSelectedWonder(wonderState.selected); map.setSelected(null);
    if (w) flyWonder(w);
  };

  let advisors = null;
  const showAdvisors = () => {
    advisors ||= computeAdvisors(m);
    openPanel('advisors', '고문');
    renderAdvisorPanel(pBody, advisors, {
      onCity: (c) => { map.setHighlight([c.adcode]); flyCity(c); },
      onProv: flyProv,
      onWonder: (w) => showWonders(w),
    });
  };

  let explorer = null;
  const showExplorer = () => {
    explorer ||= new Explorer(m, { onPick: (c) => { map.setHighlight([c.adcode]); flyCity(c, 1.1); } });
    openPanel('explorer', '탐색기');
    explorer.render(pBody);
  };

  document.querySelectorAll('.tools .btn').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.panel;
    if (panelKind === k) { closePanel(); return; }
    if (k === 'wonders') showWonders();
    else if (k === 'advisors') showAdvisors();
    else if (k === 'explorer') showExplorer();
  }));

  // ------------------------------------------------ 地图交互
  const tip = $('tooltip');
  const placeTip = ([x, y]) => {
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const W = wrap.clientWidth, H = wrap.clientHeight;
    let tx = x + 14, ty = y + 14;
    if (tx + w > W - 6) tx = x - w - 14;
    if (ty + h > H - 6) ty = y - h - 14;
    tx = clamp(tx, 6, Math.max(6, W - w - 6)); ty = clamp(ty, 6, Math.max(6, H - h - 6));
    // 浮层不压南海诸岛小图：与小图重叠时挪到小图上方
    const ins = $('inset');
    const ix0 = ins.offsetLeft, iy0 = ins.offsetTop;
    if (tx + w > ix0 - 4 && ty + h > iy0 - 4) ty = Math.max(6, iy0 - h - 8);
    tip.style.left = `${tx}px`;
    tip.style.top = `${ty}px`;
  };
  const showTip = (hit, p) => {
    if (hit.idx < 0) { tip.hidden = true; return; }
    tip.replaceChildren(...cellTooltipContent(m, hit.idx, current, hit));
    tip.hidden = false;
    placeTip(p);
  };
  map.on('hover', showTip);
  map.on('leave', () => { tip.hidden = true; });
  map.on('click', (hit, p, pointerType) => {
    if (hit.city) { showCity(hit.city, false); tip.hidden = true; return; }
    if (hit.wonder) { showWonders(hit.wonder); tip.hidden = true; return; }
    if (hit.district && pointerType === 'mouse') { showCity(hit.district.city, false); tip.hidden = true; return; }
    if (pointerType !== 'mouse') { showTip(hit, p); return; } // 触屏：点一下看格子信息
    const city = hit.idx >= 0 ? m.prefCity(hit.idx) : null;
    if (city) showCity(city, false);
  });

  $('zoom-in').addEventListener('click', () => map.zoomAt(map.W / 2, map.H / 2, 1.5));
  $('zoom-out').addEventListener('click', () => map.zoomAt(map.W / 2, map.H / 2, 1 / 1.5));
  $('zoom-fit').addEventListener('click', () => map.fitAll());

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t.closest?.('input, select, textarea, dialog[open]')) return;
    if (e.key === 'Escape' && !panel.hidden) { closePanel(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (t.closest?.('.panel, .lens-list') && e.key.startsWith('Arrow')) return;
    if (map.handleKey(e)) e.preventDefault();
  });

  initSearch($('search'), $('search-list'), m, {
    onCity: (c) => showCity(c),
    onProv: (p) => { flyProv(p); },
    onWonder: (w) => showWonders(w),
  });

  // 调试/自测用：在控制台读取帧耗时
  const frameTimes = [];
  const perf = { dataReady: tData, firstFullFrame: null };
  map.on('frame', (ms, missing) => {
    frameTimes.push(ms); if (frameTimes.length > 600) frameTimes.shift();
    if (!missing && perf.firstFullFrame === null) perf.firstFullFrame = performance.now();
  });
  window.__civ = { map, model: m, frameTimes, perf, setLens, showCity, showWonders, showAdvisors, showExplorer, closePanel, openSources };
}

start();
