<a name="readme-top"></a>

<div align="center">

<a href="https://ai798lab.com/jiuzhou/"><img src="docs/images/hero.jpg" alt="九州图鉴：把国内公开统计数据铺进一张策略游戏地图，下方是地形视角、长三角 GDP 金币和深圳特色城区三张真实截图" width="100%"></a>

<h1>九州图鉴</h1>
<h3>把国内公开统计数据铺进一张策略游戏地图</h3>

<p>全国 20,997 个 25 公里六边形格子、21 个视角、369 个地级统计单元。<br>打开网页就能玩，代码和清洗好的数据都开源，欢迎拿去二创。</p>

<p><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p><a href="https://ai798lab.com/jiuzhou/"><strong>在线体验（ai798 Lab 官网）</strong></a> · <a href="https://ai798-lab.github.io/jiuzhou-atlas/">备用地址（GitHub Pages）</a> · <a href="https://ai798lab.com/jiuzhou/trailer/">网页版预告片</a> · <a href="#效果与图册">图册</a> · <a href="docs/数据校对报告.md">数据校对报告</a> · <a href="https://github.com/ai798-Lab/jiuzhou-atlas/issues/new/choose">反馈问题</a></p>

[![发布到 GitHub Pages](https://github.com/ai798-Lab/jiuzhou-atlas/actions/workflows/pages.yml/badge.svg)](https://github.com/ai798-Lab/jiuzhou-atlas/actions/workflows/pages.yml)
[![代码许可 MIT](https://img.shields.io/badge/%E4%BB%A3%E7%A0%81%E8%AE%B8%E5%8F%AF-MIT-c9a45c)](LICENSE)
[![纯静态网页](https://img.shields.io/badge/%E7%BD%91%E9%A1%B5-%E7%BA%AF%E9%9D%99%E6%80%81%EF%BC%8C%E6%97%A0%E9%9C%80%E5%AE%89%E8%A3%85-3b3324)](#本地运行)
[![数据年份 2025](https://img.shields.io/badge/%E7%BB%9F%E8%AE%A1%E6%95%B0%E6%8D%AE-2025%20%E5%B9%B4-3b3324)](data/sources/)

</div>

## 30 秒预告片

https://github.com/user-attachments/assets/a5dbbdcb-c8e6-4269-a9a7-744e920bf311

<sub>预告片有配乐，点开后记得开声音。网页版预告片（可拖进度、`?t=秒数` 跳到指定时刻）：<a href="https://ai798lab.com/jiuzhou/trailer/">官网</a> · <a href="https://ai798-lab.github.io/jiuzhou-atlas/trailer/">备用地址</a>。</sub>

<details>
<summary>目录</summary>

- [能拿它干什么](#能拿它干什么)
- [效果与图册](#效果与图册)
- [本地运行](#本地运行)
- [仓库里有什么](#仓库里有什么)
- [重新生成数据](#重新生成数据)
- [一起二创和共建](#一起二创和共建)
- [数据、素材与许可](#数据素材与许可)
- [关于地图](#关于地图)
- [更新记录](#更新记录)

</details>

## 能拿它干什么

- **像玩策略游戏一样看国情**：地形、人口密度、GDP 密度、人均 GDP、三次产业、城镇化、收入、高校、交通、能源、奇观、城市群、特色城区，一共 21 个视角，左侧点一下就切换。
- **点城市看面板**：人口、GDP、产业结构、高校、特色城区，数据说明里能查到来源；缺数据的城市直接写“缺”，不硬凑。
- **问顾问、开探索器**：9 位顾问按经济、人口、科教等方向给出排行和看点；探索器能按任意指标排行，或者拿两个指标画散点图。
- **当素材、当课件**：地理课、历史课、做内容都能直接用截图和录屏，全国图请先看[关于地图](#关于地图)。
- **拿去二创**：网页是原生 JS 加 Canvas 2D，没有构建步骤；换数据看 `docs/数据契约.md`，加一个视角就是改一份配置；想用自己的模型重跑一遍，看 `docs/提示词摘要.md` 和 `docs/prompts/`。

灵感来自卡帕西（Andrej Karpathy）的 USA Civ。这一版由 ai798 Lab 用 Claude Code（Opus 5.5，开多代理编排）做成：从开工到收工 3 小时 51 分钟，4 轮编排共 27 个代理，代码约 1.19 万行。第二版换上游戏风格的主视觉和界面，并请 Codex 交叉核对，改正 26 处数据问题，详见[数据校对报告](docs/数据校对报告.md)。

## 效果与图册

[![九州图鉴开场页：鎏金标题字、山河与六边形田野](docs/images/gallery/01-intro.jpg)](docs/images/gallery/01-intro.jpg)

下面每张都是网页的真实截图（1600×900），点图看原图。

<details>
<summary>展开 8 张截图</summary>

| | |
|---|---|
| [![地形视角：全国六边形地形图](docs/images/gallery/02-terrain.jpg)](docs/images/gallery/02-terrain.jpg)<br>**地形**：平原、山地、荒漠、森林、冰雪一眼分开 | [![GDP 密度视角：东部亮、西部暗](docs/images/gallery/03-gdp-density.jpg)](docs/images/gallery/03-gdp-density.jpg)<br>**GDP 密度**：按格子分摊后的经济密度 |
| [![长三角近景：每个城市挂着 GDP 金币名牌](docs/images/gallery/04-yangtze-delta.jpg)](docs/images/gallery/04-yangtze-delta.jpg)<br>**长三角近景**：放大后城市挂上 GDP 金币名牌 | [![深圳城市面板：人口、GDP、产业结构与特色城区](docs/images/gallery/05-city-panel.jpg)](docs/images/gallery/05-city-panel.jpg)<br>**城市面板**：深圳的指标、产业结构和特色城区 |
| [![顾问面板：经济顾问和人口顾问的排行](docs/images/gallery/06-advisors.jpg)](docs/images/gallery/06-advisors.jpg)<br>**顾问**：9 个方向的排行和看点 | [![探索器：地级单元 GDP 排行和双指标散点图](docs/images/gallery/07-explorer.jpg)](docs/images/gallery/07-explorer.jpg)<br>**探索器**：任意指标排行和散点图 |
| [![奇观视角：世界遗产、超级工程、国家公园和 5A 景区](docs/images/gallery/08-wonders.jpg)](docs/images/gallery/08-wonders.jpg)<br>**奇观**：世界遗产、超级工程、国家公园、5A 景区共 122 处 | [![预告片画面：六边形山地与森林纹理，右下角常驻南海诸岛小图](docs/images/gallery/09-trailer.jpg)](docs/images/gallery/09-trailer.jpg)<br>**预告片**：30 秒，由网页同一套数据实时渲染 |

</details>

## 本地运行

网页是纯静态的，不需要安装任何依赖：

```bash
cd web && python3 -m http.server 8000
```

然后打开 http://localhost:8000 ，预告片在 http://localhost:8000/trailer/ 。直接双击 `index.html` 打不开，浏览器不允许本地网页读取数据文件。

## 仓库里有什么

| 目录 | 内容 |
|---|---|
| `web/` | 网页本体（原生 JS + Canvas 2D），`web/data/` 是构建好的格子数据，约 2.3MB |
| `web/assets/` | 开场主视觉、循环视频、logo、字体子集和背景音乐 |
| `web/trailer/` | 30 秒预告片，`?t=秒数` 跳到指定时刻；`export.py` 逐帧导出视频 |
| `scripts/` | 数据下载、清洗、网格化和核验脚本（Python） |
| `data/clean/` | 整理好的经济、设施、奇观表格 |
| `data/sources/` | 每个数据集的来源、年份、口径登记 |
| `data/grid_report.md` | 网格化的 21 道门禁检查结果 |
| `docs/数据契约.md` | 网页读取的数据格式说明，二创换数据时看这个 |
| `docs/数据校对报告.md` | 第二版的数据校对：改了什么、口径局限、还没修的问题 |
| `docs/提示词摘要.md` | 4 轮多代理编排每轮让 Claude Code 干了什么，想复刻或换模型重跑先读这个 |
| `docs/prompts/` | 4 轮编排脚本原文（已脱敏），给 Claude Code 看的，不是项目运行代码 |
| `docs/实测日志.md` | 开工到收工的逐轮记录：用时、代理数、核验员抓到的错 |
| `docs/数据下载清单.md` | 每份原始数据从哪里下载 |

## 重新生成数据

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

边界、高程、地表覆盖等原始数据（约 4.2GB）不放在仓库里，脚本会从原始来源下载。脚本文件名按模块分前缀：`geo_` 地理、`econ_` 人口经济、`facilities_` 设施、`wonders_` 奇观、`grid_` 网格化；入口是 `scripts/build_grid.py`，核验是 `scripts/_verify_grid.py`。脚本都用 `python -I` 运行。

## 一起二创和共建

现在的九州图鉴离一个真正好玩的策略游戏还差得远，数据里也一定还有没查出来的错。想一起往上加的方向：

- **换个朝代**：换成某个朝代的州郡、都城、人口和商路（历史地图同样要守地图规矩，边界资料要有出处）
- **做你自己的城市和省份**：格子缩到 5 公里，数据换成区县一级
- **给奇观补图**：插画、可交互、3D 模型都行
- **加维度**：只要有公开数据和出处，加一个视角就是改一份配置
- **往真游戏走**：回合、资源、建造
- **教学**：老师可以直接拿去当地理、历史课的素材

发现数据有误，请用 [数据有误](https://github.com/ai798-Lab/jiuzhou-atlas/issues/new?template=data-error.yml) 模板提 Issue，附上官方来源链接；网页坏了用 [网页问题](https://github.com/ai798-Lab/jiuzhou-atlas/issues/new?template=bug.yml)；有二创想法用 [想法与二创](https://github.com/ai798-Lab/jiuzhou-atlas/issues/new?template=idea.yml)。改好了直接提 PR，流程见 [CONTRIBUTING.md](CONTRIBUTING.md)。网页底部也有“反馈问题 · 参与共建”入口。

## 数据、素材与许可

- 代码：[MIT 许可](LICENSE)。
- 数据按各来源的许可使用，详细登记见 `data/sources/`：
  - 人口、GDP：国家统计局及各省市统计公报。
  - 边界：DataV.GeoAtlas（数据来自高德开放平台）。
  - 高程：CGIAR-CSI SRTM，**仅限非商业使用**；网页里只放汇总到格子的数值。
  - 地表覆盖：GLAD；河流湖泊：Natural Earth。
  - 设施、奇观：民航局、交通运输部、教育部、文旅部、UNESCO、企业官网等公开名单。
- 字体：界面与预告片用思源宋体（Source Han Serif，SIL Open Font License 1.1）的子集；`web/trailer/make_font.py` 可按新文字重新生成。
- 主视觉、标题字、开场循环视频和配乐（`web/assets/audio/bgm.mp3`、`web/trailer/trailer_audio.mp3`）由即梦生成，用于本项目展示；二创如需商用，请自行确认生成平台的使用条款。界面音效由 Web Audio 现场合成，不含音频素材。
- README 首图、分享预览图的排版源在 `docs/images/src/`，截图来自网页真实运行画面。
- 已知缺口：部分城市缺常住人口或 GDP，城市面板标“缺”，格子里按省内残差估算；121 个 5A 景区落在区县中心。完整清单见 `docs/数据校对报告.md`。

## 关于地图

本项目的边界只作数据可视化示意，**不是标准地图**，没有审图号。南海诸岛小图常驻，台湾省、香港、澳门作为省级单元。你二创后如果要公开发布全国地图，请改用自然资源部标准地图或天地图等带审图号的底图，并按规定送审。

## 更新记录

- 2026-11-30 数据修正：官地水电站重复登记只计一次（凉山 40,712MW，全国大电站合计 1,306.5GW）；交通视角写明机场名单为民航局 2025 年口径、按名称城市归属。
- 2026-11-30 仓库首页装修：首图、可直接播放的预告片、真实截图图册、英文 README、反馈表单。
- 2026-11-29 第三版：恢宏国风配乐（网页背景音乐循环、预告片配乐与音效），网页按钮、面板、视角切换音效；顶栏和开场页加“音乐音效”开关，默认开启，选择会被记住。
- 2026-11-29 第二版：开场主视觉与循环动态、游戏风格界面（鎏金 logo、思源宋体、微动效）、GitHub 与反馈入口、预告片 v3；数据校对改正 26 处（高校改为教育部普通高校 2,952 所、能源口径说明、大连年份、悬停显示邻市数字等）。
- 2026-11-28 首个公开版本。

---

<div align="center">

ai798 Lab 出品 · [回到顶部 ↑](#readme-top)

</div>
