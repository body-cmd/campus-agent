# campus-agent

[![CI](https://github.com/body-cmd/campus-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/body-cmd/campus-agent/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A campus assistant chatbot with **tool calling**, built with FastAPI and an OpenAI-compatible LLM API.
It streams answers over SSE, decides when to call local tools, and runs in a demo mode with no API key — clone it and see it working in minutes.

> 校园助手聊天机器人：FastAPI + 工具调用 + 流式返回。无 Key 也能以演示模式跑通全流程。

## Features

- **Streaming chat** — `POST /chat` returns Server-Sent Events (SSE) tokens as they are generated
- **Tool calling** — the model can invoke local tools (currently `get_time` and `calculator`), with tool definitions passed in OpenAI function-calling format
- **Demo mode, zero config** — with no API key set, the service still runs end-to-end and demonstrates the tool-calling flow
- **Provider-agnostic** — any OpenAI-compatible endpoint works (DeepSeek, Qwen, …) via environment variables; no code changes needed
- **Health check** — `GET /health` for deployment probes
- **Web UI** — a small chat page served at `/`, no build step

## Quick start

```bash
git clone https://github.com/body-cmd/campus-agent.git
cd campus-agent
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS / Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/ for the chat UI, or http://127.0.0.1:8000/docs to try `POST /chat` directly — no key required.

## Connect a real model

1. Copy `.env.example` to `.env`.
2. Set your key and endpoint, for example:

```bash
DEEPSEEK_API_KEY=<your-key>
LLM_BASE_URL=https://api.deepseek.com
LLM_MODEL=deepseek-chat
```

Any OpenAI-compatible provider works — for Qwen, just change `LLM_BASE_URL` and `LLM_MODEL`.

3. Restart the server and call the API:

```bash
curl -N -X POST http://127.0.0.1:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "What time is it now? And what is 128*46?"}'
# Streaming starts within seconds, and the reply includes the tool results
# (current time and the calculated answer).

curl http://127.0.0.1:8000/health
# {"status": "ok", ...}
```

## Project structure

```
app/
  main.py    FastAPI entry point: /health, POST /chat (SSE streaming)
  tools.py   Local tools: get_time, calculator
  llm.py     LLM client (OpenAI-compatible) + demo mode when no key is set
```

## Roadmap

- [x] Streaming `/chat` with tool calling and demo mode
- [x] Model-driven tool selection (OpenAI function calling, multi-round)
- [x] Web UI and automated tests (`pytest`, demo mode, no key needed)
- [ ] True token streaming from the provider
- [ ] RAG over campus documents (course schedules, campus FAQ)
- [ ] More campus tools: timetable lookup, deadline reminders
- [ ] Public deployment

## Tests

```bash
pip install -r requirements-dev.txt
pytest
```

## Status

Early-stage, actively developed. Built and maintained by [Mingde Chen](https://github.com/body-cmd), an Automation undergraduate at Guangdong University of Technology, learning AI application development in public. Issues and suggestions are welcome.

## License

[MIT](LICENSE)
