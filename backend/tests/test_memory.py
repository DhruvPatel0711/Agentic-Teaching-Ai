import uuid

from app import memory
from app.memory import (
    MisconceptionNote,
    Reflection,
    TopicNote,
    apply_reflection,
    summary,
    update_mastery,
)
from app.models import LearnerProfile


def _profile(**kw) -> LearnerProfile:
    return LearnerProfile(
        id=1, level_notes="", goals="", topics={}, misconceptions=[], interests=[], **kw
    )


def test_mastery_moves_towards_recent_results_without_jumping():
    assert update_mastery(None, 1.0) == 0.7  # unknown starts at 0.5
    assert update_mastery(0.7, 1.0) == 0.82
    assert update_mastery(0.82, 0.0) == 0.492  # one miss does not erase a good record
    assert 0 <= update_mastery(0.0, 0.0) <= 1


def test_a_reflection_adds_topics_misconceptions_and_interests():
    p = _profile()
    apply_reflection(
        p,
        Reflection(
            topics=[
                TopicNote(name="Binary Search", signal="struggled"),
                TopicNote(name="sorting", signal="mastered"),
            ],
            misconceptions=[
                MisconceptionNote(topic="binary search", text="thinks the list need not be sorted")
            ],
            interests=["Chess", "chess", "music"],
            level_note="comfortable with algebra",
        ),
    )
    assert p.topics["binary search"]["mastery"] == 0.15  # starts at 0.3, struggled: -0.15
    assert p.topics["sorting"]["mastery"] == 0.45
    assert p.topics["sorting"]["evidence"] == 1
    assert [m["text"] for m in p.misconceptions] == ["thinks the list need not be sorted"]
    assert p.interests == ["chess", "music"]  # lower-cased, no duplicates
    assert p.level_notes == "comfortable with algebra"


def test_the_keeper_never_overwrites_what_the_learner_wrote_and_never_repeats_itself():
    p = _profile()
    p.level_notes = "complete beginner"
    note = Reflection(
        misconceptions=[MisconceptionNote(topic="x", text="Mixes up mean and median")],
        level_note="advanced",
    )
    apply_reflection(p, note)
    apply_reflection(p, note)
    assert p.level_notes == "complete beginner"
    assert len(p.misconceptions) == 1


def test_limits_keep_the_profile_small():
    p = _profile()
    for i in range(30):
        apply_reflection(
            p,
            Reflection(
                misconceptions=[MisconceptionNote(topic="t", text=f"idea number {i}")],
                interests=[f"hobby {i}"],
            ),
        )
    assert len(p.misconceptions) == memory.MAX_MISCONCEPTIONS
    assert len(p.interests) == memory.MAX_INTERESTS
    assert p.misconceptions[-1]["text"] == "idea number 29"  # the newest are kept


def test_the_summary_is_empty_until_something_is_known_and_then_short_and_plain():
    assert summary(_profile()) == ""
    p = _profile()
    p.goals = "learn computer science for a degree"
    apply_reflection(
        p,
        Reflection(
            topics=[TopicNote(name="graphs", signal="mastered")],
            interests=["football"],
            misconceptions=[
                MisconceptionNote(topic="graphs", text="thinks DFS finds shortest paths")
            ],
        ),
    )
    text = summary(p)
    assert "Goals: learn computer science for a degree" in text
    assert (
        "graphs (learning)" in text
        and "thinks DFS finds shortest paths" in text
        and "football" in text
    )
    assert len(text) < 600
    assert str(uuid.uuid4()) not in text  # internal ids never reach the prompt


def test_notes_on_how_the_learner_learns_are_kept_short_and_reach_the_tutor():
    p = _profile(name="Sam", style="brief", language="", about="")
    for i in range(8):
        apply_reflection(p, Reflection(learner_note=f"note {i}"))
    apply_reflection(p, Reflection(learner_note="note 7"))  # the same note is not repeated
    notes = p.about.split(chr(10))
    assert notes == [f"note {i}" for i in range(2, 8)]  # the six newest
    text = summary(p)
    assert "Call the learner: Sam" in text and "Keep answers short" in text and "note 7" in text
