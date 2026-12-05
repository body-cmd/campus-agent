"""DeepSeek client (OpenAI-compatible) + no-key demo mode.

Demo mode is deliberate: Day 1 verifies the service and tool chain
without waiting for a key or paying. With a key set it uses the real
model; without one, /chat says so explicitly instead of faking output.
"""
from __future__ import annotations

import json
import os
import re

from .tools import TOOLS, calculator, get_time

BASE_URL = os.environ.get("LLM_BASE_URL", "https://api.deepseek.com/v1")
MODEL = os.environ.get("LLM_MODEL", "deepseek-chat")
API_KEY = os.environ.get("DEEPSEEK_API_KEY", "")


def demo_reply(message: str) -> str:
    """Deterministic reply with no key: demonstrates tool calls only."""
    parts = ["[demo mode: no DEEPSEEK_API_KEY set, model not called]"]
    if re.search(r"几点了|现在.*时间|时间", message):
        parts.append("tool get_time -> " + get_time())
    m = re.search(r"(\d[\d\s+\-*/().]*)", message)
    if m and re.search(r"[+\-*/]", m.group(1)):
        parts.append("tool calculator(" + m.group(1).strip() + ") -> " + calculator(m.group(1)))
    if len(parts) == 1:
        parts.append("Received. Set a key and I will answer with the model; for now try asking for the time and a calculation.")
    return "\n".join(parts)


def openai_tools_schema() -> list[dict]:
    """Tool definitions for the model (OpenAI function calling format)."""
    return [
        {
            "type": "function",
            "function": {
                "name": name,
                "description": spec["description"],
                "parameters": spec["parameters"],
            },
        }
        for name, spec in TOOLS.items()
    ]


def run_tool_call(name: str, arguments: str) -> str:
    """Run one model-initiated tool call, return a string result."""
    spec = TOOLS.get(name)
    if spec is None:
        return "unknown tool: " + name
    try:
        args = json.loads(arguments) if arguments else {}
    except json.JSONDecodeError:
        return "tool arguments are not valid JSON"
    try:
        return str(spec["func"](**args))
    except TypeError as exc:
        return "tool argument error: " + str(exc)


async def chat_with_model(message: str, http_client) -> str:
    """Call the model once (with tool definitions), handle up to 2 tool rounds."""
    payload = {
        "model": MODEL,
        "messages": [
            {
                "role": "system",
                "content": "You are an assistant that calls tools. When time or calculation is needed, call the matching tool instead of inventing numbers.",
            },
            {"role": "user", "content": message},
        ],
        "tools": openai_tools_schema(),
        "tool_choice": "auto",
    }
    resp = await http_client.post(
        BASE_URL + "/chat/completions",
        headers={"Authorization": "Bearer " + API_KEY},
        json=payload,
        timeout=30.0,
    )
    resp.raise_for_status()
    data = resp.json()
    msg = data["choices"][0]["message"]
    tool_calls = msg.get("tool_calls") or []
    if not tool_calls:
        return msg.get("content") or "(model returned no content)"
    payload["messages"].append(msg)
    for call in tool_calls[:2]:
        result = run_tool_call(
            call["function"]["name"], call["function"].get("arguments") or "{}"
        )
        payload["messages"].append(
            {
                "role": "tool",
                "tool_call_id": call["id"],
                "content": result,
            }
        )
    resp2 = await http_client.post(
        BASE_URL + "/chat/completions",
        headers={"Authorization": "Bearer " + API_KEY},
        json=payload,
        timeout=30.0,
    )
    resp2.raise_for_status()
    return resp2.json()["choices"][0]["message"].get("content") or "(model returned no content)"
