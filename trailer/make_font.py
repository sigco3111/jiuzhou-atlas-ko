"""预告片字体子集：从思源宋体 SemiBold 里切出预告片会用到的字（trailer.js 里的文案 + 数据里的城市、奇观、省份、视角名），
输出 trailer/jz-trailer-serif.woff2。数据或文案改了字，重跑一次即可；缺字时画布会回退到系统宋体。
用法：python3 -I make_font.py [思源宋体路径] [pyftsubset 路径]
"""
import sys, pathlib, shutil, subprocess

HERE = pathlib.Path(__file__).resolve().parent
WEB = HERE.parent
SRC = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path.home() / 'Library/Fonts/SourceHanSerifSC-SemiBold.otf')
TOOL = sys.argv[2] if len(sys.argv) > 2 else (shutil.which('pyftsubset') or 'pyftsubset')
files = [HERE / 'trailer.js'] + [WEB / 'data' / f for f in ('cities.json', 'wonders.json', 'provinces.json', 'lenses.json', 'layers.json')]
chars = set()
for f in files:
    chars |= {c for c in f.read_text(encoding='utf-8') if ord(c) > 0x7e}
chars |= {chr(c) for c in range(0x20, 0x7f)}
chars |= set('，。、：；！？（）“”‘’·—…≥≤<>%万亿元人格米公里平方年处条个')
txt = HERE / '.font_chars.txt'
txt.write_text(''.join(sorted(chars)), encoding='utf-8')
out = HERE / 'jz-trailer-serif.woff2'
subprocess.run([TOOL, str(SRC), f'--text-file={txt}', '--flavor=woff2', f'--output-file={out}', '--layout-features=*', '--no-hinting'], check=True)
txt.unlink()
print('chars', len(chars), 'size', out.stat().st_size, out)
