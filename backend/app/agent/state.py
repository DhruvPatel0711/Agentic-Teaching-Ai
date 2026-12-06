from typing import Annotated, TypedDict

from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages

MAX_TOOL_CALLS = 5  # per learner message; keeps one turn inside the free-tier token budget


class TutorState(TypedDict):
    # Conversation memory. Tool traffic from earlier turns is removed when a turn ends.
    messages: Annotated[list[AnyMessage], add_messages]
    # Everything below is reset at the start of each turn, except pending_question.
    sources: list[dict]  # numbered passages found this turn: n, chunk_id, title, ...
    steps: int  # tool calls used this turn
    materials: list[str]  # the learner's ready documents, with the topics each covers
    hint: str | None  # set when the question closely matches the learner's materials
    lesson_elements: list[dict]  # id + label of the latest lesson's elements (persists)
    pending_question: dict | None  # quiz question awaiting the learner's answer (persists)
