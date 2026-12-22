# campus-agent

[![CI](https://github.com/body-cmd/campus-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/body-cmd/campus-agent/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

campus-agent is a campus assistant and university directory for students in China and abroad. It combines a curated directory of official links for 100 universities with a streaming chat assistant, a student planner, a community board and an in-browser document, spreadsheet and slide editor (Campus Studio). The backend is FastAPI with an OpenAI-compatible model API. The front end is plain HTML and JavaScript with no build step.

**Live demo:** https://campus-agent-6z5d.onrender.com. Health check: https://campus-agent-6z5d.onrender.com/health

A static, fictional-data preview is also published on GitHub Pages: [校园广场](https://body-cmd.github.io/campus-agent/) · [学习中心](https://body-cmd.github.io/campus-agent/learn.html).

> 在中文页面按地区、中英文校名或简称查找高校官网、图书馆和已收录的学生服务。未选择学校时，即使没有配置模型，也可以先问“MIT 官网”，再问“那图书馆呢？”。助手会从最近六轮用户提问中查找校名。若最近一次提及多所学校、校名有歧义或未收录，助手会停止沿用之前的学校。

## Day 20 verification · 2026-12-23

[申请用项目小结](docs/application-summary.md) · [Reproduction and results](eval/results/day20.md) · [Data sources](docs/ARCHITECTURE.md)

- **97/100 schools** have verified library hours or calendar events. Both are available for 74 schools, hours alone for 14 and events alone for 9. The remaining 3 have [documented gaps](app/campus_unverified.json). A directory link alone does not count.
- **100/100** have credited campus photos (95 local) and **100/100** have Chinese, English, Japanese and Korean profiles. See `/trust` for individual sources and the historical 60-question benchmark.
- **77/77 per offline chat pipeline** on the original 60, SCUT 10 and PDF 7 cases. The local GDUT handbook path returns page citations. Only five schools use the optional BGE/FAISS directory retrieval path.
- **Regression** — pytest 425 passed, 2 skipped. Node 208 passed, 5 skipped. Both had zero failures. Mocked outages test [retry, fallback and caching](docs/ui-day19.md). Production savings and availability were not measured.
- Shipmas receipt ID `CAMPUS-AGENT-R1` was supplied by the project owner and has not been independently verified.

## Features

- **100-school directory.** 39 universities in mainland China, six in Hong Kong, Macao and Taiwan, and 55 in 20 other countries. Every entry has an official homepage and library link. 23 have a direct library-hours page and 94 have an academic calendar link. Search by Chinese or English name or alias, for example `深大`, `早稲田大学` or `EPFL`. Available through the hub at `/campus` and `GET /campus/schools`.
- **Chat with live search.** `/` streams answers over SSE. The directory is consulted first. In live mode, fact questions such as hours, deadlines and fees also trigger a web search (Tavily, then Exa) and page extraction, and the excerpts are given to the model as untrusted evidence. Without a model key, chat still answers directory, time and arithmetic questions. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Campus Studio** at `/studio`: a tutor with worked examples and step hints, a document editor (DOCX, HTML, Markdown export), a 100 × 26 spreadsheet (CSV import, XLSX export) and slides (PPTX or offline HTML export). Drafts stay in the browser.
- **Seven languages.** Simplified Chinese, Traditional Chinese, English, Japanese, Korean, Spanish and French in chat, the planner and Studio. Directory descriptions keep their published Chinese wording.
- **Student planner, life tools and community.** Timetable and deadline planner with account sync (`/planner`), expense and exam tools (`/life`), a study room (`/learn`) and a school forum with moderation (`/campus#forum`).
- **Flashcards and quick quizzes** (`/learn`). Paste notes or highlight a passage, generate cards, then reveal answers or try up to five multiple-choice questions. Local rules use definitions and sentence completion. Opting into the configured online model sends the chosen text to chat. Save locally to retain the deck with its note in this browser, shared across logins at the same school.

## How the pieces fit

```
Browser (static/*.html, *.js)
   │  POST /chat (SSE), GET /campus/schools, account and community APIs
   ▼
FastAPI  app/main.py ──► directory   app/campus.py + app/schools_*.json
   │                 ├─► tools       app/tools.py (campus_lookup, get_time, calculator)
   │                 ├─► model       app/llm.py ──► OpenAI-compatible API (LLM_BASE_URL)
   │                 │      └─ search gate ──► app/search.py ──► Tavily / Exa
   │                 └─► SQLite      app/accounts.py, app/community.py (CAMPUS_DB_PATH)
```

The optional Rust crate in `src/` builds the static preview in `_site/` and runs a local account and planner service. The Render deployment runs the FastAPI app only. The request flow, data sources and known limitations are described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Run locally

Requires Python 3.12 or newer (CI uses 3.13).

```bash
git clone https://github.com/body-cmd/campus-agent.git
cd campus-agent
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS / Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/ for chat, `/campus` for the hub, `/studio` for Campus Studio, or http://127.0.0.1:8000/docs for the API. No key is required. Try `清华大学和 MIT 的图书馆入口`.

## Environment variables

Copy `.env.example` to `.env` for local use. Names only; set values yourself and never commit them.

| Name | Required | Purpose |
| --- | --- | --- |
| `LLM_API_KEY` | No | Key for the OpenAI-compatible model API. Without it the app runs in demo mode (`/health` reports `"mode": "demo"`). `DEEPSEEK_API_KEY` is accepted as a legacy alias. |
| `LLM_BASE_URL` | No | Model API base URL. Defaults to Ant Digital MaaS in `app/llm.py`. |
| `LLM_MODEL` | No | Model name. Must support streaming chat completions and function calling. |
| `TAVILY_API_KEY` | No | Enables live web search and page extraction (tried first). |
| `EXA_API_KEY` | No | Enables Exa search as the second provider. It has no page extraction. |
| `CAMPUS_DB_PATH` | No | SQLite file for accounts, planner and community data. Default `.data/campus.sqlite3`. Use durable storage when hosting. |
| `CHAT_RATE_LIMIT_PER_MINUTE` | No | Per-IP limit for `POST /chat`. Default 20. |
| `CAMPUS_RUST_BIN` | No | Only for cross-service tests. Path to the compiled Rust binary. |

Search needs a model key to have any effect, because search evidence is only used in live mode. With no search key, live mode answers from the directory and the model's own knowledge.

## Deploy

The repository includes a Render Blueprint, [render.yaml](render.yaml). In the Render dashboard choose New, Blueprint, connect the GitHub repository and select that file. It creates a free Python web service (Singapore region) with:

- build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`;
- health check path `/health`;
- `PYTHON_VERSION=3.12` and `CAMPUS_DB_PATH=/tmp/campus.sqlite3`.

The Blueprint sets no model or search key. Add `LLM_API_KEY` (and optionally `TAVILY_API_KEY`, `EXA_API_KEY`) as environment variables in the Render dashboard for live mode. The free plan's filesystem is ephemeral, so accounts and forum posts are lost on restart. Use a persistent disk or another host with durable storage if you need them kept. See also the HTTPS section below for other hosts. `modal_app.py` and `modal-first-run.md` describe a throwaway Modal demo in demo mode.

Check a deployment with `curl https://<your-host>/health`. It returns `{"status": "ok", "chat_version": 5, "llm_configured": ..., "mode": "demo" | "live"}`.

## Tests

```bash
pip install -r requirements-dev.txt -r requirements-rag.txt
python -m pytest -q
node --test --test-concurrency=1 "tests/*.test.mjs"  # Node.js 24
cargo test --locked                                    # Rust
```

Setting `CAMPUS_RUST_BIN` after `cargo build --locked` enables the cross-service Python and Rust tests. CI (`.github/workflows/ci.yml`) runs all of these, builds the static preview and publishes it to GitHub Pages from `main`.

---

# Detailed notes

### 学习工坊与校园互助

[学习工坊桌面截图](docs/studio-desktop.png) · [课程答疑手机截图](docs/forum-mobile.png)

运行本地服务后打开 [学习工坊](http://127.0.0.1:8000/studio) 或 [校园广场](http://127.0.0.1:8000/campus)。工坊也在 Rust 预览和静态构建的 `studio.html` 中提供。参见[国内外校园社区与学习工具对标](docs/campus-benchmark.md)。

| 入口 | 可以做什么 |
| --- | --- |
| `/studio#tutor` | 六组双语知识卡、提示、解题示范与自查。配置模型的 FastAPI 服务额外提供在线分步讲解、单步提示和过程检查。点击提交才发送问题，检查模式会附上解题过程。 |
| `/studio#doc` | 课堂笔记和小组会议模板、标题、强调、列表、实时预览、追加 TXT 或 Markdown、导出 DOCX、HTML 或 Markdown、浏览器打印为 PDF。 |
| `/studio#grid` | 100 行 × 26 列，单元格引用、四则运算、SUM 和 AVERAGE、批量粘贴、CSV 导入导出、XLSX 导出。导入的 CSV 公式按文本处理。 |
| `/studio#slides` | 多页演示、排版和主题、复制与排序、放映、导出 PPTX 或离线 HTML。 |
| `/campus` | 课程答疑、选课、住宿通勤、新生与交换、社团活动、语言互换、二手和失物招领。支持按帖子与回复搜索、查看待回复和活跃讨论、本机收藏。 |

每个学校的每种工坊工具在当前浏览器保留一份草稿。它们不按登录账号隔离，也不会随账号同步。共用设备请先导出，再清除草稿。原生 Office 文件仅支持导出，未接入 Microsoft 账号或 Office 在线服务。

Campus Studio supports seven languages. Choose one in the language picker (the old `?ui=en` and `?ui=zh` links still work once). Try a worked example, append it to a local document and export a DOCX. Spreadsheets and presentations export to XLSX and PPTX. On shared devices, export and clear your drafts before leaving.

### 校园广场预览

**[直接体验校园广场](https://body-cmd.github.io/campus-agent/)** · [学习中心](https://body-cmd.github.io/campus-agent/learn.html)

在校园广场选择学校后，点击「设为我的学校」，下次打开就能直接进入。试试查找图书馆开放时间、查看校历，再去学习中心用示例笔记生成自测卡。体验版的活动与讨论均为虚构示例，不连接真实账户或私人日志。

### Rust 公开体验版

在仓库根目录使用稳定版 Rust 和 Cargo。Windows GNU 工具链如遇中文路径链接错误，可将工具链和 `CARGO_TARGET_DIR` 放在英文路径。

```sh
cargo test --locked
cargo run --locked -- serve 8777
```

打开 [校园广场](http://127.0.0.1:8777/) 或 [奖学金申请](http://127.0.0.1:8777/life#awards)。Rust 服务只监听本机，启动时载入公开文件。修改文件后重新运行。可用 `/campus/schools?q=Beijing&service=library` 按名称、别名或城市筛选服务，用 `/campus/resources?school=mit` 获取学校资源。完整问答和真实社区仍由 FastAPI 提供。

`cargo run --locked -- build` 生成可独立托管的 `_site/`。CI 使用 `python build_demo.py --check` 对照 Python 参考实现核验文件清单、页面和学校数据。仅发布通过校验的静态文件。

奖学金记录按学校保存在当前浏览器中。可逐项勾选材料，更新截止日期和申请阶段，导出尚未提交的近期截止日。完整版本的问答框支持“最近有哪些奖学金快截止了？”和“Scholarship deadlines?”，在浏览器本地查询。请勿填写证件号码等敏感信息。

从 [手机截图](docs/campus-mobile.png) 或下方桌面截图里，试着找一下图书馆开放时间、下个月的校历，或者校友讨论入口。你最先看到了哪个按钮？哪一步最容易找不到？欢迎在 [学生和校友意见征集](https://github.com/body-cmd/campus-agent/issues/1) 留言，无需安装。评论公开可见，请勿填写个人信息。

![校园广场桌面预览，包含图书馆、地图、月历、活动、个人日志和讨论入口](docs/campus-desktop.png)

### Rust 学生工作台与账号管理

工作台默认显示今日课程、逾期和未来七天内到期的待办。周栏从周一开始，圆点表示有课，方块表示有未完成的待办到期。点日期查看单日安排，用左右箭头翻周，点“今天”返回概览。

待办可以按标题或类别搜索，并组合完成状态与截止范围筛选。“未来七天”包括今天。新建或编辑时，可点“今天”“明天”“一周后”或“清除日期”，保存后生效。列表筛选不改变提醒和导出范围。

在待办的“全部”或“已完成”视图中，点击“清理已完成”并确认数量，即可一次删除当前工作区内所有已完成事项。搜索或限定日期时会隐藏此按钮。未完成的待办会保留。

删除课程、清空课表或删除待办后，可点击“撤销删除”恢复，批量删除也可以整批恢复。课表和待办各保留最近一次删除记录，直到该板块下次保存、切换工作区或刷新页面。若其他标签页已经修改了数据，恢复前会提示刷新。

在项目根目录执行 `cargo run --locked -- account 8778`，打开 [登录管理](http://127.0.0.1:8778/account) 或 [学生工作台](http://127.0.0.1:8778/planner)。登录后可同步课表、待办和收藏。各学校与个人工作区独立保存。多台设备修改同一板块时，如果条目内容和顺序一致，工作台会自动采用最新版本。若有差异，工作台会提示你选择保留本地或远端版本。此模式的校园广场仍展示体验版内容。完整 FastAPI 服务也提供 `/account` 页面，学生工作台的“账号与同步”面板有入口。可查看其他有效会话数量、退出当前登录或退出其他会话。同一台设备的多个浏览器可能分别计数。

两个服务默认共用 `.data/campus.sqlite3` 和 `app/schema.sql`，可用 `CAMPUS_DB_PATH` 指定其他数据库。在同一浏览器中，127.0.0.1 上的不同端口共享登录 Cookie。Rust 账号服务仅监听本机，使用启动时显示的地址访问。公开预览和 GitHub Pages 均不包含账号服务。

运行 `cargo build --locked` 后，将环境变量 `CAMPUS_RUST_BIN` 指向编译出的 campus-agent 可执行文件，再运行 `python -m pytest -q` 可执行跨服务测试。测试使用独立的临时数据库。

## Campus hub

The directory covers 100 universities. There are 39 in 17 mainland provinces and municipalities, six across Hong Kong, Macao and Taiwan, and 55 across 20 other countries. Switch between English and Chinese in the hub. Filter by region and location, or search by a name or alias such as `深大`, `早稲田大学`, `연세대학교` or `EPFL`. The clock shows the main campus time zone. Personal planner dates still use the device's local time.

All entries include a university homepage and a library resource. There are 23 direct library-hours links and 94 academic calendar links. The hub labels search fallbacks separately. For example, see [Shenzhen University hours](https://www.lib.szu.edu.cn/services/hours), [Xiamen University hours](https://library.xmu.edu.cn/fw/fwzn/skjh/kfsj.htm), [McGill hours](https://www.mcgill.ca/libraries/using-libraries/hours) and [UNSW hours](https://www.library.unsw.edu.au/about-unsw-library/opening-hours). Availability can vary by network and campus.

Choose a university and a date. Sign in from the planner to create journal entries, share events or reply to topics. Posts, replies and events expose the account username publicly. Enrollment and alumni status are unverified. Journal entries are filtered by account on the server and stored as plain text in the application database.

#### Student community board

Open `/campus#forum` and select a school. Browse general discussions, lost items, found items, secondhand listings, language exchanges and study groups. Search the displayed posts by title, description, author or details such as a course, location or language. Each category shows up to 50 recent topics.

Sign in through the planner to post or reply. Choose a category when posting. For language exchanges, specify the language you offer and the one you want to practise. For secondhand items, include a price and currency or mark the item free. The board does not process payments. Posts and replies are public, so leave out contact details, identity documents and private addresses.

Use **My posts** to close or reopen your own listing. Closed listings retain existing replies and reject new ones. The standalone build uses fictional examples and disables posting.

#### Community moderation on the FastAPI server

Signed-in readers can report other people's public posts, replies and events once per entry. Reports do not automatically hide content. Only assigned school moderators see the queue in the campus hub. They see reason categories and counts, without reporter usernames. The database retains reporter and reviewer account IDs. Personal journals and the moderator’s own posts are excluded from review.

On the server, verify the registered account owner and set the same `CAMPUS_DB_PATH` used by the app. Replace the example school ID and username below. The first command grants access and the second revokes it.

```bash
python -m app.moderators grant pku example_user
python -m app.moderators revoke pku example_user
```

Refresh the campus hub after a role change. Reviewers can dismiss a report, hide content, or restore hidden entries. Hiding a topic also hides its replies. Reports wait until an eligible moderator acts, so assign more than one trusted reviewer per school before opening a public forum. The GitHub Pages preview has no moderation or account service.

The monthly calendar shows community events and personal entries. Official calendars open separately. Missing direct links fall back to a site-restricted Bing search. Map embedding sends the submitted place and university to Google Maps on demand. Amap and Baidu search links are also available. Curated news links are static.

Regional display order draws on [THE World Reputation Rankings 2025](https://www.timeshighereducation.com/press-releases/out-now-world-reputation-rankings-2025) and [the published table](https://ghc.xust.edu.cn/__local/5/BB/DD/4053ACE3D385F89E691D65EBEA7_FED69FD3_1725F4.pdf#page=38), with editorial ordering where a placement has not been verified. The legacy `/campus/resources` endpoint still defaults to GDUT when no school parameter is supplied.

### Other features

- **Student life** at `/life` includes a monthly expense tracker, shared bill settlement, exam countdowns, a final grade calculator and an application tracker. Export upcoming exams and application follow-ups as an iCalendar file. Records are local to the browser and school, shared by people using the same browser profile. Use one currency per workspace. Split calculations and grade estimates are temporary.
- **Local chat shortcuts** include `这个月花了多少`, `最近有什么考试`, `最近有哪些实习要跟进`, `平摊 100 元 3 人` and `倒计时 2027-06-01`. Recognized queries use the active chat school or the personal workspace. The web client keeps these results out of model history.

- **University directory** at `GET /campus/schools` with official university and library links, plus selected teaching calendars, student portals and campus services. Each school listing includes its Chinese and English names, region and search aliases.
- **Demo mode** for campus directory lookups, current time and arithmetic, with no API key required.
- **Live chat** with incremental output via Server-Sent Events (SSE) and model-driven calls to campus lookup, time and calculator tools.
- **Web UI** at `/` with prompt shortcuts, clickable sources, follow-up history and a stop button. No frontend build step.
- **Student planner** at `/planner` with weekly classes, CSV and timed iCalendar import, calendar export, deadline reminders and university bookmarks. Guest records stay in the current browser. Signed-in records sync across devices through your account.
- **Language setting** shared by chat and planner. Choose Simplified Chinese, Traditional Chinese, English, Japanese, Korean, Spanish or French. Directory descriptions keep their published wording.
- **Health check** at `GET /health` with the status, chat version and active mode (`demo` or `live`). It does not report the model name.

### Chat shortcuts

Select a school and ask `校历在哪里？`, or ask `清华大学和 MIT 的图书馆入口`. The home page links to the selected school's timetable and deadlines. Two browser tools also work without a model. Try these commands in the web chat.

- `复习计划 高数 7天 每天60分钟` allocates study days and daily recall time. The default is 60 minutes per day.
- `加权均分 90 3，85 2` calculates the credit-weighted mean of percentage scores. This example returns 88.00 across five credits.
- `帮我添加下周五截止的高数作业` previews a deadline for Friday of the next Monday–Sunday week in local time.
- `添加每周一 08:00-09:40 高数 @教一楼` previews a recurring course. Review either draft in the planner and click Add to save. The chat scope selects the school, with the personal workspace used for all-school chat.

Recognized commands run locally and stay out of model history. These shortcuts are specific to the web interface. Other chat messages follow the configured server mode.

### Study room

Open `/learn` to paste notes or import a UTF-8 TXT or Markdown file up to 200 KB. The browser ranks up to eight original excerpts and builds flashcards from lines such as `栈：后进先出`. Reveal each answer, mark it for review or move on, then repeat just the missed cards. A 25-minute focus timer and 5-minute break timer run on the same page.

Save a note locally to find it by title or body, resume a quiz and track completed focus sessions. Edits to the title or body require a manual update before progress can autosave again. The library uses browser storage grouped by school and is shared across logins in that browser profile. It does not sync to the planner account. Unsaved notes disappear on refresh. Clearing browser data removes local notes.

### Connect a real model

1. Copy `.env.example` to `.env`.
2. Set your key and endpoint, for example (add `TAVILY_API_KEY` or `EXA_API_KEY` for live search):

```bash
LLM_API_KEY=<your-key>
LLM_BASE_URL=https://maas-api.antdigital.com/v1
LLM_MODEL=deepseek-v4.1-flash-1214
```

The default backend is Ant Digital MaaS (OpenAI-compatible). The configured model must support streaming chat completions and function calling in the OpenAI format. To use another provider, set the key to your provider's key and update `LLM_BASE_URL` and `LLM_MODEL` (e.g. DeepSeek direct, or Qwen via DashScope). Live mode sends the current message and recent conversation to that provider. Enter campus credentials only on the university's own sign-in pages.

3. Restart the server and call the API:

```bash
curl -N -X POST http://127.0.0.1:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "What time is it now? And what is 128*46?"}'
# SSE frames carry answer text, official sources, or a user-facing error.

curl http://127.0.0.1:8000/health
# {"status": "ok", ...}
```

## Student planner

- To import courses, choose a UTF-8 CSV file with columns `name,weekday,start,end,location` or a timed `.ics` file. The CSV template is available in the planner. Preview the proposed courses and choose which valid, non-overlapping rows to merge into your timetable.
- To receive a deadline reminder, choose the same day or 1, 3 or 7 days ahead. Check upcoming and overdue reminders in the planner. Export reminders to `.ics` and import them into a calendar app to have that app deliver alerts while the planner is closed.

## Accounts and device sync

Open the planner to register a Campus Assistant account or sign in. Each account syncs its classes, deadlines and reminder settings, and university bookmarks. Unsigned-in workspaces remain on the current browser. Use **Import records from this browser** after signing in to copy local records into empty account sections. The original browser records stay available after sign-out.

An account workspace checks for changes while the page is visible and on return to the tab. If two devices edit the same section before either sees the other's changes, the planner asks which version to keep. Unsent changes remain available in the open tab so you can retry after reconnecting.

### HTTPS deployment

Open the same HTTPS URL on your phone and computer. Use a hostname and certificate that both devices trust. For local development on the server itself, use `http://127.0.0.1:8000`.

To terminate TLS in Uvicorn, supply the certificate chain and private key for your hostname. Open `https://your-hostname:8443/planner` on both devices and allow inbound connections to port `8443`.

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8443 \
  --ssl-certfile /path/to/fullchain.pem --ssl-keyfile /path/to/privkey.pem
```

If a reverse proxy terminates TLS, preserve the original `Host` header (including any nondefault port) and have the proxy set `X-Forwarded-Proto: https` on HTTPS requests. Restrict access to the Uvicorn port to the proxy and configure Uvicorn to trust the proxy's connection IP. For a proxy on the same host, use the loopback configuration below. For a separate proxy or container, bind Uvicorn to a private interface the proxy can reach and set `--forwarded-allow-ips` to the proxy IP as seen by Uvicorn. Keep that trust list limited to your proxies.

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 \
  --proxy-headers --forwarded-allow-ips=127.0.0.1
```

If account requests return `403` behind your HTTPS proxy, check that Uvicorn trusts the proxy and sees the original scheme and host. Account writes check that this origin matches the browser's `Origin` header.

Set `CAMPUS_DB_PATH` to a writable file on durable storage and back it up. The default is `.data/campus.sqlite3` in the project directory. Run SQLite on a single host with persistent storage. The Render free plan and the temporary Modal demo use throwaway storage.

## Chat API

`POST /chat` accepts `{"message":"教学日历在哪里？","school":"gdut"}`. The `school` field is optional and uses an ID from `GET /campus/schools`. A school named in the question takes precedence. A shared abbreviation such as `南大` prompts for a full name. Use `GET /campus/resources?school=gdut` to retrieve only a school's links.

The optional `history` field accepts up to six complete turns, alternating `user` and `assistant` objects with a `content` string. Put the current question in `message`. Each message can contain up to 4,000 characters. The web UI keeps history in memory for the current chat.

After asking “MIT library”, try “What about Tsinghua?” or “清华呢？”. Local replies and fallback source links carry a single topic across consecutive school switches. An unrelated question or multiple topics end the carryover.

If a university abbreviation is ambiguous, click a suggested school or type its name. For example, after “南大图书馆”, choose “南京大学” to get its library link, then ask “几点开门？” for opening hours. This leaves your default school unchanged.

You can also ask “图书馆在哪？” and supply “南京大学” in the next turn. A school name on its own carries over a single service from the immediately preceding question. To request a different service, name it explicitly, for example “南京大学校历”.

Try “MIT 图书馆” → “几点开门？” → “广工呢？”. The assistant links to each library’s official hours page when available, or its library homepage otherwise. Check the linked page for holiday and branch schedules.

The optional `language` field controls local replies and errors and provides the model's default reply language. Accepted codes are `zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `es`, and `fr`.

SSE frames carry JSON in `data:`. A content frame has `content` (a text fragment). A sources frame has `sources` (a list of objects with `title`, `url` and `description`). An error frame has `error` (a user-facing message). `data: [DONE]` marks the end of the stream.

## Status

Early-stage, actively developed. Built and maintained by [Mingde Chen](https://github.com/body-cmd), an Automation undergraduate at Guangdong University of Technology, learning AI application development in public. Issues and suggestions are welcome.

## License

[MIT](LICENSE)

## Keenable 后台搜索

在项目虚拟环境中运行独立进程，网页服务无需改动。

```bash
python -m app.keenable_poll --once
python -m app.keenable_poll --interval 3600
```

第一条执行一轮，出现搜索或抓取错误时退出码为 1。第二条可作为独立后台 worker 的启动命令，启动即查，之后每轮结束等待一小时。部署时只运行一个实例，用 `--db` 指向持久卷上的 SQLite 文件。默认文件为 `.data/keenable.sqlite3`。

默认使用免密钥 MCP 公共端点和服务默认的 pro 搜索。需要认证时，在部署平台的密钥管理器中将 Vault 条目映射到 worker 的运行时环境变量 `KEENABLE_API_KEY`，重启进程即可自动切换至 /mcp 并发送 X-API-Key。不要把密钥写入仓库、启动参数或日志。轮询由本地进程调度，无需 Monitors。

本机可以把变量保存在仓库外的 `~/.config/campus-agent/.env`（权限 600）。使用项目虚拟环境中的 python-dotenv 仅为本次进程注入变量。未注入变量时，普通启动命令继续使用公共端点。

```bash
python -c 'from dotenv import load_dotenv; from pathlib import Path; from app.keenable_poll import main; load_dotenv(Path.home()/".config/campus-agent/.env"); raise SystemExit(main())' --once
```

每轮从广工官网域、图书馆站点搜索学校新闻、图书馆通知和奖学金公示，每组取前三条。首次发现的 URL 抓取正文后进入待处理队列，可能包含历史文章。仅去除 URL 片段，同一 URL 更新正文不会再次入队。失败项未标记为已见，下次搜到会重试。正文为外部内容，可能截断，需审核后使用。

```sql
SELECT title, url, site, query, fetched_at, body FROM results
WHERE state = 'pending' ORDER BY fetched_at;
```

fetched_at 为 UTC 抓取时间。消费后将对应行 state 更新为 done，保留记录以便跨轮去重。此进程不发布消息，也不修改页面。
