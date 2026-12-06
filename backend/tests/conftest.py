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
