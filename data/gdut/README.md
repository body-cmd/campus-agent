# 广东工业大学 2025 学生手册

[教务处原件](https://jwc.gdut.edu.cn/__local/4/73/89/B98338ED82B3B7BE9892A9EB06F_4604A186_517314.pdf)，2026-12-23 下载，保留原件。内容以该版为准，现行政策请查校方最新通知。

pypdf 读取 299 个物理页，跳过无文本封面，未做 OCR。按页清理页眉数字和换行，提取 146069 个字符。按句切分，最长 600 字，长表格按 100 字重叠切分，共 320 块。链接 #page 使用 PDF 物理页码。

手册是广工语料的独立分区，按需加载，不改变目录 FAISS 索引。手写链在全文块中按字符组合匹配句子，LangChain 先用字符 TF-IDF 召回八块，再用相同规则选句。回答展示原文摘录，不做生成式推断。复杂表格和跨页句子可能丢失上下文。

在仓库根目录运行以下命令。前 60 题为原集，然后是华工 10 题、手册 7 题。手册题要求原文关键词和精确页链接同时命中。

```sh
python eval/run_eval.py --chat --output eval/results/day18_local.json
python eval/run_eval.py --chat --langchain --output eval/results/day18_langchain.json
```
