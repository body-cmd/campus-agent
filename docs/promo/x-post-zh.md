# X 帖文草稿（仅存档，未发布）

- 建议配图：`docs/screenshots/day56/home-1440.png`（首页多校问答前台 + 今日校园 + 重要日期倒计时 + 桌面小猫）
- 备选配图：`docs/screenshots/day53/share-card-generated.png`（1080×1350 纸墨风答案分享卡）
- 备选动图：`docs/screenshots/day44/oneko-demo.gif`（163KB 短动图）

---

做了一个「不瞎编、查得到来源」的 100 校问答门户，顺手塞了一排摸鱼小菜 🐾

campus-agent：
- 覆盖 100 所国内外高校，99/100 校已完成图书馆时段或校历深度核实（1 所登录墙校老实标「未核实」）
- 问答附官方来源，离线评测手写 / LangChain 双链路 77/77
- 新增：?school= 深链与复制链接、本机答案反馈、30 条去重问答历史、同校核实数据相关问题、1080×1350 纸墨风分享卡、今日校园、重要日期倒计时（未公布标「待公布」）
- 零构建纯原生前端 + FastAPI，无模型 Key 也能 demo 模式本地跑通；趣味探索 12 入口（3×4 宫格），8 个 MIT 配菜全本地 vendored + 全站追鼠标小猫 oneko.js

Repo：https://github.com/body-cmd/campus-agent
线上演示（注：Render 目前滞后停在旧构建，最新前台与功能建议 clone 本地起）：https://campus-agent-6z5d.onrender.com

#开源 #FastAPI #LLM #RAG #AIAgent
