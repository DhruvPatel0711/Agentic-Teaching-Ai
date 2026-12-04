import re

# Models sometimes write citations as 【1】, 【1†source】 or full-width ［1］ instead of [1].
_ODD_CITATION = re.compile(r"[【［]\s*(\d{1,2})(?:\s*†[^】］]*)?\s*[】］]")


def normalize_citations(text: str) -> str:
    return _ODD_CITATION.sub(lambda m: f"[{m.group(1)}]", text)
