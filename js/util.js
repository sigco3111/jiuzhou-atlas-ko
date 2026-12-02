// 通用小工具：安全建 DOM、数字格式化、颜色插值。
// 所有数据文本一律走 textContent，不拼 innerHTML。

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return node;
}

export function svgEl(tag, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    if (k === 'text') node.textContent = v;
    else node.setAttribute(k, String(v));
  }
  return node;
}

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function fmtNum(v, digits = 0) {
  if (!isNum(v)) return '결측';
  return v.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** 顾问等列表用的统一格式：百分比固定保留 1 位小数；其余数字取整并加千分位（小于 100 的非整数保留 1 位） */
export function fmtPct(v) {
  if (!isNum(v)) return '결측';
  return `${v.toLocaleString('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}
export function fmtStat(v, unit = '') {
  if (!isNum(v)) return '결측';
  if (unit === '%') return fmtPct(v);
  const s = Number.isInteger(v) || Math.abs(v) >= 100 ? fmtNum(Math.round(v), 0) : v.toLocaleString('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return unit ? `${s} ${unit}` : s;
}

export function fmtSmart(v) {
  if (!isNum(v)) return '결측';
  const a = Math.abs(v);
  if (a >= 1000) return fmtNum(v, 0);
  if (a >= 100) return fmtNum(v, 1);
  if (a >= 1) return fmtNum(v, 2);
  return fmtNum(v, 3);
}

export function fmtPop(wan) {
  if (!isNum(wan)) return '결측';
  if (wan >= 1) return `${fmtSmart(wan)} 만 명`;
  return `${fmtNum(wan * 10000, 0)} 명`;
}

export function fmtGdp(yi) {
  if (!isNum(yi)) return '결측';
  if (yi >= 1) return `${fmtSmart(yi)} 억 위안`;
  return `${fmtNum(yi * 10000, 0)} 만 위안`;
}

export function fmtValue(v, unit) {
  if (!isNum(v)) return '결측';
  if (unit === '%') return `${fmtNum(v, 1)}%`;
  return unit ? `${fmtSmart(v)} ${unit}` : fmtSmart(v);
}

export function safeUrl(u) {
  return typeof u === 'string' && /^https?:\/\//i.test(u.trim()) ? u.trim() : null;
}

export function hexToRgb(h) {
  const s = h.replace('#', '');
  const n = parseInt(s.length === 3 ? s.split('').map((c) => c + c).join('') : s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]) {
  const c = (x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

const mixCache = new Map();
export function mix(a, b, t) {
  const key = `${a}|${b}|${t}`;
  let v = mixCache.get(key);
  if (v === undefined) { v = mixRaw(a, b, t); if (mixCache.size < 20000) mixCache.set(key, v); }
  return v;
}
function mixRaw(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

/** 由若干色标生成 n 级查找表 */
export function buildLut(stops, n = 64) {
  const rgb = stops.map(hexToRgb);
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = t * (rgb.length - 1);
    const k = Math.min(rgb.length - 2, Math.floor(p));
    const f = p - k;
    const a = rgb[k], b = rgb[k + 1];
    out.push(rgbToHex([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]));
  }
  return out;
}

export function quantile(sorted, p) {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export function niceTicks(lo, hi, n = 5, log = false) {
  if (log) {
    const out = [];
    const a = Math.floor(Math.log10(lo)), b = Math.ceil(Math.log10(hi));
    for (let e = a; e <= b; e++) {
      for (const m of [1, 3]) {
        const v = m * 10 ** e;
        if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v);
      }
    }
    return out.length >= 2 ? out : [lo, hi];
  }
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 图例用的短数字：1.2万、3亿；百分比带 % */
export function fmtCompact(v, unit = '') {
  if (!isNum(v)) return '결측';
  const a = Math.abs(v);
  let s;
  if (a >= 1e8) s = `${+(v / 1e8).toPrecision(3)}억`;
  else if (a >= 1e4) s = `${+(v / 1e4).toPrecision(3)}만`;
  else if (a >= 1000) s = `${+(v / 1000).toPrecision(3)}천`;
  else s = `${+v.toPrecision(3)}`;
  return unit === '%' ? `${s}%` : s;
}

/** stats 里有值、但不是公报直接发布而是推算得到的字段（estimated_fields 去掉只用于地图分摊的 estimates） */
export function derivedFields(obj) {
  if (obj && obj._derived) return obj._derived;
  const ef = new Set(String(obj?.estimated_fields || '').split(',').map((x) => x.trim()).filter(Boolean));
  for (const k of Object.keys(obj?.estimates || {})) ef.delete(k);
  if (obj) Object.defineProperty(obj, '_derived', { value: ef, enumerable: false });
  return ef;
}

/** 占比类指标：公布值四舍五入为 0 时写“<0.05%”（例如香港第一产业），不写成 0% */
export function fmtShare(v) {
  if (!isNum(v)) return '결측';
  if (v === 0) return '<0.05%';
  return `${fmtNum(v, 1)}%`;
}

// ------------------------------------------------------------------ 面向读者的数据说明
// cities.json / sources.json 的说明字段里混有数据整理时的内部记录（抽取方式、替换过程、镜像站等），
// 页面只展示面向读者的口径与出处，内部记录不显示（原始字段不改，留在数据文件里备查）。
const INTERNAL = /即可替换|直下|查询词|字段为空|geo 领域|计划 \d+ 次|TLS|握手|脚本|网络恢复|网络失败|浏览器面板|一度可连|人工转录|文档串|`|已替换|已删除|首轮|误抓|抽取|人工校正|反爬|拒绝下载|返回\s*403|未检索到|检索只命中|检索|未采用|日志|动态加载|排版错位|直连|WebFetch|补录|\.csv|search_snippet|source_type|^official$|^none$|^mirror$|^page|^留空$|^原\s*[\d.]/;

/** 按顶层逗号切句：括号、引号、书名号里的逗号不切 */
function splitClauses(s, seps) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if ('（(“《「'.includes(ch)) depth++;
    else if ('）)”》」'.includes(ch)) depth = Math.max(0, depth - 1);
    if (!depth && seps.includes(ch)) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** 网站栏目标题清理：去掉网址残片、重复段，“人口民族”栏目名改写为“人口概况” */
export function cleanPageTitle(t) {
  const parts = String(t || '').replace(/人口民族/g, '人口概况').split(/\s*[_|]\s*|\s+-\s+|-(?=[一-龥])/)
    .map((x) => x.trim()).filter((x) => x && !/^www\.|^mirror$/i.test(x));
  return [...new Set(parts)].join(' · ');
}

/** 从 open 位置（指向左括号）找配对的右括号，返回 [内容, 结束下标]；不配对时取到结尾 */
function balanced(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if ('（('.includes(s[i])) depth++;
    else if ('）)'.includes(s[i]) && --depth === 0) return [s.slice(open + 1, i), i + 1, true];
  }
  return [s.slice(open + 1), s.length, false];
}

/** “取自 网址（页面标题）”改写为“取自“页面标题””，网址本身不在说明里显示（链接在来源列表里） */
function urlTitles(t) {
  const re = /取自\s*https?:\/\/[^\s（(，；”]+\s*/g;
  let out = '', last = 0, m;
  while ((m = re.exec(t))) {
    const end = m.index + m[0].length;
    out += t.slice(last, m.index);
    if ('（('.includes(t[end])) {
      const [title, stop, closed] = balanced(t, end);
      const ct = closed ? cleanPageTitle(title) : ''; // 标题被截断的不显示半截
      out += ct ? `取自“${ct}”` : '取自公开页面';
      last = stop; re.lastIndex = stop;
    } else { out += '取自公开页面'; last = end; }
  }
  return out + t.slice(last);
}

// 数据字段名在说明里出现时换成中文（其余字段名直接去掉）
const FIELD_ZH = { population_wan: '人口', gdp_yi: 'GDP', gdp_per_capita_yuan: '人均 GDP', area_km2: '面积', primary_share: '第一产业占比', secondary_share: '第二产业占比', tertiary_share: '第三产业占比', urbanization_rate: '城镇化率' };

/**
 * 去掉整理数据时留下的内部标记：原表脚注符号 §、“记0”、网页代码 scode150、出版物编号、字段名、文件名、镜像站等。
 * 例如“农渔矿§(<0.05%)记0”→“农渔矿<0.05%”，“(政府统计处 scode150 人口估计)”→“(政府统计处人口估计)”。
 */
export function stripMarks(text) {
  return String(text || '')
    .replace(/§\s*[（(]\s*(?:<|＜|少于)\s*0\.05\s*%\s*[）)]\s*[，,]?\s*记(?:为)?\s*0(?![.\d])/g, '<0.05%')
    .replace(/§\s*[（(][^（）()]*[）)]/g, '')
    .replace(/§/g, '')
    .replace(/[，,]?\s*记(?:为)?\s*0(?![.\d%])/g, '')
    .replace(/\s*\bscode\s*\d*\s*/gi, '')
    .replace(/[（(]\s*[A-Z][A-Z0-9_]{6,}\s*[）)]/g, '')
    .replace(/【([^】]*)】\s*/g, '$1：')
    .replace(/[^，,；;。（(：:]*(?:见|参见|详见)\s*(?:[\w.-]+\/)*[\w.-]+\.(?:md|geojson|json|csv|py|txt|tif|xlsx?)\b/gi, '')
    .replace(/\s*(?:[\w.-]+\/)*[\w.-]+\.(?:md|geojson|json|csv|py|txt|tif|xlsx?|conda)\b\s*/gi, '')
    .replace(/\s*\b(?:mirror|WebFetch|search_snippet|source_type)\b\s*/gi, '')
    .replace(/\s*\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b\s*/g, (m0) => FIELD_ZH[m0.trim()] || '')
    .replace(/[（(][^（）()]*`[^（）()]*[）)]/g, '')
    .replace(/`\s*`/g, '')
    .replace(/[（(]\s*[）)]/g, '')
    .replace(/([，,；;：:])\s*(?=[。；;，,）)]|$)/g, '')
    .replace(/^[，,；;。\s]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function readerNote(text) {
  if (!text) return '';
  let t = urlTitles(String(text))
    .replace(/[（(][^（）()]*(?:抽取|反爬|未采用|日志|检索|mirror|WebFetch|直连)[^（）()]*[）)]/gi, '') // 带内部记录的括注整段去掉
    .replace(/https?:\/\/[^\s（(，；”]+/g, '')
    .replace(/[（(]\s*mirror\s*[）)]?/gi, '');
  t = stripMarks(t)
    .replace(/人均GDP=GDP\/年末常住人口/g, '人均 GDP＝GDP÷年末常住人口')
    .replace(/三产=GDP-一产-二产/g, '第三产业增加值＝GDP−第一产业−第二产业')
    .replace(/改取/g, '取');
  const segs = [];
  for (let seg of splitClauses(t, '；;')) {
    const m = seg.split(/已替换[：:]/);
    if (m.length > 1) seg = m.slice(1).join('');
    const kept = splitClauses(seg, '，').map((c) => c.replace(/^已改用/, '取自').trim()).filter((c) => c && !INTERNAL.test(c));
    if (kept.length) segs.push(kept.join('，').replace(/\s+([，。；])/g, '$1').replace(/\s{2,}/g, ' ').trim());
  }
  return segs.join('；');
}

/**
 * 来源条目 {name,url}：url 里误带了“（栏目标题”的，拆成干净链接 + 读者可读的名称。
 * 栏目标题在 url 字段里常被截断，完整标题从说明文字（full，如 stats_note）里按同一网址找。
 */
export function cleanSource(item, full = '') {
  const name0 = typeof item === 'string' ? '' : item?.name || item?.org || '';
  const raw = typeof item === 'string' ? item : item?.url || '';
  let url = raw, title = '';
  const k = raw.search(/[（]|\((?![^()]*\)[^()]*$)/);
  if (k > 0) {
    url = raw.slice(0, k);
    const [extra, , closed] = balanced(raw, k);
    const j = full ? full.indexOf(url) : -1;
    const k2 = j >= 0 ? full.slice(j + url.length).search(/\S/) + j + url.length : -1;
    if (k2 >= 0 && '（('.includes(full[k2])) {
      const [t2, , c2] = balanced(full, k2);
      if (c2) title = /^mirror$/i.test(t2.trim()) ? '转载' : cleanPageTitle(t2);
    }
    if (!title) title = /^mirror$/i.test(extra.trim()) ? '转载' : closed ? cleanPageTitle(extra) : '';
  }
  if (title && /反爬|检索|抽取|mirror/i.test(title)) title = '';
  const name = name0 ? (title ? `${name0}：${title}` : name0) : (title || url);
  return { name: stripMarks(name.replace(/人口民族/g, '人口概况')), url: safeUrl(url) };
}
