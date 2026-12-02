"""预告片自检：起服务器（端口 8500，关缓存），逐时刻 seek，收集文字重叠/越界/字号/台湾遮挡/低覆盖率（地图被甩出画面）问题。
台湾遮挡分两项：taiwanUnderInset（南海诸岛小图）和 taiwanUnderUI（v3 新增：字幕框、名牌、名签、上下黑边、logo），任一非零即记问题。
用法：python3 -I check.py [输出目录] [时刻,逗号分隔 | all（0.1 秒步长）] [截图前缀]
all 模式逐 0.1 秒检查、每 0.5 秒存一张截图；指定时刻时每个都截图。
"""
import sys, json, threading, functools, http.server, socketserver, pathlib
from playwright.sync_api import sync_playwright

WEB = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/trailer_check')
OUT.mkdir(parents=True, exist_ok=True)
times = sys.argv[2] if len(sys.argv) > 2 else 'all'
TS = [round(x * 0.1, 2) for x in range(0, 301)] if times == 'all' else [float(x) for x in times.split(',')]
PREFIX = sys.argv[3] if len(sys.argv) > 3 else 'trailer_check'

class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a): pass

socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8500), functools.partial(H, directory=str(WEB)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
problems = []
tw_total = 0
# 片头主视觉从黑场淡入（0–0.25 秒）与主视觉压黑转进地图（3.65–3.85 秒）是有意的，不算空白帧问题
INTENTIONAL_BLACK = lambda t: t <= 0.25 or 3.65 <= t <= 3.85
TITLE_END = 3.8      # 片头主视觉段（没有地图）不做覆盖率检查
MIN_COVER = 0.35
MAP_VIS_MIN = 0.9
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 1920, 'height': 1080})
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else (print('console', m.type, m.text) if m.type == 'warning' else None))
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://127.0.0.1:8500/trailer/index.html?export=1')
        pg.wait_for_function('window.__trailer && (window.__trailer.ready || window.__trailer.error)', timeout=60000)
        print('numbers', json.dumps(pg.evaluate('window.__trailer.numbers && window.__trailer.numbers()'), ensure_ascii=False))
        for t in TS:
            r = pg.evaluate(f'window.__trailer.seek({t})')
            # 空白帧检测：取样像素的亮度方差
            stats = pg.evaluate('''() => { const c=document.getElementById('cv'); const g=c.getContext('2d');
              const d=g.getImageData(0,0,1920,1080).data; let s=0,s2=0,n=0;
              for(let i=0;i<d.length;i+=4*97){const v=(d[i]+d[i+1]+d[i+2])/3; s+=v; s2+=v*v; n++;}
              let cov=0; for(let i=0;i<d.length;i+=4*97){ if(Math.max(Math.abs(d[i]-10),Math.abs(d[i+1]-11),Math.abs(d[i+2]-15))>12) cov++; }
              const m=s/n; return {mean:m, sd:Math.sqrt(s2/n-m*m), cov:cov/n}; }''')
            tw_total += r.get('taiwanUnderInset', 0)
            bad = {k: v for k, v in r.items() if k != 't' and v}
            # 全国全景镜头本身留白多（地图整块在画面内，覆盖率约 25%），所以只在“覆盖率低 + 全图范围有 10% 以上落在画外”时记问题：
            # 这正是甩镜把地图拖出画面、只在边上露一截的情形
            map_vis = 1.0
            if t >= TITLE_END:
                mr = pg.evaluate(f'window.__trailer.mapAt({t})')
                ix = max(0, min(1920, mr['x1']) - max(0, mr['x0'])); iy = max(0, min(1080, mr['y1']) - max(0, mr['y0']))
                map_vis = ix * iy / max(1e-6, (mr['x1'] - mr['x0']) * (mr['y1'] - mr['y0']))
            line = f"t={t:5.2f} mean={stats['mean']:.1f} sd={stats['sd']:.1f} cov={stats['cov']:.2f} vis={map_vis:.2f} {json.dumps(bad, ensure_ascii=False) if bad else 'OK'}"
            # 覆盖率检查：非片头、非有意黑场的帧，非背景色（与 #0a0b0f 差值 >12）像素占比低于 35% 记为问题（拦甩镜把地图甩出画面）
            low_cov = t >= TITLE_END and not INTENTIONAL_BLACK(t) and stats['cov'] < MIN_COVER and map_vis < MAP_VIS_MIN
            if low_cov: line += ' LOW_COVERAGE'
            print(line)
            if bad or low_cov or (stats['sd'] < 3 and not INTENTIONAL_BLACK(t)): problems.append(line)
            if times != 'all' or abs(t * 2 - round(t * 2)) < 1e-6:
                pg.screenshot(path=str(OUT / f'{PREFIX}_{t:05.2f}.png'))
        if errs: print('console errors:', errs); problems += errs
        b.close()
finally:
    srv.shutdown(); srv.server_close()
print('frames checked', len(TS), 'taiwanUnderInset total', tw_total)
for x in problems: print('  PROBLEM', x)
print('PROBLEMS' if problems else 'ALL OK', len(problems))
