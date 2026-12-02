// 南海诸岛小图：固定在地图右下角，任何视角、任何面板状态下都显示（地图合规要求）。
import { FONT } from './map.js';

export class NanhaiInset {
  constructor(host, model) {
    this.host = host;
    this.m = model;
    this.canvas = host.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    const nh = model.layers?.nanhai_inset || null;
    this.nh = nh;
    this.bbox = normBbox(nh?.bbox) || { x0: -1300, y0: -3800, x1: 600, y1: -1100 };
    const b = this.bbox;
    this.landCells = [];
    for (let i = 0; i < model.n; i++) {
      const x = model.X[i], y = model.Y[i];
      if (x >= b.x0 - 30 && x <= b.x1 + 30 && y >= b.y0 - 30 && y <= b.y1 + 30 && !model.isWater(i)) this.landCells.push(i);
    }
    new ResizeObserver(() => this.draw()).observe(host);
    this.draw();
  }

  draw() {
    const cv = this.canvas;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    const ctx = this.ctx;
    const b = this.bbox;
    const s = Math.min(w / (b.x1 - b.x0), h / (b.y1 - b.y0));
    const ox = (w - (b.x1 - b.x0) * s) / 2, oy = (h - (b.y1 - b.y0) * s) / 2;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = '#17283a';
    ctx.fillRect(0, 0, w, h);
    // 世界坐标 -> 小图像素
    ctx.setTransform(s * d, 0, 0, -s * d, (ox - b.x0 * s) * d, (oy + b.y1 * s) * d);
    ctx.save();
    ctx.beginPath(); ctx.rect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); ctx.clip();
    // 陆地格
    const r = this.m.size * 1.08;
    const p = new Path2D();
    for (const i of this.landCells) {
      const x = this.m.X[i], y = this.m.Y[i];
      p.moveTo(x + r * Math.cos(Math.PI / 6), y + r * Math.sin(Math.PI / 6));
      for (let k = 1; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        p.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
      }
      p.closePath();
    }
    ctx.fillStyle = '#5b6a55';
    ctx.fill(p);
    // 海岸 / 国界
    const border = toPath(this.m.layers?.border);
    if (border) { ctx.strokeStyle = '#e9d6a6'; ctx.lineWidth = 1.1 / s; ctx.stroke(border); }
    // 断续线
    const lines = toPath(this.nh?.lines);
    if (lines) {
      ctx.strokeStyle = '#e9d6a6';
      ctx.lineWidth = 2 / s;
      ctx.lineCap = 'round';
      ctx.stroke(lines);
    }
    // 岛礁
    ctx.fillStyle = '#f3e7c4';
    for (const isl of this.nh?.islands || []) {
      const pts = islandPoints(isl);
      if (pts.length === 1) {
        ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], 1.4 / s, 0, Math.PI * 2); ctx.fill();
      } else if (pts.length > 1) {
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        pts.slice(1).forEach((q) => ctx.lineTo(q[0], q[1]));
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.font = `500 11px ${FONT}`;
    ctx.fillStyle = '#e9e2cf';
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(this.nh?.label || '남중국해 제도', w - 6, h - 5);
  }
}

function normBbox(bb) {
  if (Array.isArray(bb) && bb.length === 4) return { x0: Math.min(bb[0], bb[2]), y0: Math.min(bb[1], bb[3]), x1: Math.max(bb[0], bb[2]), y1: Math.max(bb[1], bb[3]) };
  if (bb && typeof bb === 'object' && 'x0' in bb) return bb;
  return null;
}

function islandPoints(isl) {
  if (Array.isArray(isl)) {
    if (typeof isl[0] === 'number') return [isl];
    if (Array.isArray(isl[0])) return isl;
  }
  if (isl && typeof isl === 'object') {
    if (Array.isArray(isl.xy)) return [isl.xy];
    if (Array.isArray(isl.coords)) return islandPoints(isl.coords);
  }
  return [];
}

function toPath(src) {
  if (!src) return null;
  const p = new Path2D();
  let any = false;
  const walk = (x) => {
    if (!x) return;
    if (Array.isArray(x)) {
      if (x.length >= 2 && typeof x[0]?.[0] === 'number') {
        p.moveTo(x[0][0], x[0][1]);
        for (let k = 1; k < x.length; k++) p.lineTo(x[k][0], x[k][1]);
        any = true;
      } else x.forEach(walk);
    } else if (typeof x === 'object') walk(x.coords || x.coordinates || x.points);
  };
  walk(src);
  return any ? p : null;
}
