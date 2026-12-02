// 顾问：每位顾问给 3 条从数据里直接算出的观察，只陈述数字，不做评价。
// 每条观察 = { text, items?: [{ label, value, city?, prov?, wonder? }] }
import { WONDER_TYPE_LABEL, DISTRICT_LABEL, TERRAIN_LABEL } from './config.js';
import { isNum, fmtNum, fmtPct, fmtStat } from './util.js';

// 顾问里的数字统一格式：百分比 1 位小数，其余整数加千分位
const fmtValue = fmtStat;

// 取前 n 名；第 n 名有并列时，并列的全部列出（例如双一流 7 所的武汉、广州、成都都列出）
const topN = (arr, val, n = 5, asc = false) => {
  const sorted = arr.filter((x) => isNum(val(x))).sort((a, b) => (asc ? val(a) - val(b) : val(b) - val(a)));
  if (sorted.length <= n) return sorted;
  const cut = val(sorted[n - 1]);
  return sorted.filter((x, i) => i < n || val(x) === cut);
};

const missingNote = (arr, val, what) => {
  const k = arr.filter((x) => !isNum(val(x))).length;
  return k ? `(${what} ${k}개는 자료가 없어 제외)` : '';
};

export function computeAdvisors(m) {
  // 台湾省在 cities.json 里是全省合计的一条，不参与城市排行（省级排行里有它）
  const C = m.cities.filter((c) => c.unit_type !== 'taiwan_whole'), P = m.provinces;
  const cs = (k) => (c) => c.stats?.[k];
  const ps = (k) => (p) => p.stats?.[k];
  const cityItem = (c, v, unit) => ({ label: c.name, value: fmtValue(v, unit), city: c });
  const provItem = (p, v, unit) => ({ label: p.name, value: fmtValue(v, unit), prov: p });
  const provName = (code) => m.provByCode.get(code)?.name || code;

  // 按省统计格子
  const perProv = new Map();
  for (let i = 0; i < m.n; i++) {
    const c = m.cells[i];
    if (!c.prov) continue;
    let s = perProv.get(c.prov);
    if (!s) perProv.set(c.prov, (s = { cells: 0, land: 0, forest: 0, elevSum: 0, elevN: 0, power: 0, transport: 0, wonder: 0 }));
    s.cells++;
    if (!m.isWater(i)) s.land++;
    if (c.land === 'forest') s.forest++;
    if (isNum(c.elev_m)) { s.elevSum += c.elev_m; s.elevN++; }
    if (c.features.includes('power')) s.power++;
    if (c.features.some((f) => f === 'airport' || f === 'port' || f === 'rail_hub')) s.transport++;
  }
  for (const w of m.wonders) if (w.prov && perProv.has(w.prov)) perProv.get(w.prov).wonder++;
  const provRows = [...perProv.entries()].map(([code, s]) => ({ code, name: provName(code), prov: m.provByCode.get(code), ...s }));
  const provStatItem = (r, v, unit) => ({ label: r.name, value: fmtValue(v, unit), prov: r.prov });

  const advisors = [];

  // 1 经济
  {
    const gdpTop = topN(C, cs('gdp_yi'));
    const pcTop = topN(C, cs('gdp_per_capita_yuan'));
    const withGdp = P.filter((p) => isNum(p.stats.gdp_yi));
    const total = withGdp.reduce((a, p) => a + p.stats.gdp_yi, 0);
    const top5 = topN(withGdp, ps('gdp_yi'));
    const share = total ? (top5.reduce((a, p) => a + p.stats.gdp_yi, 0) / total) * 100 : null;
    advisors.push({ id: 'economy', name: '경제 고문', icon: '◆', obs: [
      { text: `2025년 GDP 상위 5개 도시${missingNote(C, cs('gdp_yi'), '지급 단위')}`, items: gdpTop.map((c) => cityItem(c, c.stats.gdp_yi, '억 위안')) },
      { text: `1인당 GDP 상위 5개 도시${missingNote(C, cs('gdp_per_capita_yuan'), '지급 단위')}`, items: pcTop.map((c) => cityItem(c, c.stats.gdp_per_capita_yuan, '위안')) },
      { text: `GDP 상위 5개 성급 단위의 합계는 자료가 있는 성급 단위 전체의 ${fmtPct(share)}${missingNote(P, ps('gdp_yi'), '성급 단위')}`, items: top5.map((p) => provItem(p, p.stats.gdp_yi, '억 위안')) },
    ] });
  }

  // 2 人口
  {
    const popTop = topN(C, cs('population_wan'));
    const dens = P.filter((p) => isNum(p.stats.population_wan) && isNum(p.stats.area_km2) && p.stats.area_km2 > 0)
      .map((p) => ({ p, v: (p.stats.population_wan * 10000) / p.stats.area_km2 }));
    const densTop = topN(dens, (x) => x.v);
    const urbHi = topN(P, ps('urbanization_rate'), 3);
    const urbLo = topN(P, ps('urbanization_rate'), 3, true);
    advisors.push({ id: 'population', name: '인구 고문', icon: '●', obs: [
      { text: `2025년 말 상주인구 상위 5개 도시${missingNote(C, cs('population_wan'), '지급 단위')}`, items: popTop.map((c) => cityItem(c, c.stats.population_wan, '만 명')) },
      { text: '인구 밀도 상위 5개 성급 단위(상주인구 ÷ 면적, 홍콩·마카오는 현지 통계 당국이 발표한 면적, 나머지는 DataV 경계로 계산한 비공식 면적)', items: densTop.map((x) => provItem(x.p, x.v, '명/㎢')) },
      { text: '도시화율 상위·하위 각 3개 성급 단위', items: [...urbHi, ...urbLo].map((p) => provItem(p, p.stats.urbanization_rate, '%')) },
    ] });
  }

  // 3 产业
  {
    const tert = topN(C, cs('tertiary_share'));
    const sec = topN(P, ps('secondary_share'));
    const cnt = new Map();
    for (const c of C) { const t = c.specialty?.district_type; if (t) cnt.set(t, (cnt.get(t) || 0) + 1); }
    const types = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    advisors.push({ id: 'industry', name: '산업 고문', icon: '▲', obs: [
      { text: `3차 산업 비중 상위 5개 도시${missingNote(C, cs('tertiary_share'), '지급 단위')}`, items: tert.map((c) => cityItem(c, c.stats.tertiary_share, '%')) },
      { text: '2차 산업 비중 상위 5개 성급 단위', items: sec.map((p) => provItem(p, p.stats.secondary_share, '%')) },
      { text: `공식 명단에 근거한 주요 특색이 있는 도시는 ${C.filter((c) => c.specialty).length}곳(지급 단위 ${C.length}곳 중), 가장 많은 유형`, items: types.map(([t, k]) => ({ label: DISTRICT_LABEL[t] || t, value: fmtStat(k, '개') })) },
    ] });
  }

  // 4 交通
  {
    const air = topN(C, (c) => c.facilities?.airports?.length || null);
    const portCities = C.filter((c) => (c.facilities?.ports?.length || 0) > 0);
    const portByProv = new Map();
    for (const c of portCities) portByProv.set(c.province_adcode, (portByProv.get(c.province_adcode) || 0) + 1);
    const pp = [...portByProv.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const tr = topN(provRows, (r) => r.transport || null);
    advisors.push({ id: 'transport', name: '교통 고문', icon: '◇', obs: [
      { text: '공항이 가장 많은 도시', items: air.map((c) => cityItem(c, c.facilities.airports.length, '개')) },
      { text: `항만 물동량 통계가 있는 도시는 ${portCities.length}곳(교통운수부 2025년 항만 통계 + 홍콩·마카오 통계, 도시 단위이며 항만 수가 아님), 성급 단위별 상위 5개(타이완성은 통계 제외)`, items: pp.map(([code, k]) => ({ label: provName(code), value: fmtStat(k, '개'), prov: m.provByCode.get(code) })) },
      { text: '교통 시설 격자(공항 / 항만 / 팔종팔횡 노드)가 가장 많은 5개 성급 단위', items: tr.map((r) => provStatItem(r, r.transport, '격자')) },
    ] });
  }

  // 5 能源：省级装机、核电、特大水电（都来自设施表，不用格子数）
  {
    const pf = (k) => (p) => p.facilities?.[k];
    const cap = topN(P, pf('power_capacity_mw'));
    const nukeProv = topN(P, (p) => p.facilities?.nuclear_plants || null);
    const marks = m.energyMarks || [];
    const nItems = marks.filter((g) => g.kind === 'nuclear').reduce((a, g) => a + g.items.length, 0);
    const nCap = marks.filter((g) => g.kind === 'nuclear').reduce((a, g) => a + g.capacity_mw, 0);
    const hydro = marks.filter((g) => g.kind === 'hydro_mega').flatMap((g) => g.items).sort((a, b) => (b.capacity_mw || 0) - (a.capacity_mw || 0));
    const cityOfPlant = (name) => C.find((c) => (c.facilities?.mega_hydro || []).some((x) => (m.plantName?.get(x) || x) === name)) || null;
    advisors.push({ id: 'energy', name: '에너지 고문', icon: '⚡', obs: [
      { text: '대형 발전소(≥300MW) 설비 합계가 가장 많은 5개 성급 단위(WRI 데이터베이스 약 2019~2020년 기준에, 공식 자료로 2025년 가동 원전과 우둥더·바이허탄 등 초대형 수력 6곳을 갱신. 2021년 이후 신설 발전소와 대부분의 풍력·태양광·분산 전원은 제외되어 각 성의 전체 발전 설비가 아님)', items: cap.map((p) => provItem(p, p.facilities.power_capacity_mw, 'MW')) },
      { text: `2025년 가동 원전 ${nItems}기, 합계 약 ${fmtNum(nCap)} MW, 성급 단위별 집계`, items: nukeProv.map((p) => provItem(p, p.facilities.nuclear_plants, '기')) },
      { text: `설비 ≥5GW 초대형 수력발전소 ${hydro.length}기, 설비 순. 기준: 전부 가동 중인 현재 설비이며 운영사 공식 수치(창장전력, 싼샤그룹, 윈난성 정부) 사용, 증설 계획 중 미가동분은 제외해 룽탄(현재 4,900 MW, 계획 6,300 MW)은 포함되지 않음`, items: hydro.map((e) => { const c = cityOfPlant(e.name); return { label: e.name, value: fmtValue(e.capacity_mw, 'MW'), city: c || undefined }; }) },
    ] });
  }

  // 6 科教
  {
    const uni = topN(C, (c) => c.facilities?.universities);
    const ug = topN(C, (c) => c.facilities?.universities_undergrad);
    const dfc = topN(C, (c) => c.facilities?.double_first_class || null);
    const col = topN(P, ps('college_per_100k'));
    advisors.push({ id: 'science', name: '과학·교육 고문', icon: '■', obs: [
      { text: '일반 고등교육기관(본과+고등직업 전문) 상위 5개 도시(교육부 2026년 명단, 명단의 "소재지" 기준, 성인대학 제외, 타이완성은 명단에 없음)', items: uni.map((c) => cityItem(c, c.facilities.universities, '곳')) },
      { text: '본과 대학이 가장 많은 5개 도시(같은 명단)', items: ug.map((c) => cityItem(c, c.facilities.universities_undergrad, '곳')) },
      { text: '제2차 쌍일류 건설 대학이 가장 많은 5개 도시(2022년 명단 147곳 중 군 계열 3곳은 교육부 일반 대학 명단에 없어 도시에 포함하지 않음)', items: dfc.map((c) => cityItem(c, c.facilities.double_first_class, '곳')) },
      { text: `인구 10만 명당 대졸자 수 상위 5개 성급 단위${missingNote(P, ps('college_per_100k'), '성급 단위')}`, items: col.map((p) => provItem(p, p.stats.college_per_100k, '명')) },
    ] });
  }

  // 7 文旅
  {
    const wp = topN(provRows, (r) => r.wonder || null);
    const byType = new Map();
    for (const w of m.wonders) byType.set(w.type, (byType.get(w.type) || 0) + 1);
    const heritage = m.wonders.filter((w) => w.type === 'world_heritage').sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).slice(0, 5);
    advisors.push({ id: 'culture', name: '문화관광 고문', icon: '★', obs: [
      { text: '명소가 가장 많은 5개 성급 단위', items: wp.map((r) => provStatItem(r, r.wonder, '곳')) },
      { text: `전체 명소 ${m.wonders.length}곳의 유형별 집계`, items: [...byType.entries()].map(([t, k]) => ({ label: WONDER_TYPE_LABEL[t] || t, value: fmtStat(k, '곳') })) },
      { text: '세계유산 명소 선정 규칙 상위 5개', items: heritage.map((w) => ({ label: w.name, value: `${w.rank ?? '—'}위`, wonder: w })) },
    ] });
  }

  // 8 生态
  {
    const forest = topN(provRows.filter((r) => r.land >= 5), (r) => r.forest / r.land);
    const elev = topN(provRows.filter((r) => r.elevN), (r) => r.elevSum / r.elevN);
    const landCells = m.cells.filter((c, i) => c.prov && !m.isWater(i));
    const byT = new Map();
    for (const c of landCells) byT.set(c.terrain, (byT.get(c.terrain) || 0) + 1);
    const tt = [...byT.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    advisors.push({ id: 'ecology', name: '생태 고문', icon: '❖', obs: [
      { text: '산림 격자 비율 상위 5개 성급 단위(격자마다 가장 많은 지표 유형으로 계산하므로 산림 피복률과 다름)', items: forest.map((r) => provStatItem(r, (r.forest / r.land) * 100, '%')) },
      { text: '평균 고도 상위 5개 성급 단위', items: elev.map((r) => provStatItem(r, r.elevSum / r.elevN, 'm')) },
      { text: `전체 육지 격자 ${fmtNum(landCells.length)}개 중 비중이 가장 높은 지형`, items: tt.map(([t, k]) => ({ label: TERRAIN_LABEL[t] || t, value: `${fmtPct((k / landCells.length) * 100)}` })) },
    ] });
  }

  // 9 城市群
  {
    const agg = new Map();
    for (const c of C) for (const cl of c.clusters || []) {
      let a = agg.get(cl);
      if (!a) agg.set(cl, (a = { name: cl, n: 0, gdp: 0, pop: 0 }));
      a.n++;
      if (isNum(c.stats.gdp_yi)) a.gdp += c.stats.gdp_yi;
      if (isNum(c.stats.population_wan)) a.pop += c.stats.population_wan;
    }
    const rows = [...agg.values()];
    const byN = topN(rows, (r) => r.n, 3);
    const byG = topN(rows, (r) => r.gdp, 3);
    const inCl = C.filter((c) => c.clusters?.length && isNum(c.stats.gdp_yi));
    const allG = C.filter((c) => isNum(c.stats.gdp_yi)).reduce((a, c) => a + c.stats.gdp_yi, 0);
    const shareG = allG ? (inCl.reduce((a, c) => a + c.stats.gdp_yi, 0) / allG) * 100 : null;
    advisors.push({ id: 'clusters', name: '도시군 고문', icon: '⬢', obs: [
      { text: '수록 도시가 가장 많은 3개 도시군', items: byN.map((r) => ({ label: r.name, value: fmtStat(r.n, '개 도시') })) },
      { text: '도시 GDP 합계가 가장 높은 3개 도시군', items: byG.map((r) => ({ label: r.name, value: fmtValue(r.gdp, '억 위안') })) },
      { text: `도시군에 속한 도시의 GDP 합계가 자료가 있는 전체 도시의 ${fmtPct(shareG)}(${inCl.length}개 도시)` },
    ] });
  }

  return advisors;
}
