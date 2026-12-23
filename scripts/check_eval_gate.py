"""CI gate: both handwritten and LangChain offline chat pipelines must score 77/77."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXPECTED = 77


def run_mode(extra_args: list[str], out_path: Path) -> dict:
    env = {**os.environ, "HF_HUB_OFFLINE": "1", "LLM_API_KEY": "", "DEEPSEEK_API_KEY": ""}
    cmd = [sys.executable, str(ROOT / "eval" / "run_eval.py"), "--chat", *extra_args, "--output", str(out_path)]
    proc = subprocess.run(cmd, cwd=ROOT, env=env, text=True, capture_output=True)
    if proc.returncode != 0:
        print(proc.stdout, proc.stderr, file=sys.stderr)
        raise RuntimeError(f"eval failed ({' '.join(extra_args or ['handwritten'])})")
    return json.loads(out_path.read_text(encoding="utf-8"))


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for label, args in [("handwritten", []), ("langchain", ["--langchain"])]:
            data = run_mode(args, tmp_dir / f"{label}.json")
            summary = data["summary"]
            passed = summary["passed"]
            total = summary["total"]
            print(f"{label}: {passed}/{total}")
            if passed != EXPECTED or total != EXPECTED:
                print(f"FAIL: {label} scored {passed}/{total}, expected {EXPECTED}/{EXPECTED}", file=sys.stderr)
                return 1
    print("OK: dual-chain eval gate passed 77/77")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
