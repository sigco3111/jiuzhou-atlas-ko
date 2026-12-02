// 面板与浮层：城市详情、奇观列表、顾问、图例、格子浮层、搜索、来源弹窗、ⓘ 提示。
import {
  TIER_LABEL, TERRAIN_LABEL, LAND_LABEL, FEATURE_META, WONDER_TYPE_LABEL, DISTRICT_LABEL, METRIC_LABEL,
} from './config.js';
import { el, isNum, fmtNum, fmtPop, fmtGdp, fmtValue, fmtShare, safeUrl, derivedFields, readerNote, cleanSource, stripMarks } from './util.js';
import { drawGlyph } from './map.js';
import { NODATA } from './lenses.js';
import { iconCanvas, drawBadge, drawDistrict } from './glyphs.js';

// ------------------------------------------------------------------ ⓘ 提示（悬停一句话，点击固定）
let tipEl = null, tipPinned = null;
export function initTips() {
  tipEl = el('div', { class: 'tip', role: 'tooltip', hidden: true });
  document.body.append(tipEl);
  const show = (t) => {
    tipEl.textContent = t.dataset.tip;
    tipEl.hidden = false;
    const r = t.getBoundingClientRect();
    const tw = Math.min(280, window.innerWidth - 16);
    tipEl.style.maxWidth = `${tw}px`;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
    let y = r.bottom + 8;
    if (y + h > window.innerHeight - 8) y = r.top - h - 8;
    tipEl.style.left = `${x}px`; tipEl.style.top = `${Math.max(8, y)}px`;
  };
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t && e.pointerType === 'mouse' && !tipPinned) show(t);
  });
  document.addEventListener('pointerout', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t && !tipPinned) tipEl.hidden = true;
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t) {
      e.stopPropagation(); e.preventDefault();
      if (tipPinned === t) { tipPinned = null; tipEl.hidden = true; } else { tipPinned = t; show(t); }
      return;
    }
    if (tipPinned) { tipPinned = null; tipEl.hidden = true; }
  }, true);
  document.addEventListener('focusin', (e) => { const t = e.target.closest?.('[data-tip]'); if (t) show(t); });
  document.addEventListener('focusout', (e) => { const t = e.target.closest?.('[data-tip]'); if (t && !tipPinned) tipEl.hidden = true; });
}
export const infoIcon = (text, label = '설명') => el('span', { class: 'info', 'data-tip': text, tabindex: 0, role: 'button', 'aria-label': `${label}: ${text}` }, 'ⓘ');

// ------------------------------------------------------------------ 图例（可折叠：窄屏默认折叠，只留标题行）
const legendState = { collapsed: null };
export function renderLegend(host, build) {
  const { lens, legend } = build;
  if (legendState.collapsed === null) legendState.collapsed = (host.parentElement?.clientWidth || 1000) < 900;
  host.replaceChildren();
  host.classList.toggle('collapsed', legendState.collapsed);
  const toggle = el('button', {
    type: 'button', class: 'legend-toggle', 'aria-expanded': legendState.collapsed ? 'false' : 'true',
    'aria-label': legendState.collapsed ? '범례 펼치기' : '범례 접기', title: legendState.collapsed ? '범례 펼치기' : '범례 접기',
    onclick: () => { legendState.collapsed = !legendState.collapsed; renderLegend(host, build); },
  }, legendState.collapsed ? '▸' : '▾');
  host.append(el('div', { class: 'legend-head' }, [
    toggle,
    el('strong', { text: lens.name }), lens.unit ? el('span', { class: 'muted', text: ` · ${lens.unit}` }) : null,
    infoIcon(lens.description || '', lens.name),
  ]));
  if (!legend) return;
  const bodyEl = el('div', { class: 'legend-body' });
  host.append(bodyEl);
  if (legend.type === 'classes') {
    const K = legend.classes.length;
    const u = lens.unit && lens.unit !== '%' ? ` ${lens.unit}` : ''; // 百分比档位文字已带 %，不再重复
    const bar = el('div', { class: 'steps' }, legend.classes.map((c) => el('i', { style: { background: c.color }, title: `${c.label}${u}: ${c.count}격자` })));
    const ticks = el('div', { class: 'ticks' }, legend.breaks.map((t, k) => el('span', { style: { left: `${((k + 1) / K) * 100}%` }, text: t })));
    bodyEl.append(bar, ticks);
    // 逐档写明含义：取值范围 + 格子数
    bodyEl.append(el('ul', { class: 'class-list' }, legend.classes.map((c) => el('li', {}, [
      el('i', { style: { background: c.color } }), el('span', { text: c.label, title: `${c.label}${u}` }), el('span', { class: 'muted', text: `${fmtNum(c.count)}격자` }),
    ]))));
    const foot = [el('span', { text: legend.log ? '로그 구간(구간 폭이 배수로 커짐)' : '등간격 구간' })];
    if (legend.hasNoData) foot.push(el('span', { class: 'sw-inline' }, [el('i', { style: { background: NODATA } }), '자료 없음']));
    bodyEl.append(el('div', { class: 'legend-foot' }, foot));
    const notes = [];
    if (legend.hasEst) notes.push(lens.field.includes('.') ? '일부 단위의 값은 추산한 값이며 마우스를 올리면 "추산"으로 표시됩니다' : '일부 격자는 추정값을 포함하며(자료가 없는 도시는 성 잔차로 추정) 마우스를 올리면 "추정 포함"으로 표시됩니다');
    if (legend.hasFallback) notes.push('지급 자료가 없는 곳은 성급 값을 쓰며 마우스를 올리면 "성급"으로 표시됩니다');
    if (notes.length) bodyEl.append(el('div', { class: 'legend-note', text: notes.join('; ') }));
  } else {
    const list = el('ul', { class: `cats${legend.wide ? ' wide' : ''}` });
    for (const it of legend.items) {
      let sw;
      if (it.draw) sw = iconCanvas(16, it.draw);
      else if (it.glyph) sw = iconCanvas(16, (c, x, y) => drawGlyph(c, it.glyph, x, y, 5.5));
      else sw = el('i', { style: { background: it.color } });
      list.append(el('li', {}, [sw, el('span', { text: it.label }), it.tip ? infoIcon(it.tip, it.label) : null]));
    }
    bodyEl.append(list);
  }
  if (legend.note) bodyEl.append(el('div', { class: 'legend-note', text: legend.note }));
}

// ------------------------------------------------------------------ 格子浮层
export function cellTooltipContent(m, idx, build, hit) {
  const c = m.cells[idx];
  const prov = m.provOf(idx), city = m.prefCity(idx);
  const rows = [];
  if (hit?.city) {
    rows.push(el('div', { class: 'tt-title' }, [hit.city.name, el('span', { class: 'muted', text: ' · 눌러서 상세 보기' })]));
    // 城市徽记可能盖在邻市或近海的格子上（如澳门徽记压在珠海格）：下面的数字是鼠标下这一格的，要说清
    if (!city || city.adcode !== hit.city.adcode) rows.push(el('div', { class: 'muted small', text: `배지 아래 격자는 ${city ? city.name : '근해 수역'}에 속하며, 아래 숫자는 이 격자의 값이지 ${hit.city.name}의 값이 아닙니다. ${hit.city.name}의 통계는 상세를 열어 확인하세요.` }));
  }
  else if (hit?.wonder) rows.push(el('div', { class: 'tt-title tt-icon' }, [iconCanvas(16, (c, x, y) => drawBadge(c, hit.wonder.type, x, y, 5.6, false, false)), hit.wonder.name, el('span', { class: 'muted', text: ` · ${WONDER_TYPE_LABEL[hit.wonder.type] || hit.wonder.type}` })]));
  else if (hit?.district) {
    const dd = hit.district, sp = dd.sp;
    rows.push(el('div', { class: 'tt-title tt-icon' }, [iconCanvas(16, (c, x, y) => drawDistrict(c, dd.type, x, y, 6.5)), sp.label || dd.type, el('span', { class: 'muted', text: ` · ${DISTRICT_LABEL[dd.type] || dd.type} · ${dd.city.name}` })]));
    rows.push(el('div', { class: 'tt-evidence', text: `근거: ${sp.evidence || '결측'}` }));
    rows.push(el('div', { class: 'muted small', text: '특색 지구는 도시 주변 격자에 그려지며 해당 도시에 이 특색이 있다는 뜻일 뿐 구체적인 단지 위치가 아닙니다. 눌러서 도시 상세를 보세요.' }));
    return rows;
  }
  if (hit?.wonder) {
    const wp = String(hit.wonder.extra?.provinces || '').split(/[;；、]/).filter(Boolean);
    if (wp.length && prov && !wp.includes(prov.name)) rows.push(el('div', { class: 'muted small', text: `아이콘은 근사 위치이며 ${prov.name}${city && city.name !== prov.name ? ' ' + city.name : ''}의 격자에 놓였습니다. 이 명소는 ${wp.join(', ')}에 있습니다. 아래 숫자는 이 격자의 값입니다.` }));
  }
  const place = [prov?.name, city && city.name !== prov?.name ? city.name : null].filter(Boolean).join(' · ');
  rows.push(el('div', { class: 'tt-place', text: place || (m.isWater(idx) ? '근해 수역' : '미구획') }));
  const lonlat = isNum(c.lon) && isNum(c.lat) ? `${c.lon.toFixed(2)}°E, ${c.lat.toFixed(2)}°N` : '';
  rows.push(el('div', { class: 'muted small', text: `${lonlat} · 격자 ${c.q},${c.r}` }));
  const ter = [TERRAIN_LABEL[c.terrain] || c.terrain, LAND_LABEL[c.land] || c.land, isNum(c.elev_m) ? `고도 ${fmtNum(c.elev_m)} m` : null, c.river ? '하천 있음' : null].filter(Boolean).join(' · ');
  rows.push(el('div', { text: ter }));
  // 水域格（湖泊、水库、近岸）只要分到了人口或 GDP 也照样显示
  if (!m.isWater(idx) || (isNum(c.pop) && c.pop > 0) || (isNum(c.gdp) && c.gdp > 0)) {
    const est = [c.est_pop ? '인구' : null, c.est_gdp ? 'GDP' : null].filter(Boolean).join(', ');
    rows.push(el('div', {}, [`인구 ${fmtPop(c.pop)} · GDP ${fmtGdp(c.gdp)}`, el('span', { class: 'muted', text: est ? `(이 격자에 분배된 값이며 인접 도시의 분배분을 포함할 수 있음, ${est} 추정 포함)` : '(이 격자에 분배된 값이며 인접 도시의 분배분을 포함할 수 있음)' })]));
  }
  const feats = c.features.filter((f) => FEATURE_META[f] && f !== 'wonder').map((f) => FEATURE_META[f].label);
  if (feats.length) rows.push(el('div', { text: `시설: ${feats.join(', ')}` }));
  const eg = m.energyByCell?.get(idx);
  if (eg) rows.push(el('div', { class: 'small', text: eg.items.map((e) => `${e.name}${isNum(e.capacity_mw) ? ` ${fmtNum(e.capacity_mw)} MW` : ''}`).join('; ') }));
  const v = build.valueAt(idx);
  if (v && build.lens.field !== 'terrain') rows.push(el('div', { class: 'tt-lens' }, [`${build.lens.name}: `, el('strong', { text: v.text })]));
  return rows;
}

// ------------------------------------------------------------------ 城市面板
const UNIT_TYPE_LABEL = {
  prefecture: '지급 단위', province_direct_county: '성 직할 현급 단위', bingtuan_city: '병단 사시(師市)', municipality_whole: '직할시',
  sar_whole: '특별행정구', taiwan_whole: '성급 단위',
};
export function renderCityPanel(body, m, city, { onFlyProvince, openSources }) {
  const prov = m.provByCode.get(city.province_adcode);
  const s = city.stats || {};
  const f = city.facilities || {};
  const derived = derivedFields(city);
  const est = (k) => (derived.has(k) && isNum(s[k]) ? ' (추산)' : '');
  body.replaceChildren();
  body.append(el('div', { class: 'city-head' }, [
    el('div', { class: 'muted', text: [prov && prov.name !== city.name ? prov.name : null, UNIT_TYPE_LABEL[city.unit_type] || null, city.year ? `${city.year}년 자료` : null].filter(Boolean).join(' · ') }),
    el('span', { class: 'badge', title: '이 페이지가 GDP로 정한 구간입니다(≥1조 위안 초대형, ≥4000억 위안 또는 상주인구 ≥800만 대형, ≥1500억 위안 중형). 국무원이 도시 지역 인구로 나눈 도시 규모가 아닙니다', text: city.unit_type === 'taiwan_whole' ? '성급 단위' : TIER_LABEL[city.tier] || city.tier || '미분류' }),
  ]));
  const kpi = (label, value, k) => el('div', { class: 'kpi' }, [el('span', { class: 'muted', text: label + (k ? est(k) : '') }), el('strong', { text: value })]);
  body.append(el('div', { class: 'kpis' }, [
    kpi(city.unit_type === 'taiwan_whole' ? '연말 호적 인구' : '상주인구', fmtPop(s.population_wan), 'population_wan'),
    kpi('GDP', fmtGdp(s.gdp_yi), 'gdp_yi'),
    kpi('1인당 GDP', isNum(s.gdp_per_capita_yuan) ? `${fmtNum(s.gdp_per_capita_yuan)} 위안` : '결측', 'gdp_per_capita_yuan'),
    kpi('3차 산업 비중', fmtShare(s.tertiary_share), 'tertiary_share'),
  ]));

  // 产业补充指标（部分城市公报才有）
  const extraKeys = ['rd_intensity_pct', 'hightech_mfg_share_of_industry_pct', 'hightech_enterprises', 'finance_share_of_gdp_pct', 'industry_share_of_gdp_pct', 'info_software_share_of_gdp_pct'];
  const extra = extraKeys.filter((k) => isNum(s[k]));
  if (extra.length) {
    body.append(el('section', { class: 'blk' }, [el('h3', { text: '산업 보충 지표' }), ...extra.map((k) => {
      const ml = METRIC_LABEL[k] || { label: k, unit: '' };
      return el('div', { class: 'fac wide' }, [el('span', { class: 'muted', text: ml.label }), el('span', { class: 'num', text: fmtValue(s[k], ml.unit) + est(k) })]);
    })]));
  }

  // 数据说明：缺数据、兵团未单列、估算值（估算值不进 stats，只在这里说明）
  const notes = [];
  if (city.status_note) notes.push(readerNote(city.status_note));
  // 兵团师市的估算值只是省残差按面积分到格子，和师市自己发布的数字差得很远（如石河子），不在面板里显示
  for (const [k, e] of Object.entries(city.data_status === 'overlap_in_host' ? {} : city.estimates || {})) {
    const lab = k === 'population_wan' ? `상주인구 약 ${fmtPop(e.value)}` : k === 'gdp_yi' ? `GDP 약 ${fmtGdp(e.value)}` : `${METRIC_LABEL[k]?.label || k} 약 ${e.value}`;
    const en = readerNote(e.note);
    notes.push(`지도 분배에 쓴 추정값: ${lab} (${e.method === 'province_residual' ? '성 잔차법' : e.method === 'prior_year' ? '전년도 공식값' : '가중치 비율로 추정'}${en ? `: ${en}` : ''}). 이는 추정이며 통계 수치가 아니므로 위의 지표는 계속 "결측"으로 표시됩니다.`);
  }
  const sn = readerNote(city.stats_note);
  if (derived.size) notes.push(`"추산"으로 표시된 지표는 공보가 직접 발표한 수치가 아닙니다: ${sn || '공보의 다른 수치로 추산'}`);
  else if (sn && sn !== '同省级口径' && !Object.keys(city.estimates || {}).length) notes.push(`기준과 출처: ${sn}`);
  if (city.unit_type === 'taiwan_whole' || city.unit_type === 'sar_whole') { const pn = readerNote(prov?.note); if (pn) notes.push(pn); }
  if (isNum(s.primary_share) && s.primary_share === 0) notes.push('1차 산업 비중: 발표된 3차 산업 구조에서 1차 산업이 반올림하면 0이므로 이 페이지에는 "<0.05%"로 적습니다.');
  const shown = notes.filter(Boolean);
  if (shown.length) body.append(el('section', { class: 'blk' }, [el('h3', { text: '자료 설명' }), ...shown.map((t) => el('p', { class: 'evidence', text: t }))]));

  // 产业结构条
  const sec = el('section', { class: 'blk' }, [el('h3', { text: '산업 구조' })]);
  if ([s.primary_share, s.secondary_share, s.tertiary_share].every(isNum)) {
    sec.append(structBar('이 도시', [
      { k: '1차 산업', v: s.primary_share, c: '#a39a62' }, { k: '2차 산업', v: s.secondary_share, c: '#7b6f8f' }, { k: '3차 산업', v: s.tertiary_share, c: '#4f9a92' },
    ]));
  } else if (isNum(s.tertiary_share)) {
    sec.append(structBar('이 도시', [{ k: '1·2차 산업', v: 100 - s.tertiary_share, c: '#5d6670' }, { k: '3차 산업', v: s.tertiary_share, c: '#4f9a92' }]));
  } else sec.append(el('p', { class: 'muted', text: '이 도시의 산업 구조 자료가 없습니다.' }));
  const ps = prov?.stats || {};
  if (prov && prov.name !== city.name && [ps.primary_share, ps.secondary_share, ps.tertiary_share].every(isNum)) {
    sec.append(structBar(`소속 성(${prov.name})`, [
      { k: '1차 산업', v: ps.primary_share, c: '#a39a62' }, { k: '2차 산업', v: ps.secondary_share, c: '#7b6f8f' }, { k: '3차 산업', v: ps.tertiary_share, c: '#4f9a92' },
    ]));
  }
  body.append(sec);

  // 特色城区（全部条目，主特色在前）
  const specs = city.specialties?.length ? city.specialties : city.specialty ? [city.specialty] : [];
  body.append(el('section', { class: 'blk' }, [
    el('h3', { text: '특색 지구' }),
    ...(specs.length ? specs.map((sp, k) => el('div', { class: 'spec-item' }, [
      el('div', { class: 'spec-row' }, [iconCanvas(18, (c, x, y) => drawDistrict(c, sp.district_type, x, y, 7.5)), el('strong', { text: sp.label || DISTRICT_LABEL[sp.district_type] || '' }), el('span', { class: 'muted', text: ` · ${DISTRICT_LABEL[sp.district_type] || sp.district_type || ''}${k === 0 && specs.length > 1 ? ' · 주요 특색' : ''}` })]),
      el('p', { class: 'evidence' }, [`근거: ${sp.evidence || '결측'}`, safeUrl(sp.source_url) ? el('a', { href: safeUrl(sp.source_url), target: '_blank', rel: 'noopener noreferrer', text: ' 원문' }) : null]),
    ])) : [el('p', { class: 'muted', text: '공식 명단에 근거한 특색이 없어 배정하지 않았습니다.' })]),
  ]));

  // 城市群
  const cds = city.clusters_detail?.length ? city.clusters_detail : (city.clusters || []).map((name) => ({ name }));
  body.append(el('section', { class: 'blk' }, [
    el('h3', { text: '소속 도시군' }),
    cds.length ? el('div', { class: 'chips' }, cds.map((d) => el('span', { class: 'chip', title: d.role || '', text: `${d.name}${d.tier ? ` · ${d.tier}` : ''}${d.partial ? ' · 일부' : ''}` }))) : el('p', { class: 'muted', text: '도시군에 속하지 않습니다.' }),
    ...cds.filter((d) => d.role && d.role !== '成员').map((d) => el('p', { class: 'evidence', text: `${d.name}: ${d.role}` })),
  ]));

  // 设施
  const zh = (n) => m.plantName?.get(n) || n;
  const list = (title, arr, missing = '없음') => el('div', { class: 'fac' }, [
    el('span', { class: 'muted', text: title }),
    arr === null || arr === undefined ? el('span', { class: 'muted', text: '결측' }) : arr.length ? el('span', { text: arr.map(zh).join(', ') }) : el('span', { class: 'muted', text: missing }),
  ]);
  const dfcTxt = `쌍일류 ${isNum(f.double_first_class) ? f.double_first_class : '결측'}곳`;
  const uni = !isNum(f.universities) ? null
    : isNum(f.universities_undergrad) && (f.universities_undergrad || f.universities_vocational)
      ? `${f.universities}곳(본과 ${f.universities_undergrad}, 고등직업 전문 ${f.universities_vocational ?? '결측'}; ${dfcTxt})`
      : ['810000', '820000'].includes(city.adcode) ? `${f.universities}곳(교육부 홍콩·마카오 대학 명단, 본과·전문 구분 없음)`
        : `${f.universities}곳`;
  body.append(el('section', { class: 'blk' }, [
    el('h3', { text: '시설' }),
    el('div', { class: 'fac' }, [el('span', { class: 'muted', text: '대학' }), uni ? el('span', { text: uni }) : el('span', { class: 'muted', text: '결측(교육부 명단에 없음)' })]),
    list('공항', f.airports), list('항만', f.ports),
    isNum(f.power_plants) ? el('div', { class: 'fac' }, [el('span', { class: 'muted', text: '대형 발전소' }), el('span', { text: f.power_plants ? `${f.power_plants}기(≥300MW), 합계 ${fmtNum(f.power_capacity_mw)} MW` : '없음(≥300MW)' })]) : null,
    f.nuclear?.length ? list('가동 원전', f.nuclear) : null,
    f.mega_hydro?.length ? list('초대형 수력', f.mega_hydro) : null,
    f.rail_hub !== undefined && f.rail_hub !== null ? el('div', { class: 'fac' }, [el('span', { class: 'muted', text: '고속철' }), el('span', { text: f.rail_hub ? '2016년 "팔종팔횡" 주요 통로에 지정된 노드' : '2016년 "팔종팔횡" 주요 통로 지정 노드에 포함되지 않음(고속철이 지나지 않는다는 뜻은 아님)' })]) : null,
  ]));

  // 来源
  const srcs = (city.sources?.length ? city.sources : prov?.sources) || [];
  const srcList = el('ul', { class: 'src' });
  for (const sItem of srcs) {
    const { name: nm, url } = cleanSource(sItem, city.stats_note || '');
    const name = (url ? nm : readerNote(nm)) || '출처';
    srcList.append(el('li', {}, url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: name }) : el('span', { text: name })));
  }
  body.append(el('section', { class: 'blk' }, [
    el('h3', { text: city.sources?.length ? '출처' : '출처(성급과 동일)' }), srcs.length ? srcList : el('p', { class: 'muted', text: '출처 기록이 없습니다.' }),
    el('div', { class: 'row-btns' }, [
      el('button', { class: 'btn ghost', type: 'button', onclick: openSources, text: '전체 자료 출처' }),
      prov ? el('button', { class: 'btn ghost', type: 'button', onclick: () => onFlyProvince(prov), text: `${prov.name} 전체 보기` }) : null,
    ]),
  ]));
}

function structBar(title, parts) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.v), 0) || 1;
  return el('div', { class: 'struct' }, [
    el('div', { class: 'muted small', text: title }),
    el('div', { class: 'bar' }, parts.map((p) => el('i', { style: { width: `${(Math.max(0, p.v) / total) * 100}%`, background: p.c }, title: `${p.k} ${fmtShare(p.v)}` }))),
    el('div', { class: 'bar-legend' }, parts.map((p) => el('span', {}, [el('i', { style: { background: p.c } }), `${p.k} ${fmtShare(p.v)}`]))),
  ]);
}

// ------------------------------------------------------------------ 奇观面板
export function renderWonderPanel(body, m, state, { onPick }) {
  body.replaceChildren();
  const types = [...new Set(m.wonders.map((w) => w.type))];
  const count = (t) => m.wonders.filter((w) => !t || w.type === t).length;
  const chips = el('div', { class: 'chips filter', role: 'tablist' }, [['', '전체'], ...types.map((t) => [t, WONDER_TYPE_LABEL[t] || t])].map(([t, label]) =>
    el('button', { type: 'button', class: `chip${state.type === t ? ' on' : ''}`, 'aria-pressed': state.type === t ? 'true' : 'false',
      onclick: () => { state.type = t; renderWonderPanel(body, m, state, { onPick }); }, text: `${label} ${count(t)}` })));
  body.append(chips);
  if (state.selected) {
    const w = state.selected;
    body.append(el('section', { class: 'blk wonder-detail' }, [
      el('div', { class: 'spec spec-row' }, [iconCanvas(20, (c, x, y) => drawBadge(c, w.type, x, y, 7, true, false)), el('strong', { text: w.name }), el('span', { class: 'muted', text: ` · ${WONDER_TYPE_LABEL[w.type] || w.type}` })]),
      el('div', { class: 'fac' }, [el('span', { class: 'muted', text: '소재' }), el('span', { text: m.provByCode.get(w.prov)?.name || '결측' })]),
      el('div', { class: 'fac' }, [el('span', { class: 'muted', text: '순위' }), el('span', { text: isNum(w.rank) ? `이 분류 ${w.rank}위` : '결측' })]),
      el('div', { class: 'fac' }, [el('span', { class: 'muted', text: '선정 규칙' }), el('span', { text: w.rule || '결측' })]),
      el('div', { class: 'fac' }, [el('span', { class: 'muted', text: '출처' }), safeUrl(w.source) ? el('a', { href: safeUrl(w.source), target: '_blank', rel: 'noopener noreferrer', text: w.source }) : el('span', { text: w.source || '결측' })]),
      w.approx ? el('p', { class: 'evidence', text: `위치는 근사 지점: ${w.approx_note || '정확한 좌표 없음'}` }) : null,
      w.also_in?.length ? el('p', { class: 'evidence', text: `같은 대상이 다음에도 있음: ${w.also_in.join(', ')}` }) : null,
      w.same_cell?.length ? el('p', { class: 'evidence', text: `같은 격자에 있는 곳: ${w.same_cell.join(', ')}${w.icon === false ? ' (이 격자의 아이콘은 우선순위가 더 높은 명소입니다)' : ''}` }) : null,
    ]));
  }
  const list = el('ol', { class: 'wonders' });
  const rows = m.wonders.filter((w) => !state.type || w.type === state.type)
    .sort((a, b) => (a.type === b.type ? (a.rank ?? 999) - (b.rank ?? 999) : a.type.localeCompare(b.type)));
  for (const w of rows) {
    list.append(el('li', {}, el('button', {
      type: 'button', class: `wonder-item${state.selected === w ? ' on' : ''}`, onclick: () => onPick(w),
    }, [
      el('span', { class: 'star' }, iconCanvas(16, (c, x, y) => drawBadge(c, w.type, x, y, 5.6, false, false))),
      el('span', { class: 'w-name', text: w.name, title: w.name }),
      el('span', { class: 'muted small', text: `${WONDER_TYPE_LABEL[w.type] || w.type} · ${m.provByCode.get(w.prov)?.name || ''}` }),
    ])));
  }
  body.append(list);
  if (!rows.length) body.append(el('p', { class: 'muted', text: '명소 자료가 없습니다.' }));
}

// ------------------------------------------------------------------ 顾问面板
export function renderAdvisorPanel(body, advisors, { onCity, onProv, onWonder }) {
  body.replaceChildren();
  body.append(el('p', { class: 'hint', text: '모든 관찰은 현재 자료로 자동 계산되며 숫자만 서술합니다. 이름을 누르면 지도에서 위치를 볼 수 있습니다.' }));
  const grid = el('div', { class: 'advisors' });
  for (const a of advisors) {
    const card = el('article', { class: 'advisor' }, [
      el('header', {}, [el('span', { class: 'adv-icon', 'aria-hidden': 'true', text: a.icon }), el('h3', { text: a.name })]),
    ]);
    const ol = el('ol');
    for (const o of a.obs) {
      const li = el('li', {}, [el('p', { text: o.text })]);
      if (o.items?.length) {
        li.append(el('ul', { class: 'obs-items' }, o.items.map((it) => {
          const act = it.city ? () => onCity(it.city) : it.prov ? () => onProv(it.prov) : it.wonder ? () => onWonder(it.wonder) : null;
          const name = act ? el('button', { type: 'button', class: 'link', onclick: act, text: it.label }) : el('span', { text: it.label });
          return el('li', {}, [name, el('span', { class: 'muted', text: it.value })]);
        })));
      }
      ol.append(li);
    }
    card.append(ol);
    grid.append(card);
  }
  body.append(grid);
}

// ------------------------------------------------------------------ 来源弹窗
export function renderSources(dialogBody, sources, mock, year, nProv = 34, n31 = 31) {
  dialogBody.replaceChildren();
  if (mock) dialogBody.append(el('p', { class: 'warn', text: '이 페이지는 시연용 가짜 데이터를 사용하므로 숫자가 실제 통계를 나타내지 않습니다.' }));
  dialogBody.append(el('section', { class: 'src-intro' }, [
    el('p', {}, [el('strong', { text: '지도 설명: ' }), '경계 자료는 DataV.GeoAtlas에서 가져왔으며 데이터 시각화 참고용입니다. 국경, 성 경계, 남중국해 단속선과 남중국해 제도는 모두 DataV 경계로 그렸고, 타이완성·홍콩·마카오는 성급 단위로 표시합니다. 남중국해 제도 소형 지도는 오른쪽 아래에 항상 표시됩니다.']),
    el('p', {}, [el('strong', { text: '자료 기준: ' }), `인구, GDP 등 통계는 ${year || 2025}년 기준이며, 대졸 인구는 2020년 제7차 전국인구총조사, 대형 발전소 설비는 약 2019~2020년(WRI 데이터베이스, ≥300MW만 집계하고 풍력·태양광은 거의 제외되어 전국 발전 설비의 약 3분의 1), 원전은 2025년 가동 기수입니다. 일부 자료는 추정 또는 추산이며 지도 팝업에 "추정 포함", "추산"으로 표시하고 도시 상세에 방법을 적었습니다.`]),
    el('p', {}, [el('strong', { text: '합계 기준: ' }), `상단 자원 막대의 인구와 GDP는 성급 단위 ${nProv}개의 합계(타이완성, 홍콩, 마카오 포함)이며, 페이지의 다른 곳에 나오는 "${n31}개 성 합계"는 타이완성, 홍콩, 마카오를 포함하지 않습니다.`]),
    el('p', {}, [el('strong', { text: '감사의 말: ' }), '고도와 지세 기복: CGIAR-CSI SRTM 90m v4.1, courtesy of CIAT(국제열대농업센터), 이 페이지는 25km 격자 집계값만 공개. 행정 경계: 알리윈 DataV.GeoAtlas(자료는 가오더 오픈 플랫폼). 토지 피복: 메릴랜드대 GLAD 전지구 토지피복 2020. 하천·호수: Natural Earth. 인구와 경제: 국가통계국, 각 성·자치구·직할시 및 지급 단위 통계공보, 홍콩·마카오 특별행정구 통계기관, 타이완 자료는 중화경제연구원 전재. 시설과 명소: 교육부, 민항국, 교통운수부, WRI, 중국핵능산업협회, UNESCO, 문화관광부, 국가임업초원국 등, 항목별 출처는 아래 표 참조.']),
  ]));
  if (!sources?.length) { dialogBody.append(el('p', { class: 'muted', text: '출처 기록이 없습니다(data/sources.json 없음).' })); return; }
  const groups = new Map();
  const domainName = (d) => String(d).replace(/第二轮核验修复补充来源（[^）]*）/, '보충 출처');
  for (const s of sources) {
    const d = domainName(s.domain || '기타');
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push(s);
  }
  for (const [d, arr] of groups) {
    const table = el('table', { class: 'src-table' }, [
      el('thead', {}, el('tr', {}, ['이름', '발행 기관', '연도', '기준', '라이선스', '설명'].map((t) => el('th', { text: t })))),
      el('tbody', {}, arr.map((s) => {
        const url = safeUrl(s.url);
        const nm = stripMarks(String(s.name || url || '').replace(/人口民族/g, '人口概况'));
        return el('tr', {}, [
          el('td', {}, url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: nm }) : el('span', { text: nm })),
          el('td', { text: /(^|\/)scripts\/|\.py\b/.test(s.org || '') ? '이 페이지 정리' : stripMarks(s.org) }),
          el('td', { text: s.year != null ? stripMarks(String(s.year).replace(/cartopy_offlinedata/g, 'cartopy 离线数据包')) : '' }),
          el('td', { text: stripMarks(String(s.basis || '').replace(/[；;，,]?\s*字段含[^；;。]*/g, '')) }), el('td', { text: s.license || '' }), el('td', { text: readerNote(s.note) }),
        ]);
      })),
    ]);
    dialogBody.append(el('h3', { text: `${d} (${arr.length})` }), el('div', { class: 'table-scroll' }, table));
  }
}

// ------------------------------------------------------------------ 搜索
export function initSearch(input, listEl, m, { onCity, onProv, onWonder }) {
  const items = [
    ...m.cities.map((c) => ({ kind: '도시', name: c.name, sub: m.provByCode.get(c.province_adcode)?.name || '', go: () => onCity(c) })),
    ...m.provinces.map((p) => ({ kind: '성급', name: p.name, sub: '', go: () => onProv(p) })),
    ...m.wonders.map((w) => ({ kind: '명소', name: w.name, sub: WONDER_TYPE_LABEL[w.type] || '', go: () => onWonder(w) })),
  ];
  let results = [], active = -1;
  const close = () => { listEl.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const pick = (r) => { if (!r) return; input.value = r.name; close(); input.blur(); r.go(); };
  const draw = () => {
    listEl.replaceChildren(...results.map((r, k) => el('li', {
      role: 'option', class: k === active ? 'on' : null, 'aria-selected': k === active ? 'true' : 'false',
      onpointerdown: (e) => { e.preventDefault(); pick(r); },
    }, [el('span', { class: 'kind', text: r.kind }), el('span', { text: r.name }), r.sub ? el('span', { class: 'muted small', text: r.sub }) : null])));
    listEl.hidden = !results.length;
    input.setAttribute('aria-expanded', results.length ? 'true' : 'false');
  };
  input.addEventListener('input', () => {
    const q = input.value.trim().replace(/\s+/g, '');
    if (!q) { results = []; draw(); return; }
    const score = (it) => (it.name === q ? 0 : it.name.startsWith(q) ? 1 : it.name.includes(q) ? 2 : 9);
    results = items.filter((it) => score(it) < 9).sort((a, b) => score(a) - score(b) || a.name.length - b.name.length).slice(0, 8);
    active = results.length ? 0 : -1;
    draw();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { active = Math.min(results.length - 1, active + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { pick(results[active] || results[0]); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); input.blur(); }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
}
