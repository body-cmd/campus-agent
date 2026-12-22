# Day 20 回归记录 · 2026-12-23

在 Python 3.12 项目虚拟环境中安装依赖，先缓存 BAAI/bge-small-zh-v1.5，再在仓库根目录运行。模型首次下载需要网络。请勿将评测写回历史基线文件。

```bash
pip install -r requirements-dev.txt -r requirements-rag.txt
python -c "from app.rag.embed import embed_texts; embed_texts(['预热'])"
export HF_HUB_OFFLINE=1 OMP_NUM_THREADS=4
python -c "from app.trust import trust_report; print(trust_report()['totals'])"
python eval/run_eval.py --chat --output /tmp/campus-local.json
python eval/run_eval.py --chat --langchain --output /tmp/campus-langchain.json
pytest -q
node --test
```

| 链路 | 原始集 | 华工 | 手册 | 合计 |
|---|---:|---:|---:|---:|
| 手写 | 60/60 | 10/10 | 7/7 | 77/77 |
| LangChain | 60/60 | 10/10 | 7/7 | 77/77 |

两条链各有 69 题指定 URL，均为 69/69。另 8 题要求不返回来源。评测按最终回复判断，详见 [score_case](../run_eval.py)。测试结果限于本机依赖和当前样本，未测试付费模型质量、线上吞吐或实际节省金额。

- pytest 共 427 项，425 通过、2 跳过、0 失败。FastAPI 的 OpenTelemetry 导入产生 1 条弃用警告。
- Node 共 213 项，208 通过、5 跳过、0 失败。
- [数据统计](../../app/trust.py)中至少一项深度核实 97/100，实拍和四语档案各 100/100。按目录资源键另计，23 校有 library_hours，94 校有 calendar。
- Shipmas 收据编号 `CAMPUS-AGENT-R1` 来自项目方提供的信息，仓库未附原始收据。
