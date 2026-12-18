"""Local tools for the agent: small, pure, testable functions.

Rules: tool functions are pure (no network, no filesystem) so they can
be unit-tested directly. New tools should land with tests first.
"""
from __future__ import annotations

import ast
import json
import operator
from collections.abc import Sequence
from dataclasses import asdict
from datetime import datetime

from .campus import find_resources

_ALLOWED_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY_OPS = {ast.UAdd: operator.pos, ast.USub: operator.neg}

# Safety limits so a hostile expression cannot hang the service
# (e.g. 9**9**9 would otherwise try to build an astronomically
# large integer and never return).
_MAX_EXPRESSION_LEN = 200
_MAX_ABS_VALUE = 1e15
_MAX_EXPONENT = 64


def get_time() -> str:
    """Return the current local time as ISO 8601 with UTC offset."""
    return datetime.now().astimezone().isoformat(timespec="seconds")


def calculator(expression: str) -> str:
    """Evaluate an arithmetic expression like "128*46" without eval()."""
    if len(expression) > _MAX_EXPRESSION_LEN:
        return "expression too long"
    try:
        tree = ast.parse(expression.strip().replace("×", "*").replace("÷", "/"), mode="eval")
        result = _eval(tree.body)
    except (ArithmeticError, SyntaxError, ValueError) as exc:
        return f"could not parse expression: {exc}"
    return str(result)


def _check(value: int | float | complex) -> int | float:
    if isinstance(value, complex):
        raise ValueError("complex results are not supported")
    if abs(value) > _MAX_ABS_VALUE:
        raise ValueError("result too large")
    return value


def _eval(node: ast.AST) -> int | float:
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return _check(node.value)
    if isinstance(node, ast.BinOp) and type(node.op) in _ALLOWED_OPS:
        left = _eval(node.left)
        right = _eval(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > _MAX_EXPONENT:
            raise ValueError("exponent too large")
        return _check(_ALLOWED_OPS[type(node.op)](left, right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
        return _UNARY_OPS[type(node.op)](_eval(node.operand))
    raise ValueError(f"unsupported expression part: {type(node).__name__}")


def campus_lookup(
    query: str, school: str | None = None, *, recent_questions: Sequence[str] = (),
    language: str | None = None,
) -> str:
    """Return matching official university links as a JSON array for the model.

    `language` is the request's interface language, never a model-supplied
    value: it localises the returned titles/descriptions the same way the
    chat result cards are localised. Chinese (or unspecified) keeps the
    stored Chinese text.
    """
    resources = find_resources(query, school, recent_questions=recent_questions, language=language)
    return json.dumps([asdict(resource) for resource in resources], ensure_ascii=False)


TOOLS = {
    "campus_lookup": {
        "func": campus_lookup,
        "description": (
            "Find official links for universities in China and abroad, including university homepages, "
            "libraries and selected student services. Include the full university name and topic in query, "
            "or use the active directory school ID when one is provided. Results are public links, "
            "with no private records or real-time campus data."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "school": {"type": "string", "description": "Optional university directory ID."},
            },
            "required": ["query"],
        },
    },
    "get_time": {
        "func": get_time,
        "description": "Get the current local time. Call when the user asks what time it is. No parameters.",
        "parameters": {"type": "object", "properties": {}},
    },
    "calculator": {
        "func": calculator,
        "description": "Evaluate an arithmetic expression. Parameter: expression, e.g. '128*46'.",
        "parameters": {
            "type": "object",
            "properties": {"expression": {"type": "string"}},
            "required": ["expression"],
        },
    },
}
