# Campus Agent ｜ 多校校园问答与检索评测

**申请方向：AI 应用开发 / RAG 工程**　·　[代码仓库](https://github.com/body-cmd/campus-agent)　·　[项目演示](https://campus-agent-6z5d.onrender.com)

学生可以按学校查询图书馆时段和校历，追问上一轮提到的学校，或从广工学生手册中定位具体条款。回答附来源，资料不足时标明缺口。

## 简历可用表述

用 Python、FastAPI 和 SSE 实现校园问答服务，按学校隔离检索，比较手写检索与 LangChain。将广工学生手册按页切块，保留官方 PDF 页码。为模型调用加入指数退避、超时、本地降级和响应缓存，通过模拟上游故障验证流式回答的中断处理。

## 可复核结果

| 项目 | 结果与证据 |
|---|---|
| 数据覆盖 | [覆盖统计](../app/trust.py)显示 100 校中 97 校至少有一项已核实数据。74 校同时有时段与校历节点，14 校仅有时段，9 校仅有校历。重庆大学、兰州大学、中国农业大学[仍待核实](../app/campus_unverified.json)。 |
| 学校档案 | [实拍记录](../static/data/school-photos.json) 100/100，含 95 所本地图片。[中英日韩档案](../static/data/school-profiles-i18n.json) 100/100。 |
| 手册检索 | [2025 学生手册与解析说明](../data/gdut/README.md)共 299 页，298 页有文字，生成 320 块。 |
| 离线评测 | [手写链](../eval/results/day18_local.json)与 [LangChain](../eval/results/day18_langchain.json)均为 77/77，Day 20 复跑一致。含[原始 60 题和华工 10 题](../eval/cases.jsonl)、[手册 7 题](../eval/pdf_cases.jsonl)。按来源、关键词与禁止词判分，结论限于固定题集。 |
| 回归测试 | [Day 20 验收记录](../eval/results/day20.md)中 pytest 425 通过、2 跳过，Node 208 通过、5 跳过，两者均零失败。 |

## 面试时可以演示的四个问题

1. **追问怎么避免串校？** 先问“MIT 官网”，再问“那图书馆呢？”。说明如何解析最近的学校、处理歧义，以及为何只给[已配置的五校](../app/campus.py)建立 BGE + FAISS 索引。
2. **怎么证明答案来自 PDF？** 问“广工图书续借时间为多少天？”，打开[原件第 277 页](https://jwc.gdut.edu.cn/__local/4/73/89/B98338ED82B3B7BE9892A9EB06F_4604A186_517314.pdf#page=277)，再展示[移除手册后的对照测试](../tests/test_handbook.py)。
3. **两条链都满分，怎么选？** 对比字符组合匹配与 TF-IDF 召回后选句。给出[评分代码](../eval/run_eval.py)，说明还需用新问法和未覆盖学校验证泛化。
4. **模型中途断流怎么办？** 用[故障测试](../tests/test_streaming.py)演示首段前本地降级、首段后停止重放，以及多轮会话绕过缓存的原因。

Shipmas 收据编号 `CAMPUS-AGENT-R1` 由项目方提供，未独立核验。
