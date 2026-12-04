from app.agent.text import normalize_citations


def test_odd_citation_styles_become_plain_brackets():
    assert normalize_citations("a【1】 b【2†source】 c［3］ d[4]") == "a[1] b[2] c[3] d[4]"
    assert normalize_citations("no citations here") == "no citations here"
