"""An offline, deterministic LangChain agent with a per-invocation scratchpad."""
from langchain_classic.agents import AgentExecutor
from langchain_core.agents import AgentAction, AgentFinish
from langchain_core.runnables import RunnableLambda
from langchain_core.tools import tool

from .campus import local_resources, resolve_school_mentions
from .library_time import interval, time_difference
from .llm import _gdut_hours, local_reply


@tool
def school_info(question: str, school: str = "gdut") -> dict:
    """Look up official campus resources and regular GDUT library hours."""
    mentions = resolve_school_mentions(question)
    sources = local_resources(question, school, mentions=mentions)
    return {
        "reply": local_reply(question, sources, mentions, demo=True, school=school, calculate_hours=False),
        "urls": [r.url for r in sources],
        "times": interval(question) if _gdut_hours(question, sources) else None,
    }


def plan(state):
    steps = state["intermediate_steps"]
    if not steps:
        return AgentAction("school_info", {"question": state["input"], "school": state.get("school", "gdut")}, "")
    info = steps[0][1]
    if len(steps) == 1 and info["times"]:
        return AgentAction("time_difference", info["times"], "")
    reply = info["reply"]
    if len(steps) == 2:
        reply += "\n" + steps[1][1]
    return AgentFinish({"output": reply, "urls": info["urls"]}, "")


def build_agent():
    return AgentExecutor(agent=RunnableLambda(plan), tools=[school_info, tool(time_difference)],
                         max_iterations=3, return_intermediate_steps=True)
