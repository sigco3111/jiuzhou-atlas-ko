// 主地图：Canvas 2D 六边形渲染 + 平移缩放。
// 性能策略：
//   1) 全图“总览缓存”（一张最长边约 2048 像素的离屏画布），任何时候先铺它兜底；
//   2) 按缩放档位（2 的幂）切 512 像素分块，只渲染视口内的块，按帧时间预算逐块补齐，LRU 回收；
//   3) 省界、国界、河流预先建成 Path2D，按当前变换一次描线；城市、奇观、设施图标只画视口内的；
//   4) 地形纹理、格子立体描边只在中高倍的分块里画（缓存在分块里，不占每帧开销）；
//      城市徽记、奇观徽章、特色城区徽标先画成按尺寸分级的离屏贴图，每帧只做 drawImage。
import { TIER_MIN_ZOOM, FEATURE_META, GDP_LENSES, PLATE_MIN_ZOOM, DISTRICT_MIN_ZOOM } from './config.js';
import { clamp, isNum } from './util.js';
import { emblemSprite, badgeSprite, districtSprite, coinSprite, personSprite, blit, q2, EMBLEM_R } from './glyphs.js';

const TS = 512;                // 分块边长（设备像素）
const MAX_TILES = 72;
const BG = '#0c0f13';
const SQ3 = Math.sqrt(3);

export class MapView {
  constructor(wrap, canvas, model) {
    this.wrap = wrap;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.m = model;
    this.handlers = {};
    this.view = { cx: 0, cy: 0, z: 0.2 };
    this.tiles = new Map();
    this.highlight = new Set();
    this.selected = null;
    this.hoverIdx = -1;
    this.drawnCities = [];
    this.drawnWonders = [];
    this.anim = null;
    this.lensBuild = null;
    this.frameReq = 0;
    this.corners = [];
    for (let k = 0; k < 6; k++) {
      const a = ((30 + 60 * k) * Math.PI) / 180;
      this.corners.push([Math.cos(a), Math.sin(a)]);
    }
    this.drawnDistricts = [];
    this.fade = null;
    this.textW = new Map();
    this.hidden = seaSideMask(model);
    this.seaHoles = seaHoles(model, this.hidden);
    this._buildPaths();
    this.borderCell = borderCells(model, model.layers?.border);
    this._sortCities();
    this._prepDistricts();
    this._prepClusters();
    this._bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(wrap);
    this.resize(true);
  }

  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  emit(ev, ...a) { (this.handlers[ev] || []).forEach((f) => f(...a)); }

  // ------------------------------------------------------------------ 视图
  resize(first = false) {
    const w = Math.max(1, this.wrap.clientWidth), h = Math.max(1, this.wrap.clientHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.tileDpr = Math.min(this.dpr, 1.5);
    this.W = w; this.H = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    const b = this.m.fitBounds || this.m.bounds;
    // 仍停在全图视野（没缩放、没拖动）时，容器变宽变窄（例如打开右侧面板）后重新铺满，避免台湾等东南沿海滑到南海诸岛小图底下
    const fv = this._fitView, v = this.view;
    const stillFit = fv && v && Math.abs(v.z - fv.z) < 1e-9 && Math.abs(v.cx - fv.cx) < 1e-6 && Math.abs(v.cy - fv.cy) < 1e-6 && !this.anim;
    this.fitZ = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY)) * 0.96;
    this.minZ = this.fitZ * 0.7;
    this.maxZ = 6; // 一格最大约 150 像素，再大就只剩几个格子
    if (first || !this._fitted || stillFit) { this.fitAll(false); this._fitted = true; }
    this.view.z = clamp(this.view.z, this.minZ, this.maxZ);
    this.request();
  }

  fitAll(animate = true) {
    const b = this.m.fitBounds || this.m.bounds;
    let cy = (b.minY + b.maxY) / 2;
    // 竖屏窄屏：地图按宽度撑满后上下会空出一大截，把地图贴近上沿，下方留给图例与南海诸岛小图
    const slack = this.H - (b.maxY - b.minY) * this.fitZ;
    if (this.W < 768 && slack > 60) {
      const top = Math.max(10, slack * 0.12);
      cy = b.maxY - (this.H / 2 - top) / this.fitZ;
    }
    // 台湾（含附属岛屿）不能落在南海诸岛小图底下：先把地图往左挪，挪不动再略微缩小
    let cx = (b.minX + b.maxX) / 2, z = this.fitZ;
    const ins = this.wrap.querySelector('.inset'), tw = this.m.provBounds?.get('710000');
    if (ins && tw && ins.offsetWidth) {
      const ix0 = ins.offsetLeft - 6, iy0 = ins.offsetTop - 6, iy1 = ins.offsetTop + ins.offsetHeight + 6;
      for (let k = 0; k < 30; k++, z *= 0.98) {
        const top = this.H / 2 - (tw.maxY - cy) * z, bot = this.H / 2 - (tw.minY - cy) * z;
        if (bot < iy0 || top > iy1) break;                      // 竖直方向不重叠，不用挪
        const need = tw.maxX - (ix0 - this.W / 2) / z;          // 台湾东端落在小图左侧所需的最小中心
        const room = b.minX + (this.W / 2 - 8) / z;              // 西端仍留 8px 时允许的最大中心
        if (need <= cx) break;
        if (need <= room) { cx = need; break; }
      }
    }
    this.flyTo(cx, cy, z, animate ? 500 : 0);
    this._fitView = { cx, cy, z: clamp(z, this.minZ, this.maxZ) };
    if (!animate) this._fitView = { ...this.view };
  }

  fitBounds(bb, animate = true, pad = 0.75) {
    const w = Math.max(60, bb.maxX - bb.minX), h = Math.max(60, bb.maxY - bb.minY);
    const z = clamp(Math.min(this.W / w, this.H / h) * pad, this.minZ, 3);
    this.flyTo((bb.minX + bb.maxX) / 2, (bb.minY + bb.maxY) / 2, z, animate ? 600 : 0);
  }

  flyTo(x, y, z, dur = 600) {
    z = clamp(z ?? this.view.z, this.minZ, this.maxZ);
    if (!dur) { this.view = { cx: x, cy: y, z }; this._clampCenter(); this.request(); return; }
    const from = { ...this.view };
    const t0 = performance.now();
    this.anim = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const lz = Math.log(from.z) + (Math.log(z) - Math.log(from.z)) * e;
      this.view = { cx: from.cx + (x - from.cx) * e, cy: from.cy + (y - from.cy) * e, z: Math.exp(lz) };
      if (t >= 1) this.anim = null;
    };
    this.request();
  }

  zoomAt(sx, sy, factor) {
    this.fade = null;
    this.lastInput = performance.now();
    const v = this.view;
    const [wx, wy] = this.toWorld(sx, sy);
    const z = clamp(v.z * factor, this.minZ, this.maxZ);
    v.z = z;
    v.cx = wx - (sx - this.W / 2) / z;
    v.cy = wy + (sy - this.H / 2) / z;
    this._clampCenter();
    this.request();
  }

  panBy(dx, dy) {
    this.fade = null;
    this.view.cx -= dx / this.view.z;
    this.view.cy += dy / this.view.z;
    this._clampCenter();
    this.request();
  }

  _clampCenter() {
    const b = this.m.bounds, v = this.view;
    v.cx = clamp(v.cx, b.minX, b.maxX);
    v.cy = clamp(v.cy, b.minY, b.maxY);
  }

  toWorld(sx, sy) {
    const v = this.view;
    return [v.cx + (sx - this.W / 2) / v.z, v.cy - (sy - this.H / 2) / v.z];
  }

  toScreen(x, y) {
    const v = this.view;
    return [(x - v.cx) * v.z + this.W / 2, this.H / 2 - (y - v.cy) * v.z];
  }

  // ------------------------------------------------------------------ 数据层
  setLens(build) {
    // 视角切换：把当前画面拍一张，新画面画出来后用约 200ms 淡出旧画面
    if (this.lensBuild && this.lensBuild !== build && this.canvas.width > 1) {
      const snap = (this._snap ||= document.createElement('canvas'));
      if (snap.width !== this.canvas.width || snap.height !== this.canvas.height) { snap.width = this.canvas.width; snap.height = this.canvas.height; }
      const sc = snap.getContext('2d');
      sc.clearRect(0, 0, snap.width, snap.height);
      sc.drawImage(this.canvas, 0, 0);
      this.fade = { t0: 0, dur: 200 }; // 计时从新画面第一帧开始
    }
    this.lensBuild = build;
    this.tiles.clear();
    const t0 = performance.now();
    this._renderOverview();
    this.overviewMs = performance.now() - t0;
    this.request();
  }

  setHighlight(codes) { this.highlight = new Set(codes || []); this.request(); }
  setSelected(city) { this.selected = city || null; this.request(); }
  setSelectedWonder(w) { this.selectedWonder = w || null; this.request(); }

  _buildPaths() {
    const L = this.m.layers || {};
    this.provPath = linesToPath(L.provinces);
    this.borderPath = linesToPath(L.border);
    this.riverPath = linesToPath(L.rivers);
    // 高倍时只描视口内的线段：按 CHUNK_KM 分桶的 Path2D（整条大路径在放大后描线很慢）
    this.provChunks = linesToChunks(L.provinces);
    this.borderChunks = linesToChunks(L.border);
    this.riverChunks = linesToChunks(L.rivers);
  }

  _sortCities() {
    const rank = { megacity: 0, large: 1, medium: 2, small: 3 };
    this.citiesSorted = this.m.cities.filter((c) => Array.isArray(c.xy)).slice().sort((a, b) =>
      (rank[a.tier] ?? 4) - (rank[b.tier] ?? 4) || (b.stats.gdp_yi || 0) - (a.stats.gdp_yi || 0));
  }

  // 特色城区：每个城市的特色条目画在城市周边的相邻格上（左、左下、左上、右下、右上、右，最多 6 个）
  _prepDistricts() {
    const dirs = [180, 240, 120, 300, 60, 0].map((a) => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]);
    const k = this.m.hexKm;
    this.districts = [];
    for (const c of this.m.cities) {
      if (!Array.isArray(c.xy)) continue;
      const specs = c.specialties?.length ? c.specialties : c.specialty ? [c.specialty] : [];
      specs.slice(0, 6).forEach((sp, j) => {
        this.districts.push({ city: c, sp, type: sp.district_type, x: c.xy[0] + dirs[j][0] * k, y: c.xy[1] + dirs[j][1] * k });
      });
    }
  }

  // 城市群名：画在成员城市的平均位置（城市群视角用）
  _prepClusters() {
    const acc = new Map();
    for (const c of this.m.cities) {
      if (!Array.isArray(c.xy)) continue;
      for (const name of c.clusters || []) {
        let a = acc.get(name);
        if (!a) acc.set(name, (a = { name, x: 0, y: 0, n: 0 }));
        a.x += c.xy[0]; a.y += c.xy[1]; a.n++;
      }
    }
    this.clusterLabels = [...acc.values()].map((a) => ({ name: a.name, x: a.x / a.n, y: a.y / a.n, n: a.n })).sort((a, b) => b.n - a.n);
  }

  _tw(font, text) {
    const key = `${font}|${text}`;
    let w = this.textW.get(key);
    if (w === undefined) {
      this.ctx.font = font;
      w = this.ctx.measureText(text).width;
      if (this.textW.size > 4000) this.textW.clear();
      this.textW.set(key, w);
    }
    return w;
  }

  // ------------------------------------------------------------------ 渲染：总览与分块
  _renderOverview() {
    const b = this.m.bounds;
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    const P = 2048 / Math.max(w, h);
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w * P); cv.height = Math.ceil(h * P);
    const ctx = cv.getContext('2d');
    ctx.setTransform(P, 0, 0, -P, -b.minX * P, b.maxY * P);
    const all = new Array(this.m.n);
    for (let i = 0; i < this.m.n; i++) all[i] = i;
    this._drawCells(ctx, all, P);
    this.overview = { cv, P, x0: b.minX, y1: b.maxY };
  }

  _drawCells(ctx, idxs, P) {
    const colors = this.lensBuild.colors;
    const X = this.m.X, Y = this.m.Y, hid = this.hidden;
    const r = this.m.size + 0.7 / P; // 略放大半个像素，消除相邻格的抗锯齿细缝
    // 同色合批，但每批不超过 CHUNK 个格子：超大复合路径在 Skia 里光栅化会明显变慢
    const CHUNK = 256;
    const groups = new Map();
    const land = [], water = [];
    for (const i of idxs) {
      if (hid[i]) continue; // 陆地国界外侧的缓冲格不画（只在海岸一侧保留近海）
      (this.m.isWater(i) ? water : land).push(i);
      const col = colors[i];
      let g = groups.get(col);
      if (!g) groups.set(col, (g = { p: new Path2D(), n: 0 }));
      this._hex(g.p, X[i], Y[i], r);
      if (++g.n >= CHUNK) { ctx.fillStyle = col; ctx.fill(g.p); g.p = new Path2D(); g.n = 0; }
    }
    for (const [col, g] of groups) if (g.n) { ctx.fillStyle = col; ctx.fill(g.p); }
    // 内海空洞（渤海中部等离岸超过两圈、没有格子的海面）：按相邻近海格的颜色补画，只补渲染，不改边界
    const holes = this.seaHoles;
    for (const h of holes) {
      const p = new Path2D(); this._hex(p, h.x, h.y, r);
      ctx.fillStyle = colors[h.nb]; ctx.fill(p);
    }
    const hexPx = this.m.hexKm * P;
    const s = this.m.size;
    const strokeHexes = (list, rr, style, lw) => {
      if (!list.length) return;
      ctx.strokeStyle = style; ctx.lineWidth = lw / P;
      let p = new Path2D(), k = 0;
      for (const i of list) { this._hex(p, X[i], Y[i], rr); if (++k % CHUNK === 0) { ctx.stroke(p); p = new Path2D(); } }
      ctx.stroke(p);
    };
    // 海洋：深色底上一层细浅网格
    if (hexPx >= 10) strokeHexes(water, s * 0.97, 'rgba(150,190,230,0.10)', 1);
    if (hexPx >= 10 && holes.length) {
      ctx.strokeStyle = 'rgba(150,190,230,0.10)'; ctx.lineWidth = 1 / P;
      const p = new Path2D(); for (const h of holes) this._hex(p, h.x, h.y, s * 0.97); ctx.stroke(p);
    }
    // 陆地：格边暗线 + 内侧“受光/背光”描边，做出棋盘格的立体感
    if (hexPx >= 26) strokeHexes(land, s, 'rgba(8,10,14,0.30)', 1);
    if (hexPx >= 14) this._drawBevel(ctx, land, P, hexPx);
    const field = this.lensBuild.lens.field;
    if (hexPx >= 22 && field === 'terrain') this._drawTerrainTex(ctx, land, P, hexPx);
    if (hexPx >= 30) this._drawWaves(ctx, water, P, holes);
  }

  _hex(p, x, y, r) {
    const c = this.corners;
    p.moveTo(x + c[0][0] * r, y + c[0][1] * r);
    for (let k = 1; k < 6; k++) p.lineTo(x + c[k][0] * r, y + c[k][1] * r);
    p.closePath();
  }

  // 内描边：上半三条边提亮、下半三条边压暗（世界坐标 y 向上，角 0..3 为右上到左侧）
  _drawBevel(ctx, idxs, P, hexPx) {
    const c = this.corners, rr = this.m.size * 0.9;
    const hi = new Path2D(), lo = new Path2D();
    for (const i of idxs) {
      const x = this.m.X[i], y = this.m.Y[i];
      hi.moveTo(x + c[0][0] * rr, y + c[0][1] * rr);
      for (let k = 1; k <= 3; k++) hi.lineTo(x + c[k][0] * rr, y + c[k][1] * rr);
      lo.moveTo(x + c[3][0] * rr, y + c[3][1] * rr);
      for (let k = 4; k <= 6; k++) lo.lineTo(x + c[k % 6][0] * rr, y + c[k % 6][1] * rr);
    }
    const lw = clamp(hexPx * 0.055, 1, 3.2) / P;
    ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.11)'; ctx.stroke(hi);
    ctx.strokeStyle = 'rgba(0,0,0,0.24)'; ctx.stroke(lo);
  }

  // 地形纹理：每种地形一套程序绘制的小符号，按格子坐标散列抖动，避免整齐重复
  _drawTerrainTex(ctx, idxs, P, hexPx) {
    const s = this.m.size, cells = this.m.cells;
    const detail = hexPx >= 44;
    const peak = new Path2D(), cap = new Path2D(), lit = new Path2D(), dark = new Path2D(), tree = new Path2D(), treeHi = new Path2D();
    const sand = new Path2D(), grass = new Path2D(), glint = new Path2D(), roof = new Path2D(), roofHi = new Path2D(), furrow = new Path2D(), reed = new Path2D();
    const circ = (p, x, y, rad) => { p.moveTo(x + rad, y); p.arc(x, y, rad, 0, Math.PI * 2); };
    for (const i of idxs) {
      const c = cells[i];
      const h = hash2(c.q, c.r), h2 = hash2(c.r + 17, c.q - 5);
      const x = this.m.X[i] + (h - 0.5) * s * 0.18, y = this.m.Y[i] + (h2 - 0.5) * s * 0.14;
      switch (c.terrain) {
        case 'mountains': case 'snow': {
          // 山峰剪影：一大一小两座
          const big = c.terrain === 'snow' || (isNum(c.elev_m) && c.elev_m > 3500);
          peak.moveTo(x - s * 0.62, y - s * 0.38); peak.lineTo(x - s * 0.12, y + s * 0.5); peak.lineTo(x + s * 0.34, y - s * 0.38); peak.closePath();
          peak.moveTo(x + s * 0.02, y - s * 0.38); peak.lineTo(x + s * 0.38, y + s * 0.16); peak.lineTo(x + s * 0.72, y - s * 0.38); peak.closePath();
          if (big) {
            // 雪线：海拔 3500 米以上或冰雪格画峰顶白帽
            cap.moveTo(x - s * 0.12, y + s * 0.5); cap.lineTo(x - s * 0.3, y + s * 0.24); cap.lineTo(x - s * 0.1, y + s * 0.3); cap.lineTo(x + s * 0.02, y + s * 0.24); cap.closePath();
          } else if (detail) {
            // 其他山地：左侧受光面
            lit.moveTo(x - s * 0.12, y + s * 0.5); lit.lineTo(x - s * 0.62, y - s * 0.38); lit.lineTo(x - s * 0.2, y - s * 0.38); lit.closePath();
          }
          if (c.terrain === 'snow') { glint.moveTo(x + s * 0.35, y + s * 0.42); glint.lineTo(x + s * 0.55, y + s * 0.62); glint.moveTo(x + s * 0.55, y + s * 0.42); glint.lineTo(x + s * 0.35, y + s * 0.62); }
          break;
        }
        case 'hills':
          // 缓丘：两道圆弧
          dark.moveTo(x - s * 0.62, y - s * 0.2); dark.quadraticCurveTo(x - s * 0.32, y + s * 0.34, x - s * 0.02, y - s * 0.2);
          dark.moveTo(x - s * 0.08, y - s * 0.05); dark.quadraticCurveTo(x + s * 0.28, y + s * 0.45, x + s * 0.62, y - s * 0.05);
          break;
        case 'forest':
          // 树冠点阵
          for (const [dx, dy] of [[-0.4, -0.12], [-0.06, 0.26], [0.3, -0.06], [-0.18, -0.42], [0.2, -0.44], [0.42, 0.3]]) {
            circ(tree, x + dx * s, y + dy * s, s * 0.17);
            if (detail) circ(treeHi, x + dx * s - s * 0.05, y + dy * s + s * 0.05, s * 0.06);
          }
          break;
        case 'desert':
          // 沙纹：三道起伏线
          for (const dy of [-0.34, 0, 0.34]) {
            const yy = y + dy * s, o = (h - 0.5) * 0.2 * s;
            sand.moveTo(x - s * 0.5 + o, yy); sand.quadraticCurveTo(x - s * 0.22 + o, yy + s * 0.14, x + o, yy);
            sand.quadraticCurveTo(x + s * 0.22 + o, yy - s * 0.12, x + s * 0.46 + o, yy);
          }
          break;
        case 'grassland':
          // 草丛短线：三丛
          for (const [dx, dy] of [[-0.36, -0.18], [0.1, 0.22], [0.38, -0.3]]) {
            const bx = x + dx * s, by = y + dy * s;
            grass.moveTo(bx, by); grass.lineTo(bx - s * 0.1, by + s * 0.22);
            grass.moveTo(bx, by); grass.lineTo(bx, by + s * 0.28);
            grass.moveTo(bx, by); grass.lineTo(bx + s * 0.1, by + s * 0.22);
          }
          break;
        case 'plateau':
          // 台地：平顶轮廓
          dark.moveTo(x - s * 0.58, y - s * 0.24); dark.lineTo(x - s * 0.3, y + s * 0.18); dark.lineTo(x + s * 0.3, y + s * 0.18); dark.lineTo(x + s * 0.58, y - s * 0.24);
          if (detail) { dark.moveTo(x - s * 0.18, y + s * 0.02); dark.lineTo(x - s * 0.08, y - s * 0.2); dark.moveTo(x + s * 0.14, y + s * 0.02); dark.lineTo(x + s * 0.24, y - s * 0.2); }
          break;
        case 'wetland':
          for (const dy of [-0.22, 0.12]) { glint.moveTo(x - s * 0.42, y + dy * s); glint.lineTo(x + s * 0.42, y + dy * s); }
          for (const dx of [-0.2, 0.05, 0.3]) { reed.moveTo(x + dx * s, y - s * 0.05); reed.lineTo(x + dx * s + s * 0.04, y + s * 0.4); }
          break;
        case 'urban':
          // 屋顶块：三栋房子
          for (const [dx, dy, w, hh] of [[-0.5, -0.38, 0.32, 0.3], [-0.1, -0.3, 0.34, 0.46], [0.3, -0.42, 0.26, 0.28]]) {
            const x0 = x + dx * s, y0 = y + dy * s, ww = w * s, hgt = hh * s;
            roof.rect(x0, y0, ww, hgt);
            roof.moveTo(x0 - s * 0.03, y0 + hgt); roof.lineTo(x0 + ww / 2, y0 + hgt + s * 0.16); roof.lineTo(x0 + ww + s * 0.03, y0 + hgt); roof.closePath();
            roofHi.moveTo(x0 - s * 0.03, y0 + hgt); roofHi.lineTo(x0 + ww / 2, y0 + hgt + s * 0.16);
          }
          break;
        case 'plains':
          if (hexPx >= 60) for (const dy of [-0.3, 0, 0.3]) { furrow.moveTo(x - s * 0.4, y + dy * s - s * 0.08); furrow.lineTo(x + s * 0.4, y + dy * s + s * 0.08); }
          break;
        case 'island':
          circ(glint, x, y, s * 0.3);
          break;
        default:
      }
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.fillStyle = 'rgba(52,42,34,0.5)'; ctx.fill(peak);
    ctx.fillStyle = 'rgba(250,250,246,0.78)'; ctx.fill(cap);
    ctx.fillStyle = 'rgba(255,246,226,0.16)'; ctx.fill(lit);
    ctx.lineWidth = 1.3 / P;
    ctx.strokeStyle = 'rgba(46,36,26,0.5)'; ctx.stroke(dark);
    ctx.fillStyle = 'rgba(22,46,26,0.55)'; ctx.fill(tree);
    ctx.fillStyle = 'rgba(160,205,130,0.35)'; ctx.fill(treeHi);
    ctx.strokeStyle = 'rgba(255,244,214,0.5)'; ctx.stroke(sand);
    ctx.strokeStyle = 'rgba(38,66,28,0.55)'; ctx.stroke(grass);
    ctx.strokeStyle = 'rgba(30,60,50,0.55)'; ctx.stroke(reed);
    ctx.strokeStyle = 'rgba(255,255,255,0.62)'; ctx.stroke(glint);
    ctx.fillStyle = 'rgba(58,50,44,0.55)'; ctx.fill(roof);
    ctx.strokeStyle = 'rgba(255,240,220,0.4)'; ctx.stroke(roofHi);
    ctx.lineWidth = 1 / P; ctx.strokeStyle = 'rgba(70,80,40,0.22)'; ctx.stroke(furrow);
  }

  // 水面波纹（湖泊与近海）
  _drawWaves(ctx, idxs, P, holes = []) {
    const s = this.m.size, p = new Path2D();
    const pts = idxs.map((i) => [this.m.cells[i].q, this.m.cells[i].r, this.m.X[i], this.m.Y[i]]).concat(holes.map((h) => [h.q, h.r, h.x, h.y]));
    for (const [q, r, cx, cy] of pts) {
      const h = hash2(q, r);
      const x = cx + (h - 0.5) * s * 0.3, y = cy;
      for (const [dx, dy] of [[-0.3, 0.18], [0.2, -0.22]]) {
        const bx = x + dx * s, by = y + dy * s;
        p.moveTo(bx - s * 0.2, by); p.quadraticCurveTo(bx - s * 0.1, by + s * 0.09, bx, by); p.quadraticCurveTo(bx + s * 0.1, by - s * 0.09, bx + s * 0.2, by);
      }
    }
    ctx.lineWidth = 1.1 / P; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(170,205,235,0.22)'; ctx.stroke(p);
  }

  _level() {
    const D = this.view.z * this.tileDpr;
    return clamp(Math.round(Math.log2(D)), -4, 4);
  }

  _renderTile(L, tx, ty) {
    const P = 2 ** L, Tkm = TS / P;
    const x0 = tx * Tkm, y0 = ty * Tkm, x1 = x0 + Tkm, y1 = y0 + Tkm;
    const R = this.m.size + 1;
    const idxs = this.m.query(x0 - R, y0 - R, x1 + R, y1 + R);
    if (!idxs.length && !this.seaHoles.some((h) => h.x > x0 - R && h.x < x1 + R && h.y > y0 - R && h.y < y1 + R)) return null;
    const cv = document.createElement('canvas');
    cv.width = TS; cv.height = TS;
    const ctx = cv.getContext('2d');
    ctx.setTransform(P, 0, 0, -P, -x0 * P, y1 * P);
    this._drawCells(ctx, idxs, P);
    return cv;
  }

  request() {
    if (this.frameReq) return;
    this.frameReq = requestAnimationFrame((t) => { this.frameReq = 0; this._frame(t); });
  }

  _frame(now) {
    if (this.anim) { this.anim(now); this._clampCenter(); }
    if (!this.lensBuild) return;
    const t0 = performance.now();
    const { ctx, dpr } = this;
    const v = this.view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // 分块
    const L = this._level();
    const P = 2 ** L, Tkm = TS / P;
    const [wx0, wy1] = this.toWorld(0, 0);
    const [wx1, wy0] = this.toWorld(this.W, this.H);
    const b = this.m.bounds;
    const tx0 = Math.floor(Math.max(wx0, b.minX) / Tkm), tx1 = Math.floor(Math.min(wx1, b.maxX) / Tkm);
    const ty0 = Math.floor(Math.max(wy0, b.minY) / Tkm), ty1 = Math.floor(Math.min(wy1, b.maxY) / Tkm);
    const missing = [];
    for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) if (!this.tiles.has(`${L}:${tx}:${ty}`)) missing.push([tx, ty]);

    // 兜底总览：只铺在还没画好的分块位置上，而且只取对应的那一小块（放大后整张放大绘制很慢）
    const o = this.overview;
    if (o && missing.length) {
      ctx.imageSmoothingEnabled = true;
      const k = v.z / o.P;
      for (const [tx, ty] of missing) {
        const ax = Math.max(tx * Tkm, wx0, b.minX), bx = Math.min((tx + 1) * Tkm, wx1, b.maxX);
        const ay = Math.max(ty * Tkm, wy0, b.minY), by = Math.min((ty + 1) * Tkm, wy1, b.maxY);
        if (bx <= ax || by <= ay) continue;
        const sx0 = clamp((ax - o.x0) * o.P, 0, o.cv.width), sx1 = clamp((bx - o.x0) * o.P, 0, o.cv.width);
        const sy0 = clamp((o.y1 - by) * o.P, 0, o.cv.height), sy1 = clamp((o.y1 - ay) * o.P, 0, o.cv.height);
        if (sx1 - sx0 < 0.5 || sy1 - sy0 < 0.5) continue;
        const [dx, dy] = this.toScreen(o.x0 + sx0 / o.P, o.y1 - sy0 / o.P);
        ctx.drawImage(o.cv, sx0, sy0, sx1 - sx0, sy1 - sy0, dx * dpr, dy * dpr, (sx1 - sx0) * k * dpr, (sy1 - sy0) * k * dpr);
      }
    }
    const scale = (v.z * dpr) / P;
    for (let tx = tx0; tx <= tx1; tx++) {
      for (let ty = ty0; ty <= ty1; ty++) {
        const key = `${L}:${tx}:${ty}`;
        if (!this.tiles.has(key)) continue;
        const cv = this.tiles.get(key);
        this.tiles.delete(key); this.tiles.set(key, cv); // LRU
        if (cv) this._blitTile(cv, tx, ty, Tkm, scale);
      }
    }
    if (missing.length) {
      const [ccx, ccy] = [v.cx / Tkm, v.cy / Tkm];
      missing.sort((a, b2) => (a[0] - ccx) ** 2 + (a[1] - ccy) ** 2 - ((b2[0] - ccx) ** 2 + (b2[1] - ccy) ** 2));
      // 交互中（拖动、动画、刚滚过滚轮）每帧只补 4ms 的分块，静止时 8ms，保证帧时间平稳
      const busy = this.anim || this.dragging || performance.now() - (this.lastInput || 0) < 180;
      const budget = busy ? 4 : 8;
      const t1 = performance.now();
      let made = 0;
      for (const [tx, ty] of missing) {
        if (made && performance.now() - t1 > budget) break; // 每帧至少补一块，避免一直缺块
        made++;
        const tt = performance.now();
        const cv = this._renderTile(L, tx, ty);
        (this.tileTimes ||= []).push(performance.now() - tt); if (this.tileTimes.length > 400) this.tileTimes.shift();
        this.tiles.set(`${L}:${tx}:${ty}`, cv);
        if (cv) this._blitTile(cv, tx, ty, Tkm, scale);
      }
      while (this.tiles.size > MAX_TILES) this.tiles.delete(this.tiles.keys().next().value);
    }

    this._drawVectors();
    this._drawMarkers();

    // 视角切换淡出：旧画面盖在新画面上，透明度在约 200ms 内降到 0
    if (this.fade && this._snap) {
      if (!this.fade.t0) this.fade.t0 = performance.now();
      const t = (performance.now() - this.fade.t0) / this.fade.dur;
      if (t >= 1) this.fade = null;
      else {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = (1 - t) * (1 - t);
        ctx.drawImage(this._snap, 0, 0);
        ctx.globalAlpha = 1;
      }
    }

    const stillMissing = missing.some(([tx, ty]) => !this.tiles.has(`${L}:${tx}:${ty}`));
    if (this.anim || stillMissing || this.fade) this.request();
    this.emit('frame', performance.now() - t0, stillMissing);
  }

  _blitTile(cv, tx, ty, Tkm, scale) {
    const [sx, sy] = this.toScreen(tx * Tkm, (ty + 1) * Tkm);
    const d = this.dpr;
    // 取整到设备像素，避免块与块之间出现发丝缝
    const x0 = Math.floor(sx * d), y0 = Math.floor(sy * d);
    const x1 = Math.ceil((sx + TS * scale / d) * d), y1 = Math.ceil((sy + TS * scale / d) * d);
    this.ctx.drawImage(cv, x0, y0, x1 - x0, y1 - y0);
  }

  _worldTransform() {
    const v = this.view, d = this.dpr;
    this.ctx.setTransform(v.z * d, 0, 0, -v.z * d, (this.W / 2 - v.cx * v.z) * d, (this.H / 2 + v.cy * v.z) * d);
  }

  /** 描一组线：全图视野直接描整条路径，放大后只描视口覆盖的分桶 */
  _strokeLayer(full, chunks) {
    if (!full) return;
    const ctx = this.ctx;
    const [x0, y1] = this.toWorld(0, 0), [x1, y0] = this.toWorld(this.W, this.H);
    if (!chunks || (x1 - x0) > 1600) { ctx.stroke(full); return; }
    const B = CHUNK_KM;
    for (let bx = Math.floor(x0 / B) - 1; bx <= Math.floor(x1 / B) + 1; bx++) {
      for (let by = Math.floor(y0 / B) - 1; by <= Math.floor(y1 / B) + 1; by++) {
        const p = chunks.get(bx * 100000 + by);
        if (p) ctx.stroke(p);
      }
    }
  }

  _drawVectors() {
    const ctx = this.ctx, z = this.view.z;
    this._worldTransform();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (this.riverPath) {
      ctx.strokeStyle = 'rgba(96,150,200,0.85)';
      ctx.lineWidth = clamp(z * 4, 0.9, 3.2) / z;
      this._strokeLayer(this.riverPath, this.riverChunks);
    }
    if (this.provPath) {
      ctx.strokeStyle = 'rgba(236,228,210,0.48)';
      ctx.lineWidth = clamp(z * 2.2, 0.8, 1.7) / z;
      this._strokeLayer(this.provPath, this.provChunks);
    }
    if (this.borderPath) {
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = clamp(z * 9, 3, 6) / z;
      this._strokeLayer(this.borderPath, this.borderChunks);
      ctx.strokeStyle = '#e9d6a6';
      ctx.lineWidth = clamp(z * 4.5, 1.6, 3) / z;
      this._strokeLayer(this.borderPath, this.borderChunks);
    }
    // 悬停格
    if (this.hoverIdx >= 0) {
      const p = new Path2D();
      this._hex(p, this.m.X[this.hoverIdx], this.m.Y[this.hoverIdx], this.m.size);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.6 / z;
      ctx.stroke(p);
    }
  }

  _drawMarkers() {
    const ctx = this.ctx, d = this.dpr, z = this.view.z;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const W = this.W, H = this.H, pad = 40;
    const inView = (sx, sy) => sx > -pad && sy > -pad && sx < W + pad && sy < H + pad;
    const boxes = [];
    // 南海诸岛小图占位：名字不往小图底下放（例如面板打开后台湾省名牌）
    const insEl = this.wrap.querySelector('.inset');
    if (insEl && insEl.offsetWidth) boxes.push({ x0: insEl.offsetLeft - 4, y0: insEl.offsetTop - 4, x1: insEl.offsetLeft + insEl.offsetWidth + 4, y1: insEl.offsetTop + insEl.offsetHeight + 4 });
    const energyLabels = [];
    const collides = (b) => { for (const o of boxes) if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return true; return false; };
    const offScreen = (b) => b.x0 < 2 || b.y0 < 2 || b.x1 > W - 2 || b.y1 > H - 2;
    const lens = this.lensBuild.lens;
    const fs = this.lensBuild.featureSet;

    // 设施图标：对应视角下全显示，其余视角在放大后显示
    if (fs || z >= 1.4) {
      const size = fs ? clamp(z * 9, 4.5, 9) : clamp(z * 5, 4, 8);
      for (const i of this.m.featureCells) {
        const all = this.m.cells[i].features;
        const special = all.includes('nuclear') || all.includes('hydro_mega');
        const feats = all.filter((f) => f !== 'wonder' && (!fs || fs.has(f)) && !(special && f === 'power'));
        if (!feats.length) continue;
        const [sx, sy] = this.toScreen(this.m.X[i], this.m.Y[i]);
        if (!inView(sx, sy)) continue;
        feats.forEach((f, k) => drawGlyph(ctx, f, sx + (k - (feats.length - 1) / 2) * size * 2.1, sy, size));
      }
    }

    // 能源视角：核电、特大水电写名字（三峡加框）
    if (fs && fs.has('nuclear')) {
      for (const g of this.m.energyMarks) {
        const [sx, sy] = this.toScreen(g.xy[0], g.xy[1]);
        if (!inView(sx, sy)) continue;
        if (g.three_gorges) {
          ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
          const rr = clamp(z * 9, 4.5, 9) + 4;
          ctx.strokeRect(sx - rr, sy - rr, rr * 2, rr * 2); ctx.restore();
        }
        const big = g.three_gorges || g.capacity_mw >= 6000;
        if (!big && z < 0.35) continue;
        energyLabels.push({ text: g.three_gorges ? '싼샤 수력발전소' : g.label, sx, sy, color: FEATURE_META[g.kind].color, hot: g.three_gorges });
      }
    }

    // 城市群视角：在成员城市的平均位置写群名，颜色与图例一致，城市名为它让位
    const clusterNames = [];
    if (lens.field === 'city.clusters' && this.lensBuild.catColor) {
      const size = clamp(z * 34, 11, 15);
      for (const L of this.clusterLabels) {
        const [sx, sy] = this.toScreen(L.x, L.y);
        if (!inView(sx, sy)) continue;
        const font = `600 ${size}px ${SERIF}`;
        const w = this._tw(font, L.name);
        const box = { x0: sx - w / 2 - 3, x1: sx + w / 2 + 3, y0: sy - size * 0.7, y1: sy + size * 0.7 };
        if (collides(box)) continue;
        boxes.push(box);
        clusterNames.push({ text: L.name, sx, sy, size, color: this.lensBuild.catColor.get(L.name) || '#fff' });
      }
    }

    // 特色城区徽标：画在城市周边的相邻格上
    this.drawnDistricts = [];
    const specLens = lens.field === 'city.specialty';
    if ((specLens && z >= 0.45) || (!fs && z >= DISTRICT_MIN_ZOOM)) {
      const sz = q2(clamp(z * 6.5, 4.5, 9.5));
      for (const dd of this.districts) {
        const [sx, sy] = this.toScreen(dd.x, dd.y);
        if (!inView(sx, sy)) continue;
        blit(ctx, districtSprite(dd.type, sz, d), sx, sy);
        this.drawnDistricts.push({ dd, sx, sy, r: sz + 2 });
      }
    }

    // 奇观徽章：形状区分类型（世界遗产圆、5A 菱形、国家公园盾、名校六边形、超级工程八边形），标签放到城市之后再排
    this.drawnWonders = [];
    const wonderLabels = [];
    const wonderLens = lens.field === 'features:wonder';
    const showWonderLabel = z >= 0.7 || (wonderLens && z >= 0.4);
    const ws = wonderLens ? 1.3 : 1;
    for (const w of this.m.wonders) {
      if (!Array.isArray(w.xy)) continue;
      const sel = this.selectedWonder === w;
      if (w.icon === false && !sel) continue; // 同格多个奇观只画优先级最高的一个
      // 全图视野下只画世界遗产、国家公园、超级工程，放大后再画 5A 景区与名校，避免徽章糊成一片
      if (!wonderLens && z < 0.5 && (w.priority ?? 9) > 2 && !sel) continue;
      const [sx, sy] = this.toScreen(w.xy[0], w.xy[1]);
      if (!inView(sx, sy)) continue;
      const faded = fs && !wonderLens && !sel; // 其他设施视角下奇观退到背景
      const r = q2(clamp(z * 10, 3.6, 8) * ws * (faded ? 0.8 : 1) * (sel ? 1.2 : 1));
      if (faded) ctx.globalAlpha = 0.4;
      blit(ctx, badgeSprite(w.type, r, sel, d), sx, sy);
      if (faded) ctx.globalAlpha = 1;
      this.drawnWonders.push({ w, sx, sy, r: r + 4 });
      if ((showWonderLabel && !faded) || sel) wonderLabels.push({ w, sx, sy: sy + r + 3, hot: sel });
    }

    // 城市：先选中/高亮，再按 tier、GDP 排；先画徽记，再统一排名字（名字有 4 个候选位置，避开已占位置和国界）
    this.drawnCities = [];
    const hl = this.highlight;
    const plate = z >= PLATE_MIN_ZOOM;
    const metric = GDP_LENSES.has(lens.id) ? 'gdp' : 'pop';
    const zk = clamp(z / 0.5, 0.62, 1.35);
    const labels = [];
    const forcedList = this.citiesSorted.filter((c) => hl.has(c.adcode) || this.selected === c);
    const list = forcedList.length ? [...forcedList, ...this.citiesSorted.filter((c) => !forcedList.includes(c))] : this.citiesSorted;
    const placed = [];
    for (const c of list) {
      const forced = hl.has(c.adcode) || this.selected === c;
      if (z < (TIER_MIN_ZOOM[c.tier] ?? 1) && !forced) continue;
      const [sx, sy] = this.toScreen(c.xy[0], c.xy[1]);
      if (!inView(sx, sy)) continue;
      const R = q2((EMBLEM_R[c.tier] || 3.5) * zk);
      const iconBox = { x0: sx - R * 1.35, x1: sx + R * 1.35, y0: sy - R * 1.3, y1: sy + R };
      if (!forced && c.tier !== 'megacity' && collides(iconBox)) continue;
      boxes.push(iconBox);
      placed.push({ c, sx, sy, R, forced });
    }
    // 徽记：小的先画，大城市压在上面
    for (let k = placed.length - 1; k >= 0; k--) {
      const P0 = placed[k];
      blit(ctx, emblemSprite(P0.c.tier, P0.R, P0.forced, d), P0.sx, P0.sy);
      this.drawnCities.push({ c: P0.c, sx: P0.sx, sy: P0.sy, r: P0.R + 5 });
    }
    for (const { c, sx, sy, R, forced } of placed) {
      const L = this._cityLabel(c, plate, metric, forced);
      let box = this._placeLabel(L, sx, sy, R, collides, offScreen);
      if (!box && plate) { // 名牌放不下：退成不带数字的小字
        const L2 = this._cityLabel(c, false, metric, forced);
        box = this._placeLabel(L2, sx, sy, R, collides, offScreen);
        if (box) { boxes.push(box); labels.push({ L: L2, box }); continue; }
      }
      if (!box && forced) box = this._labelBox(L, sx, sy, R, 0);
      if (box) { boxes.push(box); labels.push({ L, box }); }
    }
    for (const { L, box } of labels) this._drawCityLabel(ctx, L, box);

    for (const C of clusterNames) drawLabel(ctx, C.text, C.sx, C.sy, C.size, C.color, 'middle', 'center', 700);

    // 能源名字排在城市之后，撞了就不写（三峡始终写）
    for (const L of energyLabels.sort((a, b) => b.hot - a.hot)) {
      const box = labelBox(ctx, L.text, L.sx, L.sy + 10, 11);
      if (L.hot || !collides(box)) { boxes.push(box); drawLabel(ctx, L.text, L.sx, L.sy + 10, 11, L.color, 'top', 'center', L.hot ? 600 : 500); }
    }

    wonderLabels.sort((a, b) => b.hot - a.hot);
    for (const L of wonderLabels) {
      const box = labelBox(ctx, L.w.name, L.sx, L.sy, 11);
      if (L.hot || !collides(box)) { boxes.push(box); drawLabel(ctx, L.w.name, L.sx, L.sy, 11, '#ffe3a1', 'top'); }
    }

    // 省名（缩小时）：排在城市名牌、奇观名之后，撞了就不写；加深色描边，保证在亮色地形上也读得出
    if (z < 0.42) {
      const size = clamp(z * 62, 12, 16);
      const font = `600 ${size}px ${SERIF}`;
      ctx.save();
      ctx.font = font;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      const cityCodes = new Set(placed.map((P) => String(P.c.adcode))); // 省级单元已作为城市写过名字（如台湾省、直辖市）就不再写省名
      for (const p of this.m.provinces) {
        if (!Array.isArray(p.centroid_xy)) continue;
        if (cityCodes.has(String(p.adcode))) continue;
        const b = this.m.provBounds.get(p.adcode);
        if (b && (b.maxX - b.minX) * z < 26 && b.count < 30) continue; // 太小的省级单元不写名，靠悬停
        const [sx, sy] = this.toScreen(p.centroid_xy[0], p.centroid_xy[1]);
        if (!inView(sx, sy)) continue;
        const name = shortProv(p.name);
        const w = ctx.measureText(name).width;
        const box = { x0: sx - w / 2 - 2, x1: sx + w / 2 + 2, y0: sy - size * 0.62, y1: sy + size * 0.62 };
        if (collides(box)) continue;
        boxes.push(box);
        ctx.strokeStyle = 'rgba(12,14,18,0.55)'; ctx.lineWidth = 3;
        ctx.strokeText(name, sx, sy);
        ctx.fillStyle = 'rgba(244,238,222,0.72)';
        ctx.fillText(name, sx, sy);
      }
      ctx.restore();
    }

    // 选中城市的光圈
    for (const c of [this.selected, ...this.m.cities.filter((x) => hl.has(x.adcode))]) {
      if (!c || !Array.isArray(c.xy)) continue;
      const [sx, sy] = this.toScreen(c.xy[0], c.xy[1]);
      ctx.beginPath();
      ctx.arc(sx, sy, c === this.selected ? 15 : 11, 0, Math.PI * 2);
      ctx.strokeStyle = c === this.selected ? '#ffd88a' : 'rgba(255,216,138,0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 国界（含南海断续线）最后再描一遍细金线：任何图标、名牌都不会盖住它
    if (this.borderPath) {
      this._worldTransform();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = '#e9d6a6';
      ctx.lineWidth = clamp(z * 2.4, 1.1, 1.6) / z;
      this._strokeLayer(this.borderPath, this.borderChunks);
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }
  }

  // 城市名牌：plate=true 时带底板，名字后跟一个小数字（GDP 视角显示金币 + GDP，其余显示人口）
  _cityLabel(c, plate, metric, hot) {
    const big = c.tier === 'megacity';
    const fs = plate ? ({ megacity: 13, large: 12, medium: 11.5, small: 11 }[c.tier] || 11) : ({ megacity: 12.5, large: 11.5, medium: 11, small: 10.5 }[c.tier] || 10.5);
    const weight = 600;
    const name = mapName(c.name);
    const font = `${weight} ${fs}px ${SERIF}`;
    const nameW = this._tw(font, name);
    if (!plate) return { name, font, fs, nameW, w: nameW + 4, h: fs + 4, plate: false, hot, big };
    const v = metric === 'gdp' ? c.stats?.gdp_yi : c.stats?.population_wan;
    // 缺数据的城市名牌只写名字，不写“缺”（面板里照样写“缺”和估算说明）
    if (!isNum(v)) return { name, font, fs, nameW, sub: null, metric, missing: true, w: 7 + nameW + 7, h: fs + 8, plate: true, hot, big };
    const sub = metric === 'gdp' ? fmtGdpShort(v) : fmtPopShort(v);
    const subFont = `600 ${fs - 1.5}px ${FONT}`;
    const subW = this._tw(subFont, sub);
    const g = q2((fs - 2) / 2);
    const w = 7 + nameW + 6 + g * 2 + 3 + subW + 7;
    return { name, font, fs, nameW, sub, subFont, subW, g, metric, missing: !isNum(v), w, h: fs + 8, plate: true, hot, big };
  }

  _labelBox(L, sx, sy, R, k) {
    const gap = 4, w = L.w, h = L.h;
    const rx = sx + R * 1.35 + gap, lx = sx - R * 1.35 - gap - w;
    const pos = [
      [rx, sy - h / 2],                            // 右
      [lx, sy - h / 2],                            // 左
      [sx - w / 2, sy - R * 1.3 - gap - h],        // 上
      [sx - w / 2, sy + R + gap],                  // 下
      [rx - R, sy - R - h],                        // 右上
      [rx - R, sy + R * 0.6],                      // 右下
      [lx + R, sy - R - h],                        // 左上
      [lx + R, sy + R * 0.6],                      // 左下
    ][k];
    return { x0: pos[0], y0: pos[1], x1: pos[0] + w, y1: pos[1] + h };
  }

  _placeLabel(L, sx, sy, R, collides, offScreen) {
    let fallback = null;
    for (let k = 0; k < 8; k++) {
      const b = this._labelBox(L, sx, sy, R, k);
      if (collides(b) || offScreen(b)) continue;
      if (!this._crossesBorder(b)) return b;
      fallback ||= b;
    }
    return fallback;
  }

  /** 名牌是否压在国界上（按格子粗判：框内中线取 3 个点） */
  _crossesBorder(b) {
    const ym = (b.y0 + b.y1) / 2;
    for (const x of [b.x0 + 2, (b.x0 + b.x1) / 2, b.x1 - 2]) {
      const [wx, wy] = this.toWorld(x, ym);
      const i = this.m.cellAtXY(wx, wy);
      if (i >= 0 && this.borderCell[i]) return true;
    }
    return false;
  }

  _drawCityLabel(ctx, L, b) {
    if (!L.plate) {
      drawLabel(ctx, L.name, b.x0 + 2, (b.y0 + b.y1) / 2, L.fs, L.hot ? '#ffd88a' : (L.big ? '#ffffff' : '#e7e9ec'), 'middle', 'left', L.big || L.hot ? 600 : 500);
      return;
    }
    const d = this.dpr;
    ctx.beginPath();
    ctx.roundRect(b.x0 + 0.5, b.y0 + 0.5, b.x1 - b.x0 - 1, b.y1 - b.y0 - 1, 2);
    const pg = ctx.createLinearGradient(0, b.y0, 0, b.y1); pg.addColorStop(0, 'rgba(46,32,17,0.94)'); pg.addColorStop(1, 'rgba(18,12,7,0.94)');
    ctx.fillStyle = pg; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = L.hot ? '#ffe7a6' : (L.big ? 'rgba(232,192,110,0.85)' : 'rgba(201,154,69,0.55)'); ctx.stroke();
    const ym = (b.y0 + b.y1) / 2;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.font = L.font; ctx.fillStyle = L.hot ? '#ffe7a6' : (L.big ? '#fff3d4' : '#ecdfc0');
    ctx.fillText(L.name, b.x0 + 7, ym + 0.5);
    if (!L.sub) return;
    const gx = b.x0 + 7 + L.nameW + 6 + L.g;
    blit(ctx, L.metric === 'gdp' ? coinSprite(L.g, d) : personSprite(L.g, d), gx, ym);
    ctx.font = L.subFont;
    ctx.fillStyle = L.missing ? '#8b95a3' : (L.metric === 'gdp' ? '#efcb6a' : '#b9c6d6');
    ctx.fillText(L.sub, gx + L.g + 3, ym + 0.5);
  }

  // ------------------------------------------------------------------ 拾取
  hitTest(sx, sy) {
    let best = null, bd = Infinity;
    for (const d of this.drawnCities) {
      const dd = (d.sx - sx) ** 2 + (d.sy - sy) ** 2;
      if (dd < d.r * d.r * 2.2 && dd < bd) { bd = dd; best = { city: d.c }; }
    }
    for (const d of this.drawnWonders) {
      const dd = (d.sx - sx) ** 2 + (d.sy - sy) ** 2;
      if (dd < d.r * d.r && dd < bd) { bd = dd; best = { wonder: d.w }; }
    }
    if (!best) {
      for (const d of this.drawnDistricts) {
        const dd = (d.sx - sx) ** 2 + (d.sy - sy) ** 2;
        if (dd < d.r * d.r && dd < bd) { bd = dd; best = { district: d.dd }; }
      }
    }
    const [wx, wy] = this.toWorld(sx, sy);
    let idx = this.m.cellAtXY(wx, wy);
    if (idx >= 0 && this.hidden[idx]) idx = -1;
    return { ...(best || {}), idx };
  }

  // ------------------------------------------------------------------ 输入
  _bindInput() {
    const cv = this.canvas;
    const pts = new Map();
    let down = null, pinch = null;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, pos(e));
      this.anim = null;
      if (pts.size === 1) {
        const [x, y] = pos(e);
        down = { x, y, lx: x, ly: y, t: performance.now(), moved: 0, type: e.pointerType };
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 };
        if (down) down.moved = 99;
      }
    });
    cv.addEventListener('pointermove', (e) => {
      const p = pos(e);
      if (!pts.has(e.pointerId)) {
        if (e.pointerType === 'mouse') this._hover(p[0], p[1]);
        return;
      }
      pts.set(e.pointerId, p);
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        this.panBy(mx - pinch.mx, my - pinch.my);
        if (pinch.d > 0) this.zoomAt(mx, my, d / pinch.d);
        pinch = { d, mx, my };
        this.dragging = true;
      } else if (down) {
        const dx = p[0] - down.lx, dy = p[1] - down.ly;
        down.moved += Math.abs(dx) + Math.abs(dy);
        down.lx = p[0]; down.ly = p[1];
        if (down.moved > 4) {
          this.dragging = true;
          cv.style.cursor = 'grabbing';
          this.panBy(dx, dy);
          this.emit('leave');
        }
      }
    });
    const end = (e) => {
      const p = pos(e);
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) {
        if (down && down.moved <= 6 && performance.now() - down.t < 600 && e.type === 'pointerup') {
          const hit = this.hitTest(p[0], p[1]);
          this.emit('click', hit, p, down.type);
        }
        down = null;
        this.dragging = false;
        cv.style.cursor = '';
        this.request();
      } else if (pts.size === 1) {
        const [q] = [...pts.values()];
        down = { x: q[0], y: q[1], lx: q[0], ly: q[1], t: 0, moved: 99 };
      }
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pts.size) { this.hoverIdx = -1; this.request(); this.emit('leave'); } });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [x, y] = pos(e);
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 36; else if (e.deltaMode === 2) dy *= 400;
      this.anim = null;
      this.zoomAt(x, y, Math.exp(-clamp(dy, -300, 300) * 0.0016));
      this._hover(x, y);
    }, { passive: false });
    cv.addEventListener('dblclick', (e) => { const [x, y] = pos(e); this.zoomAt(x, y, 2); });
  }

  _hover(x, y) {
    const hit = this.hitTest(x, y);
    const idx = hit.idx;
    this.canvas.style.cursor = hit.city || hit.wonder || hit.district ? 'pointer' : '';
    if (idx !== this.hoverIdx) { this.hoverIdx = idx; this.request(); }
    this.emit('hover', hit, [x, y]);
  }

  // 键盘：方向键平移，+/- 缩放
  handleKey(e) {
    const step = 90;
    const map = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (map[e.key]) { this.anim = null; this.panBy(...map[e.key]); return true; }
    if (e.key === '+' || e.key === '=') { this.zoomAt(this.W / 2, this.H / 2, 1.4); return true; }
    if (e.key === '-' || e.key === '_') { this.zoomAt(this.W / 2, this.H / 2, 1 / 1.4); return true; }
    if (e.key === '0') { this.fitAll(); return true; }
    return false;
  }
}

// ==================================================================== 绘制小件
export const SERIF = '"JZ Serif UI", "Source Han Serif SC", "Noto Serif KR", "Noto Serif SC", "Songti SC", serif';
export const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif';

/** 지도 라벨용 약칭: 괄호 표기와 행정 단위 접미사를 떼고 첫 단어만 씁니다. 패널과 검색에는 전체 이름을 씁니다. */
export function mapName(name) {
  const base = name.replace(/\(.*\)$/, '');
  if (/(자치주|자치현|특별행정구|지구)$/.test(base)) return base.split(' ')[0];
  return base;
}

function shortProv(name) {
  if (/^산시성\(/.test(name)) return name.replace(/성/, '');
  const base = name.replace(/\(.*\)$/, '');
  if (/(자치구|특별행정구)$/.test(base)) return base.split(' ')[0];
  return base.replace(/성$/, '');
}

function linesToPath(src) {
  if (!src) return null;
  const p = new Path2D();
  let any = false;
  const addLine = (pts) => {
    if (!Array.isArray(pts) || pts.length < 2) return;
    p.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) p.lineTo(pts[k][0], pts[k][1]);
    any = true;
  };
  const walk = (x) => {
    if (!x) return;
    if (Array.isArray(x)) {
      if (x.length && typeof x[0]?.[0] === 'number') addLine(x);
      else x.forEach(walk);
    } else if (typeof x === 'object') {
      walk(x.coords || x.coordinates || x.points || x.lines);
    }
  };
  walk(src);
  return any ? p : null;
}

const CHUNK_KM = 250;
/** 折线按线段中点分桶，每桶一条 Path2D；跨桶处断开（圆角线帽看不出接缝） */
function linesToChunks(src) {
  if (!src) return null;
  const chunks = new Map();
  const B = CHUNK_KM;
  const addLine = (pts) => {
    if (!Array.isArray(pts) || pts.length < 2) return;
    let cur = null, curKey = null;
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
      const key = Math.floor((ax + bx) / 2 / B) * 100000 + Math.floor((ay + by) / 2 / B);
      if (key !== curKey) {
        cur = chunks.get(key);
        if (!cur) chunks.set(key, (cur = new Path2D()));
        cur.moveTo(ax, ay); curKey = key;
      }
      cur.lineTo(bx, by);
    }
  };
  const walk = (x) => {
    if (!x) return;
    if (Array.isArray(x)) { if (x.length && typeof x[0]?.[0] === 'number') addLine(x); else x.forEach(walk); }
    else if (typeof x === 'object') walk(x.coords || x.coordinates || x.points || x.lines);
  };
  walk(src);
  return chunks.size ? chunks : null;
}

function labelBox(ctx, text, x, y, size, align = 'center') {
  ctx.font = `${size}px ${FONT}`;
  const w = ctx.measureText(text).width;
  const x0 = align === 'left' ? x : x - w / 2;
  return { x0: x0 - 2, x1: x0 + w + 2, y0: y - size * 0.7, y1: y + size * 0.7 + (align === 'center' ? size : 0) };
}

function drawLabel(ctx, text, x, y, size, color, baseline = 'middle', align = 'center', weight = 400) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(8,10,14,0.85)';
  ctx.lineWidth = 3.2;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function drawCityIcon(ctx, x, y, r, tier, hot) {
  ctx.beginPath();
  if (tier === 'megacity' || tier === 'large') {
    ctx.rect(x - r, y - r, r * 2, r * 2);
  } else {
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fillStyle = hot ? '#ffd88a' : '#f4efe4';
  ctx.strokeStyle = '#11151a';
  ctx.lineWidth = 1.6;
  ctx.fill(); ctx.stroke();
  if (tier === 'megacity') {
    ctx.beginPath();
    ctx.rect(x - r * 0.45, y - r * 0.45, r * 0.9, r * 0.9);
    ctx.fillStyle = '#11151a';
    ctx.fill();
  }
}

function drawStar(ctx, x, y, r, active) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.shadowColor = 'rgba(255,200,80,0.7)';
  ctx.shadowBlur = active ? 14 : 7;
  ctx.fillStyle = active ? '#fff1c2' : '#ffcf5a';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#3a2a08';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawGlyph(ctx, f, x, y, s) {
  const col = FEATURE_META[f]?.color || '#ddd';
  ctx.save();
  ctx.fillStyle = col;
  ctx.strokeStyle = 'rgba(13,16,20,0.85)';
  ctx.lineWidth = Math.min(1.2, s * 0.16);
  ctx.beginPath();
  switch (f) {
    case 'airport': // 菱形
      ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath();
      break;
    case 'port': // 圆环 + 竖线（锚意）
      ctx.arc(x, y, s * 0.85, 0, Math.PI * 2);
      break;
    case 'power': // 闪电
      ctx.moveTo(x + s * 0.2, y - s); ctx.lineTo(x - s * 0.6, y + s * 0.15); ctx.lineTo(x - s * 0.05, y + s * 0.15);
      ctx.lineTo(x - s * 0.25, y + s); ctx.lineTo(x + s * 0.65, y - s * 0.2); ctx.lineTo(x + s * 0.05, y - s * 0.2); ctx.closePath();
      break;
    case 'university': // 三角屋顶 + 底座
      ctx.moveTo(x - s, y - s * 0.05); ctx.lineTo(x, y - s); ctx.lineTo(x + s, y - s * 0.05); ctx.closePath();
      ctx.rect(x - s * 0.7, y + s * 0.1, s * 1.4, s * 0.75);
      break;
    case 'nuclear': // 六边形
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        if (k) ctx.lineTo(x + s * Math.cos(a), y + s * Math.sin(a)); else ctx.moveTo(x + s * Math.cos(a), y + s * Math.sin(a));
      }
      ctx.closePath();
      break;
    case 'hydro_mega': // 倒三角（水滴意）
      ctx.moveTo(x - s, y - s * 0.7); ctx.lineTo(x + s, y - s * 0.7); ctx.lineTo(x, y + s); ctx.closePath();
      break;
    case 'wonder': // 五角星
      for (let k = 0; k < 10; k++) {
        const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? s * 0.45 : s;
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      break;
    case 'rail_hub': // 圆角方块
      ctx.rect(x - s * 0.85, y - s * 0.85, s * 1.7, s * 1.7);
      break;
    default:
      ctx.arc(x, y, s * 0.7, 0, Math.PI * 2);
  }
  ctx.fill(); ctx.stroke();
  if (f === 'port') {
    ctx.beginPath(); ctx.moveTo(x, y - s * 0.5); ctx.lineTo(x, y + s * 0.5); ctx.moveTo(x - s * 0.4, y + s * 0.1); ctx.lineTo(x + s * 0.4, y + s * 0.1);
    ctx.strokeStyle = '#0d1014'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  if (f === 'rail_hub') {
    ctx.beginPath(); ctx.moveTo(x - s * 0.5, y - s * 0.25); ctx.lineTo(x + s * 0.5, y - s * 0.25); ctx.moveTo(x - s * 0.5, y + s * 0.25); ctx.lineTo(x + s * 0.5, y + s * 0.25);
    ctx.strokeStyle = '#0d1014'; ctx.lineWidth = 1.3; ctx.stroke();
  }
  ctx.restore();
}

function hash2(q, r) {
  const h = Math.sin(q * 127.1 + r * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function fmtGdpShort(yi) {
  if (!isNum(yi)) return '결측';
  if (yi >= 10000) return `${(yi / 10000).toFixed(1)}조`; // 10 万亿以上也保留 1 位，否则广东 14.6 万亿会显示成 15 万亿
  if (yi >= 100) return `${Math.round(yi)}억`;
  return `${+yi.toPrecision(2)}억`;
}
function fmtPopShort(wan) {
  if (!isNum(wan)) return '결측';
  if (wan >= 10000) return `${(wan / 10000).toFixed(2)}억 명`;
  if (wan >= 10) return `${Math.round(wan)}만 명`;
  return `${+wan.toPrecision(2)}만 명`;
}

// 近海缓冲格分两类：海岸一侧（真正的海）与陆地国界外侧（邻国陆地）。后者不画。
// 用一个粗略的“海域多边形”（经纬度）判别：鸭绿江口以南、北仑河口以东为海；仅用于判定缓冲格，不改任何边界。
const SEA_POLY = [[124.28, 41.3], [124.28, 39.9], [124.75, 39.55], [125.4, 39.0], [125.6, 37.6], [126.2, 34.0], [132, 30], [132, 0],
  [100, 0], [104.5, 10], [105.9, 18.8], [106.75, 20.2], [107.2, 20.85], [107.85, 21.35], [108.08, 21.52], [108.08, 41.3]];
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function seaSideMask(m) {
  const out = new Uint8Array(m.n);
  for (let i = 0; i < m.n; i++) {
    const c = m.cells[i];
    if (c.prov || !m.isWater(i)) continue; // 只看没有省份归属的近海缓冲格（内陆湖泊有归属）
    if (!inPoly(c.lon, c.lat, SEA_POLY)) out[i] = 1;
  }
  return out;
}
/**
 * 内海空洞：被已有格子完全围住、从网格外圈走不到的空位（如渤海中部离岸超过两圈的海面）。
 * 只保留四周全是“画出来的”水域格的空洞（国界外侧被隐藏的缓冲格围住的不补，避免在邻国一侧多出海面）。
 * 返回 [{q, r, x, y, nb}]，nb 为一个相邻水域格的下标，补画时用它在当前视角下的颜色。
 */
function seaHoles(m, hidden) {
  const cells = m.cells, hex = m.hexKm, hh = (hex * Math.sqrt(3)) / 2;
  let q0 = Infinity, q1 = -Infinity, r0 = Infinity, r1 = -Infinity;
  for (const c of cells) { if (c.q < q0) q0 = c.q; if (c.q > q1) q1 = c.q; if (c.r < r0) r0 = c.r; if (c.r > r1) r1 = c.r; }
  q0 -= 1; q1 += 1; r0 -= 1; r1 += 1;
  const W = q1 - q0 + 1, H = r1 - r0 + 1;
  const at = new Int32Array(W * H).fill(-1);
  cells.forEach((c, i) => { at[(c.r - r0) * W + (c.q - q0)] = i; });
  const outside = new Uint8Array(W * H);
  const stack = [];
  const push = (q, r) => { const k = r * W + q; if (q < 0 || r < 0 || q >= W || r >= H || outside[k] || at[k] >= 0) return; outside[k] = 1; stack.push(k); };
  for (let q = 0; q < W; q++) { push(q, 0); push(q, H - 1); }
  for (let r = 0; r < H; r++) { push(0, r); push(W - 1, r); }
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
  while (stack.length) { const k = stack.pop(), q = k % W, r = (k - q) / W; for (const [dq, dr] of D) push(q + dq, r + dr); }
  // 空洞按连通块收集，整块四周都是可见水域格才补
  const seen = new Uint8Array(W * H), out = [];
  for (let k0 = 0; k0 < W * H; k0++) {
    if (at[k0] >= 0 || outside[k0] || seen[k0]) continue;
    const comp = [], st = [k0]; seen[k0] = 1;
    let ok = true;
    while (st.length) {
      const k = st.pop(), q = k % W, r = (k - q) / W;
      let nb = -1;
      for (const [dq, dr] of D) {
        const kk = (r + dr) * W + (q + dq), i = at[kk];
        if (i >= 0) { if (!m.isWater(i) || hidden[i]) ok = false; else nb = i; }
        else if (!seen[kk] && !outside[kk]) { seen[kk] = 1; st.push(kk); }
      }
      comp.push({ q: q + q0, r: r + r0, nb });
    }
    if (!ok) continue;
    for (const h of comp) {
      if (h.nb < 0) h.nb = comp.find((o) => o.nb >= 0)?.nb ?? -1;
      if (h.nb < 0) continue;
      out.push({ q: h.q, r: h.r, x: hex * (h.q + h.r / 2), y: hh * h.r, nb: h.nb });
    }
  }
  return out;
}

/** 国界线经过的格子（名牌避让用） */
function borderCells(m, src) {
  const out = new Uint8Array(m.n);
  const mark = (x, y) => { const i = m.cellAtXY(x, y); if (i >= 0) out[i] = 1; };
  const line = (pts) => {
    for (let k = 1; k < pts.length; k++) {
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6));
      for (let j = 0; j <= n; j++) mark(x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n);
    }
  };
  const walk = (x) => {
    if (!x) return;
    if (Array.isArray(x)) { if (x.length && typeof x[0]?.[0] === 'number') line(x); else x.forEach(walk); }
    else if (typeof x === 'object') walk(x.coords || x.coordinates || x.points || x.lines);
  };
  walk(src);
  return out;
}

export { SQ3 };
