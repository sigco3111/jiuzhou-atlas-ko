// 数据加载与索引：读取 web/data/*.json（契约见 web/README.md），建立格子/省/市/奇观的查找结构。
import { isNum } from './util.js';

const FILES = ['grid', 'provinces', 'cities', 'wonders', 'layers', 'lenses', 'sources', 'energy_marks'];
const OPTIONAL = new Set(['sources', 'wonders', 'layers', 'energy_marks']);

export async function loadData(base, onProgress) {
  let done = 0;
  const results = await Promise.all(FILES.map(async (name) => {
    try {
      const res = await fetch(`${base}${name}.json`, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${name}.json 읽기 실패 (HTTP ${res.status})`);
      const json = await res.json();
      onProgress?.(++done, FILES.length, name);
      return json;
    } catch (err) {
      if (OPTIONAL.has(name)) { onProgress?.(++done, FILES.length, name); return null; }
      throw err;
    }
  }));
  const raw = Object.fromEntries(FILES.map((n, i) => [n, results[i]]));
  return buildModel(raw);
}

const codeKey = (v) => (v === null || v === undefined ? null : String(v));
const axialKey = (q, r) => (q + 32768) * 65536 + (r + 32768);

export function buildModel(raw) {
  const grid = decodeGrid(raw.grid);
  const cells = grid.cells || [];
  const n = cells.length;
  const hexKm = grid.hex_km || 25;
  const size = hexKm / Math.sqrt(3);
  const cellArea = (hexKm * hexKm * Math.sqrt(3)) / 2;
  const X = new Float64Array(n), Y = new Float64Array(n);
  const key = new Map();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const c = cells[i];
    X[i] = c.x; Y[i] = c.y;
    key.set(axialKey(c.q, c.r), i);
    if (c.x < minX) minX = c.x; if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y; if (c.y > maxY) maxY = c.y;
    c.prov = codeKey(c.prov);
    c.pref = codeKey(c.pref);
    if (!Array.isArray(c.features)) c.features = [];
  }

  // 用实际格子反推 轴坐标 -> 公里 的仿射关系（不依赖管线的原点与朝向约定）
  const affine = fitAffine(cells, hexKm);

  // 空间分桶：用于分块渲染时快速取格
  const B = 200;
  const buckets = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.floor(X[i] / B)},${Math.floor(Y[i] / B)}`;
    let arr = buckets.get(k);
    if (!arr) buckets.set(k, (arr = []));
    arr.push(i);
  }

  const provinces = (raw.provinces || []).map((p) => ({ ...p, adcode: codeKey(p.adcode), stats: p.stats || {} }));
  const provByCode = new Map(provinces.map((p) => [p.adcode, p]));
  const cities = (raw.cities || []).map((c) => ({
    ...c,
    adcode: codeKey(c.adcode),
    province_adcode: codeKey(c.province_adcode),
    stats: c.stats || {},
    facilities: c.facilities || {},
    clusters: c.clusters || [],
    specialty: c.specialty || null,
  }));
  const cityByCode = new Map(cities.map((c) => [c.adcode, c]));

  const model = {
    raw, grid, cells, n, hexKm, size, cellArea, X, Y, key, affine, buckets, B,
    bounds: { minX: minX - size, minY: minY - size, maxX: maxX + size, maxY: maxY + size },
    provinces, provByCode, cities, cityByCode,
    wonders: raw.wonders || [],
    layers: raw.layers || {},
    lenses: raw.lenses || [],
    sources: raw.sources || [],
    mock: !!(grid.mock || raw.layers?.mock),
    year: grid.year || null,
    method: grid.method || null,
  };
  attachLookups(model);

  // 复位全图时框住大陆与海南岛（南海诸岛由右下角小图常驻展示，主图仍可平移过去看）
  {
    let a = Infinity, b2 = Infinity, c2 = -Infinity, d2 = -Infinity, k = 0;
    for (let i = 0; i < n; i++) {
      if (!(cells[i].lat >= 17.5) || cells[i].terrain === 'water' || cells[i].terrain === 'coast') continue;
      a = Math.min(a, X[i]); c2 = Math.max(c2, X[i]); b2 = Math.min(b2, Y[i]); d2 = Math.max(d2, Y[i]); k++;
    }
    model.fitBounds = k ? { minX: a - size * 2, minY: b2 - size * 2, maxX: c2 + size * 2, maxY: d2 + size * 2 } : null;
  }

  // 城市与奇观落位：优先用 xy，否则用 cell
  for (const c of cities) {
    const idx = Array.isArray(c.cell) ? model.cellAt(c.cell[0], c.cell[1]) : -1;
    c.cellIdx = idx;
    if (!Array.isArray(c.xy) && idx >= 0) c.xy = [X[idx], Y[idx]];
  }
  for (const w of model.wonders) {
    const idx = Array.isArray(w.cell) ? model.cellAt(w.cell[0], w.cell[1]) : -1;
    w.cellIdx = idx;
    if (!Array.isArray(w.xy) && idx >= 0) w.xy = [X[idx], Y[idx]];
    w.prov = idx >= 0 ? cells[idx].prov : null;
  }

  // 每省的格子范围（飞到省份用）与地形统计
  model.provBounds = new Map();
  for (let i = 0; i < n; i++) {
    const p = cells[i].prov;
    if (!p) continue;
    let b = model.provBounds.get(p);
    if (!b) model.provBounds.set(p, (b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, count: 0 }));
    b.minX = Math.min(b.minX, X[i]); b.maxX = Math.max(b.maxX, X[i]);
    b.minY = Math.min(b.minY, Y[i]); b.maxY = Math.max(b.maxY, Y[i]);
    b.count++;
  }

  // 有设施的格子清单（叠加图标用）
  model.featureCells = [];
  for (let i = 0; i < n; i++) if (cells[i].features.length) model.featureCells.push(i);

  // 核电、特大水电命名标注：落到附近带同类设施标记的格子；同格的合并成一条
  model.energyMarks = [];
  const markByCell = new Map();
  for (const e of raw.energy_marks || []) {
    if (!Array.isArray(e.xy)) continue;
    const idx = nearestFlagged(model, e.xy[0], e.xy[1], e.kind);
    if (idx < 0) continue;
    let g = markByCell.get(idx);
    if (!g) {
      g = { idx, kind: e.kind, xy: [X[idx], Y[idx]], items: [], three_gorges: false };
      markByCell.set(idx, g); model.energyMarks.push(g);
    }
    g.items.push(e);
    g.three_gorges ||= !!e.three_gorges;
  }
  for (const g of model.energyMarks) {
    g.capacity_mw = g.items.reduce((a, e) => a + (isNum(e.capacity_mw) ? e.capacity_mw : 0), 0);
    g.label = g.items.map((e) => e.name.replace(/ (원자력발전소|수력발전소)$/, '')).join(', ') + (g.kind === 'nuclear' ? ' 원전' : ' 수력');
  }
  model.energyByCell = markByCell;
  model.energyMarks.sort((a, b) => b.three_gorges - a.three_gorges || b.capacity_mw - a.capacity_mw);
  // 城市面板里电站英文原名换成中文名
  model.plantName = new Map((raw.energy_marks || []).map((e) => [e.name_src, e.name]));
  return model;
}

/**
 * grid.json 有两种格式：旧的 cells 对象数组（演示数据），或 format=columnar 的列式数组（真实数据，体积小）。
 * 列式格式在这里还原成与旧格式相同的 cell 对象，后续代码不用区分。
 */
export function decodeGrid(grid) {
  if (!grid || grid.format !== 'columnar') return grid;
  const C = grid.cols, D = grid.dict || {}, n = grid.n;
  const hex = grid.hex_km || 25, h = (hex * Math.sqrt(3)) / 2;
  const bits = Object.entries(grid.feature_bits || {});
  const eb = grid.est_bits || { pop: 1, gdp: 2 };
  const pick = (arr, i) => (Array.isArray(arr) ? arr[i] : undefined);
  const cells = new Array(n);
  for (let i = 0; i < n; i++) {
    const q = C.q[i], r = C.r[i];
    const terrain = D.terrain[C.t[i]];
    const li = C.l[i];
    const ft = C.ft[i] | 0, est = C.est[i] | 0;
    const pv = C.p[i], pf = C.f[i];
    cells[i] = {
      q, r, x: hex * (q + r / 2), y: h * r, lon: C.lon[i] / 100, lat: C.lat[i] / 100,
      terrain, land: li >= 0 ? D.land[li] : (terrain === 'water' || terrain === 'coast' ? 'water' : null),
      elev_m: pick(C.e, i) ?? null, relief_m: pick(C.rel, i) ?? null,
      crop_pct: pick(C.crop, i) ?? null, built_pct: pick(C.built, i) ?? null,
      prov: pv >= 0 ? D.prov[pv] : null, pref: pf >= 0 ? D.pref[pf] : null,
      pop: C.pop[i] === null ? null : C.pop[i] / 10000,   // 人 -> 万人
      gdp: C.gdp[i] === null ? null : C.gdp[i] / 10000,   // 万元 -> 亿元
      river: !!C.rv[i],
      features: bits.filter(([, b]) => ft & b).map(([k]) => k),
      est_pop: !!(est & eb.pop), est_gdp: !!(est & eb.gdp),
    };
  }
  const { cols, ...meta } = grid;
  return { ...meta, cells };
}

function nearestFlagged(model, x, y, flag) {
  const R = 80;
  let best = -1, bd = Infinity;
  for (const i of model.query(x - R, y - R, x + R, y + R)) {
    if (!model.cells[i].features.includes(flag)) continue;
    const d = (model.X[i] - x) ** 2 + (model.Y[i] - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best >= 0 ? best : model.cellAtXY(x, y);
}

function fitAffine(cells, hexKm) {
  // x = ox + a*q + b*r ; y = oy + c*q + d*r
  const fallback = { a: hexKm, b: hexKm / 2, c: 0, d: (hexKm * Math.sqrt(3)) / 2, ox: 0, oy: 0 };
  if (cells.length < 3) return withInverse(fallback);
  const A = cells[0];
  const Bc = cells.find((c) => c.r === A.r && c.q !== A.q);
  const Cc = cells.find((c) => c.r !== A.r);
  if (!Bc || !Cc) return withInverse(fallback);
  const a = (Bc.x - A.x) / (Bc.q - A.q);
  const c = (Bc.y - A.y) / (Bc.q - A.q);
  const b = (Cc.x - A.x - a * (Cc.q - A.q)) / (Cc.r - A.r);
  const d = (Cc.y - A.y - c * (Cc.q - A.q)) / (Cc.r - A.r);
  return withInverse({ a, b, c, d, ox: A.x - a * A.q - b * A.r, oy: A.y - c * A.q - d * A.r });
}

function withInverse(f) {
  const det = f.a * f.d - f.b * f.c;
  return { ...f, ia: f.d / det, ib: -f.b / det, ic: -f.c / det, id: f.a / det };
}

/** 公里坐标 -> 最近格子下标（不在网格内返回 -1） */
export function attachLookups(model) {
  const { affine: f, key } = model;
  model.cellAt = (q, r) => { const i = key.get(axialKey(q, r)); return i === undefined ? -1 : i; };
  model.cellAtXY = (x, y) => {
    const dx = x - f.ox, dy = y - f.oy;
    const fq = f.ia * dx + f.ib * dy;
    const fr = f.ic * dx + f.id * dy;
    // 立方坐标取整
    const fs = -fq - fr;
    let q = Math.round(fq), r = Math.round(fr), s = Math.round(fs);
    const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s - fs);
    if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
    return model.cellAt(q, r);
  };
  model.query = (x0, y0, x1, y1) => {
    const B = model.B, out = [];
    for (let bx = Math.floor(x0 / B); bx <= Math.floor(x1 / B); bx++) {
      for (let by = Math.floor(y0 / B); by <= Math.floor(y1 / B); by++) {
        const arr = model.buckets.get(`${bx},${by}`);
        if (!arr) continue;
        for (const i of arr) {
          const x = model.X[i], y = model.Y[i];
          if (x >= x0 && x <= x1 && y >= y0 && y <= y1) out.push(i);
        }
      }
    }
    return out;
  };
  model.prefCity = (i) => (i >= 0 && model.cells[i].pref ? model.cityByCode.get(model.cells[i].pref) || null : null);
  model.provOf = (i) => (i >= 0 && model.cells[i].prov ? model.provByCode.get(model.cells[i].prov) || null : null);
  model.isWater = (i) => { const t = model.cells[i].terrain; return t === 'water' || t === 'coast'; };
  model.cellsOf = (pred) => { const out = []; for (let i = 0; i < model.n; i++) if (pred(model.cells[i], i)) out.push(i); return out; };
  model.numStat = (obj, k) => (obj && isNum(obj[k]) ? obj[k] : null);
  return model;
}
