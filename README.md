# campus-agent — 第 1 周作品（Day 1 可跑通的骨架）

会调用工具的聊天机器人：FastAPI + DeepSeek API（OpenAI 兼容接口）。
第 1 周目标：`POST /chat` 流式返回 + 至少 2 个本地工具 + GitHub 公开仓库 + README，
全新 clone 后 10 分钟内跑起来。

## 今天先跑起来（不用等 API Key）

```bash
git clone https://github.com/body-cmd/campus-agent.git
cd campus-agent
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS / Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

打开 http://127.0.0.1:8000/docs 试 `POST /chat`。
没配 Key 也能跑：默认是演示模式（不调大模型，只演示工具调用流程），
先把“服务能起、工具能调、流式能回”这三件事验通。

## 接 DeepSeek（第 1 天下午，第 2 步）

1. 去 DeepSeek 开放平台建一个 Key（按量计费，先充少量测试即可，
   具体价格以官网结账页为准，别一次充多）。
2. 复制 `.env.example` 为 `.env`，填 `DEEPSEEK_API_KEY=sk-...`。
3. 重启服务，再调一次 `/chat`，看模型是否真的走了工具调用。

Qwen 也一样：把 `.env` 里的 `LLM_BASE_URL` 换成 Qwen 的兼容地址、
`LLM_MODEL` 换成对应模型名即可，代码不用改。

## 自测（验收标准，和简历 v1 草稿里写的一致）

```bash
curl -N -X POST http://127.0.0.1:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "现在几点了？再算 128*46"}'
# 10 秒内开始流式返回，且回复里出现工具调用结果（时间和计算结果）

curl http://127.0.0.1:8000/health
# {"status": "ok", ...}
```

## 结构

```
app/
  main.py    FastAPI 入口：/health、POST /chat（SSE 流式）
  tools.py   本地工具：get_time、calculator（只做这两件，别一上来堆工具）
  llm.py     DeepSeek 调用 + 无 Key 时的演示模式
```

## 第 1 周剩下的路（别在 Day 1 全做完）

- Day 2–3：把工具调用从“关键词触发”换成“模型自主决定调哪个工具”
  （llm.py 里已留好 `tools` 定义，按 OpenAI function calling 格式传给模型）。
- Day 4：写 README + 推到 GitHub 公开仓库，简历里就能写这一行。
- 第 2–3 周再上 RAG / LangGraph，别提前堆复杂度。
