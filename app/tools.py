"""本地工具：只做两件小事，先把“模型调工具”这条链路跑通。

规则：工具函数必须是纯函数、可测试、不碰网络、不碰文件系统。
第 1 周别加更多工具；新工具先写测试再接进来。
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


def get_time() -> str:
    """返回当前本地时间（ISO 格式）。"""
    return datetime.now().isoformat(timespec="seconds")


def calculator(expression: str) -> str:
    """只算四则运算表达式，如 "128*46"。不用 eval，防注入。"""
    try:
        tree = ast.parse(expression, mode="eval")
        result = _eval(tree.body)
    except Exception as exc:  # noqa: BLE001 - 工具层要把错误变成可读回复
        return f"算式解析失败：{exc}"
    return str(result)


def _eval(node: ast.AST) -> float:
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _ALLOWED_OPS:
        return _ALLOWED_OPS[type(node.op)](_eval(node.left), _eval(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _ALLOWED_OPS:
        return _ALLOWED_OPS[type(node.op)](_eval(node.operand))
    raise ValueError(f"不支持的算式部分：{ast.dump(node)}")


TOOLS = {
    "get_time": {
        "func": get_time,
        "description": "查询当前时间。用户问‘现在几点了’时调用，无参数。",
        "parameters": {"type": "object", "properties": {}},
    },
    "calculator": {
        "func": calculator,
        "description": "计算四则运算表达式。参数 expression，如 '128*46'。",
        "parameters": {
            "type": "object",
            "properties": {"expression": {"type": "string"}},
            "required": ["expression"],
        },
    },
}
