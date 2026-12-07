import base64

from langchain_core.messages import HumanMessage

from app.agent import graph
from app.agent.runner import human_message

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"x" * 20).decode()


def test_pictures_travel_as_image_parts_next_to_the_words():
    m = human_message("What is this?", [{"mime": "image/png", "data": PNG}])
    assert m.content[0] == {"type": "text", "text": "What is this?"}
    assert m.content[1]["image_url"]["url"].startswith("data:image/png;base64,")
    assert human_message("hi", []).content == "hi"


def test_only_the_newest_message_keeps_its_picture():
    old = human_message("first", [{"mime": "image/png", "data": PNG}])
    new = human_message("second", [{"mime": "image/png", "data": PNG}])
    out = graph._trim([old, new])
    assert (
        isinstance(out[0].content, str)
        and "picture" in out[0].content
        and "first" in out[0].content
    )
    assert graph._has_image(out[1])


def test_the_tutor_uses_the_seeing_route_only_for_a_picture():
    assert graph._has_image(human_message("x", [{"mime": "image/png", "data": PNG}]))
    assert not graph._has_image(HumanMessage("plain"))
