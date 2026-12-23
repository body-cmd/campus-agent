# campus-agent

[![CI](https://github.com/body-cmd/campus-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/body-cmd/campus-agent/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB.svg)](requirements.txt)
[![Verified Schools: 99/100](https://img.shields.io/badge/Verified%20Schools-99%2F100-2ea44f.svg)](app/campus_unverified.json)
[![Offline Eval: 77/77](https://img.shields.io/badge/Offline%20Eval-77%2F77-a63224.svg)](eval/results/day20.md)

**面向国内外 100 所高校的多校问答门户，附带一组轻量纯前端趣味配菜（桌面小猫、三消、转盘、吃豆人）。**

纸墨风、零构建前端、FastAPI 流式 SSE 后端，回答优先基于已核实的官方目录与来源引用；查不到的内容明确标注「未核实」。无模型密钥也能在 `demo` 模式下跑通目录检索、时间、算术与全部趣味功能。

- **Live Demo (Render):** https://campus-agent-6z5d.onrender.com （`/health` 健康检查）
  - *部署说明（如实标注）：线上演示目前仍停留在旧构建，Render 构建存在滞后/卡住情况，待排查；暂未包含最新的多校问答前台（Day 39）与趣味配菜（Day 40–43）。完整最新体验请按下方「本地快速启动」运行。*
- **GitHub Pages 静态预览（虚构示例数据）：** [校园广场](https://body-cmd.github.io/campus-agent/) · [学习中心](https://body-cmd.github.io/campus-agent/learn.html)

---

## 截图与演示

### 首页：多校问答前台（100 校 + 4 卡支撑 + 趣味探索行）

![campus-agent 首页多校问答前台](docs/screenshots/day43/home-1440.png)

### 桌面小猫动图演示（`oneko.js`，可一键开关）

![oneko.js 桌面小猫追随鼠标短动图](docs/screenshots/day44/oneko-demo.gif)

| 桌面小猫（开关态） | 兔了个兔 · 三消 | 今晚肝什么 · 转盘 | 吃豆人 · 街机迷宫 |
| :---: | :---: | :---: | :---: |
| ![桌面小猫](docs/screenshots/day40/oneko-1440.png) | ![兔了个兔](docs/screenshots/day41/xlegex-played-1440.png) | ![今晚肝什么](docs/screenshots/day42/wheel-settled-1440.png) | ![吃豆人](docs/screenshots/day43/pacman-playing-1440.png) |

*以上截图与动图均为当前本地构建实拍（1440px）。*

---

## 已核实功能清单

### 主线：100 校问答与信息目录
- **多校问答前台（`/`）**：顶部直达「全部 100 校」单行问答框 + 学校选择器 + 4 类示例问题 chips（跨校对比 / 图书馆 / 校历 / 食堂），支持 SSE 流式输出（`POST /chat`），回答附官方来源。
- **数据可信度与核实覆盖（`/trust`、`/schools`）**：
  - 共收录 **100** 所国内外高校官方主页与图书馆入口（按中英文校名、简称或别名检索）。
  - 深度核实覆盖 **99/100** 校（**74** 校图书馆时段 + 校历两项齐全，**14** 校仅图书馆，**11** 校仅校历，仅 **1** 校 `cau` 因官网登录墙/过期页面显式记录为[未核实](app/campus_unverified.json)）。
  - **100/100** 校配署名校园实拍（95 张本地托管），**100/100** 校含中/英/日/韩四语档案。
- **双校对决 + 带引用裁决（`/campus/compare`）**：基于已核实官方数据对比两校图书馆时长与校历节点，零评分、零排名，未核实项显式说明。
- **校园晨报与护照明信片（`/campus/{id}`）**：Open-Meteo 浏览器直取天气（45 分钟本地缓存，不走 Render 冷启动）；纯客户端 Canvas 渲染 1080×1350 朱红印章明信片 PNG（`localStorage` 集章）。
- **试点延伸内容（如实标注覆盖范围）**：
  - 附近吃什么 & 校园签筒：OSM Overpass + 人工核实 **5 校 111 处**具名地点（无评分、无排名、不用用户 GPS，外链跳转平台看评价）。
  - 校园视频架（`/watch`）：人工核实 **10 校 32 条**官方播放器视频（点击后加载，独立 `frame-src` CSP 隔离）。
- **RAG 与离线评测（[eval/results/day20.md](eval/results/day20.md)）**：
  - 手写链路与 LangChain 链路在离线评测集上均为 **77/77**（原始集 60/60 + 华工 10/10 + 广工手册 PDF 7/7；69/69 指定 URL 命中）。
  - 可选的 BGE/FAISS 向量检索路径覆盖 5 校，依赖隔离在 `requirements-rag.txt`（未纳入 Render 免费档默认依赖）。
- **学习与校园工具**：学生工作台课表与 DDL（`/planner`）、生活工具（`/life`）、学习中心闪卡与番茄钟（`/learn`）、学习工坊（`/studio`）、学分追踪（`/degree`）、找书（`/books`），以及可选的 7 语种界面切换。

### 趣味配菜（全部本地 vendored，MIT 许可，零 CDN 外链，零后端）
- **桌面小猫 `oneko.js`**：全站挂载，跟随鼠标（`position: fixed; pointer-events: none`），自带 `localStorage` 记忆开关，在触屏设备与 `prefers-reduced-motion: reduce` 下自动隐藏。
- **兔了个兔（`/games/xlegex`）**：基于 `chenxch/xlegex`（MIT，436KB `dist/`），已移除上游百度统计与外链字体/CDN，保留兔子贴图、7 格槽位、移出前三个、回退与重新洗牌。
- **今晚肝什么转盘（`/games/wheel`）**：基于 `CrazyTim/spin-wheel` v5.0.2（MIT，28.6KB），纸墨风换皮，8 项校园/学习待办，标明「娱乐，不作准」，支持减少动画直接落定。
- **吃豆人（`/games/pacman`）**：基于 `mumuy/pacman`（MIT，220KB），已清除上游随机域名跳转脚本、统计脚本与全部外链，保留经典街机画布与本地 `PressStart2P` 像素字体，支持方向键 / WASD / 空格暂停 / 回车开始与触屏方向键。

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

打开浏览器访问：
- `http://127.0.0.1:8000/` — 多校问答前台 & 趣味探索入口
- `http://127.0.0.1:8000/schools` — 100 校目录
- `http://127.0.0.1:8000/trust` — 数据可信度报告
- `http://127.0.0.1:8000/games/xlegex` · `/games/wheel` · `/games/pacman` — 三个趣味小游戏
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

如需运行 RAG 相关可选评测，请先安装 `requirements-rag.txt`。CI 工作流（[`.github/workflows/ci.yml`](.github/workflows/ci.yml)）会运行 Python、Node 与 Rust 预览一致性校验。

---

## 技术栈

- **后端**：Python 3.12+、FastAPI、Uvicorn、httpx、pypdf、SQLite（可选）
- **前端**：原生 HTML / CSS / ES Modules（零构建步骤），纸墨风设计系统，Canvas（明信片 / 转盘 / 吃豆人）
- **AI & 检索**：OpenAI 兼容流式 SSE、Function Calling、可选 Tavily / Exa 联网检索、可选 LangChain 与 BGE/FAISS 离线 RAG（`requirements-rag.txt`）
- **预览构建**：Python 参考脚本（`build_demo.py`）与可选 Rust 预览/账号服务（`src/`、`Cargo.toml`）
- **测试**：pytest、Node.js 内置测试运行器（`node --test`）、Playwright 视觉与交互核验

---

## 目录结构

```text
campus-agent/
├── app/                    # FastAPI 后端（/chat、/campus/*、RAG、对比、可信度、视频、附近吃什么）
│   ├── rag/                # 本地 PDF 切片与可选 BGE/FAISS 检索
│   └── *.json              # 100 校目录、核实记录、坐标、附近地点、视频清单
├── static/                 # 零构建前端页面、样式、模块与本地静态资源
│   ├── vendor/oneko/       # adryd325/oneko.js (MIT)
│   ├── vendor/xlegex/      # chenxch/xlegex (MIT)
│   ├── vendor/spin-wheel/  # CrazyTim/spin-wheel (MIT)
│   └── vendor/pacman/      # mumuy/pacman (MIT)
├── eval/                   # 离线评测集与结果记录（day20.md: 77/77）
├── src/                    # 可选 Rust 静态预览与账号服务
├── tests/                  # pytest 与 node --test 回归套件
├── docs/                   # 架构文档、截图、宣传草稿（promo/）
├── build_demo.py           # GitHub Pages 静态预览构建与校验
├── render.yaml             # Render 免费档部署蓝图
└── requirements*.txt       # 核心 / 开发 / Agent / RAG 分层依赖
```

---

## 贡献与反馈

欢迎提交 Issue 或 Pull Request，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。数据勘误或功能建议请至 [GitHub Issues](https://github.com/body-cmd/campus-agent/issues)。

---

## 许可证与第三方说明

本项目代码采用 [MIT License](LICENSE)（Copyright (c) 2026 Mingde Chen）。

vendored 的趣味配菜均保留各自原始 MIT 许可证：
- [static/vendor/oneko/LICENSE](static/vendor/oneko/LICENSE) — `adryd325/oneko.js`（MIT, © 2022 adryd）
- [static/vendor/xlegex/LICENSE](static/vendor/xlegex/LICENSE) — `chenxch/xlegex`（MIT, © 2022 chenxch）
- [static/vendor/spin-wheel/LICENSE](static/vendor/spin-wheel/LICENSE) — `CrazyTim/spin-wheel`（MIT, © 2020 CrazyTim）
- [static/vendor/pacman/LICENSE](static/vendor/pacman/LICENSE) — `mumuy/pacman`（MIT, © 2016 Haole Zheng）
