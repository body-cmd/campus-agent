"""Run three real local queries, with no remote model or credentials."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.local_agent import build_agent


def main():
    agent = build_agent()
    rows = []
    for question in ("广工教务系统入口在哪？", "番禺校区周末图书馆从开门到闭馆一共多少小时？",
                     "番禺图书馆周末比工作日晚开多久？"):
        result = agent.invoke({"input": question})
        rows.append(dict(question=question, answer=result["output"], urls=result["urls"],
                         tools=[action.tool for action, _ in result["intermediate_steps"]]))
    data = json.dumps(rows, ensure_ascii=False, indent=2)
    (ROOT / "eval/results/day7_agent.json").write_text(data + "\n", encoding="utf-8")
    print(data)


if __name__ == "__main__":
    main()
