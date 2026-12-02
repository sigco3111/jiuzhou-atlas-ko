"""预告片导出：Playwright 无界面逐帧 seek + 截图（30fps，确定性，不受实时掉帧影响），管道送 ffmpeg 编 H.264。
同时导出关键帧 PNG（v3 前缀）和 8 张关键帧拼成的总览图 预告片v3_关键帧总览.jpg。端口 8500，关缓存；结束关浏览器和服务器。
用法：python3 -I export.py <输出目录>
"""
import sys, subprocess, threading, functools, http.server, socketserver, pathlib, shutil

WEB = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
FPS, DUR = 30, 30.0
KEY = {'01_kv_title_in': 1.4, '02_kv_subtitle': 2.6, '03_terrain_plateau': 7.3, '04_terrain_texture': 9.6, '05_pop_density': 11.8,
       '06_gdp_yrd_plates': 15.0, '07_gdp_total': 16.6, '08_wonders': 21.6, '09_city_ningde': 25.4, '10_city_shenzhen': 26.6,
       '11_summary': 28.0, '12_end': 29.8}
OVERVIEW = ['01_kv_title_in', '02_kv_subtitle', '03_terrain_plateau', '05_pop_density', '06_gdp_yrd_plates', '08_wonders', '09_city_ningde', '12_end']
from playwright.sync_api import sync_playwright

class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def log_message(self, *a): pass

socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8500), functools.partial(H, directory=str(WEB)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
mp4 = OUT / 'jiuzhou_trailer_v3_30s.mp4'
ff = shutil.which('ffmpeg')
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={'width': 1920, 'height': 1080})
        pg.goto('http://127.0.0.1:8500/trailer/index.html?export=1')
        pg.wait_for_function('window.__trailer && window.__trailer.ready', timeout=60000)
        clip = {'x': 0, 'y': 0, 'width': 1920, 'height': 1080}
        for name, t in KEY.items():
            pg.evaluate(f'window.__trailer.seek({t})')
            pg.screenshot(path=str(OUT / f'jiuzhou_trailer_v3_key_{name}.png'), clip=clip)
        proc = subprocess.Popen([ff, '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'png', '-i', '-',
                                 '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(mp4)],
                                stdin=subprocess.PIPE)
        n = int(FPS * DUR)
        for k in range(n):
            pg.evaluate(f'window.__trailer.seek({k / FPS})')
            proc.stdin.write(pg.screenshot(clip=clip, type='png'))
            if k % 150 == 0: print('frame', k, '/', n, flush=True)
        proc.stdin.close(); proc.wait()
        b.close()
finally:
    srv.shutdown(); srv.server_close()
# 关键帧总览：2 列 × 4 行，每格 960×540，左上角标时刻
from PIL import Image, ImageDraw, ImageFont
cell = (960, 540)
sheet = Image.new('RGB', (cell[0] * 2 + 30, cell[1] * 4 + 50), (13, 10, 7))
dr = ImageDraw.Draw(sheet)
try: fnt = ImageFont.truetype(str(pathlib.Path.home() / 'Library/Fonts/SourceHanSerifSC-SemiBold.otf'), 26)
except OSError: fnt = ImageFont.load_default()
for i, name in enumerate(OVERVIEW):
    im = Image.open(OUT / f'jiuzhou_trailer_v3_key_{name}.png').convert('RGB').resize(cell, Image.LANCZOS)
    x, y = 10 + (i % 2) * (cell[0] + 10), 10 + (i // 2) * (cell[1] + 10)
    sheet.paste(im, (x, y))
    lab = f'{KEY[name]:.1f}s'
    dr.rectangle([x, y, x + 96, y + 40], fill=(20, 14, 8)); dr.text((x + 12, y + 4), lab, fill=(240, 204, 120), font=fnt)
sheet.save(OUT / '预告片v3_关键帧总览.jpg', quality=90)
print('done', mp4)
