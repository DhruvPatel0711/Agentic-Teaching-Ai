import pytest

from app.mathsolve import MathError, same_answer, solve


def test_quadratic_has_steps_and_roots():
    r = solve("solve", "x^2 - 5x + 6 = 0")
    assert "x = 2" in r["result_text"] and "x = 3" in r["result_text"]
    assert len(r["steps"]) >= 3
    assert r["plot"]


def test_differentiate_and_integrate_per_term():
    assert solve("differentiate", "x^3 + 2x")["result_text"] == "3*x**2 + 2"
    r = solve("integrate", "x^2 + 1")
    assert "x**3/3" in r["result_text"] and r["steps"]
    assert solve("integrate", "x", at="0,2")["result_text"] == "2"


def test_limit_and_simplify():
    assert solve("limit", "sin(x)/x", at="0")["result_text"] == "1"
    assert solve("factor", "x^2 - 1")["result_text"] == "(x - 1)*(x + 1)"


def test_refuses_code():
    for bad in ("__import__('os').system('x')", "x.__class__", "open('f')", "a" * 300):
        with pytest.raises(MathError):
            solve("evaluate", bad)


def test_same_answer_compares_values():
    assert same_answer("x = 3", "3")
    assert same_answer("2/4", "0.5")
    assert same_answer("3 or 2", "2, 3")
    assert not same_answer("4", "3")
    assert same_answer("Photosynthesis", "photosynthesis.")
