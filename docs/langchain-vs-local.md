# 本地模板与 LangChain Agent

## 两条调用链

网页和离线聊天评测沿用 local_resources → local_reply。前者解析学校，在广工范围内做向量 Top 5 和关键词重排，缺少模型时回退官方目录。后者拼接来源和时刻表，确认广工开放时间来源后直接调用共享时差函数。路径固定，适合高频、可枚举、需要严格控制来源的问答，网页无需安装 LangChain。

独立示例用 AgentExecutor.invoke 启动循环。第一步由 RunnableLambda 包装的规则规划器返回 AgentAction，执行 school_info。该工具复用上述检索与模板，暂停模板内的时差计算，返回正文、网址和可确定的起止时间。第二步按观察结果决定是否调用 time_difference。最后 AgentFinish 返回正文和网址。最多三次迭代，intermediate_steps 保留本次工具调用和结果，不跨会话保存。

相同的时刻表和算法让两条链可直接对照。普通入口问题只查一次学校，番禺周末开放时长和周末晚开差值各调用两个工具。未指明番禺日期类型时保留时间表，不猜测时长。计算只适用于同一天的常规安排，不确认临时闭馆。

## 何时引入模型

工具组合增多、后续操作依赖前一步返回值、需要统一追踪时，可选 AgentExecutor。Tool 给函数提供名称、说明和参数约束。LCEL 的 Runnable 可以用 invoke 执行，用管道符串成 Chain。例如 prompt | model | parser 依次渲染提示、调用模型、解析结果。PromptTemplate 将输入变量填入提示，LLM 据此生成文本或工具调用。

常说的“LLM + 记忆 + 工具”中，模型负责决策，记忆携带上下文，工具获得事实或执行计算。本示例用确定性规则决策，local_reply 生成文字，仅用本次执行记录作为短期记忆。这样无需外部凭证，也能独立检查工具选择。它不会自主理解任意新任务。

换用真实模型时，在 build_agent 中注入支持工具调用的聊天模型，用带 input 和 agent_scratchpad 的 ChatPromptTemplate 及 create_tool_calling_agent 替换 RunnableLambda。保留两个工具和迭代上限，要求模型依据工具结果回答。若需跨轮记忆，按会话隔离并传入 chat_history。来源网址仍从 school_info 的观察结果提取，适配示例的 urls 字段，重新验证拒答和计算用例。

## 复现

在项目虚拟环境执行 pip install -r requirements-agent.txt，再运行 python examples/agent_demo.py。若要启用向量检索，另装 requirements-rag.txt 并准备本地 BGE 缓存。输出保存在 eval/results/day7_agent.json。示例默认选择广工，显式校名优先。
