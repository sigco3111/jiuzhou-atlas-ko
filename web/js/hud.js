// 国情资源栏：顶部一条真实汇总数字（全部从已载入的数据算，不手写），点一项切到对应视角。
import { el, isNum, fmtNum } from './util.js';
import { iconCanvas, drawCoin, drawPerson, drawEmblem, drawBadge, drawDistrict } from './glyphs.js';
import { drawGlyph } from './map.js';
import { infoIcon } from './ui.js';

const sum = (arr, f) => arr.reduce((a, x) => a + (isNum(f(x)) ? f(x) : 0), 0);

export function computeResources(m) {
  const P = m.provinces;
  const isHMT = (p) => ['710000', '810000', '820000'].includes(p.adcode);
  const pop = sum(P, (p) => p.stats.population_wan);
  const pop31 = sum(P.filter((p) => !isHMT(p)), (p) => p.stats.population_wan);
  const gdp = sum(P, (p) => p.stats.gdp_yi);
  const gdp31 = sum(P.filter((p) => !isHMT(p)), (p) => p.stats.gdp_yi);
  const nProv = P.length;
  const n31 = P.filter((p) => !isHMT(p)).length;
  const cities = m.cities.filter((c) => c.unit_type !== 'taiwan_whole');
  const clusters = new Set(cities.flatMap((c) => c.clusters || []));
  const tierOf = new Map();
  for (const c of cities) for (const d of c.clusters_detail || []) if (d.name && !tierOf.has(d.name)) tierOf.set(d.name, d.tier || '등급 미표기');
  const tierCount = {};
  for (const t of tierOf.values()) tierCount[t] = (tierCount[t] || 0) + 1;
  const clusterTiers = Object.entries(tierCount).map(([t, k]) => `${t} ${k}개`).join(', ');
  const UT = { prefecture: '지급', municipality_whole: '직할시', sar_whole: '특별행정구', province_direct_county: '성 직할 현급', bingtuan_city: '병단 사시' };
  const utCount = {};
  for (const c of cities) utCount[c.unit_type] = (utCount[c.unit_type] || 0) + 1;
  const unitBreak = Object.entries(utCount).map(([t, k]) => `${UT[t] || t} ${k}개`).join(', ');
  const specs = cities.reduce((a, c) => a + (c.specialties?.length || (c.specialty ? 1 : 0)), 0);
  const specCities = cities.filter((c) => c.specialties?.length || c.specialty).length;
  const uniP = P.filter((p) => !isHMT(p));
  const uni = sum(uniP, (p) => p.facilities?.universities);
  const uniUg = sum(uniP, (p) => p.facilities?.universities_undergrad);
  const uniVoc = sum(uniP, (p) => p.facilities?.universities_vocational);
  const uniHkmo = sum(P.filter((p) => p.adcode === '810000' || p.adcode === '820000'), (p) => p.facilities?.universities);
  const capMw = sum(P, (p) => p.facilities?.power_capacity_mw);
  const wonderTypes = new Set(m.wonders.map((w) => w.type)).size;
  return [
    { key: 'pop', lens: 'pop_density', label: '인구', value: `${(pop / 10000).toFixed(2)} 억`,
      icon: (c, x, y) => drawPerson(c, x, y, 6.5, '#b9c6d6'),
      tip: `성급 단위 ${nProv}개의 ${m.year || 2025}년 말 인구 합계는 ${fmtNum(pop)}만 명(타이완성은 호적 인구, 나머지는 상주인구)이며, ${n31}개 성·자치구·직할시 합계는 ${fmtNum(pop31)}만 명입니다. 자원 막대는 성급 단위 ${nProv}개의 합계이고, 다른 곳에 나오는 "${n31}개 성 합계"는 타이완성, 홍콩, 마카오를 포함하지 않습니다. 누르면 인구 밀도 시각으로 전환합니다.` },
    { key: 'gdp', lens: 'gdp_density', label: 'GDP', value: `${(gdp / 10000).toFixed(1)} 조 위안`, gold: true,
      icon: (c, x, y) => drawCoin(c, x, y, 6.5),
      tip: `성급 단위 ${nProv}개의 ${m.year || 2025}년 GDP 합계는 ${fmtNum(gdp)}억 위안(홍콩·마카오·타이완은 각 통계기관이 발표한 연평균 환율로 위안화 환산)이며, ${n31}개 성·자치구·직할시 합계는 ${fmtNum(gdp31)}억 위안(타이완성, 홍콩, 마카오 제외)입니다. 성급 수치를 더한 값은 국가통계국이 발표한 전국 수치와 다를 수 있습니다. 누르면 GDP 밀도 시각으로 전환합니다.` },
    { key: 'cities', lens: 'clusters', label: '도시', value: `${cities.length}`,
      icon: (c, x, y) => drawEmblem(c, x, y + 0.5, 5.2, 'large', false),
      tip: `지도 통계 단위 ${cities.length}개: ${unitBreak}(타이완성은 성 전체 합계라 제외). 이 중 ${cities.filter((c) => c.clusters?.length).length}개가 이 페이지에 수록된 도시군 ${clusters.size}개(${clusterTiers})에 속합니다. 누르면 도시군 시각으로 전환합니다.` },
    { key: 'wonders', lens: 'wonders', label: '명소', value: `${m.wonders.length}`,
      icon: (c, x, y) => drawBadge(c, 'world_heritage', x, y, 6, false, false),
      tip: `${wonderTypes}개 유형 총 ${m.wonders.length}곳: 세계유산, 5A 관광지, 국립공원, 명문대, 초대형 공정. 선정 규칙은 명소 패널을 참조하세요. 누르면 명소 시각으로 전환합니다.` },
    { key: 'spec', lens: 'specialty', label: '특색 지구', value: `${specs}`,
      icon: (c, x, y) => drawDistrict(c, '전자 도시', x, y, 7),
      tip: `${specCities}개 도시에 공식 명단에 근거한 특색이 있으며 총 ${specs}건입니다(한 도시에 여러 건 가능). 누르면 특색 지구 시각으로 전환합니다.` },
    { key: 'uni', lens: 'universities', label: '대학', value: `${fmtNum(uni)}곳`,
      icon: (c, x, y) => drawGlyph(c, 'university', x, y, 5.5),
      tip: `교육부 《전국 일반 고등학교 명단》(2026년 6월 17일 기준) 총 ${fmtNum(uni)}곳: 본과 ${fmtNum(uniUg)}곳, 고등직업(전문) ${fmtNum(uniVoc)}곳이며 성인대학 244곳은 제외입니다. 이 명단에는 홍콩·마카오·타이완이 없어 지도와 도시 패널에는 교육부 홍콩·마카오 대학 명단에 따라 홍콩·마카오 ${fmtNum(uniHkmo)}곳을 따로 넣었고 타이완성은 결측입니다. 누르면 대학 시각으로 전환합니다.` },
    { key: 'power', lens: 'energy', label: '대형 발전소 설비', value: `${fmtNum(capMw / 1000)} GW`,
      icon: (c, x, y) => drawGlyph(c, 'power', x, y, 6),
      tip: `설비 ≥300MW 발전소의 합계는 ${fmtNum(capMw)} MW입니다(WRI 데이터베이스 약 2019~2020년 기준이며, 공식 자료로 2025년 가동 원전과 우둥더·바이허탄 등 초대형 수력 6곳을 갱신. 2021년 이후 신설 발전소와 대부분의 풍력·태양광·분산 전원은 제외). 이 수치는 전국 발전 설비가 아닙니다. 국가에너지국은 2025년 말 전국 발전 설비를 약 38.9억 kW(약 3,890 GW)로 발표했으며 이 페이지의 합계는 그 약 3분의 1입니다. 누르면 에너지 시각으로 전환합니다.` },
  ];
}

export function renderResourceBar(host, m, { onLens, hasLens }) {
  const items = computeResources(m);
  host.replaceChildren();
  const btns = [];
  for (const it of items) {
    const can = hasLens(it.lens);
    const b = el('button', {
      type: 'button', class: `res${it.gold ? ' gold' : ''}`, 'data-lens': it.lens, disabled: !can,
      'aria-label': `${it.label} ${it.value}, 해당 시각으로 전환`,
      onclick: () => onLens(it.lens),
    }, [iconCanvas(16, it.icon, 'res-icon'), el('span', { class: 'res-label', text: it.label }), el('strong', { class: 'res-val', text: it.value })]);
    btns.push(b);
    host.append(el('div', { class: 'res-item' }, [b, infoIcon(it.tip, it.label)]));
  }
  return {
    setActive(lensId) { for (const b of btns) b.classList.toggle('on', b.dataset.lens === lensId); },
  };
}
