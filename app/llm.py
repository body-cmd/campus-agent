"""OpenAI-compatible LLM client + no-key demo mode.

Demo mode is deliberate: the service and the tool chain can be verified
without a key or any spend. With a key set, the real model decides when
to call tools; without one, /chat says so explicitly instead of faking
model output.
"""
from __future__ import annotations

import json
import os
import re

from .tools import TOOLS, calculator, get_time

BASE_URL = os.environ.get("LLM_BASE_URL", "https://api.deepseek.com/v1")
MODEL = os.environ.get("LLM_MODEL", "deepseek-chat")
API_KEY = os.environ.get("DEEPSEEK_API_KEY", "")

MAX_TOOL_ROUNDS = 3


class LLMError(Exception):
    """Raised when the model provider cannot be reached or errors out."""


def demo_reply(message: str) -> str:
    """Deterministic reply with no key: demonstrates tool calls only."""
    parts = ["[demo mode: no DEEPSEEK_API_KEY set, model not called]"]
    if re.search(r"几点了|现在.*时间|时间|what time|current time", message, re.I):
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
    """Chat with the model, letting it call tools for up to MAX_TOOL_ROUNDS.

    The model decides if and which tools to call (tool_choice=auto);
    each round executes every requested call and feeds the results back.
    Raises LLMError with a readable message on provider failures.
    """
    messages = [
        {
            "role": "system",
            "content": "You are a campus assistant that can call tools. When the current time or a calculation is needed, call the matching tool instead of inventing numbers.",
        },
        {"role": "user", "content": message},
    ]
    for _ in range(MAX_TOOL_ROUNDS + 1):
        payload = {
            "model": MODEL,
            "messages": messages,
            "tools": openai_tools_schema(),
            "tool_choice": "auto",
        }
        try:
            resp = await http_client.post(
                BASE_URL + "/chat/completions",
                headers={"Authorization": "Bearer " + API_KEY},
                json=payload,
                timeout=30.0,
            )
            resp.raise_for_status()
            data = resp.json()
        except Exception as exc:  # noqa: BLE001 - surfaced as a chat message
            raise LLMError(f"model provider request failed: {exc}") from exc
        msg = data["choices"][0]["message"]
        tool_calls = msg.get("tool_calls") or []
        if not tool_calls:
            return msg.get("content") or "(model returned no content)"
        messages.append(msg)
        for call in tool_calls:
            result = run_tool_call(
                call["function"]["name"], call["function"].get("arguments") or "{}"
            )
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": call["id"],
                    "content": result,
                }
            )
    return "(stopped after too many tool rounds without a final answer)"
