import json
import logging

from app.logs import JsonFormatter


def test_a_log_line_is_one_json_object_with_its_extra_fields_and_traceback():
    record = logging.LogRecord(
        "app.llm", logging.WARNING, "x.py", 1, "model call failed", None, None
    )
    record.provider = "groq"
    line = json.loads(JsonFormatter().format(record))
    assert line["level"] == "warning" and line["logger"] == "app.llm" and line["provider"] == "groq"
    assert line["message"] == "model call failed" and line["time"].endswith("+00:00")
    try:
        raise ValueError("boom")
    except ValueError:
        import sys

        record = logging.LogRecord("app", logging.ERROR, "x.py", 1, "failed", None, sys.exc_info())
    assert "ValueError: boom" in json.loads(JsonFormatter().format(record))["error"]
