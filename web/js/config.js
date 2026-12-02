// 作品名与全局常量集中在这里，改名只改这一处。
export const APP_TITLE = '구주도감(九州圖鑑)';
export const APP_SUBTITLE = '중국 공개 통계 데이터를 한 장의 전략 게임 지도에 펼쳤습니다';
export const DATA_BASE = './data/';

// 城市标签按缩放分层显示的阈值（单位：屏幕像素/公里）
export const TIER_MIN_ZOOM = { megacity: 0, large: 0.22, medium: 0.45, small: 0.9 };
export const TIER_LABEL = { megacity: '초대형 도시', large: '대도시', medium: '중형 도시', small: '소도시' };

export const TERRAIN_LABEL = {
  plains: '평원', hills: '구릉', mountains: '산지', plateau: '고원', desert: '사막', grassland: '초원',
  forest: '삼림', wetland: '습지', snow: '빙설', urban: '도시', island: '도서', water: '수역', coast: '근해',
};
export const LAND_LABEL = {
  cropland: '경작지', forest: '산림', grassland: '초지', shrub: '관목', bare: '나지', snow: '빙설',
  water: '수체', wetland: '습지', urban: '도시',
};
export const FEATURE_META = {
  airport: { label: '공항', color: '#9ec5ff' },
  port: { label: '항만', color: '#62d0d6' },
  rail_hub: { label: '팔종팔횡 노드', color: '#f0a35e' },
  power: { label: '발전소', color: '#ffd25e' },
  university: { label: '대학', color: '#c9a4ff' },
  nuclear: { label: '원전', color: '#9be8b4' },
  hydro_mega: { label: '초대형 수력', color: '#7cc4f2' },
  wonder: { label: '명소', color: '#ffcf5a' },
};
export const WONDER_TYPE_LABEL = {
  world_heritage: '세계유산', scenic_5a: '5A 관광지', national_park: '국립공원', university: '명문대', mega_project: '초대형 공정',
};
export const DISTRICT_LABEL = {
  tech: '과학기술 지구', industry: '제조 지구', port: '항만 지구', finance: '금융 지구', energy: '에너지 지구', tourism: '문화관광 지구',
  agri: '농업 지구', trade: '상업 지구', hub: '허브 지구',
};
export const DISTRICT_COLOR = {
  tech: '#6fa3d6', industry: '#c58b5b', port: '#4fb3bf', finance: '#d6b04a', energy: '#c9675a',
  tourism: '#8dbb68', agri: '#b0b36a', trade: '#b48dc4', hub: '#9aa6b3',
};

// 城市指标的中文名（探索器、面板共用）；未列出的字段直接显示字段名
export const METRIC_LABEL = {
  population_wan: { label: '상주인구', unit: '만 명' },
  gdp_yi: { label: 'GDP', unit: '억 위안' },
  gdp_per_capita_yuan: { label: '1인당 GDP', unit: '위안' },
  tertiary_share: { label: '3차 산업 비중', unit: '%' },
  secondary_share: { label: '2차 산업 비중', unit: '%' },
  primary_share: { label: '1차 산업 비중', unit: '%' },
  urbanization_rate: { label: '도시화율', unit: '%' },
  disposable_income_per_capita_yuan: { label: '1인당 가처분소득', unit: '위안' },
  college_per_100k: { label: '대졸 인구', unit: '명/10만 명' },
  area_km2: { label: '면적', unit: '㎢' },
  universities: { label: '대학 수(본과+고등직업 전문)', unit: '곳' },
  universities_undergrad: { label: '본과 대학 수', unit: '곳' },
  universities_vocational: { label: '고등직업(전문) 학교 수', unit: '곳' },
  double_first_class: { label: '쌍일류 대학 수', unit: '곳' },
  airports: { label: '공항 수', unit: '개' },
  ports: { label: '항만 통계 항목 수', unit: '건' },
  power_plants: { label: '대형 발전소 수(≥300MW)', unit: '기' },
  power_capacity_mw: { label: '대형 발전소 설비', unit: 'MW' },
  nuclear: { label: '가동 원전', unit: '기' },
  mega_hydro: { label: '초대형 수력발전소', unit: '기' },
  rd_intensity_pct: { label: 'R&D 투자 강도', unit: '%' },
  hightech_mfg_share_of_industry_pct: { label: '첨단 제조업의 규모 이상 공업 비중', unit: '%' },
  hightech_enterprises: { label: '첨단기술기업 수', unit: '곳' },
  finance_share_of_gdp_pct: { label: '금융업 부가가치 비중', unit: '%' },
  industry_share_of_gdp_pct: { label: '공업 부가가치 비중', unit: '%' },
  info_software_share_of_gdp_pct: { label: '정보·소프트웨어업 부가가치 비중', unit: '%' },
};

// 特色城区（cities.json 的 district_type 为中文类别）：颜色＝类别，glyph＝徽标里的几何符号
export const DISTRICT_META = {
  '제조 거점': { color: '#c58b5b', glyph: 'gear' },
  '전자 도시': { color: '#5b8ff9', glyph: 'chip' },
  '항만 허브': { color: '#3fb6c1', glyph: 'anchor' },
  '자동차 도시': { color: '#e8684a', glyph: 'wheel' },
  '상업 물류': { color: '#b48dc4', glyph: 'crate' },
  '에너지 기지': { color: '#e6c65c', glyph: 'bolt' },
  '항공우주': { color: '#a3a8f0', glyph: 'rocket' },
  '대학 도시': { color: '#8dc26a', glyph: 'book' },
  '과학기술 단지': { color: '#d980c8', glyph: 'orbit' },
  '화학 기지': { color: '#b0a089', glyph: 'flask' },
  '금융 중심': { color: '#d9b44a', glyph: 'stack' },
};
for (const [k, v] of Object.entries(DISTRICT_META)) { DISTRICT_COLOR[k] ??= v.color; DISTRICT_LABEL[k] ??= k; }

// 城市群分类色：18 个城市群相邻的尽量用色相差得远的颜色（地图上另写群名）
export const CLUSTER_COLOR = {
  '창장삼각주': '#e8684a', '주장삼각주(웨강아오 대만구)': '#f6bd16', '징진지': '#5b8ff9', '창장 중류': '#5ad8a6', '청위': '#d4589c',
  '중원': '#9270ca', '산둥반도': '#6dc8ec', '베이부만': '#ff9d4d', '관중평원': '#c9a227', '하얼빈-창춘': '#c9a0f5', '랴오중난': '#ff99c3',
  '란저우-시닝': '#26a69a', '첸중': '#c49a6c', '산시 중부': '#f28b82', '뎬중': '#4dd0e1', '톈산 북사면': '#ffe082', '후바오어위': '#7986cb', '닝샤 황허 연안': '#aed581',
};

// 名牌上的小数字：这些视角显示 GDP（金币），其余显示常住人口
export const GDP_LENSES = new Set(['gdp_density', 'gdp_pc', 'tertiary', 'secondary', 'primary', 'income']);
// 中高倍才出现的东西（单位：屏幕像素/公里）
export const PLATE_MIN_ZOOM = 0.5;      // 城市名牌（带底板与数字）
export const DISTRICT_MIN_ZOOM = 1.1;   // 特色城区徽标（特色城区视角下 0.45 起）
