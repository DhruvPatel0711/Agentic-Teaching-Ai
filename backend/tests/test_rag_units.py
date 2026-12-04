import uuid

from app.rag.chunk import MAX_TOKENS, chunk_sections, count_tokens
from app.rag.parse import Section, kind_for, split_markdown
from app.rag.search import _or_query, rrf


def test_split_markdown_tracks_heading_path_and_ignores_code_fences():
    md = (
        "# Book\n\nintro\n\n## Chapter 1\n\ntext one\n\n### Part A\n\ndeep\n\n"
        "## Chapter 2\n\n```\n# not a heading\n```\n"
    )
    sections = split_markdown(md)
    assert [(s.heading_path, s.text.split("\n")[0]) for s in sections] == [
        ("Book", "intro"),
        ("Book > Chapter 1", "text one"),
        ("Book > Chapter 1 > Part A", "deep"),
        ("Book > Chapter 2", "```"),
    ]
    assert "# not a heading" in sections[-1].text


def test_split_markdown_uses_pptx_slide_markers_as_pages():
    md = "<!-- Slide number: 1 -->\n# Intro\nhello\n\n<!-- Slide number: 2 -->\n# Next\nworld"
    pages = [(s.page, s.text) for s in split_markdown(md)]
    assert pages == [(1, "hello"), (2, "world")]


def test_chunks_never_cross_sections_and_respect_max_size():
    long_para = " ".join(f"Sentence number {i} says something useful." for i in range(400))
    sections = [Section("short one", "A", None), Section(long_para, "B", 7)]
    chunks = chunk_sections(sections)
    assert chunks[0].heading_path == "A" and chunks[0].text == "short one"
    big = [c for c in chunks if c.heading_path == "B"]
    assert len(big) > 1
    assert all(c.token_count <= MAX_TOKENS for c in big)
    assert all(c.page == 7 for c in big)
    assert sum(c.token_count for c in big) >= count_tokens(long_para) * 0.95


def test_chunk_splits_text_without_sentence_breaks():
    blob = "x" * 20000  # e.g. minified code or a table with no sentence ends
    chunks = chunk_sections([Section(blob, "", None)])
    assert len(chunks) > 1 and all(c.token_count <= MAX_TOKENS for c in chunks)


def test_rrf_rewards_agreement_between_rankings():
    a, b, c = (uuid.uuid4() for _ in range(3))
    scores = rrf([[a, b], [b, c]])
    assert scores[b] > scores[a] and scores[b] > scores[c]


def test_or_query_only_contains_safe_words():
    assert (
        _or_query("How does TCP's SYN; DROP TABLE work?")
        == "How | does | TCP | s | SYN | DROP | TABLE | work"
    )
    assert _or_query("!!! ???") is None


def test_kind_for_known_and_unknown_files():
    assert kind_for("Notes.PDF") == "pdf"
    assert kind_for("slides.pptx") == "pptx"
    assert kind_for("virus.exe") is None
