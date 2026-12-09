"""Demo data for trying the app by hand or checking a change: one chat with an answer and a quiz,
and its board. Safe to run twice; `--remove` deletes it again (the board goes with the chat).

    uv run python scripts/seed.py            # from backend/
    uv run python scripts/seed.py --remove
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(
    0, str(Path(__file__).resolve().parents[1])
)  # run from anywhere: `app` is in backend/

from sqlalchemy import delete, select

from app.board_migrate import board_for_chat
from app.cards import new_card
from app.db import Session
from app.models import Conversation, Message

TITLE = "Demo: how binary search works"
ANSWER = (
    "Binary search finds a value in a **sorted** list by halving the part still to search.\n\n"
    "1. Look at the middle item.\n"
    "2. If it is the target, stop. If the target is smaller, keep the left half;"
    " otherwise, the right.\n"
    "3. Repeat on that half.\n\n"
    "Each step throws away half the list, so a list of 1,000 items takes at most about 10 looks: "
    "that is $\\log_2 n$ steps."
)
QUESTIONS = [
    {
        "mode": "choice",
        "question": "What must be true of the list before binary search works?",
        "options": [
            "It is sorted",
            "It has no repeats",
            "Its length is a power of two",
            "It holds numbers only",
        ],
        "correct_index": 0,
        "explanation": "Halving only works if everything left of the middle is smaller.",
        "key_points": ["the list is sorted"],
    },
    {
        "mode": "choice",
        "question": "About how many looks does it need for 1,000 sorted items?",
        "options": ["10", "100", "500", "1,000"],
        "correct_index": 0,
        "explanation": "2 to the 10th is 1,024, so ten halvings reach one item.",
        "key_points": ["log2(1000) is about 10"],
    },
    {
        "mode": "choice",
        "question": "The middle item is 40 and the target is 25. What happens next?",
        "options": [
            "Search the left half",
            "Search the right half",
            "Start again from the end",
            "Stop: 25 is missing",
        ],
        "correct_index": 0,
        "explanation": "25 is smaller than 40, so it can only be on the left.",
        "key_points": ["smaller targets are on the left"],
    },
    {
        "mode": "choice",
        "question": "What does binary search report when the target is not there?",
        "options": [
            "That it is missing, once the part left is empty",
            "The closest item",
            "The first item",
            "An error halfway through",
        ],
        "correct_index": 0,
        "explanation": "It stops when nothing is left to search.",
        "key_points": ["it stops when the range is empty"],
    },
    {
        "mode": "short",
        "question": "Why is binary search faster than checking every item?",
        "explanation": "Each look halves what is left, so the work grows with log n, not n.",
        "key_points": ["it halves the search each step", "log n instead of n"],
    },
]


async def seed() -> None:
    async with Session() as db:
        if await db.scalar(select(Conversation.id).where(Conversation.title == TITLE)):
            print("demo data is already there")
            return
        conv = Conversation(title=TITLE)
        db.add(conv)
        await db.flush()
        conv.langgraph_thread_id = str(conv.id)
        db.add(
            Message(conversation_id=conv.id, role="user", content="How does binary search work?")
        )
        db.add(Message(conversation_id=conv.id, role="assistant", content=ANSWER))
        db.add(Message(conversation_id=conv.id, role="user", content="Quiz me on it."))
        quiz = new_card("quiz", topic="binary search", questions=QUESTIONS)
        db.add(
            Message(
                conversation_id=conv.id,
                role="assistant",
                content="Here is a short quiz on binary search.",
                cards=[quiz],
            )
        )
        await db.commit()
        conv_id = conv.id
    board, _ = await board_for_chat(conv_id)
    print(f"chat: #/c/{conv_id}\nboard: #/board/{board.id}")


async def remove() -> None:
    async with Session() as db:
        result = await db.execute(delete(Conversation).where(Conversation.title == TITLE))
        await db.commit()
    print(f"removed {result.rowcount} demo chat(s) and their boards")


if __name__ == "__main__":
    asyncio.run(remove() if "--remove" in sys.argv else seed())
