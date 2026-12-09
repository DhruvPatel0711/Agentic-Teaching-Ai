import asyncio
import sys

# psycopg (used by the LangGraph checkpointer) cannot run on Windows' default Proactor loop.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def _keep_the_real_profile_clean(monkeypatch, request):
    """Tests share the real database; keep quiz results out of the real profile."""
    if request.node.get_closest_marker("real_memory"):
        return

    async def nothing(*args, **kwargs):
        return None

    from app import memory

    monkeypatch.setattr(memory, "record_quiz", nothing)


@pytest.fixture(autouse=True)
def _tools_do_not_touch_the_real_scene_library(monkeypatch):
    """Tool tests must neither reuse nor add to the learner's real saved visuals."""
    import types

    from app.agent import tools

    async def none(*args, **kwargs):
        return None

    monkeypatch.setattr(tools, "scene_library", types.SimpleNamespace(find=none, remember=none))


@pytest.fixture(autouse=True)
def _fake_calls_do_not_spend_the_real_minute_budget(monkeypatch):
    """Tests fake hundreds of Groq calls; counting them would make later tests wait a minute."""
    from app import llm

    monkeypatch.setattr(llm, "budget_for", lambda route: None)
