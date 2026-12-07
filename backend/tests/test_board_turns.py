import httpx

from app import board_context
from app.agent import tools
from app.board_doc import check
from app.main import app


def block(i, type_="note", x=0, y=0, **data):
    return {"id": i, "type": type_, "x": x, "y": y, "w": 300, "h": 200, "data": data}


DOC = check(
    {
        "blocks": [
            block("n1", text="Photosynthesis makes sugar from light."),
            block("n2", x=2000, text="Far away note about the moon."),
            block(
                "q1",
                "quiz",
                x=400,
                card={"question": "Why?", "correct_index": 2, "options": ["a", "b", "c"]},
            ),
        ],
        "edges": [{"id": "e1", "source": "n1", "target": "q1", "label": "quiz for"}],
    }
)


def test_context_outlines_everything_and_details_the_selection():
    text, seen = board_context.build(DOC, ["n2"], (0, 0))
    assert "[n1] note: Photosynthesis" in text and "[q1] quiz: Why?" in text
    assert seen == ["n2"] and "moon" in text and "n1 --quiz for--> q1" in text


def test_without_a_selection_the_nearest_blocks_are_detailed_and_answer_keys_hidden():
    text, seen = board_context.build(DOC, [], (100, 100))
    assert seen[0] == "n1" and "n2" in seen  # all three fit; nearest first
    assert "correct_index" not in text


def ctx_for(blocks):
    seen: list[dict] = []
    state = {"messages": [], "board": {"id": "b", "blocks": blocks, "context": ""}}
    return tools.ToolContext(state, seen.append), seen  # ty: ignore[invalid-argument-type]


async def test_board_ops_are_checked_and_emitted_as_one_batch():
    ctx, seen = ctx_for({"n1": "note", "q1": "quiz"})
    out = await tools.run_tool(
        "board_ops",
        {
            "ops": [
                {"op": "add_note", "text": "Summary", "near": "n1"},
                {"op": "connect", "source": "n1", "target": "q1", "label": "quiz for"},
                {"op": "update_note", "id": "q1", "text": "not a note"},
                {"op": "group", "ids": ["n1", "q1"], "title": "Plants"},
                {"op": "delete", "id": "nope"},
            ]
        },
        ctx,
    )
    event = next(e for e in seen if e["type"] == "board_ops")
    assert [o["op"] for o in event["ops"]] == ["add_note", "connect", "group"]
    assert event["snapshot"] is True  # grouping changes what is there: restore point first
    assert (
        "Skipped" in out.content and out.updates["board"]["blocks"][event["ops"][0]["id"]] == "note"
    )


async def test_board_ops_is_offered_only_on_a_board():
    names = lambda state: {t.name for t in tools.tools_for(state)}  # noqa: E731
    base = {"materials": [], "pending_question": None, "lesson_elements": [], "lesson_steps": False}
    assert "board_ops" not in names({**base, "board": None})
    assert "board_ops" in names({**base, "board": {"blocks": {}}})
    # the export skills are really offered to the model (they were missing from the list once)
    assert {"load_skill", "run_skill_script", "read_skill_resource"} <= names(
        {**base, "board": None}
    )


async def test_snapshots_are_kept_and_listed():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t") as c:
        b = (await c.post("/api/boards", json={"title": "Snap"})).json()
        try:
            doc = {"blocks": [block("a")]}
            r = await c.post(
                f"/api/boards/{b['id']}/snapshots", json={"reason": "tutor", "doc": doc}
            )
            assert r.status_code == 201 and r.json()["blocks"] == 1
            assert (
                await c.post(
                    f"/api/boards/{b['id']}/snapshots", json={"reason": "evil", "doc": doc}
                )
            ).status_code == 422
            assert len((await c.get(f"/api/boards/{b['id']}/snapshots")).json()) == 1
        finally:
            await c.delete(f"/api/boards/{b['id']}")


async def test_asking_from_a_missing_board_finds_nothing():
    import uuid

    from app.chat import _board_for_turn

    assert await _board_for_turn(uuid.uuid4(), [], None) is None


async def test_a_new_note_can_be_connected_and_repeats_are_made_once():
    ctx, seen = ctx_for({"n1": "note", "n2": "note"})
    args = {
        "ops": [
            {
                "op": "add_note",
                "text": "Compare",
                "connect_to": ["n1", "n2", "zz"],
                "label": "explains",
            },
            {"op": "group", "ids": ["n1", "n2"], "title": "Energy"},
        ]
    }
    first = await tools.run_tool("board_ops", args, ctx)
    ops = next(e for e in seen if e["type"] == "board_ops")["ops"]
    assert [o["op"] for o in ops] == ["add_note", "connect", "connect", "group"]
    assert {o["target"] for o in ops if o["op"] == "connect"} == {"n1", "n2"}
    ctx.state["board"] = first.updates["board"]
    seen.clear()
    await tools.run_tool("board_ops", args, ctx)  # a small model repeating itself
    assert not any(e["type"] == "board_ops" for e in seen)
