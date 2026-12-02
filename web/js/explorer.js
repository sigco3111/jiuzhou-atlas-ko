// 探索器：地级市排行表 + 双指标散点图（SVG，viewBox 宽度跟随容器）。
import { METRIC_LABEL } from './config.js';
import { el, svgEl, isNum, fmtValue, fmtShare, niceTicks, fmtCompact, derivedFields } from './util.js';

const MIN_COVER = 10; // 发布单元少于这个数的指标不做城市排行（例如第一、二产业占比只有直辖市和港澳有）
const fmtMetric = (met, v) => (/_share$/.test(met.key) ? fmtShare(v) : fmtValue(v, met.unit === '%' ? '%' : ''));

export function cityMetrics(cities) {
  const stats = new Set(), fac = new Set();
  for (const c of cities) {
    for (const [k, v] of Object.entries(c.stats || {})) if (isNum(v)) stats.add(k);
    for (const [k, v] of Object.entries(c.facilities || {})) if (isNum(v) || Array.isArray(v)) fac.add(k);
  }
  const list = [];
  for (const k of stats) list.push({ key: `stats.${k}`, get: (c) => c.stats?.[k], est: (c) => derivedFields(c).has(k), ...(METRIC_LABEL[k] || { label: k, unit: '' }) });
  for (const k of fac) {
    list.push({
      key: `fac.${k}`,
      get: (c) => { const v = c.facilities?.[k]; return Array.isArray(v) ? v.length : v; },
      est: () => false,
      ...(METRIC_LABEL[k] || { label: k, unit: '' }),
    });
  }
  return list;
}

export class Explorer {
  constructor(model, { onPick }) {
    this.m = model;
    this.onPick = onPick;
    // 台湾省在 cities.json 里是全省合计，不放进城市排行与散点
    this.cities = model.cities.filter((c) => c.unit_type !== 'taiwan_whole');
    const all = cityMetrics(this.cities);
    const cover = (mt) => this.cities.filter((c) => isNum(mt.get(c))).length;
    this.metrics = all.filter((mt) => cover(mt) >= MIN_COVER);
    this.sparse = all.filter((mt) => cover(mt) < MIN_COVER).map((mt) => `${mt.label}(${cover(mt)}개 단위)`);
    for (const mt of this.metrics) mt.n = cover(mt);
    this.state = { rank: 'stats.gdp_yi', prov: '', x: 'stats.population_wan', y: 'stats.gdp_per_capita_yuan', logX: true, logY: false, sel: null };
    if (!this.metrics.find((m) => m.key === this.state.rank)) this.state.rank = this.metrics[0]?.key;
    if (!this.metrics.find((m) => m.key === this.state.x)) this.state.x = this.metrics[0]?.key;
    if (!this.metrics.find((m) => m.key === this.state.y)) this.state.y = this.metrics[1]?.key || this.metrics[0]?.key;
  }

  metric(key) { return this.metrics.find((m) => m.key === key); }

  render(body) {
    body.replaceChildren();
    const s = this.state;
    const select = (val, onChange, opts) => {
      const sel = el('select', { title: opts.find(([v]) => v === val)?.[1] || '', onchange: (e) => { e.target.title = e.target.selectedOptions[0]?.text || ''; onChange(e.target.value); } },
        opts.map(([v, t]) => el('option', { value: v, text: t, selected: v === val })));
      return sel;
    };
    const metOpts = this.metrics.map((m) => [m.key, m.unit ? `${m.label}(${m.unit})` : m.label]);
    const provOpts = [['', '전체 성급 단위'], ...this.m.provinces.filter((p) => p.adcode !== '710000').map((p) => [p.adcode, p.name])];

    // ------- 排行
    this.tableWrap = el('div', { class: 'table-wrap' });
    body.append(
      el('section', { class: 'exp-block' }, [
        el('h3', { text: '지급 단위 순위(직할시, 홍콩·마카오 포함)' }),
        el('div', { class: 'exp-ctl' }, [
          el('label', {}, ['지표', select(s.rank, (v) => { s.rank = v; this.renderTable(); }, metOpts)]),
          el('label', {}, ['범위', select(s.prov, (v) => { s.prov = v; this.renderTable(); }, provOpts)]),
        ]),
        this.tableWrap,
      ]),
    );
    // ------- 散点
    this.scatterWrap = el('div', { class: 'scatter-wrap' });
    this.scatterTip = el('div', { class: 'scatter-tip', hidden: true });
    const logBox = (axis) => el('label', { class: 'chk' }, [
      el('input', { type: 'checkbox', checked: s[`log${axis}`], onchange: (e) => { s[`log${axis}`] = e.target.checked; this.renderScatter(); } }), '로그',
    ]);
    body.append(
      el('section', { class: 'exp-block' }, [
        el('h3', { text: '2지표 산점도' }),
        el('div', { class: 'exp-ctl' }, [
          el('label', {}, ['가로축', select(s.x, (v) => { s.x = v; this.renderScatter(); }, metOpts)]), logBox('X'),
        ]),
        el('div', { class: 'exp-ctl' }, [
          el('label', {}, ['세로축', select(s.y, (v) => { s.y = v; this.renderScatter(); }, metOpts)]), logBox('Y'),
        ]),
        el('div', { class: 'scatter-host' }, [this.scatterWrap, this.scatterTip]),
        el('ul', { class: 'scatter-legend' }, [
          el('li', {}, [el('i', { class: 'dot' }), '점 하나가 지급 단위 하나입니다(두 지표 모두 자료가 있는 경우만 표시)']),
          el('li', {}, [el('i', { class: 'dot on' }), '현재 선택한 단위']),
        ]),
        el('p', { class: 'hint', text: '마우스를 올리면 두 지표 값이 보입니다. 표의 행이나 점을 누르면 지도가 해당 도시로 이동해 강조하고, 도시 아이콘을 한 번 더 누르면 상세가 열립니다.' }),
      ]),
    );
    this.renderTable();
    if (this.ro) this.ro.disconnect();
    this.ro = new ResizeObserver(() => this.renderScatter());
    this.ro.observe(this.scatterWrap);
  }

  select(city) {
    this.state.sel = city?.adcode || null;
    this.tableWrap?.querySelectorAll('tr[data-code]').forEach((tr) => tr.classList.toggle('on', tr.dataset.code === this.state.sel));
    this.scatterWrap?.querySelectorAll('circle[data-code]').forEach((c) => c.classList.toggle('on', c.dataset.code === this.state.sel));
    // 只滚动表格自身，不带动整个面板
    const on = this.tableWrap?.querySelector('tr.on');
    if (on) {
      const wrap = this.tableWrap, head = wrap.querySelector('thead')?.offsetHeight || 0;
      const top = on.offsetTop, bottom = top + on.offsetHeight;
      if (top - head < wrap.scrollTop) wrap.scrollTop = top - head;
      else if (bottom > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = bottom - wrap.clientHeight;
    }
  }

  renderTable() {
    const s = this.state, met = this.metric(s.rank);
    if (!met) return;
    const rows = this.cities.filter((c) => !s.prov || c.province_adcode === s.prov);
    const ok = rows.filter((c) => isNum(met.get(c))).sort((a, b) => met.get(b) - met.get(a));
    const miss = rows.length - ok.length;
    const tbody = el('tbody');
    let rankNo = 0;
    ok.forEach((c, k) => {
      // 同值并列同一名次（如 7、7、7 都是第 4），下一名跳号
      if (k === 0 || met.get(c) !== met.get(ok[k - 1])) rankNo = k + 1;
      const tr = el('tr', { 'data-code': c.adcode, class: c.adcode === s.sel ? 'on' : null, tabindex: 0 }, [
        el('td', { class: 'num', text: String(rankNo) }),
        el('td', { text: c.name, title: c.name }),
        el('td', { class: 'muted', text: provCol(this.m, c), title: provCol(this.m, c) }),
        el('td', { class: 'num', text: (met.est(c) ? '≈' : '') + fmtMetric(met, met.get(c)) }),
      ]);
      const pick = () => { this.select(c); this.onPick(c); };
      tr.addEventListener('click', pick);
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
      tbody.append(tr);
    });
    const table = el('table', { class: 'rank' }, [
      el('thead', {}, el('tr', {}, [el('th', { text: '#' }), el('th', { text: '지역' }), el('th', { text: '소속 성급 단위' }), el('th', { class: 'num', text: met.unit ? `${met.label} (${met.unit})` : met.label, title: met.unit ? `${met.label} (${met.unit})` : met.label })])),
      tbody,
    ]);
    const nEst = ok.filter((c) => met.est(c)).length;
    const notes = [];
    notes.unshift(`전국 ${met.n}개 단위가 이 지표를 발표했습니다`);
    if (miss) notes.push(`선택한 범위에는 이 지표가 없는 단위가 ${miss}개 더 있습니다('결측'으로 표시된 것은 목록에서 제외)`);
    if (nEst) notes.push(`≈ 표시가 붙은 ${nEst}개는 공보의 다른 수치로 추산한 값입니다`);
    notes.push('직할시와 홍콩·마카오 특별행정구는 한 단위로 계산하며, 타이완성은 성 전체 합계라 도시 순위에서 제외합니다');
    if (this.sparse.length) notes.push(`${this.sparse.join(', ')}은(는) 발표한 단위가 너무 적어 도시 순위를 만들지 않으니 성급 시각으로 확인하세요`);
    const empty = ok.length ? null : el('p', { class: 'empty', text: `선택한 범위에 "${met.label}"을(를) 발표한 단위가 없습니다. 다른 지표를 고르거나 범위를 전체 성급 단위로 되돌리세요.` });
    this.tableWrap.replaceChildren(empty || table, el('p', { class: 'hint', text: notes.join('; ') + '.' }));
  }

  renderScatter() {
    const host = this.scatterWrap;
    if (!host || !host.isConnected) return;
    const s = this.state;
    const mx = this.metric(s.x), my = this.metric(s.y);
    if (!mx || !my) return;
    const W = Math.max(240, Math.floor(host.clientWidth || 300));
    const H = Math.round(Math.min(340, Math.max(220, W * 0.78)));
    // 刻度用紧凑写法（20万、1.5千），左边距按最长纵轴刻度留足，纵轴标题不会压到刻度
    const pad = { l: 52, r: 12, t: 10, b: 38 };
    const tickTxt = (v) => fmtCompact(v);
    const pts = this.cities.map((c) => ({ c, x: mx.get(c), y: my.get(c) }))
      .filter((p) => isNum(p.x) && isNum(p.y) && (!s.logX || p.x > 0) && (!s.logY || p.y > 0));
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', 'aria-label': `${mx.label}과(와) ${my.label} 산점도` });
    if (!pts.length) {
      svg.append(svgEl('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'ax-label', text: s.logX || s.logY ? '로그 축은 0보다 큰 값만 그릴 수 있으며 두 지표가 모두 0보다 큰 단위가 없습니다. "로그"를 해제하고 다시 보세요' : '두 지표를 모두 가진 도시가 없습니다' }));
      host.replaceChildren(svg);
      return;
    }
    const ext = (arr, log) => {
      let lo = Math.min(...arr), hi = Math.max(...arr);
      if (log) { lo = Math.log10(lo); hi = Math.log10(hi); }
      if (hi === lo) { hi += 1; lo -= 1; }
      const m = (hi - lo) * 0.05;
      return [lo - m, hi + m];
    };
    const [x0, x1] = ext(pts.map((p) => p.x), s.logX);
    const [y0, y1] = ext(pts.map((p) => p.y), s.logY);
    const ticks = (lo, hi, log) => (log ? niceTicks(10 ** lo, 10 ** hi, 4, true) : niceTicks(lo, hi, 4));
    const yTicks = ticks(y0, y1, s.logY);
    const textW = (t) => [...t].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 10.5 : 6.3), 0); // 10.5px 字号的估算宽度
    pad.l = Math.max(44, Math.ceil(24 + 6 + Math.max(0, ...yTicks.map((v) => textW(tickTxt(v))))));
    const sx = (v) => pad.l + (((s.logX ? Math.log10(v) : v) - x0) / (x1 - x0)) * (W - pad.l - pad.r);
    const sy = (v) => H - pad.b - (((s.logY ? Math.log10(v) : v) - y0) / (y1 - y0)) * (H - pad.t - pad.b);
    const g = svgEl('g', { class: 'axes' });
    for (const v of ticks(x0, x1, s.logX)) {
      const x = sx(v);
      if (x < pad.l - 1 || x > W - pad.r + 1) continue;
      g.append(svgEl('line', { x1: x, x2: x, y1: pad.t, y2: H - pad.b, class: 'grid' }));
      g.append(svgEl('text', { x, y: H - pad.b + 14, 'text-anchor': 'middle', class: 'tick', text: tickTxt(v) }));
    }
    for (const v of yTicks) {
      const y = sy(v);
      if (y < pad.t - 1 || y > H - pad.b + 1) continue;
      g.append(svgEl('line', { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: 'grid' }));
      g.append(svgEl('text', { x: pad.l - 6, y: y + 4, 'text-anchor': 'end', class: 'tick', text: tickTxt(v) }));
    }
    g.append(svgEl('text', { x: (pad.l + W - pad.r) / 2, y: H - 6, 'text-anchor': 'middle', class: 'ax-label', text: `${mx.label}${mx.unit ? ` (${mx.unit})` : ''}${s.logX ? '· 로그' : ''}` }));
    g.append(svgEl('text', { x: 12, y: (pad.t + H - pad.b) / 2, 'text-anchor': 'middle', class: 'ax-label', transform: `rotate(-90 12 ${(pad.t + H - pad.b) / 2})`, text: `${my.label}${my.unit ? ` (${my.unit})` : ''}${s.logY ? '· 로그' : ''}` }));
    svg.append(g);
    const dots = svgEl('g', { class: 'dots' });
    for (const p of pts) {
      const dot = svgEl('circle', { cx: sx(p.x).toFixed(1), cy: sy(p.y).toFixed(1), r: 4, 'data-code': p.c.adcode, class: p.c.adcode === s.sel ? 'on' : null, tabindex: 0 });
      dot.addEventListener('pointerenter', () => {
        this.scatterTip.hidden = false;
        const fv = (mt, v, c) => `${mt.est(c) ? '≈' : ''}${/_share$/.test(mt.key) ? fmtShare(v) : fmtValue(v, mt.unit)}`;
        this.scatterTip.replaceChildren(
          el('strong', { text: p.c.name }), el('span', { class: 'muted', text: ` · ${provCol(this.m, p.c)}` }),
          el('div', { text: `${mx.label}: ${fv(mx, p.x, p.c)}` }),
          el('div', { text: `${my.label}: ${fv(my, p.y, p.c)}` }),
          ...((mx.est(p.c) || my.est(p.c)) ? [el('div', { class: 'muted', text: '≈ 는 공보의 다른 수치로 추산한 값' })] : []),
        );
        const r = dot.getBoundingClientRect(), hr = host.parentElement.getBoundingClientRect();
        const tw = this.scatterTip.offsetWidth, th = this.scatterTip.offsetHeight;
        let left = r.left - hr.left + 10, top = r.top - hr.top - th - 6;
        if (left + tw > hr.width) left = r.left - hr.left - tw - 6;
        if (top < 0) top = r.bottom - hr.top + 6;
        this.scatterTip.style.left = `${Math.max(0, left)}px`;
        this.scatterTip.style.top = `${Math.max(0, top)}px`;
      });
      dot.addEventListener('pointerleave', () => { this.scatterTip.hidden = true; });
      dot.addEventListener('click', () => { this.select(p.c); this.onPick(p.c); });
      dots.append(dot);
    }
    svg.append(dots);
    host.replaceChildren(svg);
    // 选中点置顶
    const on = dots.querySelector('circle.on');
    if (on) dots.append(on);
  }
}

/** 所在省级单元一栏：直辖市、特区自身就是省级单元，不重复写名字 */
function provCol(m, c) {
  if (c.unit_type === 'sar_whole') return '특별행정구';
  if (c.unit_type === 'municipality_whole') return '직할시';
  return m.provByCode.get(c.province_adcode)?.name || '';
}
