"""Turn an uploaded file or URL into sections: (text, heading path, page)."""

import io
import re
import tempfile
from dataclasses import dataclass
from pathlib import Path

import httpx

SUPPORTED = {
    ".pdf": "pdf",
    ".docx": "docx",
    ".pptx": "pptx",
    ".txt": "text",
    ".md": "text",
    ".html": "html",
    ".htm": "html",
    ".xlsx": "sheet",
    ".xls": "sheet",
    ".csv": "sheet",
    ".json": "text",
    ".xml": "text",
    ".epub": "epub",
    ".rtf": "text",
    **{
        e: "media"
        for e in (
            ".mp3",
            ".wav",
            ".m4a",
            ".ogg",
            ".flac",
            ".aac",
            ".opus",
            ".mp4",
            ".mov",
            ".mkv",
            ".avi",
            ".webm",
        )
    },  # noqa: E501
    **{e: "image" for e in (".png", ".jpg", ".jpeg", ".webp", ".gif")},
}

_HEADING = re.compile(r"^(#{1,6})\s+(.*\S)\s*$")
_SLIDE = re.compile(r"<!--\s*Slide number:\s*(\d+)\s*-->")
_FENCE = re.compile(r"^\s*(```|~~~)")

MAX_PAGE_BYTES = 10 * 1024 * 1024
# Generic client name: some sites (e.g. Wikipedia) reject the default python-requests agent.
USER_AGENT = "TutorBot/0.1 (local learning tool)"


@dataclass
class Section:
    text: str
    heading_path: str = ""
    page: int | None = None


def kind_for(filename: str) -> str | None:
    return SUPPORTED.get(Path(filename).suffix.lower())


def parse_file(path: Path, kind: str) -> list[Section]:
    if kind == "media":
        from app.rag.media import transcribe

        return transcribe(path)
    if kind == "pdf":
        return _parse_pdf(path)
    if kind == "text":
        return split_markdown(path.read_text(encoding="utf-8", errors="replace"))
    return split_markdown(_markitdown(str(path)))


def parse_url(url: str, public_only: bool = False) -> tuple[str, list[Section]]:
    """Fetch a web page (or PDF) ourselves so we control the timeout, size and user agent.

    `public_only` (the model's fetches): every request, redirects included, must go to a public
    host; a link the learner adds themselves may point anywhere."""
    from app.guard import check_public_url

    hooks = {"request": [lambda req: check_public_url(str(req.url))]} if public_only else {}
    with (
        httpx.Client(
            follow_redirects=True,
            timeout=20,
            headers={"User-Agent": USER_AGENT},
            event_hooks=hooks,
        ) as client,
        client.stream("GET", url) as resp,
    ):
        resp.raise_for_status()
        data = bytearray()
        for part in resp.iter_bytes():
            data += part
            if len(data) > MAX_PAGE_BYTES:
                raise ValueError("page is larger than 10 MB")
        content_type = resp.headers.get("content-type", "")

    if "pdf" in content_type or url.lower().split("?")[0].endswith(".pdf"):
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
            tmp.write(bytes(data))
        try:
            return url, _parse_pdf(Path(tmp.name))
        finally:
            Path(tmp.name).unlink(missing_ok=True)

    from markitdown import MarkItDown, StreamInfo

    text = (
        MarkItDown(enable_plugins=False)
        .convert_stream(io.BytesIO(bytes(data)), stream_info=StreamInfo(extension=".html", url=url))
        .text_content
    )
    first = next((m.group(2) for line in text.splitlines() if (m := _HEADING.match(line))), None)
    return first or url, split_markdown(text)


def _markitdown(source: str) -> str:
    from markitdown import MarkItDown

    return MarkItDown(enable_plugins=False).convert(source).text_content


def _parse_pdf(path: Path) -> list[Section]:
    from pdfminer.high_level import extract_text

    sections: list[Section] = []
    # pdfminer separates pages with a form feed.
    for number, page_text in enumerate(extract_text(str(path)).split("\f"), start=1):
        paragraphs = [
            " ".join(block.split()) for block in re.split(r"\n\s*\n", page_text) if block.strip()
        ]
        if paragraphs:
            sections.append(Section("\n\n".join(paragraphs), "", number))
    return sections


def split_markdown(md: str) -> list[Section]:
    """Split Markdown at headings (and pptx slide markers), tracking the heading path."""
    sections: list[Section] = []
    stack: list[tuple[int, str]] = []
    page: int | None = None
    buf: list[str] = []
    in_fence = False

    def flush() -> None:
        body = "\n".join(buf).strip()
        if body:
            path = " > ".join(title for _, title in stack)
            sections.append(Section(body, path, page))
        buf.clear()

    for line in md.splitlines():
        if _FENCE.match(line):
            in_fence = not in_fence
        slide = None if in_fence else _SLIDE.search(line)
        heading = None if in_fence else _HEADING.match(line)
        if slide:
            flush()
            page = int(slide.group(1))
        elif heading:
            flush()
            level = len(heading.group(1))
            while stack and stack[-1][0] >= level:
                stack.pop()
            stack.append((level, heading.group(2)))
        else:
            buf.append(line)
    flush()
    return sections
