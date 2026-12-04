import asyncio
import sys

# psycopg (used by the LangGraph checkpointer) cannot run on Windows' default Proactor loop.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
