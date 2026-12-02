// 原创几何图标：城市徽记、奇观徽章、特色城区徽标、金币与人口小符号。
// 全部用 Canvas 路径画，不用任何外部素材或字体图标。
// 地图上逐帧要画的图标先画进离屏“贴图”（按尺寸分级缓存），每帧只做 drawImage，避免 shadowBlur 之类的逐帧开销。
import { DISTRICT_META } from './config.js';

const INK = '#14181e';
const sprites = new Map();

/** 取（或生成）一张贴图：w/h 为 CSS 像素，draw(ctx, cx, cy) 在贴图中心作画 */
export function sprite(key, w, h, dpr, draw) {
  const k = `${key}|${w}|${h}|${dpr}`;
  let s = sprites.get(k);
  if (!s) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(w * dpr)); cv.height = Math.max(1, Math.ceil(h * dpr));
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    draw(c, w / 2, h / 2);
    s = { cv, w, h };
    if (sprites.size > 900) sprites.clear();
    sprites.set(k, s);
  }
  return s;
}
export const blit = (ctx, s, x, y) => ctx.drawImage(s.cv, x - s.w / 2, y - s.h / 2, s.w, s.h);
/** 尺寸按 0.5 像素分级，缩放时贴图数量有限 */
export const q2 = (v) => Math.round(v * 2) / 2;

// ------------------------------------------------------------------ 城市徽记（按 tier 分级的城墙 / 塔楼轮廓）
function crenels(c, x0, x1, y, h, n) {
  // 城垛：从 (x0,y) 沿顶边到 (x1,y)，切出 n 个齿（调用方已 moveTo 左下角）
  const w = (x1 - x0) / (n * 2 - 1);
  for (let k = 0; k < n; k++) {
    const a = x0 + k * 2 * w;
    c.lineTo(a, y); c.lineTo(a + w, y);
    if (k < n - 1) { c.lineTo(a + w, y + h); c.lineTo(a + 2 * w, y + h); }
  }
}
function block(c, x0, x1, top, bottom, h, n) {
  c.moveTo(x0, bottom); crenels(c, x0, x1, top, h, n); c.lineTo(x1, bottom);
}

export function drawEmblem(c, x, y, r, tier, hot) {
  const fill = hot ? '#ffd88a' : '#efe7d6';
  const side = hot ? '#d8ae5a' : '#cbbfa8';
  c.lineJoin = 'round';
  c.lineWidth = Math.max(0.9, r * 0.15);
  c.strokeStyle = 'rgba(16,19,24,0.92)';
  const shape = (fn, col = fill) => { c.beginPath(); fn(); c.closePath(); c.fillStyle = col; c.fill(); c.stroke(); };
  const B = y + r * 0.95;
  if (tier === 'megacity') {
    // 城墙 + 两侧角楼 + 中央主楼（尖顶）+ 城门
    shape(() => block(c, x - r * 1.2, x + r * 1.2, y - r * 0.12, B, r * 0.26, 4));
    shape(() => block(c, x - r * 1.25, x - r * 0.66, y - r * 0.62, B, r * 0.22, 2), side);
    shape(() => block(c, x + r * 0.66, x + r * 1.25, y - r * 0.62, B, r * 0.22, 2), side);
    shape(() => { c.moveTo(x - r * 0.36, B); c.lineTo(x - r * 0.36, y - r * 0.55); c.lineTo(x, y - r * 1.2); c.lineTo(x + r * 0.36, y - r * 0.55); c.lineTo(x + r * 0.36, B); });
    c.beginPath(); c.moveTo(x - r * 0.2, B); c.lineTo(x - r * 0.2, y + r * 0.55); c.arc(x, y + r * 0.55, r * 0.2, Math.PI, 0); c.lineTo(x + r * 0.2, B); c.closePath();
    c.fillStyle = INK; c.fill();
  } else if (tier === 'large') {
    // 城墙 + 两座塔楼
    shape(() => block(c, x - r * 1.1, x + r * 1.1, y - r * 0.05, B, r * 0.26, 3));
    shape(() => block(c, x - r * 0.98, x - r * 0.38, y - r * 0.85, B, r * 0.26, 2), side);
    shape(() => block(c, x + r * 0.38, x + r * 0.98, y - r * 0.85, B, r * 0.26, 2), side);
    c.beginPath(); c.rect(x - r * 0.15, y + r * 0.42, r * 0.3, B - y - r * 0.42); c.fillStyle = INK; c.fill();
  } else if (tier === 'medium') {
    // 单座方塔
    shape(() => block(c, x - r * 0.72, x + r * 0.72, y - r * 0.85, B, r * 0.3, 3));
    c.beginPath(); c.rect(x - r * 0.16, y - r * 0.15, r * 0.32, r * 0.42); c.fillStyle = INK; c.fill();
  } else {
    // 小屋：五边形
    shape(() => { c.moveTo(x - r * 0.75, y + r * 0.8); c.lineTo(x - r * 0.75, y - r * 0.1); c.lineTo(x, y - r * 0.85); c.lineTo(x + r * 0.75, y - r * 0.1); c.lineTo(x + r * 0.75, y + r * 0.8); });
  }
}
export const EMBLEM_R = { megacity: 7.2, large: 5.8, medium: 4.6, small: 3.6 };
export function emblemSprite(tier, r, hot, dpr) {
  const w = q2(r * 2.9 + 3), h = q2(r * 2.8 + 3);
  return sprite(`emb:${tier}:${hot ? 1 : 0}:${r}`, w, h, dpr, (c, cx, cy) => drawEmblem(c, cx, cy + r * 0.05, r, tier, hot));
}

// ------------------------------------------------------------------ 奇观徽章（形状区分类型，统一金色，带光晕）
function badgePath(c, type, x, y, s) {
  c.beginPath();
  switch (type) {
    case 'scenic_5a': // 菱形
      c.moveTo(x, y - s * 1.1); c.lineTo(x + s * 1.1, y); c.lineTo(x, y + s * 1.1); c.lineTo(x - s * 1.1, y); break;
    case 'national_park': // 盾形
      c.moveTo(x - s * 0.9, y - s * 0.95); c.lineTo(x + s * 0.9, y - s * 0.95); c.lineTo(x + s * 0.9, y - s * 0.1);
      c.quadraticCurveTo(x + s * 0.85, y + s * 0.7, x, y + s * 1.1); c.quadraticCurveTo(x - s * 0.85, y + s * 0.7, x - s * 0.9, y - s * 0.1); break;
    case 'university': // 六边形
      for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; c.lineTo(x + s * Math.cos(a), y + s * Math.sin(a)); } break;
    case 'mega_project': // 八边形
      for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + (k * Math.PI) / 4; c.lineTo(x + s * 1.02 * Math.cos(a), y + s * 1.02 * Math.sin(a)); } break;
    default: // 世界遗产：圆形
      c.arc(x, y, s, 0, Math.PI * 2);
  }
  c.closePath();
}
function badgeGlyph(c, type, x, y, s) {
  c.fillStyle = '#3a2a08'; c.strokeStyle = '#3a2a08';
  c.lineWidth = Math.max(0.9, s * 0.13); c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  switch (type) {
    case 'scenic_5a': // 双峰
      c.moveTo(x - s * 0.62, y + s * 0.35); c.lineTo(x - s * 0.2, y - s * 0.3); c.lineTo(x + s * 0.02, y + s * 0.02);
      c.lineTo(x + s * 0.25, y - s * 0.42); c.lineTo(x + s * 0.65, y + s * 0.35); c.closePath(); c.fill(); break;
    case 'national_park': // 松树
      c.moveTo(x, y - s * 0.62); c.lineTo(x + s * 0.36, y - s * 0.12); c.lineTo(x + s * 0.18, y - s * 0.12); c.lineTo(x + s * 0.46, y + s * 0.3);
      c.lineTo(x - s * 0.46, y + s * 0.3); c.lineTo(x - s * 0.18, y - s * 0.12); c.lineTo(x - s * 0.36, y - s * 0.12); c.closePath(); c.fill();
      c.fillRect(x - s * 0.08, y + s * 0.3, s * 0.16, s * 0.28); break;
    case 'university': // 方帽
      c.moveTo(x, y - s * 0.5); c.lineTo(x + s * 0.6, y - s * 0.2); c.lineTo(x, y + s * 0.1); c.lineTo(x - s * 0.6, y - s * 0.2); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(x - s * 0.34, y - s * 0.02); c.lineTo(x - s * 0.34, y + s * 0.3); c.quadraticCurveTo(x, y + s * 0.52, x + s * 0.34, y + s * 0.3); c.lineTo(x + s * 0.34, y - s * 0.02); c.fill(); break;
    case 'mega_project': // 拱桥
      c.moveTo(x - s * 0.66, y - s * 0.12); c.lineTo(x + s * 0.66, y - s * 0.12); c.stroke();
      c.beginPath(); c.moveTo(x - s * 0.56, y + s * 0.42); c.quadraticCurveTo(x, y - s * 0.55, x + s * 0.56, y + s * 0.42); c.stroke();
      c.beginPath(); for (const dx of [-0.3, 0, 0.3]) { c.moveTo(x + dx * s, y - s * 0.12); c.lineTo(x + dx * s, y + (dx ? 0.06 : -0.05) * s); } c.stroke(); break;
    default: // 世界遗产：三角山花 + 柱廊
      c.moveTo(x - s * 0.62, y - s * 0.18); c.lineTo(x, y - s * 0.6); c.lineTo(x + s * 0.62, y - s * 0.18); c.closePath(); c.fill();
      for (const dx of [-0.4, -0.13, 0.13, 0.4]) c.fillRect(x + dx * s - s * 0.06, y - s * 0.12, s * 0.12, s * 0.48);
      c.fillRect(x - s * 0.62, y + s * 0.38, s * 1.24, s * 0.13);
  }
}
export function drawBadge(c, type, x, y, s, active, glow = true) {
  if (glow) {
    const g = c.createRadialGradient(x, y, s * 0.6, x, y, s * 2);
    g.addColorStop(0, active ? 'rgba(255,236,170,0.75)' : 'rgba(255,205,90,0.45)');
    g.addColorStop(1, 'rgba(255,205,90,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, s * 2, 0, Math.PI * 2); c.fill();
  }
  badgePath(c, type, x, y, s);
  const f = c.createLinearGradient(x, y - s, x, y + s);
  f.addColorStop(0, active ? '#fff4cf' : '#ffe08a'); f.addColorStop(1, active ? '#f4cf72' : '#d6a23a');
  c.fillStyle = f; c.fill();
  c.lineWidth = Math.max(1, s * 0.14); c.strokeStyle = active ? '#ffffff' : '#3a2a08'; c.lineJoin = 'round'; c.stroke();
  if (s >= 3.2) badgeGlyph(c, type, x, y, s);
}
export function badgeSprite(type, s, active, dpr) {
  const w = q2(s * 4.2 + 2);
  return sprite(`bdg:${type}:${active ? 1 : 0}:${s}`, w, w, dpr, (c, cx, cy) => drawBadge(c, type, cx, cy, s, active));
}

// ------------------------------------------------------------------ 特色城区徽标（小六边形底，颜色＝城区类别，几何符号）
function districtGlyph(c, g, x, y, s) {
  c.fillStyle = INK; c.strokeStyle = INK; c.lineCap = 'round'; c.lineJoin = 'round';
  c.lineWidth = Math.max(0.9, s * 0.14);
  c.beginPath();
  switch (g) {
    case 'chip': // 电子城：芯片
      c.rect(x - s * 0.32, y - s * 0.32, s * 0.64, s * 0.64); c.stroke(); c.beginPath();
      for (const d of [-0.16, 0.16]) {
        c.moveTo(x + d * s, y - s * 0.32); c.lineTo(x + d * s, y - s * 0.55); c.moveTo(x + d * s, y + s * 0.32); c.lineTo(x + d * s, y + s * 0.55);
        c.moveTo(x - s * 0.32, y + d * s); c.lineTo(x - s * 0.55, y + d * s); c.moveTo(x + s * 0.32, y + d * s); c.lineTo(x + s * 0.55, y + d * s);
      }
      c.stroke(); break;
    case 'wheel': // 汽车城：车轮
      c.arc(x, y, s * 0.48, 0, Math.PI * 2); c.stroke(); c.beginPath();
      for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + (k * 2 * Math.PI) / 3; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * s * 0.48, y + Math.sin(a) * s * 0.48); }
      c.stroke(); c.beginPath(); c.arc(x, y, s * 0.13, 0, Math.PI * 2); c.fill(); break;
    case 'gear': // 制造重镇：齿轮
      for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8; const rr = k % 2 ? s * 0.42 : s * 0.6; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      c.closePath(); c.fill(); c.beginPath(); c.arc(x, y, s * 0.17, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill(); break;
    case 'anchor': // 港口枢纽：锚
      c.moveTo(x, y - s * 0.55); c.lineTo(x, y + s * 0.5); c.moveTo(x - s * 0.28, y - s * 0.28); c.lineTo(x + s * 0.28, y - s * 0.28);
      c.moveTo(x - s * 0.5, y + s * 0.08); c.quadraticCurveTo(x - s * 0.45, y + s * 0.5, x, y + s * 0.5); c.quadraticCurveTo(x + s * 0.45, y + s * 0.5, x + s * 0.5, y + s * 0.08); c.stroke(); break;
    case 'orbit': // 科技园区：轨道
      c.ellipse(x, y, s * 0.6, s * 0.24, -Math.PI / 5, 0, Math.PI * 2); c.stroke(); c.beginPath();
      c.ellipse(x, y, s * 0.6, s * 0.24, Math.PI / 5, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(x, y, s * 0.14, 0, Math.PI * 2); c.fill(); break;
    case 'rocket': // 航空航天：火箭
      c.moveTo(x, y - s * 0.62); c.quadraticCurveTo(x + s * 0.28, y - s * 0.2, x + s * 0.2, y + s * 0.3); c.lineTo(x - s * 0.2, y + s * 0.3);
      c.quadraticCurveTo(x - s * 0.28, y - s * 0.2, x, y - s * 0.62); c.fill(); c.beginPath();
      c.moveTo(x - s * 0.2, y + s * 0.05); c.lineTo(x - s * 0.45, y + s * 0.5); c.lineTo(x - s * 0.15, y + s * 0.3);
      c.moveTo(x + s * 0.2, y + s * 0.05); c.lineTo(x + s * 0.45, y + s * 0.5); c.lineTo(x + s * 0.15, y + s * 0.3); c.fill(); break;
    case 'bolt': // 能源基地：闪电
      c.moveTo(x + s * 0.12, y - s * 0.62); c.lineTo(x - s * 0.38, y + s * 0.08); c.lineTo(x - s * 0.02, y + s * 0.08);
      c.lineTo(x - s * 0.14, y + s * 0.62); c.lineTo(x + s * 0.4, y - s * 0.12); c.lineTo(x + s * 0.04, y - s * 0.12); c.closePath(); c.fill(); break;
    case 'flask': // 化工基地：烧瓶
      c.moveTo(x - s * 0.14, y - s * 0.55); c.lineTo(x - s * 0.14, y - s * 0.12); c.lineTo(x - s * 0.5, y + s * 0.5); c.lineTo(x + s * 0.5, y + s * 0.5);
      c.lineTo(x + s * 0.14, y - s * 0.12); c.lineTo(x + s * 0.14, y - s * 0.55); c.closePath(); c.fill(); break;
    case 'stack': // 金融中心：钱币叠摞
      for (const dy of [0.3, 0.02, -0.26]) { c.moveTo(x - s * 0.45, y + dy * s); c.rect(x - s * 0.45, y + dy * s - s * 0.1, s * 0.9, s * 0.2); }
      c.fill(); break;
    case 'crate': // 商贸物流：货箱
      c.rect(x - s * 0.45, y - s * 0.4, s * 0.9, s * 0.8); c.stroke(); c.beginPath();
      c.moveTo(x - s * 0.45, y - s * 0.08); c.lineTo(x + s * 0.45, y - s * 0.08); c.moveTo(x, y - s * 0.4); c.lineTo(x, y - s * 0.08); c.stroke(); break;
    case 'book': // 高校学府：书
      c.moveTo(x, y - s * 0.3); c.quadraticCurveTo(x - s * 0.3, y - s * 0.48, x - s * 0.58, y - s * 0.36); c.lineTo(x - s * 0.58, y + s * 0.4);
      c.quadraticCurveTo(x - s * 0.3, y + s * 0.28, x, y + s * 0.46); c.quadraticCurveTo(x + s * 0.3, y + s * 0.28, x + s * 0.58, y + s * 0.4);
      c.lineTo(x + s * 0.58, y - s * 0.36); c.quadraticCurveTo(x + s * 0.3, y - s * 0.48, x, y - s * 0.3); c.fill();
      c.beginPath(); c.moveTo(x, y - s * 0.28); c.lineTo(x, y + s * 0.44); c.strokeStyle = 'rgba(255,255,255,0.6)'; c.stroke(); break;
    default:
      c.arc(x, y, s * 0.3, 0, Math.PI * 2); c.fill();
  }
}
export function drawDistrict(c, type, x, y, s) {
  const meta = DISTRICT_META[type] || { color: '#9aa6b3', glyph: 'dot' };
  c.beginPath();
  for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; c.lineTo(x + s * Math.cos(a), y + s * Math.sin(a)); }
  c.closePath();
  c.fillStyle = meta.color; c.fill();
  c.lineWidth = Math.max(1, s * 0.13); c.strokeStyle = 'rgba(10,12,16,0.9)'; c.stroke();
  if (s >= 4) districtGlyph(c, meta.glyph, x, y, s);
}
export function districtSprite(type, s, dpr) {
  const w = q2(s * 2.3 + 2);
  return sprite(`dst:${type}:${s}`, w, w, dpr, (c, cx, cy) => drawDistrict(c, type, cx, cy, s));
}

// ------------------------------------------------------------------ 名牌上的小符号
/** 金币：圆形金色币面 + 方孔（GDP 语义） */
export function drawCoin(c, x, y, s) {
  c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2);
  const g = c.createLinearGradient(x, y - s, x, y + s);
  g.addColorStop(0, '#ffe38f'); g.addColorStop(1, '#c9932c');
  c.fillStyle = g; c.fill();
  c.lineWidth = Math.max(0.8, s * 0.16); c.strokeStyle = '#5a4210'; c.stroke();
  c.beginPath(); c.arc(x, y, s * 0.66, 0, Math.PI * 2); c.strokeStyle = 'rgba(90,66,16,0.55)'; c.lineWidth = Math.max(0.6, s * 0.1); c.stroke();
  c.fillStyle = '#5a4210'; c.fillRect(x - s * 0.24, y - s * 0.24, s * 0.48, s * 0.48);
}
/** 人口：头 + 肩 */
export function drawPerson(c, x, y, s, col = '#b9c6d6') {
  c.fillStyle = col;
  c.beginPath(); c.arc(x, y - s * 0.42, s * 0.36, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.moveTo(x - s * 0.72, y + s * 0.85); c.quadraticCurveTo(x - s * 0.7, y - s * 0.05, x, y - s * 0.02);
  c.quadraticCurveTo(x + s * 0.7, y - s * 0.05, x + s * 0.72, y + s * 0.85); c.closePath(); c.fill();
}
export function coinSprite(s, dpr) { const w = q2(s * 2 + 2); return sprite(`coin:${s}`, w, w, dpr, (c, cx, cy) => drawCoin(c, cx, cy, s)); }
export function personSprite(s, dpr) { const w = q2(s * 2 + 2); return sprite(`ppl:${s}`, w, w, dpr, (c, cx, cy) => drawPerson(c, cx, cy, s)); }

/** 生成一个可放进 DOM 的小 canvas 图标（图例、资源栏、面板用） */
export function iconCanvas(size, draw, cls = 'glyph') {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  const cv = document.createElement('canvas');
  cv.width = Math.round(size * d); cv.height = Math.round(size * d);
  cv.className = cls;
  cv.style.width = `${size}px`; cv.style.height = `${size}px`;
  cv.setAttribute('aria-hidden', 'true');
  const c = cv.getContext('2d');
  c.scale(d, d);
  draw(c, size / 2, size / 2);
  return cv;
}
