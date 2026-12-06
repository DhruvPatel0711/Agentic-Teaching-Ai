"""Exact maths with sympy: solve, differentiate, integrate and so on, with short steps, plus a check
that two written answers are the same value. The model picks the operation; sympy does the sums."""

import re

import sympy as sp
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication_application,
    parse_expr,
    standard_transformations,
)

OPERATIONS = (
    "solve",
    "differentiate",
    "integrate",
    "limit",
    "simplify",
    "factor",
    "expand",
    "evaluate",
)
_NAMES = {
    "sin": sp.sin, "cos": sp.cos, "tan": sp.tan, "asin": sp.asin, "acos": sp.acos, "atan": sp.atan,
    "sinh": sp.sinh, "cosh": sp.cosh, "tanh": sp.tanh, "exp": sp.exp, "log": sp.log, "ln": sp.log,
    "sqrt": sp.sqrt, "abs": sp.Abs, "pi": sp.pi, "e": sp.E, "oo": sp.oo, "inf": sp.oo,
}  # fmt: skip
_TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)
_SAFE_CHARS = re.compile(r"^[\w\s+\-*/^().,=<>]*$")
MAX_LENGTH = 200


class MathError(ValueError):
    pass


def parse(text: str):
    """Turn written maths into a sympy object, refusing anything that is not maths.

    parse_expr evaluates Python, so only a tiny alphabet and known names get through.
    """
    text = text.strip().replace("−", "-").replace("×", "*").replace("÷", "/").replace("π", "pi")
    text = re.sub(r"(\d),(\d{3})\b", r"\1\2", text)  # 1,000 -> 1000
    if not text or len(text) > MAX_LENGTH or not _SAFE_CHARS.match(text) or "__" in text:
        raise MathError("That does not look like plain maths I can read.")
    if re.search(r"[A-Za-z_]\s*\.", text):
        raise MathError("That does not look like plain maths I can read.")
    for word in re.findall(r"[A-Za-z_]\w*", text):
        if not re.fullmatch(r"[A-Za-z]+\d*", word):
            raise MathError(f"I do not know '{word}'.")
    try:
        if "=" in text and not re.search(r"[<>]=?", text):
            left, _, right = text.partition("=")
            return sp.Eq(
                parse_expr(left, local_dict=_NAMES, transformations=_TRANSFORMS),
                parse_expr(right, local_dict=_NAMES, transformations=_TRANSFORMS),
            )
        return parse_expr(text, local_dict=_NAMES, transformations=_TRANSFORMS)
    except Exception as e:  # noqa: BLE001 - sympy raises many kinds of error
        raise MathError(f"I could not read that: {type(e).__name__}") from e


def _tex(x) -> str:
    return sp.latex(x)


def _step(text: str, expr=None) -> dict:
    return {"text": text, "latex": _tex(expr) if expr is not None else ""}


def _solve_steps(lhs, rhs, var) -> list[dict]:
    poly_expr = sp.expand(lhs - rhs)
    try:
        poly = sp.Poly(poly_expr, var)
    except sp.PolynomialError:
        return []
    steps = [_step("Move everything to one side", sp.Eq(poly_expr, 0))]
    if poly.degree() == 1:
        a, b = poly.all_coeffs()
        steps.append(
            _step(
                f"Divide both sides by {a}" if a != 1 else "Already solved for the variable",
                sp.Eq(var, -b / a),
            )
        )
    elif poly.degree() == 2:
        a, b, c = poly.all_coeffs()
        d = sp.simplify(b**2 - 4 * a * c)
        steps.append(_step("Find the discriminant, b² − 4ac", sp.Eq(sp.Symbol("D"), d)))
        steps.append(
            _step(
                "Apply the quadratic formula",
                sp.Eq(var, (-b + sp.Symbol(r"\pm") * sp.sqrt(d)) / (2 * a)),
            )
        )
        if d < 0:
            steps.append(
                _step("D is negative, so there are no real roots (the roots are complex).")
            )
        elif d == 0:
            steps.append(_step("D is zero, so there is one repeated root."))
        else:
            steps.append(_step("D is positive, so there are two real roots."))
    return steps


def _term_steps(expr, var, what) -> list[dict]:
    terms = sp.Add.make_args(sp.expand(expr))
    if len(terms) < 2:
        return []
    verb = "derivative" if what == "diff" else "integral"
    steps = [_step(f"Split into terms and take the {verb} of each", None)]
    for t in terms:
        r = sp.diff(t, var) if what == "diff" else sp.integrate(t, var)
        steps.append({"text": f"Term {_plain(t)}", "latex": f"{_tex(t)} \\;\\to\\; {_tex(r)}"})
    return steps


def _plain(x) -> str:
    return str(x).replace("**", "^").replace("*", "·")


def _plot_expr(expr, var) -> str | None:
    """A formula the lab's curve engine can draw, when the result is one curve of this variable."""
    if isinstance(expr, sp.Equality):
        expr = expr.lhs - expr.rhs
    if not expr.free_symbols <= {var} or not expr.free_symbols:
        return None
    return _plain(expr).replace("·", "*")


def solve(operation: str, expression: str, variable: str = "x", at: str | None = None) -> dict:
    """Run one operation. Returns the card payload: latex of the answer, steps, a plot."""
    if operation not in OPERATIONS:
        raise MathError(f"Operation must be one of: {', '.join(OPERATIONS)}.")
    var = sp.Symbol(variable if re.fullmatch(r"[a-zA-Z]", variable or "") else "x")
    obj = parse(expression)
    steps: list[dict] = []
    plot = None
    if operation == "solve":
        if isinstance(obj, sp.Equality):
            lhs, rhs = obj.lhs, obj.rhs
        else:
            lhs, rhs = obj, sp.Integer(0)
        found = sp.solve(sp.Eq(lhs, rhs), var)
        steps = _solve_steps(lhs, rhs, var)
        answer = found if found else sp.EmptySet
        result_tex = (
            ", \\quad ".join(f"{_tex(var)} = {_tex(s)}" for s in found)
            if found
            else "\\text{no solution}"
        )
        result_text = ", ".join(f"{var} = {s}" for s in found) or "no solution"
        plot = _plot_expr(lhs - rhs, var)
        del answer
    elif operation == "differentiate":
        res = sp.diff(obj, var)
        steps = _term_steps(obj, var, "diff")
        result_tex, result_text = (
            f"\\frac{{d}}{{d{var}}}\\left({_tex(obj)}\\right) = {_tex(res)}",
            str(res),
        )
        plot = _plot_expr(res, var)
    elif operation == "integrate":
        if at:
            lo, _, hi = at.partition(",")
            res = sp.integrate(obj, (var, parse(lo), parse(hi)))
            lo_t, hi_t = _tex(parse(lo)), _tex(parse(hi))
            result_tex = rf"\int_{{{lo_t}}}^{{{hi_t}}} {_tex(obj)}\,d{var} = {_tex(res)}"
        else:
            res = sp.integrate(obj, var)
            steps = _term_steps(obj, var, "int")
            result_tex = f"\\int {_tex(obj)}\\,d{var} = {_tex(res)} + C"
        result_text = str(res)
        plot = None if at else _plot_expr(res, var)
    elif operation == "limit":
        point = parse(at if at is not None else "0")
        res = sp.limit(obj, var, point)
        result_tex = f"\\lim_{{{var}\\to {_tex(point)}}} {_tex(obj)} = {_tex(res)}"
        result_text = str(res)
        plot = _plot_expr(obj, var)
    else:
        fn = {
            "simplify": sp.simplify,
            "factor": sp.factor,
            "expand": sp.expand,
            "evaluate": lambda x: (
                sp.N(sp.simplify(x), 10) if x.free_symbols == set() else sp.simplify(x)
            ),
        }[operation]
        res = fn(obj)
        result_tex = f"{_tex(obj)} = {_tex(res)}"
        result_text = str(res)
        plot = _plot_expr(res, var) if operation != "evaluate" else None
    return {
        "operation": operation,
        "variable": str(var),
        "input": expression.strip(),
        "result_latex": result_tex,
        "result_text": result_text,
        "steps": steps,
        "plot": plot,
    }


def _answer_values(text: str) -> list:
    """'x = 2 or 3', '2, 3' and '{2,3}' all read as the list of values 2 and 3."""
    text = re.sub(r"\b(or|and)\b", ",", text.strip().strip("{}[]"), flags=re.I)
    parts = [p.split("=")[-1].strip() for p in text.split(",") if p.strip()]
    return [sp.simplify(parse(p)) for p in parts]


def same_answer(given: str, expected: str) -> bool:
    """True when two answers are equal in value (2/4 = 0.5, x=3 = 3); else compares the words."""
    try:
        a, b = _answer_values(given), _answer_values(expected)
        if len(a) == len(b) and a:
            rest = list(b)
            for v in a:
                hit = next((i for i, w in enumerate(rest) if sp.simplify(v - w) == 0), None)
                if hit is None:
                    return False
                rest.pop(hit)
            return True
        return False
    except Exception:  # noqa: BLE001 - not maths: compare as words
        norm = lambda s: re.sub(r"[\s.]+", " ", s.lower()).strip()  # noqa: E731
        return norm(given) == norm(expected)
