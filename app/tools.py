"""Local tools for the agent: small, pure, testable functions.

Rules: tool functions are pure (no network, no filesystem) so they can
be unit-tested directly. New tools should land with tests first.
"""
from __future__ import annotations

import ast
import operator
from datetime import datetime

_ALLOWED_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
}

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
        tree = ast.parse(expression, mode="eval")
        result = _eval(tree.body)
    except Exception as exc:  # noqa: BLE001 - tools return readable errors
        return f"could not parse expression: {exc}"
    return str(result)


def _check(value: float) -> float:
    if abs(value) > _MAX_ABS_VALUE:
        raise ValueError("result too large")
    return value


def _eval(node: ast.AST) -> float:
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return _check(node.value)
    if isinstance(node, ast.BinOp) and type(node.op) in _ALLOWED_OPS:
        left = _eval(node.left)
        right = _eval(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > _MAX_EXPONENT:
            raise ValueError("exponent too large")
        return _check(_ALLOWED_OPS[type(node.op)](left, right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _ALLOWED_OPS:
        return _check(_ALLOWED_OPS[type(node.op)](_eval(node.operand)))
    raise ValueError(f"unsupported expression part: {ast.dump(node)}")


TOOLS = {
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
