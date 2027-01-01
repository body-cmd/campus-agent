# campus-agent

[![CI](https://github.com/body-cmd/campus-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/body-cmd/campus-agent/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB.svg)](requirements.txt)
[![Verified Schools: 99/100](https://img.shields.io/badge/Verified%20Schools-99%2F100-2ea44f.svg)](app/campus_unverified.json)
[![Offline Eval: 77/77](https://img.shields.io/badge/Offline%20Eval-77%2F77-a63224.svg)](eval/results/day20.md)

**面向广东工业大学大学城校区的学生助手。**

支持在本机导入课表、查看周视图，提供「附近吃什么」、竞赛索引（185 项）和校园问答。校园地图支持 2D/3D 查看和建筑搜索，步行轻导航待入口实地核实后开放。

仓库保留了其他学校的数据与页面。当前入口以广工大学城校区为主，后续逐校开放。

纸墨风、零构建前端、FastAPI 流式 SSE 后端，回答优先基于已核实的官方目录与来源引用；查不到的内容明确标注「未核实」。无模型密钥也能在 `demo` 模式下跑通目录检索、时间、算术、附近餐饮静态数据与全部趣味功能。

- **Live Demo (Render):** https://campus-agent-6z5d.onrender.com （`/health` 健康检查当前返回 `200 OK`、`mode: live`）
  - *部署说明（如实标注）：线上构建可能滞后于仓库 `main` 分支（需手动或重新部署后才会同步最新改动）；如需完整体验 Day 50–66 全部功能，请按下方「本地快速启动」运行。*
- **GitHub Pages 静态预览（虚构示例数据）：** [校园广场](https://body-cmd.github.io/campus-agent/) · [学习中心](https://body-cmd.github.io/campus-agent/learn.html)

---

## 截图与演示

### 首页：多校问答前台（100 校 + 今日校园 + 重要日期倒计时 + 趣味探索）

![campus-agent 首页多校问答前台](docs/screenshots/day56/home-1440.png)

### Day 58–66 产品线实拍

| 可折叠问答区与提示词抽屉 | 复制答案按钮 | 双校对决深链与复制链接 |
| :---: | :---: | :---: |
| ![可折叠问答区](docs/screenshots/day58/chat-collapsed-1440.png) | ![复制答案按钮](docs/screenshots/day59/copy-copied-1440.png) | ![对决深链](docs/screenshots/day60/compare-deeplink-1440.png) |

| 名录搜索与地区筛选 | 校园天气卡片 & 广工附近吃什么 | 我的学校收藏 |
| :---: | :---: | :---: |
| ![名录搜索与地区筛选](docs/screenshots/day61/schools-filtered-1440.png) | ![校园天气卡片与广工附近吃什么](docs/screenshots/day63/weather-ok-1440.png) | ![我的学校收藏](docs/screenshots/day65/schools-saved-1440.png) |

| 华工五山 · 附近吃什么 | 中大南校园 · 附近吃什么 | 答案分享卡（Canvas PNG） |
| :---: | :---: | :---: |
| ![华工五山附近吃什么](docs/screenshots/day64/scut-food-1440.png) | ![中大南校园附近吃什么](docs/screenshots/day66/sysu-food-1440.png) | ![答案分享卡](docs/screenshots/day53/share-card-generated.png) |

### 桌面小猫动图演示（`oneko.js`，可一键开关）

![oneko.js 桌面小猫追随鼠标短动图](docs/screenshots/day44/oneko-demo.gif)

| 今日校园（每日轮换） | 重要日期倒计时 | 桌面小猫（开关态） |
| :---: | :---: | :---: |
| ![今日校园](docs/screenshots/day54/today-campus-1440.png) | ![重要日期倒计时](docs/screenshots/day55/dates-1440.png) | ![桌面小猫](docs/screenshots/day40/oneko-1440.png) |

| 兔了个兔 · 三消 | 今晚肝什么 · 转盘 | 吃豆人 · 街机迷宫 |
| :---: | :---: | :---: |
| ![兔了个兔](docs/screenshots/day41/xlegex-played-1440.png) | ![今晚肝什么](docs/screenshots/day42/wheel-settled-1440.png) | ![吃豆人](docs/screenshots/day43/pacman-playing-1440.png) |

*以上截图与动图均为本地构建实拍（1440px / 分享卡原图 1080×1350）。*

---

## 已核实功能清单

### 主线：100 校问答、信息目录与近期更新（Day 50–66）
- **多校问答前台（`/`）**：顶部直达「全部 100 校」单行问答框 + 学校选择器 + 4 类示例问题 chips（跨校对比 / 图书馆 / 校历 / 食堂），支持 SSE 流式输出（`POST /chat`），回答附官方来源。
- **问答深链与复制链接（Day 50，`?school=<slug>`）**：打开即预选对应学校，非法/空 slug 自动回落「全部 100 校」；前门与对话头均提供「复制链接」按钮，纯前端无后端改动。
- **答案反馈（Day 50）**：每条 AI 回答下方提供「有帮助 / 没帮助」按钮与计数，支持改选与取消，仅存本机 `localStorage`，不上传。
- **问答历史（Day 51）**：自动记录最近提问（学校 + 问题），最新在前、按学校+问题去重、上限 30 条淘汰最旧；前门与对话区支持一键回填并切校，以及「清空历史」轻提示（纯 `localStorage`）。
- **相关问题推荐（Day 52）**：每条单校 AI 回答下方基于既有 `dashboard` / `hub` / `food` 核实数据给出最多 3 条同校、去重、排除当前话题且点击即问的后续问题；稀疏校不足 3 条不凑数，全校模式不推荐。
- **答案分享卡（Day 53）**：每条 AI 回答反馈栏并排「分享」按钮，点击时才懒渲染 `1080×1350` 纸墨风 Canvas PNG（含学校名、问题、防溢出截断的回答摘要与日期文件名），支持下载与预览，纯前端不上传。
- **今日校园（Day 54）**：首屏基于纯日期哈希每天固定轮换 1 所具备本地核实照片（95/100 校）与核实简介/校训的高校（带来源链接），「问问它 →」复用 `?school=` 深链预选。
- **重要日期倒计时（Day 55）**：首屏列出四六级笔试、考研初试、寒假开始，每条附官方来源与核实日期（`2026-12-24`）。已过轮次自动滚至下一轮并诚实标注「待公布」（仅给大致月份、零负数天数）；寒假默认展示 `app/campus_verified.json` 核实最早日期 `2027-01-09`（区间 `1/9–1/25`），选校后自动升级为本校精确官方校历倒计时。
- **更新日志页（Day 57，`/changelog`）**：页脚提供直达入口（不增顶部导航），按日期倒序记录功能更新与里程碑，纯静态数据零后端接口。
- **可折叠问答区与防遮挡提示词（Day 58）**：将对话区默认提示词收进底部可折叠抽屉（彻底避免遮挡回答正文）；相关问题、问答历史、重要日期、今日校园均支持独立收起/展开，对话头部提供「隐藏辅助区 / 显示辅助区」总开关，状态记本机 `localStorage`。
- **复制答案按钮（Day 59）**：在每条 AI 回答的反馈栏内并排「复制」按钮，一键复制回答纯文本并给出即时成功/失败反馈，避免手动划选。
- **双校对决深链与复制链接（Day 60，`?schoolA=<slug>&schoolB=<slug>`）**：对决卡片（首页与学校页 `#board`，后端 API 为 `GET /campus/compare`）支持通过 URL 参数直接打开指定两校并排对比与带引用裁决，卡片头部提供「复制链接」按钮；零评分、零排名，未核实项显式说明。
- **名录搜索与地区筛选（Day 61，`/schools`）**：支持按中英文校名、简称或别名实时搜索，以及大区与省区/国家联动筛选；无匹配结果时显示清晰空态与「清空搜索」按钮。
- **附近吃什么三校静态板块（Day 62 / 64 / 66）**：首页新增广工大学城（**20** 家）、华工五山（**23** 家）、中大南校园（**24** 家）共 **67** 处 OpenStreetMap Overpass（ODbL）真实门店，复用同一通用前端模块并内置 `expectedSchoolId` 防混淆校验与零重叠断言；严格按 Haversine 直线距离升序并标注 80 米/分钟步行估算，外链跳转大众点评/美团/高德/OSM，零评分、零排名、不用用户 GPS。
- **校园天气卡片（Day 63）**：基于 100/100 校已核实坐标（`static/data/school-coords.json`），仅在选定学校且卡片进入视口时（`IntersectionObserver`）由浏览器直取 Open-Meteo 实时天气与今明高低温（CC BY 4.0 署名，零后端代理），请求失败时优雅降级为「天气暂不可用」。
- **我的学校收藏（Day 65）**：`/schools` 名录顶部新增「我的学校」收藏栏（空态提示「还没有收藏的学校，点击下方学校旁的星标即可加入。」），名录卡片与 `/campus/{id}` 学校页标题旁均配纯墨色 SVG 星标；纯 `localStorage` 持久化、防重复、跨页实时同步，常看学校不必反复翻名录。
- **数据可信度与核实覆盖（`/trust`、`/schools`）**：
  - 共收录 **100** 所国内外高校官方主页与图书馆入口。
  - 深度核实覆盖 **99/100** 校（**74** 校图书馆时段 + 校历两项齐全，**14** 校仅图书馆，**11** 校仅校历，仅 **1** 校 `cau` 因官网登录墙/过期页面显式记录为[未核实](app/campus_unverified.json)）。
  - **100/100** 校配署名校园实拍（**95** 张本地托管于 `static/campuses/`），**100/100** 校含四语档案（`school-profiles-i18n.json`）。
- **校园晨报与护照明信片（`/campus/{id}`）**：Open-Meteo 浏览器直取天气（45 分钟本地缓存，不走 Render 冷启动）；纯客户端 Canvas 渲染 1080×1350 朱红印章明信片 PNG（`localStorage` 集章）。
- **试点延伸内容（如实标注覆盖范围）**：
  - 学校页附近吃什么 & 校园签筒（`app/nearby_food.json`）：OSM Overpass + 人工核实 **5 校 111 处**具名地点（无评分、无排名、不用用户 GPS，外链跳转平台看评价）。
  - 校园视频架（`/watch`）：人工核实 **10 校 32 条**官方播放器视频（点击后加载，独立 `frame-src` CSP 隔离）。
- **RAG 与离线评测（[eval/results/day20.md](eval/results/day20.md)）**：
  - 手写链路与 LangChain 链路在离线评测集上均为 **77/77**（原始集 60/60 + 华工 10/10 + 广工手册 PDF 7/7；69/69 指定 URL 命中）。
  - 可选的 BGE/FAISS 向量检索路径覆盖 5 校，依赖隔离在 `requirements-rag.txt`（未纳入 Render 免费档默认依赖）。
- **学习与校园工具**：学生工作台课表与 DDL（`/planner`）、生活工具（`/life`）、学习中心闪卡与番茄钟（`/learn`）、学习工坊（`/studio`）、学分追踪（`/degree`）、找书（`/books`），以及可选的 7 语种界面切换。

### 趣味探索（12 入口 / 3×4 宫格 + 全站桌面小猫；配菜全本地 vendored，MIT 许可，零 CDN 外链，零后端）
- 首页「趣味探索」共 **12** 个入口、对称 **3×4** 宫格：4 项校园主线入口（双校对决、校园护照、校园签筒、视频架）+ 8 项轻量 MIT 配菜：
  - **兔了个兔（`/games/xlegex`）**：基于 `chenxch/xlegex`（MIT，~379KB）。
  - **今晚肝什么转盘（`/games/wheel`）**：基于 `CrazyTim/spin-wheel` v5.0.2（MIT，~29KB），纸墨风换皮，8 项待办，标明「娱乐，不作准」。
  - **吃豆人（`/games/pacman`）**：基于 `mumuy/pacman`（MIT，~172KB），已清除上游随机域名跳转与统计脚本，补触屏方向键。
  - **2048（`/games/2048`）**：基于 `gabrielecirulli/2048`（MIT，~132KB）。
  - **俄罗斯方块（`/games/tetris`）**：基于 `dionyziz/canvas-tetris`（MIT，~18KB）。
  - **emoji 扫雷（`/games/minesweeper`）**：基于 `muan/emoji-minesweeper`（MIT，~12KB），已剥离 PWA/统计外链。
  - **今日宜忌（`/games/lunar`）**：基于 `6tail/lunar-javascript`（MIT，~430KB），纸墨风农历宜忌抽签卡。
  - **Commit 老虎机（`/games/commitment`）**：基于 `ngerakines/commitment`（MIT，~23KB），筛选干净词库随机抽取 commit 梗。
- **桌面小猫 `oneko.js`**：全站挂载，跟随鼠标（`position: fixed; pointer-events: none`），自带 `localStorage` 记忆开关，在触屏设备与 `prefers-reduced-motion: reduce` 下自动隐藏（~11KB）。

---

## 本地快速启动（已实测）

要求：Python **3.12+**。

```bash
git clone https://github.com/body-cmd/campus-agent.git
cd campus-agent
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

打开浏览器访问（以下均为本地启动后的路径示例）：
- `http://127.0.0.1:8000/` — 多校问答前台、今日校园、重要日期倒计时、校园天气、广工/华工/中大附近吃什么 & 趣味探索（12 入口）
- `http://127.0.0.1:8000/schools` — 100 校目录（支持搜索、地区筛选与「我的学校」收藏）
- `http://127.0.0.1:8000/trust` — 数据可信度报告
- `http://127.0.0.1:8000/changelog` — 更新日志页
- `http://127.0.0.1:8000/games/xlegex` · `/games/wheel` · `/games/pacman` · `/games/2048` · `/games/tetris` · `/games/minesweeper` · `/games/lunar` · `/games/commitment` — 8 个趣味配菜页面
- `http://127.0.0.1:8000/health` — 返回 `{"status":"ok","chat_version":5,"search_configured":false,"llm_configured":false,"mode":"demo"}`
- `http://127.0.0.1:8000/docs` — FastAPI 接口文档

如需启用在线大模型与联网搜索（live 模式），复制 `.env.example` 为 `.env` 并自行填入 `LLM_API_KEY`（及可选的 `LLM_BASE_URL`、`LLM_MODEL`、`TAVILY_API_KEY`、`EXA_API_KEY`）。切勿提交密钥。

---

## 运行测试

```bash
pip install -r requirements-dev.txt
.venv/bin/pytest -q
node --test tests/*.mjs
```

最近一次实测结果（2026-12-24）：
- `pytest -q`：**459 passed, 2 skipped, 1 warning**
- `node --test tests/*.mjs`：**306 tests / 301 pass / 0 fail / 5 skipped**（5 个跳过项标注 `# Requires Playwright`）

如需运行 RAG 相关可选评测，请先安装 `requirements-rag.txt`。CI 工作流（[`.github/workflows/ci.yml`](.github/workflows/ci.yml)）会运行 Python、Node 与 Rust 预览一致性校验。

---

## 技术栈

- **后端**：Python 3.12+、FastAPI、Uvicorn、httpx、pypdf、SQLite（可选）
- **前端**：原生 HTML / CSS / ES Modules（零构建步骤），纸墨风设计系统，Canvas（明信片 / 分享卡 / 转盘 / 吃豆人 / 俄罗斯方块）
- **AI & 检索**：OpenAI 兼容流式 SSE、Function Calling、可选 Tavily / Exa 联网检索、可选 LangChain 与 BGE/FAISS 离线 RAG（`requirements-rag.txt`）
- **预览构建**：Python 参考脚本（`build_demo.py`）与可选 Rust 预览/账号服务（`src/`、`Cargo.toml`）
- **测试**：pytest、Node.js 内置测试运行器（`node --test`）、Playwright 视觉与交互核验

---

## 目录结构

```text
campus-agent/
├── app/                          # FastAPI 后端（/chat、/campus/*、RAG、对比、可信度、视频、附近吃什么）
│   ├── rag/                      # 本地 PDF 切片与可选 BGE/FAISS 检索
│   └── *.json                    # 100 校目录、核实记录、坐标、附近地点（5 校 111 处）、视频清单
├── static/                       # 零构建前端页面、样式、模块与本地静态资源
│   ├── qa-*.js                   # 问答深链与反馈、复制答案、本地历史、相关问题、分享卡、折叠偏好
│   ├── compare-deeplink.js       # 双校对决 ?schoolA=&schoolB= 深链解析
│   ├── school-atlas-filter.js    # 高校目录搜索与地区联动筛选
│   ├── school-favorites.js       # 「我的学校」localStorage 收藏与墨色星标
│   ├── school-weather.js         # Open-Meteo 按需直取校园天气卡
│   ├── gdut-food.js              # 附近吃什么通用静态模块（广工 / 华工 / 中大三校复用）
│   ├── today-campus.js           # 今日校园每日确定性轮换卡
│   ├── important-dates.js        # 重要日期倒计时（待公布自动滚动）
│   ├── changelog.*               # /changelog 更新日志页
│   ├── data/*-food.json          # 广工(20) / 华工(23) / 中大(24) 静态 OSM 门店数据
│   ├── data/school-coords.json   # 100/100 校已核实经纬度坐标
│   └── vendor/                   # 9 个本地 vendored MIT 组件（oneko / 8 个趣味配菜）
├── eval/                         # 离线评测集与结果记录（day20.md: 77/77）
├── src/                          # 可选 Rust 静态预览与账号服务
├── tests/                        # pytest 与 node --test 回归套件
├── docs/                         # 架构文档、截图、宣传草稿（promo/）
├── build_demo.py                 # GitHub Pages 静态预览构建与校验
├── render.yaml                   # Render 免费档部署蓝图
└── requirements*.txt             # 核心 / 开发 / Agent / RAG 分层依赖
```

---

## 贡献与反馈

欢迎提交 Issue 或 Pull Request，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。数据勘误或功能建议请至 [GitHub Issues](https://github.com/body-cmd/campus-agent/issues)。

---

## 许可证与第三方说明

本项目代码采用 [MIT License](LICENSE)（Copyright (c) 2026 Mingde Chen）。

vendored 的 9 个组件均保留各自原始 MIT 许可证：
- [static/vendor/oneko/LICENSE](static/vendor/oneko/LICENSE) — `adryd325/oneko.js`（MIT, © 2022 adryd）
- [static/vendor/xlegex/LICENSE](static/vendor/xlegex/LICENSE) — `chenxch/xlegex`（MIT, © 2022 chenxch）
- [static/vendor/spin-wheel/LICENSE](static/vendor/spin-wheel/LICENSE) — `CrazyTim/spin-wheel`（MIT, © 2020 CrazyTim）
- [static/vendor/pacman/LICENSE](static/vendor/pacman/LICENSE) — `mumuy/pacman`（MIT, © 2016 Haole Zheng）
- [static/vendor/2048/LICENSE.txt](static/vendor/2048/LICENSE.txt) — `gabrielecirulli/2048`（MIT, © 2014 Gabriele Cirulli）
- [static/vendor/canvas-tetris/LICENSE.md](static/vendor/canvas-tetris/LICENSE.md) — `dionyziz/canvas-tetris`（MIT, © 2012 Dionysis "dionyziz" Zindros）
- [static/vendor/emoji-minesweeper/LICENSE](static/vendor/emoji-minesweeper/LICENSE) — `muan/emoji-minesweeper`（MIT, © 2019 Mu-An Chiou）
- [static/vendor/lunar-javascript/LICENSE](static/vendor/lunar-javascript/LICENSE) — `6tail/lunar-javascript`（MIT, © 2018 6tail）
- [static/vendor/commitment/LICENSE](static/vendor/commitment/LICENSE) — `ngerakines/commitment`（MIT, © 2010-2024 Nick Gerakines）
