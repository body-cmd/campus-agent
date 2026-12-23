# X 帖文草稿（仅存档，未发布）

- 建议配图：`docs/screenshots/day43/home-1440.png`（首页多校问答前台 + 趣味探索 7 入口 + 桌面小猫）
- 备选动图：`docs/screenshots/day44/oneko-demo.gif`（163KB 短动图）

---

做了一个「不瞎编、查得到来源」的 100 校问答门户，顺手塞了几碟摸鱼小菜 🐾

campus-agent：
- 覆盖 100 所国内外高校，99/100 校已完成图书馆时段或校历深度核实（1 所登录墙校老实标「未核实」）
- 问答附官方来源，离线评测手写 / LangChain 双链路 77/77
- 零构建纯原生前端 + FastAPI，无模型 Key 也能 demo 模式本地跑通
- 配菜全本地 vendored MIT（无 CDN、无追踪器）：追鼠标小猫 oneko.js、兔了个兔三消、今晚肝什么转盘、吃豆人

Repo：https://github.com/body-cmd/campus-agent
线上演示（注：Render 目前滞后停在旧构建，最新前台与小游戏建议 clone 本地起）：https://campus-agent-6z5d.onrender.com

#开源 #FastAPI #LLM #RAG #AIAgent
